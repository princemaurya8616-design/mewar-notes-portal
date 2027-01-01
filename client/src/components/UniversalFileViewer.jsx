import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Presentation,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  buildFileProxyUrl,
  classifyFileFormat,
  fetchFileBlob,
  getAttachmentExtension,
  isProxiedStorageUrl,
} from '../utils/fileDownload.js';

function resolveExternalEmbedUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    if (parsed.hostname.includes('drive.google.com')) {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      if (fileMatch?.[1]) {
        return `https://drive.google.com/file/d/${fileMatch[1]}/preview`;
      }
      const idParam = parsed.searchParams.get('id');
      if (idParam) {
        return `https://drive.google.com/file/d/${idParam}/preview`;
      }
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

const ALLOWED_DOCX_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'br',
  'blockquote',
  'pre',
  'code',
  'sup',
  'sub',
  'span',
  'div',
  'a',
  'img',
  'hr',
]);

function isSafeHttpUrl(rawHref) {
  try {
    const parsed = new URL(String(rawHref || '').trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isSafeDataImageUrl(rawSrc) {
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(
    String(rawSrc || '').trim()
  );
}

/**
 * Converts Mammoth HTML output to pure React elements with strict tag/attribute allowlisting
 * so untrusted DOCX files never inject raw HTML or scripts.
 */
function htmlStringToSafeReactNodes(htmlString) {
  if (typeof DOMParser === 'undefined' || !htmlString) return null;
  const doc = new DOMParser().parseFromString(htmlString, 'text/html');

  function convertNode(node, key) {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return null;
    }

    const tag = node.tagName.toLowerCase();
    const children = [];
    let childIdx = 0;
    for (const child of node.childNodes) {
      const converted = convertNode(child, `${key}-${childIdx++}`);
      if (converted !== null && converted !== undefined) {
        children.push(converted);
      }
    }

    if (!ALLOWED_DOCX_TAGS.has(tag)) {
      return <React.Fragment key={key}>{children}</React.Fragment>;
    }

    if (tag === 'br' || tag === 'hr') {
      return React.createElement(tag, { key });
    }

    if (tag === 'a') {
      const href = node.getAttribute('href') || '';
      if (!isSafeHttpUrl(href)) {
        return <span key={key}>{children}</span>;
      }
      return (
        <a key={key} href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      );
    }

    if (tag === 'img') {
      const src = node.getAttribute('src') || '';
      if (!isSafeDataImageUrl(src)) {
        return null;
      }
      return (
        <img
          key={key}
          src={src}
          alt={node.getAttribute('alt') || 'Document image'}
          className="mu-viewer-docx-img"
        />
      );
    }

    const props = { key };
    if (tag === 'td' || tag === 'th') {
      const colSpan = Number(node.getAttribute('colspan') || 0);
      const rowSpan = Number(node.getAttribute('rowspan') || 0);
      if (colSpan > 1 && colSpan <= 20) props.colSpan = colSpan;
      if (rowSpan > 1 && rowSpan <= 20) props.rowSpan = rowSpan;
    }

    return React.createElement(tag, props, children);
  }

  return Array.from(doc.body.childNodes).map((n, idx) => convertNode(n, `n-${idx}`));
}

function formatBytesLabel(bytes) {
  const num = Number(bytes || 0);
  if (!num || num < 0) return '0 B';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function PdfCanvasPage({ pageProxy, zoomScale, containerWidth, pageNumber }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask = null;

    async function renderPage() {
      const canvas = canvasRef.current;
      if (!canvas || !pageProxy) return;

      const baseViewport = pageProxy.getViewport({ scale: 1 });
      const targetWidth = Math.max(260, Math.min(containerWidth - 20, 1080));
      const fitScale = targetWidth / baseViewport.width;
      const effectiveScale = fitScale * zoomScale;
      const viewport = pageProxy.getViewport({ scale: effectiveScale });
      const outputScale = Math.min(window.devicePixelRatio || 1, 2.2);

      canvas.width = Math.floor(viewport.width * outputScale);
      canvas.height = Math.floor(viewport.height * outputScale);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const transform =
        outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;

      renderTask = pageProxy.render({
        canvasContext: ctx,
        viewport,
        transform,
      });

      try {
        await renderTask.promise;
      } catch (err) {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          console.error('PDF page render error:', err);
        }
      }
    }

    renderPage();

    return () => {
      cancelled = true;
      try {
        renderTask?.cancel?.();
      } catch {
        // Ignore cancellation error
      }
    };
  }, [pageProxy, zoomScale, containerWidth]);

  return (
    <div className="mu-viewer-pdf-page-wrap">
      <div className="mu-viewer-pdf-page-num">Page {pageNumber}</div>
      <canvas ref={canvasRef} className="mu-viewer-pdf-canvas" />
    </div>
  );
}

