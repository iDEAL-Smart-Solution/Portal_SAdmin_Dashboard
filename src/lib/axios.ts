import axios from 'axios';
import { getErrorMessage, showError, showSuccess } from './notifications';

// const BASE_URL = 'http://localhost:5093/api/';
export const BASE_URL = "https://portal-api.idealsmartsolutions.com/api";

const isSchoolAdminRole = (role?: string) => role?.trim().toLowerCase() === 'admin';

export const FileBaseUrl = 'https://pub-3c097fbfc9714a69b02f7640ab008bd3.r2.dev';
// 
const axiosInstance = axios.create({
  baseURL: BASE_URL,
});

const SUCCESS_METHODS = new Set(['post', 'put', 'patch', 'delete']);

const getResponseMessage = (data: any): string | undefined => {
  if (!data) return undefined;
  if (typeof data === 'string') return data;
  return data.message || data.details || data.error;
};

const isAuthLoginRequest = (config?: any) => {
  const requestUrl = String(config?.url || '').toLowerCase();
  return requestUrl.includes('/auth/login');
};

axiosInstance.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem('token');
    const schoolId = sessionStorage.getItem('SchoolId');
    const userStr = sessionStorage.getItem('user');

    // Check if user is Admin before making API calls
    if (token && userStr) {
      try {
        const user = JSON.parse(userStr);
        if (!isSchoolAdminRole(user.role)) {
          // Clear invalid session data
          sessionStorage.removeItem('token');
          sessionStorage.removeItem('user');
          sessionStorage.removeItem('SchoolId');
          
          // Redirect to login by throwing an error
          return Promise.reject(new Error('Access denied. Only School Admin accounts can access this dashboard.'));
        }
      } catch {
        // If parsing fails, clear invalid data
        sessionStorage.removeItem('token');
        sessionStorage.removeItem('user');
        sessionStorage.removeItem('SchoolId');
        return Promise.reject(new Error('Invalid session data. Please login again.'));
      }
    }

    if (token) {
      config.headers['Authorization'] = `Bearer ${token}`;
      config.headers['SchoolID'] = schoolId;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor to handle unauthorized responses
axiosInstance.interceptors.response.use(
  (response) => {
    const method = response.config?.method?.toLowerCase();
    const shouldShowSuccess = method ? SUCCESS_METHODS.has(method) && !isAuthLoginRequest(response.config) : false;

    if (shouldShowSuccess) {
      const message = getResponseMessage(response.data) || 'Operation completed successfully';
      showSuccess(message);
    }

    return response;
  },
  (error) => {
    if (error.response?.status === 401) {
      // Clear the session only when authentication has failed. A 403 means the
      // user is signed in but lacks permission for this particular action.
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('user');
      sessionStorage.removeItem('SchoolId');
      
      // Reload the page to trigger login flow
      window.location.reload();
    }

    showError(getErrorMessage(error));

    return Promise.reject(error);
  }
);

export default axiosInstance;

