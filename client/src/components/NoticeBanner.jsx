import React, { useEffect, useState } from 'react';
import { AlertTriangle, Clock, Megaphone, Trash2 } from 'lucide-react';

function formatRemaining(ms) {
  if (ms <= 0) return null;
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const pad = (val) => String(val).padStart(2, '0');
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(mins)}m`;
  if (hours > 0) return `${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
  return `${pad(mins)}m ${pad(secs)}s`;
}

export default function NoticeBanner({
  notices = [],
  onDeleteNotice,
  canDeletePredicate,
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!notices.length) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [notices.length]);

  const activeNotices = (notices || [])
    .filter((n) => new Date(n.expires_at).getTime() > now)
    .sort((a, b) => {
      if (Boolean(b.is_emergency) !== Boolean(a.is_emergency)) {
        return b.is_emergency ? 1 : -1;
      }
      return (
        new Date(b.created_at || 0).getTime() -
        new Date(a.created_at || 0).getTime()
      );
    });

  if (activeNotices.length === 0) return null;

  return (
    <section
      className="mu-notice-stack"
      aria-label="Official Department and University Notices"
    >
      {activeNotices.map((notice) => {
        const remaining = formatRemaining(
          new Date(notice.expires_at).getTime() - now
        );
        const isEmergency = Boolean(notice.is_emergency);
        const showDelete =
          typeof onDeleteNotice === 'function' &&
          (!canDeletePredicate || canDeletePredicate(notice));

        return (
          <div
            key={notice.id}
            className={`mu-notice-card ${isEmergency ? 'is-emergency' : ''}`}
          >
            <div className="mu-notice-top">
              <div className="mu-notice-title-wrap">
                {isEmergency ? (
                  <AlertTriangle size={18} className="mu-notice-icon-emergency" />
                ) : (
                  <Megaphone size={17} className="mu-notice-icon-normal" />
                )}
                <span className="mu-notice-title">{notice.title}</span>
              </div>

              <div className="mu-notice-badges">
                {isEmergency && (
                  <span className="mu-badge mu-badge-emergency">EMERGENCY</span>
                )}
                <span className="mu-badge">
                  {notice.department_code
                    ? `Dept • ${notice.department_code}`
                    : 'Campus-Wide'}
                </span>
                <span className="mu-badge">
                  {notice.audience === 'teachers_only'
                    ? 'Teachers Only'
                    : 'Teachers & Students'}
                </span>
                {remaining && (
                  <span className="mu-badge mu-badge-timer">
                    <Clock size={12} />
                    {remaining} left
                  </span>
                )}
                {showDelete && (
                  <button
                    type="button"
                    className="mu-btn mu-btn-danger mu-btn-sm"
                    onClick={() => onDeleteNotice(notice.id)}
                    aria-label={`Delete notice ${notice.title}`}
                    title="Delete Notice"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>

            <p className="mu-notice-body">{notice.message}</p>

            {notice.created_by_name && (
              <div className="mu-notice-author">
                Issued by {notice.created_by_name}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
