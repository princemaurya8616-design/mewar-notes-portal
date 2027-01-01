import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import net from 'node:net';
import path from 'node:path';
import { env } from '../config/env.js';
import { getMockStorageFile } from '../config/mockSupabase.js';
import { supabaseAdmin } from '../config/supabase.js';
import { resolvePortalActor } from '../middleware/auth.js';
import {
  broadcastMessageCreated,
  broadcastMessageDeleted,
  broadcastMessagesSeen,
  broadcastMessageUpdated,
} from '../realtime/messageHub.js';
import { recordAuditLog } from '../utils/audit.js';
import {
  attachSeenCountsToMessages,
  markMessagesSeenBatch,
} from '../utils/messageSeen.js';
import {
  deletePortalMessageWithCompat,
  fetchNoticesWithCompat,
  fetchPortalMessagesWithCompat,
  fetchStaffAvatarsMapWithCompat,
  findPortalMessageByIdWithCompat,
  insertPortalMessageWithCompat,
  updatePortalMessageWithCompat,
} from '../utils/schemaCompat.js';
import {
  createSignedUploadTarget,
  uploadBufferToStorage,
} from '../utils/storageUpload.js';

const router = express.Router();

const PROXY_MAX_BYTES = 50 * 1024 * 1024;

const EXT_TO_SAFE_MIME = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.zip': 'application/zip',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
};

function sanitizeDownloadFilename(rawName, fallbackUrl = '') {
  let candidate = String(rawName || '').trim();
  if (!candidate && fallbackUrl) {
    try {
      const cleanPath = fallbackUrl.split('?')[0];
      candidate = decodeURIComponent(cleanPath.slice(cleanPath.lastIndexOf('/') + 1));
    } catch {
      candidate = 'attachment';
    }
  }
  const cleaned = candidate
    .replace(/[\r\n\0"/\\<>:|?*]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
  return cleaned || 'attachment';
}

function isAllowedSupabaseStorageUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.startsWith('[') ||
    net.isIP(host) !== 0
  ) {
    return null;
  }

  let configuredSupabaseHost = '';
  if (env.supabaseUrl) {
    try {
      configuredSupabaseHost = new URL(env.supabaseUrl).hostname.toLowerCase();
    } catch {
      configuredSupabaseHost = '';
    }
  }

  const isSupabaseHost =
    (configuredSupabaseHost && host === configuredSupabaseHost) ||
    host.endsWith('.supabase.co') ||
    host.endsWith('.supabase.in');

  if (!isSupabaseHost) {
    return null;
  }

  if (!parsed.pathname.startsWith('/storage/v1/')) {
    return null;
  }

  return parsed;
}

function resolveResponseMimeType(fileName, upstreamMime, isDownload) {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  const normalizedUpstream = String(upstreamMime || '').split(';')[0].trim().toLowerCase();

  // Never serve active HTML/SVG inline from proxy origin
  if (
    !isDownload &&
    (normalizedUpstream === 'text/html' ||
      normalizedUpstream === 'application/xhtml+xml' ||
      normalizedUpstream === 'image/svg+xml' ||
      ext === '.html' ||
      ext === '.htm' ||
      ext === '.svg')
  ) {
    return 'text/plain; charset=utf-8';
  }

  if (EXT_TO_SAFE_MIME[ext]) {
    return EXT_TO_SAFE_MIME[ext];
  }
  if (normalizedUpstream && normalizedUpstream !== 'application/octet-stream') {
    return upstreamMime;
  }
  return 'application/octet-stream';
}

