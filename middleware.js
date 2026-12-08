/*
 * Password protection for the whole site (Vercel Routing Middleware).
 * Every request must carry the shared user name and password (HTTP Basic Auth); the browser asks
 * for them once and remembers them for the session. The credentials are not in the code: they come
 * from the Vercel environment variables BASIC_AUTH_USER and BASIC_AUTH_PASSWORD (set them for
 * Production and Preview). Without them nobody gets in.
 * Locally (python -m http.server) this file is not used, so localhost needs no password.
 */

export const config = { matcher: '/:path*' };

const unauthorized = () => new Response('Authentication required', {
  status: 401,
  headers: { 'WWW-Authenticate': 'Basic realm="Bir Reports", charset="UTF-8"' },
});

// "Basic base64(user:password)" → [user, password]; the password itself may contain ":".
function readCredentials(header) {
  if (!header?.startsWith('Basic ')) return null;
  try {
    const decoded = atob(header.slice(6));
    const colon = decoded.indexOf(':');
    return colon < 0 ? null : [decoded.slice(0, colon), decoded.slice(colon + 1)];
  } catch {
    return null;
  }
}

export default function middleware(request) {
  const { BASIC_AUTH_USER: user, BASIC_AUTH_PASSWORD: password } = process.env;
  const credentials = readCredentials(request.headers.get('authorization'));
  const allowed = user && password && credentials?.[0] === user && credentials[1] === password;
  // An empty response with this header lets the request through to the site's files.
  return allowed ? new Response(null, { headers: { 'x-middleware-next': '1' } }) : unauthorized();
}
