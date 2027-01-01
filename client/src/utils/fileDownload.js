import { getStoredSessionToken } from '../services/api.js';

const IMAGE_EXTS = new Set([
  'PNG',
  'JPG',
  'JPEG',
  'WEBP',
  'GIF',
  'BMP',
  'SVG',
  'AVIF',
  'HEIC',
  'HEIF',
]);

const SPREADSHEET_EXTS = new Set(['XLSX', 'XLS', 'CSV', 'ODS']);

const TEXT_CODE_EXTS = new Set([
  'TXT',
  'MD',
  'JSON',
  'LOG',
  'XML',
  'YAML',
  'YML',
  'JS',
  'TS',
  'JSX',
  'TSX',
  'PY',
  'JAVA',
  'C',
  'CPP',
  'H',
  'HTML',
  'CSS',
  'SQL',
  'SH',
  'INI',
  'ENV',
]);

const VIDEO_EXTS = new Set(['MP4', 'WEBM', 'MOV', 'M4V', 'OGV']);
const AUDIO_EXTS = new Set(['MP3', 'WAV', 'OGG', 'AAC', 'M4A', 'FLAC']);

const KNOWN_EXTS = new Set([
  'PDF',
  'DOC',
  'DOCX',
  'PPT',
  'PPTX',
  'ZIP',
  'RAR',
  '7Z',
  ...IMAGE_EXTS,
  ...SPREADSHEET_EXTS,
  ...TEXT_CODE_EXTS,
  ...VIDEO_EXTS,
  ...AUDIO_EXTS,
]);

function extractValidExtFromText(segment) {
  const clean = String(segment || '').trim();
  if (!clean) return '';
  const match = clean.match(/\.([a-z0-9]{1,8})$/i);
  if (!match) return '';
  return match[1].toUpperCase();
}

function extractExtFromUrl(rawUrl) {
  if (!rawUrl) return '';
  try {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
    const pathname = decodeURIComponent(new URL(rawUrl, origin).pathname);
    const lastSeg = pathname.split('/').pop() || '';
    return extractValidExtFromText(lastSeg);
  } catch {
    return '';
  }
}

export function getAttachmentExtension(name, url) {
  const nameExt = extractValidExtFromText(name);
  const urlExt = extractExtFromUrl(url);

  if (urlExt && KNOWN_EXTS.has(urlExt)) return urlExt;
  if (nameExt && KNOWN_EXTS.has(nameExt)) return nameExt;
  if (urlExt) return urlExt;
  if (nameExt) return nameExt;
  return 'FILE';
}

export function classifyFileFormat(ext, kind = 'file') {
  const upper = String(ext || '').trim().toUpperCase();
  if (kind === 'image' || IMAGE_EXTS.has(upper)) return 'image';
  if (upper === 'PDF') return 'pdf';
  if (upper === 'DOCX') return 'docx';
  if (upper === 'PPTX') return 'pptx';
  if (SPREADSHEET_EXTS.has(upper)) return 'spreadsheet';
  if (TEXT_CODE_EXTS.has(upper)) return 'text';
  if (VIDEO_EXTS.has(upper)) return 'video';
  if (AUDIO_EXTS.has(upper)) return 'audio';
  if (upper === 'ZIP') return 'zip';
  if (upper === 'DOC' || upper === 'PPT') return 'legacy_office';
  return 'other';
}

export function isProxiedStorageUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/api/mock-storage/')) return true;
  if (trimmed.startsWith('/api/messages/file-proxy')) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      (host.endsWith('.supabase.co') || host.endsWith('.supabase.in')) &&
      parsed.pathname.startsWith('/storage/v1/')
    );
  } catch {
    return false;
  }
}

export function buildFileProxyUrl(
  rawUrl,
  { name = '', download = false, includeToken = false } = {}
) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  if (!isProxiedStorageUrl(trimmed)) {
    return trimmed;
  }

  const params = new URLSearchParams();
  params.set('url', trimmed);
  if (name) params.set('name', name);
  if (download) params.set('download', '1');
  if (includeToken) {
    const token = getStoredSessionToken();
    if (token) params.set('token', token);
  }
  return `/api/messages/file-proxy?${params.toString()}`;
}

