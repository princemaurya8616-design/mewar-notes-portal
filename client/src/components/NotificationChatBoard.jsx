import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bold,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Maximize2,
  Megaphone,
  Minimize2,
  MoreVertical,
  Paperclip,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { useRealtimeMessages } from '../hooks/useRealtimeMessages.js';
import { apiRequest } from '../services/api.js';
import {
  downloadFileDirect,
  getAttachmentExtension,
  getOrLoadMediaObjectUrl,
  prefetchMediaUrls,
  resolveFastMediaUrl,
} from '../utils/fileDownload.js';
import { isImageFileLike, prepareFileForUpload } from '../utils/fileUpload.js';
import {
  encodeStructuredMessageBody,
  getLinkBrandMeta,
  parseStructuredMessageBody,
} from '../utils/messageFormatting.js';
import DashboardSkeleton from './DashboardSkeleton.jsx';
import NoticeBanner from './NoticeBanner.jsx';
import StaffAvatar from './StaffAvatar.jsx';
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

function LinkBrandBadge({ meta, size = 'md' }) {
  const [faviconFailed, setFaviconFailed] = useState(false);

  return (
    <span
      className={`mu-link-brand-badge ${size === 'sm' ? 'is-sm' : ''}`}
      style={{
        backgroundColor: meta.tint || '#f3e6f9',
        color: meta.accent || '#6d1b7b',
        borderColor: `${meta.accent || '#6d1b7b'}2b`,
      }}
      aria-hidden="true"
    >
      {meta.faviconUrl && !faviconFailed ? (
        <img
          src={meta.faviconUrl}
          alt=""
          className="mu-link-brand-favicon"
          referrerPolicy="no-referrer"
          onError={() => setFaviconFailed(true)}
        />
      ) : meta.shortCode ? (
        <span className="mu-link-brand-code">{meta.shortCode}</span>
      ) : (
        <Globe size={size === 'sm' ? 14 : 16} />
      )}
    </span>
  );
}

