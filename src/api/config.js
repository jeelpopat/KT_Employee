const configuredApiBaseUrl =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) ||
  (typeof process !== 'undefined' && process.env?.REACT_APP_API_BASE_URL) ||
  '';

export const BASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.DEV)
    ? ''
    : (configuredApiBaseUrl.replace(/\/$/, '') || 'https://api.kevalontechnology.com');
export const API_BASE_URL = BASE_URL;

/**
 * Helper to construct an endpoint URL safely with BASE_URL
 * @param {string} endpoint 
 * @returns {string}
 */
export const getApiUrl = (endpoint = '') => {
  if (!endpoint) return BASE_URL;
  if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) return endpoint;
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${BASE_URL}${cleanEndpoint}`;
};

export default BASE_URL;