export default function UniversalFileViewer({
  src,
  name,
  kind = 'file',
  ext,
  downloading = false,
  onDownload,
}) {
  const normalizedExt = useMemo(
    () => (ext || getAttachmentExtension(name, src)).toUpperCase(),
    [ext, name, src]
  );
  const formatType = useMemo(
    () => classifyFileFormat(normalizedExt, kind),
    [normalizedExt, kind]
  );

  const stageRef = useRef(null);
  const [stageWidth, setStageWidth] = useState(() =>
    typeof window !== 'undefined' ? Math.min(window.innerWidth, 960) : 720
  );
  const [zoom, setZoom] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [imageObjectUrl, setImageObjectUrl] = useState('');
  const [pdfPages, setPdfPages] = useState([]);
  const [docxNodes, setDocxNodes] = useState(null);
  const [sheets, setSheets] = useState([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [pptxSlides, setPptxSlides] = useState([]);
  const [textContent, setTextContent] = useState('');
  const [zipEntries, setZipEntries] = useState([]);
  const [externalEmbedUrl, setExternalEmbedUrl] = useState('');
  const [copiedText, setCopiedText] = useState(false);

  const mediaUrl = useMemo(
    () =>
      buildFileProxyUrl(src, {
        name: name || 'media',
        download: false,
        includeToken: true,
      }),
    [src, name]
  );

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const obs = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect?.width;
      if (width && width > 120) {
        setStageWidth(width);
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [formatType]);

  useEffect(() => {
    let cancelled = false;
    let createdObjectUrl = '';
    let loadedPdfDoc = null;

    setZoom(1);
    setError('');
    setImageObjectUrl('');
    setPdfPages([]);
    setDocxNodes(null);
    setSheets([]);
    setActiveSheetIdx(0);
    setPptxSlides([]);
    setTextContent('');
    setZipEntries([]);
    setExternalEmbedUrl('');

    if (!src) {
      setLoading(false);
      setError('Attachment URL is missing.');
      return undefined;
    }

    const embedUrl = !isProxiedStorageUrl(src) ? resolveExternalEmbedUrl(src) : '';
    if (
      embedUrl &&
      embedUrl.includes('drive.google.com/') &&
      embedUrl.endsWith('/preview')
    ) {
      setExternalEmbedUrl(embedUrl);
      setLoading(false);
      return undefined;
    }

    if (
      formatType === 'video' ||
      formatType === 'audio' ||
      formatType === 'legacy_office'
    ) {
      setLoading(false);
      return undefined;
    }

    if (formatType === 'other') {
      if (embedUrl) {
        setExternalEmbedUrl(embedUrl);
      }
      setLoading(false);
      return undefined;
    }

    async function loadAndRender() {
      setLoading(true);
      try {
        if (formatType === 'image') {
          if (src.startsWith('blob:') || src.startsWith('data:')) {
            if (!cancelled) {
              setImageObjectUrl(src);
              setLoading(false);
            }
            return;
          }
          try {
            const blob = await fetchFileBlob(src, name);
            if (cancelled) return;
            createdObjectUrl = URL.createObjectURL(blob);
            setImageObjectUrl(createdObjectUrl);
          } catch {
            if (!cancelled) {
              setImageObjectUrl(src);
            }
          }
          if (!cancelled) setLoading(false);
          return;
        }

        const blob = await fetchFileBlob(src, name);
        if (cancelled) return;

        if (formatType === 'pdf') {
          const buffer = await blob.arrayBuffer();
          if (cancelled) return;
          const pdfjsLib = await import('pdfjs-dist');
          pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
          const loadingTask = pdfjsLib.getDocument({
            data: new Uint8Array(buffer),
          });
          loadedPdfDoc = await loadingTask.promise;
          if (cancelled) {
            await loadedPdfDoc.destroy?.();
            return;
          }
          const pages = [];
          const total = loadedPdfDoc.numPages;
          for (let i = 1; i <= total; i++) {
            const page = await loadedPdfDoc.getPage(i);
            pages.push(page);
          }
          if (!cancelled) {
            setPdfPages(pages);
            setLoading(false);
          }
          return;
        }

        if (formatType === 'docx') {
          const arrayBuffer = await blob.arrayBuffer();
          if (cancelled) return;
          const mammothMod = await import('mammoth/mammoth.browser.min.js');
          const mammoth = mammothMod.default || mammothMod;
          const result = await mammoth.convertToHtml({ arrayBuffer });
          if (cancelled) return;
          const nodes = htmlStringToSafeReactNodes(result?.value || '');
          setDocxNodes(nodes);
          setLoading(false);
          return;
        }

        if (formatType === 'spreadsheet') {
          const arrayBuffer = await blob.arrayBuffer();
          if (cancelled) return;
          const XLSX = await import('xlsx');
          const workbook = XLSX.read(arrayBuffer, { type: 'array' });
          const parsedSheets = workbook.SheetNames.map((sheetName) => {
            const sheet = workbook.Sheets[sheetName];
            const rows = XLSX.utils.sheet_to_json(sheet, {
              header: 1,
              defval: '',
            });
            return {
              name: sheetName,
              rows: Array.isArray(rows) ? rows.slice(0, 600) : [],
            };
          });
          if (!cancelled) {
            setSheets(parsedSheets);
            setLoading(false);
          }
          return;
        }

        if (formatType === 'pptx') {
          const arrayBuffer = await blob.arrayBuffer();
          if (cancelled) return;
          const JSZipMod = await import('jszip');
          const JSZip = JSZipMod.default || JSZipMod;
          const zip = await JSZip.loadAsync(arrayBuffer);
          const slidePaths = Object.keys(zip.files)
            .filter((p) => /^ppt\/slides\/slide\d+\.xml$/i.test(p))
            .sort((a, b) => {
              const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
              const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
              return na - nb;
            });

          const slides = [];
          const parser = new DOMParser();
          for (const slidePath of slidePaths) {
            const xml = await zip.files[slidePath].async('string');
            const xmlDoc = parser.parseFromString(xml, 'application/xml');
            const paragraphs = Array.from(xmlDoc.getElementsByTagName('a:p'))
              .map((pNode) =>
                Array.from(pNode.getElementsByTagName('a:t'))
                  .map((tNode) => tNode.textContent || '')
                  .join('')
                  .trim()
              )
              .filter(Boolean);
            slides.push({
              number: slides.length + 1,
              lines: paragraphs,
            });
          }
          if (!cancelled) {
            setPptxSlides(slides);
            setLoading(false);
          }
          return;
        }

        if (formatType === 'zip') {
          const arrayBuffer = await blob.arrayBuffer();
          if (cancelled) return;
          const JSZipMod = await import('jszip');
          const JSZip = JSZipMod.default || JSZipMod;
          const zip = await JSZip.loadAsync(arrayBuffer);
          const entries = Object.values(zip.files)
            .filter((entry) => !entry.dir)
            .map((entry) => ({
              name: entry.name,
              size: entry._data?.uncompressedSize || 0,
            }))
            .slice(0, 400);
          if (!cancelled) {
            setZipEntries(entries);
            setLoading(false);
          }
          return;
        }

        if (formatType === 'text') {
          let text = await blob.text();
          if (normalizedExt === 'JSON') {
            try {
              text = JSON.stringify(JSON.parse(text), null, 2);
            } catch {
              // Show raw JSON if malformed
            }
          }
          if (!cancelled) {
            setTextContent(text);
            setLoading(false);
          }
        }
      } catch (err) {
        if (!cancelled) {
          const fallbackEmbed = !isProxiedStorageUrl(src)
            ? resolveExternalEmbedUrl(src)
            : '';
          if (fallbackEmbed) {
            setExternalEmbedUrl(fallbackEmbed);
            setLoading(false);
            return;
          }
          setError(
            err?.message ||
              'Preview could not be rendered on this device. You can download the file directly.'
          );
          setLoading(false);
        }
      }
    }

    loadAndRender();

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        try {
          URL.revokeObjectURL(createdObjectUrl);
        } catch {
          // Ignore cleanup
        }
      }
      if (loadedPdfDoc) {
        loadedPdfDoc.destroy?.().catch?.(() => {});
      }
    };
  }, [src, name, formatType, normalizedExt]);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(textContent);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (loading) {
    return (
      <div className="mu-viewer-loading">
        <Loader2 size={28} className="mu-spin" />
        <p>Opening {normalizedExt} file inside Mewar Notes...</p>
      </div>
    );
  }

  if (externalEmbedUrl) {
    return (
      <div className="mu-viewer-stage-wrap" ref={stageRef}>
        <iframe
          title={name || 'Document Preview'}
          src={externalEmbedUrl}
          className="mu-viewer-frame"
          allow="fullscreen"
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mu-viewer-fallback">
        <span className="mu-viewer-fallback-icon">
          <FileText size={30} />
        </span>
        <h4>{name || 'Attached Document'}</h4>
        <p>{error}</p>
        {onDownload && (
          <div className="mu-viewer-fallback-actions">
            <button
              type="button"
              className="mu-btn mu-btn-primary"
              onClick={onDownload}
              disabled={downloading}
            >
              <Download size={16} />
              <span>{downloading ? 'Downloading...' : 'Download File'}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  if (formatType === 'image') {
    return (
      <div className="mu-viewer-stage-wrap" ref={stageRef}>
        <div className="mu-viewer-subbar">
          <span className="mu-viewer-subbar-info">Image Preview</span>
          <div className="mu-viewer-zoom-group">
            <button
              type="button"
              className="mu-viewer-zoom-btn"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut size={15} />
            </button>
            <span className="mu-viewer-zoom-val">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="mu-viewer-zoom-btn"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn size={15} />
            </button>
            {zoom !== 1 && (
              <button
                type="button"
                className="mu-viewer-zoom-btn"
                onClick={() => setZoom(1)}
                title="Reset zoom"
                aria-label="Reset zoom"
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>
        </div>
        <div className="mu-viewer-image-stage">
          <img
            src={imageObjectUrl || src}
            alt={name || 'Image attachment'}
            className="mu-viewer-img"
            style={
              zoom === 1
                ? undefined
                : {
                    transform: `scale(${zoom})`,
                    transformOrigin: 'center center',
                  }
            }
            referrerPolicy="no-referrer"
          />
        </div>
      </div>
    );
  }

  if (formatType === 'pdf') {
    return (
      <div className="mu-viewer-stage-wrap" ref={stageRef}>
        <div className="mu-viewer-subbar">
          <span className="mu-viewer-subbar-info">
            <FileText size={14} />
            <span>
              {pdfPages.length} {pdfPages.length === 1 ? 'Page' : 'Pages'}
            </span>
          </span>
          <div className="mu-viewer-zoom-group">
            <button
              type="button"
              className="mu-viewer-zoom-btn"
              onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(2))))}
              aria-label="Zoom out PDF"
            >
              <ZoomOut size={15} />
            </button>
            <span className="mu-viewer-zoom-val">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="mu-viewer-zoom-btn"
              onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.2).toFixed(2))))}
              aria-label="Zoom in PDF"
            >
              <ZoomIn size={15} />
            </button>
            {zoom !== 1 && (
              <button
                type="button"
                className="mu-viewer-zoom-btn"
                onClick={() => setZoom(1)}
                aria-label="Reset PDF zoom"
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>
        </div>
        <div className="mu-viewer-pdf-scroll">
          {pdfPages.map((pageProxy, idx) => (
            <PdfCanvasPage
              key={`pdf-p-${idx + 1}`}
              pageProxy={pageProxy}
              pageNumber={idx + 1}
              zoomScale={zoom}
              containerWidth={stageWidth}
            />
          ))}
        </div>
      </div>
    );
  }

  if (formatType === 'docx') {
    return (
      <div className="mu-viewer-stage-wrap" ref={stageRef}>
        <div className="mu-viewer-subbar">
          <span className="mu-viewer-subbar-info">
            <FileText size={14} />
            <span>Word Document (.docx)</span>
          </span>
        </div>
        <div className="mu-viewer-doc-scroll">
          <article className="mu-viewer-docx-paper">
            {docxNodes && docxNodes.length > 0 ? (
              docxNodes
            ) : (
              <p className="mu-viewer-empty-note">No readable text found in this document.</p>
            )}
          </article>
        </div>
      </div>
    );
  }

  if (formatType === 'spreadsheet') {
    const currentSheet = sheets[activeSheetIdx] || { name: 'Sheet', rows: [] };
    return (
      <div className="mu-viewer-stage-wrap" ref={stageRef}>
        <div className="mu-viewer-subbar">
          <span className="mu-viewer-subbar-info">
            <FileSpreadsheet size={14} />
            <span>{currentSheet.rows.length} rows</span>
          </span>
          {sheets.length > 1 && (
            <div className="mu-viewer-sheet-tabs">
              {sheets.map((s, idx) => (
                <button
                  key={`${s.name}-${idx}`}
                  type="button"
                  className={`mu-viewer-sheet-tab ${
                    idx === activeSheetIdx ? 'is-active' : ''
                  }`}
                  onClick={() => setActiveSheetIdx(idx)}
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="mu-viewer-sheet-scroll">
          {currentSheet.rows.length === 0 ? (
            <div className="mu-viewer-empty-note">This sheet is empty.</div>
          ) : (
            <table className="mu-viewer-sheet-table">
              <tbody>
                {currentSheet.rows.map((row, rIdx) => (
                  <tr key={`r-${rIdx}`} className={rIdx === 0 ? 'is-head-row' : ''}>
                    <th className="mu-viewer-sheet-rownum">{rIdx + 1}</th>
                    {(Array.isArray(row) ? row : []).map((cell, cIdx) => (
                      <td key={`c-${rIdx}-${cIdx}`}>{String(cell ?? '')}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  if (formatType === 'pptx') {
    return (
      <div className="mu-viewer-stage-wrap" ref={stageRef}>
        <div className="mu-viewer-subbar">
          <span className="mu-viewer-subbar-info">
            <Presentation size={14} />
            <span>
              {pptxSlides.length} {pptxSlides.length === 1 ? 'Slide' : 'Slides'}
            </span>
          </span>
        </div>
        <div className="mu-viewer-slides-scroll">
          {pptxSlides.length === 0 ? (
            <div className="mu-viewer-empty-note">
              No slide text detected. Tap Download to save the presentation file.
            </div>
          ) : (
            pptxSlides.map((slide) => (
              <section key={`slide-${slide.number}`} className="mu-viewer-slide-card">
                <header className="mu-viewer-slide-head">
                  <Layers size={13} />
                  <span>
                    Slide {slide.number} of {pptxSlides.length}
                  </span>
                </header>
                <div className="mu-viewer-slide-body">
                  {slide.lines.length === 0 ? (
                    <p className="mu-viewer-slide-muted">(Visual / diagram slide)</p>
                  ) : (
                    slide.lines.map((line, lIdx) => (
                      <p
                        key={`sl-${slide.number}-${lIdx}`}
                        className={lIdx === 0 ? 'is-slide-title' : ''}
                      >
                        {line}
                      </p>
                    ))
                  )}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    );
  }

  if (formatType === 'zip') {
    return (
      <div className="mu-viewer-stage-wrap" ref={stageRef}>
        <div className="mu-viewer-subbar">
          <span className="mu-viewer-subbar-info">
            <FileArchive size={14} />
            <span>{zipEntries.length} files inside archive</span>
          </span>
        </div>
        <div className="mu-viewer-doc-scroll">
          <div className="mu-viewer-zip-list">
            {zipEntries.map((entry, idx) => (
              <div key={`${entry.name}-${idx}`} className="mu-viewer-zip-row">
                <span className="mu-viewer-zip-name">{entry.name}</span>
                <span className="mu-viewer-zip-size">{formatBytesLabel(entry.size)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (formatType === 'text') {
    return (
      <div className="mu-viewer-stage-wrap" ref={stageRef}>
        <div className="mu-viewer-subbar">
          <span className="mu-viewer-subbar-info">
            <FileText size={14} />
            <span>{normalizedExt} Viewer</span>
          </span>
          <button
            type="button"
            className="mu-viewer-zoom-btn is-labeled"
            onClick={handleCopyText}
          >
            {copiedText ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedText ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
        <div className="mu-viewer-doc-scroll">
          <pre className="mu-viewer-text-pre">{textContent || '(Empty file)'}</pre>
        </div>
      </div>
    );
  }

  if (formatType === 'video') {
    return (
      <div className="mu-viewer-media-stage">
        <video
          src={mediaUrl}
          controls
          playsInline
          preload="metadata"
          className="mu-viewer-video"
        />
      </div>
    );
  }

  if (formatType === 'audio') {
    return (
      <div className="mu-viewer-fallback">
        <span className="mu-viewer-fallback-icon">
          <FileText size={30} />
        </span>
        <h4>{name || 'Audio Attachment'}</h4>
        <audio src={mediaUrl} controls preload="metadata" className="mu-viewer-audio" />
      </div>
    );
  }

  return (
    <div className="mu-viewer-fallback">
      <span className="mu-viewer-fallback-icon">
        <FileText size={32} />
      </span>
      <h4>{name || 'Attached File'}</h4>
      <p>
        {normalizedExt} file is ready. Tap Download below to save it directly to your device storage without leaving the app.
      </p>
      {onDownload && (
        <div className="mu-viewer-fallback-actions">
          <button
            type="button"
            className="mu-btn mu-btn-primary"
            onClick={onDownload}
            disabled={downloading}
          >
            <Download size={16} />
            <span>{downloading ? 'Downloading...' : 'Download File'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