function ChatMediaImage({
  remoteUrl,
  localPreviewUrl,
  alt,
  msgId,
  onPreviewClick,
  onDownloadError,
  onImageLoaded,
}) {
  const [displaySrc, setDisplaySrc] = useState(
    () => localPreviewUrl || resolveFastMediaUrl(remoteUrl, alt) || remoteUrl
  );
  const [imgLoaded, setImgLoaded] = useState(() =>
    Boolean(localPreviewUrl || resolveFastMediaUrl(remoteUrl, alt))
  );
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (localPreviewUrl) {
      setDisplaySrc(localPreviewUrl);
      setImgLoaded(true);
    }
    if (!remoteUrl || remoteUrl.startsWith('blob:') || remoteUrl.startsWith('data:')) {
      return undefined;
    }

    const fastHit = resolveFastMediaUrl(remoteUrl, alt);
    if (fastHit) {
      setDisplaySrc(fastHit);
      setImgLoaded(true);
      return undefined;
    }

    let cancelled = false;
    if (!localPreviewUrl) {
      setDisplaySrc(remoteUrl);
      setImgLoaded(false);
    }

    getOrLoadMediaObjectUrl(remoteUrl, alt)
      .then((objectUrl) => {
        if (!cancelled && objectUrl) {
          setDisplaySrc(objectUrl);
          setImgLoaded(true);
        }
      })
      .catch(() => {
        // Fallback to direct <img src={remoteUrl}> rendering
      });

    return () => {
      cancelled = true;
    };
  }, [remoteUrl, localPreviewUrl, alt]);

  const resolvedSrc = remoteUrl && !remoteUrl.startsWith('blob:') ? remoteUrl : displaySrc;

  const openImageOverlay = () => {
    onPreviewClick?.({
      src: resolvedSrc,
      msgId,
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
        className={`mu-wa-media-btn ${!imgLoaded ? 'is-loading' : ''}`}
        onClick={openImageOverlay}
        aria-label={`View image ${alt || 'Shared photo'} full screen`}
      >
        {!imgLoaded && <span className="mu-media-skel" aria-hidden="true" />}
        <img
          src={displaySrc || remoteUrl || localPreviewUrl}
          alt={alt || 'Shared photo'}
          className={`mu-feed-media-img ${imgLoaded ? 'is-ready' : ''}`}
          referrerPolicy="no-referrer"
          decoding="async"
          onLoad={() => {
            setImgLoaded(true);
            onImageLoaded?.();
          }}
          onError={() => setImgLoaded(true)}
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

function ChatImageCollectionTile({ item, extraCount, isHero, onOpen, onImageLoaded }) {
  const [src, setSrc] = useState(
    () => item.localPreviewUrl || resolveFastMediaUrl(item.src, item.name) || item.src
  );
  const [loaded, setLoaded] = useState(() =>
    Boolean(item.localPreviewUrl || resolveFastMediaUrl(item.src, item.name))
  );

  useEffect(() => {
    if (item.localPreviewUrl) {
      setSrc(item.localPreviewUrl);
      setLoaded(true);
      return undefined;
    }
    const fastHit = resolveFastMediaUrl(item.src, item.name);
    if (fastHit) {
      setSrc(fastHit);
      setLoaded(true);
      return undefined;
    }
    let cancelled = false;
    setSrc(item.src);
    getOrLoadMediaObjectUrl(item.src, item.name)
      .then((objectUrl) => {
        if (!cancelled && objectUrl) {
          setSrc(objectUrl);
          setLoaded(true);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [item.localPreviewUrl, item.src, item.name]);

  return (
    <button
      type="button"
      className={`mu-wa-collage-tile ${isHero ? 'is-hero' : ''}`}
      onClick={() => onOpen(item)}
      aria-label={`Open ${item.name || 'photo'} in slider`}
    >
      {!loaded && <span className="mu-media-skel" aria-hidden="true" />}
      <img
        src={src}
        alt={item.name || 'Shared photo'}
        className={`mu-wa-collage-img ${loaded ? 'is-ready' : ''}`}
        referrerPolicy="no-referrer"
        decoding="async"
        onLoad={() => {
          setLoaded(true);
          onImageLoaded?.();
        }}
        onError={() => setLoaded(true)}
      />
      {extraCount > 0 && (
        <span className="mu-wa-collage-more">
          +{extraCount} more
        </span>
      )}
    </button>
  );
}

function ChatImageCollection({
  items,
  onOpenTile,
  onDownloadError,
  onImageLoaded,
}) {
  const [savingAll, setSavingAll] = useState(false);
  const visibleItems = items.slice(0, 4);
  const extraCount = Math.max(0, items.length - 4);
  const countClass =
    items.length === 2 ? 'count-2' : items.length === 3 ? 'count-3' : 'count-4plus';

  const handleSaveAll = async (e) => {
    e.stopPropagation();
    if (savingAll) return;
    setSavingAll(true);
    try {
      for (const item of items) {
        await downloadFileDirect(item.src, item.name || 'shared-photo');
      }
    } catch (err) {
      onDownloadError?.(err?.message || 'Unable to download all photos.');
    } finally {
      setSavingAll(false);
    }
  };

  return (
    <div className="mu-wa-collage-wrap">
      <div className={`mu-wa-collage-grid ${countClass}`}>
        {visibleItems.map((item, idx) => (
          <ChatImageCollectionTile
            key={item.key}
            item={item}
            isHero={items.length === 3 && idx === 0}
            extraCount={idx === 3 ? extraCount : 0}
            onOpen={onOpenTile}
            onImageLoaded={onImageLoaded}
          />
        ))}
      </div>
      <div className="mu-wa-media-caption">
        <span className="mu-wa-media-name">
          {items.length} Photos Collection • Tap any photo to slide
        </span>
        <div className="mu-wa-media-actions">
          <button
            type="button"
            className="mu-wa-media-action-btn"
            onClick={() => onOpenTile(items[0])}
          >
            <Maximize2 size={12} />
            <span>Slide</span>
          </button>
          <button
            type="button"
            className="mu-wa-media-action-btn is-download"
            onClick={handleSaveAll}
            disabled={savingAll}
          >
            {savingAll ? <Loader2 size={12} className="mu-spin" /> : <Download size={12} />}
            <span>{savingAll ? 'Saving' : 'Save All'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function BroadcastFeedSkeleton() {
  return <DashboardSkeleton variant="chat" />;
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
    editMessage,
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
  const [topTitle, setTopTitle] = useState('');
  const [captionPosition, setCaptionPosition] = useState('bottom'); // 'bottom' | 'top' | 'both'
  const [isCaptionBold, setIsCaptionBold] = useState(false);
  const [showCaptionTools, setShowCaptionTools] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [selectedAttachments, setSelectedAttachments] = useState([]);
  const [isEmergencyMsg, setIsEmergencyMsg] = useState(false);
  const [targetDept, setTargetDept] = useState('');
  const [sending, setSending] = useState(false);
  const [justSentNotice, setJustSentNotice] = useState(false);
  const [actionError, setActionError] = useState('');
  const [editingMsgId, setEditingMsgId] = useState(null);
  const [editTopTitle, setEditTopTitle] = useState('');
  const [editBottomBody, setEditBottomBody] = useState('');
  const [editBoldTop, setEditBoldTop] = useState(false);
  const [editBoldBottom, setEditBoldBottom] = useState(false);
  const [editShowTopField, setEditShowTopField] = useState(false);
  const [editLinkUrl, setEditLinkUrl] = useState('');
  const [editShowLinkField, setEditShowLinkField] = useState(false);
  const [editBatchId, setEditBatchId] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  const [viewerItem, setViewerItem] = useState(null);
  const [viewerDownloading, setViewerDownloading] = useState(false);
  const [isViewerNativeFs, setIsViewerNativeFs] = useState(false);
  const [downloadingMsgId, setDownloadingMsgId] = useState(null);
  const [desktopResourceTab, setDesktopResourceTab] = useState('all');
  const [filterChatByResource, setFilterChatByResource] = useState(false);
  const [mobileResourceSheetOpen, setMobileResourceSheetOpen] = useState(false);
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
  const isNearBottomRef = useRef(true);
  const viewerTouchStartXRef = useRef(null);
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

  const channelImageGallery = useMemo(() => {
    const gallery = [];
    for (const msg of messages || []) {
      if (!msg) continue;
      const safeAtt = toSafeAttachmentHref(msg.attachment_url);
      if (!safeAtt || msg.attachment_kind !== 'image') continue;
      const parsed = parseStructuredMessageBody(msg.body);
      gallery.push({
        key: `gal-${msg.id || msg._clientKey}`,
        msgId: msg.id || msg._clientKey,
        src: safeAtt,
        localPreviewUrl: msg._localPreviewUrl || '',
        name: msg.attachment_name || 'Shared Photo',
        ext: getAttachmentExtension(msg.attachment_name, safeAtt),
        senderName: msg.sender_name || 'Faculty',
        createdAt: msg.created_at,
        topCaption: parsed.topCaption,
        bottomCaption: parsed.bottomCaption,
        boldTop: parsed.boldTop,
        boldBottom: parsed.boldBottom,
      });
    }
    return gallery;
  }, [messages]);

  useEffect(() => {
    if (loading || !messages?.length) return undefined;
    const recentAttachTargets = [];
    for (let i = messages.length - 1; i >= 0 && recentAttachTargets.length < 14; i -= 1) {
      const m = messages[i];
      if (!m || m._optimistic) continue;
      const safeAtt = toSafeAttachmentHref(m.attachment_url);
      if (!safeAtt || safeAtt.startsWith('blob:')) continue;
      const ext = getAttachmentExtension(m.attachment_name, safeAtt);
      if (
        m.attachment_kind === 'image' ||
        ['PDF', 'DOCX', 'PPTX', 'TXT', 'MD', 'CSV', 'XLSX'].includes(ext)
      ) {
        recentAttachTargets.push({
          url: safeAtt,
          name: m.attachment_name || 'attachment',
        });
      }
    }
    if (recentAttachTargets.length === 0) return undefined;
    return prefetchMediaUrls(recentAttachTargets, { maxConcurrent: 2, maxItems: 12 });
  }, [messages, loading]);

  useEffect(() => {
    if (
      !viewerItem ||
      viewerItem.kind !== 'image' ||
      channelImageGallery.length <= 1
    ) {
      return undefined;
    }
    const idx =
      viewerItem.galleryIndex >= 0 && viewerItem.galleryIndex < channelImageGallery.length
        ? viewerItem.galleryIndex
        : 0;
    const total = channelImageGallery.length;
    const adjacent = [
      channelImageGallery[(idx + 1) % total],
      channelImageGallery[(idx - 1 + total) % total],
      channelImageGallery[(idx + 2) % total],
    ]
      .filter((item) => item?.src && item.src !== viewerItem.src)
      .map((item) => ({ url: item.src, name: item.name || 'photo' }));

    if (adjacent.length === 0) return undefined;
    return prefetchMediaUrls(adjacent, {
      immediate: true,
      maxConcurrent: 2,
      maxItems: 3,
    });
  }, [viewerItem, channelImageGallery]);

  const channelResources = useMemo(() => {
    const files = [];
    const images = [];
    const links = [];
    const all = [];
    const orderedNewestFirst = [...(messages || [])].reverse();

    for (const msg of orderedNewestFirst) {
      if (!msg) continue;
      const parsed = parseStructuredMessageBody(msg.body);
      const safeAtt = toSafeAttachmentHref(msg.attachment_url);
      const explicitLink = normalizeHttpUrl(msg.link_url);
      const autoLink = !explicitLink ? extractFirstUrlFromText(parsed.plainText) : null;
      const previewLink = explicitLink || autoLink;

      if (safeAtt && msg.attachment_kind === 'image') {
        const item = {
          key: `img-${msg.id || msg._clientKey}`,
          msgId: msg.id || msg._clientKey,
          type: 'image',
          src: safeAtt,
          localPreviewUrl: msg._localPreviewUrl || '',
          name: msg.attachment_name || 'Shared Photo',
          ext: getAttachmentExtension(msg.attachment_name, safeAtt),
          senderName: msg.sender_name || 'Faculty',
          createdAt: msg.created_at,
        };
        images.push(item);
        all.push(item);
      } else if (safeAtt) {
        const item = {
          key: `file-${msg.id || msg._clientKey}`,
          msgId: msg.id || msg._clientKey,
          type: 'file',
          src: safeAtt,
          name: msg.attachment_name || 'Attached Document',
          ext: getAttachmentExtension(msg.attachment_name, safeAtt),
          senderName: msg.sender_name || 'Faculty',
          createdAt: msg.created_at,
        };
        files.push(item);
        all.push(item);
      }

      if (previewLink) {
        const brandMeta = getLinkBrandMeta(previewLink);
        const linkCaption = parsed.topCaption || parsed.bottomCaption;
        const cleanCaption = getDisplayBodyText(linkCaption, previewLink);
        const item = {
          key: `lnk-${msg.id || msg._clientKey}`,
          msgId: msg.id || msg._clientKey,
          type: 'link',
          href: previewLink,
          meta: brandMeta,
          label: cleanCaption ? cleanCaption.slice(0, 80) : brandMeta.platform,
          name: cleanCaption || brandMeta.platform,
          senderName: msg.sender_name || 'Faculty',
          createdAt: msg.created_at,
        };
        links.push(item);
        all.push(item);
      }
    }

    return { files, images, links, all };
  }, [messages]);

  const filteredMessages = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    let list = !q
      ? messages
      : messages.filter((m) => {
          const parsed = parseStructuredMessageBody(m.body);
          return (
            parsed.plainText.toLowerCase().includes(q) ||
            (m.sender_name || '').toLowerCase().includes(q) ||
            (m.attachment_name || '').toLowerCase().includes(q) ||
            (m.link_url || '').toLowerCase().includes(q)
          );
        });

    if (filterChatByResource && desktopResourceTab !== 'all') {
      list = list.filter((m) => {
        const parsed = parseStructuredMessageBody(m.body);
        const safeAtt = toSafeAttachmentHref(m.attachment_url);
        const explicitLink = normalizeHttpUrl(m.link_url);
        const autoLink = !explicitLink ? extractFirstUrlFromText(parsed.plainText) : null;
        if (desktopResourceTab === 'images') {
          return Boolean(safeAtt && m.attachment_kind === 'image');
        }
        if (desktopResourceTab === 'files') {
          return Boolean(safeAtt && m.attachment_kind !== 'image');
        }
        if (desktopResourceTab === 'links') {
          return Boolean(explicitLink || autoLink);
        }
        return true;
      });
    }

    // Chronological order (oldest -> newest) for WhatsApp-style broadcast channel flow
    return [...list];
  }, [messages, chatSearch, filterChatByResource, desktopResourceTab]);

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

    // Group consecutive images from the same sender/batch into a single multi-photo collection bubble
    return groups.map((group) => {
      const clusters = [];
      for (const msg of group.items) {
        const parsed = parseStructuredMessageBody(msg.body);
        const safeAtt = toSafeAttachmentHref(msg.attachment_url);
        const isImg = Boolean(safeAtt && msg.attachment_kind === 'image');
        const prevCluster = clusters[clusters.length - 1];

        if (isImg && prevCluster && prevCluster.type === 'image_collection') {
          const leadMsg = prevCluster.messages[0];
          const prevLast = prevCluster.messages[prevCluster.messages.length - 1];
          const sameSender =
            (msg.sender_staff_id || msg.sender_name) ===
              (leadMsg.sender_staff_id || leadMsg.sender_name) &&
            (msg.department_code || null) === (leadMsg.department_code || null) &&
            msg.message_type === leadMsg.message_type;

          const sameBatch =
            Boolean(parsed.batchId) &&
            Boolean(prevCluster.batchId) &&
            parsed.batchId === prevCluster.batchId;

          const timeDiffMs = Math.abs(
            new Date(msg.created_at || 0).getTime() -
              new Date(prevLast.created_at || 0).getTime()
          );
          const curHasNoExtraContent =
            !parsed.plainText && !normalizeHttpUrl(msg.link_url);

          if (sameSender && (sameBatch || (curHasNoExtraContent && timeDiffMs <= 120000))) {
            prevCluster.messages.push(msg);
            continue;
          }
        }

        if (isImg) {
          clusters.push({
            type: 'image_collection',
            batchId: parsed.batchId || '',
            messages: [msg],
          });
        } else {
          clusters.push({
            type: 'single',
            messages: [msg],
          });
        }
      }

      return {
        label: group.label,
        clusters,
      };
    });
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
    const payloadTopTitle = topTitle;
    const payloadPosition = captionPosition;
    const payloadBold = isCaptionBold;
    const payloadLink = linkUrl;
    const payloadAttachments = [...selectedAttachments];
    const payloadEmergency = isEmergencyMsg;
    const payloadDept =
      actor?.role === 'chief_admin' && targetDept ? targetDept : null;

    const resolvedTopCaption =
      payloadPosition === 'top'
        ? payloadBody
        : payloadPosition === 'both'
          ? payloadTopTitle
          : '';
    const resolvedBottomCaption = payloadPosition === 'top' ? '' : payloadBody;
    const hasAnyText = Boolean(
      resolvedTopCaption.trim() || resolvedBottomCaption.trim()
    );

    if (!hasAnyText && !payloadLink.trim() && payloadAttachments.length === 0) {
      setActionError('Type a message, attach photos/files, or add a link.');
      return;
    }

    const batchId =
      payloadAttachments.length > 1
        ? `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        : '';

    const primaryEncodedBody = encodeStructuredMessageBody({
      topCaption: resolvedTopCaption,
      bottomCaption: resolvedBottomCaption,
      boldTop: payloadBold && Boolean(resolvedTopCaption.trim()),
      boldBottom: payloadBold && Boolean(resolvedBottomCaption.trim()),
      batchId,
    });
    const followUpEncodedBody = batchId
      ? encodeStructuredMessageBody({ batchId })
      : '';

    isNearBottomRef.current = true;
    setBody('');
    setTopTitle('');
    setCaptionPosition('bottom');
    setIsCaptionBold(false);
    setLinkUrl('');
    setShowLinkInput(false);
    setSelectedAttachments([]);
    setIsEmergencyMsg(false);
    setSending(true);

    let sentCount = 0;
    try {
      if (payloadAttachments.length === 0) {
        await sendMessage({
          body: primaryEncodedBody,
          linkUrl: payloadLink,
          file: null,
          messageType: payloadEmergency ? 'emergency' : 'text',
          departmentCode: payloadDept,
        });
      } else {
        for (let i = 0; i < payloadAttachments.length; i += 1) {
          const att = payloadAttachments[i];
          await sendMessage({
            body: i === 0 ? primaryEncodedBody : followUpEncodedBody,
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
        setTopTitle(payloadTopTitle);
        setCaptionPosition(payloadPosition);
        setIsCaptionBold(payloadBold);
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

  const handleDeleteMsg = async (idOrIds) => {
    setActionError('');
    const ids = Array.isArray(idOrIds) ? idOrIds : [idOrIds];
    try {
      for (const id of ids) {
        if (id) {
          await deleteMessage(id);
        }
      }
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

  const canEditMessage = (msg) => canDeleteMessage(msg);

  const startEditingMessage = (msg) => {
    if (!msg?.id) return;
    const parsed = parseStructuredMessageBody(msg.body);
    setActionError('');
    setEditError('');
    setEditingMsgId(msg.id);
    setEditTopTitle(parsed.topCaption || '');
    setEditBottomBody(parsed.bottomCaption || '');
    setEditBoldTop(Boolean(parsed.boldTop));
    setEditBoldBottom(Boolean(parsed.boldBottom));
    setEditShowTopField(Boolean(parsed.topCaption));
    setEditLinkUrl(msg.link_url || '');
    setEditShowLinkField(Boolean(msg.link_url));
    setEditBatchId(parsed.batchId || '');
  };

  const cancelEditingMessage = () => {
    if (savingEdit) return;
    setEditingMsgId(null);
    setEditTopTitle('');
    setEditBottomBody('');
    setEditBoldTop(false);
    setEditBoldBottom(false);
    setEditShowTopField(false);
    setEditLinkUrl('');
    setEditShowLinkField(false);
    setEditBatchId('');
    setEditError('');
  };

  const handleSaveMessageEdit = async (msg) => {
    if (!msg?.id || savingEdit) return;
    setEditError('');
    const cleanTop = editShowTopField ? editTopTitle.trim() : '';
    const cleanBottom = editBottomBody.trim();
    const cleanLink = editShowLinkField ? editLinkUrl.trim() : '';
    const hasAtt = Boolean(toSafeAttachmentHref(msg.attachment_url));

    if (!cleanTop && !cleanBottom && !cleanLink && !hasAtt) {
      setEditError('Please enter message text, a link, or keep the attachment.');
      return;
    }

    const encodedBody = encodeStructuredMessageBody({
      topCaption: cleanTop,
      bottomCaption: cleanBottom,
      boldTop: editBoldTop && Boolean(cleanTop),
      boldBottom: editBoldBottom && Boolean(cleanBottom),
      batchId: editBatchId,
    });

    setSavingEdit(true);
    try {
      await editMessage(msg.id, {
        body: encodedBody,
        linkUrl: cleanLink,
      });
      setEditingMsgId(null);
      setEditTopTitle('');
      setEditBottomBody('');
      setEditBoldTop(false);
      setEditBoldBottom(false);
      setEditShowTopField(false);
      setEditLinkUrl('');
      setEditShowLinkField(false);
      setEditBatchId('');
    } catch (err) {
      setEditError(err?.message || 'Could not update message.');
    } finally {
      setSavingEdit(false);
    }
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

  const openFileOverlay = ({ src, name, kind, ext, msgId }) => {
    const resolvedKind = kind || 'file';
    let galleryIndex = -1;
    if (resolvedKind === 'image' && channelImageGallery.length > 0) {
      galleryIndex = channelImageGallery.findIndex(
        (g) => (msgId && g.msgId === msgId) || g.src === src
      );
      if (galleryIndex === -1) galleryIndex = 0;
    }

    const galMatch = galleryIndex >= 0 ? channelImageGallery[galleryIndex] : null;
    setViewerItem({
      src: galMatch?.src || src,
      msgId: galMatch?.msgId || msgId || null,
      name: galMatch?.name || name || 'Attached Document',
      kind: resolvedKind,
      ext: ext || galMatch?.ext || getAttachmentExtension(name, src),
      galleryIndex,
      topCaption: galMatch?.topCaption || '',
      bottomCaption: galMatch?.bottomCaption || '',
      boldTop: Boolean(galMatch?.boldTop),
      boldBottom: Boolean(galMatch?.boldBottom),
      senderName: galMatch?.senderName || '',
    });
  };

  const navigateViewerGallery = useCallback(
    (delta) => {
      if (!viewerItem || viewerItem.kind !== 'image' || channelImageGallery.length <= 1) {
        return;
      }
      const total = channelImageGallery.length;
      const curIdx =
        viewerItem.galleryIndex >= 0 && viewerItem.galleryIndex < total
          ? viewerItem.galleryIndex
          : 0;
      const nextIdx = (curIdx + delta + total) % total;
      const nextImg = channelImageGallery[nextIdx];
      if (!nextImg) return;
      setViewerItem({
        src: nextImg.src,
        msgId: nextImg.msgId,
        name: nextImg.name || 'Shared Photo',
        kind: 'image',
        ext: nextImg.ext || getAttachmentExtension(nextImg.name, nextImg.src),
        galleryIndex: nextIdx,
        topCaption: nextImg.topCaption || '',
        bottomCaption: nextImg.bottomCaption || '',
        boldTop: Boolean(nextImg.boldTop),
        boldBottom: Boolean(nextImg.boldBottom),
        senderName: nextImg.senderName || '',
      });
    },
    [viewerItem, channelImageGallery]
  );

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
      } else if (e.key === 'ArrowRight') {
        navigateViewerGallery(1);
      } else if (e.key === 'ArrowLeft') {
        navigateViewerGallery(-1);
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
  }, [viewerItem, navigateViewerGallery]);

  const scrollStreamToBottom = useCallback((force = false) => {
    const el = streamRef.current;
    if (!el) return;
    if (force || isNearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  const handleStreamScroll = () => {
    const el = streamRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 140;
  };

  useLayoutEffect(() => {
    if (!isStaffChatMode && !isStudentFeedMode) return;
    scrollStreamToBottom(false);
    const raf = requestAnimationFrame(() => scrollStreamToBottom(false));
    return () => cancelAnimationFrame(raf);
  }, [
    filteredMessages.length,
    loading,
    isStaffChatMode,
    isStudentFeedMode,
    scrollStreamToBottom,
  ]);

  useEffect(() => {
    if (!isStaffChatMode && !isStudentFeedMode) return undefined;
    isNearBottomRef.current = true;
    const t = setTimeout(() => scrollStreamToBottom(true), 60);
    return () => clearTimeout(t);
  }, [isStaffChatMode, isStudentFeedMode, scrollStreamToBottom]);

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
        <div className="mu-wa-canvas is-empty" ref={streamRef} onScroll={handleStreamScroll}>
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
      <div className="mu-wa-canvas" ref={streamRef} onScroll={handleStreamScroll}>
        {groupedMessages.map((group) => (
          <div key={group.label} className="mu-wa-day-group">
            <div className="mu-wa-date-sep">
              <span>{group.label}</span>
            </div>

            {group.clusters.map((cluster) => {
              const leadMsg = cluster.messages[0];
              const isCollection =
                cluster.type === 'image_collection' && cluster.messages.length >= 2;
              const isOwn =
                isStaffChatMode &&
                actor?.userType === 'staff' &&
                leadMsg.sender_staff_id === actor.id;
              const isEmergency = leadMsg.message_type === 'emergency';

              const parsed = parseStructuredMessageBody(leadMsg.body);
              const safeAttachment = toSafeAttachmentHref(leadMsg.attachment_url);
              const safeExplicitLink = normalizeHttpUrl(leadMsg.link_url);
              const autoDetectedLink = !safeExplicitLink
                ? extractFirstUrlFromText(parsed.plainText)
                : null;
              const previewLink = safeExplicitLink || autoDetectedLink;
              const linkBrandMeta = previewLink ? getLinkBrandMeta(previewLink) : null;

              const cleanTopCaption = getDisplayBodyText(parsed.topCaption, previewLink);
              const cleanBottomCaption = getDisplayBodyText(parsed.bottomCaption, previewLink);
              const hasMediaOrLink = Boolean(safeAttachment || previewLink || isCollection);
              const attExt = getAttachmentExtension(
                leadMsg.attachment_name,
                safeAttachment
              );
              const isPdf = attExt === 'PDF';

              const collectionItems = isCollection
                ? cluster.messages.map((cm) => {
                    const cUrl = toSafeAttachmentHref(cm.attachment_url);
                    return {
                      key: `col-${cm._clientKey || cm.id}`,
                      msgId: cm.id || cm._clientKey,
                      src: cUrl,
                      localPreviewUrl: cm._localPreviewUrl || '',
                      name: cm.attachment_name || 'Shared photo',
                      ext: getAttachmentExtension(cm.attachment_name, cUrl),
                    };
                  })
                : [];

              const allClusterIds = cluster.messages.map((m) => m.id).filter(Boolean);
              const canDeleteCluster = cluster.messages.every((m) => canDeleteMessage(m));
              const canEditLead = canEditMessage(leadMsg);
              const isEditingThis = Boolean(editingMsgId && editingMsgId === leadMsg.id);
              const lastClusterMsg = cluster.messages[cluster.messages.length - 1];
              const isOptimisticCluster = cluster.messages.some((m) => m._optimistic);
              const isEditedCluster = cluster.messages.some((m) => Boolean(m.edited_at));
              const maxSeen = cluster.messages.reduce(
                (acc, m) => Math.max(acc, Number(m.seen_count) || 0),
                0
              );

              return (
                <div
                  key={leadMsg._clientKey || leadMsg.id}
                  className={`mu-wa-row ${isOwn ? 'is-outgoing' : 'is-incoming'}`}
                >
                  <article
                    className={`mu-wa-bubble ${
                      isOwn ? 'is-outgoing' : 'is-incoming'
                    } ${isEmergency ? 'is-emergency' : ''} ${
                      isOptimisticCluster ? 'is-sending' : ''
                    } ${hasMediaOrLink ? 'has-rich-media' : ''} ${
                      isEditingThis ? 'is-editing' : ''
                    }`}
                  >
                    <header className="mu-wa-bubble-head">
                      <div className="mu-wa-sender-wrap">
                        {!isOwn && (isStaffChatMode || leadMsg.sender_avatar_url) && (
                          <span
                            className={`mu-wa-avatar ${getRoleColorClass(
                              leadMsg.sender_role
                            )} ${leadMsg.sender_avatar_url ? 'has-avatar' : ''}`}
                            aria-hidden="true"
                          >
                            {leadMsg.sender_avatar_url ? (
                              <StaffAvatar
                                src={leadMsg.sender_avatar_url}
                                name={leadMsg.sender_name || 'Faculty'}
                                showInitials
                              />
                            ) : (
                              getAuthorInitials(leadMsg.sender_name, false)
                            )}
                          </span>
                        )}
                        <span className="mu-wa-sender-name">
                          {isOwn ? 'You' : leadMsg.sender_name || 'Faculty'}
                        </span>
                        <span
                          className={`mu-feed-role-tag ${getRoleColorClass(
                            leadMsg.sender_role
                          )}`}
                        >
                          {getRoleLabel(leadMsg.sender_role)}
                        </span>
                        {leadMsg.department_code && (
                          <span className="mu-feed-dept-tag">
                            {leadMsg.department_code}
                          </span>
                        )}
                        {isEmergency && (
                          <span className="mu-feed-emergency-tag">
                            <AlertTriangle size={11} />
                            EMERGENCY
                          </span>
                        )}
                      </div>

                      {(canEditLead || canDeleteCluster) && (
                        <div className="mu-wa-bubble-head-actions">
                          {canEditLead && !isEditingThis && (
                            <button
                              type="button"
                              className="mu-feed-edit-btn"
                              onClick={() => startEditingMessage(leadMsg)}
                              title="Edit message"
                              aria-label="Edit message"
                            >
                              <Pencil size={13} />
                            </button>
                          )}
                          {canDeleteCluster && (
                            <button
                              type="button"
                              className="mu-feed-del-btn"
                              onClick={() => handleDeleteMsg(allClusterIds)}
                              title={isCollection ? 'Delete photo collection' : 'Delete message'}
                              aria-label={isCollection ? 'Delete photo collection' : 'Delete message'}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      )}
                    </header>

                    {/* Top Caption / Title (above image, file, or link) */}
                    {!isEditingThis && cleanTopCaption && (
                      <h4
                        className={`mu-wa-top-title ${
                          parsed.boldTop ? 'is-bold' : ''
                        }`}
                      >
                        {renderMessageBodyWithLinks(cleanTopCaption)}
                      </h4>
                    )}

                    {/* Multi-Image Collection Collage */}
                    {isCollection && (
                      <ChatImageCollection
                        items={collectionItems}
                        onOpenTile={(item) =>
                          openFileOverlay({
                            src: item.src,
                            msgId: item.msgId,
                            name: item.name,
                            kind: 'image',
                            ext: item.ext,
                          })
                        }
                        onDownloadError={(errMsg) => setActionError(errMsg)}
                        onImageLoaded={() => scrollStreamToBottom(false)}
                      />
                    )}

                    {/* Single Image Attachment */}
                    {!isCollection &&
                      safeAttachment &&
                      leadMsg.attachment_kind === 'image' && (
                        <div className="mu-wa-media-wrap">
                          <ChatMediaImage
                            remoteUrl={safeAttachment}
                            localPreviewUrl={leadMsg._localPreviewUrl}
                            msgId={leadMsg.id || leadMsg._clientKey}
                            alt={leadMsg.attachment_name || 'Shared photo'}
                            onPreviewClick={openFileOverlay}
                            onDownloadError={(errMsg) => setActionError(errMsg)}
                            onImageLoaded={() => scrollStreamToBottom(false)}
                          />
                        </div>
                      )}

                    {/* File Attachment */}
                    {!isCollection &&
                      safeAttachment &&
                      leadMsg.attachment_kind !== 'image' && (
                        <div className={`mu-wa-file-card ${isPdf ? 'is-pdf' : ''}`}>
                          <button
                            type="button"
                            className="mu-wa-file-open-area"
                            onClick={() =>
                              openFileOverlay({
                                src: safeAttachment,
                                msgId: leadMsg.id || leadMsg._clientKey,
                                name: leadMsg.attachment_name || 'Attached Document',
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
                              <strong>
                                {leadMsg.attachment_name || 'Attached Document'}
                              </strong>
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
                                leadMsg.attachment_name || 'Attached Document',
                                leadMsg.id || leadMsg._clientKey
                              )
                            }
                            disabled={
                              downloadingMsgId === (leadMsg.id || leadMsg._clientKey)
                            }
                            title="Download directly"
                            aria-label={`Download ${
                              leadMsg.attachment_name || 'file'
                            }`}
                          >
                            {downloadingMsgId ===
                            (leadMsg.id || leadMsg._clientKey) ? (
                              <Loader2 size={15} className="mu-spin" />
                            ) : (
                              <Download size={15} />
                            )}
                          </button>
                        </div>
                      )}

                    {/* Rich Link Preview with Brand / Site Logo */}
                    {!isEditingThis && previewLink && linkBrandMeta && (
                      <a
                        href={previewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mu-feed-link-card"
                      >
                        <LinkBrandBadge meta={linkBrandMeta} />
                        <span className="mu-feed-link-details">
                          <strong>
                            {linkBrandMeta.platform}
                            {linkBrandMeta.hostname &&
                            linkBrandMeta.platform.toLowerCase() !==
                              linkBrandMeta.hostname.toLowerCase()
                              ? ` • ${linkBrandMeta.hostname}`
                              : ''}
                          </strong>
                          <span>{previewLink}</span>
                        </span>
                        <ExternalLink size={14} className="mu-feed-link-action" />
                      </a>
                    )}

                    {/* Inline Message Editor (for Teachers, HOD, Chief Admin) */}
                    {isEditingThis ? (
                      <div className="mu-wa-inline-edit-box">
                        <div className="mu-wa-edit-toggles">
                          <button
                            type="button"
                            className={`mu-wa-edit-pill ${
                              editShowTopField ? 'is-active' : ''
                            }`}
                            onClick={() => setEditShowTopField((v) => !v)}
                          >
                            <Type size={12} />
                            <span>{editShowTopField ? 'Hide Title' : '+ Top Title'}</span>
                          </button>
                          <button
                            type="button"
                            className={`mu-wa-edit-pill ${
                              editBoldBottom ? 'is-active' : ''
                            }`}
                            onClick={() => setEditBoldBottom((v) => !v)}
                            title="Toggle bold text"
                          >
                            <Bold size={12} />
                            <span>Bold</span>
                          </button>
                          <button
                            type="button"
                            className={`mu-wa-edit-pill ${
                              editShowLinkField ? 'is-active' : ''
                            }`}
                            onClick={() => setEditShowLinkField((v) => !v)}
                          >
                            <Link2 size={12} />
                            <span>{editShowLinkField ? 'Hide Link' : '+ Link'}</span>
                          </button>
                        </div>

                        {editShowTopField && (
                          <div className="mu-wa-edit-top-row">
                            <input
                              type="text"
                              className="mu-input mu-wa-edit-input"
                              placeholder="Top title / heading above media..."
                              value={editTopTitle}
                              onChange={(e) => setEditTopTitle(e.target.value)}
                              maxLength={300}
                            />
                            <button
                              type="button"
                              className={`mu-wa-edit-pill ${
                                editBoldTop ? 'is-active' : ''
                              }`}
                              onClick={() => setEditBoldTop((v) => !v)}
                              title="Bold top title"
                            >
                              <Bold size={12} />
                            </button>
                          </div>
                        )}

                        <textarea
                          className="mu-textarea mu-wa-edit-textarea"
                          rows={2}
                          placeholder={
                            hasMediaOrLink
                              ? 'Edit caption or message...'
                              : 'Edit message...'
                          }
                          value={editBottomBody}
                          onChange={(e) => setEditBottomBody(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              cancelEditingMessage();
                            } else if (
                              e.key === 'Enter' &&
                              (e.ctrlKey || e.metaKey)
                            ) {
                              e.preventDefault();
                              handleSaveMessageEdit(leadMsg);
                            }
                          }}
                          autoFocus
                        />

                        {editShowLinkField && (
                          <input
                            type="url"
                            className="mu-input mu-wa-edit-input"
                            placeholder="https://..."
                            value={editLinkUrl}
                            onChange={(e) => setEditLinkUrl(e.target.value)}
                          />
                        )}

                        {editError && (
                          <div className="mu-wa-edit-error">{editError}</div>
                        )}

                        <div className="mu-wa-edit-actions">
                          <button
                            type="button"
                            className="mu-btn mu-btn-secondary mu-btn-sm"
                            onClick={cancelEditingMessage}
                            disabled={savingEdit}
                          >
                            <X size={13} />
                            <span>Cancel</span>
                          </button>
                          <button
                            type="button"
                            className="mu-btn mu-btn-primary mu-btn-sm"
                            onClick={() => handleSaveMessageEdit(leadMsg)}
                            disabled={savingEdit}
                          >
                            {savingEdit ? (
                              <Loader2 size={13} className="mu-spin" />
                            ) : (
                              <Check size={13} />
                            )}
                            <span>{savingEdit ? 'Saving...' : 'Save'}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      cleanBottomCaption && (
                        <p
                          className={`mu-wa-body ${
                            parsed.boldBottom ? 'is-bold' : ''
                          } ${hasMediaOrLink ? 'is-caption-below' : ''}`}
                        >
                          {renderMessageBodyWithLinks(cleanBottomCaption)}
                        </p>
                      )
                    )}

                    <footer className="mu-wa-bubble-foot">
                      {!isOptimisticCluster && (isOwn || maxSeen > 0) && (
                        <span
                          className="mu-wa-seen-pill"
                          title={`Viewed by ${maxSeen} ${
                            maxSeen === 1 ? 'person' : 'people'
                          }`}
                        >
                          <Eye size={11} />
                          <span>{maxSeen}</span>
                        </span>
                      )}
                      {isEditedCluster && !isOptimisticCluster && (
                        <span className="mu-wa-edited-tag">Edited</span>
                      )}
                      <span className="mu-wa-time">
                        {isOptimisticCluster
                          ? 'Sending...'
                          : formatBubbleTime(lastClusterMsg.created_at)}
                      </span>
                      {isOwn &&
                        (isOptimisticCluster ? (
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

  const renderDesktopResourceVault = () => {
    const activeItems =
      desktopResourceTab === 'files'
        ? channelResources.files
        : desktopResourceTab === 'images'
          ? channelResources.images
          : desktopResourceTab === 'links'
            ? channelResources.links
            : channelResources.all;

    return (
      <>
        <div className="mu-chat-sidebar-grid" role="tablist" aria-label="Shared channel items">
          <button
            type="button"
            role="tab"
            aria-selected={desktopResourceTab === 'files'}
            className={`mu-chat-sidebar-tile ${desktopResourceTab === 'files' ? 'is-active' : ''}`}
            onClick={() => setDesktopResourceTab('files')}
          >
            <span className="mu-chat-sidebar-tile-ico">
              <FileText size={16} />
            </span>
            <span className="mu-chat-sidebar-tile-label">Files</span>
            <span className="mu-chat-sidebar-tile-count">{channelResources.files.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={desktopResourceTab === 'images'}
            className={`mu-chat-sidebar-tile ${desktopResourceTab === 'images' ? 'is-active' : ''}`}
            onClick={() => setDesktopResourceTab('images')}
          >
            <span className="mu-chat-sidebar-tile-ico">
              <ImageIcon size={16} />
            </span>
            <span className="mu-chat-sidebar-tile-label">Images</span>
            <span className="mu-chat-sidebar-tile-count">{channelResources.images.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={desktopResourceTab === 'links'}
            className={`mu-chat-sidebar-tile ${desktopResourceTab === 'links' ? 'is-active' : ''}`}
            onClick={() => setDesktopResourceTab('links')}
          >
            <span className="mu-chat-sidebar-tile-ico">
              <Link2 size={16} />
            </span>
            <span className="mu-chat-sidebar-tile-label">Links</span>
            <span className="mu-chat-sidebar-tile-count">{channelResources.links.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={desktopResourceTab === 'all'}
            className={`mu-chat-sidebar-tile ${desktopResourceTab === 'all' ? 'is-active' : ''}`}
            onClick={() => {
              setDesktopResourceTab('all');
              setFilterChatByResource(false);
            }}
          >
            <span className="mu-chat-sidebar-tile-ico">
              <Layers size={16} />
            </span>
            <span className="mu-chat-sidebar-tile-label">All</span>
            <span className="mu-chat-sidebar-tile-count">{channelResources.all.length}</span>
          </button>
        </div>

        {desktopResourceTab !== 'all' && (
          <div className="mu-chat-sidebar-filter-bar">
            <button
              type="button"
              className={`mu-chat-sidebar-filter-chip ${filterChatByResource ? 'is-active' : ''}`}
              onClick={() => setFilterChatByResource((v) => !v)}
            >
              {filterChatByResource
                ? `Showing ${desktopResourceTab} in chat (Reset)`
                : `Filter chat to ${desktopResourceTab}`}
            </button>
          </div>
        )}

        <div className="mu-chat-sidebar-list">
          {activeItems.length === 0 ? (
            <div className="mu-chat-sidebar-empty">
              No {desktopResourceTab === 'all' ? 'files, photos, or links' : desktopResourceTab} shared in this channel yet.
            </div>
          ) : desktopResourceTab === 'images' ? (
            <div className="mu-chat-sidebar-photo-grid">
              {activeItems.map((item) => (
                <div key={item.key} className="mu-chat-sidebar-photo-card">
                  <button
                    type="button"
                    className="mu-chat-sidebar-photo-thumb-btn"
                    onClick={() => {
                      setMobileResourceSheetOpen(false);
                      openFileOverlay({
                        src: item.src,
                        msgId: item.msgId,
                        name: item.name,
                        kind: 'image',
                        ext: item.ext,
                      });
                    }}
                    title={item.name}
                  >
                    <img
                      src={
                        item.localPreviewUrl ||
                        resolveFastMediaUrl(item.src, item.name) ||
                        item.src
                      }
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      decoding="async"
                    />
                  </button>
                  <button
                    type="button"
                    className="mu-chat-sidebar-photo-dl"
                    onClick={() =>
                      handleDirectFileDownload(item.src, item.name, item.msgId)
                    }
                    disabled={downloadingMsgId === item.msgId}
                    aria-label={`Download ${item.name}`}
                    title="Download image"
                  >
                    {downloadingMsgId === item.msgId ? (
                      <Loader2 size={12} className="mu-spin" />
                    ) : (
                      <Download size={12} />
                    )}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            activeItems.map((item) =>
              item.type === 'link' ? (
                <a
                  key={item.key}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mu-chat-sidebar-item-row"
                >
                  <LinkBrandBadge
                    meta={item.meta || getLinkBrandMeta(item.href)}
                    size="sm"
                  />
                  <span className="mu-chat-sidebar-item-meta">
                    <strong>{item.meta?.platform || item.label}</strong>
                    <span>{item.label !== item.meta?.platform ? `${item.label} • ${item.href}` : item.href}</span>
                  </span>
                  <ExternalLink size={13} className="mu-chat-sidebar-item-action-ico" />
                </a>
              ) : (
                <div key={item.key} className="mu-chat-sidebar-item-row">
                  <button
                    type="button"
                    className="mu-chat-sidebar-item-open"
                    onClick={() => {
                      setMobileResourceSheetOpen(false);
                      openFileOverlay({
                        src: item.src,
                        msgId: item.msgId,
                        name: item.name,
                        kind: item.type === 'image' ? 'image' : 'file',
                        ext: item.ext,
                      });
                    }}
                  >
                    <span
                      className={`mu-chat-sidebar-item-badge ${
                        item.ext === 'PDF' ? 'is-pdf' : item.type === 'image' ? 'is-img' : ''
                      }`}
                    >
                      {item.type === 'image' ? <ImageIcon size={14} /> : item.ext.slice(0, 4)}
                    </span>
                    <span className="mu-chat-sidebar-item-meta">
                      <strong>{item.name}</strong>
                      <span>
                        {item.senderName} • {formatBubbleTime(item.createdAt) || item.ext}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="mu-chat-sidebar-item-dl"
                    onClick={() =>
                      handleDirectFileDownload(item.src, item.name, item.msgId)
                    }
                    disabled={downloadingMsgId === item.msgId}
                    aria-label={`Download ${item.name}`}
                    title="Download directly"
                  >
                    {downloadingMsgId === item.msgId ? (
                      <Loader2 size={13} className="mu-spin" />
                    ) : (
                      <Download size={13} />
                    )}
                  </button>
                </div>
              )
            )
          )}
        </div>
      </>
    );
  };

  const renderDesktopSidebar = () => {
    if (isStaffChatMode && canPost) {
      return (
        <aside className="mu-chat-desktop-sidebar" aria-label="Chat Controls Sidebar">
          <div className="mu-chat-sidebar-section">
            <div className="mu-chat-sidebar-head">
              <span className="mu-chat-sidebar-title">Broadcast Tools</span>
              <span className="mu-chat-sidebar-pill">Quick Select</span>
            </div>

            <div className="mu-chat-sidebar-grid">
              <button
                type="button"
                className="mu-chat-sidebar-tile"
                onClick={() => imageInputRef.current?.click()}
              >
                <span className="mu-chat-sidebar-tile-ico">
                  <ImageIcon size={16} />
                </span>
                <span className="mu-chat-sidebar-tile-label">Photos</span>
                <span className="mu-chat-sidebar-tile-sub">Multiple images</span>
              </button>

              <button
                type="button"
                className="mu-chat-sidebar-tile"
                onClick={() => fileInputRef.current?.click()}
              >
                <span className="mu-chat-sidebar-tile-ico">
                  <Paperclip size={16} />
                </span>
                <span className="mu-chat-sidebar-tile-label">Files</span>
                <span className="mu-chat-sidebar-tile-sub">PDF, DOCX, PPT...</span>
              </button>

              <button
                type="button"
                className={`mu-chat-sidebar-tile ${showLinkInput || linkUrl.trim() ? 'is-active' : ''}`}
                onClick={() => setShowLinkInput((v) => !v)}
              >
                <span className="mu-chat-sidebar-tile-ico">
                  <Link2 size={16} />
                </span>
                <span className="mu-chat-sidebar-tile-label">Add Link</span>
                <span className="mu-chat-sidebar-tile-sub">
                  {showLinkInput ? 'Hide URL bar' : 'Share web link'}
                </span>
              </button>

              {canSendEmergency ? (
                <button
                  type="button"
                  className={`mu-chat-sidebar-tile ${isEmergencyMsg ? 'is-emergency' : ''}`}
                  onClick={() => setIsEmergencyMsg((v) => !v)}
                >
                  <span className="mu-chat-sidebar-tile-ico">
                    <AlertTriangle size={16} />
                  </span>
                  <span className="mu-chat-sidebar-tile-label">Emergency</span>
                  <span className="mu-chat-sidebar-tile-sub">
                    {isEmergencyMsg ? 'Urgent Active' : 'Priority alert'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  className={`mu-chat-sidebar-tile ${selectedAttachments.length > 0 ? 'is-active' : ''}`}
                  onClick={() => {
                    if (selectedAttachments.length > 0 || linkUrl) {
                      clearAllAttachments();
                      setLinkUrl('');
                      setShowLinkInput(false);
                    } else {
                      refresh({ silent: false });
                    }
                  }}
                >
                  <span className="mu-chat-sidebar-tile-ico">
                    {selectedAttachments.length > 0 || linkUrl ? (
                      <X size={16} />
                    ) : (
                      <RefreshCw size={16} />
                    )}
                  </span>
                  <span className="mu-chat-sidebar-tile-label">
                    {selectedAttachments.length > 0 || linkUrl ? 'Clear Draft' : 'Sync Chat'}
                  </span>
                  <span className="mu-chat-sidebar-tile-sub">
                    {selectedAttachments.length > 0
                      ? `${selectedAttachments.length} attached`
                      : 'Refresh live'}
                  </span>
                </button>
              )}
            </div>

            <div className="mu-caption-tools-bar is-sidebar" role="group" aria-label="Caption formatting">
              <button
                type="button"
                className={`mu-caption-bold-btn ${isCaptionBold ? 'is-active' : ''}`}
                onClick={() => setIsCaptionBold((v) => !v)}
                aria-pressed={isCaptionBold}
                title="Make caption or title bold"
              >
                <Bold size={13} />
                <span>Bold</span>
              </button>

              <div className="mu-caption-pos-group" role="group" aria-label="Caption placement">
                {[
                  { id: 'bottom', label: 'Bottom' },
                  { id: 'top', label: 'Top Title' },
                  { id: 'both', label: 'Both' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`mu-caption-pos-btn ${captionPosition === opt.id ? 'is-active' : ''}`}
                    onClick={() => setCaptionPosition(opt.id)}
                    aria-pressed={captionPosition === opt.id}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {actor?.role === 'chief_admin' && departments.length > 0 && (
              <div className="mu-chat-sidebar-dept-box">
                <label htmlFor="mu-sidebar-dept-target">Target Department</label>
                <select
                  id="mu-sidebar-dept-target"
                  className="mu-select"
                  value={targetDept}
                  onChange={(e) => setTargetDept(e.target.value)}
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

            {showLinkInput && (
              <div className="mu-chat-sidebar-link-box">
                <Link2 size={15} className="mu-feed-link-bar-icon" />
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
                  <X size={14} />
                </button>
              </div>
            )}

            {selectedAttachments.length > 0 && (
              <div className="mu-chat-sidebar-draft-tray">
                <div className="mu-feed-attach-tray-head">
                  <span className="mu-feed-attach-tray-count">
                    {selectedAttachments.length} Selected
                  </span>
                  <button
                    type="button"
                    className="mu-feed-attach-clear-all"
                    onClick={clearAllAttachments}
                  >
                    Clear All
                  </button>
                </div>
                <div className="mu-chat-sidebar-draft-list">
                  {selectedAttachments.map((att) => (
                    <div key={`sb-${att.id}`} className="mu-feed-attach-preview">
                      {att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.file?.name || 'Attachment'}
                          className="mu-feed-attach-thumb"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="mu-feed-attach-file-icon">
                          <Paperclip size={15} />
                        </span>
                      )}
                      <div className="mu-feed-attach-info">
                        <strong>{att.file?.name || 'Attachment'}</strong>
                        <span>
                          {att.preparing
                            ? 'Preparing...'
                            : `${Math.max(1, Math.round((att.file?.size || 0) / 1024))} KB`}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="mu-feed-attach-clear"
                        onClick={() => removeAttachment(att.id)}
                        aria-label={`Remove ${att.file?.name || 'attachment'}`}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="mu-chat-sidebar-section is-grow">
            <div className="mu-chat-sidebar-head">
              <span className="mu-chat-sidebar-title">Shared Media &amp; Files</span>
              <span className="mu-chat-sidebar-pill">{channelResources.all.length}</span>
            </div>
            {renderDesktopResourceVault()}
          </div>
        </aside>
      );
    }

    return (
      <aside className="mu-chat-desktop-sidebar" aria-label="Channel Files and Photos Sidebar">
        <div className="mu-chat-sidebar-section is-grow">
          <div className="mu-chat-sidebar-head">
            <span className="mu-chat-sidebar-title">Shared Media &amp; Files</span>
            <span className="mu-chat-sidebar-pill">{channelResources.all.length}</span>
          </div>
          {renderDesktopResourceVault()}
        </div>
      </aside>
    );
  };

  const renderWhatsAppPillComposer = () => (
    <form className="mu-wa-pill-dock" onSubmit={handleSendMessage}>
      {actor?.role === 'chief_admin' && departments.length > 0 && (
        <div className="mu-wa-dock-dept-row mu-mobile-only-tool">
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
        <div className="mu-feed-attach-tray mu-mobile-only-tool">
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
        <div className="mu-feed-link-bar mu-mobile-only-tool">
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

      {(showCaptionTools ||
        selectedAttachments.length > 0 ||
        showLinkInput ||
        linkUrl.trim() ||
        captionPosition !== 'bottom' ||
        isCaptionBold) && (
        <div className="mu-caption-tools-bar mu-mobile-only-tool" role="group" aria-label="Caption style">
          <button
            type="button"
            className={`mu-caption-bold-btn ${isCaptionBold ? 'is-active' : ''}`}
            onClick={() => setIsCaptionBold((v) => !v)}
            aria-pressed={isCaptionBold}
          >
            <Bold size={13} />
            <span>Bold</span>
          </button>

          <div className="mu-caption-pos-group" role="group" aria-label="Caption position">
            {[
              { id: 'bottom', label: 'Bottom' },
              { id: 'top', label: 'Top Title' },
              { id: 'both', label: 'Both' },
            ].map((opt) => (
              <button
                key={`mob-${opt.id}`}
                type="button"
                className={`mu-caption-pos-btn ${captionPosition === opt.id ? 'is-active' : ''}`}
                onClick={() => setCaptionPosition(opt.id)}
                aria-pressed={captionPosition === opt.id}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {captionPosition === 'both' && (
        <div className="mu-top-title-input-row">
          <Type size={15} className="mu-top-title-input-ico" />
          <input
            type="text"
            className="mu-top-title-input"
            placeholder="Top title above photo, file, or link (optional)..."
            value={topTitle}
            onChange={(e) => setTopTitle(e.target.value)}
            maxLength={300}
            aria-label="Top title above attachment or link"
          />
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
              captionPosition === 'top'
                ? 'Write title above photo/file/link...'
                : captionPosition === 'both'
                  ? 'Write bottom caption...'
                  : selectedAttachments.length > 0 || showLinkInput || linkUrl.trim()
                    ? 'Write caption below photo/file/link (optional)...'
                    : isEmergencyMsg
                      ? `Urgent message for ${targetDept || activeDeptCode || 'campus'}...`
                      : 'Send message'
            }
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
            aria-label={
              captionPosition === 'top'
                ? 'Write top title'
                : selectedAttachments.length > 0
                  ? 'Write caption'
                  : 'Type message'
            }
          />

          <div className="mu-wa-pill-inline-tools mu-mobile-only-tool">
            <button
              type="button"
              className={`mu-wa-inline-ico-btn ${showCaptionTools || isCaptionBold || captionPosition !== 'bottom' ? 'is-active' : ''}`}
              title="Caption Bold & Top/Bottom Style"
              aria-label="Caption style"
              onClick={() => setShowCaptionTools((v) => !v)}
            >
              <Type size={16} />
            </button>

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

                    <div className="mu-banner-menu-divider mu-mobile-only-tool" />
                    <div className="mu-banner-menu-label mu-mobile-only-tool">
                      Media, Files &amp; Links
                    </div>
                    <div className="mu-banner-menu-vault-grid mu-mobile-only-tool">
                      {[
                        { id: 'files', label: 'Files', count: channelResources.files.length, Icon: FileText },
                        { id: 'images', label: 'Images', count: channelResources.images.length, Icon: ImageIcon },
                        { id: 'links', label: 'Links', count: channelResources.links.length, Icon: Link2 },
                        { id: 'all', label: 'All', count: channelResources.all.length, Icon: Layers },
                      ].map((tab) => {
                        const TabIcon = tab.Icon;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="menuitem"
                            className="mu-banner-menu-vault-btn"
                            onClick={() => {
                              setBannerMenuOpen(false);
                              setDesktopResourceTab(tab.id);
                              setFilterChatByResource(false);
                              setMobileResourceSheetOpen(true);
                            }}
                          >
                            <TabIcon size={14} />
                            <span>{tab.label}</span>
                            <small>{tab.count}</small>
                          </button>
                        );
                      })}
                    </div>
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

      {/* STAFF DEDICATED CHAT VIEW: Desktop Sidebar + Full-Screen WhatsApp Layout */}
      {isStaffChatMode && (
        <div className="mu-wa-desktop-frame">
          {renderDesktopSidebar()}
          <div className="mu-wa-shell">
            {renderActiveNoticesStrip()}
            {renderMessageStream()}
            {canPost && renderWhatsAppPillComposer()}
          </div>
        </div>
      )}

      {/* STUDENT VIEW-ONLY WHATSAPP-STYLE CHANNEL (Desktop Sidebar + Read-Only Stream) */}
      {isStudentFeedMode && (
        <div className="mu-wa-desktop-frame">
          {renderDesktopSidebar()}
          <div className="mu-wa-shell is-student-readonly">
            {renderActiveNoticesStrip()}
            {renderMessageStream()}

            <div className="mu-feed-readonly-strip is-bottom">
              <span>Only teachers &amp; admins can send messages</span>
            </div>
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

      {/* Mobile / Compact Channel Resources Sheet (Files, Images, Links, All) */}
      {mobileResourceSheetOpen &&
        (typeof document !== 'undefined'
          ? createPortal(
              <div
                className="mu-resource-sheet-backdrop"
                role="dialog"
                aria-modal="true"
                aria-label="Channel Media, Files and Links"
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    setMobileResourceSheetOpen(false);
                  }
                }}
              >
                <div className="mu-resource-sheet">
                  <div className="mu-more-sheet-handle" />
                  <div className="mu-resource-sheet-head">
                    <div>
                      <span className="mu-more-sheet-kicker">{activeDeptCode || 'Campus'} Channel</span>
                      <h3 className="mu-more-sheet-title">Shared Media, Files &amp; Links</h3>
                    </div>
                    <button
                      type="button"
                      className="mu-more-sheet-close"
                      onClick={() => setMobileResourceSheetOpen(false)}
                      aria-label="Close shared items"
                    >
                      <X size={17} />
                    </button>
                  </div>

                  <div className="mu-resource-sheet-body">
                    {renderDesktopResourceVault()}
                  </div>
                </div>
              </div>,
              document.body
            )
          : null)}

      {/* Full-Page File / PDF / Image Slider Viewer Overlay (Portal to body for zero-gap true fullscreen) */}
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
                        {viewerItem.kind === 'image' && channelImageGallery.length > 1 && (
                          <span className="mu-viewer-gallery-count">
                            {(viewerItem.galleryIndex >= 0 ? viewerItem.galleryIndex : 0) + 1} /{' '}
                            {channelImageGallery.length}
                          </span>
                        )}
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

                  <div
                    className="mu-viewer-body"
                    onTouchStart={(e) => {
                      if (e.touches?.[0]) {
                        viewerTouchStartXRef.current = e.touches[0].clientX;
                      }
                    }}
                    onTouchEnd={(e) => {
                      if (
                        viewerTouchStartXRef.current == null ||
                        viewerItem.kind !== 'image' ||
                        channelImageGallery.length <= 1
                      ) {
                        viewerTouchStartXRef.current = null;
                        return;
                      }
                      const endX = e.changedTouches?.[0]?.clientX;
                      if (typeof endX === 'number') {
                        const dx = endX - viewerTouchStartXRef.current;
                        if (Math.abs(dx) >= 45) {
                          navigateViewerGallery(dx < 0 ? 1 : -1);
                        }
                      }
                      viewerTouchStartXRef.current = null;
                    }}
                  >
                    {viewerItem.kind === 'image' && channelImageGallery.length > 1 && (
                      <>
                        <button
                          type="button"
                          className="mu-viewer-nav-btn is-prev"
                          onClick={() => navigateViewerGallery(-1)}
                          aria-label="Previous image"
                          title="Previous image"
                        >
                          <ChevronLeft size={24} />
                        </button>
                        <button
                          type="button"
                          className="mu-viewer-nav-btn is-next"
                          onClick={() => navigateViewerGallery(1)}
                          aria-label="Next image"
                          title="Next image"
                        >
                          <ChevronRight size={24} />
                        </button>
                      </>
                    )}

                    <UniversalFileViewer
                      src={viewerItem.src}
                      name={viewerItem.name}
                      kind={viewerItem.kind}
                      ext={viewerItem.ext}
                      downloading={viewerDownloading}
                      onDownload={handleViewerDownload}
                    />

                    {viewerItem.kind === 'image' &&
                      (viewerItem.topCaption || viewerItem.bottomCaption) && (
                        <div className="mu-viewer-gallery-caption">
                          {viewerItem.topCaption && (
                            <div className={viewerItem.boldTop ? 'is-bold' : ''}>
                              {viewerItem.topCaption}
                            </div>
                          )}
                          {viewerItem.bottomCaption && (
                            <div className={viewerItem.boldBottom ? 'is-bold' : ''}>
                              {viewerItem.bottomCaption}
                            </div>
                          )}
                        </div>
                      )}

                    {viewerItem.kind === 'image' && channelImageGallery.length > 1 && (
                      <div className="mu-viewer-filmstrip" aria-label="Channel images">
                        {channelImageGallery.map((galImg, idx) => (
                          <button
                            key={galImg.key || `film-${idx}`}
                            type="button"
                            className={`mu-viewer-filmstrip-thumb ${
                              idx === viewerItem.galleryIndex ? 'is-active' : ''
                            }`}
                            onClick={() =>
                              openFileOverlay({
                                src: galImg.src,
                                msgId: galImg.msgId,
                                name: galImg.name,
                                kind: 'image',
                                ext: galImg.ext,
                              })
                            }
                            aria-label={`View image ${idx + 1} of ${channelImageGallery.length}`}
                          >
                            <img
                              src={galImg.localPreviewUrl || galImg.src}
                              alt={galImg.name || `Photo ${idx + 1}`}
                              referrerPolicy="no-referrer"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>,
              document.body
            )
          : null)}
    </div>
  );
}
