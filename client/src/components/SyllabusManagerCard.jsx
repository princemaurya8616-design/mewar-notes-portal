import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  Download,
  Eye,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useUploadManager } from '../context/UploadContext.jsx';
import { apiRequest } from '../services/api.js';
import {
  prepareFileForUpload,
  uploadFileToStorageDirect,
} from '../utils/fileUpload.js';

const SYLLABUS_YEARS = [
  '1 YEAR',
  '2 YEAR',
  '3 YEAR',
  '4 YEAR',
  '5 YEAR',
  'ALL',
];

function getExtBadge(url) {
  if (!url) return 'FILE';
  try {
    const pathname = new URL(url, window.location.origin).pathname;
    const dot = pathname.lastIndexOf('.');
    return dot >= 0 ? pathname.slice(dot + 1).toUpperCase().slice(0, 6) : 'FILE';
  } catch {
    return 'FILE';
  }
}

export default function SyllabusManagerCard({
  syllabi = [],
  departments = [],
  courseOptions = [],
  defaultDepartmentCode = 'CSE',
  lockDepartment = false,
  currentProfileId = null,
  isHod = false,
  isChiefAdmin = false,
  onUploaded,
  onDeleted,
  onViewSyllabus,
}) {
  const { startUploadTask } = useUploadManager();
  const [departmentCode, setDepartmentCode] = useState(
    defaultDepartmentCode || 'CSE'
  );
  const [courseFilter, setCourseFilter] = useState(courseOptions[0] || 'BCA');
  const [semester, setSemester] = useState('1 YEAR');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [file, setFile] = useState(null);
  const [preparingFile, setPreparingFile] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState({ type: '', text: '' });

  const resolvedDept = (
    lockDepartment
      ? defaultDepartmentCode || departmentCode
      : departmentCode || defaultDepartmentCode
  )
    .trim()
    .toUpperCase();

  const sortedSyllabi = useMemo(
    () =>
      [...syllabi].sort(
        (a, b) =>
          new Date(b.updated_at || b.created_at || 0).getTime() -
          new Date(a.updated_at || a.created_at || 0).getTime()
      ),
    [syllabi]
  );

  // Detect if a syllabus already exists for the currently selected (Dept, Course, Year) slot
  const existingForSelectedSlot = useMemo(() => {
    return (
      sortedSyllabi.find(
        (s) =>
          String(s.department_code || '').toUpperCase() === resolvedDept &&
          String(s.course_filter || '').toUpperCase() ===
            String(courseFilter || '').toUpperCase() &&
          String(s.semester || '').toUpperCase() ===
            String(semester || '').toUpperCase()
      ) || null
    );
  }, [sortedSyllabi, resolvedDept, courseFilter, semester]);

  // If user switches Course/Year/Dept away from replaceTarget, clear replace mode automatically
  useEffect(() => {
    if (
      replaceTarget &&
      (!existingForSelectedSlot || existingForSelectedSlot.id !== replaceTarget.id)
    ) {
      setReplaceTarget(null);
    }
  }, [existingForSelectedSlot, replaceTarget]);

  const isReplacing = Boolean(
    replaceTarget &&
      existingForSelectedSlot &&
      replaceTarget.id === existingForSelectedSlot.id
  );

  const slotBlockedForNewUpload = Boolean(existingForSelectedSlot && !isReplacing);

  const canModifySyllabus = (syl) => {
    if (!syl) return false;
    if (isChiefAdmin || isHod) return true;
    // Any teacher within the same department (or original uploader) can replace
    if (
      String(syl.department_code || '').toUpperCase() ===
      String(defaultDepartmentCode || '').toUpperCase()
    ) {
      return true;
    }
    return Boolean(currentProfileId && syl.uploaded_by === currentProfileId);
  };

  const handlePickFile = async (picked) => {
    if (!picked) {
      setFile(null);
      return;
    }
    setFile(picked);
    if (!title.trim()) {
      setTitle(picked.name.replace(/\.[^.]+$/, ''));
    }
    setPreparingFile(true);
    try {
      const prepared = await prepareFileForUpload(picked);
      if (prepared) setFile(prepared);
    } catch {
      // Keep original handle if buffering fails
    } finally {
      setPreparingFile(false);
    }
  };

  const startReplaceMode = (syl) => {
    if (!lockDepartment && syl.department_code) {
      setDepartmentCode(syl.department_code);
    }
    setCourseFilter(syl.course_filter || 'BCA');
    setSemester(syl.semester || '1 YEAR');
    setTitle(syl.title || '');
    setSummary(syl.summary || '');
    setReplaceTarget(syl);
    setStatusMsg({
      type: 'info',
      text: `Replacing existing syllabus "${syl.title}" (${syl.course_filter} • ${syl.semester}). Select a new file below and click Replace Syllabus.`,
    });
    document
      .getElementById('mu-syllabus-upload-box')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    setStatusMsg({ type: '', text: '' });

    if (slotBlockedForNewUpload) {
      setStatusMsg({
        type: 'error',
        text: `Syllabus for ${courseFilter} (${semester}) is already uploaded by ${
          existingForSelectedSlot.uploaded_by_name || 'faculty'
        }. Click "Replace Existing" to update it.`,
      });
      return;
    }

    if (!file) {
      setStatusMsg({
        type: 'error',
        text: 'Please choose a syllabus file (all file formats supported).',
      });
      return;
    }

    const snapFile = file;
    const snapDept = resolvedDept;
    const snapCourse = courseFilter;
    const snapSem = semester;
    const snapTitle = title.trim() || snapFile.name.replace(/\.[^.]+$/, '');
    const snapSummary = summary.trim();
    const snapReplaceId = isReplacing ? replaceTarget.id : null;

    // Reset form immediately so upload finishes cleanly in background even if user navigates away
    setTitle('');
    setSummary('');
    setFile(null);
    setReplaceTarget(null);
    setUploading(true);

    try {
      const res = await startUploadTask({
        label: snapReplaceId
          ? `Replacing ${snapCourse} (${snapSem}) Syllabus`
          : `Uploading ${snapCourse} (${snapSem}) Syllabus`,
        kind: 'syllabus',
        file: snapFile,
        execute: async ({ preparedFile, onProgress }) => {
          const endpoint = snapReplaceId
            ? `/teacher/syllabus/${snapReplaceId}`
            : '/teacher/syllabus';
          const method = snapReplaceId ? 'PUT' : 'POST';
          const readyFile = preparedFile || snapFile;

          const uploaded = await uploadFileToStorageDirect({
            file: readyFile,
            urlEndpoint: '/teacher/notes/upload-url',
            urlPayload: { departmentCode: snapDept, scope: 'syllabus' },
            onProgress,
          });

          onProgress?.(99);
          return apiRequest(endpoint, {
            method,
            body: JSON.stringify({
              departmentCode: snapDept,
              courseFilter: snapCourse,
              semester: snapSem,
              title: snapTitle,
              summary: snapSummary,
              replace: snapReplaceId ? 'true' : 'false',
              resourceUrl: uploaded.publicUrl,
              fileName: uploaded.fileName || readyFile?.name || snapTitle,
            }),
          });
        },
      });

      setStatusMsg({
        type: 'success',
        text: snapReplaceId
          ? `Replaced syllabus "${res?.syllabus?.title || snapTitle}" for ${snapCourse} (${snapSem}).`
          : `Uploaded syllabus "${res?.syllabus?.title || snapTitle}" for ${snapCourse} (${snapSem}).`,
      });
      if (res?.syllabus) {
        onUploaded?.(res.syllabus);
      }
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err.message || 'Failed to upload syllabus.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (syl) => {
    if (!window.confirm(`Delete syllabus "${syl.title}"?`)) return;
    setStatusMsg({ type: '', text: '' });
    try {
      await apiRequest(`/teacher/syllabus/${syl.id}`, { method: 'DELETE' });
      if (replaceTarget?.id === syl.id) setReplaceTarget(null);
      setStatusMsg({ type: 'success', text: `Removed "${syl.title}".` });
      onDeleted?.(syl.id);
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: err.message || 'Could not delete syllabus.',
      });
    }
  };

  return (
    <section id="mu-syllabus-upload-box" className="mu-card mu-syllabus-box">
      <div className="mu-card-header">
        <div>
          <h3 className="mu-card-title">
            <BookMarked size={18} />
            <span>Course Syllabus ({sortedSyllabi.length})</span>
          </h3>
          <p className="mu-card-subtitle">
            One active syllabus per Course &amp; Year slot. Supports all formats (up to 50 MB) and updates Students live.
          </p>
        </div>
      </div>

      {statusMsg.text && (
        <div
          className={`mu-alert ${
            statusMsg.type === 'error'
              ? 'mu-alert-error'
              : statusMsg.type === 'info'
                ? 'mu-alert-info'
                : 'mu-alert-success'
          }`}
        >
          {statusMsg.type === 'error' ? (
            <AlertCircle size={17} />
          ) : (
            <CheckCircle2 size={17} />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {existingForSelectedSlot && (
        <div className="mu-syllabus-slot-banner">
          <div className="mu-syllabus-slot-info">
            <AlertCircle size={16} />
            <span>
              <strong>
                {courseFilter} ({semester}) • {resolvedDept}
              </strong>{' '}
              already has a syllabus uploaded by{' '}
              <strong>
                {existingForSelectedSlot.uploaded_by_name || 'Faculty'}
              </strong>
              . Duplicate uploads are disabled.
            </span>
          </div>
          {canModifySyllabus(existingForSelectedSlot) && (
            <button
              type="button"
              className={`mu-btn mu-btn-sm ${
                isReplacing ? 'mu-btn-secondary' : 'mu-btn-primary'
              }`}
              onClick={() => {
                if (isReplacing) {
                  setReplaceTarget(null);
                  setTitle('');
                  setSummary('');
                } else {
                  startReplaceMode(existingForSelectedSlot);
                }
              }}
            >
              <RefreshCw size={13} />
              <span>{isReplacing ? 'Cancel Replace' : 'Replace Existing'}</span>
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleUpload} className="mu-syllabus-form">
        <div className="mu-syllabus-grid">
          {!lockDepartment && departments.length > 0 && (
            <div className="mu-field">
              <label className="mu-label" htmlFor="syl-dept">
                Department
              </label>
              <select
                id="syl-dept"
                className="mu-select"
                value={resolvedDept}
                onChange={(e) => setDepartmentCode(e.target.value)}
              >
                {departments.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="mu-field">
            <label className="mu-label" htmlFor="syl-course">
              Course / Program
            </label>
            <select
              id="syl-course"
              className="mu-select"
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
            >
              {courseOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="mu-field">
            <label className="mu-label" htmlFor="syl-year">
              Target Year
            </label>
            <select
              id="syl-year"
              className="mu-select"
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
            >
              {SYLLABUS_YEARS.map((y) => (
                <option key={y} value={y}>
                  {y === 'ALL' ? 'All Years (Full Course)' : y}
                </option>
              ))}
            </select>
          </div>

          <div className="mu-field">
            <label className="mu-label" htmlFor="syl-title">
              Syllabus Title (Optional)
            </label>
            <input
              id="syl-title"
              type="text"
              className="mu-input"
              placeholder="e.g. BCA 1st Year Official Syllabus"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={slotBlockedForNewUpload}
            />
          </div>
        </div>

        <div className="mu-syllabus-upload-row">
          <label
            htmlFor="syl-file-input"
            className={`mu-upload-dropzone mu-syl-dropzone ${
              slotBlockedForNewUpload ? 'is-disabled' : ''
            }`}
          >
            <UploadCloud size={20} style={{ flexShrink: 0 }} />
            <span>
              {slotBlockedForNewUpload
                ? 'Slot locked — Click "Replace Existing" above to update'
                : file
                  ? `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)${
                      preparingFile ? ' • Preparing...' : ''
                    }`
                  : isReplacing
                    ? 'Select Replacement Syllabus File (up to 50 MB)'
                    : 'Select Syllabus File (Any Format Supported — up to 50 MB)'}
            </span>
          </label>
          <input
            id="syl-file-input"
            type="file"
            accept="*/*"
            style={{ display: 'none' }}
            disabled={slotBlockedForNewUpload}
            onChange={(e) => {
              const picked = e.target.files?.[0] || null;
              handlePickFile(picked);
              e.target.value = '';
            }}
          />

          <button
            type="submit"
            className="mu-btn mu-btn-primary mu-syl-submit-btn"
            disabled={uploading || preparingFile || slotBlockedForNewUpload}
          >
            {isReplacing ? <RefreshCw size={16} /> : <UploadCloud size={16} />}
            <span>
              {uploading
                ? 'Uploading...'
                : isReplacing
                  ? 'Replace Syllabus'
                  : slotBlockedForNewUpload
                    ? 'Already Uploaded'
                    : 'Upload Syllabus'}
            </span>
          </button>
        </div>
      </form>

      {sortedSyllabi.length > 0 && (
        <div className="mu-syllabus-list">
          {sortedSyllabi.map((syl) => {
            const canReplace = canModifySyllabus(syl);
            const canRemove =
              isChiefAdmin ||
              isHod ||
              (currentProfileId && syl.uploaded_by === currentProfileId);
            return (
              <div key={syl.id} className="mu-syllabus-item">
                <div className="mu-syllabus-item-info">
                  <div className="mu-syllabus-badges">
                    <span className="mu-badge">{syl.course_filter}</span>
                    <span className="mu-badge">{syl.semester}</span>
                    <span className="mu-badge mu-badge-active">
                      {getExtBadge(syl.resource_url)}
                    </span>
                  </div>
                  <strong>{syl.title}</strong>
                  <span>
                    {syl.department_code} • {syl.uploaded_by_name}
                  </span>
                </div>

                <div className="mu-syllabus-item-actions">
                  <div className="mu-card-action-pair">
                    {onViewSyllabus && (
                      <button
                        type="button"
                        className="mu-btn mu-btn-primary mu-btn-sm"
                        onClick={() => onViewSyllabus(syl)}
                      >
                        <Eye size={13} />
                        <span>View</span>
                      </button>
                    )}
                    {syl.resource_url && (
                      <a
                        href={syl.resource_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        download
                        className="mu-btn mu-btn-secondary mu-btn-sm"
                      >
                        <Download size={13} />
                        <span>Download</span>
                      </a>
                    )}
                  </div>

                  {canReplace && (
                    <button
                      type="button"
                      className="mu-btn mu-btn-secondary mu-btn-sm"
                      onClick={() => startReplaceMode(syl)}
                      title="Replace Syllabus"
                    >
                      <RefreshCw size={13} />
                      <span>Replace</span>
                    </button>
                  )}

                  {canRemove && (
                    <button
                      type="button"
                      className="mu-btn mu-btn-danger mu-btn-sm"
                      onClick={() => handleDelete(syl)}
                      aria-label={`Delete ${syl.title}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
