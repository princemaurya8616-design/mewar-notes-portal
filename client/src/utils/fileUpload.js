import { getStoredSessionToken } from '../services/api.js';

const COMPRESSIBLE_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/webp',
  'image/bmp',
  'image/heic',
  'image/heif',
]);

const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|gif|bmp|avif|svg|heic|heif)$/i;

export function isImageFileLike(file) {
  if (!file) return false;
  const mime = String(file.type || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  return IMAGE_EXT_REGEX.test(file.name || '');
}

function normalizeImageMime(file) {
  const mime = String(file?.type || '').toLowerCase();
  if (mime === 'image/jpg' || mime === 'image/pjpeg') return 'image/jpeg';
  if (mime.startsWith('image/')) return mime;
  const name = String(file?.name || '').toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

/**
 * Clones a File into an in-memory File object so Android/iOS content:// URIs
 * never trigger net::ERR_UPLOAD_FILE_CHANGED ("Failed to fetch") during upload,
 * even if the user switches tabs or closes a modal mid-upload.
 */
export async function cloneFileToMemory(file, fallbackMime = '') {
  if (!file) return file;
  if (file._inMemoryPrepared) return file;
  try {
    // Buffer up to 25 MB (full server limit) into memory immediately on file pick
    if (file.size <= 25 * 1024 * 1024 && typeof file.arrayBuffer === 'function') {
      const buf = await file.arrayBuffer();
      const cloned = new File([buf], file.name || 'attachment', {
        type: fallbackMime || file.type || 'application/octet-stream',
        lastModified: file.lastModified || Date.now(),
      });
      cloned._inMemoryPrepared = true;
      return cloned;
    }
  } catch {
    // Fall back to original file handle if arrayBuffer fails
  }
  return file;
}

async function decodeImageSource(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => {},
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Fast client-side image compression + in-memory buffering so mobile camera
 * photos upload quickly and never fail with ERR_UPLOAD_FILE_CHANGED.
 */
export async function optimizeImageForUpload(
  file,
  maxDimension = 1280,
  quality = 0.8
) {
  if (!file) return file;
  if (file._inMemoryPrepared) return file;

  const isImg = isImageFileLike(file);
  if (!isImg) {
    return cloneFileToMemory(file);
  }

  const safeMime = normalizeImageMime(file);
  const canCompress =
    COMPRESSIBLE_IMAGE_TYPES.has(safeMime) ||
    /\.(png|jpe?g|webp|bmp|heic|heif)$/i.test(file.name || '');

  if (!canCompress || file.size <= 220 * 1024) {
    return cloneFileToMemory(file, safeMime);
  }

  let decoded = null;
  try {
    decoded = await decodeImageSource(file);
    const { width: w, height: h } = decoded;
    if (!w || !h) {
      return cloneFileToMemory(file, safeMime);
    }

    const scale = Math.min(1, maxDimension / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return cloneFileToMemory(file, safeMime);
    }
    ctx.drawImage(decoded.source, 0, 0, targetW, targetH);

    const outType = safeMime === 'image/png' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, outType, quality)
    );

    if (!blob || blob.size >= file.size) {
      return cloneFileToMemory(file, safeMime);
    }

    const ext = outType === 'image/webp' ? '.webp' : '.jpg';
    const base = (file.name || 'image').replace(/\.[^.]+$/, '');
    const prepared = new File([blob], `${base}${ext}`, {
      type: outType,
      lastModified: Date.now(),
    });
    prepared._inMemoryPrepared = true;
    return prepared;
  } catch {
    return cloneFileToMemory(file, safeMime);
  } finally {
    decoded?.cleanup?.();
  }
}

export async function prepareFileForUpload(file) {
  if (!file) return null;
  if (isImageFileLike(file)) {
    return optimizeImageForUpload(file, 1280, 0.8);
  }
  return cloneFileToMemory(file);
}

function sendFormDataOnce(endpoint, formData, { method = 'POST', onProgress, timeoutMs = 300000 } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = endpoint.startsWith('/api/') ? endpoint : `/api${endpoint}`;
    xhr.open(method, url, true);
    xhr.withCredentials = true;
    xhr.timeout = timeoutMs;

    const token = getStoredSessionToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    if (xhr.upload && typeof onProgress === 'function') {
      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          const pct = Math.min(99, Math.max(1, Math.round((evt.loaded / evt.total) * 100)));
          onProgress(pct);
        }
      };
    }

    xhr.onload = () => {
      let data = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(data);
        return;
      }

      if (xhr.status === 401 && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('mu:unauthorized', { detail: { path: endpoint } }));
      }

      const error = new Error(
        data?.error || `Upload failed with status ${xhr.status || 'network error'}`
      );
      error.status = xhr.status;
      error.data = data;
      reject(error);
    };

    xhr.onerror = () => {
      const err = new Error('Network connection interrupted during upload.');
      err.isTransient = true;
      reject(err);
    };

    xhr.ontimeout = () => {
      const err = new Error('Upload timed out. Please check your internet connection.');
      err.isTransient = true;
      reject(err);
    };

    xhr.onabort = () => {
      const err = new Error('Upload was cancelled.');
      reject(err);
    };

    xhr.send(formData);
  });
}

export async function xhrUploadWithProgress(
  endpoint,
  formData,
  { method = 'POST', onProgress, timeoutMs = 300000 } = {}
) {
  try {
    return await sendFormDataOnce(endpoint, formData, { method, onProgress, timeoutMs });
  } catch (err) {
    if (err?.isTransient) {
      await new Promise((r) => setTimeout(r, 450));
      return sendFormDataOnce(endpoint, formData, { method, onProgress, timeoutMs });
    }
    throw err;
  }
}

/**
 * Same-origin multipart file upload with live progress and transient retry.
 */
export async function uploadFileDirect(endpoint, file, extraFields = {}, options = {}) {
  const prepared = await prepareFileForUpload(file);
  const formData = new FormData();
  for (const [key, val] of Object.entries(extraFields)) {
    if (val !== undefined && val !== null) {
      formData.append(key, String(val));
    }
  }
  formData.append('file', prepared, prepared?.name || 'attachment');
  return xhrUploadWithProgress(endpoint, formData, options);
}
