// Talks to the Drop Step API (dropstep-be). VITE_API_URL is empty when the host forwards /api
// and /uploads to the backend, or the backend's address when the browser calls it directly.
export const API_URL = String(import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

// Photo paths from the API are relative to the API, so point them at it.
export function withApiUrls(value) {
  if (Array.isArray(value)) return value.map(withApiUrls);
  if (value && typeof value === 'object') {
    for (const k of Object.keys(value)) value[k] = withApiUrls(value[k]);
    return value;
  }
  return typeof value === 'string' && value.startsWith('/uploads/') ? API_URL + value : value;
}

export class ApiError extends Error {
  constructor(message, status, info = {}) {
    super(message);
    this.status = status;
    this.info = info;
  }
}

/** Public storefront API call. Pass `body` to POST JSON. */
export async function api(path, { body, method } = {}) {
  const init = { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { Accept: 'application/json' } };
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(`${API_URL}/api${path}`, init);
  } catch {
    throw new ApiError('We could not reach the store. Check your connection and try again.', 0);
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* no body */
  }
  if (!res.ok) {
    throw new ApiError(json?.error?.message || 'Something went wrong. Please try again.', res.status, json?.error || {});
  }
  return withApiUrls(json);
}