export function ensureFilenameWithExtension(name, url) {
  const rawName = String(name || '').trim() || 'university-file';
  const safeBase = rawName.replace(/[\\/:*?"<>|\r\n]+/g, '_').trim();
  const ext = getAttachmentExtension(name, url);
  const existingExt = extractValidExtFromText(safeBase);
  if (
    existingExt &&
    (KNOWN_EXTS.has(existingExt) || (ext !== 'FILE' && existingExt === ext))
  ) {
    return safeBase;
  }
  if (ext && ext !== 'FILE') {
    return `${safeBase}.${ext.toLowerCase()}`;
  }
  return safeBase;
}

const MEDIA_CACHE_NAME = 'mu-portal-media-v1';
const MEMORY_CACHE_MAX_ITEMS = 42;
const MEMORY_CACHE_MAX_BYTES = 64 * 1024 * 1024;
const PERSISTENT_CACHE_MAX_BYTES = 10 * 1024 * 1024;

const memoryMediaCache = new Map();
const inFlightBlobMap = new Map();
let memoryCacheBytes = 0;

function getCanonicalCacheKey(rawUrl, fileName = '') {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  const proxyUrl = buildFileProxyUrl(trimmed, {
    name: fileName,
    download: false,
    includeToken: false,
  });
  return proxyUrl || trimmed;
}

function getCacheStorageRequestUrl(cacheKey) {
  if (!cacheKey) return null;
  if (cacheKey.startsWith('http://') || cacheKey.startsWith('https://')) {
    return cacheKey;
  }
  if (typeof window !== 'undefined' && cacheKey.startsWith('/')) {
    return `${window.location.origin}${cacheKey}`;
  }
  return null;
}

function storeInMemoryMediaCache(cacheKey, blob) {
  if (!cacheKey || !blob || blob.size <= 0 || blob.size > 24 * 1024 * 1024) {
    return null;
  }
  const existing = memoryMediaCache.get(cacheKey);
  if (existing) {
    memoryMediaCache.delete(cacheKey);
    memoryMediaCache.set(cacheKey, {
      ...existing,
      lastUsed: Date.now(),
    });
    return existing.objectUrl;
  }

  let objectUrl = null;
  try {
    objectUrl = URL.createObjectURL(blob);
  } catch {
    return null;
  }

  memoryMediaCache.set(cacheKey, {
    blob,
    objectUrl,
    size: blob.size,
    lastUsed: Date.now(),
  });
  memoryCacheBytes += blob.size;

  while (
    memoryMediaCache.size > MEMORY_CACHE_MAX_ITEMS ||
    memoryCacheBytes > MEMORY_CACHE_MAX_BYTES
  ) {
    const oldestKey = memoryMediaCache.keys().next().value;
    if (!oldestKey) break;
    const evicted = memoryMediaCache.get(oldestKey);
    memoryMediaCache.delete(oldestKey);
    if (evicted) {
      memoryCacheBytes = Math.max(0, memoryCacheBytes - (evicted.size || 0));
      if (evicted.objectUrl) {
        const staleUrl = evicted.objectUrl;
        setTimeout(() => {
          try {
            URL.revokeObjectURL(staleUrl);
          } catch {
            // Ignore cleanup errors
          }
        }, 15000);
      }
    }
  }

  return objectUrl;
}

async function readPersistentMediaCache(cacheKey) {
  if (typeof caches === 'undefined') return null;
  const reqUrl = getCacheStorageRequestUrl(cacheKey);
  if (!reqUrl) return null;
  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    const match = await cache.match(reqUrl);
    if (!match) return null;
    const blob = await match.blob();
    return blob && blob.size > 0 ? blob : null;
  } catch {
    return null;
  }
}

async function writePersistentMediaCache(cacheKey, blob) {
  if (
    typeof caches === 'undefined' ||
    !blob ||
    blob.size <= 0 ||
    blob.size > PERSISTENT_CACHE_MAX_BYTES
  ) {
    return;
  }
  const reqUrl = getCacheStorageRequestUrl(cacheKey);
  if (!reqUrl) return;
  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    const response = new Response(blob, {
      status: 200,
      headers: {
        'Content-Type': blob.type || 'application/octet-stream',
        'X-MU-Cached-At': String(Date.now()),
      },
    });
    await cache.put(reqUrl, response);
  } catch {
    // Quota or private-browsing CacheStorage error; non-fatal
  }
}

