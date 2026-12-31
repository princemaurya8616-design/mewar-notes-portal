import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { apiRequest } from '../services/api.js';
import { uploadFileDirect } from '../utils/fileUpload.js';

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
  onUploaded,
  onDeleted,
  onViewSyllabus,
}) {
  const [departmentCode, setDepartmentCode] = useState(
    defaultDepartmentCode || 'CSE'
  );
  const [courseFilter, setCourseFilter] = useState(courseOptions[0] || 'BCA');
  const [semester, setSemester] = useState('1 YEAR');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [statusMsg, setStatusMsg] = useState({ type: '', text: '' });

  const resolvedDept = lockDepartment
    ? defaultDepartmentCode || departmentCode
    : departmentCode || defaultDepartmentCode;

  const sortedSyllabi = useMemo(
    () =>
      [...syllabi].sort(
        (a, b) =>
          new Date(b.created_at || 0).getTime() -
          new Date(a.created_at || 0).getTime()
      ),
    [syllabi]
  );

  const handleUpload = async (e) => {
    e.preventDefault();
    setStatusMsg({ type: '', text: '' });

    if (!file) {
      setStatusMsg({
        type: 'error',
        text: 'Please choose a syllabus file (all file formats supported).',
      });
      return;
    }

    setUploading(true);
    try {
      const res = await uploadFileDirect('/teacher/syllabus', file, {
        departmentCode: resolvedDept,
        courseFilter,
        semester,
        title: title.trim() || file.name.replace(/\.[^.]+$/, ''),
        summary: summary.trim(),
      });

      setStatusMsg({
        type: 'success',
        text: `Uploaded syllabus "${res?.syllabus?.title || title}" for ${courseFilter} (${semester}).`,
      });
      setTitle('');
      setSummary('');
      setFile(null);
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
            <span>Upload Course Syllabus ({sortedSyllabi.length})</span>
          </h3>
          <p className="mu-card-subtitle">
            Supports all file formats (PDF, DOCX, PPTX, XLSX, Images, ZIP, TXT).
            Updates Student Syllabus year-wise in real time.
          </p>
        </div>
      </div>

      {statusMsg.text && (
        <div
          className={`mu-alert ${
            statusMsg.type === 'error' ? 'mu-alert-error' : 'mu-alert-success'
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
            />
          </div>
        </div>

        <div className="mu-syllabus-upload-row">
          <label htmlFor="syl-file-input" className="mu-upload-dropzone mu-syl-dropzone">
            <UploadCloud size={20} style={{ flexShrink: 0 }} />
            <span>
              {file
                ? `${file.name} (${(file.size / 1024).toFixed(0)} KB)`
                : 'Select Syllabus File (Any Format Supported — up to 25 MB)'}
            </span>
          </label>
          <input
            id="syl-file-input"
            type="file"
            accept="*/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const picked = e.target.files?.[0] || null;
              setFile(picked);
              if (picked && !title.trim()) {
                setTitle(picked.name.replace(/\.[^.]+$/, ''));
              }
              e.target.value = '';
            }}
          />

          <button
            type="submit"
            className="mu-btn mu-btn-primary mu-syl-submit-btn"
            disabled={uploading}
          >
            <UploadCloud size={16} />
            <span>{uploading ? 'Uploading...' : 'Upload Syllabus'}</span>
          </button>
        </div>
      </form>

      {sortedSyllabi.length > 0 && (
        <div className="mu-syllabus-list">
          {sortedSyllabi.map((syl) => {
            const canRemove =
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
                  {onViewSyllabus && (
                    <button
                      type="button"
                      className="mu-btn mu-btn-primary mu-btn-sm"
                      onClick={() => onViewSyllabus(syl)}
                    >
                      <Eye size={13} />
                      View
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
                      Open
                    </a>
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
