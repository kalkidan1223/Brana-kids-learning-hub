import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';
const PARENT_PIN_PROTECTED_ROUTES = new Set([
  '/auth/logout',
  '/auth/child/logout',
  '/auth/change-password',
  '/auth/profile-image',
]);

const axiosClient = axios.create({
  baseURL: BASE_URL,
  withCredentials: true, // sends the httpOnly refresh-token cookie
});

let accessToken = null;
let parentPinApprovalToken = null;
let refreshPromise = null;
let activeChildId = typeof window !== 'undefined' ? localStorage.getItem('active_child_id') : null;

export function setAccessToken(token) {
  accessToken = token;
  if (!token) parentPinApprovalToken = null;
}

export function setParentPinApprovalToken(token) {
  parentPinApprovalToken = token;
}

export function setActiveChildId(id) {
  activeChildId = id;
  if (typeof window !== 'undefined') {
    if (id) {
      localStorage.setItem('active_child_id', id);
    } else {
      localStorage.removeItem('active_child_id');
    }
  }
}

export function getActiveChildId() {
  return activeChildId || (typeof window !== 'undefined' ? localStorage.getItem('active_child_id') : null);
}

axiosClient.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  if (parentPinApprovalToken && PARENT_PIN_PROTECTED_ROUTES.has(config.url)) {
    config.headers['X-Parent-Pin-Approval'] = parentPinApprovalToken;
  }
  const childId = getActiveChildId();
  if (childId) {
    config.headers['X-Child-Id'] = childId;
  }
  return config;
});

// On a 401 with TOKEN_EXPIRED, refresh once and retry the original request.
// Concurrent 401s share a single refresh call instead of firing one each.
axiosClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const isExpired = error.response?.data?.code === 'TOKEN_EXPIRED';

    if (isExpired && !original._retry) {
      original._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = axiosClient.post('/auth/refresh').finally(() => {
            refreshPromise = null;
          });
        }
        const { data } = await refreshPromise;
        setAccessToken(data.access_token);
        original.headers.Authorization = `Bearer ${data.access_token}`;
        return axiosClient(original);
      } catch (refreshError) {
        setAccessToken(null);
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default axiosClient;