function setProxyDispositionHeaders(res, { fileName, mimeType, isDownload, etag = null }) {
  const asciiName = fileName.replace(/[^\x20-\x7E]/g, '_').replace(/"/g, '_');
  const encodedName = encodeURIComponent(fileName);
  const disposition = isDownload ? 'attachment' : 'inline';

  res.setHeader('Content-Type', mimeType);
  res.setHeader(
    'Content-Disposition',
    `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodedName}`
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  if (etag) {
    res.setHeader('ETag', etag);
  }
  res.setHeader(
    'Cache-Control',
    isDownload
      ? 'private, max-age=3600'
      : 'private, max-age=86400, stale-while-revalidate=604800'
  );
}

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function optionalSingleFileUpload(req, res, next) {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (!ct.includes('multipart/form-data')) {
    return next();
  }
  return uploadMiddleware.single('file')(req, res, (err) => {
    if (err) {
      const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      const message =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'File is larger than the 25 MB upload limit.'
          : err.message || 'Invalid file upload.';
      return res.status(status).json({ error: message });
    }
    return next();
  });
}

function validateHttpOrStorageUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/mock-storage/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Middleware: requires either a valid staff session or valid student session.
 */
async function requirePortalActor(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const actor = await resolvePortalActor(req, res);
    if (!actor) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    req.actor = actor;
    return next();
  } catch (err) {
    console.error('Portal actor resolution error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to verify session.' });
  }
}

router.use(requirePortalActor);

/**
 * GET /api/messages
 * Returns department-scoped live messages + active notices for current actor.
 * Students get read-only access (canPost: false); authorized Staff get posting access.
 */
router.get('/', async (req, res) => {
  try {
    const actor = req.actor;
    const deptCode = actor.departmentCode || 'GEN';
    const isChief = actor.role === 'chief_admin';
    const audienceFilter =
      actor.userType === 'student'
        ? 'both'
        : isChief
          ? null
          : ['both', 'teachers_only'];

    const [
      { data: messages, error: msgErr },
      { data: notices, error: noticeErr },
    ] = await Promise.all([
      fetchPortalMessagesWithCompat({
        departmentCode: deptCode,
        includeChiefAll: isChief,
      }),
      fetchNoticesWithCompat({
        client: supabaseAdmin,
        audienceFilter,
        departmentCode: deptCode,
        onlyActive: true,
        includeChiefAll: isChief,
      }),
    ]);

    if (msgErr) throw msgErr;
    if (noticeErr) throw noticeErr;

    const enrichedWithSeen = await attachSeenCountsToMessages(messages || []);
    const senderIds = enrichedWithSeen
      .map((m) => m.sender_staff_id)
      .filter(Boolean);
    const { byId: avatarById, byName: avatarByName } =
      await fetchStaffAvatarsMapWithCompat({ staffIds: senderIds });

    const enrichedMessages = enrichedWithSeen.map((msg) => ({
      ...msg,
      sender_avatar_url:
        (msg.sender_staff_id && avatarById.get(msg.sender_staff_id)) ||
        (msg.sender_name &&
          avatarByName.get(String(msg.sender_name).trim().toLowerCase())) ||
        null,
    }));

    const canPost =
      actor.userType === 'staff' &&
      ['chief_admin', 'hod', 'teacher'].includes(actor.role);

    return res.json({
      actor: {
        userType: actor.userType,
        id: actor.id,
        role: actor.role,
        displayName: actor.displayName,
        departmentCode: actor.departmentCode,
        avatarUrl: actor.avatarUrl || null,
      },
      canPost,
      canSendNotice: actor.role === 'hod' || actor.role === 'chief_admin',
      canSendEmergency: actor.role === 'hod' || actor.role === 'chief_admin',
      messages: enrichedMessages,
      notices: notices || [],
    });
  } catch (err) {
    console.error('Get messages error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to load messages.' });
  }
});

/**
 * GET /api/messages/file-proxy
 * Same-origin authenticated proxy for viewing and directly downloading attachments
 * inside the app without cross-origin browser tab redirects.
 */
