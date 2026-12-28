import React, { useEffect, useState } from 'react';
import { Clock, Megaphone } from 'lucide-react';

function formatRemaining(ms) {
  if (ms <= 0) return null;
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (days > 0) return `${days}d ${hours}h ${mins}m ${secs}s`;
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
  return `${mins}m ${secs}s`;
}

export default function NoticeBanner({ notices = [] }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!notices.length) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [notices.length]);

  const activeNotices = (notices || []).filter(
    (n) => new Date(n.expires_at).getTime() > now
  );

  if (activeNotices.length === 0) return null;

  return (
    <section
      aria-label="Official University Notices"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
        marginBottom: '1.25rem',
      }}
    >
      {activeNotices.map((notice) => {
        const remaining = formatRemaining(
          new Date(notice.expires_at).getTime() - now
        );
        return (
          <div
            key={notice.id}
            style={{
              background:
                'linear-gradient(135deg, #fdf2f8 0%, #fae8ff 100%)',
              border: '1.5px solid var(--border-strong)',
              borderLeft: '5px solid var(--rose-600)',
              borderRadius: '14px',
              padding: '0.9rem 1.15rem',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.6rem',
                flexWrap: 'wrap',
                marginBottom: '0.35rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  fontWeight: 700,
                  color: 'var(--magenta-800)',
                  fontSize: '0.96rem',
                }}
              >
                <Megaphone size={17} style={{ color: 'var(--rose-600)' }} />
                <span>{notice.title}</span>
              </div>

              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                <span className="mu-badge">
                  {notice.audience === 'teachers_only'
                    ? 'Faculty / Staff Only'
                    : 'Students & Faculty'}
                </span>
                {remaining && (
                  <span
                    className="mu-badge"
                    style={{
                      background: '#fff1f2',
                      color: '#9f1239',
                      borderColor: '#fecdd3',
                      gap: '0.3rem',
                    }}
                  >
                    <Clock size={12} />
                    {remaining} left
                  </span>
                )}
              </div>
            </div>

            <p
              style={{
                margin: 0,
                fontSize: '0.88rem',
                color: 'var(--text-main)',
              }}
            >
              {notice.message}
            </p>
          </div>
        );
      })}
    </section>
  );
}
