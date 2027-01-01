import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  Maximize2,
  Megaphone,
  Minimize2,
  MoreVertical,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useRealtimeMessages } from '../hooks/useRealtimeMessages.js';
import { apiRequest } from '../services/api.js';
import {
  downloadFileDirect,
  getAttachmentExtension,
} from '../utils/fileDownload.js';
import { isImageFileLike, prepareFileForUpload } from '../utils/fileUpload.js';
import NoticeBanner from './NoticeBanner.jsx';
import UniversalFileViewer from './UniversalFileViewer.jsx';
import UniversityCrest from './UniversityCrest.jsx';

const URL_MATCH_REGEX =
  /(?:https?:\/\/|www\.)[^\s<>"']+|(?<![@\w.-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|org|in|edu|net|io|gov|ac\.in|co\.in|gle|be|ly|me|app|dev|ai|info|us|uk)(?:\/[^\s<>"']*)?/gi;

function splitTrailingPunctuation(raw) {
  let clean = raw;
  let trailing = '';
  while (clean.length > 0 && /[.,!?;:)\]]$/.test(clean)) {
    if (clean.endsWith(')')) {
      const openCount = (clean.match(/\(/g) || []).length;
      const closeCount = (clean.match(/\)/g) || []).length;
      if (closeCount <= openCount) break;
    }
    trailing = clean.slice(-1) + trailing;
    clean = clean.slice(0, -1);
  }
  return { clean, trailing };
}

function normalizeHttpUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function toSafeAttachmentHref(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/mock-storage/') || trimmed.startsWith('blob:')) {
    return trimmed;
  }
  return normalizeHttpUrl(trimmed);
}

function extractFirstUrlFromText(text) {
  const str = String(text || '');
  if (!str) return null;
  URL_MATCH_REGEX.lastIndex = 0;
  let match;
  while ((match = URL_MATCH_REGEX.exec(str)) !== null) {
    const { clean } = splitTrailingPunctuation(match[0]);
    const href = normalizeHttpUrl(clean);
    if (href) return href;
  }
  return null;
}

function getHostnameLabel(href) {
  try {
    return new URL(href).hostname.replace(/^www\./i, '');
  } catch {
    return 'External Link';
  }
}

function getDisplayBodyText(rawBody, previewLink) {
  const trimmed = String(rawBody || '').trim();
  if (!trimmed) return '';
  if (!previewLink) return trimmed;

  // Avoid echoing a standalone URL line right above its Link Preview Card
  if (!/\s/.test(trimmed)) {
    const normalizedWhole = normalizeHttpUrl(trimmed);
    if (normalizedWhole && normalizedWhole === previewLink) {
      return '';
    }
  }

  const lines = trimmed.split(/\r?\n/);
  if (lines.length > 1) {
    const lastLine = lines[lines.length - 1].trim();
    if (!/\s/.test(lastLine)) {
      const normalizedLast = normalizeHttpUrl(lastLine);
      if (normalizedLast && normalizedLast === previewLink) {
        return lines.slice(0, -1).join('\n').trim();
      }
    }
  }

  return trimmed;
}

function renderMessageBodyWithLinks(text) {
  const str = String(text || '');
  if (!str) return null;

  const nodes = [];
  let lastIndex = 0;
  URL_MATCH_REGEX.lastIndex = 0;
  let match;

  while ((match = URL_MATCH_REGEX.exec(str)) !== null) {
    const start = match.index;
    const rawMatched = match[0];
    if (start > lastIndex) {
      nodes.push(str.slice(lastIndex, start));
    }

    const { clean, trailing } = splitTrailingPunctuation(rawMatched);
    const href = normalizeHttpUrl(clean);
    if (href) {
      nodes.push(
        <a
          key={`lnk-${start}`}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="mu-feed-inline-link"
          onClick={(e) => e.stopPropagation()}
        >
          {clean}
        </a>
      );
      if (trailing) nodes.push(trailing);
    } else {
      nodes.push(rawMatched);
    }

    lastIndex = start + rawMatched.length;
  }

  if (lastIndex < str.length) {
    nodes.push(str.slice(lastIndex));
  }

  return nodes;
}

function getRoleLabel(role) {
  if (role === 'hod') return 'HOD';
  if (role === 'chief_admin') return 'Chief Admin';
  if (role === 'teacher') return 'Faculty';
  return 'Faculty';
}

function getRoleColorClass(role) {
  if (role === 'chief_admin') return 'is-chief';
  if (role === 'hod') return 'is-hod';
  return 'is-teacher';
}

