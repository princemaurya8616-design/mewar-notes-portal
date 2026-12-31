const API_BASE = '/api';
const TOKEN_STORAGE_KEY = 'mu_session_token_v1';

export function getStoredSessionToken() {
  try {
    return (
      sessionStorage.getItem(TOKEN_STORAGE_KEY) ||
      localStorage.getItem(TOKEN_STORAGE_KEY) ||
      ''
    );
  } catch {
    return '';
  }
}

export function setStoredSessionToken(token) {
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearStoredSessionToken() {
  setStoredSessionToken('');
}

function isRetryableStatus(status) {
  return status === 502 || status === 503 || status === 504;
}

function buildFriendlyHttpError(status, data, rawText) {
  if (data?.error) return data.error;
  if (status === 413) {
    return 'File is too large for gateway upload. Please try again with direct upload.';
  }
  if (status === 502 || status === 503 || status === 504) {
    return 'Server is waking up or temporarily busy. Please try again in a moment.';
  }
  const cleanText = String(rawText || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleanText && cleanText.length < 180) {
    return cleanText;
  }
  return `Request failed with status ${status}`;
}

async function performFetchWithTimeout(url, fetchInit, timeoutMs) {
  const controller = new AbortController();
  const externalSignal = fetchInit?.signal;
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      throw new DOMException('Aborted', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    return await fetch(url, {
      ...fetchInit,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error(
        'Server response took too long. Please check your connection and try again.'
      );
      timeoutErr.isTransient = true;
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    if (err instanceof TypeError || /failed to fetch|network/i.test(err?.message || '')) {
      err.isTransient = true;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function apiRequest(path, options = {}) {
  const { timeoutMs = 22000, ...fetchOptions } = options;
  const method = String(fetchOptions.method || 'GET').toUpperCase();
  const isFormData =
    typeof FormData !== 'undefined' && fetchOptions.body instanceof FormData;
  const headers = isFormData
    ? { ...(fetchOptions.headers || {}) }
    : { 'Content-Type': 'application/json', ...(fetchOptions.headers || {}) };

  const token = getStoredSessionToken();
  if (token && !headers.Authorization && !headers.authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const canRetry =
    method === 'GET' ||
    path === '/auth/student-login' ||
    path === '/auth/staff-login' ||
    path === '/auth/session';

  const maxAttempts = canRetry ? 2 : 1;
  let lastError = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const response = await performFetchWithTimeout(
        `${API_BASE}${path}`,
        {
          credentials: 'include',
          ...fetchOptions,
          headers,
        },
        timeoutMs
      );

      let data = null;
      let rawText = '';
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        try {
          data = await response.json();
        } catch {
          data = null;
        }
      } else {
        try {
          rawText = await response.text();
        } catch {
          rawText = '';
        }
      }

      if (canRetry && attempt === 0 && isRetryableStatus(response.status)) {
        await new Promise((r) => setTimeout(r, 550));
        continue;
      }

      if (!response.ok) {
        if (
          response.status === 401 &&
          typeof window !== 'undefined' &&
          !path.startsWith('/auth/')
        ) {
          window.dispatchEvent(
            new CustomEvent('mu:unauthorized', { detail: { path } })
          );
        }
        const error = new Error(
          buildFriendlyHttpError(response.status, data, rawText)
        );
        error.status = response.status;
        error.data = data;
        throw error;
      }

      return data;
    } catch (err) {
      lastError = err;
      if (canRetry && attempt === 0 && err?.isTransient) {
        await new Promise((r) => setTimeout(r, 550));
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error('Network request failed.');
}
