/* =====================================================================
   NOVUS PLATFORM · Cloudflare Worker (live version)
   ---------------------------------------------------------------------
   One Worker serves the whole site AND the API from the same address, so
   the sign-in cookie never has to cross sites.

   - Public pages (website, Novus AI, tracking, quote, careers, privacy) are open.
   - Staff pages are checked HERE, on the server, before the page is sent:
       no session -> sign-in page; wrong role -> "no access" page.
     Hiding links is only for neatness; the server check is the real lock.
   - API: sign-in (+ 2-step codes), staff accounts (admin), shipment data,
     public tracking (one shipment at a time, customer name partly hidden).

   Secrets (set with `wrangler secret put NAME`, never in the code):
     PASSWORD_PEPPER  long random text (32+ characters)
     ENCRYPTION_KEY   32 random bytes, base64 (encrypts 2-step secrets)
     SETUP_TOKEN      one-time token to create the first admin (remove after)
   ===================================================================== */
import '../js/db.js';                       // the same shipment rules the pages use (sets globalThis.ShipmentDB)
import * as S from './security.js';
import { ROLES, PAGES, NEEDS_2FA, CAN, parseRoles, allowed, pagesFor, homeFor } from './roles.js';

const COOKIE = '__Host-nv_sess';
const SDB = () => globalThis.ShipmentDB._server;
const HIDDEN_LIVE = new Set(['data/shipments.json']);       // demo sample data is not served live
const STAFF_LINKS = Object.keys(PAGES).filter((p) => p !== 'account.html');
const MAX_BODY = 2 * 1024 * 1024;
const LOCK_AFTER = 5, LOCK_MIN = 15;

/* ------------------------------------------------------------------ helpers */
const now = () => Date.now();
function cfg(env) {
  return {
    idleMs: (+env.IDLE_MINUTES || 30) * 60000,
    absMs: (+env.SESSION_HOURS || 12) * 3600000,
  };
}
function ipOf(req) { return req.headers.get('CF-Connecting-IP') || req.headers.get('X-Forwarded-For') || 'local'; }
function secHeaders(h, opts = {}) {
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('X-Frame-Options', 'DENY');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  h.set('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
  if (opts.private) { h.set('Cache-Control', 'no-store'); h.set('X-Robots-Tag', 'noindex, nofollow'); }
  return h;
}
function json(data, status = 200, extra = {}) {
  const h = new Headers({ 'Content-Type': 'application/json; charset=utf-8', ...extra });
  return new Response(JSON.stringify(data), { status, headers: secHeaders(h, { private: true }) });
}
const err = (status, message, extra) => json({ error: message, ...(extra || {}) }, status);
function redirect(to, extra = {}) {
  const h = new Headers({ Location: to, ...extra });
  return new Response(null, { status: 302, headers: secHeaders(h, { private: true }) });
}
function sessionCookie(token) { return `${COOKIE}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict`; }
const CLEAR_COOKIE = `${COOKIE}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`;
function readCookie(req, name) {
  const c = req.headers.get('Cookie') || '';
  for (const part of c.split(';')) { const i = part.indexOf('='); if (i > -1 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim(); }
  return '';
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function maskName(n) {
  return String(n || '').split(/\s+/).filter(Boolean).map((w) => (w.length <= 2 ? w : w.slice(0, 2) + '•••')).join(' ');
}
function cleanEmail(e) { return String(e || '').trim().toLowerCase(); }
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

async function audit(env, req, user, action, detail, emailOverride) {
  try {
    await env.DB.prepare('INSERT INTO audit (at, user_id, email, action, detail, ip) VALUES (?,?,?,?,?,?)')
      .bind(now(), user ? user.id : null, emailOverride || (user ? user.email : null), action, detail ? String(detail).slice(0, 500) : null, ipOf(req)).run();
  } catch (e) { console.error('audit failed', e); }
}

/* fixed-window rate limit; returns true when the request is allowed */
async function limit(env, key, max, windowSec) {
  const win = Math.floor(now() / 1000 / windowSec);
  const row = await env.DB.prepare(
    'INSERT INTO rate_limits (k, win, n) VALUES (?, ?, 1) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN rate_limits.win = excluded.win THEN rate_limits.n + 1 ELSE 1 END, win = excluded.win RETURNING n'
  ).bind(key, win).first();
  return !row || row.n <= max;
}

async function housekeeping(env) {
  const t = now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ? OR last_seen < ?').bind(t, t - 7 * 864e5),
    env.DB.prepare('DELETE FROM mfa_tickets WHERE expires_at < ?').bind(t),
    env.DB.prepare('DELETE FROM rate_limits WHERE win < ?').bind(Math.floor(t / 1000 / 3600) - 48),
  ]);
}

/* ------------------------------------------------------------------ sessions */
async function getSession(req, env, touch = true) {
  const tok = readCookie(req, COOKIE);
  if (!tok || tok.length < 20 || tok.length > 100) return null;
  const idHash = await S.sha256hex(tok);
  const row = await env.DB.prepare(
    'SELECT s.id_hash, s.last_seen, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ?'
  ).bind(idHash).first();
  if (!row) return null;
  const t = now(), c = cfg(env);
  if (!row.active || t > row.expires_at || t - row.last_seen > c.idleMs) {
    await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(idHash).run();
    return null;
  }
  if (touch && t - row.last_seen > 30000) await env.DB.prepare('UPDATE sessions SET last_seen = ? WHERE id_hash = ?').bind(t, idHash).run();
  const roles = parseRoles(row.roles);
  return {
    idHash,
    user: row,
    roles,
    mustChange: !!row.must_change,
    needs2fa: !row.totp_secret && roles.some((r) => NEEDS_2FA.includes(r)),
  };
}
const setupDone = (s) => s && !s.mustChange && !s.needs2fa;

async function createSession(env, req, user) {
  const token = S.randomToken(32), t = now();
  const idHash = await S.sha256hex(token);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO sessions (id_hash, user_id, created_at, last_seen, expires_at, ip, ua) VALUES (?,?,?,?,?,?,?)')
      .bind(idHash, user.id, t, t, t + cfg(env).absMs, ipOf(req), (req.headers.get('User-Agent') || '').slice(0, 200)),
    env.DB.prepare('UPDATE users SET last_login = ?, failed = 0, locked_until = 0 WHERE id = ?').bind(t, user.id),
  ]);
  return token;
}
async function killSessions(env, userId, exceptHash) {
  if (exceptHash) await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id_hash != ?').bind(userId, exceptHash).run();
  else await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
}

