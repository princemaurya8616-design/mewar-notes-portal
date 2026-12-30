import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { apiRequest } from '../services/api.js';

const AuthContext = createContext(null);
const AUTH_CACHE_KEY = 'mu_auth_snapshot_v1';
const AUTH_CACHE_TTL_MS = 3 * 60 * 1000;

function readCachedAuth() {
  try {
    const raw = sessionStorage.getItem(AUTH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.authenticated && parsed?.user && parsed?.userType) {
      return {
        loading: false,
        authenticated: true,
        userType: parsed.userType,
        user: parsed.user,
        redirectTo: parsed.redirectTo || null,
        verifiedAt: parsed.verifiedAt || 0,
      };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeCachedAuth(state) {
  try {
    if (state?.authenticated && state?.user) {
      sessionStorage.setItem(
        AUTH_CACHE_KEY,
        JSON.stringify({
          authenticated: true,
          userType: state.userType,
          user: state.user,
          redirectTo: state.redirectTo || null,
          verifiedAt: Date.now(),
        })
      );
    } else {
      sessionStorage.removeItem(AUTH_CACHE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function AuthProvider({ children }) {
  const [authState, setAuthState] = useState(() => {
    const cached = readCachedAuth();
    return (
      cached || {
        loading: true,
        authenticated: false,
        userType: null,
        user: null,
        redirectTo: null,
      }
    );
  });

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest('/auth/session', { method: 'GET' });
      const next = {
        loading: false,
        authenticated: Boolean(data.authenticated),
        userType: data.userType || null,
        user: data.user || null,
        redirectTo: data.redirectTo || null,
      };
      writeCachedAuth(next);
      setAuthState(next);
      return data;
    } catch {
      const next = {
        loading: false,
        authenticated: false,
        userType: null,
        user: null,
        redirectTo: null,
      };
      writeCachedAuth(next);
      setAuthState(next);
      return null;
    }
  }, []);

  useEffect(() => {
    const cached = readCachedAuth();
    const isFresh =
      cached &&
      cached.verifiedAt &&
      Date.now() - cached.verifiedAt < AUTH_CACHE_TTL_MS;
    if (!isFresh) {
      refreshSession();
    }
  }, [refreshSession]);

  const loginStudent = useCallback(async (murId) => {
    const data = await apiRequest('/auth/student-login', {
      method: 'POST',
      body: JSON.stringify({ murId }),
    });
    const next = {
      loading: false,
      authenticated: true,
      userType: 'student',
      user: data.student,
      redirectTo: data.redirectTo,
    };
    writeCachedAuth(next);
    setAuthState(next);
    return data;
  }, []);

  const loginStaff = useCallback(async (loginId, password) => {
    const data = await apiRequest('/auth/staff-login', {
      method: 'POST',
      body: JSON.stringify({ loginId, password }),
    });
    const next = {
      loading: false,
      authenticated: true,
      userType: 'staff',
      user: data.user,
      redirectTo: data.redirectTo,
    };
    writeCachedAuth(next);
    setAuthState(next);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } finally {
      try {
        sessionStorage.removeItem(AUTH_CACHE_KEY);
        Object.keys(sessionStorage)
          .filter((k) => k.startsWith('mu_student_dash_'))
          .forEach((k) => sessionStorage.removeItem(k));
      } catch {
        // Ignore storage errors
      }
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
