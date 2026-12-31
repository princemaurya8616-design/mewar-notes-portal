import express from 'express';
import multer from 'multer';
import path from 'node:path';
import { supabaseAdmin } from '../config/supabase.js';
import { resolvePortalActor } from '../middleware/auth.js';
import {
  broadcastMessageCreated,
  broadcastMessageDeleted,
  broadcastMessagesSeen,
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
  findPortalMessageByIdWithCompat,
  insertPortalMessageWithCompat,
} from '../utils/schemaCompat.js';
import {
  detectAttachmentKind,
  uploadBufferToStorage,
} from '../utils/storageUpload.js';

const router = express.Router();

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

    const enrichedMessages = await attachSeenCountsToMessages(messages || []);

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

    const ext = path.extname(rawFileName).toLowerCase() || '.bin';
    const baseName =
      path
        .basename(rawFileName, path.extname(rawFileName))
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 60) || 'file';
    const deptFolder = req.actor.departmentCode || 'ALL';
    const storagePath = `messages/${deptFolder}/${req.actor.id}/${Date.now()}-${baseName}${ext}`;

    const { data, error } = await supabaseAdmin.storage
      .from('academic-notes')
      .createSignedUploadUrl(storagePath);

    if (error || !data?.signedUrl) {
      throw new Error(error?.message || 'Could not create upload URL.');
    }

    const { data: pub } = supabaseAdmin.storage
      .from('academic-notes')
      .getPublicUrl(storagePath);

    return res.json({
      signedUrl: data.signedUrl,
      token: data.token,
      path: storagePath,
      publicUrl: pub.publicUrl,
      attachmentKind: detectAttachmentKind(rawFileName, req.body?.contentType),
    });
  } catch (err) {
    console.error('Message upload URL error:', err?.message || err);
    return res
      .status(500)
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

    const createdWithSeen = { ...created, seen_count: 0 };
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