function meOf(s, env) {
  const u = s.user;
  return {
    name: u.name, email: u.email, roles: s.roles, roleNames: s.roles.map((r) => ROLES[r]),
    pages: pagesFor(s.roles), home: homeFor(s.roles), twoStep: !!u.totp_secret,
    twoStepRequired: s.roles.some((r) => NEEDS_2FA.includes(r)),
    mustChange: s.mustChange, needs2fa: s.needs2fa, idleMinutes: cfg(env).idleMs / 60000,
  };
}
function nextFor(s, wanted) {
  if (!setupDone(s)) return 'account.html';
  return wanted && PAGES[wanted] && allowed(s.roles, PAGES[wanted]) ? wanted : homeFor(s.roles);
}

/* ------------------------------------------------------------------ pages */
function noAccessPage(s) {
  const home = homeFor(s.roles);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>No access · Novus Freight Inc.</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.6 system-ui,-apple-system,Segoe UI,sans-serif;background:#f4f5f9;color:#0a0f44;padding:16px}main{max-width:440px;background:#fff;border-radius:18px;padding:32px;box-shadow:0 20px 60px -30px rgba(10,15,68,.35)}h1{font-size:22px;margin:0 0 8px}p{color:#5b6178;margin:0 0 20px}a{display:inline-block;background:#0a0f44;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:700}@media(prefers-color-scheme:dark){body{background:#0b0e24;color:#eef0ff}main{background:#151a3a}p{color:#a9aecb}a{background:#3b5bfd}}</style></head>
<body><main><h1>This page isn’t part of your role</h1><p>You are signed in as ${esc(s.user.name)} (${esc(s.roles.map((r) => ROLES[r]).join(', ') || 'no role')}). If you need this page, ask a Novus admin to add the right role to your account.</p><a href="${home}">Go to my page</a></main></body></html>`;
  return new Response(html, { status: 403, headers: secHeaders(new Headers({ 'Content-Type': 'text/html; charset=utf-8' }), { private: true }) });
}

/* public pages: when nobody is signed in, drop the team links and show "Staff sign-in" */
function stripStaffLinks(res) {
  let rw = new HTMLRewriter();
  for (const p of STAFF_LINKS) rw = rw.on(`a[href="${p}"]`, { element(e) { e.remove(); } });
  return rw
    .on('nav.links .sep', { element(e) { e.remove(); } })
    .on('nav.links .team', { element(e) { e.remove(); } })
    .on('nav.mnav small', { element(e) { e.remove(); } })
    .on('footer nav', { element(e) { e.append('<a href="login.html">Staff sign-in</a>', { html: true }); } })
    .transform(res);
}
function addStaffScript(res) {
  return new HTMLRewriter()
    .on('body', { element(e) { e.append('<script src="js/staff.js?v=1"></script>', { html: true }); } })
    .transform(res);
}

async function servePage(req, env, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: secHeaders(new Headers()) });
  let name;
  try { name = decodeURIComponent(url.pathname).replace(/^\/+/, ''); } catch (e) { return new Response('Bad request', { status: 400 }); }
  if (name === '') name = 'index.html';
  // only plain file paths: no "..", no "//", no odd characters (stops tricks around the page check)
  if (!/^[A-Za-z0-9][A-Za-z0-9._\-\/]*$/.test(name) || name.includes('..') || name.includes('//') || name.endsWith('/')) {
    return new Response('Not found', { status: 404, headers: secHeaders(new Headers()) });
  }
  const lower = name.toLowerCase();

  if (lower === 'js/config.js') {
    return new Response('window.NOVUS_LIVE = true;\n', { headers: secHeaders(new Headers({ 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache' })) });
  }
  if (HIDDEN_LIVE.has(lower) || lower.startsWith('server/') || lower.startsWith('node_modules/')) {
    return new Response('Not found', { status: 404, headers: secHeaders(new Headers()) });
  }
  if (lower === 'setup.html') {
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
    if (c.n > 0 || !env.SETUP_TOKEN) return new Response('Not found', { status: 404, headers: secHeaders(new Headers()) });
  }

  const s = await getSession(req, env);
  const need = PAGES[lower];
  if (need) {
    if (!s) return redirect('login.html?next=' + encodeURIComponent(lower));
    if (!setupDone(s) && lower !== 'account.html') return redirect('account.html');
    if (!allowed(s.roles, need)) return noAccessPage(s);
  }
  if (lower === 'login.html' && setupDone(s)) {
    return redirect(nextFor(s, url.searchParams.get('next')));
  }

  const asset = await env.ASSETS.fetch(new Request(new URL('/' + name, url.origin), { method: req.method, headers: req.headers }));
  let res = new Response(asset.body, asset);
  secHeaders(res.headers, { private: !!need || lower === 'login.html' || lower === 'setup.html' });
  const isHtml = (res.headers.get('Content-Type') || '').includes('text/html');
  if (isHtml && res.status === 200) {
    if (need) res = addStaffScript(res);
    else if (!setupDone(s)) res = stripStaffLinks(res);
  }
  return res;
}

/* ------------------------------------------------------------------ API */
async function readJson(req) {
  const len = +(req.headers.get('Content-Length') || 0);
  if (len > MAX_BODY) throw Object.assign(new Error('Too large'), { status: 413 });
  const text = await req.text();
  if (text.length > MAX_BODY) throw Object.assign(new Error('Too large'), { status: 413 });
  if (!text) return {};
  try { return JSON.parse(text); } catch (e) { throw Object.assign(new Error('Bad JSON'), { status: 400 }); }
}

/* Requests that change something must come from our own pages (CSRF protection on top of SameSite=Strict). */
function sameOrigin(req, url) {
  const o = req.headers.get('Origin');
  if (o) return o === url.origin;
  const site = req.headers.get('Sec-Fetch-Site');
  return site === 'same-origin';
}

async function requireStaff(req, env, rolesNeeded) {
  const s = await getSession(req, env);
  if (!s) return { res: err(401, 'Please sign in again.', { signin: true }) };
  if (!setupDone(s)) return { res: err(403, 'Please finish setting up your account first.', { setup: true }) };
  if (rolesNeeded && !allowed(s.roles, rolesNeeded)) return { res: err(403, 'Your role does not include this.') };
  return { s };
}

async function api(req, env, url, ctx) {
  const path = url.pathname.replace(/\/+$/, '');
  const m = req.method;
  const bearer = (req.headers.get('Authorization') || '').match(/^Bearer\s+(\S+)$/i);

  if (m !== 'GET' && m !== 'HEAD') {
    if (!bearer && !sameOrigin(req, url)) return err(403, 'Request blocked.');
    if (!(req.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return err(415, 'Send JSON.');
  }
  let body = {};
  if (m === 'POST') body = await readJson(req);
  const ip = ipOf(req);

  /* ---------- first admin (only while there are no users) ---------- */
  if (path === '/api/setup' && m === 'POST') {
    if (!await limit(env, 'setup:' + ip, 10, 3600)) return err(429, 'Too many tries. Please wait an hour.');
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
    if (c.n > 0 || !env.SETUP_TOKEN || env.SETUP_TOKEN.length < 24) return err(404, 'Not found.');
    if (!S.safeEqual(String(body.token || ''), env.SETUP_TOKEN)) { await audit(env, req, null, 'setup_failed'); return err(403, 'The setup code is not right.'); }
    const email = cleanEmail(body.email), name = String(body.name || '').trim().slice(0, 80);
    if (!EMAIL_RE.test(email) || !name) return err(400, 'Please enter a name and a valid email.');
    const p = S.passwordProblem(body.password, email, name);
    if (p) return err(400, p);
    await env.DB.prepare('INSERT INTO users (email, name, roles, pass_hash, must_change, created_at) VALUES (?,?,?,?,0,?)')
      .bind(email, name, 'admin,management', await S.hashPassword(env, body.password), now()).run();
    await audit(env, req, null, 'setup_admin_created', name, email);
    return json({ ok: true });
  }

  /* ---------- sign in ---------- */
  if (path === '/api/auth/login' && m === 'POST') {
    const GENERIC = 'The email or password is not right. After 5 wrong tries the account locks for 15 minutes.';
    if (!await limit(env, 'login-ip:' + ip, +env.LOGIN_IP_LIMIT || 20, 900)) return err(429, 'Too many sign-in tries from this network. Please wait 15 minutes.');
    const email = cleanEmail(body.email), password = String(body.password || '');
    if (!email || !password || password.length > 200) return err(400, 'Please enter your email and password.');
    ctx.waitUntil(Math.random() < 0.05 ? housekeeping(env).catch(() => {}) : Promise.resolve());
    const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
    if (!u || !u.active) {
      await S.burnTime(env, password);
      await audit(env, req, null, 'login_failed', u ? 'inactive account' : 'unknown email', email);
      return err(401, GENERIC);
    }
    if (u.locked_until > now()) {
      await S.burnTime(env, password);
      await audit(env, req, u, 'login_blocked_locked');
      return err(401, GENERIC);
    }
    const v = await S.verifyPassword(env, password, u.pass_hash);
    if (!v.ok) {
      const failed = u.failed + 1, lock = failed >= LOCK_AFTER;
      await env.DB.prepare('UPDATE users SET failed = ?, locked_until = ? WHERE id = ?')
        .bind(lock ? 0 : failed, lock ? now() + LOCK_MIN * 60000 : 0, u.id).run();
      await audit(env, req, u, lock ? 'account_locked' : 'login_failed', lock ? LOCK_AFTER + ' wrong passwords' : 'wrong password');
      return err(401, GENERIC);
    }
    if (v.stale) await env.DB.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').bind(await S.hashPassword(env, password), u.id).run();
    if (u.totp_secret) {
      const ticket = S.randomToken(32);
      await env.DB.batch([
        env.DB.prepare('UPDATE users SET failed = 0 WHERE id = ?').bind(u.id),
        env.DB.prepare('INSERT INTO mfa_tickets (id_hash, user_id, expires_at) VALUES (?,?,?)').bind(await S.sha256hex(ticket), u.id, now() + 5 * 60000),
      ]);
      return json({ twoStep: true, ticket });
    }
    const token = await createSession(env, req, u);
    await audit(env, req, u, 'login');
    const s = { user: u, roles: parseRoles(u.roles), mustChange: !!u.must_change, needs2fa: parseRoles(u.roles).some((r) => NEEDS_2FA.includes(r)) };
    return json({ ok: true, next: nextFor(s, body.next) }, 200, { 'Set-Cookie': sessionCookie(token) });
  }

  if (path === '/api/auth/2step' && m === 'POST') {
    if (!await limit(env, 'mfa-ip:' + ip, 30, 900)) return err(429, 'Too many tries. Please wait 15 minutes.');
    const th = await S.sha256hex(String(body.ticket || ''));
    const t = await env.DB.prepare('SELECT * FROM mfa_tickets WHERE id_hash = ?').bind(th).first();
    if (!t || t.expires_at < now() || t.attempts >= 5) {
      if (t) await env.DB.prepare('DELETE FROM mfa_tickets WHERE id_hash = ?').bind(th).run();
      return err(401, 'This sign-in timed out. Please enter your email and password again.', { restart: true });
    }
    const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(t.user_id).first();
    if (!u || !u.active || !u.totp_secret) return err(401, 'Please sign in again.', { restart: true });
    const step = await S.verifyTotp(await S.decrypt(env, u.totp_secret), body.code, u.totp_last_step);
    if (!step) {
      await env.DB.prepare('UPDATE mfa_tickets SET attempts = attempts + 1 WHERE id_hash = ?').bind(th).run();
      await audit(env, req, u, 'login_failed', 'wrong 2-step code');
      return err(401, 'That code is not right. Use the newest 6-digit code from your authenticator app.');
    }
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET totp_last_step = ? WHERE id = ?').bind(step, u.id),
      env.DB.prepare('DELETE FROM mfa_tickets WHERE id_hash = ?').bind(th),
    ]);
    const token = await createSession(env, req, u);
    await audit(env, req, u, 'login', 'with 2-step code');
    const s = { user: u, roles: parseRoles(u.roles), mustChange: !!u.must_change, needs2fa: false };
    return json({ ok: true, next: nextFor(s, body.next) }, 200, { 'Set-Cookie': sessionCookie(token) });
  }

  if (path === '/api/auth/logout' && m === 'POST') {
    const s = await getSession(req, env, false);
    if (s) { await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(s.idHash).run(); await audit(env, req, s.user, 'logout', body.reason === 'idle' ? 'signed out after no activity' : ''); }
    return json({ ok: true }, 200, { 'Set-Cookie': CLEAR_COOKIE });
  }

  /* ---------- my account (works while setup is unfinished) ---------- */
  if (path.startsWith('/api/auth/')) {
    const s = await getSession(req, env);
    if (!s) return err(401, 'Please sign in again.', { signin: true });
    const u = s.user;

    if (path === '/api/auth/me' && m === 'GET') return json(meOf(s, env));

    if (path === '/api/auth/password' && m === 'POST') {
      if (!await limit(env, 'pw:' + u.id, 10, 900)) return err(429, 'Too many tries. Please wait 15 minutes.');
      const v = await S.verifyPassword(env, String(body.current || ''), u.pass_hash);
      if (!v.ok) { await audit(env, req, u, 'password_change_failed', 'wrong current password'); return err(400, 'Your current password is not right.'); }
      const p = S.passwordProblem(body.password, u.email, u.name);
      if (p) return err(400, p);
      if (String(body.password) === String(body.current)) return err(400, 'Please choose a password you haven’t used here before.');
      await env.DB.prepare('UPDATE users SET pass_hash = ?, must_change = 0 WHERE id = ?').bind(await S.hashPassword(env, body.password), u.id).run();
      await killSessions(env, u.id, s.idHash);
      await audit(env, req, u, 'password_changed');
      const s2 = await getSession(req, env, false);
      return json({ ok: true, me: meOf(s2, env) });
    }

    if (path === '/api/auth/2step/start' && m === 'POST') {
      const secret = S.newTotpSecret();
      await env.DB.prepare('UPDATE users SET totp_pending = ? WHERE id = ?').bind(await S.encrypt(env, secret), u.id).run();
      const label = encodeURIComponent('Novus Freight:' + u.email);
      return json({ secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent('Novus Freight')}&algorithm=SHA1&digits=6&period=30` });
    }
    if (path === '/api/auth/2step/confirm' && m === 'POST') {
      if (!await limit(env, '2fa-setup:' + u.id, 10, 900)) return err(429, 'Too many tries. Please wait 15 minutes.');
      if (!u.totp_pending) return err(400, 'Please start the setup again.');
      const secret = await S.decrypt(env, u.totp_pending);
      const step = await S.verifyTotp(secret, body.code, 0);
      if (!step) return err(400, 'That code is not right. Check that your phone’s clock is correct and use the newest code.');
      await env.DB.prepare('UPDATE users SET totp_secret = totp_pending, totp_pending = NULL, totp_last_step = ? WHERE id = ?').bind(step, u.id).run();
      await killSessions(env, u.id, s.idHash);
      await audit(env, req, u, '2step_on');
      return json({ ok: true, me: meOf(await getSession(req, env, false), env) });
    }
    if (path === '/api/auth/2step/off' && m === 'POST') {
      if (s.roles.some((r) => NEEDS_2FA.includes(r))) return err(403, 'Your role needs 2-step sign-in, so it can’t be turned off.');
      const v = await S.verifyPassword(env, String(body.password || ''), u.pass_hash);
      if (!v.ok) return err(400, 'Your password is not right.');
      await env.DB.prepare('UPDATE users SET totp_secret = NULL, totp_pending = NULL WHERE id = ?').bind(u.id).run();
      await audit(env, req, u, '2step_off');
      return json({ ok: true, me: meOf(await getSession(req, env, false), env) });
    }
    return err(404, 'Not found.');
  }

  /* ---------- public tracking: one shipment, name partly hidden ---------- */
  if (path === '/api/track' && m === 'GET') {
    if (!await limit(env, 'track:' + ip, 60, 600)) return err(429, 'Too many look-ups. Please wait a few minutes.');
    const q = String(url.searchParams.get('q') || '').slice(0, 80);
    const X = SDB();
    const nos = new Set(), keys = new Set();
    const mm = q.toUpperCase().match(/\bNVF[\s-]?(\d{4,6})\b/);
    if (mm) nos.add('NVF-' + mm[1]);
    const words = q.split(/\s+/).filter(Boolean);
    [q, ...words, ...words.slice(1).map((w, i) => words[i] + w)].forEach((w) => { const k = X.key(w); if (k.length >= 5 && k.length <= 30) keys.add(k); });
    const N = [...nos].slice(0, 2), K = [...keys].slice(0, 12);
    if (!N.length && !K.length) return json({ shipment: null });
    const ph = (a) => a.map(() => '?').join(',') || "''";
    const row = await env.DB.prepare(`SELECT data FROM shipments WHERE tracking_no IN (${ph(N)}) OR hbl_key IN (${ph(K)}) OR container_key IN (${ph(K)}) LIMIT 1`)
      .bind(...N, ...K, ...K).first();
    if (!row) return json({ shipment: null });
    const rec = JSON.parse(row.data);
    rec.consignee = maskName(rec.consignee);
    return json({ shipment: rec });
  }

  /* ---------- shipment database ---------- */
  if (path === '/api/shipments' && m === 'GET') {
    const g = await requireStaff(req, env, CAN.readShipments); if (g.res) return g.res;
    const r = await env.DB.prepare('SELECT data FROM shipments ORDER BY updated_at DESC LIMIT 5000').all();
    return json({ shipments: r.results.map((x) => JSON.parse(x.data)) });
  }
  if (path === '/api/shipments' && m === 'POST') {
    let actor = null, keyRow = null;
    if (bearer) {
      if (!await limit(env, 'apikey-ip:' + ip, 120, 60)) return err(429, 'Too many requests.');
      keyRow = await env.DB.prepare('SELECT * FROM api_keys WHERE key_hash = ? AND revoked = 0').bind(await S.sha256hex(bearer[1])).first();
      if (!keyRow) { await audit(env, req, null, 'api_key_rejected'); return err(401, 'Unknown or revoked API key.'); }
      ctx.waitUntil(env.DB.prepare('UPDATE api_keys SET last_used = ? WHERE id = ?').bind(now(), keyRow.id).run());
    } else {
      const g = await requireStaff(req, env, CAN.writeShipments); if (g.res) return g.res;
      actor = g.s.user;
    }
    const X = SDB();
    const rows = Array.isArray(body.rows) ? body.rows : X.bodyToRows(body);
    if (!rows.length) return err(400, 'No shipments in the request.');
    if (rows.length > 5000) return err(413, 'Please send 5,000 rows or fewer at a time.');
    const nos = [...new Set(rows.map((r) => X.normNo(X.mapRow(r).tracking_no)).filter(Boolean))];
    const existing = [];
    for (let i = 0; i < nos.length; i += 90) {
      const part = nos.slice(i, i + 90);
      const r = await env.DB.prepare(`SELECT data FROM shipments WHERE tracking_no IN (${part.map(() => '?').join(',')})`).bind(...part).all();
      r.results.forEach((x) => existing.push(JSON.parse(x.data)));
    }
    // load + apply + collect happen with no "await" in between, so requests can't mix their data
    X.load(existing);
    const dry = url.searchParams.get('dry') === '1';
    const res = X.run(rows, dry);
    const recs = dry ? [] : res.touched.map((no) => X.raw(no)).filter(Boolean);
    X.load([]);
    if (recs.length) {
      const st = recs.map((r) => env.DB.prepare(
        'INSERT INTO shipments (tracking_no, hbl_key, container_key, status, updated_at, data) VALUES (?,?,?,?,?,?) ' +
        'ON CONFLICT(tracking_no) DO UPDATE SET hbl_key = excluded.hbl_key, container_key = excluded.container_key, status = excluded.status, updated_at = excluded.updated_at, data = excluded.data'
      ).bind(r.tracking_no, X.key(r.hbl_no) || null, X.key(r.container_no) || null, r.status, r.updated_at || '', JSON.stringify(r)));
      for (let i = 0; i < st.length; i += 50) await env.DB.batch(st.slice(i, i + 50));
      await audit(env, req, actor, 'shipments_saved', `${res.created} new, ${res.updated} updated, ${res.errors} skipped` + (keyRow ? ' (API key: ' + keyRow.label + ')' : ''), keyRow ? 'api:' + keyRow.prefix : undefined);
    }
    return json({ ...res, dry });
  }

  /* ---------- admin: staff accounts, activity log, API keys ---------- */
  if (path.startsWith('/api/admin/')) {
    const g = await requireStaff(req, env, CAN.admin); if (g.res) return g.res;
    const me = g.s.user;
    const sub = path.slice('/api/admin/'.length).split('/');

    if (sub[0] === 'users' && sub.length === 1 && m === 'GET') {
      const r = await env.DB.prepare('SELECT id, email, name, roles, active, must_change, totp_secret IS NOT NULL AS two_step, locked_until, last_login, created_at FROM users ORDER BY active DESC, name').all();
      const t = now();
      return json({ roles: ROLES, me: me.id, users: r.results.map((u) => ({ ...u, roles: parseRoles(u.roles), locked: u.locked_until > t, two_step: !!u.two_step, active: !!u.active, must_change: !!u.must_change })) });
    }
    if (sub[0] === 'users' && sub.length === 1 && m === 'POST') {
      const email = cleanEmail(body.email), name = String(body.name || '').trim().slice(0, 80);
      const roles = (Array.isArray(body.roles) ? body.roles : []).filter((r) => ROLES[r]);
      if (!name || !EMAIL_RE.test(email)) return err(400, 'Please enter a name and a valid email.');
      if (!roles.length) return err(400, 'Please choose at least one role.');
      const exists = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
      if (exists) return err(409, 'There is already an account with that email.');
      const temp = S.tempPassword();
      await env.DB.prepare('INSERT INTO users (email, name, roles, pass_hash, must_change, created_at) VALUES (?,?,?,?,1,?)')
        .bind(email, name, [...new Set(roles)].join(','), await S.hashPassword(env, temp), now()).run();
      await audit(env, req, me, 'user_created', `${name} <${email}> as ${roles.map((r) => ROLES[r]).join(', ')}`);
      return json({ ok: true, temp });
    }
    if (sub[0] === 'users' && /^\d+$/.test(sub[1] || '') && m === 'POST') {
      const id = +sub[1], action = sub[2] || 'update';
      const t = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
      if (!t) return err(404, 'No such account.');
      const who = `${t.name} <${t.email}>`;
      if (action === 'update') {
        const roles = Array.isArray(body.roles) ? [...new Set(body.roles.filter((r) => ROLES[r]))] : parseRoles(t.roles);
        const active = body.active === undefined ? !!t.active : !!body.active;
        const name = body.name ? String(body.name).trim().slice(0, 80) : t.name;
        if (!roles.length) return err(400, 'An account needs at least one role. To stop access, switch the account off instead.');
        if (id === me.id && (!roles.includes('admin') || !active)) return err(400, 'You can’t remove your own admin access or switch off your own account. Ask another admin.');
        if (parseRoles(t.roles).includes('admin') && (!roles.includes('admin') || !active)) {
          const c = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE active = 1 AND (',' || roles || ',') LIKE '%,admin,%' AND id != ?").bind(id).first();
          if (c.n < 1) return err(400, 'Novus must always have at least one active admin.');
        }
        await env.DB.prepare('UPDATE users SET roles = ?, active = ?, name = ? WHERE id = ?').bind(roles.join(','), active ? 1 : 0, name, id).run();
        const changedAccess = roles.join(',') !== parseRoles(t.roles).join(',') || active !== !!t.active;
        if (changedAccess) await killSessions(env, id);
        await audit(env, req, me, 'user_updated', `${who}: ${active ? 'active' : 'switched off'}, ${roles.map((r) => ROLES[r]).join(', ')}`);
        return json({ ok: true });
      }
      if (action === 'reset-password') {
        const temp = S.tempPassword();
        await env.DB.prepare('UPDATE users SET pass_hash = ?, must_change = 1, failed = 0, locked_until = 0 WHERE id = ?').bind(await S.hashPassword(env, temp), id).run();
        await killSessions(env, id);
        await audit(env, req, me, 'password_reset_by_admin', who);
        return json({ ok: true, temp });
      }
      if (action === 'reset-2step') {
        if (id === me.id) return err(400, 'Ask another admin to reset your own 2-step sign-in.');
        await env.DB.prepare('UPDATE users SET totp_secret = NULL, totp_pending = NULL, totp_last_step = 0 WHERE id = ?').bind(id).run();
        await killSessions(env, id);
        await audit(env, req, me, '2step_reset_by_admin', who);
        return json({ ok: true });
      }
      if (action === 'unlock') {
        await env.DB.prepare('UPDATE users SET failed = 0, locked_until = 0 WHERE id = ?').bind(id).run();
        await audit(env, req, me, 'user_unlocked', who);
        return json({ ok: true });
      }
      if (action === 'signout') {
        await killSessions(env, id, id === me.id ? g.s.idHash : null);
        await audit(env, req, me, 'user_signed_out_everywhere', who);
        return json({ ok: true });
      }
      return err(404, 'Not found.');
    }
    if (sub[0] === 'audit' && m === 'GET') {
      const r = await env.DB.prepare('SELECT at, email, action, detail, ip FROM audit ORDER BY id DESC LIMIT 300').all();
      return json({ entries: r.results });
    }
    if (sub[0] === 'keys' && sub.length === 1 && m === 'GET') {
      const r = await env.DB.prepare('SELECT id, label, prefix, created_at, last_used, revoked FROM api_keys ORDER BY revoked, id DESC').all();
      return json({ keys: r.results.map((k) => ({ ...k, revoked: !!k.revoked })) });
    }
    if (sub[0] === 'keys' && sub.length === 1 && m === 'POST') {
      const label = String(body.label || '').trim().slice(0, 60);
      if (!label) return err(400, 'Please name the key (for example, “Novus ERP”).');
      const key = 'nvk_' + S.randomToken(30);
      await env.DB.prepare('INSERT INTO api_keys (label, key_hash, prefix, created_by, created_at) VALUES (?,?,?,?,?)')
        .bind(label, await S.sha256hex(key), key.slice(0, 10), me.id, now()).run();
      await audit(env, req, me, 'api_key_created', label);
      return json({ ok: true, key });
    }
    if (sub[0] === 'keys' && /^\d+$/.test(sub[1] || '') && sub[2] === 'revoke' && m === 'POST') {
      await env.DB.prepare('UPDATE api_keys SET revoked = 1 WHERE id = ?').bind(+sub[1]).run();
      await audit(env, req, me, 'api_key_revoked', '#' + sub[1]);
      return json({ ok: true });
    }
    return err(404, 'Not found.');
  }

  return err(404, 'Not found.');
}

/* ------------------------------------------------------------------ entry */
function configProblem(env) {
  if (!env.DB || !env.ASSETS) return 'missing DB or ASSETS binding';
  if (!env.PASSWORD_PEPPER || env.PASSWORD_PEPPER.length < 32) return 'PASSWORD_PEPPER secret missing or too short';
  try { if (S.unb64(env.ENCRYPTION_KEY || '').length !== 32) return 'ENCRYPTION_KEY must be 32 bytes, base64'; } catch (e) { return 'ENCRYPTION_KEY is not base64'; }
  return '';
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const bad = configProblem(env);
    if (bad) { console.error('Config problem: ' + bad); return new Response('The server is not set up yet.', { status: 503, headers: secHeaders(new Headers()) }); }
    try {
      if (url.pathname.startsWith('/api/')) return await api(req, env, url, ctx);
      return await servePage(req, env, url);
    } catch (e) {
      if (e && e.status) return err(e.status, e.message);
      console.error(e && e.stack || e);
      return url.pathname.startsWith('/api/') ? err(500, 'Something went wrong. Please try again.') : new Response('Something went wrong.', { status: 500, headers: secHeaders(new Headers()) });
    }
  },
};
