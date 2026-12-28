import React, { useState } from 'react';
import { Download, FileText, Maximize2, Minimize2, X } from 'lucide-react';
import FormattedNoteBody from './FormattedNoteBody.jsx';

function getFileExtension(url) {
  if (!url) return '';
  try {
    const pathname = new URL(url).pathname;
    const dot = pathname.lastIndexOf('.');
    return dot >= 0 ? pathname.slice(dot).toLowerCase() : '';
  } catch {
    return '';
  }
}

export default function NoteViewerModal({ note, onClose }) {
  const [downloading, setDownloading] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  if (!note) return null;

  const url = note.resource_url || '';
  const ext = getFileExtension(url);
  const isPdf = ext === '.pdf';
  const isImage = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext);
  const isOffice = ['.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx'].includes(
    ext
  );

  const viewerHeight = isFullscreen ? 'calc(100vh - 165px)' : '62vh';

  const handleDownload = async () => {
    if (!url) return;
    setDownloading(true);
    try {
      const resp = await fetch(url);
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      const safeTitle = (note.title || 'mewar-note')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 50);
      a.download = `${safeTitle}${ext || ''}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      const a = document.createElement('a');
      a.href = url;
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className={`mu-modal-backdrop ${
        isFullscreen ? 'mu-modal-backdrop-full' : ''
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="note-viewer-title"
    >
      <div
        className={`mu-modal ${
          isFullscreen ? 'mu-modal-fullscreen' : 'mu-modal-wide'
        }`}
      >
        <div className="mu-card-header">
          <div style={{ minWidth: 0, flex: '1 1 220px' }}>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
              <span className="mu-badge">{note.subject_name}</span>
              {note.course_filter && (
                <span className="mu-badge">{note.course_filter}</span>
              )}
              {note.semester && (
                <span className="mu-badge">{note.semester}</span>
              )}
              {note.unit_label && (
                <span className="mu-badge">{note.unit_label}</span>
              )}
            </div>
            <h3
              id="note-viewer-title"
              className="mu-card-title"
              style={{ marginTop: '0.4rem' }}
            >
              <FileText size={18} style={{ flexShrink: 0 }} />
              <span>{note.title}</span>
            </h3>
            {note.uploaded_by_name && (
              <div
                style={{
                  fontSize: '0.8rem',
                  color: 'var(--text-muted)',
                  marginTop: '0.18rem',
                }}
              >
                Faculty: <strong>{note.uploaded_by_name}</strong>
              </div>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              gap: '0.4rem',
              flexWrap: 'wrap',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              className="mu-btn mu-btn-secondary mu-btn-sm"
              onClick={() => setIsFullscreen((prev) => !prev)}
              title={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 size={14} />
                  Exit Full
                </>
              ) : (
                <>
                  <Maximize2 size={14} />
                  Full Screen
                </>
              )}
            </button>
            {url && (
              <button
                type="button"
                className="mu-btn mu-btn-primary mu-btn-sm"
                onClick={handleDownload}
                disabled={downloading}
              >
                <Download size={14} />
                {downloading ? 'Downloading...' : 'Download'}
              </button>
            )}
            <button
              type="button"
              className="mu-btn mu-btn-secondary mu-btn-sm"
              onClick={onClose}
              aria-label="Close viewer"
            >
              <X size={15} />
              Close
            </button>
          </div>
        </div>

        {note.summary && (
          <p
            style={{
              color: 'var(--text-muted)',
              marginTop: 0,
              fontSize: '0.9rem',
            }}
          >
            {note.summary}
          </p>
        )}

        {note.content_markdown && (
          <div style={{ marginBottom: url ? '1rem' : 0 }}>
            <FormattedNoteBody content={note.content_markdown} />
          </div>
        )}

        {url && (
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: '12px',
              overflow: 'hidden',
              background: '#ffffff',
            }}
          >
            {isPdf && (
              <iframe
                title={note.title}
                src={`${url}#toolbar=1`}
                style={{
                  width: '100%',
                  height: viewerHeight,
                  border: 'none',
                  display: 'block',
                }}
              />
            )}

            {isImage && (
              <div style={{ padding: '0.75rem', textAlign: 'center' }}>
                <img
                  src={url}
                  alt={note.title}
                  style={{
                    maxWidth: '100%',
                    maxHeight: viewerHeight,
                    borderRadius: '8px',
                    objectFit: 'contain',
                  }}
                />
              </div>
            )}

            {isOffice && (
              <iframe
                title={note.title}
                src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(
                  url
                )}`}
                style={{
                  width: '100%',
                  height: viewerHeight,
                  border: 'none',
                  display: 'block',
                }}
              />
            )}

            {!isPdf && !isImage && !isOffice && (
              <iframe
                title={note.title}
                src={url}
                style={{
                  width: '100%',
                  height: viewerHeight,
                  border: 'none',
                  display: 'block',
                }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
