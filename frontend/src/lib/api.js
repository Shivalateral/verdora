function normalizeApiBase(raw) {
  const clean = (raw || '/api/v1').trim().replace(/\/+$/, '');
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    return clean.endsWith('/api/v1') ? clean : `${clean}/api/v1`;
  }
  return clean;
}

export const API_BASE = normalizeApiBase(import.meta.env.VITE_API_BASE_URL);
const PORTAL_MODE = import.meta.env.VITE_PORTAL_MODE || 'buyer';
const ACCESS_KEY = `verdora_access_token_${PORTAL_MODE}`;
const REFRESH_KEY = `verdora_refresh_token_${PORTAL_MODE}`;

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getAccessToken() {
  return localStorage.getItem(ACCESS_KEY);
}

export function setTokens(access, refresh) {
  localStorage.setItem(ACCESS_KEY, access);
  localStorage.setItem(REFRESH_KEY, refresh);
}

export function clearTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export async function apiRequest(path, options = {}) {
  const token = getAccessToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errObj = data?.error || data?.detail || {};
    const firstValidationErr = errObj?.details?.errors?.[0];
    const detailedMsg = firstValidationErr
      ? `${firstValidationErr.loc?.slice(-1)[0] || 'Field'}: ${firstValidationErr.msg}`
      : errObj.message;
    throw new ApiError(
      res.status,
      errObj.code || 'API_ERROR',
      detailedMsg || (typeof data?.detail === 'string' ? data.detail : 'Request failed')
    );
  }
  return data;
}
