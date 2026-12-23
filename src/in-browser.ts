/** Small scripts that run inside the tested site's window. They're plain text so the build can't change them. */

/**
 * On a site with copies of real records: stop anything that would save before it leaves the browser, as a safety net.
 * Everything sent to the MOMS API is stopped unless its name says it only reads (…Search, …List, …Get, …History, …Lookup). Only acts on the MOMS site itself, never on Microsoft's sign-in page.
 */
export const readOnlyGuard = (host: string) => `(() => {
  if (location.host !== ${JSON.stringify(host)}) return;
  const real = window.fetch.bind(window);
  window.__blocked = [];
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = String((init && init.method) || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const name = (url.match(/\\/api\\/([A-Za-z]+)/) || [])[1] || '';
    const reads = /(History|Search|List|Get|Lookup)$/.test(name);
    if (method !== 'GET' && (/\\/files\\//.test(url) || (name && !reads))) {
      window.__blocked.push(name || 'file upload');
      return new Response(JSON.stringify({ error: { code: 'ReadOnlyRun', message: 'Not saved: this is a look-only test run.', status: 403 } }), { status: 403, headers: { 'Content-Type': 'application/json' } });
    }
    return real(input, init);
  };
})()`;

/**
 * The role names Microsoft gave this account, read the same way MOMS reads them. Only the role names, and which of the test
 * accounts it is, leave the window: never the password (it isn't there) and never the sign-in itself.
 */
export const readRoles = (accounts: string[]) => `(() => {
  const accounts = ${JSON.stringify(accounts)}; const names = new Set(); let account = ''; let read = false; let access = false;
  for (const k of Object.keys(sessionStorage)) {
    try {
      const x = JSON.parse(sessionStorage.getItem(k) || '');
      if (!/^(IdToken|AccessToken)/.test(x.credentialType || '') || !x.secret || x.secret.split('.').length !== 3) continue;
      const part = x.secret.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      const claims = JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), '=')));
      read = true; if (x.credentialType.startsWith('AccessToken')) access = true;
      if (Array.isArray(claims.roles)) for (const r of claims.roles) if (typeof r === 'string') names.add(r);
      const who = String(claims.preferred_username || claims.upn || '').split('@')[0].toLowerCase();
      if (accounts.includes(who)) account = who;
    } catch { /* not a sign-in entry */ }
  }
  return read ? { names: [...names], account, access } : null;
})()`;
