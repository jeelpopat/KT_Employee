import axios from 'axios';
import { BASE_URL } from './config.js';
import { isTokenExpired } from '../utils/auth.js';
import { filterInactiveEmployeeDirectoryResponse } from '../utils/roleFilters.js';
export { BASE_URL, API_BASE_URL, getApiUrl } from './config.js';

// In-memory cache store: Map<cacheKey, { data, status, statusText, headers, expiresAt }>
const cache = new Map();
const MAX_CACHE_ENTRIES = 500;

// In-flight requests store: Map<cacheKey, Promise<response>> to deduplicate simultaneous identical calls
const inFlight = new Map();

// Pre-defined TTL rules for endpoints (in milliseconds)
const TTL_CONFIG = [
  { pattern: /\/api\/users\/all/, ttl: 5 * 60 * 1000 },                 // 5 minutes
  { pattern: /\/api\/holiday\/all/, ttl: 30 * 1000 },                   // 30 seconds (fresh sync with backend)
  { pattern: /\/api\/notification\/announcement\/all/, ttl: 5 * 60 * 1000 }, // 5 minutes
  { pattern: /\/api\/role/, ttl: 10 * 60 * 1000 },                      // 10 minutes
  { pattern: /\/api\/projectManage\/project\/all/, ttl: 2 * 60 * 1000 },// 2 minutes
  { pattern: /\/api\/projectManage\/project\/members\//, ttl: 5 * 60 * 1000 }, // 5 minutes
  { pattern: /\/api\/payroll/, ttl: 60 * 1000 },                        // 1 minute
  { pattern: /\/api\/deduction/, ttl: 30 * 1000 },                      // 30 seconds
  { pattern: /\/api\/employee-deduction/, ttl: 30 * 1000 },             // 30 seconds
  { pattern: /\/api\/task\/all/, ttl: 60 * 1000 },                      // 1 minute
  { pattern: /\/api\/employee-panel\/dashboard/, ttl: 30 * 1000 },      // 30 seconds
  { pattern: /\/api\/employee-panel\/leaves\/overview/, ttl: 60 * 1000 }, // 1 minute
  { pattern: /\/api\/employee-panel\/attendance\/timeline/, ttl: 30 * 1000 }, // 30 seconds
];

const getCacheTTL = (url) => {
  for (const item of TTL_CONFIG) {
    if (item.pattern.test(url)) return item.ttl;
  }
  return 0;
};

// Invalidate cached endpoints matching resource family upon mutation
const invalidateOnMutation = (url = '') => {
  if (!url) return;
  const urlLower = url.toLowerCase();

  if (urlLower.includes('/attendance')) {
    invalidateCache(/attendance/);
    invalidateCache(/dashboard/);
  } else if (urlLower.includes('/users') || urlLower.includes('/profile')) {
    invalidateCache(/users/);
    invalidateCache(/dashboard/);
    invalidateCache(/leave/);
  } else if (urlLower.includes('/document')) {
    invalidateCache(/document/);
    invalidateCache(/users/);
    invalidateCache(/dashboard/);
  } else if (urlLower.includes('/task')) {
    invalidateCache(/task/);
    invalidateCache(/project/);
  } else if (urlLower.includes('/leave')) {
    invalidateCache(/leave/);
    invalidateCache(/dashboard/);
  } else if (urlLower.includes('/notification')) {
    invalidateCache(/notification/);
  } else if (urlLower.includes('/holiday')) {
    invalidateCache(/holiday/);
  } else if (urlLower.includes('/project')) {
    invalidateCache(/project/);
  } else if (urlLower.includes('/salary') || urlLower.includes('/payroll') || urlLower.includes('/deduction')) {
    invalidateCache(/salary/);
    invalidateCache(/payroll/);
    invalidateCache(/deduction/);
  } else if (urlLower.includes('/screenshot') || urlLower.includes('/monitoring')) {
    invalidateCache(/screenshot/);
    invalidateCache(/monitoring/);
  }
};

export const invalidateCache = (pattern) => {
  if (!pattern) {
    cache.clear();
    return;
  }
  const regex = typeof pattern === 'string' ? new RegExp(pattern, 'i') : pattern;
  for (const key of cache.keys()) {
    if (regex.test(key)) {
      cache.delete(key);
    }
  }
};

export const clearApiCache = () => {
  cache.clear();
};

const getAuthorizationPartition = (config) => {
  const authorization = config.headers?.get?.('Authorization') || config.headers?.Authorization;
  if (!authorization) return 'anonymous';

  const token = String(authorization).replace(/^Bearer\s+/i, '');
  const tokenParts = token.split('.');
  return tokenParts.length === 3 ? tokenParts[2] : token;
};

const defaultAdapter = axios.getAdapter(axios.defaults.adapter);

const emitDataSyncEvent = (detail) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app_data_sync', { detail }));
  }
};

