/* Who can open what. One place to change it.
   A person can have more than one role (e.g. Management + Admin). */
export const ROLES = {
  admin: 'Admin',             // staff accounts, upload keys, activity log
  management: 'Management',   // everything about the business + the Boardroom screen
  operations: 'Operations',   // dashboard + shipment updates
  hr: 'HR',                   // job applicants only
};

/* Staff pages and the roles that may open them. '*' = any signed-in staff. */
export const PAGES = {
  'dashboard.html': ['operations', 'management'],
  'updates.html': ['operations', 'management'],
  'promotions.html': ['management'],
  'boardroom.html': ['management'],
  'applicants.html': ['hr', 'management'],
  'visibility.html': ['management'],
  'staff.html': ['admin'],
  'account.html': ['*'],
};

/* Where each role lands after signing in (first match wins). */
export const HOME_ORDER = ['dashboard.html', 'applicants.html', 'staff.html', 'account.html'];

/* Roles that must turn on 2-step sign-in (they can see the most). */
export const NEEDS_2FA = ['admin', 'management'];

/* API permissions */
export const CAN = {
  readShipments: ['operations', 'management'],
  writeShipments: ['operations'],
  admin: ['admin'],
};

export function parseRoles(s) {
  return String(s || '').split(',').map((r) => r.trim()).filter((r) => ROLES[r]);
}
export function allowed(roles, need) {
  if (!need) return false;
  if (need.includes('*')) return roles.length > 0;
  return roles.some((r) => need.includes(r));
}
export function pagesFor(roles) {
  return Object.keys(PAGES).filter((p) => allowed(roles, PAGES[p]));
}
export function homeFor(roles) {
  return HOME_ORDER.find((p) => allowed(roles, PAGES[p])) || 'account.html';
}
