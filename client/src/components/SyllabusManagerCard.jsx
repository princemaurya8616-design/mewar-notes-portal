import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  Download,
  Eye,
  Paperclip,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useUploadManager } from '../context/UploadContext.jsx';
import { apiRequest } from '../services/api.js';
import {
  downloadFileDirect,
  getAttachmentExtension,
} from '../utils/fileDownload.js';
import {
  prepareFileForUpload,
  uploadFileToStorageDirect,
} from '../utils/fileUpload.js';
import StaffAvatar from './StaffAvatar.jsx';

const SYLLABUS_TERMS = [
  { value: '1 SEM', label: 'Semester 1 (1st Year • Sem 1)' },
  { value: '2 SEM', label: 'Semester 2 (1st Year • Sem 2)' },
  { value: '3 SEM', label: 'Semester 3 (2nd Year • Sem 1)' },
  { value: '4 SEM', label: 'Semester 4 (2nd Year • Sem 2)' },
  { value: '5 SEM', label: 'Semester 5 (3rd Year • Sem 1)' },
  { value: '6 SEM', label: 'Semester 6 (3rd Year • Sem 2)' },
  { value: '7 SEM', label: 'Semester 7 (4th Year • Sem 1)' },
  { value: '8 SEM', label: 'Semester 8 (4th Year • Sem 2)' },
  { value: '9 SEM', label: 'Semester 9 (5th Year • Sem 1)' },
  { value: '10 SEM', label: 'Semester 10 (5th Year • Sem 2)' },
  { value: '1 YEAR', label: '1 Year (Both Semesters Combined)' },
  { value: '2 YEAR', label: '2 Year (Both Semesters Combined)' },
  { value: '3 YEAR', label: '3 Year (Both Semesters Combined)' },
  { value: '4 YEAR', label: '4 Year (Both Semesters Combined)' },
  { value: '5 YEAR', label: '5 Year (Both Semesters Combined)' },
  { value: 'ALL', label: 'All Years (Full Course)' },
];

