/*
 * Password protection for the whole site (Vercel Routing Middleware).
 * Visitors without a valid login cookie get the Birreports sign-in page instead of the site.
 * The shared username and password are not in the code: they come from the Vercel environment
 * variables BASIC_AUTH_USER and BASIC_AUTH_PASSWORD (set them for Production and Preview).
 * Without them nobody gets in. The cookie holds an HMAC of the username keyed with the password,
 * so changing the password signs everyone out.
 * Locally (python -m http.server) this file is not used, so localhost needs no password.
 */

export const config = { matcher: '/:path*' };

const COOKIE = 'bir_auth';
const SESSION_SECONDS = 12 * 60 * 60; // a working day
const LOGIN_PATH = '/login';
const PUBLIC_PATHS = ['/assets/logo-bir.svg']; // shown on the sign-in page itself

const pass = () => new Response(null, { headers: { 'x-middleware-next': '1' } });

async function sessionToken(user, password) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(`bir-reports:${user}`));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const readCookie = (request, name) => (request.headers.get('cookie') || '')
  .split(';').map((part) => part.trim().split('='))
  .find(([key]) => key === name)?.[1];

// Only same-site paths, so the form can't be used to send people elsewhere.
const safeNext = (value) => (typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/');

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function loginPage({ next = '/', error = '' } = {}) {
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
    <input id="password" name="password" type="password" autocomplete="current-password" required>
    ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
    <button type="submit">Sign in</button>
  </form>
</body>
</html>`;
  return new Response(html, {
    status: error ? 401 : 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export default async function middleware(request) {
  const url = new URL(request.url);
  if (PUBLIC_PATHS.includes(url.pathname)) return pass();

  const { BASIC_AUTH_USER: user, BASIC_AUTH_PASSWORD: password } = process.env;
  const configured = Boolean(user && password);
  const token = configured ? await sessionToken(user, password) : null;

  if (url.pathname === LOGIN_PATH && request.method === 'POST') {
    const form = await request.formData();
    const next = safeNext(form.get('next'));
    if (!configured || form.get('user') !== user || form.get('password') !== password) {
      return loginPage({ next, error: 'The username or password is incorrect.' });
    }
    return new Response(null, {
      status: 303,
      headers: {
        location: next,
        'set-cookie': `${COOKIE}=${token}; Path=/; Max-Age=${SESSION_SECONDS}; HttpOnly; Secure; SameSite=Lax`,
      },
    });
  }

  if (configured && readCookie(request, COOKIE) === token) {
    return url.pathname === LOGIN_PATH ? Response.redirect(new URL('/', url), 303) : pass();
  }
  return loginPage({ next: url.pathname === LOGIN_PATH ? '/' : url.pathname + url.search });
}
