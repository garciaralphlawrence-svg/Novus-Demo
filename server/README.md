# Novus platform: live version (staff sign-in with roles)

The same pages run in two ways:

| | Demo (GitHub Pages) | Live (Cloudflare Worker + D1) |
|---|---|---|
| Staff pages | Open, sample data in the browser | Locked on the server: sign-in + role check before the page is sent |
| Shipments | `data/shipments.json` + localStorage | D1 database; Novus sends updates with an API key or Excel/CSV |
| Public tracking | Reads the sample list | Asks the server for ONE shipment; customer name partly hidden |
| Switch | `js/config.js` → `NOVUS_LIVE = false` | Worker serves `js/config.js` → `NOVUS_LIVE = true` |

## Roles

| Role | Can open |
|---|---|
| Operations | Operations dashboard, Shipment updates |
| HR | Applicants |
| Management | All business pages + Boardroom screen (2-step sign-in required) |
| Admin | Staff accounts: people, roles, resets, API keys, activity log (2-step sign-in required) |

A person can have several roles. Change the rules in `server/roles.js`.

## Security built in

- **Passwords:** at least 12 characters, with common and company-name passwords blocked (NIST 800-63B). They are stored with PBKDF2-SHA256 + salt + a secret pepper, following the OWASP Password Storage Cheat Sheet.
- **2-step sign-in:** TOTP codes (RFC 6238) from Google or Microsoft Authenticator. A code can't be used twice. The secret is AES-GCM encrypted in the database.
- **Lockout:** 5 wrong passwords lock the account for 15 minutes. There are also per-network limits on sign-in, codes and public tracking.
- **Session cookie:** `__Host-` prefix, `Secure; HttpOnly; SameSite=Strict`. The database stores only a SHA-256 hash of the cookie.
- **Timeouts:** sign-out after 30 minutes idle (with a 2-minute warning) and after 12 hours regardless (OWASP Session Management).
- **Account changes take effect at once:** changing roles, switching an account off, or resetting a password signs that person out.
- **Forged requests (CSRF):** every change must come from Novus's own pages (Origin check + JSON only), on top of SameSite=Strict.
- **Headers:** HSTS, no framing (clickjacking), nosniff, strict referrer, and `no-store` on staff pages.
- **Activity log:** sign-ins, failures, lockouts, account changes, API keys and shipment uploads.
- **Upload API keys:** shown once and stored as a hash. They can be switched off at any time.

Run the checks: `npm test` (148 automated checks against a local Worker).

## Go live (one time, about 20 minutes)

1. `npm install`, then `npx wrangler login` (Novus's or Likha's Cloudflare account).
2. `npx wrangler d1 create novus`, then put the printed `database_id` into `wrangler.jsonc`.
3. `npm run db:remote` to create the tables.
4. Set the secrets. They are never stored in the code.
   - `npx wrangler secret put PASSWORD_PEPPER`: 32+ random characters.
   - `npx wrangler secret put ENCRYPTION_KEY`: 32 random bytes in base64. You can generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
   - `npx wrangler secret put SETUP_TOKEN`: 24+ random characters, used only once.
   - Keep a private, offline copy of PASSWORD_PEPPER and ENCRYPTION_KEY. If you lose them, every password and every 2-step setup must be reset.
5. `npm run deploy`. Then connect Novus's domain (Workers → Settings → Domains).
6. Open `https://<domain>/setup.html` and create the first admin (Admin + Management). Sign in and turn on 2-step.
7. Run `npx wrangler secret delete SETUP_TOKEN`. The setup page is already gone once an account exists.
8. Add staff on the **Staff accounts** page. Make an upload API key for Novus's system.

Recommended: Workers Paid plan (US$5/month). Password hashing needs more CPU time than the free plan's 10 ms limit allows.

## Not done yet (before full launch)

- **Applicants:** the HR page is locked, but CVs are still saved in the browser like the demo. They need server storage (R2 + D1, HR/Management only, delete after 1 year) before careers goes live.
- **Quote form:** still opens the visitor's email app. It could go to the server and the dashboard later.
- **Wording:** remove the "sample" labels and the demo ribbon text on the live site, and the fixed "Track NVF-24117" suggestion chips in Novus AI.
- **Privacy page:** Novus must confirm its Data Protection Officer and how long data is kept.
- **Code access:** move the code to a private repository for the paid version.
