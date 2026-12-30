import React, { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.js';

export default function PWAInstallButton({
  variant = 'header',
  onActionComplete,
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      onActionComplete?.();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const label = isIOS && !isInstallable ? 'Add App' : 'Install App';

  let btnClass = 'mu-pwa-btn';
  if (variant === 'campus') btnClass = 'mu-pwa-btn mu-pwa-btn-campus';
  if (variant === 'menu') btnClass = 'mu-floating-menu-item mu-pwa-menu-item';

  return (
    <>
      <button
        type="button"
        className={btnClass}
        onClick={handleClick}
        aria-label={label}
        title="Install Mewar University Notes Portal App"
      >
        {variant === 'campus' ? (
          <Smartphone size={15} />
        ) : (
          <Download size={15} />
        )}
        <span>{label}</span>
      </button>

      {showIOSGuide && (
        <div
          className="mu-modal-backdrop mu-pwa-ios-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-ios-title"
        >
          <div className="mu-modal mu-pwa-ios-modal">
            <div className="mu-card-header">
              <h3 id="pwa-ios-title" className="mu-card-title">
                <Smartphone size={18} />
                Install Mewar Notes App
              </h3>
              <button
                type="button"
                className="mu-btn mu-btn-secondary mu-btn-sm"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
              >
                <X size={15} />
              </button>
            </div>

            <div className="mu-pwa-ios-steps">
              <div className="mu-pwa-ios-step">
                <Share size={17} style={{ flexShrink: 0, color: 'var(--magenta-600)' }} />
                <span>
                  1. Safari toolbar mein neeche <strong>Share</strong> icon par tap karein.
                </span>
              </div>
              <div className="mu-pwa-ios-step">
                <PlusSquare size={17} style={{ flexShrink: 0, color: 'var(--magenta-600)' }} />
                <span>
                  2. Neeche scroll karke <strong>Add to Home Screen</strong> select karein.
                </span>
              </div>
            </div>

            <button
              type="button"
              className="mu-btn mu-btn-primary mu-btn-full"
              onClick={() => {
                setShowIOSGuide(false);
                onActionComplete?.();
              }}
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
