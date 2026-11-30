import { create } from 'zustand';
import { LoginResponse, AuthState, LoginApiResponse, SchoolInfo } from '../types/auth';
import axiosInstance from '../lib/axios';

const isSchoolAdminRole = (role?: string) => role?.trim().toLowerCase() === 'admin';

const ACCESS_DENIED_MESSAGE = 'Access denied. Only School Admin accounts can access this dashboard. Please login with an appropriate School Admin account.';

interface AuthStore extends AuthState {
  // Actions
  login: (credentials: { UIN: string; password: string }) => Promise<LoginResponse>;
  forgotPassword: (email: string, schoolDomain: string) => Promise<void>;
  resetPassword: (token: string, newPassword: string, schoolDomain: string) => Promise<void>;
  logout: () => void;
  clearError: () => void;
  isAdmin: () => boolean;
}

// Initialize state from sessionStorage
const initializeAuth = () => {
  const token = sessionStorage.getItem('token');
  const userStr = sessionStorage.getItem('user');
  const schoolInfoStr = sessionStorage.getItem('schoolInfo');
  
  if (token && userStr) {
    try {
      const user = JSON.parse(userStr);
      
      // Check if user role is Admin
      if (!isSchoolAdminRole(user.role)) {
        // Clear invalid data for non-Admin users
        sessionStorage.removeItem('token');
        sessionStorage.removeItem('user');
        sessionStorage.removeItem('SchoolId');
        sessionStorage.removeItem('schoolInfo');
        
        return {
          isAuthenticated: false,
          user: null,
          schoolInfo: null,
          isLoading: false,
          error: ACCESS_DENIED_MESSAGE
        };
      }

      // Load schoolInfo if available
      let schoolInfo: SchoolInfo | null = null;
      if (schoolInfoStr) {
        try {
          schoolInfo = JSON.parse(schoolInfoStr);
        } catch {
          schoolInfo = null;
        }
      }
      
      return {
        isAuthenticated: true,
        user,
        schoolInfo,
        isLoading: false,
        error: null
      };
    } catch {
      // If parsing fails, clear invalid data
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('user');
      sessionStorage.removeItem('SchoolId');
      sessionStorage.removeItem('schoolInfo');
    }
  }
  
  return {
    isAuthenticated: false,
    user: null,
    schoolInfo: null,
    isLoading: false,
    error: null
  };
};

export const useAuthStore = create<AuthStore>((set, get) => ({
  // Initial state from sessionStorage
  ...initializeAuth(),

  forgotPassword: async (email, schoolDomain) => { await axiosInstance.post('/Auth/forgot-password', { email, schoolDomain, portal: 'admin' }); },
  resetPassword: async (token, newPassword, schoolDomain) => { await axiosInstance.post('/Auth/reset-password', { token, newPassword, schoolDomain, portal: 'admin' }); },

  // Actions
  login: async (credentials: { UIN: string; password: string }) => {
    set({ isLoading: true, error: null });
    
    try {
      // Call the real API endpoint
      const response = await axiosInstance.post<LoginApiResponse>('/Auth/login', {
        UIN: credentials.UIN,
        Password: credentials.password
      });

      const { success, message, data } = response.data;

      if (success && data) {
        const { user, token } = data;

        // Check if user role is Admin
        if (!isSchoolAdminRole(user.role)) {
          sessionStorage.removeItem('token');
          sessionStorage.removeItem('user');
          sessionStorage.removeItem('SchoolId');
          sessionStorage.removeItem('schoolInfo');

          set({ 
            error: ACCESS_DENIED_MESSAGE,
            isLoading: false 
          });
          
          return {
            success: false,
            message: ACCESS_DENIED_MESSAGE
          };
        }

        // Store token, user, and SchoolId in sessionStorage
        sessionStorage.setItem('token', token);
        sessionStorage.setItem('user', JSON.stringify(user));
        sessionStorage.setItem('SchoolId', user.schoolId);

        // Fetch school info
        let schoolInfo: SchoolInfo | null = null;
        try {
          const schoolResponse = await axiosInstance.get<any>('/AcademicSession/get-current-session');
          if (schoolResponse.data?.data) {
            const schoolData = schoolResponse.data.data;
            schoolInfo = {
              name: schoolData.schoolName || 'School',
              logo: schoolData.schoolLogoFilePath || null
            };
            sessionStorage.setItem('schoolInfo', JSON.stringify(schoolInfo));
          }
        } catch (schoolError) {
          // School info fetch failed, but login is still successful
          // Use default values
          schoolInfo = {
            name: 'School',
            logo: null
          };
          sessionStorage.setItem('schoolInfo', JSON.stringify(schoolInfo));
        }

        set({ 
          isAuthenticated: true, 
          user: user,
          schoolInfo: schoolInfo,
          isLoading: false 
        });
        
        return {
          success: true,
          message,
          user: user,
          token: token
        };
      } else {
        set({ 
          error: message, 
          isLoading: false 
        });
        
        return {
          success: false,
          message
        };
      }
    } catch (error: any) {
      let errorMessage = 'Login failed. Please try again.';
      
      // Handle different error responses from the API
      if (error.response) {
        const responseData = error.response.data;
        
        // Priority order: details > message > fallback
        // This matches the backend error structure where details contains the specific error
        if (responseData?.details) {
          // Use the details field as the primary error message (most specific)
          // Example: { message: "An unexpected error occurred.", details: "Incorrect UIN" }
          errorMessage = responseData.details;
        } else if (responseData?.message) {
          // Fallback to message field if details is not available
          errorMessage = responseData.message;
        } else if (responseData) {
          // If response data exists but no specific fields, use the data itself
          errorMessage = typeof responseData === 'string' ? responseData : JSON.stringify(responseData);
        }
      } else if (error.request) {
        // Network error - server unreachable
        errorMessage = 'Unable to connect to the server. Please check your connection.';
      } else if (error.message) {
        // Handle cases where error has a message property (like our custom axios interceptor errors)
        errorMessage = error.message;
      }

      set({ 
        error: errorMessage, 
        isLoading: false 
      });
      
      return {
        success: false,
        message: errorMessage
      };
    }
  },

  logout: () => {
    // Clear sessionStorage
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');
    sessionStorage.removeItem('SchoolId');
    sessionStorage.removeItem('schoolInfo');

    set({ 
      isAuthenticated: false, 
      user: null,
      schoolInfo: null,
      error: null 
    });
  },

  clearError: () => {
    set({ error: null });
  },

  isAdmin: (): boolean => {
    const { user } = get();
    return isSchoolAdminRole(user?.role);
  }
}));
