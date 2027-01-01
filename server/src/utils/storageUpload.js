import path from 'node:path';
import {
  saveMockStorageFile,
} from '../config/mockSupabase.js';
import { isUsingMockDatabase, supabaseAdmin } from '../config/supabase.js';

export const BUCKET_NAME = 'academic-notes';
export const MAX_BYTES = 50 * 1024 * 1024; // 50 MB direct to Supabase Storage
const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.svg',
  '.avif',
  '.heic',
  '.heif',
]);

let bucketPrepared = false;

export async function ensureBucketAllowsAllMimes() {
  if (bucketPrepared || isUsingMockDatabase()) return;
  try {
    const { data: bucket } = await supabaseAdmin.storage.getBucket(BUCKET_NAME);
    if (!bucket) {
      await supabaseAdmin.storage.createBucket(BUCKET_NAME, {
        public: true,
        fileSizeLimit: MAX_BYTES,
        allowedMimeTypes: null,
      });
    } else if (
      !bucket.public ||
      Number(bucket.file_size_limit || 0) < MAX_BYTES ||
      (Array.isArray(bucket.allowed_mime_types) &&
        bucket.allowed_mime_types.length > 0)
    ) {
      await supabaseAdmin.storage.updateBucket(BUCKET_NAME, {
        public: true,
        fileSizeLimit: MAX_BYTES,
        allowedMimeTypes: null,
      });
    }
    bucketPrepared = true;
  } catch {
    // Non-fatal: individual upload handles fallback if needed
  }
}

const EXT_TO_IMAGE_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
};

function normalizeMimeType(ext, rawMime) {
  const mime = String(rawMime || '').trim().toLowerCase();
  if (mime === 'image/jpg' || mime === 'image/pjpeg') return 'image/jpeg';
  if (mime && mime !== 'application/octet-stream') return mime;
  if (EXT_TO_IMAGE_MIME[ext]) return EXT_TO_IMAGE_MIME[ext];
  if (ext === '.pdf') return 'application/pdf';
  return 'application/octet-stream';
}

export function detectAttachmentKind(fileName = '', mimeType = '') {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  const mime = String(mimeType || '').toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext) || mime.startsWith('image/')) {
    return 'image';
  }
  return 'file';
}

function buildSanitizedStorageMeta({
  folder = 'GEN',
  ownerId = 'staff',
  originalName = 'file',
  contentType = 'application/octet-stream',
}) {
  const rawName = String(originalName || 'file').trim() || 'file';
  const rawExt = path.extname(rawName).toLowerCase().replace(/[^a-z0-9.]/g, '');
  const ext = rawExt || '.bin';
  const baseName =
    path
      .basename(rawName, path.extname(rawName))
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 60) || 'attachment';

  const safeFolder = String(folder || 'GEN')
    .replace(/\.\./g, '')
    .replace(/[^a-zA-Z0-9/_-]/g, '_')
    .replace(/^\/+|\/+$/g, '') || 'GEN';
  const safeOwner = String(ownerId || 'staff').replace(/[^a-zA-Z0-9_-]/g, '_');
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const storagePath = `${safeFolder}/${safeOwner}/${uniqueSuffix}-${baseName}${ext}`;
  const mime = normalizeMimeType(ext, contentType);
  const attachmentKind = detectAttachmentKind(rawName, mime);

  return { rawName, storagePath, mime, attachmentKind };
}

export async function createSignedUploadTarget({
  folder = 'GEN',
  ownerId = 'staff',
  originalName = 'file',
  contentType = 'application/octet-stream',
  fileSize = 0,
}) {
  const numericSize = Number(fileSize || 0);
  if (numericSize > MAX_BYTES) {
    const err = new Error('File exceeds the 50 MB upload limit.');
    err.statusCode = 413;
    throw err;
  }

  const { rawName, storagePath, mime, attachmentKind } = buildSanitizedStorageMeta({
    folder,
    ownerId,
    originalName,
    contentType,
  });

  if (isUsingMockDatabase()) {
    const mockUrl = `/api/mock-storage/${encodeURIComponent(storagePath)}`;
    return {
      mode: 'mock',
      signedUrl: mockUrl,
      token: null,
      path: storagePath,
      publicUrl: mockUrl,
      attachmentKind,
      fileName: rawName,
      contentType: mime,
    };
  }

  if (!bucketPrepared) {
    await ensureBucketAllowsAllMimes();
  }

  let signResult = await supabaseAdmin.storage
    .from(BUCKET_NAME)
    .createSignedUploadUrl(storagePath, { upsert: true });

  if (signResult.error || !signResult.data?.signedUrl) {
    bucketPrepared = false;
    await ensureBucketAllowsAllMimes();
    signResult = await supabaseAdmin.storage
      .from(BUCKET_NAME)
      .createSignedUploadUrl(storagePath, { upsert: true });
  }

  if (signResult.error || !signResult.data?.signedUrl) {
    throw new Error(signResult.error?.message || 'Could not create upload URL.');
  }

  const { data: pub } = supabaseAdmin.storage
    .from(BUCKET_NAME)
    .getPublicUrl(storagePath);

  return {
    mode: 'signed',
    signedUrl: signResult.data.signedUrl,
    token: signResult.data.token,
    path: storagePath,
    publicUrl: pub.publicUrl,
    attachmentKind,
    fileName: rawName,
    contentType: mime,
  };
}

