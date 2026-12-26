const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'krikbuzz_token';
const SCORECARD_CACHE_PREFIX = 'krikbuzz_scorecard_';

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage quota errors
  }
}

export function saveCachedScorecard(matchId, scorecard) {
  try {
    localStorage.setItem(
      `${SCORECARD_CACHE_PREFIX}${matchId}`,
      JSON.stringify({ scorecard, savedAt: Date.now() })
    );
  } catch {
    // ignore
  }
}

export function loadCachedScorecard(matchId) {
  try {
    const raw = localStorage.getItem(`${SCORECARD_CACHE_PREFIX}${matchId}`);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  constructor(status, message, data = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request(path, { method = 'GET', body, token } = {}) {
  const authToken = token !== undefined ? token : getStoredToken();
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (!res.ok) {
    throw new ApiError(res.status, data.error || `Request failed (${res.status})`, data);
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),
  signup: (payload) => request('/api/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  me: () => request('/api/auth/me'),

  getMatches: () => request('/api/matches'),
  getMatch: (id) => request(`/api/matches/${encodeURIComponent(id)}`),
  getBallsSince: (id, since = 0) =>
    request(`/api/matches/${encodeURIComponent(id)}/balls?since=${encodeURIComponent(since)}`),

  createPrediction: (id, payload) =>
    request(`/api/matches/${encodeURIComponent(id)}/predictions`, { method: 'POST', body: payload }),
  getMyPredictions: (id) => request(`/api/matches/${encodeURIComponent(id)}/predictions`),
  getLeaderboard: (id) => request(`/api/matches/${encodeURIComponent(id)}/leaderboard`),

  getChat: (id, limit = 50) =>
    request(`/api/matches/${encodeURIComponent(id)}/chat?limit=${encodeURIComponent(limit)}`),
  postChat: (id, text) =>
    request(`/api/matches/${encodeURIComponent(id)}/chat`, { method: 'POST', body: { text } }),

  askMatch: (id, question) =>
    request(`/api/matches/${encodeURIComponent(id)}/ask`, { method: 'POST', body: { question } }),

  simulate: (id, payload = {}) =>
    request(`/api/matches/${encodeURIComponent(id)}/simulate`, { method: 'POST', body: payload }),
};
