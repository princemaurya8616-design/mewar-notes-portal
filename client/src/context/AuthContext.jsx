import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  apiRequest,
  clearStoredSessionToken,
  setStoredSessionToken,
} from '../services/api.js';

const AuthContext = createContext(null);
const AUTH_CACHE_KEY = 'mu_auth_snapshot_v1';

function clearAllPortalCaches() {
  try {
    sessionStorage.removeItem(AUTH_CACHE_KEY);
    sessionStorage.removeItem('mu_realtime_channel_v1');
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith('mu_student_dash_'))
      .forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}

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
      const authenticated = Boolean(data.authenticated);
      if (!authenticated) {
        clearStoredSessionToken();
        clearAllPortalCaches();
      }
      const next = {
        loading: false,
        authenticated,
        userType: authenticated ? data.userType || null : null,
        user: authenticated ? data.user || null : null,
        redirectTo: authenticated ? data.redirectTo || null : null,
      };
      writeCachedAuth(next);
      setAuthState(next);
      return data;
    } catch (err) {
      const isAuthRejected = err?.status === 401 || err?.status === 403;
      if (isAuthRejected) {
        clearStoredSessionToken();
        clearAllPortalCaches();
        setAuthState({
          loading: false,
          authenticated: false,
          userType: null,
          user: null,
          redirectTo: null,
        });
      } else {
        setAuthState((prev) =>
          prev.authenticated
            ? { ...prev, loading: false }
            : {
                loading: false,
                authenticated: false,
                userType: null,
                user: null,
                redirectTo: null,
              }
        );
      }
      return null;
    }
  }, []);

  useEffect(() => {
    // Always verify session in background on mount so expired cookies/tokens never leave stale cached profiles
    refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    const onUnauthorized = () => {
      refreshSession();
    };
    window.addEventListener('mu:unauthorized', onUnauthorized);
    return () => window.removeEventListener('mu:unauthorized', onUnauthorized);
  }, [refreshSession]);

  const loginStudent = useCallback(async (murId) => {
    const data = await apiRequest('/auth/student-login', {
      method: 'POST',
      body: JSON.stringify({ murId }),
    });
    if (data?.sessionToken) {
      setStoredSessionToken(data.sessionToken);
    }
    clearAllPortalCaches();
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
    if (data?.accessToken) {
      setStoredSessionToken(data.accessToken);
    }
    clearAllPortalCaches();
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
    } catch {
      // Ignore network errors during logout
    } finally {
      clearStoredSessionToken();
      clearAllPortalCaches();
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