const requestWithSyncFeedback = async (config) => {
  const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  emitDataSyncEvent({ type: 'start', requestId });
  try {
    const response = await defaultAdapter(config);
    emitDataSyncEvent({ type: 'success', requestId, timestamp: Date.now() });
    return response;
  } catch (error) {
    emitDataSyncEvent({ type: 'error', requestId, timestamp: Date.now() });
    throw error;
  }
};

const cachingAdapter = async (config) => {
  const method = (config.method || 'get').toLowerCase();
  const url = config.url || '';

  // For non-GET requests, explicit skipCache, or binary downloads (blob/arraybuffer), pass directly to network adapter
  if (method !== 'get' || config.skipCache || config.responseType === 'blob' || config.responseType === 'arraybuffer') {
    if (method !== 'get') {
      invalidateOnMutation(url);
      return defaultAdapter(config);
    }
    return requestWithSyncFeedback(config);
  }

  // Generate unique cache key based on method, URL, and query parameters
  const paramStr = config.params ? JSON.stringify(config.params) : '';
  const cacheKey = `${getAuthorizationPartition(config)}:${method}:${url}:${paramStr}`;

  // 1. Check if we have a valid cached response in memory
  const now = Date.now();
  const cached = cache.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    cache.delete(cacheKey);
    cache.set(cacheKey, cached);
    emitDataSyncEvent({ type: 'cached', timestamp: now });
    return {
      data: JSON.parse(JSON.stringify(cached.data)),
      status: cached.status,
      statusText: cached.statusText,
      headers: cached.headers,
      config,
      request: cached.request,
      isCached: true
    };
  }

  // 2. Check if an identical network call is already in-flight (deduplication)
  if (inFlight.has(cacheKey)) {
    const inFlightPromise = inFlight.get(cacheKey);
    const response = await inFlightPromise;
    emitDataSyncEvent({ type: 'cached', timestamp: Date.now() });
    return {
      ...response,
      data: JSON.parse(JSON.stringify(response.data)),
      config
    };
  }

  // 3. Dispatch fresh request through standard network adapter
  const requestPromise = (async () => {
    try {
      const response = await requestWithSyncFeedback(config);
      const ttl = config.ttl !== undefined ? config.ttl : getCacheTTL(url);
      if (ttl > 0 && response.status >= 200 && response.status < 300) {
        const cacheTime = Date.now();
        for (const [key, entry] of cache) {
          if (cacheTime >= entry.expiresAt) cache.delete(key);
        }
        cache.delete(cacheKey);
        cache.set(cacheKey, {
          data: response.data,
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
          expiresAt: Date.now() + ttl
        });
        while (cache.size > MAX_CACHE_ENTRIES) {
          cache.delete(cache.keys().next().value);
        }
      }
      return response;
    } finally {
      inFlight.delete(cacheKey);
    }
  })();

  inFlight.set(cacheKey, requestPromise);
  return requestPromise;
};

const api = axios.create({
  baseURL: BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  adapter: cachingAdapter
});

// Automatically attach the auth token to every request if the user is logged in
api.interceptors.request.use((config) => {
  let token = null;
  try {
    token = localStorage.getItem('auth_token') || localStorage.getItem('token');
  } catch {}

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

api.interceptors.response.use(
  (response) => {
    const url = response.config?.url || '';
    const isEmployeeDirectoryRequest =
      /\/api\/users\/all(?:[?#]|$)/i.test(url) ||
      /\/api\/employee\/list(?:[?#]|$)/i.test(url);

    if (isEmployeeDirectoryRequest && response.config?.includeInactiveEmployees !== true) {
      response.data = filterInactiveEmployeeDirectoryResponse(response.data);
    }

    return response;
  },
  (error) => {
    const token = (() => {
      try {
        return localStorage.getItem('auth_token') || localStorage.getItem('token');
      } catch {
        return null;
      }
    })();

    if (error?.response?.status === 401 && token && isTokenExpired(token)) {
      try {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('token');
        localStorage.removeItem('auth_user');
      } catch {}
      clearApiCache();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('app_session_expired'));
        if (window.location.pathname !== '/') window.location.replace('/');
      }
    }
    return Promise.reject(error);
  }
);

export default api;