router.get('/file-proxy', async (req, res) => {
  try {
    const rawUrl = String(req.query?.url || '').trim();
    if (!rawUrl) {
      return res.status(400).json({ error: 'File URL is required.' });
    }

    const isDownload =
      req.query?.download === '1' || req.query?.download === 'true';
    const fileName = sanitizeDownloadFilename(req.query?.name, rawUrl);

    // 1. In-memory mock storage support
    if (rawUrl.startsWith('/api/mock-storage/')) {
      const encodedPart = rawUrl.slice('/api/mock-storage/'.length).split('?')[0];
      let storagePath = '';
      try {
        storagePath = decodeURIComponent(encodedPart);
      } catch {
        return res.status(400).json({ error: 'Invalid storage key.' });
      }
      if (
        !storagePath ||
        storagePath.length > 512 ||
        storagePath.includes('..') ||
        storagePath.includes('\\') ||
        storagePath.includes('\0')
      ) {
        return res.status(400).json({ error: 'Invalid storage path.' });
      }
      const file = getMockStorageFile(storagePath);
      if (!file) {
        return res.status(404).json({ error: 'File not found.' });
      }
      const etag = `"p-${crypto
        .createHash('sha1')
        .update(file.buffer)
        .digest('hex')
        .slice(0, 16)}"`;
      const mimeType = resolveResponseMimeType(fileName, file.contentType, isDownload);
      setProxyDispositionHeaders(res, { fileName, mimeType, isDownload, etag });
      if (!isDownload && req.headers['if-none-match'] === etag) {
        return res.status(304).end();
      }
      res.setHeader('Content-Length', String(file.buffer.length));
      return res.send(file.buffer);
    }

    // 2. Strict Supabase Storage HTTPS allowlist (blocks SSRF)
    let currentUrl = isAllowedSupabaseStorageUrl(rawUrl);
    if (!currentUrl) {
      return res.status(403).json({
        error: 'Only verified university storage files can be proxied.',
      });
    }

    const weakEtag = `W/"sb-${crypto
      .createHash('sha1')
      .update(`${currentUrl.toString()}|${isDownload ? 'dl' : 'view'}`)
      .digest('hex')
      .slice(0, 16)}"`;
    if (
      !isDownload &&
      !req.headers.range &&
      req.headers['if-none-match'] === weakEtag
    ) {
      res.setHeader('ETag', weakEtag);
      res.setHeader('Cache-Control', 'private, max-age=86400, stale-while-revalidate=604800');
      return res.status(304).end();
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);

    try {
      const fetchHeaders = {};
      if (req.headers.range) {
        fetchHeaders.Range = String(req.headers.range);
      }

      let upstream = null;
      for (let hop = 0; hop < 3; hop++) {
        upstream = await fetch(currentUrl.toString(), {
          method: 'GET',
          headers: fetchHeaders,
          redirect: 'manual',
          signal: controller.signal,
        });

        if (upstream.status >= 300 && upstream.status < 400) {
          const location = upstream.headers.get('location');
          if (!location) break;
          const nextUrl = isAllowedSupabaseStorageUrl(
            new URL(location, currentUrl).toString()
          );
          if (!nextUrl) {
            return res.status(403).json({ error: 'Blocked unsafe redirect target.' });
          }
          currentUrl = nextUrl;
          continue;
        }
        break;
      }

      if (!upstream || (!upstream.ok && upstream.status !== 206)) {
        return res
          .status(upstream?.status === 404 ? 404 : 502)
          .json({ error: 'Unable to fetch file from university storage.' });
      }

      const contentLength = Number(upstream.headers.get('content-length') || 0);
      if (contentLength > PROXY_MAX_BYTES) {
        return res
          .status(413)
          .json({ error: 'File exceeds the 50 MB proxy limit.' });
      }

      const upstreamType = upstream.headers.get('content-type') || '';
      const mimeType = resolveResponseMimeType(fileName, upstreamType, isDownload);
      setProxyDispositionHeaders(res, {
        fileName,
        mimeType,
        isDownload,
        etag: weakEtag,
      });

      const acceptRanges = upstream.headers.get('accept-ranges');
      const contentRange = upstream.headers.get('content-range');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      if (contentRange) res.setHeader('Content-Range', contentRange);

      const arrayBuf = await upstream.arrayBuffer();
      if (arrayBuf.byteLength > PROXY_MAX_BYTES) {
        return res
          .status(413)
          .json({ error: 'File exceeds the 50 MB proxy limit.' });
      }
      const buffer = Buffer.from(arrayBuf);
      res.setHeader('Content-Length', String(buffer.length));
      return res.status(upstream.status === 206 ? 206 : 200).send(buffer);
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      return res.status(504).json({ error: 'File download timed out.' });
    }
    console.error('File proxy error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to load attachment.' });
  }
});

