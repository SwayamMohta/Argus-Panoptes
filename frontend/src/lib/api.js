import { supabase } from './supabase';

const API_URL = (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(status, detail, body) {
    super(typeof detail === 'string' ? detail : `Request failed (${status})`);
    this.status = status;
    this.detail = detail;
    this.body = body;
  }
}

export const apiConfigured = Boolean(API_URL);

async function accessToken() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token || null;
}

async function request(path, { method = 'GET', body, auth = true, raw = false, token } = {}) {
  if (!API_URL) throw new ApiError(0, 'EXPO_PUBLIC_API_URL is not set');
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) {
    const bearer = token || (await accessToken());
    if (bearer) headers.Authorization = `Bearer ${bearer}`;
  }

  let response;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    const message =
      error?.name === 'AbortError'
        ? 'Argus API request timed out. Check EXPO_PUBLIC_API_URL and Wi-Fi.'
        : 'Cannot reach the Argus API. Check EXPO_PUBLIC_API_URL and Wi-Fi.';
    throw new ApiError(0, message);
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const payload = await response.json();
      const raw = payload.detail ?? payload.error?.message;
      if (Array.isArray(raw)) {
        detail = raw
          .map((item) => {
            const location = Array.isArray(item.loc)
              ? item.loc.filter((part) => part !== 'body').join('.')
              : '';
            return `${location ? `${location}: ` : ''}${item.msg || 'Invalid value'}`;
          })
          .join(' | ');
      } else if (typeof raw === 'string') {
        detail = raw;
      } else if (raw) {
        detail = typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
      }
    } catch {
      // Non-JSON error body.
    }
    if (response.status === 401 && !token && supabase) await supabase.auth.signOut();
    throw new ApiError(response.status, detail);
  }

  if (raw) return response;
  if (response.status === 204) return null;
  const contentType = response.headers.get('content-type') || '';
  return contentType.includes('application/json') ? response.json() : response.text();
}

function query(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  });
  const suffix = search.toString();
  return suffix ? `?${suffix}` : '';
}