function getExtBadge(url) {
  return getAttachmentExtension('', url);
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
  const [semester, setSemester] = useState('1 SEM');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [files, setFiles] = useState([]);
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

  // Detect syllabi for the currently selected (Dept, Course, Term) slot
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

  useEffect(() => {
    if (
      replaceTarget &&
      (!existingForSelectedSlot ||
        !sortedSyllabi.some((s) => s.id === replaceTarget.id))
    ) {
      setReplaceTarget(null);
    }
  }, [existingForSelectedSlot, replaceTarget, sortedSyllabi]);

  const isReplacing = Boolean(replaceTarget);
  const preparingAny = files.some((item) => item.preparing);

  const canModifySyllabus = (syl) => {
    if (!syl) return false;
    if (isChiefAdmin || isHod) return true;
    if (
      String(syl.department_code || '').toUpperCase() ===
      String(defaultDepartmentCode || '').toUpperCase()
    ) {
      return true;
    }
    return Boolean(currentProfileId && syl.uploaded_by === currentProfileId);
  };

  const handlePickFiles = (pickedList) => {
    const picked = Array.from(pickedList || []).filter(Boolean);
    if (picked.length === 0) return;

    const listToAdd = isReplacing ? [picked[0]] : picked;
    if (!title.trim() && listToAdd.length === 1) {
      setTitle(listToAdd[0].name.replace(/\.[^.]+$/, ''));
    }

    const entries = listToAdd.map((rawFile, idx) => ({
      id: `sylf-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      file: rawFile,
      preparing: true,
    }));

    setFiles((prev) => (isReplacing ? entries : [...prev, ...entries]));

    entries.forEach((entry, idx) => {
      prepareFileForUpload(listToAdd[idx])
        .then((prepared) => {
          setFiles((prev) =>
            prev.map((item) =>
              item.id === entry.id
                ? { ...item, file: prepared || item.file, preparing: false }
                : item
            )
          );
        })
        .catch(() => {
          setFiles((prev) =>
            prev.map((item) =>
              item.id === entry.id ? { ...item, preparing: false } : item
            )
          );
        });
    });
  };

  const startReplaceMode = (syl) => {
    if (!lockDepartment && syl.department_code) {
      setDepartmentCode(syl.department_code);
    }
    setCourseFilter(syl.course_filter || 'BCA');
    setSemester(syl.semester || '1 SEM');
    setTitle(syl.title || '');
    setSummary(syl.summary || '');
    setFiles([]);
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
    if (preparingAny) return;
    setStatusMsg({ type: '', text: '' });

    const snapFiles = files.map((item) => item.file).filter(Boolean);
    if (snapFiles.length === 0) {
      setStatusMsg({
        type: 'error',
        text: 'Please choose at least one syllabus file (all file formats supported).',
      });
      return;
    }

    const snapDept = resolvedDept;
    const snapCourse = courseFilter;
    const snapSem = semester;
    const snapTitleBase = title.trim();
    const snapSummary = summary.trim();
    const snapReplaceId = isReplacing ? replaceTarget.id : null;

    setTitle('');
    setSummary('');
    setFiles([]);
    setReplaceTarget(null);
    setUploading(true);

    try {
      let lastRes = null;
      for (let i = 0; i < snapFiles.length; i += 1) {
        const snapFile = snapFiles[i];
        const fileBase = snapFile.name.replace(/\.[^.]+$/, '');
        const resolvedTitle =
          snapFiles.length > 1
            ? snapTitleBase
              ? `${snapTitleBase} (${i + 1}/${snapFiles.length} - ${fileBase})`
              : fileBase
            : snapTitleBase || fileBase;

        const res = await startUploadTask({
          label: snapReplaceId
            ? `Replacing ${snapCourse} (${snapSem}) Syllabus`
            : snapFiles.length > 1
              ? `Uploading Syllabus (${i + 1}/${snapFiles.length})`
              : `Uploading ${snapCourse} (${snapSem}) Syllabus`,
          kind: 'syllabus',
          file: snapFile,
          execute: async ({ preparedFile, onProgress }) => {
            const endpoint =
              snapReplaceId && i === 0
                ? `/teacher/syllabus/${snapReplaceId}`
                : '/teacher/syllabus';
            const method = snapReplaceId && i === 0 ? 'PUT' : 'POST';
            const readyFile = preparedFile || snapFile;

            const uploaded = await uploadFileToStorageDirect({
              file: readyFile,
              urlEndpoint: '/teacher/notes/upload-url',
              urlPayload: { departmentCode: snapDept, scope: 'syllabus' },
              fallbackEndpoint: '/teacher/notes/upload',
              fallbackFields: { departmentCode: snapDept },
              onProgress,
            });

            onProgress?.(99);
            return apiRequest(endpoint, {
              method,
              body: JSON.stringify({
                departmentCode: snapDept,
                courseFilter: snapCourse,
                semester: snapSem,
                title: resolvedTitle,
                summary: snapSummary,
                replace: snapReplaceId && i === 0 ? 'true' : 'false',
                allowMultiple: 'true',
                resourceUrl: uploaded.publicUrl,
                fileName: uploaded.fileName || readyFile?.name || resolvedTitle,
              }),
            });
          },
        });
        lastRes = res;
        if (res?.syllabus) {
          onUploaded?.(res.syllabus);
        }
      }

      setStatusMsg({
        type: 'success',
        text: snapReplaceId
          ? `Replaced syllabus "${lastRes?.syllabus?.title || snapTitleBase}" for ${snapCourse} (${snapSem}).`
          : snapFiles.length > 1
            ? `Uploaded ${snapFiles.length} syllabus files for ${snapCourse} (${snapSem}).`
            : `Uploaded syllabus "${lastRes?.syllabus?.title || snapTitleBase}" for ${snapCourse} (${snapSem}).`,
      });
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
            Upload Semester-wise (2 semesters per year) or Year-wise syllabus files. Multiple files &amp; all formats supported.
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
              already has a syllabus by{' '}
              <strong>
                {existingForSelectedSlot.uploaded_by_name || 'Faculty'}
              </strong>
              . You can add additional syllabus files or replace the existing one.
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
              Target Semester / Year
            </label>
            <select
              id="syl-year"
              className="mu-select"
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
            >
              {SYLLABUS_TERMS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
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
              placeholder="e.g. BCA Semester 1 Official Syllabus"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
        </div>

        <div className="mu-syllabus-upload-row">
          <label
            htmlFor="syl-file-input"
            className="mu-upload-dropzone mu-syl-dropzone"
          >
            <UploadCloud size={20} style={{ flexShrink: 0 }} />
            <span>
              {files.length > 0
                ? `${files.length} ${files.length === 1 ? 'file' : 'files'} selected — click to add more`
                : isReplacing
                  ? 'Select Replacement Syllabus File (up to 50 MB)'
                  : 'Select One or Multiple Syllabus Files (Any Format Supported)'}
            </span>
          </label>
          <input
            id="syl-file-input"
            type="file"
            accept="*/*"
            multiple={!isReplacing}
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files?.length) handlePickFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            type="submit"
            className="mu-btn mu-btn-primary mu-syl-submit-btn"
            disabled={uploading || preparingAny}
          >
            {isReplacing ? <RefreshCw size={16} /> : <UploadCloud size={16} />}
            <span>
              {uploading
                ? 'Uploading...'
                : isReplacing
                  ? 'Replace Syllabus'
                  : files.length > 1
                    ? `Upload ${files.length} Syllabi`
                    : 'Upload Syllabus'}
            </span>
          </button>
        </div>

        {files.length > 0 && (
          <div className="mu-multi-file-chips">
            {files.map((item) => (
              <div key={item.id} className="mu-multi-file-chip">
                <Paperclip size={13} />
                <span className="mu-multi-file-name">
                  {item.file.name} (
                  {Math.max(1, Math.round((item.file.size || 0) / 1024))} KB
                  {item.preparing ? ' • Preparing...' : ''})
                </span>
                <button
                  type="button"
                  className="mu-multi-file-remove"
                  onClick={() =>
                    setFiles((prev) => prev.filter((f) => f.id !== item.id))
                  }
                  aria-label={`Remove ${item.file.name}`}
                >
                  <X size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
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
                  <span className="mu-syllabus-uploader-row">
                    <span
                      className={`mu-note-sub-avatar ${
                        syl.uploaded_by_avatar_url ? 'has-avatar' : ''
                      }`}
                    >
                      <StaffAvatar
                        src={syl.uploaded_by_avatar_url}
                        name={syl.uploaded_by_name || 'Faculty'}
                        fallbackIcon={BookMarked}
                        iconSize={12}
                      />
                    </span>
                    <span>
                      {syl.department_code} • {syl.uploaded_by_name}
                    </span>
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
                      <button
                        type="button"
                        className="mu-btn mu-btn-secondary mu-btn-sm"
                        onClick={() =>
                          downloadFileDirect(
                            syl.resource_url,
                            syl.title || 'syllabus'
                          ).catch(() => {})
                        }
                      >
                        <Download size={13} />
                        <span>Download</span>
                      </button>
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