/**
 * POST /api/messages/seen
 * Records read receipts for the current student or staff viewer and broadcasts updated seen counts live.
 */
router.post('/seen', async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.messageIds) ? req.body.messageIds : [];
    if (rawIds.length === 0) {
      return res.json({ counts: {} });
    }

    const actor = req.actor;
    const deptCode = actor.departmentCode || 'GEN';
    const isChief = actor.role === 'chief_admin';

    const { data: scopedMessages } = await fetchPortalMessagesWithCompat({
      departmentCode: deptCode,
      includeChiefAll: isChief,
    });

    const allowedSet = new Set((scopedMessages || []).map((m) => m.id));
    const validIds = rawIds.filter(
      (id) => typeof id === 'string' && allowedSet.has(id)
    );

    if (validIds.length === 0) {
      return res.json({ counts: {} });
    }

    const counts = await markMessagesSeenBatch({
      actor,
      messageIds: validIds,
      messages: scopedMessages || [],
    });

    if (Object.keys(counts).length > 0) {
      broadcastMessagesSeen(counts);
    }

    return res.json({ counts });
  } catch (err) {
    console.error('Mark messages seen error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to update read receipts.' });
  }
});

/**
 * POST /api/messages/upload
 * Staff-only (403 for students): fast same-origin multipart upload supporting all formats.
 */
router.post(
  '/upload',
  (req, res, next) => {
    if (req.actor.userType !== 'staff') {
      return res.status(403).json({
        error: 'Only authorized Teachers, HODs, and Chief Admin can attach files.',
      });
    }
    return next();
  },
  optionalSingleFileUpload,
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Please select a file to upload.' });
      }
      const deptFolder = req.actor.departmentCode || 'ALL';
      const uploaded = await uploadBufferToStorage({
        folder: `messages/${deptFolder}`,
        ownerId: req.actor.id,
        originalName: req.file.originalname,
        contentType: req.file.mimetype,
        buffer: req.file.buffer,
      });
      return res.json(uploaded);
    } catch (err) {
      console.error('Message server upload error:', err?.message || err);
      return res
        .status(err.statusCode || 500)
        .json({ error: err.message || 'Failed to upload file.' });
    }
  }
);

/**
 * POST /api/messages/upload-url
 * Staff-only (403 for students): generates signed upload URL for chat images or files.
 */
router.post('/upload-url', async (req, res) => {
  try {
    if (req.actor.userType !== 'staff') {
      return res.status(403).json({
        error: 'Only authorized Teachers, HODs, and Chief Admin can attach files.',
      });
    }

    const rawFileName = String(req.body?.fileName || '').trim();
    if (!rawFileName) {
      return res.status(400).json({ error: 'File name is required.' });
    }

    const deptFolder = req.actor.departmentCode || 'ALL';
    const target = await createSignedUploadTarget({
      folder: `messages/${deptFolder}`,
      ownerId: req.actor.id,
      originalName: rawFileName,
      contentType: req.body?.contentType,
      fileSize: req.body?.fileSize,
    });

    return res.json(target);
  } catch (err) {
    console.error('Message upload URL error:', err?.message || err);
    return res
      .status(err.statusCode || 500)
      .json({ error: err.message || 'Failed to prepare attachment upload.' });
  }
});

/**
 * POST /api/messages
 * Staff-only (403 for students): sends text, emergency alert, image, file (multipart OR URL), and/or link.
 */
