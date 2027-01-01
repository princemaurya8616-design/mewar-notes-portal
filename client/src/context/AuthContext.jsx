import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  apiRequest,
  clearStoredSessionToken,
  getStoredSessionToken,
  setStoredSessionToken,
} from '../services/api.js';
import MewarLoaderScreen from '../components/MewarLoaderScreen.jsx';

const AuthContext = createContext(null);
const AUTH_CACHE_KEY = 'mu_auth_snapshot_v1';
const PERSISTENT_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function clearStorageByPrefix(storage, prefix) {
  if (!storage) return;
  try {
    Object.keys(storage)
      .filter((k) => k.startsWith(prefix))
      .forEach((k) => storage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}

function clearAllPortalCaches() {
  for (const store of [
    typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    typeof localStorage !== 'undefined' ? localStorage : null,
  ]) {
    if (!store) continue;
    try {
      store.removeItem(AUTH_CACHE_KEY);
      store.removeItem('mu_realtime_channel_v1');
      clearStorageByPrefix(store, 'mu_student_dash_');
    } catch {
      // Ignore storage errors
    }
  }
}

function readCachedAuth() {
  for (const store of [
    typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    typeof localStorage !== 'undefined' ? localStorage : null,
  ]) {
    if (!store) continue;
    try {
      const raw = store.getItem(AUTH_CACHE_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed?.authenticated && parsed?.user && parsed?.userType) {
        const verifiedAt = Number(parsed.verifiedAt || 0);
        if (verifiedAt > 0 && Date.now() - verifiedAt > PERSISTENT_SESSION_TTL_MS) {
          continue;
        }
        // Check if session token was explicitly cleared in localStorage
        const hasToken = Boolean(getStoredSessionToken());
        if (!hasToken && store === localStorage && verifiedAt > 0) {
          // Even if bearer token was unavailable (cookie-only), keep snapshot up to 7d
          // unless user explicitly logged out (which clears AUTH_CACHE_KEY too).
        }
        return {
          loading: false,
          authenticated: true,
          userType: parsed.userType,
          user: parsed.user,
          redirectTo: parsed.redirectTo || null,
          verifiedAt,
        };
      }
    } catch {
      // Ignore storage errors
    }
  }
  return null;
}

function writeCachedAuth(state) {
  const payload =
    state?.authenticated && state?.user
      ? JSON.stringify({
          authenticated: true,
          userType: state.userType,
          user: state.user,
          redirectTo: state.redirectTo || null,
          verifiedAt: Date.now(),
        })
      : '';

  for (const store of [
    typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    typeof localStorage !== 'undefined' ? localStorage : null,
  ]) {
    if (!store) continue;
    try {
      if (payload) {
        store.setItem(AUTH_CACHE_KEY, payload);
      } else {
        store.removeItem(AUTH_CACHE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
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

  const authEpochRef = useRef(0);
  const inFlightRefreshRef = useRef(null);

  const refreshSession = useCallback(async () => {
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }

    const requestEpoch = authEpochRef.current;
    const task = (async () => {
      try {
        const data = await apiRequest('/auth/session', { method: 'GET' });
        if (requestEpoch !== authEpochRef.current) {
          return null;
        }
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
        if (requestEpoch !== authEpochRef.current) {
          return null;
        }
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
      } finally {
        if (inFlightRefreshRef.current === task) {
          inFlightRefreshRef.current = null;
        }
      }
    })();

    inFlightRefreshRef.current = task;
    return task;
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
    authEpochRef.current += 1;
    inFlightRefreshRef.current = null;

    const data = await apiRequest('/auth/student-login', {
      method: 'POST',
      body: JSON.stringify({ murId }),
    });
    authEpochRef.current += 1;
    if (data?.sessionToken) {
      setStoredSessionToken(data.sessionToken);
    }
    clearAllPortalCaches();
    const next = {
      loading: false,
      authenticated: true,
      userType: 'student',
      user: data.student,
      redirectTo: data.redirectTo || '/student-dashboard',
    };
    writeCachedAuth(next);
    setAuthState(next);
    return data;
  }, []);

  const loginStaff = useCallback(async (loginId, password) => {
    authEpochRef.current += 1;
    inFlightRefreshRef.current = null;

    const data = await apiRequest('/auth/staff-login', {
      method: 'POST',
      body: JSON.stringify({ loginId, password }),
    });
    authEpochRef.current += 1;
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

  const [loggingOut, setLoggingOut] = useState(false);

  const logout = useCallback(async () => {
    setLoggingOut(true);
    authEpochRef.current += 1;
    inFlightRefreshRef.current = null;
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors during logout
    } finally {
      authEpochRef.current += 1;
      clearStoredSessionToken();
      clearAllPortalCaches();
      setAuthState({
        loading: false,
        authenticated: false,
        userType: null,
        user: null,
        redirectTo: null,
      });
      setLoggingOut(false);
    }
  }, []);

  const updateUserProfile = useCallback((partialUser = {}) => {
    setAuthState((prev) => {
      if (!prev?.authenticated || !prev?.user) return prev;
      const next = {
        ...prev,
        user: {
          ...prev.user,
          ...partialUser,
        },
      };
      writeCachedAuth(next);
      return next;
    });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        ...authState,
        loggingOut,
        refreshSession,
        loginStudent,
        loginStaff,
        logout,
        updateUserProfile,
      }}
    >
      {children}
      {loggingOut && (
        <MewarLoaderScreen
          overlay
          title="Aapka logout ho raha hai..."
          subtitle="Kripya pratiksha karein, aapka session band kiya ja raha hai"
        />
      )}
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
