/*
 * Password protection for the whole site (Vercel Routing Middleware).
 * Visitors without a valid login cookie get the Birreports sign-in page instead of the site.
 * The shared username and password are not in the code: they come from the Vercel environment
 * variables BASIC_AUTH_USER and BASIC_AUTH_PASSWORD (set them for Production and Preview).
 * Without them nobody gets in. The cookie holds its expiry time and an HMAC of the username and that
 * time, keyed with the password: it stops working after SESSION_SECONDS, can't be extended by hand,
 * and changing the password signs everyone out.
 * Wrong passwords are answered slowly, and after MAX_FAILURES in a row from one address that address
 * waits LOCK_SECONDS. The count lives in the memory of the server instance that answers, so it is a
 * brake, not a hard limit (a hard one would need a paid shared store).
 * Locally (python -m http.server) this file is not used, so localhost needs no password.
 */

export const config = { matcher: '/:path*' };

const COOKIE = 'bir_auth';
const SESSION_SECONDS = 12 * 60 * 60; // a working day
const LOGIN_PATH = '/login';
const PUBLIC_PATHS = ['/assets/logo-bir.svg']; // shown on the sign-in page itself
const FAILURE_DELAY_MS = 1000; // every wrong password waits this long before the answer
const MAX_FAILURES = 5;
const LOCK_SECONDS = 15 * 60;

const EYE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.2 3.2M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20"/></svg>';

const pass = () => new Response(null, { headers: { 'x-middleware-next': '1' } });

const enc = new TextEncoder();
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

// Compares two strings in a time that does not depend on where they differ (both are hashed first,
// so their lengths don't show either).
async function sameText(a, b) {
  const [x, y] = await Promise.all([a, b].map(async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(text ?? ''))))));
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x[i] ^ y[i];
  return diff === 0;
}

// "<expiry in seconds>.<signature>": valid until the expiry, for this username and password only.
async function sessionToken(user, password, expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS) {
  return `${expires}.${await hmac(password, `bir-reports:${user}:${expires}`)}`;
}

async function validSession(cookie, user, password) {
  const [expires, signature] = String(cookie ?? '').split('.');
  if (!/^\d+$/.test(expires || '') || Number(expires) < Date.now() / 1000) return false;
  return sameText(signature, await hmac(password, `bir-reports:${user}:${expires}`));
}

// Wrong passwords by address: { count, until }. Best effort (see the top of the file).
const failures = new Map();
const clientAddress = (request) => (request.headers.get('x-forwarded-for') || '').split(',')[0].trim()
  || request.headers.get('x-real-ip') || 'unknown';
const lockedFor = (address) => {
  const entry = failures.get(address);
  if (!entry || entry.until < Date.now()) return 0;
  return entry.count >= MAX_FAILURES ? Math.ceil((entry.until - Date.now()) / 1000) : 0;
};
function noteFailure(address) {
  const entry = failures.get(address);
  const fresh = !entry || entry.until < Date.now();
  failures.set(address, { count: fresh ? 1 : entry.count + 1, until: Date.now() + LOCK_SECONDS * 1000 });
  if (failures.size > 5000) failures.delete(failures.keys().next().value); // keep memory bounded
}
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const readCookie = (request, name) => (request.headers.get('cookie') || '')
  .split(';').map((part) => part.trim().split('='))
  .find(([key]) => key === name)?.[1];