router.post('/', optionalSingleFileUpload, async (req, res) => {
  try {
    if (req.actor.userType !== 'staff') {
      return res.status(403).json({
        error: 'Students have read-only access to the notification channel.',
      });
    }

    const body = String(req.body?.body || '').trim();
    const rawLink = String(req.body?.linkUrl || '').trim();
    let rawAttachment = String(req.body?.attachmentUrl || '').trim();
    let attachmentName = String(req.body?.attachmentName || '').trim() || null;
    let rawKind = String(req.body?.attachmentKind || '').trim().toLowerCase();
    const requestedType =
      String(req.body?.messageType || 'text').trim().toLowerCase() === 'emergency'
        ? 'emergency'
        : 'text';

    if (requestedType === 'emergency' && req.actor.role === 'teacher') {
      return res.status(403).json({
        error: 'Only HODs and Chief Admin can send emergency broadcast alerts.',
      });
    }

    let linkUrl = null;
    if (rawLink) {
      linkUrl = validateHttpOrStorageUrl(rawLink);
      if (!linkUrl || !/^https?:\/\//i.test(linkUrl)) {
        return res.status(400).json({
          error: 'Link URL must be a valid http:// or https:// web address.',
        });
      }
    }

    // Strict department scoping: HOD and Teacher always post to their own department
    let targetDept = req.actor.departmentCode;
    if (req.actor.role === 'chief_admin') {
      targetDept = req.body?.departmentCode
        ? String(req.body.departmentCode).trim().toUpperCase()
        : null;
    }

    if (req.file) {
      const uploaded = await uploadBufferToStorage({
        folder: `messages/${targetDept || 'ALL'}`,
        ownerId: req.actor.id,
        originalName: req.file.originalname,
        contentType: req.file.mimetype,
        buffer: req.file.buffer,
      });
      rawAttachment = uploaded.publicUrl;
      attachmentName = attachmentName || uploaded.fileName;
      rawKind = uploaded.attachmentKind;
    }

    let attachmentUrl = null;
    if (rawAttachment) {
      attachmentUrl = validateHttpOrStorageUrl(rawAttachment);
      if (!attachmentUrl) {
        return res.status(400).json({ error: 'Invalid attachment URL.' });
      }
    }

    if (!body && !linkUrl && !attachmentUrl) {
      return res.status(400).json({
        error: 'Please enter a message, attach an image/file, or provide a link.',
      });
    }

    const attachmentKind = attachmentUrl
      ? rawKind === 'image'
        ? 'image'
        : 'file'
      : null;

    const { data: created, error } = await insertPortalMessageWithCompat({
      department_code: targetDept,
      sender_staff_id: req.actor.id,
      sender_name: req.actor.displayName,
      sender_role: req.actor.role,
      message_type: requestedType,
      body: body || null,
      link_url: linkUrl,
      attachment_url: attachmentUrl,
      attachment_name: attachmentName,
      attachment_kind: attachmentKind,
    });

    if (error) throw error;

    const createdWithSeen = {
      ...created,
      seen_count: 0,
      sender_avatar_url: req.actor.avatarUrl || null,
    };
    broadcastMessageCreated(createdWithSeen);

    await recordAuditLog({
      actorStaffId: req.actor.id,
      actorLoginId: req.actor.staff?.login_id,
      actorRole: req.actor.role,
      action:
        requestedType === 'emergency'
          ? 'SEND_EMERGENCY_MESSAGE'
          : 'SEND_PORTAL_MESSAGE',
      targetType: 'portal_messages',
      targetId: created.id,
      metadata: {
        departmentCode: created.department_code,
        hasAttachment: Boolean(attachmentUrl),
        hasLink: Boolean(linkUrl),
      },
    });

    return res.status(201).json({ message: createdWithSeen });
  } catch (err) {
    console.error('Send portal message error:', err?.message || err);
    return res
      .status(err.statusCode || 500)
      .json({ error: err.message || 'Failed to send message.' });
  }
});

/**
 * PATCH /api/messages/:id
 * Staff-only (403 for students): allows message sender, department HOD, or Chief Admin
 * to edit message text/captions and link URLs in place with live WebSocket sync.
 */