function getAuthorInitials(name, isOwn) {
  if (isOwn) return 'ME';
  const clean = String(name || 'Faculty').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function getDateSeparatorLabel(iso) {
  if (!iso) return 'Today';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Today';

  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startToday - startTarget) / 86400000);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString([], {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatBubbleTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function ChatMediaImage({ remoteUrl, localPreviewUrl, alt, onPreviewClick, onDownloadError }) {
  const [displaySrc, setDisplaySrc] = useState(() => localPreviewUrl || remoteUrl);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!remoteUrl || remoteUrl.startsWith('blob:')) {
      if (localPreviewUrl) setDisplaySrc(localPreviewUrl);
      return undefined;
    }

    if (!localPreviewUrl) {
      setDisplaySrc(remoteUrl);
      return undefined;
    }

    let cancelled = false;
    const preloader = new Image();
    preloader.referrerPolicy = 'no-referrer';
    preloader.onload = () => {
      if (!cancelled) {
        setDisplaySrc(remoteUrl);
      }
    };
    preloader.src = remoteUrl;

    return () => {
      cancelled = true;
    };
  }, [remoteUrl, localPreviewUrl]);

  const resolvedSrc = remoteUrl && !remoteUrl.startsWith('blob:') ? remoteUrl : displaySrc;

  const openImageOverlay = () => {
    onPreviewClick?.({
      src: resolvedSrc,
      name: alt || 'Shared photo',
      kind: 'image',
      ext: getAttachmentExtension(alt, resolvedSrc),
    });
  };

  const handleDirectImageSave = async (e) => {
    e.stopPropagation();
    if (!resolvedSrc || downloading) return;
    setDownloading(true);
    try {
      await downloadFileDirect(resolvedSrc, alt || 'shared-photo');
    } catch (err) {
      onDownloadError?.(err?.message || 'Unable to download image.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mu-wa-media-box">
      <button
        type="button"
        className="mu-wa-media-btn"
        onClick={openImageOverlay}
        aria-label={`View image ${alt || 'Shared photo'} full screen`}
      >
        <img
          src={displaySrc || remoteUrl || localPreviewUrl}
          alt={alt || 'Shared photo'}
          className="mu-feed-media-img"
          referrerPolicy="no-referrer"
        />
      </button>
      <div className="mu-wa-media-caption">
        <span className="mu-wa-media-name">{alt || 'Photo Attachment'}</span>
        <div className="mu-wa-media-actions">
          <button
            type="button"
            className="mu-wa-media-action-btn"
            onClick={openImageOverlay}
            aria-label="Open photo full screen"
          >
            <Maximize2 size={12} />
            <span>View</span>
          </button>
          <button
            type="button"
            className="mu-wa-media-action-btn is-download"
            onClick={handleDirectImageSave}
            disabled={downloading}
            aria-label={`Download ${alt || 'photo'}`}
          >
            {downloading ? <Loader2 size={12} className="mu-spin" /> : <Download size={12} />}
            <span>{downloading ? 'Saving' : 'Save'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function BroadcastFeedSkeleton() {
  return (
    <div className="mu-feed-skel-list" aria-busy="true" aria-label="Loading channel updates">
      {[1, 2, 3].map((idx) => (
        <div key={idx} className="mu-feed-skel-card">
          <div className="mu-feed-skel-head">
            <span className="mu-skel-line" style={{ width: 34, height: 34, borderRadius: 10 }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
              <span className="mu-skel-line" style={{ width: 130, height: 12 }} />
              <span className="mu-skel-line" style={{ width: 88, height: 10 }} />
            </div>
          </div>
          <span className="mu-skel-line" style={{ width: '92%', height: 12 }} />
          <span className="mu-skel-line" style={{ width: '68%', height: 12 }} />
          {idx === 1 && (
            <span
              className="mu-skel-line"
              style={{ width: '100%', height: 112, borderRadius: 12, marginTop: 4 }}
            />
          )}
        </div>
      ))}
    </div>
  );
}

export default function NotificationChatBoard(props) {
  if (props.realtimeState) {
    return <NotificationChatBoardInner {...props} realtime={props.realtimeState} />;
  }
  return <NotificationChatBoardLive {...props} />;
}

function NotificationChatBoardLive(props) {
  const realtime = useRealtimeMessages();
  return <NotificationChatBoardInner {...props} realtime={realtime} />;
}

function NotificationChatBoardInner({
  departmentCode,
  departmentName,
  canDraftDepartmentNotice = false,
  departments = [],
  onNoticesChanged,
  fullScreen = false,
  hideBanner = false,
  onBack,
  mode,
  onOpenChatTab,
  realtime,
}) {
  const {
    actor,
    canPost,
    canSendEmergency,
    messages,
    notices,
    loading,
    error,
    refresh,
    sendMessage,
    deleteMessage,
    mergeNotice,
    removeNotice,
    markAllSeen,
    markMessagesSeen,
  } = realtime;

  const resolvedMode = mode || (canPost ? 'home' : 'student');
  const isStaffHomeMode = resolvedMode === 'home' && canPost;
  const isStaffChatMode = resolvedMode === 'chat';
  const isStudentFeedMode = resolvedMode === 'student' || (!canPost && !isStaffChatMode);

  const [body, setBody] = useState('');
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [selectedAttachments, setSelectedAttachments] = useState([]);
  const [isEmergencyMsg, setIsEmergencyMsg] = useState(false);
  const [targetDept, setTargetDept] = useState('');
  const [sending, setSending] = useState(false);
  const [justSentNotice, setJustSentNotice] = useState(false);
  const [actionError, setActionError] = useState('');
  const [viewerItem, setViewerItem] = useState(null);
  const [viewerDownloading, setViewerDownloading] = useState(false);
  const [isViewerNativeFs, setIsViewerNativeFs] = useState(false);
  const [downloadingMsgId, setDownloadingMsgId] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [chatSearch, setChatSearch] = useState('');
  const [searchingSkeleton, setSearchingSkeleton] = useState(false);
  const [noticesExpanded, setNoticesExpanded] = useState(false);
  const [bannerMenuOpen, setBannerMenuOpen] = useState(false);

  // HOD / Chief Admin Notice Modal state
  const [noticeModalOpen, setNoticeModalOpen] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');
  const [noticeAudience, setNoticeAudience] = useState('both');
  const [noticeTargetDept, setNoticeTargetDept] = useState('');
  const [noticeIsEmergency, setNoticeIsEmergency] = useState(false);
  const [noticeHours, setNoticeHours] = useState('24');
  const [publishingNotice, setPublishingNotice] = useState(false);
  const [noticeError, setNoticeError] = useState('');
  const [noticeSuccessText, setNoticeSuccessText] = useState('');

  const imageInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const searchInputRef = useRef(null);
  const streamRef = useRef(null);
  const bannerMenuRef = useRef(null);
  const viewerShellRef = useRef(null);
  const attachmentsRef = useRef([]);
  attachmentsRef.current = selectedAttachments;

  useEffect(() => {
    if (!bannerMenuOpen) return undefined;
    const handleOutside = (e) => {
      if (bannerMenuRef.current && !bannerMenuRef.current.contains(e.target)) {
        setBannerMenuOpen(false);
      }
    };
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        setBannerMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [bannerMenuOpen]);

  useEffect(() => {
    if (!chatSearch.trim()) {
      setSearchingSkeleton(false);
      return undefined;
    }
    setSearchingSkeleton(true);
    const timer = setTimeout(() => setSearchingSkeleton(false), 140);
    return () => clearTimeout(timer);
  }, [chatSearch]);

  useEffect(() => {
    return () => {
      if (typeof URL === 'undefined') return;
      for (const att of attachmentsRef.current || []) {
        if (att?.previewUrl) {
          URL.revokeObjectURL(att.previewUrl);
        }
      }
    };
  }, []);

  const activeDeptCode = departmentCode || actor?.departmentCode || '';

  const filteredMessages = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    const list = !q
      ? messages
      : messages.filter(
          (m) =>
            (m.body || '').toLowerCase().includes(q) ||
            (m.sender_name || '').toLowerCase().includes(q) ||
            (m.attachment_name || '').toLowerCase().includes(q) ||
            (m.link_url || '').toLowerCase().includes(q)
        );
    // Chronological order (oldest -> newest) for WhatsApp-style broadcast channel flow
    return [...list];
  }, [messages, chatSearch]);

  const groupedMessages = useMemo(() => {
    const groups = [];
    let currentLabel = null;
    for (const msg of filteredMessages) {
      const label = msg._optimistic
        ? 'Today'
        : getDateSeparatorLabel(msg.created_at);
      if (label !== currentLabel) {
        groups.push({ label, items: [msg] });
        currentLabel = label;
      } else {
        groups[groups.length - 1].items.push(msg);
      }
    }
    return groups;
  }, [filteredMessages]);

  const filteredNotices = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    const now = Date.now();
    const active = (notices || []).filter(
      (n) => !n.expires_at || new Date(n.expires_at).getTime() > now
    );
    if (!q) return active;
    return active.filter(
      (n) =>
        (n.title || '').toLowerCase().includes(q) ||
        (n.message || '').toLowerCase().includes(q) ||
        (n.created_by_name || '').toLowerCase().includes(q)
    );
  }, [notices, chatSearch]);

  const hasPreparingAttachments = selectedAttachments.some((a) => a.preparing);

  const handlePickFiles = (rawFileList) => {
    const picked = Array.from(rawFileList || []).filter(Boolean);
    if (picked.length === 0) return;
    setActionError('');

    const newEntries = picked.map((rawFile, idx) => {
      const id = `att-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
      const previewUrl =
        isImageFileLike(rawFile) && typeof URL !== 'undefined'
          ? URL.createObjectURL(rawFile)
          : '';
      return {
        id,
        file: rawFile,
        previewUrl,
        preparing: true,
      };
    });

    setSelectedAttachments((prev) => [...prev, ...newEntries]);

    newEntries.forEach((entry, idx) => {
      const rawFile = picked[idx];
      prepareFileForUpload(rawFile)
        .then((prepared) => {
          setSelectedAttachments((prev) =>
            prev.map((item) =>
              item.id === entry.id
                ? { ...item, file: prepared || item.file, preparing: false }
                : item
            )
          );
        })
        .catch(() => {
          setSelectedAttachments((prev) =>
            prev.map((item) =>
              item.id === entry.id ? { ...item, preparing: false } : item
            )
          );
        });
    });
  };

  const removeAttachment = (attId) => {
    setSelectedAttachments((prev) => {
      const target = prev.find((item) => item.id === attId);
      if (target?.previewUrl && typeof URL !== 'undefined') {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== attId);
    });
  };

  const clearAllAttachments = () => {
    setSelectedAttachments((prev) => {
      if (typeof URL !== 'undefined') {
        for (const item of prev) {
          if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
        }
      }
      return [];
    });
  };

  const submitBroadcast = async () => {
    if (hasPreparingAttachments) return;
    setActionError('');
    setJustSentNotice(false);

    const payloadBody = body;
    const payloadLink = linkUrl;
    const payloadAttachments = [...selectedAttachments];
    const payloadEmergency = isEmergencyMsg;
    const payloadDept =
      actor?.role === 'chief_admin' && targetDept ? targetDept : null;

    if (
      !payloadBody.trim() &&
      !payloadLink.trim() &&
      payloadAttachments.length === 0
    ) {
      setActionError('Type a message, attach photos/files, or add a link.');
      return;
    }

    setBody('');
    setLinkUrl('');
    setShowLinkInput(false);
    setSelectedAttachments([]);
    setIsEmergencyMsg(false);
    setSending(true);

    let sentCount = 0;
    try {
      if (payloadAttachments.length === 0) {
        await sendMessage({
          body: payloadBody,
          linkUrl: payloadLink,
          file: null,
          messageType: payloadEmergency ? 'emergency' : 'text',
          departmentCode: payloadDept,
        });
      } else {
        for (let i = 0; i < payloadAttachments.length; i += 1) {
          const att = payloadAttachments[i];
          await sendMessage({
            body: i === 0 ? payloadBody : '',
            linkUrl: i === 0 ? payloadLink : '',
            file: att.file,
            messageType: payloadEmergency ? 'emergency' : 'text',
            departmentCode: payloadDept,
          });
          sentCount += 1;
          if (att.previewUrl && typeof URL !== 'undefined') {
            URL.revokeObjectURL(att.previewUrl);
          }
        }
      }

      if (isStaffHomeMode) {
        setJustSentNotice(true);
      }
    } catch (err) {
      setActionError(err.message || 'Unable to send message.');
      if (sentCount === 0) {
        setBody(payloadBody);
        setLinkUrl(payloadLink);
        if (payloadLink) setShowLinkInput(true);
      }
      if (payloadAttachments.length > sentCount) {
        setSelectedAttachments(payloadAttachments.slice(sentCount));
      }
      setIsEmergencyMsg(payloadEmergency);
    } finally {
      setSending(false);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    await submitBroadcast();
  };

  const handleDeleteMsg = async (id) => {
    setActionError('');
    try {
      await deleteMessage(id);
    } catch (err) {
      setActionError(err.message || 'Could not delete message.');
    }
  };

  const handleDraftDepartmentNotice = async (e) => {
    e.preventDefault();
    setNoticeError('');
    setNoticeSuccessText('');
    setPublishingNotice(true);
    try {
      const isChiefAdmin = actor?.role === 'chief_admin';
      const endpoint = isChiefAdmin ? '/chief-admin/notices' : '/hod/notices';
      const payload = {
        title: noticeTitle,
        message: noticeMsg,
        audience: noticeAudience,
        isEmergency: noticeIsEmergency,
        durationHours: Number(noticeHours),
      };
      if (isChiefAdmin && noticeTargetDept) {
        payload.departmentCode = noticeTargetDept;
      }

      const res = await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res?.notice) {
        mergeNotice(res.notice);
      }
      setNoticeTitle('');
      setNoticeMsg('');
      setNoticeTargetDept('');
      setNoticeIsEmergency(false);
      setNoticeAudience('both');
      setNoticeModalOpen(false);
      setNoticeSuccessText('Timed notice published live!');
      onNoticesChanged?.();
    } catch (err) {
      setNoticeError(err.message || 'Failed to publish notice.');
    } finally {
      setPublishingNotice(false);
    }
  };

  const handleDeleteDeptNotice = async (noticeId) => {
    setActionError('');
    try {
      const endpoint =
        actor?.role === 'chief_admin'
          ? `/chief-admin/notices/${noticeId}`
          : `/hod/notices/${noticeId}`;
      await apiRequest(endpoint, { method: 'DELETE' });
      removeNotice(noticeId);
      onNoticesChanged?.();
    } catch (err) {
      setActionError(err.message || 'Failed to remove notice.');
    }
  };

  const canDeleteMessage = (msg) => {
    if (msg._optimistic) return false;
    if (!actor || actor.userType !== 'staff') return false;
    if (actor.role === 'chief_admin') return true;
    if (msg.sender_staff_id === actor.id) return true;
    if (
      actor.role === 'hod' &&
      msg.department_code &&
      msg.department_code === actor.departmentCode
    ) {
      return true;
    }
    return false;
  };

  const canManageNotice =
    canDraftDepartmentNotice ||
    actor?.role === 'hod' ||
    actor?.role === 'chief_admin';

  const fullDeptName = departmentName ? departmentName.trim() : '';

  const channelTitle = fullDeptName
    ? activeDeptCode && !fullDeptName.includes(`(${activeDeptCode})`)
      ? `${fullDeptName} (${activeDeptCode})`
      : fullDeptName
    : activeDeptCode
      ? `${activeDeptCode} Department`
      : 'Mewar University Official';

  const channelSubtitle = isStudentFeedMode
    ? 'Official faculty & HOD announcements'
    : isStaffChatMode
      ? actor?.role === 'chief_admin'
        ? 'Campus, HOD & faculty official chat'
        : 'Official faculty, HOD & admin chat'
      : 'Official notices & department board';

  const hasEmergencyNotice = filteredNotices.some((n) => n.is_emergency);

  const openFileOverlay = ({ src, name, kind, ext }) => {
    setViewerItem({
      src,
      name: name || 'Attached Document',
      kind: kind || 'file',
      ext: ext || getAttachmentExtension(name, src),
    });
  };

  const handleDirectFileDownload = async (fileUrl, fileName, msgId) => {
    if (!fileUrl || downloadingMsgId === msgId) return;
    setActionError('');
    setDownloadingMsgId(msgId);
    try {
      await downloadFileDirect(fileUrl, fileName || 'university-file');
    } catch (err) {
      setActionError(err?.message || 'Unable to download file right now.');
    } finally {
      setDownloadingMsgId(null);
    }
  };

  const handleViewerDownload = async () => {
    if (!viewerItem?.src || viewerDownloading) return;
    setActionError('');
    setViewerDownloading(true);
    try {
      await downloadFileDirect(viewerItem.src, viewerItem.name || 'attachment');
    } catch (err) {
      setActionError(err?.message || 'Unable to download file right now.');
    } finally {
      setViewerDownloading(false);
    }
  };

  const closeViewerOverlay = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch?.(() => {});
    }
    setViewerItem(null);
  };

  const toggleViewerNativeFs = async () => {
    try {
      const fsEl =
        document.fullscreenElement || document.webkitFullscreenElement || null;
      if (fsEl) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          await document.webkitExitFullscreen();
        }
      } else if (viewerShellRef.current) {
        if (viewerShellRef.current.requestFullscreen) {
          await viewerShellRef.current.requestFullscreen();
        } else if (viewerShellRef.current.webkitRequestFullscreen) {
          await viewerShellRef.current.webkitRequestFullscreen();
        }
      }
    } catch {
      // Fallback CSS fullscreen already fills viewport edge-to-edge
    }
  };

  useEffect(() => {
    if (!viewerItem) {
      setIsViewerNativeFs(false);
      return undefined;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onFsChange = () => {
      const fsEl =
        document.fullscreenElement || document.webkitFullscreenElement || null;
      setIsViewerNativeFs(Boolean(fsEl));
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        setViewerItem(null);
      }
    };

    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch?.(() => {});
      }
    };
  }, [viewerItem]);

  useEffect(() => {
    if (!isStaffChatMode && !isStudentFeedMode) return;
    const el = streamRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [filteredMessages.length, isStaffChatMode, isStudentFeedMode]);

  useEffect(() => {
    if (!isStaffChatMode && !isStudentFeedMode) return;
    markAllSeen?.();
    const ids = (messages || [])
      .filter((m) => m?.id && !m._optimistic)
      .map((m) => m.id);
    if (ids.length > 0) {
      markMessagesSeen?.(ids);
    }
  }, [isStaffChatMode, isStudentFeedMode, messages, notices, markAllSeen, markMessagesSeen]);

  const renderMessageStream = () => {
    if ((loading && messages.length === 0) || searchingSkeleton) {
      return <BroadcastFeedSkeleton />;
    }

    if (filteredMessages.length === 0) {
      return (
        <div className="mu-wa-canvas is-empty" ref={streamRef}>
          <div className="mu-feed-empty-card">
            <span className="mu-feed-empty-icon">
              <Megaphone size={22} strokeWidth={1.8} />
            </span>
            <h4>
              {chatSearch.trim()
                ? `No broadcasts matching "${chatSearch.trim()}"`
                : 'No announcements in this channel yet'}
            </h4>
            <p>
              {chatSearch.trim()
                ? 'Try a different keyword or clear your search filter.'
                : canPost
                  ? 'Send a message below or post an update from Home to appear here live.'
                  : 'Official updates, study files, photos & links from your faculty, HOD & admin will appear here.'}
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="mu-wa-canvas" ref={streamRef}>
        {groupedMessages.map((group) => (
          <div key={group.label} className="mu-wa-day-group">
            <div className="mu-wa-date-sep">
              <span>{group.label}</span>
            </div>

            {group.items.map((msg) => {
              const isOwn =
                isStaffChatMode &&
                actor?.userType === 'staff' &&
                msg.sender_staff_id === actor.id;
              const isEmergency = msg.message_type === 'emergency';
              const safeAttachment = toSafeAttachmentHref(msg.attachment_url);
              const safeExplicitLink = normalizeHttpUrl(msg.link_url);
              const autoDetectedLink = !safeExplicitLink
                ? extractFirstUrlFromText(msg.body)
                : null;
              const previewLink = safeExplicitLink || autoDetectedLink;
              const displayBody = getDisplayBodyText(msg.body, previewLink);
              const hasDisplayBody = Boolean(displayBody);
              const attExt = getAttachmentExtension(
                msg.attachment_name,
                safeAttachment
              );
              const isPdf = attExt === 'PDF';

              return (
                <div
                  key={msg._clientKey || msg.id}
                  className={`mu-wa-row ${isOwn ? 'is-outgoing' : 'is-incoming'}`}
                >
                  <article
                    className={`mu-wa-bubble ${
                      isOwn ? 'is-outgoing' : 'is-incoming'
                    } ${isEmergency ? 'is-emergency' : ''} ${
                      msg._optimistic ? 'is-sending' : ''
                    }`}
                  >
                    <header className="mu-wa-bubble-head">
                      <div className="mu-wa-sender-wrap">
                        {!isOwn && isStaffChatMode && (
                          <span
                            className={`mu-wa-avatar ${getRoleColorClass(
                              msg.sender_role
                            )}`}
                            aria-hidden="true"
                          >
                            {getAuthorInitials(msg.sender_name, false)}
                          </span>
                        )}
                        <span className="mu-wa-sender-name">
                          {isOwn ? 'You' : msg.sender_name || 'Faculty'}
                        </span>
                        <span
                          className={`mu-feed-role-tag ${getRoleColorClass(
                            msg.sender_role
                          )}`}
                        >
                          {getRoleLabel(msg.sender_role)}
                        </span>
                        {msg.department_code && (
                          <span className="mu-feed-dept-tag">
                            {msg.department_code}
                          </span>
                        )}
                        {isEmergency && (
                          <span className="mu-feed-emergency-tag">
                            <AlertTriangle size={11} />
                            EMERGENCY
                          </span>
                        )}
                      </div>

                      {canDeleteMessage(msg) && (
                        <button
                          type="button"
                          className="mu-feed-del-btn"
                          onClick={() => handleDeleteMsg(msg.id)}
                          title="Delete message"
                          aria-label="Delete message"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </header>

                    {hasDisplayBody && (
                      <p className="mu-wa-body">
                        {renderMessageBodyWithLinks(displayBody)}
                      </p>
                    )}

                    {safeAttachment && msg.attachment_kind === 'image' && (
                      <div className="mu-wa-media-wrap">
                        <ChatMediaImage
                          remoteUrl={safeAttachment}
                          localPreviewUrl={msg._localPreviewUrl}
                          alt={msg.attachment_name || 'Shared photo'}
                          onPreviewClick={openFileOverlay}
                          onDownloadError={(errMsg) => setActionError(errMsg)}
                        />
                      </div>
                    )}

                    {safeAttachment && msg.attachment_kind !== 'image' && (
                      <div className={`mu-wa-file-card ${isPdf ? 'is-pdf' : ''}`}>
                        <button
                          type="button"
                          className="mu-wa-file-open-area"
                          onClick={() =>
                            openFileOverlay({
                              src: safeAttachment,
                              name: msg.attachment_name || 'Attached Document',
                              kind: 'file',
                              ext: attExt,
                            })
                          }
                        >
                          <span className={`mu-wa-file-badge ${isPdf ? 'is-pdf' : ''}`}>
                            <FileText size={17} />
                            <span className="mu-wa-file-ext">{attExt}</span>
                          </span>
                          <span className="mu-wa-file-details">
                            <strong>{msg.attachment_name || 'Attached Document'}</strong>
                            <span>
                              {isPdf
                                ? 'PDF • Tap to open inside app'
                                : `${attExt} File • Tap to open inside app`}
                            </span>
                          </span>
                          <span className="mu-wa-file-view-pill">
                            <Eye size={13} />
                            <span>Open</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          className="mu-wa-file-dl-btn"
                          onClick={() =>
                            handleDirectFileDownload(
                              safeAttachment,
                              msg.attachment_name || 'Attached Document',
                              msg.id || msg._clientKey
                            )
                          }
                          disabled={downloadingMsgId === (msg.id || msg._clientKey)}
                          title="Download directly"
                          aria-label={`Download ${msg.attachment_name || 'file'}`}
                        >
                          {downloadingMsgId === (msg.id || msg._clientKey) ? (
                            <Loader2 size={15} className="mu-spin" />
                          ) : (
                            <Download size={15} />
                          )}
                        </button>
                      </div>
                    )}

                    {previewLink && (
                      <a
                        href={previewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mu-feed-link-card"
                      >
                        <span className="mu-feed-link-badge">
                          <Link2 size={15} />
                        </span>
                        <span className="mu-feed-link-details">
                          <strong>{getHostnameLabel(previewLink)}</strong>
                          <span>{previewLink}</span>
                        </span>
                        <ExternalLink size={14} className="mu-feed-link-action" />
                      </a>
                    )}

                    <footer className="mu-wa-bubble-foot">
                      {!msg._optimistic && (isOwn || Number(msg.seen_count) > 0) && (
                        <span
                          className="mu-wa-seen-pill"
                          title={`Viewed by ${Number(msg.seen_count) || 0} ${
                            Number(msg.seen_count) === 1 ? 'person' : 'people'
                          }`}
                        >
                          <Eye size={11} />
                          <span>{Number(msg.seen_count) || 0}</span>
                        </span>
                      )}
                      <span className="mu-wa-time">
                        {msg._optimistic
                          ? 'Sending...'
                          : formatBubbleTime(msg.created_at)}
                      </span>
                      {isOwn &&
                        (msg._optimistic ? (
                          <Clock size={12} className="mu-feed-tick-pending" />
                        ) : (
                          <CheckCheck size={14} className="mu-feed-tick-read" />
                        ))}
                    </footer>
                  </article>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    );
  };

  const canDeleteNoticeItem = (n) => {
    if (actor?.role === 'chief_admin') return true;
    if (actor?.role === 'hod') {
      const noticeDept = String(n.department_code || '').trim().toUpperCase();
      const ownDept = String(activeDeptCode || '').trim().toUpperCase();
      return Boolean(noticeDept && ownDept && noticeDept === ownDept);
    }
    return false;
  };

  const renderNoticeDraftFields = (idPrefix = 'home') => (
    <>
      <div className="mu-field">
        <span className="mu-label">Notice Priority Type</span>
        <div className="mu-notice-type-grid">
          <button
            type="button"
            className={`mu-type-pill ${!noticeIsEmergency ? 'active' : ''}`}
            onClick={() => setNoticeIsEmergency(false)}
          >
            <Megaphone size={15} />
            Normal Notice
          </button>
          <button
            type="button"
            className={`mu-type-pill is-emergency ${
              noticeIsEmergency ? 'active' : ''
            }`}
            onClick={() => setNoticeIsEmergency(true)}
          >
            <AlertTriangle size={15} />
            Emergency Alert
          </button>
        </div>
      </div>

      {actor?.role === 'chief_admin' && departments.length > 0 && (
        <div className="mu-field">
          <label className="mu-label" htmlFor={`${idPrefix}-notice-dept`}>
            Target Department Scope
          </label>
          <select
            id={`${idPrefix}-notice-dept`}
            className="mu-select"
            value={noticeTargetDept}
            onChange={(e) => setNoticeTargetDept(e.target.value)}
          >
            <option value="">Campus-Wide (All Departments)</option>
            {departments.map((d) => (
              <option key={d.code} value={d.code}>
                {d.code} — {d.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mu-grid-2" style={{ gap: '0.75rem' }}>
        <div className="mu-field">
          <label className="mu-label" htmlFor={`${idPrefix}-notice-audience`}>
            Target Audience (
            {actor?.role === 'chief_admin'
              ? noticeTargetDept || 'Campus-Wide'
              : `${activeDeptCode} Only`}
            )
          </label>
          <select
            id={`${idPrefix}-notice-audience`}
            className="mu-select"
            value={noticeAudience}
            onChange={(e) => setNoticeAudience(e.target.value)}
          >
            <option value="both">Both Teachers &amp; Students</option>
            <option value="teachers_only">Teachers Only</option>
          </select>
        </div>

        <div className="mu-field">
          <label className="mu-label" htmlFor={`${idPrefix}-notice-duration`}>
            Visible Timer Duration
          </label>
          <select
            id={`${idPrefix}-notice-duration`}
            className="mu-select"
            value={noticeHours}
            onChange={(e) => setNoticeHours(e.target.value)}
          >
            <option value="1">1 Hour</option>
            <option value="6">6 Hours</option>
            <option value="12">12 Hours</option>
            <option value="24">24 Hours (1 Day)</option>
            <option value="72">3 Days</option>
            <option value="168">7 Days</option>
          </select>
        </div>
      </div>

      <div className="mu-field">
        <label className="mu-label" htmlFor={`${idPrefix}-notice-title`}>
          Notice Title
        </label>
        <input
          id={`${idPrefix}-notice-title`}
          type="text"
          className="mu-input"
          placeholder={
            noticeIsEmergency
              ? 'e.g. Urgent Lab Timing / Exam Hall Change'
              : 'e.g. Internal Assessment Schedule'
          }
          value={noticeTitle}
          onChange={(e) => setNoticeTitle(e.target.value)}
          required
        />
      </div>

      <div className="mu-field">
        <label className="mu-label" htmlFor={`${idPrefix}-notice-msg`}>
          Notice Message
        </label>
        <textarea
          id={`${idPrefix}-notice-msg`}
          rows={3}
          className="mu-textarea"
          placeholder={`Write official ${
            actor?.role === 'chief_admin'
              ? noticeTargetDept || 'campus-wide'
              : `${activeDeptCode} department`
          } announcement...`}
          value={noticeMsg}
          onChange={(e) => setNoticeMsg(e.target.value)}
          required
        />
      </div>

      <button
        type="submit"
        className={`mu-btn mu-btn-full ${
          noticeIsEmergency ? 'mu-btn-danger' : 'mu-btn-primary'
        }`}
        disabled={publishingNotice}
      >
        {publishingNotice
          ? 'Publishing...'
          : noticeIsEmergency
            ? 'Publish Emergency Alert'
            : 'Publish Timed Notice'}
      </button>
    </>
  );

  const renderActiveNoticesStrip = () => (
    <section
      className={`mu-feed-notice-card mu-feed-notice-bar ${
        hasEmergencyNotice ? 'is-emergency' : ''
      } ${filteredNotices.length === 0 ? 'is-empty' : ''}`}
    >
      <div className="mu-feed-notice-row">
        <div className="mu-feed-notice-summary">
          {hasEmergencyNotice ? (
            <AlertTriangle size={15} className="mu-feed-notice-ico" />
          ) : (
            <Megaphone size={15} className="mu-feed-notice-ico" />
          )}
          <span className="mu-feed-notice-inline-text">
            {filteredNotices.length === 0 ? (
              'No Active Notices right now'
            ) : (
              <>
                <strong>
                  {filteredNotices.length} Active Notice
                  {filteredNotices.length === 1 ? '' : 's'}
                </strong>
                {' • '}
                <span>{filteredNotices[0]?.title || 'Official Circular'}</span>
                {filteredNotices.length > 1 && (
                  <span className="mu-feed-notice-more">
                    {' '}
                    (+{filteredNotices.length - 1} more)
                  </span>
                )}
              </>
            )}
          </span>
        </div>

        <div className="mu-feed-notice-bar-actions">
          {filteredNotices.length > 0 && (
            <button
              type="button"
              className="mu-feed-notice-toggle-btn"
              onClick={() => setNoticesExpanded((v) => !v)}
              aria-expanded={noticesExpanded}
            >
              <span>{noticesExpanded ? 'Hide' : 'View'}</span>
              {noticesExpanded ? (
                <ChevronUp size={13} />
              ) : (
                <ChevronDown size={13} />
              )}
            </button>
          )}
        </div>
      </div>

      {filteredNotices.length > 0 && noticesExpanded && (
        <div className="mu-feed-notice-drawer">
          <NoticeBanner
            notices={filteredNotices}
            onDeleteNotice={canManageNotice ? handleDeleteDeptNotice : undefined}
            canDeletePredicate={canDeleteNoticeItem}
          />
        </div>
      )}
    </section>
  );

  const renderHomeTopNoticesAndDrop = () => (
    <div className="mu-home-top-stack">
      {/* 1. Active / Received Notices Box — Always Visible at Top for Teacher, HOD & Chief Admin */}
      <section
        className={`mu-home-received-notices ${
          hasEmergencyNotice ? 'is-emergency' : ''
        }`}
        aria-label="Official Notices Board"
      >
        <div className="mu-home-notices-head">
          <div className="mu-feed-rail-title">
            {hasEmergencyNotice ? (
              <AlertTriangle size={17} />
            ) : (
              <Megaphone size={17} />
            )}
            <span>
              Official Notices Received ({filteredNotices.length})
            </span>
          </div>
          <span className="mu-badge">
            {actor?.role === 'chief_admin'
              ? 'Campus & Dept'
              : `${activeDeptCode || 'Dept'} + Admin`}
          </span>
        </div>

        {filteredNotices.length === 0 ? (
          <p className="mu-home-notices-empty">
            No active notice received right now. Notices from Chief Admin or HOD appear here live.
          </p>
        ) : (
          <div className="mu-home-notices-scroll">
            <NoticeBanner
              notices={filteredNotices}
              onDeleteNotice={canManageNotice ? handleDeleteDeptNotice : undefined}
              canDeletePredicate={canDeleteNoticeItem}
            />
          </div>
        )}
      </section>

      {/* 2. Inline Notice Drop / Draft Card directly on Home for HOD & Chief Admin */}
      {canManageNotice && (
        <section className="mu-home-notice-drop-card" aria-label="Drop Official Notice">
          <div className="mu-home-notices-head">
            <div className="mu-feed-rail-title">
              <Megaphone size={17} />
              <span>
                {actor?.role === 'chief_admin'
                  ? 'Drop / Draft Timed Notice'
                  : `Drop / Draft ${activeDeptCode} Department Notice`}
              </span>
            </div>
            <span className="mu-badge">Home Quick Notice</span>
          </div>

          {noticeError && (
            <div className="mu-alert mu-alert-error" style={{ marginBottom: '0.75rem' }}>
              <AlertCircle size={16} />
              <span>{noticeError}</span>
            </div>
          )}

          {noticeSuccessText && (
            <div className="mu-alert mu-alert-success" style={{ marginBottom: '0.75rem' }}>
              <CheckCheck size={16} />
              <span>{noticeSuccessText}</span>
            </div>
          )}

          <form onSubmit={handleDraftDepartmentNotice}>
            {renderNoticeDraftFields('home-inline')}
          </form>
        </section>
      )}
    </div>
  );

  const renderWhatsAppPillComposer = () => (
    <form className="mu-wa-pill-dock" onSubmit={handleSendMessage}>
      {actor?.role === 'chief_admin' && departments.length > 0 && (
        <div className="mu-wa-dock-dept-row">
          <label className="mu-feed-composer-target-label" htmlFor="mu-feed-dept-target-chat">
            Send To
          </label>
          <select
            id="mu-feed-dept-target-chat"
            className="mu-select mu-feed-dept-select"
            value={targetDept}
            onChange={(e) => setTargetDept(e.target.value)}
            aria-label="Target Department"
          >
            <option value="">All University Departments</option>
            {departments.map((d) => (
              <option key={d.code} value={d.code}>
                {d.code} — {d.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {selectedAttachments.length > 0 && (
        <div className="mu-feed-attach-tray">
          <div className="mu-feed-attach-tray-head">
            <span className="mu-feed-attach-tray-count">
              {selectedAttachments.length}{' '}
              {selectedAttachments.length === 1 ? 'Attachment' : 'Attachments'} selected • Add caption below
            </span>
            <button
              type="button"
              className="mu-feed-attach-clear-all"
              onClick={clearAllAttachments}
            >
              Clear All
            </button>
          </div>

          <div className="mu-feed-attach-list">
            {selectedAttachments.map((att) => (
              <div key={att.id} className="mu-feed-attach-preview">
                {att.previewUrl ? (
                  <img
                    src={att.previewUrl}
                    alt={att.file?.name || 'Attachment'}
                    className="mu-feed-attach-thumb"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="mu-feed-attach-file-icon">
                    <Paperclip size={16} />
                  </span>
                )}
                <div className="mu-feed-attach-info">
                  <strong>{att.file?.name || 'Attachment'}</strong>
                  <span>
                    {att.preparing
                      ? 'Preparing...'
                      : `${Math.max(1, Math.round((att.file?.size || 0) / 1024))} KB • Ready`}
                  </span>
                </div>
                <button
                  type="button"
                  className="mu-feed-attach-clear"
                  onClick={() => removeAttachment(att.id)}
                  aria-label={`Remove ${att.file?.name || 'attachment'}`}
                >
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {showLinkInput && (
        <div className="mu-feed-link-bar">
          <Link2 size={16} className="mu-feed-link-bar-icon" />
          <input
            type="url"
            className="mu-input mu-feed-link-input"
            placeholder="https://example.com/resource"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
          />
          <button
            type="button"
            className="mu-btn mu-btn-secondary mu-btn-sm"
            onClick={() => {
              setLinkUrl('');
              setShowLinkInput(false);
            }}
            aria-label="Close link input"
          >
            <X size={15} />
          </button>
        </div>
      )}

      <div className="mu-wa-pill-composer-row">
        <div className={`mu-wa-pill-input-box ${isEmergencyMsg ? 'is-emergency' : ''}`}>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files?.length) handlePickFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="*/*"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files?.length) handlePickFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <input
            type="text"
            className="mu-wa-pill-text-input"
            placeholder={
              selectedAttachments.length > 0
                ? 'Write a caption for your photo/file (optional)...'
                : isEmergencyMsg
                  ? `Urgent message for ${targetDept || activeDeptCode || 'campus'}...`
                  : 'Send message'
            }
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
            aria-label={selectedAttachments.length > 0 ? 'Write caption' : 'Type message'}
          />

          <div className="mu-wa-pill-inline-tools">
            <button
              type="button"
              className={`mu-wa-inline-ico-btn ${showLinkInput ? 'is-active' : ''}`}
              title="Add Link"
              aria-label="Add Link"
              onClick={() => setShowLinkInput((v) => !v)}
            >
              <Link2 size={17} />
            </button>

            <button
              type="button"
              className="mu-wa-inline-ico-btn"
              title="Attach Files (Multiple Supported)"
              aria-label="Attach Files"
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip size={17} />
            </button>

            <button
              type="button"
              className="mu-wa-inline-ico-btn"
              title="Attach Photos (Multiple Supported)"
              aria-label="Attach Photos"
              onClick={() => imageInputRef.current?.click()}
            >
              <ImageIcon size={17} />
            </button>

            {canSendEmergency && (
              <button
                type="button"
                className={`mu-wa-inline-ico-btn ${isEmergencyMsg ? 'is-emergency' : ''}`}
                title="Toggle Emergency Alert"
                aria-label="Toggle Emergency Alert"
                onClick={() => setIsEmergencyMsg((v) => !v)}
              >
                <AlertTriangle size={16} />
              </button>
            )}
          </div>
        </div>

        <button
          type="submit"
          className={`mu-wa-circle-send-btn ${isEmergencyMsg ? 'is-emergency' : ''}`}
          disabled={sending || hasPreparingAttachments}
          aria-label="Send message"
          title={hasPreparingAttachments ? 'Preparing attachments...' : 'Send message'}
        >
          <Send size={18} />
        </button>
      </div>
    </form>
  );



  return (
    <div
      className={`mu-feed-root ${fullScreen ? 'is-fullscreen' : ''} ${
        isStudentFeedMode ? 'is-student-wa' : ''
      } ${isStaffHomeMode ? 'is-staff-home' : ''} ${
        isStaffChatMode ? 'is-staff-chat' : ''
      }`}
    >
      {/* Single Slim Rounded Department Header Banner (Hidden on Staff Home Views) */}
      {!(isStaffHomeMode || hideBanner) && (
        <header className="mu-feed-banner" aria-label="Official Channel Header">
          <div className="mu-feed-banner-left">
            {onBack && (
              <button
                type="button"
                className="mu-page-back-pill"
                onClick={onBack}
                aria-label="Back"
                title="Back"
              >
                <ArrowLeft size={16} strokeWidth={2.3} />
              </button>
            )}
            <div className="mu-feed-emblem mu-feed-emblem-logo" aria-hidden="true">
              <UniversityCrest size={28} />
            </div>
            <div className="mu-feed-banner-meta">
              <h2 className="mu-feed-banner-title">{channelTitle}</h2>
              <p className="mu-feed-banner-sub">{channelSubtitle}</p>
            </div>
          </div>

          {(isStaffChatMode || isStudentFeedMode) && (
            <div className="mu-feed-banner-actions">
              <div className="mu-feed-banner-menu-wrap" ref={bannerMenuRef}>
                <button
                  type="button"
                  className={`mu-feed-banner-btn ${bannerMenuOpen ? 'is-active' : ''}`}
                  aria-label="Channel options"
                  aria-haspopup="menu"
                  aria-expanded={bannerMenuOpen}
                  title="Options"
                  onClick={() => setBannerMenuOpen((prev) => !prev)}
                >
                  <MoreVertical size={18} />
                </button>

                {bannerMenuOpen && (
                  <div className="mu-feed-banner-menu" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      className={`mu-feed-banner-menu-item ${searchOpen ? 'is-active' : ''}`}
                      onClick={() => {
                        setBannerMenuOpen(false);
                        setSearchOpen((prev) => {
                          const next = !prev;
                          if (!next) setChatSearch('');
                          if (next) setTimeout(() => searchInputRef.current?.focus(), 40);
                          return next;
                        });
                      }}
                    >
                      <Search size={15} />
                      <span>{searchOpen ? 'Close Search' : 'Search Messages'}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      className="mu-feed-banner-menu-item"
                      onClick={() => {
                        setBannerMenuOpen(false);
                        refresh({ silent: false });
                      }}
                    >
                      <RefreshCw size={15} />
                      <span>Reload Chat</span>
                    </button>

                    {isStaffChatMode && canManageNotice && (
                      <button
                        type="button"
                        role="menuitem"
                        className="mu-feed-banner-menu-item is-notice"
                        onClick={() => {
                          setBannerMenuOpen(false);
                          setNoticeError('');
                          setNoticeModalOpen(true);
                        }}
                      >
                        <Megaphone size={15} />
                        <span>Publish Announcement</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </header>
      )}

      {/* Expandable Search Strip (Student Feed & Staff Chat View) */}
      {(isStaffChatMode || isStudentFeedMode) && searchOpen && (
        <div className="mu-feed-search-strip">
          <div className="mu-feed-search-box">
            <Search size={16} className="mu-feed-search-icon" />
            <input
              ref={searchInputRef}
              type="search"
              className="mu-feed-search-input"
              placeholder="Search messages, files, senders, or links..."
              value={chatSearch}
              onChange={(e) => setChatSearch(e.target.value)}
              aria-label="Search channel messages"
            />
            {chatSearch && (
              <button
                type="button"
                className="mu-feed-search-clear"
                aria-label="Clear search"
                onClick={() => {
                  setChatSearch('');
                  searchInputRef.current?.focus();
                }}
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>
      )}

      {(error || actionError) && (
        <div className="mu-feed-error-bar" role="alert">
          <AlertCircle size={16} />
          <span>{actionError || error}</span>
          <button
            type="button"
            className="mu-feed-error-close"
            onClick={() => setActionError('')}
            aria-label="Dismiss error"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* STAFF HOME VIEW: Top Received Notices + Inline Notice Drop Only */}
      {isStaffHomeMode && (
        <div className="mu-feed-home-single">
          {renderHomeTopNoticesAndDrop()}
        </div>
      )}

      {/* STAFF DEDICATED CHAT VIEW: Full-Screen WhatsApp Layout in Mewar Theme + Pill Composer */}
      {isStaffChatMode && (
        <div className="mu-wa-shell">
          {renderActiveNoticesStrip()}
          {renderMessageStream()}
          {canPost && renderWhatsAppPillComposer()}
        </div>
      )}

      {/* STUDENT VIEW-ONLY WHATSAPP-STYLE CHANNEL (Exact Same Layout, NO Bottom Send Bar) */}
      {isStudentFeedMode && (
        <div className="mu-wa-shell is-student-readonly">
          {renderActiveNoticesStrip()}
          {renderMessageStream()}

          <div className="mu-feed-readonly-strip is-bottom">
            <span>Only teachers &amp; admins can send messages</span>
          </div>
        </div>
      )}

      {/* HOD & Chief Admin Notice Modal */}
      {noticeModalOpen && (
        <div
          className="mu-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hod-notice-modal-title"
        >
          <div className="mu-modal">
            <div className="mu-card-header">
              <h3 id="hod-notice-modal-title" className="mu-card-title">
                <Megaphone size={18} />
                {actor?.role === 'chief_admin'
                  ? 'Publish Timed Notice'
                  : `Draft ${activeDeptCode} Department Notice`}
              </h3>
              <button
                type="button"
                className="mu-btn mu-btn-secondary mu-btn-sm"
                onClick={() => setNoticeModalOpen(false)}
              >
                Cancel
              </button>
            </div>

            {noticeError && (
              <div className="mu-alert mu-alert-error">
                <AlertCircle size={17} />
                <span>{noticeError}</span>
              </div>
            )}

            <form onSubmit={handleDraftDepartmentNotice}>
              {renderNoticeDraftFields('modal')}
            </form>
          </div>
        </div>
      )}

      {/* Full-Page File / PDF / Image Viewer Overlay (Portal to body for zero-gap true fullscreen) */}
      {viewerItem &&
        (typeof document !== 'undefined'
          ? createPortal(
              <div
                className="mu-modal-backdrop mu-modal-backdrop-full mu-viewer-backdrop"
                role="dialog"
                aria-modal="true"
                aria-label={`Preview ${viewerItem.name}`}
              >
                <div
                  ref={viewerShellRef}
                  className="mu-modal mu-modal-fullscreen mu-viewer-shell"
                >
                  <header className="mu-viewer-topbar">
                    <div className="mu-viewer-title-group">
                      <button
                        type="button"
                        className="mu-page-back-pill mu-viewer-back-btn"
                        onClick={closeViewerOverlay}
                        aria-label="Back to messages"
                      >
                        <ArrowLeft size={16} strokeWidth={2.3} />
                      </button>
                      <div className="mu-viewer-title-meta">
                        <span className="mu-viewer-ext-badge">{viewerItem.ext}</span>
                        <h3 className="mu-viewer-title">{viewerItem.name}</h3>
                      </div>
                    </div>

                    <div className="mu-viewer-actions">
                      {typeof document !== 'undefined' &&
                        Boolean(
                          document.fullscreenEnabled ||
                            document.webkitFullscreenEnabled
                        ) && (
                          <button
                            type="button"
                            className="mu-btn mu-btn-secondary mu-btn-sm"
                            onClick={toggleViewerNativeFs}
                            title={isViewerNativeFs ? 'Exit Full Screen' : 'Full Screen'}
                            aria-label={isViewerNativeFs ? 'Exit Full Screen' : 'Full Screen'}
                          >
                            {isViewerNativeFs ? (
                              <Minimize2 size={14} />
                            ) : (
                              <Maximize2 size={14} />
                            )}
                            <span>{isViewerNativeFs ? 'Exit Full' : 'Full Screen'}</span>
                          </button>
                        )}
                      <button
                        type="button"
                        className="mu-btn mu-btn-primary mu-btn-sm"
                        onClick={handleViewerDownload}
                        disabled={viewerDownloading}
                      >
                        {viewerDownloading ? (
                          <Loader2 size={14} className="mu-spin" />
                        ) : (
                          <Download size={14} />
                        )}
                        <span>{viewerDownloading ? 'Saving...' : 'Download'}</span>
                      </button>
                      <button
                        type="button"
                        className="mu-btn mu-btn-secondary mu-btn-sm"
                        onClick={closeViewerOverlay}
                        aria-label="Close preview"
                      >
                        <X size={15} />
                        <span>Close</span>
                      </button>
                    </div>
                  </header>

                  <div className="mu-viewer-body">
                    <UniversalFileViewer
                      src={viewerItem.src}
                      name={viewerItem.name}
                      kind={viewerItem.kind}
                      ext={viewerItem.ext}
                      downloading={viewerDownloading}
                      onDownload={handleViewerDownload}
                    />
                  </div>
                </div>
              </div>,
              document.body
            )
          : null)}
    </div>
  );
}