export function resolveFastMediaUrl(rawUrl, fileName = '') {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  const cacheKey = getCanonicalCacheKey(trimmed, fileName);
  const hit = memoryMediaCache.get(cacheKey);
  if (hit?.objectUrl) {
    hit.lastUsed = Date.now();
    return hit.objectUrl;
  }
  return '';
}

export function cacheUploadedMediaBlob(rawUrl, blobOrFile, fileName = '') {
  const cacheKey = getCanonicalCacheKey(rawUrl, fileName || blobOrFile?.name || '');
  if (!cacheKey || !blobOrFile) return '';
  const objectUrl = storeInMemoryMediaCache(cacheKey, blobOrFile);
  writePersistentMediaCache(cacheKey, blobOrFile).catch(() => {});
  return objectUrl || '';
}

async function fetchNetworkBlob(trimmed, fileName = '') {
  const token = getStoredSessionToken();
  const proxyUrl = buildFileProxyUrl(trimmed, {
    name: fileName,
    download: false,
    includeToken: false,
  });

  if (proxyUrl.startsWith('/api/messages/file-proxy')) {
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const resp = await fetch(proxyUrl, {
        credentials: 'include',
        headers,
      });
      if (resp.ok) {
        return await resp.blob();
      }
      if (
        (resp.status === 413 || resp.status >= 500) &&
        /^https:\/\//i.test(trimmed)
      ) {
        const directResp = await fetch(trimmed, { mode: 'cors' });
        if (directResp.ok) {
          return await directResp.blob();
        }
      }
      let errMsg = `Unable to load file (${resp.status}).`;
      try {
        const errJson = await resp.json();
        if (errJson?.error) errMsg = errJson.error;
      } catch {
        // Ignore JSON parse error
      }
      throw new Error(errMsg);
    } catch (err) {
      if (/^https:\/\//i.test(trimmed)) {
        try {
          const directResp = await fetch(trimmed, { mode: 'cors' });
          if (directResp.ok) {
            return await directResp.blob();
          }
        } catch {
          // Throw original error below
        }
      }
      throw err;
    }
  }

  const directResp = await fetch(trimmed);
  if (!directResp.ok) {
    throw new Error(`Unable to load file (${directResp.status}).`);
  }
  return await directResp.blob();
}

export async function fetchFileBlob(rawUrl, fileName = '') {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('File link is missing.');
  }

  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    const resp = await fetch(trimmed);
    if (!resp.ok) throw new Error('Unable to read local file.');
    return await resp.blob();
  }

  const cacheKey = getCanonicalCacheKey(trimmed, fileName);
  const memHit = memoryMediaCache.get(cacheKey);
  if (memHit?.blob) {
    memHit.lastUsed = Date.now();
    return memHit.blob;
  }

  if (inFlightBlobMap.has(cacheKey)) {
    return inFlightBlobMap.get(cacheKey);
  }

  const loadPromise = (async () => {
    const persisted = await readPersistentMediaCache(cacheKey);
    if (persisted) {
      storeInMemoryMediaCache(cacheKey, persisted);
      return persisted;
    }
    const blob = await fetchNetworkBlob(trimmed, fileName);
    storeInMemoryMediaCache(cacheKey, blob);
    writePersistentMediaCache(cacheKey, blob).catch(() => {});
    return blob;
  })();

  inFlightBlobMap.set(cacheKey, loadPromise);
  try {
    return await loadPromise;
  } finally {
    inFlightBlobMap.delete(cacheKey);
  }
}

