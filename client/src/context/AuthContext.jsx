import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { apiRequest } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [authState, setAuthState] = useState({
    loading: true,
    authenticated: false,
    userType: null, // 'student' | 'staff' | null
    user: null,
    redirectTo: null,
  });

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest('/auth/session', { method: 'GET' });
      setAuthState({
        loading: false,
        authenticated: Boolean(data.authenticated),
        userType: data.userType || null,
        user: data.user || null,
        redirectTo: data.redirectTo || null,
      });
      return data;
    } catch {
      setAuthState({
        loading: false,
        authenticated: false,
        userType: null,
        user: null,
        redirectTo: null,
      });
      return null;
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const loginStudent = useCallback(async (murId) => {
    const data = await apiRequest('/auth/student-login', {
      method: 'POST',
      body: JSON.stringify({ murId }),
    });
    setAuthState({
      loading: false,
      authenticated: true,
      userType: 'student',
      user: data.student,
      redirectTo: data.redirectTo,
    });
    return data;
  }, []);

  const loginStaff = useCallback(async (loginId, password) => {
    const data = await apiRequest('/auth/staff-login', {
      method: 'POST',
      body: JSON.stringify({ loginId, password }),
    });
    setAuthState({
      loading: false,
      authenticated: true,
      userType: 'staff',
      user: data.user,
      redirectTo: data.redirectTo,
    });
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } finally {
      setAuthState({
        loading: false,
        authenticated: false,
        userType: null,
        user: null,
        redirectTo: null,
      });
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        ...authState,
        refreshSession,
        loginStudent,
        loginStaff,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