// Only paths on this site, so the form can't be used to send people elsewhere. Browsers read "\" as
// "/", so "/\evil.com" would leave the site: such values, and anything that resolves to another
// host, fall back to the home page.
function safeNext(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || /[\\\s]/.test(value) || value.startsWith('//')) return '/';
  try {
    const url = new URL(value, 'https://birreports.invalid');
    const path = url.pathname + url.search + url.hash;
    // "/a/../..//evil.com" becomes "//evil.com" once resolved: checked again after resolving.
    return url.origin === 'https://birreports.invalid' && !path.startsWith('//') && !path.includes('\\') ? path : '/';
  } catch {
    return '/';
  }
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function loginPage({ next = '/', error = '', status = error ? 401 : 200 } = {}) {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Sign in · Birreports</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap">
  <style>
    * { box-sizing: border-box; }
    html, body { height: 100%; margin: 0; }
    body { display: grid; place-items: center; padding: 16px; background: #f4f4f5; color: #000;
      font: 13px Inter, sans-serif; -webkit-font-smoothing: antialiased; }
    .card { width: 100%; max-width: 380px; padding: 32px; border: 1px solid #e4e4e7; border-radius: 16px; background: #fff;
      box-shadow: 0 4px 24px rgba(0, 0, 0, .06); }
    .logo { display: block; height: 32px; margin: 0 auto 24px; }
    h1 { margin: 0 0 24px; font-size: 18px; font-weight: 700; text-align: center; }
    label { display: block; margin-bottom: 6px; font-size: 12px; font-weight: 600; color: #3f3f46; }
    input { width: 100%; height: 38px; margin-bottom: 14px; padding: 0 12px; border: 1px solid #e4e4e7; border-radius: 8px;
      font: inherit; color: inherit; background: #fff; }
    input:focus { outline: none; border-color: #000; }
    .password { position: relative; margin-bottom: 14px; }
    .password input { margin: 0; padding-right: 44px; }
    .password button { position: absolute; top: 50%; right: 6px; width: 30px; height: 30px; margin: 0; padding: 0;
      display: grid; place-items: center; transform: translateY(-50%); border-radius: 6px; background: none; color: #71717a; }
    .password button:hover { background: #f4f4f5; color: #000; }
    .password svg { width: 16px; height: 16px; }
    .invalid input { border-color: #dc2626; }
    .error { margin: -9px 0 14px; color: #dc2626; font-size: 12px; } /* under the fields, like the app's own errors */
    button { width: 100%; height: 38px; margin-top: 6px; border: 0; border-radius: 8px; background: #000; color: #fff;
      font: inherit; font-weight: 600; cursor: pointer; }
    button:hover { background: #3f3f46; }
  </style>
</head>
<body>
  <form class="card${error ? ' invalid' : ''}" method="post" action="${LOGIN_PATH}">
    <img class="logo" src="/assets/logo-bir.svg" alt="bir">
    <h1>Sign in to Birreports</h1>
    <input type="hidden" name="next" value="${escapeHtml(next)}">
    <label for="user">Username</label>
    <input id="user" name="user" autocomplete="username" required autofocus>
    <label for="password">Password</label>
    <div class="password">
      <input id="password" name="password" type="password" autocomplete="current-password" required>
      <button type="button" id="togglePassword" aria-label="Show password" title="Show password">${EYE_ICON}</button>
    </div>
    ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
    <button type="submit">Sign in</button>
  </form>
  <script>
    const toggle = document.getElementById('togglePassword');
    const field = document.getElementById('password');
    toggle.addEventListener('click', () => {
      const show = field.type === 'password';
      field.type = show ? 'text' : 'password';
      toggle.innerHTML = show ? '${EYE_OFF_ICON}' : '${EYE_ICON}';
      toggle.title = show ? 'Hide password' : 'Show password';
      toggle.setAttribute('aria-label', toggle.title);
      field.focus();
    });
  </script>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export default async function middleware(request) {
  const url = new URL(request.url);
  if (PUBLIC_PATHS.includes(url.pathname)) return pass();

  const { BASIC_AUTH_USER: user, BASIC_AUTH_PASSWORD: password } = process.env;
  const configured = Boolean(user && password);

  if (url.pathname === LOGIN_PATH && request.method === 'POST') {
    const form = await request.formData();
    const next = safeNext(form.get('next'));
    const address = clientAddress(request);
    const locked = lockedFor(address);
    if (locked) {
      const minutes = Math.ceil(locked / 60);
      return loginPage({ next, error: `Too many wrong attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, status: 429 });
    }
    // Counted as a failure before checking, so attempts sent all at once can't slip past the limit;
    // a right password clears the count.
    noteFailure(address);
    const [userOk, passwordOk] = await Promise.all([sameText(form.get('user'), user), sameText(form.get('password'), password)]);
    if (!configured || !userOk || !passwordOk) {
      await wait(FAILURE_DELAY_MS);
      return loginPage({ next, error: 'The username or password is incorrect.' });
    }
    failures.delete(address);
    return new Response(null, {
      status: 303,
      headers: {
        location: next,
        'set-cookie': `${COOKIE}=${await sessionToken(user, password)}; Path=/; Max-Age=${SESSION_SECONDS}; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }

  if (configured && await validSession(readCookie(request, COOKIE), user, password)) {
    return url.pathname === LOGIN_PATH ? Response.redirect(new URL('/', url), 303) : pass();
  }
  return loginPage({ next: url.pathname === LOGIN_PATH ? '/' : url.pathname + url.search });
}
