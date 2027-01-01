import React, { useEffect, useState } from 'react';
import { UserCircle2 } from 'lucide-react';
import { buildFileProxyUrl, resolveFastMediaUrl } from '../utils/fileDownload.js';

function getInitials(name = '') {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'MU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export default function StaffAvatar({
  src,
  name = '',
  fallbackIcon: FallbackIcon = null,
  iconSize = 17,
  iconStrokeWidth = 2,
  showInitials = false,
  className = '',
  imgClassName = '',
  alt = '',
}) {
  const [stage, setStage] = useState('primary'); // 'primary' | 'proxy' | 'fallback'

  useEffect(() => {
    setStage('primary');
  }, [src]);

  const trimmedSrc = String(src || '').trim();
  const cachedObjectUrl = trimmedSrc ? resolveFastMediaUrl(trimmedSrc) : '';
  const proxyFallbackUrl = trimmedSrc
    ? buildFileProxyUrl(trimmedSrc, { includeToken: true })
    : '';

  const activeSrc =
    stage === 'primary'
      ? cachedObjectUrl || trimmedSrc
      : stage === 'proxy'
        ? proxyFallbackUrl
        : '';

  if (activeSrc && stage !== 'fallback') {
    return (
      <img
        src={activeSrc}
        alt={alt || (name ? `${name} profile photo` : 'Faculty profile photo')}
        className={`mu-staff-avatar-img ${className} ${imgClassName}`.trim()}
        referrerPolicy="no-referrer"
        decoding="async"
        onError={() => {
          if (
            stage === 'primary' &&
            proxyFallbackUrl &&
            proxyFallbackUrl !== activeSrc
          ) {
            setStage('proxy');
          } else {
            setStage('fallback');
          }
        }}
      />
    );
  }

  if (FallbackIcon) {
    return <FallbackIcon size={iconSize} strokeWidth={iconStrokeWidth} />;
  }

  if (showInitials && name) {
    return <span className="mu-staff-avatar-initials">{getInitials(name)}</span>;
  }

  return <UserCircle2 size={iconSize} strokeWidth={iconStrokeWidth} />;
}
