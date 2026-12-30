import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.js';

export default function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div className="mu-pwa-offline-banner" role="status" aria-live="polite">
      <WifiOff size={15} style={{ flexShrink: 0 }} />
      <span>Offline Mode — Cached app view active</span>
    </div>
  );
}
