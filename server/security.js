/* Novus platform · security helpers (Web Crypto only, no outside libraries)
   References:
   - OWASP Password Storage Cheat Sheet (PBKDF2-HMAC-SHA256, salt, pepper)
   - OWASP Session Management Cheat Sheet (random tokens, __Host- cookies, idle + absolute timeouts)
   - NIST SP 800-63B (length over complexity, block common passwords)
   - RFC 6238 / RFC 4226 (TOTP 2-step codes)

   Note on PBKDF2: Cloudflare Workers caps PBKDF2 at 100,000 iterations. OWASP's figure for
   PBKDF2-SHA256 is higher, so every password is first run through HMAC-SHA256 with a secret
   "pepper" that lives only in the Worker's secrets (never in the database). A stolen database
   alone is then useless for guessing passwords. The iteration count is saved inside each hash,
   so it can be raised later without breaking old passwords (they are re-hashed at next sign-in). */

const enc = new TextEncoder();
export const PBKDF2_ITER = 100000;

export function b64(buf) {
  let s = '';
  const u = new Uint8Array(buf);
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s);
}
export function unb64(str) {
  const s = atob(str), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}
export function b64url(buf) { return b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
export function randomBytes(n) { return crypto.getRandomValues(new Uint8Array(n)); }
export function randomToken(n = 32) { return b64url(randomBytes(n)); }

export async function sha256hex(text) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* constant-time compare of two strings */
export function safeEqual(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i % (a.length || 1)) || 0) ^ (b.charCodeAt(i % (b.length || 1)) || 0);
  return diff === 0;
}

async function hmac(keyBytes, data, hash = 'SHA-256') {
  const k = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

/* ---------------- passwords ---------------- */
async function pepper(env, password) {
  return hmac(enc.encode(env.PASSWORD_PEPPER), enc.encode(password));
}
async function pbkdf2(input, salt, iter) {
  const k = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, 256));
}
export async function hashPassword(env, password) {
  const salt = randomBytes(16);
  const out = await pbkdf2(await pepper(env, password), salt, PBKDF2_ITER);
  return `pbkdf2-sha256$${PBKDF2_ITER}$${b64(salt)}$${b64(out)}`;
}
export async function verifyPassword(env, password, stored) {
  const p = String(stored || '').split('$');
  if (p.length !== 4 || p[0] !== 'pbkdf2-sha256') return { ok: false };
  const iter = +p[1];
  const out = await pbkdf2(await pepper(env, password), unb64(p[2]), iter);
  return { ok: safeEqual(b64(out), p[3]), stale: iter < PBKDF2_ITER };
}
/* a fixed fake hash so "no such user" takes as long as "wrong password" */
let dummy = null;
export async function burnTime(env, password) {
  if (!dummy) dummy = await hashPassword(env, 'novus-dummy-password-for-timing');
  await verifyPassword(env, password, dummy);
}

const COMMON = new Set(('password,password1,password123,123456789012,qwertyuiop,iloveyou,letmein,welcome,admin,administrator,' +
  'changeme,passw0rd,p@ssw0rd,p@ssword,qwerty123,abc123,111111111111,000000000000,123123123123,novus,novusfreight,' +
  'novusfreightinc,novus2026,novus2025,novus123,binondo,escolta,manila,philippines,pilipinas,mahalkita,iloveyou123').split(','));
/* NIST SP 800-63B: length matters, no forced symbols; block common and personal passwords. */
export function passwordProblem(pw, email, name) {
  pw = String(pw || '');
  if (pw.length < 12) return 'Use at least 12 characters. A short sentence you can remember works well.';
  if (pw.length > 128) return 'Please use 128 characters or fewer.';
  const low = pw.toLowerCase(), flat = low.replace(/[^a-z0-9]/g, '');
  // common word + only digits after it (e.g. "NovusFreight2026!") counts as common too
  const commonish = (w) => [...COMMON].some((c) => c.length >= 5 && w.startsWith(c) && /^\d*$/.test(w.slice(c.length)));
  if (COMMON.has(low) || commonish(flat)) return 'That password is too common. Please choose another.';
  if (/^(.)\1+$/.test(pw)) return 'That password is too easy to guess.';
  const local = String(email || '').split('@')[0].toLowerCase();
  if (local.length >= 4 && low.includes(local)) return 'Please don’t use your email name in the password.';
  const first = String(name || '').trim().split(/\s+/)[0].toLowerCase();
  if (first.length >= 4 && flat.startsWith(first) && /^\d*$/.test(flat.slice(first.length))) return 'Please don’t use just your name.';
  return '';
}
export function tempPassword() {
  // 4 groups of 4 from an alphabet without look-alike characters (no 0/O, 1/l/I)
  const A = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const r = randomBytes(16);
  let s = '';
  for (let i = 0; i < 16; i++) { s += A[r[i] % A.length]; if (i % 4 === 3 && i < 15) s += '-'; }
  return s;
}

/* ---------------- encryption of 2-step secrets (AES-GCM) ---------------- */
async function aesKey(env) {
  return crypto.subtle.importKey('raw', unb64(env.ENCRYPTION_KEY), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function encrypt(env, text) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), enc.encode(text));
  return b64(iv) + '.' + b64(ct);
}
export async function decrypt(env, blob) {
  const [iv, ct] = String(blob).split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aesKey(env), unb64(ct));
  return new TextDecoder().decode(pt);
}

/* ---------------- TOTP (RFC 6238): 6 digits, 30 seconds, SHA-1 (what phone apps expect) ---------------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes) {
  let bits = 0, val = 0, out = '';
  for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
export function unbase32(s) {
  s = String(s).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, val = 0; const out = [];
  for (const c of s) { val = (val << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}
export function newTotpSecret() { return base32(randomBytes(20)); }
export async function totpAt(secret, step) {
  const msg = new Uint8Array(8);
  let x = step;
  for (let i = 7; i >= 0; i--) { msg[i] = x & 255; x = Math.floor(x / 256); }
  const h = await hmac(unbase32(secret), msg, 'SHA-1');
  const o = h[19] & 15;
  const code = ((h[o] & 127) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1000000;
  return String(code).padStart(6, '0');
}
/* returns the matching time step (to block re-use), or 0 if the code is wrong */
export async function verifyTotp(secret, code, lastStep, now = Date.now()) {
  code = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) return 0;
  const cur = Math.floor(now / 30000);
  for (const d of [0, -1, 1]) {
    const st = cur + d;
    if (st <= lastStep) continue;
    if (safeEqual(await totpAt(secret, st), code)) return st;
  }
  return 0;
}
