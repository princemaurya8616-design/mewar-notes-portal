import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Download,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';
import {
  downloadFileDirect,
  getAttachmentExtension,
} from '../utils/fileDownload.js';
import FormattedNoteBody from './FormattedNoteBody.jsx';
import UniversalFileViewer from './UniversalFileViewer.jsx';

export default function NoteViewerModal({ note, onClose }) {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const shellRef = useRef(null);

  useEffect(() => {
    if (!note) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onFsChange = () => {
      const fsEl =
        document.fullscreenElement || document.webkitFullscreenElement || null;
      setIsNativeFullscreen(Boolean(fsEl));
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose?.();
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
  }, [note, onClose]);

  if (!note) return null;

  const url = note.resource_url || '';
  const ext = url ? getAttachmentExtension(note.title, url) : 'NOTE';
  const safeTitle = (note.title || 'mewar-note')
    .replace(/[^a-zA-Z0-9 _.-]/g, '_')
    .trim()
    .slice(0, 70);

  const canNativeFullscreen =
    typeof document !== 'undefined' &&
    Boolean(
      document.fullscreenEnabled ||
        document.webkitFullscreenEnabled ||
        shellRef.current?.requestFullscreen ||
        shellRef.current?.webkitRequestFullscreen
    );

  const handleToggleNativeFullscreen = async () => {
    try {
      const fsEl =
        document.fullscreenElement || document.webkitFullscreenElement || null;
      if (fsEl) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          await document.webkitExitFullscreen();
        }
      } else if (shellRef.current) {
        if (shellRef.current.requestFullscreen) {
          await shellRef.current.requestFullscreen();
        } else if (shellRef.current.webkitRequestFullscreen) {
          await shellRef.current.webkitRequestFullscreen();
        }
      }
    } catch {
      // Edge-to-edge full screen CSS already covers 100vw x 100dvh
    }
  };

  const handleClose = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch?.(() => {});
    }
    onClose?.();
  };

  const handleDownload = async () => {
    if (!url || downloading) return;
    setDownloading(true);
    setDownloadError('');
    try {
      await downloadFileDirect(url, safeTitle || 'mewar-note');
    } catch (err) {
      setDownloadError(err?.message || 'Unable to download file right now.');
    } finally {
      setDownloading(false);
    }
  };

  const modalNode = (
    <div
      className="mu-modal-backdrop mu-modal-backdrop-full mu-viewer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="note-viewer-title"
    >
      <div
        ref={shellRef}
        className="mu-modal mu-modal-fullscreen mu-viewer-shell"
      >
        <header className="mu-viewer-topbar">
          <div className="mu-viewer-title-group">
            <button
              type="button"
              className="mu-page-back-pill mu-viewer-back-btn"
              onClick={handleClose}
              aria-label="Back"
            >
              <ArrowLeft size={16} strokeWidth={2.3} />
            </button>
            <div className="mu-viewer-title-meta">
              <span className="mu-viewer-ext-badge">{ext}</span>
              <div className="mu-viewer-title-stack">
                <h3 id="note-viewer-title" className="mu-viewer-title">
                  {note.title}
                </h3>
                {(note.subject_name || note.semester || note.uploaded_by_name) && (
                  <span className="mu-viewer-subtitle">
                    {[
                      note.subject_name,
                      note.course_filter,
                      note.semester,
                      note.unit_label,
                      note.uploaded_by_name,
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="mu-viewer-actions">
            {canNativeFullscreen && (
              <button
                type="button"
                className="mu-btn mu-btn-secondary mu-btn-sm"
                onClick={handleToggleNativeFullscreen}
                title={isNativeFullscreen ? 'Exit Full Screen' : 'Full Screen'}
                aria-label={isNativeFullscreen ? 'Exit Full Screen' : 'Full Screen'}
              >
                {isNativeFullscreen ? (
                  <Minimize2 size={14} />
                ) : (
                  <Maximize2 size={14} />
                )}
                <span>{isNativeFullscreen ? 'Exit Full' : 'Full Screen'}</span>
              </button>
            )}
            {url && (
              <button
                type="button"
                className="mu-btn mu-btn-primary mu-btn-sm"
                onClick={handleDownload}
                disabled={downloading}
              >
                {downloading ? (
                  <Loader2 size={14} className="mu-spin" />
                ) : (
                  <Download size={14} />
                )}
                <span>{downloading ? 'Saving...' : 'Download'}</span>
              </button>
            )}
            <button
              type="button"
              className="mu-btn mu-btn-secondary mu-btn-sm"
              onClick={handleClose}
              aria-label="Close viewer"
            >
              <X size={15} />
              <span>Close</span>
            </button>
          </div>
        </header>

        {downloadError && (
          <div className="mu-alert mu-alert-error" style={{ margin: '0.5rem 0.75rem 0' }}>
            <span>{downloadError}</span>
          </div>
        )}

        <div className="mu-viewer-body">
          {url ? (
            <>
              {note.content_markdown && (
                <div className="mu-viewer-note-banner">
                  <FormattedNoteBody content={note.content_markdown} />
                </div>
              )}
              <UniversalFileViewer
                src={url}
                name={safeTitle}
                kind="file"
                ext={ext}
                downloading={downloading}
                onDownload={handleDownload}
              />
            </>
          ) : (
            <div className="mu-viewer-doc-scroll">
              <article className="mu-viewer-docx-paper">
                <h2 style={{ marginTop: 0 }}>{note.title}</h2>
                {note.summary && (
                  <p style={{ color: 'var(--text-muted)' }}>{note.summary}</p>
                )}
                {note.content_markdown ? (
                  <FormattedNoteBody content={note.content_markdown} />
                ) : (
                  <div className="mu-viewer-fallback">
                    <span className="mu-viewer-fallback-icon">
                      <FileText size={28} />
                    </span>
                    <p>No file attachment or written content available for this entry.</p>
                  </div>
                )}
              </article>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
}
