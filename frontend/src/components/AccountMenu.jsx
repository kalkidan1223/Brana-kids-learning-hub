import { useEffect, useState } from 'react';
import { MdCameraAlt, MdClose, MdLock } from 'react-icons/md';
import axiosClient from '../api/axiosClient';
import { resolveFileUrl } from '../utils/fileUrl';
import ParentPinPrompt from './ParentPinPrompt';

export default function AccountMenu({ user, showName = false }) {
  const [open, setOpen] = useState(false);
  const [profileImageUrl, setProfileImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [parentPinAction, setParentPinAction] = useState('');

  useEffect(() => {
    let active = true;
    if (user?.id) {
      axiosClient.get('/auth/me')
        .then(({ data }) => {
          if (active) setProfileImageUrl(data.user?.profile_image_url || '');
        })
        .catch(err => {
          if (active) console.error('Failed to load account profile image:', err);
        });
    }

    const handleProfileImageUpdate = event => {
      setProfileImageUrl(event.detail || '');
    };
    window.addEventListener('account-profile-image-updated', handleProfileImageUpdate);
    return () => {
      active = false;
      window.removeEventListener('account-profile-image-updated', handleProfileImageUpdate);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = event => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open]);

  async function uploadProfileImage(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError('');
    setMessage('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await axiosClient.post('/auth/profile-image', formData);
      setProfileImageUrl(data.profile_image_url);
      window.dispatchEvent(new CustomEvent('account-profile-image-updated', { detail: data.profile_image_url }));
      setMessage('Profile photo updated.');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to upload profile photo.');
    } finally {
      setUploading(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setSavingPassword(true);
    try {
      await axiosClient.post('/auth/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage('Password changed successfully.');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to change password.');
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => {
          setError('');
          setMessage('');
          if (user?.role === 'student') setParentPinAction('account');
          else setOpen(true);
        }}
        aria-label="Open account settings"
        title="Account settings"
        className="flex items-center gap-2 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
      >
        <span className="h-9 w-9 rounded-full overflow-hidden flex items-center justify-center bg-gradient-to-br from-indigo-500 to-purple-600 text-white text-sm font-bold shadow-sm">
          {profileImageUrl ? (
            <img src={resolveFileUrl(profileImageUrl)} alt="" className="h-full w-full object-cover" />
          ) : (
            user?.full_name?.charAt(0) || 'U'
          )}
        </span>
        {showName && <span className="text-sm font-medium text-slate-700 hidden sm:block">{user?.full_name}</span>}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/50 p-4 flex items-center justify-center"
          onMouseDown={event => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="account-settings-title"
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 id="account-settings-title" className="text-lg font-bold text-slate-900">Account Settings</h2>
                <p className="text-sm text-slate-500">{user?.full_name}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close account settings" className="p-2 rounded-lg text-slate-500 hover:bg-slate-100">
                <MdClose className="text-xl" />
              </button>
            </div>

            {message && <p role="status" className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">{message}</p>}
            {error && <p role="alert" className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">{error}</p>}

            <div className="flex items-center gap-4 border-b border-slate-100 pb-5">
              <span className="h-16 w-16 rounded-full overflow-hidden flex items-center justify-center bg-gradient-to-br from-indigo-500 to-purple-600 text-white text-2xl font-bold">
                {profileImageUrl ? (
                  <img src={resolveFileUrl(profileImageUrl)} alt="" className="h-full w-full object-cover" />
                ) : (
                  user?.full_name?.charAt(0) || 'U'
                )}
              </span>
              <div>
                <p className="font-semibold text-slate-800">Profile photo</p>
                <p className="text-xs text-slate-500 mb-2">JPEG, PNG, GIF or WebP; up to 5 MB</p>
                <label htmlFor={`account-photo-${user?.id}`} className={`inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-3 py-1.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
                  <MdCameraAlt /> {uploading ? 'Uploading…' : 'Upload photo'}
                </label>
                <input
                  id={`account-photo-${user?.id}`}
                  type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  className="sr-only"
                  disabled={uploading}
                  onChange={uploadProfileImage}
                />
              </div>
            </div>

            <form onSubmit={changePassword} className="space-y-3">
              <h3 className="font-semibold text-slate-800 flex items-center gap-2"><MdLock className="text-indigo-600" /> Change password</h3>
              <input
                type="password"
                autoComplete="current-password"
                aria-label="Current password"
                placeholder="Current password"
                required
                value={currentPassword}
                onChange={event => setCurrentPassword(event.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-400 focus:outline-none"
              />
              <input
                type="password"
                autoComplete="new-password"
                aria-label="New password"
                placeholder="New password (at least 8 characters)"
                minLength={8}
                required
                value={newPassword}
                onChange={event => setNewPassword(event.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-400 focus:outline-none"
              />
              <input
                type="password"
                autoComplete="new-password"
                aria-label="Confirm new password"
                placeholder="Confirm new password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={event => setConfirmPassword(event.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-400 focus:outline-none"
              />
              <button type="submit" disabled={savingPassword} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
                <MdLock /> {savingPassword ? 'Updating…' : 'Update password'}
              </button>
            </form>
          </section>
        </div>
      )}
      {parentPinAction && (
        <ParentPinPrompt
          action={parentPinAction}
          onCancel={() => setParentPinAction('')}
          onVerified={() => {
            setParentPinAction('');
            setOpen(true);
          }}
        />
      )}
    </div>
  );
}
