import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCheck,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Megaphone,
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
import { isImageFileLike, prepareFileForUpload } from '../utils/fileUpload.js';
import NoticeBanner from './NoticeBanner.jsx';

const URL_MATCH_REGEX =
  /(?:https?:\/\/|www\.)[^\s<>"']+|(?<![@\w.-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|org|in|edu|net|io|gov|ac\.in|co\.in|gle|be|ly|me|app|dev|ai|info|us|uk)(?:\/[^\s<>"']*)?/gi;

function splitTrailingPunctuation(raw) {
  let clean = raw;
  let trailing = '';
  while (clean.length > 0 && /[.,!?;:)\]]$/.test(clean)) {
    // Keep balanced closing parenthesis if URL contains '(' (e.g. Wikipedia links)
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
          className="mu-wa-inline-link"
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
  if (role === 'teacher') return 'Teacher';
  return 'Faculty';
}

function getRoleColorClass(role) {
  if (role === 'chief_admin') return 'is-chief';
  if (role === 'hod') return 'is-hod';
  return 'is-teacher';
}

function formatBubbleTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getDayKey(iso) {
  if (!iso) return 'unknown';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDateDivider(iso) {
  if (!iso) return 'Recent';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recent';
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

function ChatMediaImage({ remoteUrl, localPreviewUrl, alt, onPreviewClick }) {
  const [displaySrc, setDisplaySrc] = useState(() => localPreviewUrl || remoteUrl);

  useEffect(() => {
    if (!remoteUrl || remoteUrl.startsWith('blob:')) {
      if (localPreviewUrl) setDisplaySrc(localPreviewUrl);
      return undefined;
    }

    if (!localPreviewUrl) {
      setDisplaySrc(remoteUrl);
      return undefined;
    }

    // Keep displaying localPreviewUrl seamlessly until remoteUrl finishes downloading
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

  return (
    <img
      src={displaySrc || remoteUrl || localPreviewUrl}
      alt={alt || 'Shared photo'}
      className="mu-wa-image"
      referrerPolicy="no-referrer"
      onClick={() =>
        onPreviewClick?.({
          src: remoteUrl && !remoteUrl.startsWith('blob:') ? remoteUrl : displaySrc,
          name: alt || 'Shared photo',
        })
      }
    />
  );
}

function WhatsAppFeedSkeleton() {
  return (
    <div className="mu-wa-skel-list" aria-busy="true" aria-label="Loading messages">
      {[1, 2, 3, 4].map((idx) => (
        <div
          key={idx}
          className={`mu-wa-skel-bubble ${idx % 2 === 0 ? 'is-out' : 'is-in'}`}
        >
          <div className="mu-chat-skel-head">
            <span className="mu-skel-line" style={{ width: 96, height: 11 }} />
            <span className="mu-skel-line" style={{ width: 46, height: 13, borderRadius: 999 }} />
          </div>
          <span
            className="mu-skel-line"
            style={{ width: idx % 2 === 0 ? '76%' : '90%', height: 12 }}
          />
          <span
            className="mu-skel-line"
            style={{ width: idx % 2 === 0 ? '52%' : '64%', height: 12 }}
          />
          {idx === 2 && (
            <div
              className="mu-skel-line"
              style={{ width: 190, height: 92, borderRadius: 10, marginTop: 4 }}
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
  onBack,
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
  } = realtime;

  const [body, setBody] = useState('');
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState('');
  const [preparingFile, setPreparingFile] = useState(false);
  const [isEmergencyMsg, setIsEmergencyMsg] = useState(false);
  const [targetDept, setTargetDept] = useState('');
  const [sending, setSending] = useState(false);
  const [actionError, setActionError] = useState('');
  const [lightboxImage, setLightboxImage] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [chatSearch, setChatSearch] = useState('');
  const [searchingSkeleton, setSearchingSkeleton] = useState(false);
  const [noticesExpanded, setNoticesExpanded] = useState(false);

  // HOD Notice Modal state
  const [noticeModalOpen, setNoticeModalOpen] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');
  const [noticeAudience, setNoticeAudience] = useState('both');
  const [noticeIsEmergency, setNoticeIsEmergency] = useState(false);
  const [noticeHours, setNoticeHours] = useState('24');
  const [publishingNotice, setPublishingNotice] = useState(false);
  const [noticeError, setNoticeError] = useState('');

  const feedRef = useRef(null);
  const imageInputRef = useRef(null);
  const fileInputRef = useRef(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    if (!feedRef.current || chatSearch.trim()) return;
    feedRef.current.scrollTop = feedRef.current.scrollHeight;
  }, [messages.length, chatSearch]);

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
    if (!selectedFile || !isImageFileLike(selectedFile)) {
      setFilePreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(selectedFile);
    setFilePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const activeDeptCode = departmentCode || actor?.departmentCode || '';

  const filteredMessages = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        (m.body || '').toLowerCase().includes(q) ||
        (m.sender_name || '').toLowerCase().includes(q) ||
        (m.attachment_name || '').toLowerCase().includes(q) ||
        (m.link_url || '').toLowerCase().includes(q)
    );
  }, [messages, chatSearch]);

  const filteredNotices = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return notices;
    return notices.filter(
      (n) =>
        (n.title || '').toLowerCase().includes(q) ||
        (n.message || '').toLowerCase().includes(q) ||
        (n.created_by_name || '').toLowerCase().includes(q)
    );
  }, [notices, chatSearch]);

  // Pre-buffer and pre-compress files immediately on selection so Send is instant
  // and Android Chrome content:// URIs never trigger ERR_UPLOAD_FILE_CHANGED
  const handlePickFile = async (rawFile) => {
    if (!rawFile) return;
    setActionError('');
    setSelectedFile(rawFile);
    setPreparingFile(true);
    try {
      const prepared = await prepareFileForUpload(rawFile);
      if (prepared) {
        setSelectedFile(prepared);
      }
    } catch {
      // Keep original file if browser optimization fails
    } finally {
      setPreparingFile(false);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (preparingFile) return;
    setActionError('');

    const payloadBody = body;
    const payloadLink = linkUrl;
    const payloadFile = selectedFile;
    const payloadEmergency = isEmergencyMsg;
    const payloadDept =
      actor?.role === 'chief_admin' && targetDept ? targetDept : null;

    if (!payloadBody.trim() && !payloadLink.trim() && !payloadFile) {
      setActionError('Type a message, attach a photo/file, or add a link.');
      return;
    }

    // Clear inputs immediately for snappy WhatsApp-like feel
    setBody('');
    setLinkUrl('');
    setShowLinkInput(false);
    setSelectedFile(null);
    setIsEmergencyMsg(false);
    setSending(true);

    try {
      await sendMessage({
        body: payloadBody,
        linkUrl: payloadLink,
        file: payloadFile,
        messageType: payloadEmergency ? 'emergency' : 'text',
        departmentCode: payloadDept,
      });
    } catch (err) {
      setActionError(err.message || 'Unable to send message.');
      setBody(payloadBody);
      setLinkUrl(payloadLink);
      if (payloadLink) setShowLinkInput(true);
      setSelectedFile(payloadFile);
      setIsEmergencyMsg(payloadEmergency);
    } finally {
      setSending(false);
    }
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
    setPublishingNotice(true);
    try {
      const res = await apiRequest('/hod/notices', {
        method: 'POST',
        body: JSON.stringify({
          title: noticeTitle,
          message: noticeMsg,
          audience: noticeAudience,
          isEmergency: noticeIsEmergency,
          durationHours: Number(noticeHours),
        }),
      });
      if (res?.notice) {
        mergeNotice(res.notice);
      }
      setNoticeTitle('');
      setNoticeMsg('');
      setNoticeIsEmergency(false);
      setNoticeAudience('both');
      setNoticeModalOpen(false);
      onNoticesChanged?.();
    } catch (err) {
      setNoticeError(err.message || 'Failed to publish department notice.');
    } finally {
      setPublishingNotice(false);
    }
  };

  const handleDeleteDeptNotice = async (noticeId) => {
    setActionError('');
    try {
      await apiRequest(`/hod/notices/${noticeId}`, { method: 'DELETE' });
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

  const channelTitle = departmentName
    ? `${departmentName} (${activeDeptCode})`
    : activeDeptCode
      ? `${activeDeptCode} Department Channel`
      : 'Mewar University Official Channel';

  const channelSubtitle = canPost
    ? 'Official announcements, photos, files & links'
    : 'Official faculty & HOD announcements (View-only)';

  const hasEmergencyNotice = filteredNotices.some((n) => n.is_emergency);

  return (
    <div className={`mu-chat-board ${fullScreen ? 'is-fullscreen' : ''}`}>
      {!fullScreen && filteredNotices.length > 0 && (
        <NoticeBanner
          notices={filteredNotices}
          onDeleteNotice={canDraftDepartmentNotice ? handleDeleteDeptNotice : undefined}
          canDeletePredicate={(n) =>
            Boolean(n.department_code && n.department_code === activeDeptCode)
          }
        />
      )}

      <section
        className={`mu-wa-shell ${fullScreen ? 'is-fullscreen' : ''}`}
        aria-label="Department Official Channel"
      >
        {/* Top Bar */}
        <header className="mu-wa-topbar">
          <div className="mu-wa-topbar-left">
            {onBack && (
              <button
                type="button"
                className="mu-wa-icon-btn mu-wa-back-btn"
                onClick={onBack}
                aria-label="Back to notes"
                title="Back"
              >
                <ArrowLeft size={19} />
              </button>
            )}
            <div className="mu-wa-avatar" aria-hidden="true">
              {activeDeptCode ? <Building2 size={19} /> : <Megaphone size={19} />}
            </div>
            <div className="mu-wa-channel-meta">
              <h3 className="mu-wa-channel-title">{channelTitle}</h3>
              <div className="mu-wa-channel-sub">
                <span>{channelSubtitle}</span>
              </div>
            </div>
          </div>

          <div className="mu-wa-topbar-actions">

            <button
              type="button"
              className={`mu-wa-icon-btn ${searchOpen ? 'active' : ''}`}
              aria-label="Search messages"
              title="Search messages & links"
              onClick={() => {
                setSearchOpen((prev) => {
                  const next = !prev;
                  if (!next) setChatSearch('');
                  if (next) setTimeout(() => searchInputRef.current?.focus(), 40);
                  return next;
                });
              }}
            >
              <Search size={18} />
            </button>

            <button
              type="button"
              className="mu-wa-icon-btn"
              onClick={() => refresh({ silent: false })}
              aria-label="Refresh chat"
              title="Refresh messages"
            >
              <RefreshCw size={17} />
            </button>

            {canDraftDepartmentNotice && (
              <button
                type="button"
                className="mu-wa-notice-btn"
                onClick={() => {
                  setNoticeError('');
                  setNoticeModalOpen(true);
                }}
              >
                <Megaphone size={14} />
                <span>Notice</span>
              </button>
            )}
          </div>
        </header>

        {/* Expandable WhatsApp Search Strip */}
        {searchOpen && (
          <div className="mu-wa-search-strip">
            <div className="mu-wa-search-inner">
              <Search size={15} className="mu-wa-search-icon" />
              <input
                ref={searchInputRef}
                type="search"
                className="mu-wa-search-input"
                placeholder="Search messages, files, senders, or links..."
                value={chatSearch}
                onChange={(e) => setChatSearch(e.target.value)}
                aria-label="Search chat messages"
              />
              {chatSearch && (
                <button
                  type="button"
                  className="mu-wa-search-clear"
                  aria-label="Clear search"
                  onClick={() => {
                    setChatSearch('');
                    searchInputRef.current?.focus();
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        )}

        {(error || actionError) && (
          <div className="mu-wa-error-bar" role="alert">
            <AlertCircle size={16} />
            <span>{actionError || error}</span>
            <button
              type="button"
              className="mu-wa-error-close"
              onClick={() => setActionError('')}
              aria-label="Dismiss error"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {fullScreen && filteredNotices.length > 0 && (
          <div className="mu-wa-notice-bar-wrap">
            <button
              type="button"
              className={`mu-wa-notice-toggle ${
                hasEmergencyNotice ? 'is-emergency' : ''
              }`}
              onClick={() => setNoticesExpanded((v) => !v)}
              aria-expanded={noticesExpanded}
            >
              {hasEmergencyNotice ? (
                <AlertTriangle size={14} />
              ) : (
                <Megaphone size={14} />
              )}
              <span>
                {filteredNotices.length} Active Notice
                {filteredNotices.length > 1 ? 's' : ''}
                {filteredNotices[0]?.title ? ` • ${filteredNotices[0].title}` : ''}
              </span>
              <span className="mu-wa-notice-toggle-cta">
                {noticesExpanded ? 'Hide' : 'View'}
              </span>
            </button>

            {noticesExpanded && (
              <div className="mu-wa-notice-drawer">
                <NoticeBanner
                  notices={filteredNotices}
                  onDeleteNotice={
                    canDraftDepartmentNotice ? handleDeleteDeptNotice : undefined
                  }
                  canDeletePredicate={(n) =>
                    Boolean(
                      n.department_code && n.department_code === activeDeptCode
                    )
                  }
                />
              </div>
            )}
          </div>
        )}

        {/* Channel Message Canvas */}
        <div className="mu-wa-wallpaper" ref={feedRef}>
          {(loading && messages.length === 0) || searchingSkeleton ? (
            <WhatsAppFeedSkeleton />
          ) : filteredMessages.length === 0 ? (
            <div className="mu-wa-empty-pill">
              <Megaphone size={22} strokeWidth={1.8} />
              <h4>
                {chatSearch.trim()
                  ? `No messages matching "${chatSearch.trim()}"`
                  : 'No messages in this channel yet'}
              </h4>
              <p>
                {chatSearch.trim()
                  ? 'Try a different keyword or clear search.'
                  : canPost
                    ? 'Send a text update, paste any link, or share a photo or file below.'
                    : 'Announcements, study photos, files, and links from your Teachers & HOD will appear here live.'}
              </p>
            </div>
          ) : (
            filteredMessages.map((msg, idx) => {
              const prevMsg = idx > 0 ? filteredMessages[idx - 1] : null;
              const showDateDivider =
                !prevMsg ||
                getDayKey(prevMsg.created_at) !== getDayKey(msg.created_at);

              const isOwn =
                actor?.userType === 'staff' && msg.sender_staff_id === actor.id;
              const isEmergency = msg.message_type === 'emergency';
              const safeAttachment = toSafeAttachmentHref(msg.attachment_url);
              const safeExplicitLink = normalizeHttpUrl(msg.link_url);
              const autoDetectedLink = !safeExplicitLink
                ? extractFirstUrlFromText(msg.body)
                : null;
              const previewLink = safeExplicitLink || autoDetectedLink;
              const hasBody = Boolean(String(msg.body || '').trim());
              const isImageOnly =
                Boolean(safeAttachment && msg.attachment_kind === 'image') &&
                !hasBody &&
                !previewLink;

              return (
                <React.Fragment key={msg._clientKey || msg.id}>
                  {showDateDivider && (
                    <div className="mu-wa-date-row">
                      <span className="mu-wa-date-chip">
                        {formatDateDivider(msg.created_at)}
                      </span>
                    </div>
                  )}

                  <article
                    className={`mu-wa-bubble ${isOwn ? 'is-out' : 'is-in'} ${
                      isEmergency ? 'is-emergency' : ''
                    } ${msg._optimistic ? 'is-sending' : ''}`}
                  >
                    {/* Sender Header Row */}
                    <div className="mu-wa-bubble-head">
                      <div className="mu-wa-sender-wrap">
                        <span
                          className={`mu-wa-sender-name ${getRoleColorClass(
                            msg.sender_role
                          )}`}
                        >
                          {isOwn ? 'You' : msg.sender_name || 'Faculty'}
                        </span>
                        <span
                          className={`mu-wa-role-tag ${getRoleColorClass(
                            msg.sender_role
                          )}`}
                        >
                          {getRoleLabel(msg.sender_role)}
                        </span>
                        {msg.department_code && (
                          <span className="mu-wa-dept-tag">
                            {msg.department_code}
                          </span>
                        )}
                        {isEmergency && (
                          <span className="mu-wa-emergency-tag">
                            <AlertTriangle size={11} />
                            EMERGENCY
                          </span>
                        )}
                      </div>

                      {canDeleteMessage(msg) && (
                        <button
                          type="button"
                          className="mu-wa-del-btn"
                          onClick={() => handleDeleteMsg(msg.id)}
                          title="Delete message"
                          aria-label="Delete message"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>

                    {/* Photo Attachment */}
                    {safeAttachment && msg.attachment_kind === 'image' && (
                      <div className="mu-wa-media-wrap">
                        <ChatMediaImage
                          remoteUrl={safeAttachment}
                          localPreviewUrl={msg._localPreviewUrl}
                          alt={msg.attachment_name || 'Shared photo'}
                          onPreviewClick={setLightboxImage}
                        />
                        {isImageOnly && (
                          <div className="mu-wa-media-time-overlay">
                            <span>
                              {msg._optimistic
                                ? 'Sending'
                                : formatBubbleTime(msg.created_at)}
                            </span>
                            {isOwn &&
                              (msg._optimistic ? (
                                <Clock size={12} />
                              ) : (
                                <CheckCheck size={14} className="mu-wa-tick-read" />
                              ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Non-Image File Card */}
                    {safeAttachment && msg.attachment_kind !== 'image' && (
                      <a
                        href={safeAttachment}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={msg.attachment_name || undefined}
                        className="mu-wa-doc-card"
                      >
                        <span className="mu-wa-doc-icon">
                          <FileText size={18} />
                        </span>
                        <span className="mu-wa-doc-meta">
                          <strong className="mu-wa-doc-name">
                            {msg.attachment_name || 'Attached Document'}
                          </strong>
                          <small>Tap to open or download</small>
                        </span>
                        <Download size={16} />
                      </a>
                    )}

                    {/* Message Text with Auto-Detected Clickable Links */}
                    {hasBody && (
                      <p className="mu-wa-body">
                        {renderMessageBodyWithLinks(msg.body)}
                      </p>
                    )}

                    {/* Auto-Detected or Explicit Link Preview Card */}
                    {previewLink && (
                      <a
                        href={previewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mu-wa-link-card"
                      >
                        <span className="mu-wa-link-icon">
                          <Link2 size={15} />
                        </span>
                        <span className="mu-wa-link-meta">
                          <strong>{getHostnameLabel(previewLink)}</strong>
                          <span>{previewLink}</span>
                        </span>
                        <ExternalLink size={14} />
                      </a>
                    )}

                    {/* WhatsApp Timestamp + Delivery Ticks Footer */}
                    {!isImageOnly && (
                      <div className="mu-wa-bubble-foot">
                        <span className="mu-wa-time">
                          {msg._optimistic
                            ? 'Sending...'
                            : formatBubbleTime(msg.created_at)}
                        </span>
                        {isOwn &&
                          (msg._optimistic ? (
                            <Clock size={12} className="mu-wa-tick-pending" />
                          ) : (
                            <CheckCheck size={14} className="mu-wa-tick-read" />
                          ))}
                      </div>
                    )}
                  </article>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Sticky WhatsApp Composer Bar */}
        {canPost ? (
          <form className="mu-wa-composer" onSubmit={handleSendMessage}>
            {selectedFile && (
              <div className="mu-wa-attach-preview">
                {filePreviewUrl ? (
                  <img
                    src={filePreviewUrl}
                    alt={selectedFile.name}
                    className="mu-wa-attach-thumb"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="mu-wa-attach-file-icon">
                    <Paperclip size={15} />
                  </span>
                )}
                <div className="mu-wa-attach-info">
                  <strong>{selectedFile.name}</strong>
                  <span>
                    {preparingFile
                      ? 'Optimizing for fast send...'
                      : `${Math.max(1, Math.round(selectedFile.size / 1024))} KB • Ready`}
                  </span>
                </div>
                <button
                  type="button"
                  className="mu-wa-attach-clear"
                  onClick={() => setSelectedFile(null)}
                  aria-label="Remove attachment"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            {showLinkInput && (
              <div className="mu-wa-link-bar">
                <Link2 size={15} />
                <input
                  type="url"
                  className="mu-input"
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

            {actor?.role === 'chief_admin' && departments.length > 0 && (
              <div className="mu-wa-dept-target-row">
                <select
                  className="mu-select mu-wa-dept-select"
                  value={targetDept}
                  onChange={(e) => setTargetDept(e.target.value)}
                  aria-label="Target Department"
                >
                  <option value="">
                    Broadcast: All University Departments
                  </option>
                  {departments.map((d) => (
                    <option key={d.code} value={d.code}>
                      Send to: {d.code} — {d.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="mu-wa-composer-row">
              <div className="mu-wa-input-pill">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePickFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="mu-wa-tool-btn"
                  title="Send Image / Photo"
                  aria-label="Send Image"
                  onClick={() => imageInputRef.current?.click()}
                >
                  <ImageIcon size={19} />
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="*/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handlePickFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="mu-wa-tool-btn"
                  title="Attach Document (PDF, DOCX, PPTX, ZIP...)"
                  aria-label="Attach File"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Paperclip size={18} />
                </button>

                <button
                  type="button"
                  className={`mu-wa-tool-btn ${showLinkInput ? 'is-active' : ''}`}
                  title="Add External Link"
                  aria-label="Add Link"
                  onClick={() => setShowLinkInput((v) => !v)}
                >
                  <Link2 size={18} />
                </button>

                {canSendEmergency && (
                  <button
                    type="button"
                    className={`mu-wa-tool-btn ${
                      isEmergencyMsg ? 'is-emergency' : ''
                    }`}
                    title="Toggle Emergency Alert"
                    aria-label="Toggle Emergency Alert"
                    onClick={() => setIsEmergencyMsg((v) => !v)}
                  >
                    <AlertTriangle size={18} />
                  </button>
                )}

                <input
                  type="text"
                  className="mu-wa-text-input"
                  placeholder={
                    isEmergencyMsg
                      ? `Type EMERGENCY alert for ${
                          targetDept || activeDeptCode || 'campus'
                        }...`
                      : `Message ${
                          targetDept || activeDeptCode || 'all departments'
                        } (links auto-detect)...`
                  }
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  maxLength={2000}
                />
              </div>

              <button
                type="submit"
                className={`mu-wa-send-btn ${isEmergencyMsg ? 'is-emergency' : ''}`}
                disabled={sending || preparingFile}
                aria-label="Send message"
                title={preparingFile ? 'Preparing attachment...' : 'Send'}
              >
                <Send size={19} />
              </button>
            </div>
          </form>
        ) : (
          <div className="mu-wa-readonly-bar">
            <ShieldCheck size={17} />
            <span>
              Official updates, photos, study files & links from your Teachers &
              HOD (Read-only)
            </span>
          </div>
        )}
      </section>

      {/* HOD Department Notice Modal */}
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
                Draft {activeDeptCode} Department Notice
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
              <div className="mu-field">
                <span className="mu-label">Notice Priority Type</span>
                <div className="mu-notice-type-grid">
                  <button
                    type="button"
                    className={`mu-type-pill ${
                      !noticeIsEmergency ? 'active' : ''
                    }`}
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

              <div className="mu-grid-2" style={{ gap: '0.75rem' }}>
                <div className="mu-field">
                  <label className="mu-label" htmlFor="hod-notice-audience">
                    Target Audience ({activeDeptCode} Only)
                  </label>
                  <select
                    id="hod-notice-audience"
                    className="mu-select"
                    value={noticeAudience}
                    onChange={(e) => setNoticeAudience(e.target.value)}
                  >
                    <option value="both">
                      Both Teachers & Students ({activeDeptCode})
                    </option>
                    <option value="teachers_only">
                      Department Teachers Only ({activeDeptCode})
                    </option>
                  </select>
                </div>

                <div className="mu-field">
                  <label className="mu-label" htmlFor="hod-notice-duration">
                    Visible Timer Duration
                  </label>
                  <select
                    id="hod-notice-duration"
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
                <label className="mu-label" htmlFor="hod-notice-title">
                  Notice Title
                </label>
                <input
                  id="hod-notice-title"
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
                <label className="mu-label" htmlFor="hod-notice-msg">
                  Notice Message
                </label>
                <textarea
                  id="hod-notice-msg"
                  rows={3}
                  className="mu-textarea"
                  placeholder={`Write official ${activeDeptCode} department announcement...`}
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
                    ? `Publish Emergency Alert (${activeDeptCode})`
                    : `Publish Department Notice (${activeDeptCode})`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen WhatsApp-Style Image Lightbox Modal */}
      {lightboxImage && (
        <div
          className="mu-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="mu-modal mu-image-lightbox"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mu-card-header">
              <h3 className="mu-card-title">{lightboxImage.name}</h3>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <a
                  href={lightboxImage.src}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={lightboxImage.name || 'image'}
                  className="mu-btn mu-btn-primary mu-btn-sm"
                >
                  <Download size={14} />
                  Download
                </a>
                <button
                  type="button"
                  className="mu-btn mu-btn-secondary mu-btn-sm"
                  onClick={() => setLightboxImage(null)}
                >
                  <X size={15} />
                  Close
                </button>
              </div>
            </div>
            <img
              src={lightboxImage.src}
              alt={lightboxImage.name}
              className="mu-lightbox-img"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      )}
    </div>
  );
}
