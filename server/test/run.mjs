/* Novus platform · security and role tests against a local Worker.
   Run:  npm test      (starts `wrangler dev` on port 8790 with a fresh local database)
   Each check prints PASS/FAIL; the process exits 1 if anything failed. */
import { spawn, execSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 8790, BASE = `http://localhost:${PORT}`;
const VARS = Object.fromEntries(readFileSync(path.join(ROOT, '.dev.vars'), 'utf8').split(/\r?\n/).filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const WIN = process.platform === 'win32';
const NPX = WIN ? 'npx.cmd' : 'npx';
const sh = (cmd) => execSync(cmd, { cwd: ROOT, stdio: 'pipe', windowsHide: true, shell: true }).toString();

let pass = 0, fail = 0;
function check(name, ok, info) {
  if (ok) { pass++; console.log('  PASS ' + name); } else { fail++; console.log('  FAIL ' + name + (info !== undefined ? '  -> ' + JSON.stringify(info).slice(0, 300) : '')); }
}
function section(t) { console.log('\n' + t); }

/* ---------- tiny client with its own cookie jar ---------- */
class Client {
  constructor() { this.cookie = ''; }
  async req(method, p, body, headers = {}) {
    const h = { ...headers };
    if (this.cookie) h.Cookie = this.cookie;
    if (body !== undefined) { h['Content-Type'] = h['Content-Type'] || 'application/json'; if (!('Origin' in h)) h.Origin = BASE; }
    const r = await fetch(BASE + p, { method, headers: h, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)), redirect: 'manual' });
    const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
    for (const c of sc) {
      const kv = c.split(';')[0];
      if (/Max-Age=0/i.test(c)) this.cookie = ''; else this.cookie = kv;
      this.lastSetCookie = c;
    }
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch (e) { }
    return { status: r.status, headers: r.headers, text, json };
  }
  get(p, h) { return this.req('GET', p, undefined, h); }
  post(p, b, h) { return this.req('POST', p, b === undefined ? {} : b, h); }
}

