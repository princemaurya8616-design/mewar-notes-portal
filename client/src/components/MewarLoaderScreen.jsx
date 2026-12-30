import React from 'react';
import { ShieldCheck } from 'lucide-react';
import UniversityCrest from './UniversityCrest.jsx';

export default function MewarLoaderScreen({
  overlay = false,
  title = 'Aapka data search ho raha hai...',
  subtitle = 'Mewar University database se aapki details check ki ja rahi hain',
}) {
  return (
    <div
      className={`mu-loader-screen ${overlay ? 'is-overlay' : ''}`}
      role="status"
      aria-live="polite"
    >
      {!overlay && (
        <>
          <div className="mu-campus-bg" aria-hidden="true">
            <picture>
              <source media="(max-width: 960px)" srcSet="/campus-twilight-mobile.jpg" />
              <img
                src="/campus-twilight-desktop.jpg"
                alt=""
                className="mu-campus-bg-img"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            </picture>
            <div className="mu-campus-scrim" />
          </div>

          <div className="mu-campus-wave-wrap" aria-hidden="true">
            <svg
              className="mu-campus-wave-svg"
              viewBox="0 0 1440 130"
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient id="muLoaderWavePink" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#ec4899" />
                  <stop offset="48%" stopColor="#a21caf" />
                  <stop offset="100%" stopColor="#d946ef" />
                </linearGradient>
                <linearGradient id="muLoaderWaveWhite" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#fdf4ff" />
                  <stop offset="65%" stopColor="#fce7f3" />
                  <stop offset="100%" stopColor="#ffffff" />
                </linearGradient>
              </defs>
              <path
                d="M0,14 C360,98 860,94 1440,4 L1440,130 L0,130 Z"
                fill="url(#muLoaderWavePink)"
              />
              <path
                d="M0,78 C400,114 880,106 1440,26 L1440,130 L0,130 Z"
                fill="url(#muLoaderWaveWhite)"
              />
            </svg>
          </div>
        </>
      )}

      <div className="mu-loader-card">
        <div className="mu-glass-tab mu-loader-tab">
          <ShieldCheck size={17} />
          <span>Mewar University</span>
        </div>

        <div className="mu-loader-ring-wrap">
          <div className="mu-loader-ring" aria-hidden="true" />
          <div className="mu-loader-crest-box">
            <UniversityCrest size={54} />
          </div>
        </div>

        <h3 className="mu-loader-title">{title}</h3>
        <p className="mu-loader-sub">{subtitle}</p>

        <div className="mu-loader-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>
    </div>
  );
}