export async function uploadBufferToStorage({
  folder = 'GEN',
  ownerId = 'staff',
  originalName = 'file',
  contentType = 'application/octet-stream',
  buffer,
}) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error('Uploaded file is empty.');
    err.statusCode = 400;
    throw err;
  }

  if (buffer.length > MAX_BYTES) {
    const err = new Error('File exceeds the 50 MB upload limit.');
    err.statusCode = 413;
    throw err;
  }

  const rawName = String(originalName || 'file').trim() || 'file';
  const rawExt = path.extname(rawName).toLowerCase().replace(/[^a-z0-9.]/g, '');
  const ext = rawExt || '.bin';
  const baseName =
    path
      .basename(rawName, path.extname(rawName))
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 60) || 'attachment';

  const safeFolder = String(folder || 'GEN')
    .replace(/[^a-zA-Z0-9/_-]/g, '_')
    .replace(/^\/+|\/+$/g, '');
  const safeOwner = String(ownerId || 'staff').replace(/[^a-zA-Z0-9_-]/g, '_');
  const storagePath = `${safeFolder}/${safeOwner}/${Date.now()}-${baseName}${ext}`;
  const mime = normalizeMimeType(ext, contentType);
  const attachmentKind = detectAttachmentKind(rawName, mime);

  if (isUsingMockDatabase()) {
    saveMockStorageFile(storagePath, buffer, mime);
    const mockUrl = `/api/mock-storage/${encodeURIComponent(storagePath)}`;
    return {
      path: storagePath,
      publicUrl: mockUrl,
      attachmentKind,
      fileName: rawName,
      sizeBytes: buffer.length,
    };
  }

  if (!bucketPrepared) {
    await ensureBucketAllowsAllMimes();
  }

  let uploadAttempt = await supabaseAdmin.storage
    .from(BUCKET_NAME)
    .upload(storagePath, buffer, {
      contentType: mime,
      cacheControl: '31536000',
      upsert: true,
    });

  if (uploadAttempt.error) {
    const msg = String(uploadAttempt.error.message || '').toLowerCase();
    if (msg.includes('not found') || msg.includes('bucket')) {
      bucketPrepared = false;
      await ensureBucketAllowsAllMimes();
      uploadAttempt = await supabaseAdmin.storage
        .from(BUCKET_NAME)
        .upload(storagePath, buffer, {
          contentType: mime,
          cacheControl: '31536000',
          upsert: true,
        });
    } else if (msg.includes('mime') || msg.includes('content-type')) {
      bucketPrepared = false;
      await supabaseAdmin.storage
        .updateBucket(BUCKET_NAME, {
          public: true,
          fileSizeLimit: MAX_BYTES,
          allowedMimeTypes: null,
        })
        .catch(() => {});
      uploadAttempt = await supabaseAdmin.storage
        .from(BUCKET_NAME)
        .upload(storagePath, buffer, {
          contentType: 'application/octet-stream',
          cacheControl: '31536000',
          upsert: true,
        });
    }
  }

  if (uploadAttempt.error) {
    throw new Error(uploadAttempt.error.message || 'Storage upload failed.');
  }

  const { data: pub } = supabaseAdmin.storage
    .from(BUCKET_NAME)
    .getPublicUrl(storagePath);

  return {
    path: storagePath,
    publicUrl: pub.publicUrl,
    attachmentKind,
    fileName: rawName,
    sizeBytes: buffer.length,
  };
}