export async function getOrLoadMediaObjectUrl(rawUrl, fileName = '') {
  const fast = resolveFastMediaUrl(rawUrl, fileName);
  if (fast) return fast;

  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  const cacheKey = getCanonicalCacheKey(trimmed, fileName);
  const blob = await fetchFileBlob(trimmed, fileName);
  const hit = memoryMediaCache.get(cacheKey);
  if (hit?.objectUrl) return hit.objectUrl;
  return storeInMemoryMediaCache(cacheKey, blob) || '';
}

const queuedPrefetchKeys = new Set();

export function prefetchMediaUrls(
  items = [],
  { maxConcurrent = 2, maxItems = 12, immediate = false } = {}
) {
  if (typeof window === 'undefined' || !Array.isArray(items) || items.length === 0) {
    return () => {};
  }

  const targets = [];
  for (const item of items) {
    const url = typeof item === 'string' ? item : item?.url;
    const name = typeof item === 'string' ? '' : item?.name || '';
    const trimmed = String(url || '').trim();
    if (!trimmed || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
      continue;
    }
    const key = getCanonicalCacheKey(trimmed, name);
    if (!key || memoryMediaCache.has(key) || queuedPrefetchKeys.has(key)) {
      continue;
    }
    queuedPrefetchKeys.add(key);
    targets.push({ url: trimmed, name, key });
    if (targets.length >= maxItems) break;
  }

  if (targets.length === 0) return () => {};

  let cancelled = false;
  let idleId = null;

  const runQueue = async () => {
    let idx = 0;
    const workers = Array.from(
      { length: Math.min(maxConcurrent, targets.length) },
      async () => {
        while (!cancelled && idx < targets.length) {
          const item = targets[idx++];
          try {
            await fetchFileBlob(item.url, item.name);
          } catch {
            queuedPrefetchKeys.delete(item.key);
          }
        }
      }
    );
    await Promise.all(workers);
  };

  if (immediate) {
    runQueue().catch(() => {});
  } else if (typeof window.requestIdleCallback === 'function') {
    idleId = window.requestIdleCallback(() => {
      if (!cancelled) runQueue().catch(() => {});
    }, { timeout: 1200 });
  } else {
    idleId = window.setTimeout(() => {
      if (!cancelled) runQueue().catch(() => {});
    }, 180);
  }

  return () => {
    cancelled = true;
    if (idleId !== null) {
      if (typeof window.cancelIdleCallback === 'function' && !immediate) {
        try {
          window.cancelIdleCallback(idleId);
        } catch {
          clearTimeout(idleId);
        }
      } else {
        clearTimeout(idleId);
      }
    }
  };
}

function triggerAnchorDownload(href, fileName) {
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function triggerHiddenIframeDownload(downloadUrl) {
  const frame = document.createElement('iframe');
  frame.style.display = 'none';
  frame.setAttribute('aria-hidden', 'true');
  frame.src = downloadUrl;
  document.body.appendChild(frame);
  setTimeout(() => {
    try {
      frame.remove();
    } catch {
      // Ignore cleanup error
    }
  }, 60000);
}

/**
 * Directly downloads any attachment format without opening an external Chrome/browser tab.
 */
export async function downloadFileDirect(rawUrl, rawFileName = 'university-file') {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Download link is unavailable.');
  }

  const fileName = ensureFilenameWithExtension(rawFileName, trimmed);

  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
    triggerAnchorDownload(trimmed, fileName);
    return;
  }

  try {
    const blob = await fetchFileBlob(trimmed, fileName);
    const blobUrl = URL.createObjectURL(blob);
    triggerAnchorDownload(blobUrl, fileName);
    setTimeout(() => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // Ignore cleanup error
      }
    }, 60000);
    return;
  } catch (err) {
    if (isProxiedStorageUrl(trimmed)) {
      const attachmentUrl = buildFileProxyUrl(trimmed, {
        name: fileName,
        download: true,
        includeToken: true,
      });
      triggerHiddenIframeDownload(attachmentUrl);
      return;
    }
    throw err;
  }
}