router.patch('/:id', async (req, res) => {
  try {
    if (
      req.actor.userType !== 'staff' ||
      !['chief_admin', 'hod', 'teacher'].includes(req.actor.role)
    ) {
      return res.status(403).json({
        error: 'Only authorized Teachers, HODs, and Chief Admin can edit messages.',
      });
    }

    const { data: existing, error: findErr } = await findPortalMessageByIdWithCompat(
      req.params.id
    );
    if (findErr) throw findErr;
    if (!existing) {
      return res.status(404).json({ error: 'Message not found.' });
    }

    const isOwner = existing.sender_staff_id === req.actor.id;
    const isDeptHod =
      req.actor.role === 'hod' &&
      existing.department_code === req.actor.departmentCode;
    const isChief = req.actor.role === 'chief_admin';

    if (!isOwner && !isDeptHod && !isChief) {
      return res
        .status(403)
        .json({ error: 'You cannot edit another faculty member’s message.' });
    }

    const hasBodyField = Object.prototype.hasOwnProperty.call(req.body || {}, 'body');
    const nextBody = hasBodyField
      ? String(req.body?.body ?? '').trim()
      : String(existing.body || '').trim();

    if (nextBody.length > 4000) {
      return res.status(400).json({
        error: 'Message text cannot exceed 4000 characters.',
      });
    }

    let nextLinkUrl = existing.link_url ?? null;
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'linkUrl')) {
      const rawLink = String(req.body?.linkUrl ?? '').trim();
      if (!rawLink) {
        nextLinkUrl = null;
      } else {
        const validated = validateHttpOrStorageUrl(rawLink);
        if (!validated || !/^https?:\/\//i.test(validated)) {
          return res.status(400).json({
            error: 'Link URL must be a valid http:// or https:// web address.',
          });
        }
        nextLinkUrl = validated;
      }
    }

    if (!nextBody && !nextLinkUrl && !existing.attachment_url) {
      return res.status(400).json({
        error: 'Message cannot be empty without text, a link, or an attachment.',
      });
    }

    const editedAt = new Date().toISOString();
    const { data: updated, error: updErr } = await updatePortalMessageWithCompat({
      id: existing.id,
      body: nextBody || null,
      link_url: nextLinkUrl,
      edited_at: editedAt,
      actorStaffId: req.actor.id,
      actorRole: req.actor.role,
    });
    if (updErr) throw updErr;
    if (!updated) {
      return res.status(404).json({ error: 'Message not found.' });
    }

    const [withSeen] = await attachSeenCountsToMessages([updated]);
    const senderIds = updated.sender_staff_id ? [updated.sender_staff_id] : [];
    const { byId: avatarById, byName: avatarByName } =
      await fetchStaffAvatarsMapWithCompat({ staffIds: senderIds });

    const enrichedUpdated = {
      ...(withSeen || updated),
      edited_at: updated.edited_at || editedAt,
      sender_avatar_url:
        (updated.sender_staff_id && avatarById.get(updated.sender_staff_id)) ||
        (updated.sender_name &&
          avatarByName.get(String(updated.sender_name).trim().toLowerCase())) ||
        null,
    };

    broadcastMessageUpdated(enrichedUpdated);

    await recordAuditLog({
      actorStaffId: req.actor.id,
      actorLoginId: req.actor.staff?.login_id,
      actorRole: req.actor.role,
      action: 'EDIT_PORTAL_MESSAGE',
      targetType: 'portal_messages',
      targetId: updated.id,
      metadata: {
        departmentCode: updated.department_code,
        editedBySelf: isOwner,
      },
    });

    return res.json({ message: enrichedUpdated });
  } catch (err) {
    console.error('Edit portal message error:', err?.message || err);
    return res
      .status(err.statusCode || 500)
      .json({ error: err.message || 'Failed to update message.' });
  }
});

/**
 * DELETE /api/messages/:id
 */
router.delete('/:id', async (req, res) => {
  try {
    if (req.actor.userType !== 'staff') {
      return res.status(403).json({ error: 'Forbidden.' });
    }

    const { data: existing } = await findPortalMessageByIdWithCompat(
      req.params.id
    );

    if (!existing) {
      return res.status(404).json({ error: 'Message not found.' });
    }

    const isOwner = existing.sender_staff_id === req.actor.id;
    const isDeptHod =
      req.actor.role === 'hod' &&
      existing.department_code === req.actor.departmentCode;
    const isChief = req.actor.role === 'chief_admin';

    if (!isOwner && !isDeptHod && !isChief) {
      return res
        .status(403)
        .json({ error: 'You cannot delete another faculty member’s message.' });
    }

    const { error } = await deletePortalMessageWithCompat(existing.id);

    if (error) throw error;

    broadcastMessageDeleted(existing.id, existing.department_code);
    return res.json({ ok: true, id: existing.id });
  } catch (err) {
    console.error('Delete message error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to delete message.' });
  }
});

export default router;
