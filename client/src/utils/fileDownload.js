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
