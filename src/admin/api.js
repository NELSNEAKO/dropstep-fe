// Admin API client: <API>/api/admin/* with the httpOnly session cookie and a double-submit
// CSRF token. The CSRF cookie can't be read when the API is on another domain, so the token
// the API returns is also kept in memory.
import { API_URL, withApiUrls } from '../lib/api.js';

let csrfToken = '';
let onUnauthorized = () => {};

/** Called when the session has ended (401 outside /auth). */
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

export class AdminApiError extends Error {
  constructor(message, status, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

function csrfCookie() {
  const m = document.cookie.match(/(?:^|;\s*)ds_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

export async function ensureCsrf(force = false) {
  if (!force && (csrfCookie() || csrfToken)) return csrfCookie() || csrfToken;
  const res = await fetch(`${API_URL}/api/admin/auth/csrf`, { credentials: 'include' });
  const json = await res.json();
  csrfToken = json.data.csrfToken;
  return csrfToken;
}

/** Admin API call. `body` is sent as JSON, `form` as multipart (file uploads). */
export async function adminApi(path, { method = 'GET', body, form, retried = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') headers['X-CSRF-Token'] = await ensureCsrf();
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`${API_URL}/api/admin${path}`, { method, headers, body: payload, credentials: 'include' });
  } catch {
    throw new AdminApiError('Could not reach the server. Check your connection.', 0);
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* empty body */
  }
  if (res.status === 403 && json?.error?.message === 'CSRF check failed' && !retried) {
    await ensureCsrf(true);
    return adminApi(path, { method, body, form, retried: true });
  }
  if (res.status === 401 && !path.startsWith('/auth/')) {
    onUnauthorized();
    throw new AdminApiError('Your session ended. Please sign in again.', 401);
  }
  if (!res.ok) {
    throw new AdminApiError(json?.error?.message || 'Request failed', res.status, json?.error?.fields || {});
  }
  if (json?.data?.csrfToken) csrfToken = json.data.csrfToken;
  return withApiUrls(json);
}

/** Build "?a=1&b=2", skipping empty values. */
export function qs(params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== '' && v != null) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : '';
}
