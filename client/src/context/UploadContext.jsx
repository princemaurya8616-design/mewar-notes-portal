import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AlertCircle, CheckCircle2, Loader2, UploadCloud, X } from 'lucide-react';
import { prepareFileForUpload } from '../utils/fileUpload.js';

const UploadContext = createContext(null);

export function UploadProvider({ children }) {
  const [tasks, setTasks] = useState([]);
  const dismissTimersRef = useRef(new Map());

  useEffect(() => {
    const timers = dismissTimersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const dismissTask = useCallback((id) => {
    const existingTimer = dismissTimersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      dismissTimersRef.current.delete(id);
    }
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  /**
   * Starts a resilient background upload task that keeps running and saves to DB
   * even if the triggering modal closes or the user navigates to another tab.
   */
  const startUploadTask = useCallback(
    async ({ label = 'Uploading file', kind = 'generic', file = null, execute }) => {
      const id = `upl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      setTasks((prev) => [
        ...prev.slice(-3),
        {
          id,
          label,
          kind,
          progress: 2,
          status: 'uploading',
          error: '',
        },
      ]);

      const updateProgress = (pct) => {
        const clamped = Math.min(99, Math.max(2, Number(pct) || 2));
        setTasks((prev) =>
          prev.map((t) => (t.id === id ? { ...t, progress: clamped } : t))
        );
      };

      try {
        // Pre-clone the File into RAM immediately so Android/iOS handles never drop
        const preparedFile = file ? await prepareFileForUpload(file) : null;
        if (file) updateProgress(10);

        const result = await execute({
          preparedFile,
          onProgress: (pct) => {
            const scaled = file ? 10 + Math.round(pct * 0.9) : pct;
            updateProgress(scaled);
          },
        });

        setTasks((prev) =>
          prev.map((t) =>
            t.id === id ? { ...t, progress: 100, status: 'done' } : t
          )
        );

        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('mu:upload-complete', {
              detail: { id, kind, result },
            })
          );
        }

        const timer = setTimeout(() => {
          dismissTask(id);
        }, 4200);
        dismissTimersRef.current.set(id, timer);

        return result;
      } catch (err) {
        const msg = err?.message || 'Upload failed.';
        setTasks((prev) =>
          prev.map((t) =>
            t.id === id ? { ...t, status: 'error', error: msg } : t
          )
        );
        throw err;
      }
    },
    [dismissTask]
  );

  return (
    <UploadContext.Provider value={{ tasks, startUploadTask, dismissTask }}>
      {children}

      {tasks.length > 0 && (
        <div
          className="mu-upload-toast-stack"
          role="status"
          aria-live="polite"
          aria-label="Upload progress"
        >
          {tasks.map((task) => (
            <div
              key={task.id}
              className={`mu-upload-toast ${
                task.status === 'error'
                  ? 'is-error'
                  : task.status === 'done'
                    ? 'is-done'
                    : 'is-uploading'
              }`}
            >
              <div className="mu-upload-toast-row">
                <span className="mu-upload-toast-icon">
                  {task.status === 'uploading' && (
                    <Loader2 size={16} className="mu-spin" />
                  )}
                  {task.status === 'done' && <CheckCircle2 size={16} />}
                  {task.status === 'error' && <AlertCircle size={16} />}
                </span>

                <div className="mu-upload-toast-meta">
                  <strong>{task.label}</strong>
                  <span>
                    {task.status === 'uploading'
                      ? `Uploading in background... ${task.progress}%`
                      : task.status === 'done'
                        ? 'Saved successfully!'
                        : task.error}
                  </span>
                </div>

                {task.status !== 'uploading' ? (
                  <button
                    type="button"
                    className="mu-upload-toast-close"
                    onClick={() => dismissTask(task.id)}
                    aria-label="Dismiss upload status"
                  >
                    <X size={14} />
                  </button>
                ) : (
                  <span className="mu-upload-toast-pct">
                    <UploadCloud size={12} />
                    {task.progress}%
                  </span>
                )}
              </div>

              {task.status === 'uploading' && (
                <div className="mu-upload-progress-track">
                  <div
                    className="mu-upload-progress-fill"
                    style={{ width: `${task.progress}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </UploadContext.Provider>
  );
}

export function useUploadManager() {
  const ctx = useContext(UploadContext);
  if (!ctx) {
    throw new Error('useUploadManager must be used inside UploadProvider');
  }
  return ctx;
}