export const api = {
  // Auth/profile
  me: (token) => request('/api/v1/users/me', { token }),
  updateMe: (fields) => request('/api/v1/users/me', { method: 'PATCH', body: fields }),
  preferences: (token) => request('/api/v1/users/me/preferences', { token }),
  updatePreferences: (fields) =>
    request('/api/v1/users/me/preferences', { method: 'PATCH', body: fields }),
  deleteAccount: () => request('/api/v1/users/me', { method: 'DELETE' }),

  // Reference
  categories: () => request('/api/v1/categories', { auth: false }),
  notices: (params) => request(`/api/v1/notices${query(params)}`, { auth: false }),
  serviceStandards: () => request('/api/v1/service-standards', { auth: false }),
  wards: (params) => request(`/api/v1/wards${query(params)}`, { auth: false }),
  ward: (id) => request(`/api/v1/wards/${id}`, { auth: false }),
  areaAt: (lat, lon) => request(`/api/v1/areas/at${query({ lat, lon })}`, { auth: false }),
  nearestAreas: (lat, lon, limit = 3) =>
    request(`/api/v1/areas/nearest${query({ lat, lon, limit })}`, { auth: false }),
  reverseGeocode: (lat, lon) =>
    request(`/api/v1/geocode/reverse${query({ lat, lon })}`),

  // Issues (optional auth personalizes userVote/userConfirmed)
  issues: (params) => request(`/api/v1/issues${query(params)}`),
  issue: (id) => request(`/api/v1/issues/${id}`),
  createIssue: (payload) => request('/api/v1/issues', { method: 'POST', body: payload }),
  voteIssue: (id, direction) =>
    request(`/api/v1/issues/${id}/vote`, { method: 'POST', body: { direction } }),
  confirmIssue: (id, lat, lon) =>
    request(`/api/v1/issues/${id}/confirm`, { method: 'POST', body: { lat, lon } }),
  comments: (id, page = 1, limit = 50) =>
    request(`/api/v1/issues/${id}/comments${query({ page, limit })}`),
  addComment: (id, payload) =>
    request(`/api/v1/issues/${id}/comments`, { method: 'POST', body: payload }),
  voteComment: (id, direction) =>
    request(`/api/v1/comments/${id}/vote`, { method: 'POST', body: { direction } }),

  // Media
  uploadUrl: (payload) => request('/api/v1/media/upload-url', { method: 'POST', body: payload }),
  attachIssueImage: (id, path, caption) =>
    request(`/api/v1/issues/${id}/image`, { method: 'POST', body: { path, caption } }),
  issueImageUrl: (id) => request(`/api/v1/issues/${id}/image-url`),
  resolutionImageUrl: (id) => request(`/api/v1/issues/${id}/resolution-image-url`),
  attachAvatar: (path) => request('/api/v1/users/me/avatar', { method: 'POST', body: { path } }),

  // Civic tools
  activity: (tab, page = 1, limit = 20) =>
    request(`/api/v1/users/me/activity${query({ tab, page, limit })}`),
  audits: (page = 1, limit = 20) =>
    request(`/api/v1/users/me/audits${query({ page, limit })}`),
  impact: () => request('/api/v1/users/me/impact'),
  favorites: () => request('/api/v1/users/me/favorites'),
  addFavorite: (payload) => request('/api/v1/users/me/favorites', { method: 'POST', body: payload }),
  updateFavorite: (id, payload) =>
    request(`/api/v1/users/me/favorites/${id}`, { method: 'PATCH', body: payload }),
  deleteFavorite: (id) =>
    request(`/api/v1/users/me/favorites/${id}`, { method: 'DELETE' }),
  exportData: (format) =>
    request(`/api/v1/users/me/export${query({ format })}`, { raw: true }),
  escalate: (payload) => request('/api/v1/sla-escalations', { method: 'POST', body: payload }),

  // Admin & Operations
  adminReports: (params) => request(`/api/v1/admin/reports${query(params)}`),
  adminModerateIssue: (id, payload) =>
    request(`/api/v1/admin/reports/${id}`, { method: 'PATCH', body: payload }),
  adminModerateComment: (id, payload) =>
    request(`/api/v1/admin/comments/${id}`, { method: 'PATCH', body: payload }),
  adminAuditLog: (params) => request(`/api/v1/admin/audit-log${query(params)}`),
  adminUsers: (params) => request(`/api/v1/admin/users${query(params)}`),
  adminUserDossier: (id) => request(`/api/v1/admin/users/${id}`),
  adminUpdateUserRole: (id, role) =>
    request(`/api/v1/admin/users/${id}/role`, { method: 'PATCH', body: { role } }),
  adminSuspendUser: (id, suspended) =>
    request(`/api/v1/admin/users/${id}/suspend`, { method: 'PATCH', body: { suspended } }),
  adminCreateNotice: (payload) =>
    request('/api/v1/admin/notices', { method: 'POST', body: payload }),
  adminUpdateNotice: (id, payload) =>
    request(`/api/v1/admin/notices/${id}`, { method: 'PATCH', body: payload }),
  adminDeleteNotice: (id) =>
    request(`/api/v1/admin/notices/${id}`, { method: 'DELETE' }),
  adminSlaEscalations: (params) =>
    request(`/api/v1/admin/sla-escalations${query(params)}`),
  adminUpdateSlaEscalation: (id, status) =>
    request(`/api/v1/admin/sla-escalations/${id}`, { method: 'PATCH', body: { status } }),
  adminStats: (params) => request(`/api/v1/admin/stats${query(params)}`),

  // Issue Operations (Official / Admin)
  updateIssueStatus: (id, status, description) =>
    request(`/api/v1/issues/${id}/status`, { method: 'POST', body: { status, description } }),
  attachResolutionImage: (id, path) =>
    request(`/api/v1/issues/${id}/resolution-image`, { method: 'POST', body: { path } }),
};
