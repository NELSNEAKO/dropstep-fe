export const MAX_QTY = 10;
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const cents = (n) => Math.round(Number(n) * 100);
export const unitPrice = (p) => (p.salePrice != null ? p.salePrice : p.price);
export const primaryImage = (p) => (p.images || []).find((i) => i.isPrimary) || p.images?.[0] || null;

/** localStorage that never throws (private mode, blocked storage). */
export const storage = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
};

export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
