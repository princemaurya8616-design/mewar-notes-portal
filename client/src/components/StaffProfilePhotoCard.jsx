import React, { useRef, useState } from 'react';
import { Camera, CheckCircle2, Loader2, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { apiRequest } from '../services/api.js';
import { cacheUploadedMediaBlob } from '../utils/fileDownload.js';
import { optimizeImageForUpload, uploadFileToStorageDirect } from '../utils/fileUpload.js';
import StaffAvatar from './StaffAvatar.jsx';

const BLOCKED_SVG_RE = /\.svg$/i;

export default function StaffProfilePhotoCard({
  profile,
  roleLabel = 'Faculty',
  onProfileUpdated,
}) {
  const { updateUserProfile } = useAuth();
  const inputRef = useRef(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [localPreview, setLocalPreview] = useState('');

  const displayAvatar = localPreview || profile?.avatarUrl || null;

  const handleSelectPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const mime = String(file.type || '').toLowerCase();
    if (BLOCKED_SVG_RE.test(file.name || '') || mime === 'image/svg+xml') {
      setError('Please upload a JPG, PNG, WebP, GIF, or AVIF photo.');
      return;
    }
    if (!mime.startsWith('image/') && !/\.(jpe?g|png|webp|gif|avif)$/i.test(file.name || '')) {
      setError('Please select a valid photo file (JPG, PNG, WebP).');
      return;
    }

    setError('');
    setSuccess('');
    setSaving(true);

    let previewUrl = '';
    try {
      const optimized = await optimizeImageForUpload(file, 512, 0.85);
      if (typeof URL !== 'undefined') {
        previewUrl = URL.createObjectURL(optimized);
        setLocalPreview(previewUrl);
      }

      const uploadRes = await uploadFileToStorageDirect({
        file: optimized,
        urlEndpoint: '/auth/staff-avatar-url',
        fallbackEndpoint: '/auth/staff-avatar',
      });

      let updatedProfile = uploadRes?.profile || null;
      const finalUrl = uploadRes?.avatarUrl || uploadRes?.publicUrl || updatedProfile?.avatarUrl || null;

      if (!updatedProfile) {
        if (!finalUrl) {
          throw new Error('Could not save uploaded photo URL.');
        }
        const saved = await apiRequest('/auth/staff-profile', {
          method: 'PATCH',
          body: JSON.stringify({ avatarUrl: finalUrl }),
        });
        updatedProfile = saved?.profile || null;
      }

      const resolvedUrl = updatedProfile?.avatarUrl || finalUrl;
      if (resolvedUrl) {
        cacheUploadedMediaBlob(resolvedUrl, optimized, optimized.name);
      }

      updateUserProfile({ avatarUrl: resolvedUrl });
      if (updatedProfile) {
        onProfileUpdated?.(updatedProfile);
      } else {
        onProfileUpdated?.({ ...profile, avatarUrl: resolvedUrl });
      }
      setSuccess('Profile photo updated! It will now appear on your cards and chat.');
    } catch (err) {
      setLocalPreview('');
      setError(err?.message || 'Unable to upload profile photo right now.');
    } finally {
      setSaving(false);
      if (previewUrl) {
        setTimeout(() => {
          try {
            URL.revokeObjectURL(previewUrl);
          } catch {
            // Ignore cleanup
          }
          setLocalPreview('');
        }, 1800);
      }
    }
  };

  const handleRemovePhoto = async () => {
    if (saving || removing || !displayAvatar) return;
    setError('');
    setSuccess('');
    setRemoving(true);
    try {
      const res = await apiRequest('/auth/staff-avatar', { method: 'DELETE' });
      setLocalPreview('');
      updateUserProfile({ avatarUrl: null });
      onProfileUpdated?.(res?.profile || { ...profile, avatarUrl: null });
      setSuccess('Profile photo removed.');
    } catch (err) {
      setError(err?.message || 'Failed to remove profile photo.');
    } finally {
      setRemoving(false);
    }
  };

  return (
    <section className="mu-card mu-profile-photo-card">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        style={{ display: 'none' }}
        onChange={handleSelectPhoto}
      />

      <div className="mu-profile-photo-row">
        <div className="mu-profile-avatar-frame">
          <StaffAvatar
            src={displayAvatar}
            name={profile?.displayName || roleLabel}
            showInitials
          />
          <button
            type="button"
            className="mu-profile-avatar-cam"
            onClick={() => inputRef.current?.click()}
            disabled={saving || removing}
            aria-label="Change profile photo"
            title="Upload / Change Photo"
          >
            {saving ? <Loader2 size={14} className="mu-spin" /> : <Camera size={14} />}
          </button>
        </div>

        <div className="mu-profile-photo-info">
          <h3 className="mu-profile-photo-title">Profile Photo</h3>
          <p className="mu-profile-photo-desc">
            Add your photo so students recognize you on subject cards, notes, and department chat.
          </p>

          <div className="mu-profile-photo-actions">
            <button
              type="button"
              className="mu-btn mu-btn-primary mu-btn-sm"
              onClick={() => inputRef.current?.click()}
              disabled={saving || removing}
            >
              {saving ? (
                <Loader2 size={14} className="mu-spin" />
              ) : (
                <Upload size={14} />
              )}
              <span>
                {saving
                  ? 'Uploading...'
                  : displayAvatar
                    ? 'Change Photo'
                    : 'Upload Photo'}
              </span>
            </button>

            {displayAvatar && (
              <button
                type="button"
                className="mu-btn mu-btn-secondary mu-btn-sm"
                onClick={handleRemovePhoto}
                disabled={saving || removing}
              >
                {removing ? (
                  <Loader2 size={14} className="mu-spin" />
                ) : (
                  <Trash2 size={14} />
                )}
                <span>{removing ? 'Removing...' : 'Remove'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="mu-alert mu-alert-error" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="mu-alert mu-alert-success" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
          <CheckCircle2 size={16} />
          <span>{success}</span>
        </div>
      )}
    </section>
  );
}
