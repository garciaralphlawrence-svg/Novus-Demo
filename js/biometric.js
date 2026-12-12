/* =====================================================================
   NOVUS CLIENT APP · FINGERPRINT / FACE ID SIGN-IN  (window.NovusBio)
   ---------------------------------------------------------------------
   Uses passkeys (WebAuthn), the same standard banks and Google use.
   The fingerprint or face never leaves the phone: the phone only signs
   a one-time challenge after the person unlocks it with their finger or
   face. Novus never receives or stores any biometric data.

   DEMO: the registered passkey is remembered on this device only and the
   signature is not checked by a server (there is none in the demo).
   LIVE: the server issues each challenge, stores the passkey's PUBLIC key
   for the user, verifies every signature, and staff can remove a lost
   phone from the Client accounts page. The store app (Google Play / App
   Store) uses the phone's own fingerprint / Face ID prompt the same way.
   ===================================================================== */
(function (root) {
  'use strict';
  var KEY = 'novus.app.bio';
  function rnd(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return a; }
  function b64(buf) { var s = '', a = new Uint8Array(buf); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64(t) { t = t.replace(/-/g, '+').replace(/_/g, '/'); while (t.length % 4) t += '='; var s = atob(t), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function saved() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function friendly(e) {
    var n = e && e.name;
    if (n === 'NotAllowedError' || n === 'AbortError') return 'Cancelled. You can still sign in with your password.';
    if (n === 'InvalidStateError') return 'This phone is already set up for fingerprint / Face ID.';
    if (n === 'SecurityError') return 'Fingerprint / Face ID needs the secure Novus website address.';
    return 'Fingerprint / Face ID is not available right now. Please use your password.';
  }

  var supportP = null;
  root.NovusBio = {
    /* true when this phone or computer has a fingerprint, face or PIN unlock that websites may use */
    supported: function () {
      if (supportP) return supportP;
      supportP = (root.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable && root.isSecureContext)
        ? PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(function () { return false; })
        : Promise.resolve(false);
      return supportP;
    },
    /* the account set up on this device, if any: { company, user, name } */
    account: function () { var s = saved(); return s ? { company: s.company, user: s.user, name: s.name } : null; },
    enroll: function (acct) {
      return navigator.credentials.create({ publicKey: {
        challenge: rnd(32),
        rp: { name: 'Novus Client' },
        user: { id: new TextEncoder().encode((acct.company + ':' + acct.user).slice(0, 64)), name: acct.user, displayName: acct.name || acct.user },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
        timeout: 60000, attestation: 'none'
      } }).then(function (cred) {
        try { localStorage.setItem(KEY, JSON.stringify({ id: b64(cred.rawId), company: acct.company, user: acct.user, name: acct.name, at: new Date().toISOString() })); } catch (e) { }
        return { ok: true };
      }).catch(function (e) { return { error: friendly(e) }; });
    },
    signIn: function () {
      var s = saved(); if (!s) return Promise.resolve({ error: 'Fingerprint / Face ID is not set up on this phone yet.' });
      return navigator.credentials.get({ publicKey: {
        challenge: rnd(32), timeout: 60000, userVerification: 'required',
        allowCredentials: [{ type: 'public-key', id: unb64(s.id) }]
      } }).then(function (cred) {
        if (!cred || b64(cred.rawId) !== s.id) return { error: 'That passkey belongs to another account.' };
        return { ok: true, company: s.company, user: s.user, name: s.name };
      }).catch(function (e) { return { error: friendly(e) }; });
    },
    remove: function () { try { localStorage.removeItem(KEY); } catch (e) { } }
  };
})(window);