/* ---------- TOTP (same maths as the phone apps) ---------- */
function b32decode(s) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, val = 0; const out = [];
  for (const c of s.replace(/[^A-Z2-7]/g, '')) { val = (val << 5) | A.indexOf(c); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function totp(secret, offset = 0) {
  const step = Math.floor(Date.now() / 30000) + offset, msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', b32decode(secret)).update(msg).digest(), o = h[19] & 15;
  return String(((h[o] & 127) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1000000).padStart(6, '0');
}
const d1 = (sql) => sh(`${NPX} wrangler d1 execute novus --local --command "${sql.replace(/"/g, '\\"')}"`);

async function waitUp() {
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(BASE + '/privacy.html'); if (r.status) return; } catch (e) { }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('wrangler dev did not start');
}

async function main() {
  // fresh local database
  rmSync(path.join(ROOT, '.wrangler', 'state', 'v3', 'd1'), { recursive: true, force: true });
  sh(`${NPX} wrangler d1 execute novus --local --file server/schema.sql`);
  const dev = spawn(NPX, ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--show-interactive-dev-session=false'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, shell: WIN });
  let devLog = ''; dev.stdout.on('data', (d) => { devLog += d; }); dev.stderr.on('data', (d) => { devLog += d; });
  try {
    await waitUp();
    await run();
  } catch (e) {
    fail++; console.log('CRASH', e && e.stack || e); console.log(devLog.slice(-3000));
  } finally {
    if (WIN) { try { execSync(`taskkill /pid ${dev.pid} /T /F`, { stdio: 'ignore', windowsHide: true }); } catch (e) { } } else dev.kill('SIGTERM');
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

const STRONG = 'Blue cargo ships at dawn 7';
const STRONG2 = 'Escolta bridge morning tea 42';

async function run() {
  const anon = new Client();

  section('1. Security headers and hidden files');
  let r = await anon.get('/');
  check('home page loads', r.status === 200);
  check('blocks framing (clickjacking)', r.headers.get('x-frame-options') === 'DENY' && /frame-ancestors 'none'/.test(r.headers.get('content-security-policy') || ''));
  check('HSTS + nosniff + referrer policy', !!r.headers.get('strict-transport-security') && r.headers.get('x-content-type-options') === 'nosniff' && !!r.headers.get('referrer-policy'));
  check('public page has no staff links when signed out', !/href="dashboard\.html"/.test(r.text) && !/href="applicants\.html"/.test(r.text) && /href="login\.html"/.test(r.text));
  r = await anon.get('/js/config.js');
  check('live switch is on', /NOVUS_LIVE = true/.test(r.text));
  for (const p of ['/data/shipments.json', '/server/worker.js', '/server/schema.sql', '/.dev.vars', '/wrangler.jsonc', '/package.json', '/node_modules/wrangler/package.json']) {
    r = await anon.get(p); check('not served: ' + p, r.status === 404, r.status);
  }

  section('2. Staff pages are locked when signed out');
  for (const p of ['/dashboard.html', '/updates.html', '/boardroom.html', '/applicants.html', '/visibility.html', '/staff.html', '/account.html', '/Dashboard.html', '/%64ashboard.html', '/DASHBOARD.HTML']) {
    r = await anon.get(p);
    check('redirects to sign-in: ' + p, r.status === 302 && /^login\.html\?next=/.test(r.headers.get('location') || ''), [r.status, r.headers.get('location')]);
  }
  for (const p of ['/dashboard.html/', '/dashboard.html;x', '/./dashboard.html', '/x/../dashboard.html', '/dashboard', '/dashboard.html%00']) {
    r = await anon.get(p);
    check('no way around the check: ' + p, r.status === 302 || r.status === 404 || r.status === 400, r.status);
    check('  ...and no page content: ' + p, !/AI briefing/.test(r.text));
  }
  for (const [m, p] of [['GET', '/api/shipments'], ['GET', '/api/admin/users'], ['GET', '/api/admin/audit'], ['GET', '/api/auth/me']]) {
    r = await anon.req(m, p);
    check(`API needs sign-in: ${m} ${p}`, r.status === 401, r.status);
  }

  section('3. First admin setup (one time only)');
  r = await anon.get('/setup.html'); check('setup page shows while there are no accounts', r.status === 200);
  r = await anon.post('/api/setup', { token: 'wrong-token-wrong-token-wrong', name: 'Admin', email: 'admin@novus.test', password: STRONG });
  check('wrong setup code refused', r.status === 403, r.json);
  r = await anon.post('/api/setup', { token: VARS.SETUP_TOKEN, name: 'Chris Admin', email: 'admin@novus.test', password: 'short' });
  check('weak password refused at setup', r.status === 400, r.json);
  r = await anon.post('/api/setup', { token: VARS.SETUP_TOKEN, name: 'Chris Admin', email: 'Admin@Novus.test', password: STRONG });
  check('first admin created', r.status === 200, r.json);
  r = await anon.post('/api/setup', { token: VARS.SETUP_TOKEN, name: 'Evil', email: 'evil@x.test', password: STRONG });
  check('setup can’t be used again', r.status === 404, r.json);
  r = await anon.get('/setup.html'); check('setup page gone', r.status === 404);

  section('4. Sign-in, cookie and forced 2-step for admins');
  const admin = new Client();
  r = await admin.post('/api/auth/login', { email: 'admin@novus.test', password: 'Wrong password here' });
  check('wrong password refused with a general message', r.status === 401 && !/admin@novus/.test(r.text), r.json);
  r = await admin.post('/api/auth/login', { email: 'nobody@novus.test', password: STRONG });
  const unknownMsg = r.json && r.json.error;
  r = await admin.post('/api/auth/login', { email: 'admin@novus.test', password: 'Wrong password here' });
  check('unknown email and wrong password give the SAME message', unknownMsg === (r.json && r.json.error));
  r = await admin.post('/api/auth/login', { email: 'ADMIN@novus.test ', password: STRONG });
  check('correct sign-in works (email not case-sensitive)', r.status === 200 && r.json.ok, r.json);
  const sc = admin.lastSetCookie || '';
  check('cookie is __Host-, Secure, HttpOnly, SameSite=Strict', /^__Host-nv_sess=/.test(sc) && /Secure/i.test(sc) && /HttpOnly/i.test(sc) && /SameSite=Strict/i.test(sc) && /Path=\//.test(sc) && !/Domain=/i.test(sc), sc);
  check('admin is sent to set up 2-step first', r.json.next === 'account.html', r.json);
  r = await admin.get('/staff.html'); check('admin pages wait until 2-step is on', r.status === 302 && r.headers.get('location') === 'account.html');
  r = await admin.get('/api/admin/users'); check('admin API waits until 2-step is on', r.status === 403 && r.json.setup, r.json);
  r = await admin.get('/account.html'); check('account page opens', r.status === 200 && /js\/staff\.js/.test(r.text));
  r = await admin.get('/api/auth/me'); check('me: needs 2-step', r.json && r.json.needs2fa === true && r.json.roles.includes('admin'), r.json);
  const tokenVal = admin.cookie.split('=')[1];
  const stored = d1('SELECT id_hash FROM sessions');
  check('database stores only a hash of the session', !stored.includes(tokenVal) && /[0-9a-f]{64}/.test(stored));

  r = await admin.post('/api/auth/2step/start');
  const secret = r.json && r.json.secret;
  check('2-step setup gives a secret + QR link', !!secret && /^otpauth:\/\/totp\//.test(r.json.uri), r.json);
  check('2-step secret is stored encrypted', !d1('SELECT totp_pending FROM users').includes(secret));
  r = await admin.post('/api/auth/2step/confirm', { code: '000000' });
  check('wrong 2-step code refused', r.status === 400);
  r = await admin.post('/api/auth/2step/confirm', { code: totp(secret) });
  check('2-step turned on', r.status === 200 && r.json.me.twoStep, r.json);
  r = await admin.get('/staff.html'); check('admin page opens after setup', r.status === 200, r.status);

  section('5. Signing in with a 2-step code');
  r = await admin.post('/api/auth/logout'); check('sign out', r.status === 200 && admin.cookie === '');
  r = await admin.get('/staff.html'); check('signed out = locked again', r.status === 302);
  r = await admin.post('/api/auth/login', { email: 'admin@novus.test', password: STRONG });
  check('password OK asks for the code (no session yet)', r.json && r.json.twoStep && !!r.json.ticket && admin.cookie === '', r.json);
  let ticket = r.json.ticket;
  r = await admin.post('/api/auth/2step', { ticket, code: '123456' });
  check('wrong code refused', r.status === 401);
  // codes already used are blocked (replay)
  await new Promise((res) => setTimeout(res, 31000 - (Date.now() % 30000)));
  const codeNow = totp(secret);
  r = await admin.post('/api/auth/2step', { ticket, code: codeNow, next: 'staff.html' });
  check('right code signs in and goes to the asked page', r.status === 200 && r.json.next === 'staff.html', r.json);
  const replay = new Client();
  r = await replay.post('/api/auth/login', { email: 'admin@novus.test', password: STRONG });
  r = await replay.post('/api/auth/2step', { ticket: r.json.ticket, code: codeNow });
  check('the same code can’t be used twice', r.status === 401, r.json);
  r = await anon.post('/api/auth/2step', { ticket: 'made-up-ticket', code: totp(secret) });
  check('made-up ticket refused', r.status === 401);
  r = await admin.post('/api/auth/login', { email: 'admin@novus.test', password: STRONG });
  ticket = r.json.ticket;
  for (let i = 0; i < 5; i++) await admin.post('/api/auth/2step', { ticket, code: '999999' });
  r = await admin.post('/api/auth/2step', { ticket, code: totp(secret) });
  check('5 wrong codes kill that sign-in attempt', r.status === 401 && r.json.restart, r.json);
  check('admin is still signed in from before', (await admin.get('/api/auth/me')).status === 200);

  section('6. CSRF: changes must come from Novus pages');
  r = await admin.post('/api/admin/users', { name: 'X', email: 'x@novus.test', roles: ['hr'] }, { Origin: 'https://evil.example' });
  check('other website blocked', r.status === 403, r.json);
  r = await admin.req('POST', '/api/admin/users', JSON.stringify({ name: 'X', email: 'x@novus.test', roles: ['hr'] }), { 'Content-Type': 'text/plain', Origin: BASE });
  check('form-style (non-JSON) post blocked', r.status === 415, r.json);

  section('7. Admin adds staff with roles');
  r = await admin.post('/api/admin/users', { name: 'Ops Olivia', email: 'ops@novus.test', roles: ['operations'] });
  const opsTemp = r.json && r.json.temp;
  check('operations account created with a one-time password', r.status === 200 && /^[A-Za-z0-9]{4}(-[A-Za-z0-9]{4}){3}$/.test(opsTemp || ''), r.json);
  r = await admin.post('/api/admin/users', { name: 'Hiring Hana', email: 'hr@novus.test', roles: ['hr'] });
  const hrTemp = r.json.temp;
  r = await admin.post('/api/admin/users', { name: 'Boss Ben', email: 'boss@novus.test', roles: ['management'] });
  const bossTemp = r.json.temp;
  r = await admin.post('/api/admin/users', { name: 'Dup', email: 'OPS@novus.test', roles: ['hr'] });
  check('same email can’t be added twice', r.status === 409);
  r = await admin.post('/api/admin/users', { name: 'Bad', email: 'bad@novus.test', roles: ['superuser'] });
  check('made-up role refused', r.status === 400);
  r = await admin.get('/api/admin/users');
  check('staff list has no password hashes or 2-step secrets', r.status === 200 && !/pass_hash|pbkdf2|totp_secret/.test(r.text), r.text.slice(0, 200));

  section('8. Operations role');
  const ops = new Client();
  r = await ops.post('/api/auth/login', { email: 'ops@novus.test', password: opsTemp });
  check('signs in with one-time password', r.status === 200 && r.json.next === 'account.html', r.json);
  r = await ops.get('/dashboard.html'); check('must change password before anything else', r.status === 302 && r.headers.get('location') === 'account.html');
  r = await ops.post('/api/auth/password', { current: opsTemp, password: 'password1234' });
  check('common password refused', r.status === 400, r.json);
  r = await ops.post('/api/auth/password', { current: opsTemp, password: 'NovusFreight2026' });
  check('company-name password refused', r.status === 400, r.json);
  r = await ops.post('/api/auth/password', { current: 'nope', password: STRONG });
  check('wrong current password refused', r.status === 400);
  r = await ops.post('/api/auth/password', { current: opsTemp, password: STRONG });
  check('password changed', r.status === 200 && !r.json.me.mustChange, r.json);
  r = await ops.get('/dashboard.html'); check('dashboard opens', r.status === 200 && /js\/staff\.js/.test(r.text));
  check('staff page is not cached', /no-store/.test(r.headers.get('cache-control') || ''));
  r = await ops.get('/updates.html'); check('shipment updates opens', r.status === 200);
  for (const p of ['/applicants.html', '/staff.html', '/boardroom.html', '/visibility.html']) {
    r = await ops.get(p); check('blocked for Operations: ' + p, r.status === 403 && !/AI briefing|applicant/i.test(r.text.replace(/role/g, '')) , r.status);
  }
  r = await ops.get('/api/admin/users'); check('admin API blocked', r.status === 403);
  r = await ops.get('/api/shipments'); check('can read shipments', r.status === 200 && Array.isArray(r.json.shipments));
  r = await ops.post('/api/shipments', { rows: [{ tracking_no: 'NVF-30001', status: 'Booked', origin: 'Shanghai, China', destination: 'Manila (MICP)', consignee: 'Acme Trading Corp' }] });
  check('can save a shipment', r.status === 200 && r.json.created === 1, r.json);
  r = await ops.post('/api/admin/users/1', { roles: ['operations'] }); check('can’t change accounts', r.status === 403);

  section('9. HR role');
  const hr = new Client();
  await hr.post('/api/auth/login', { email: 'hr@novus.test', password: hrTemp });
  r = await hr.post('/api/auth/password', { current: hrTemp, password: STRONG2 });
  check('HR sets own password', r.status === 200);
  r = await hr.get('/applicants.html'); check('applicants opens', r.status === 200);
  for (const p of ['/dashboard.html', '/updates.html', '/staff.html', '/boardroom.html']) { r = await hr.get(p); check('blocked for HR: ' + p, r.status === 403); }
  r = await hr.get('/api/shipments'); check('HR can’t read shipments', r.status === 403);
  r = await hr.post('/api/shipments', { rows: [{ tracking_no: 'NVF-30002', status: 'Booked', origin: 'A', destination: 'B' }] }); check('HR can’t write shipments', r.status === 403);

  section('10. Management role (2-step required)');
  const boss = new Client();
  await boss.post('/api/auth/login', { email: 'boss@novus.test', password: bossTemp });
  await boss.post('/api/auth/password', { current: bossTemp, password: 'Manila harbor lights 1990' });
  r = await boss.get('/boardroom.html'); check('management must set up 2-step first', r.status === 302 && r.headers.get('location') === 'account.html');
  r = await boss.post('/api/auth/2step/start'); const bossSecret = r.json.secret;
  r = await boss.post('/api/auth/2step/confirm', { code: totp(bossSecret) });
  r = await boss.get('/boardroom.html'); check('boardroom opens for management', r.status === 200);
  r = await boss.get('/applicants.html'); check('management sees applicants', r.status === 200);
  r = await boss.get('/staff.html'); check('management is not admin', r.status === 403);
  r = await boss.post('/api/auth/2step/off', { password: 'Manila harbor lights 1990' }); check('management can’t turn 2-step off', r.status === 403);

  section('11. Upload API key (Novus’s own system)');
  r = await admin.post('/api/admin/keys', { label: 'Novus ERP' });
  const key = r.json && r.json.key;
  check('key made (shown once)', /^nvk_/.test(key || ''), r.json);
  check('key stored only as a hash', !d1('SELECT key_hash FROM api_keys').includes(key));
  const seed = JSON.parse(readFileSync(path.join(ROOT, 'data/shipments.json'), 'utf8'));
  r = await anon.req('POST', '/api/shipments', JSON.stringify({ shipments: seed.shipments }), { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key });
  check('system uploads 14 sample shipments with the key', r.status === 200 && r.json.created === 14, r.json && { c: r.json.created, e: r.json.errors });
  r = await anon.req('POST', '/api/shipments', JSON.stringify({ shipments: seed.shipments.slice(0, 1) }), { 'Content-Type': 'application/json', Authorization: 'Bearer nvk_fake' });
  check('fake key refused', r.status === 401);
  const keyId = (await admin.get('/api/admin/keys')).json.keys[0].id;
  await admin.post(`/api/admin/keys/${keyId}/revoke`);
  r = await anon.req('POST', '/api/shipments', JSON.stringify({ shipments: seed.shipments.slice(0, 1) }), { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key });
  check('switched-off key refused', r.status === 401);
  r = await ops.get('/api/shipments'); check('operations sees the uploaded shipments', r.json.shipments.length === 15, r.json.shipments.length);
  const ev = (await ops.post('/api/shipments', { rows: [{ tracking_no: 'NVF-24117', status: 'Released', event_date: '2026-12-01T10:00', event_title: 'Gate pass issued' }] })).json;
  check('timeline step saved through the same rules as the demo', ev.events === 1 && ev.updated === 1, ev);

  section('12. Public tracking: one shipment, name partly hidden');
  r = await anon.get('/api/track?q=' + encodeURIComponent('NVF-30001'));
  check('found by tracking number', r.json && r.json.shipment && r.json.shipment.tracking_no === 'NVF-30001', r.json);
  check('customer name partly hidden', r.json.shipment.consignee === 'Ac••• Tr••• Co•••' && !/Acme Trading/.test(r.text), r.json.shipment.consignee);
  r = await anon.get('/api/track?q=' + encodeURIComponent('SMPL 482117-0'));
  check('found by container number', r.json.shipment && r.json.shipment.tracking_no === 'NVF-24117', r.json);
  check('…and shows the new step', r.json.shipment.status === 'Released');
  r = await anon.get('/api/track?q=' + encodeURIComponent('NVF-99999'));
  check('unknown number = nothing', r.json && r.json.shipment === null);
  r = await anon.get('/api/track?q=' + encodeURIComponent("NVF-1' OR '1'='1"));
  check('SQL injection attempt returns nothing', r.json && r.json.shipment === null, r.json);
  r = await anon.get('/api/track?q=NVF');
  check('short or vague text = nothing', r.json && r.json.shipment === null);

  section('13. Lockout after 5 wrong passwords');
  const hr2 = new Client();
  for (let i = 0; i < 5; i++) await hr2.post('/api/auth/login', { email: 'hr@novus.test', password: 'wrong wrong wrong ' + i });
  r = await hr2.post('/api/auth/login', { email: 'hr@novus.test', password: STRONG2 });
  check('locked even with the right password', r.status === 401, r.json);
  r = await admin.get('/api/admin/users');
  const hrUser = r.json.users.find((u) => u.email === 'hr@novus.test');
  check('admin sees the lock', hrUser.locked === true);
  r = await hr.get('/api/auth/me'); check('lockout doesn’t kick an already signed-in person', r.status === 200);
  await admin.post(`/api/admin/users/${hrUser.id}/unlock`);
  r = await hr2.post('/api/auth/login', { email: 'hr@novus.test', password: STRONG2 });
  check('admin unlock works', r.status === 200, r.json);

  section('14. Access changes apply at once');
  await admin.post(`/api/admin/users/${hrUser.id}`, { roles: ['operations'] });
  r = await hr.get('/api/auth/me'); check('changing roles signs the person out', r.status === 401);
  const opsUser = (await admin.get('/api/admin/users')).json.users.find((u) => u.email === 'ops@novus.test');
  await admin.post(`/api/admin/users/${opsUser.id}`, { active: false });
  r = await ops.get('/dashboard.html'); check('switched-off account: session ends', r.status === 302);
  r = await ops.post('/api/auth/login', { email: 'ops@novus.test', password: STRONG });
  check('switched-off account can’t sign in', r.status === 401);
  const meAdmin = (await admin.get('/api/admin/users')).json.me;
  r = await admin.post(`/api/admin/users/${meAdmin}`, { roles: ['management'] });
  check('admin can’t remove own admin role', r.status === 400, r.json);
  r = await admin.post(`/api/admin/users/${meAdmin}`, { active: false });
  check('admin can’t switch off own account', r.status === 400);
  r = await admin.post(`/api/admin/users/${opsUser.id}/reset-password`);
  const newTemp = r.json.temp;
  await admin.post(`/api/admin/users/${opsUser.id}`, { active: true });
  r = await ops.post('/api/auth/login', { email: 'ops@novus.test', password: STRONG });
  check('old password stops working after a reset', r.status === 401);
  r = await ops.post('/api/auth/login', { email: 'ops@novus.test', password: newTemp });
  check('new one-time password works (must change again)', r.status === 200 && r.json.next === 'account.html', r.json);

  section('15. Timeouts');
  const idleC = new Client();
  await idleC.post('/api/auth/login', { email: 'hr@novus.test', password: STRONG2 });
  check('fresh session works', (await idleC.get('/api/auth/me')).status === 200);
  d1("UPDATE sessions SET last_seen = last_seen - 31*60000 WHERE user_id = (SELECT id FROM users WHERE email='hr@novus.test')");
  r = await idleC.get('/api/auth/me'); check('signed out after 30 minutes idle', r.status === 401);
  await idleC.post('/api/auth/login', { email: 'hr@novus.test', password: STRONG2 });
  d1("UPDATE sessions SET expires_at = 1 WHERE user_id = (SELECT id FROM users WHERE email='hr@novus.test')");
  r = await idleC.get('/api/auth/me'); check('signed out at the 12-hour limit even if active', r.status === 401);

  section('16. Public pages while signed in, and the activity log');
  r = await admin.get('/'); check('signed-in staff see team links on the website', /href="dashboard\.html"/.test(r.text));
  r = await admin.get('/login.html'); check('sign-in page sends signed-in staff onward', r.status === 302);
  r = await admin.get('/api/admin/audit');
  const acts = new Set(r.json.entries.map((e) => e.action));
  for (const a of ['login', 'login_failed', 'account_locked', 'user_created', '2step_on', 'password_changed', 'shipments_saved', 'api_key_created', 'api_key_revoked', 'user_updated', 'logout']) check('activity log records: ' + a, acts.has(a));
  check('activity log never contains passwords', !r.text.includes(STRONG) && !r.text.includes(STRONG2));

  section('17. Too many requests are slowed down');
  let limited = false;
  for (let i = 0; i < 70 && !limited; i++) { r = await anon.get('/api/track?q=NVF-' + (40000 + i)); if (r.status === 429) limited = true; }
  check('public tracking is rate-limited', limited);
  const brute = new Client(); let blocked = false;
  for (let i = 0; i < 60 && !blocked; i++) { r = await brute.post('/api/auth/login', { email: 'x' + i + '@novus.test', password: 'guess guess guess' }); if (r.status === 429) blocked = true; }
  check('password guessing from one network is rate-limited', blocked);
}

main();
