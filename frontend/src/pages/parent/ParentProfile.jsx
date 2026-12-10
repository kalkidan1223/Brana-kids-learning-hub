import { useState, useEffect } from 'react';
import axiosClient from '../../api/axiosClient';
import { resolveFileUrl } from '../../utils/fileUrl';
import {
  MdPerson,
  MdEmail,
  MdPhone,
  MdHome,
  MdLock,
  MdCheckCircle,
  MdCancel,
  MdShield,
  MdVisibility,
  MdVisibilityOff,
} from 'react-icons/md';

export default function ParentProfile() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('profile'); // profile, security
  const [profile, setProfile] = useState(null);

  // Edit profile form
  const [phone, setPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [address, setAddress] = useState('');
  const [occupation, setOccupation] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [emergencyRel, setEmergencyRel] = useState('');
  const [guardianRel, setGuardianRel] = useState('parent');

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [profileError, setProfileError] = useState('');

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // Child portal parent PIN
  const [parentPinSet, setParentPinSet] = useState(false);
  const [parentPinStatusLoading, setParentPinStatusLoading] = useState(true);
  const [parentPin, setParentPin] = useState('');
  const [currentParentPin, setCurrentParentPin] = useState('');
  const [confirmParentPin, setConfirmParentPin] = useState('');
  const [showCurrentParentPin, setShowCurrentParentPin] = useState(false);
  const [showParentPin, setShowParentPin] = useState(false);
  const [showConfirmParentPin, setShowConfirmParentPin] = useState(false);
  const [savingParentPin, setSavingParentPin] = useState(false);
  const [parentPinMessage, setParentPinMessage] = useState('');
  const [parentPinError, setParentPinError] = useState('');

  useEffect(() => {
    fetchProfile();
  }, []);

  useEffect(() => {
    let active = true;
    axiosClient.get('/parent/parent-pin')
      .then(({ data }) => {
        if (active) setParentPinSet(data.is_set);
      })
      .catch(err => {
        if (active) setParentPinError(err.response?.data?.error || 'Failed to load parent PIN status.');
      })
      .finally(() => {
        if (active) setParentPinStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleProfileImageUpdate = (event) => {
      setProfile(current => current ? { ...current, profile_image_url: event.detail || '' } : current);
    };
    window.addEventListener('account-profile-image-updated', handleProfileImageUpdate);
    return () => window.removeEventListener('account-profile-image-updated', handleProfileImageUpdate);
  }, []);

  async function fetchProfile() {
    try {
      setLoading(true);
      const res = await axiosClient.get('/parent/profile');
      const p = res.data.profile || {};
      setProfile(p);
      setPhone(p.phone || '');
      setAltPhone(p.alt_phone || '');
      setAddress(p.address || '');
      setOccupation(p.occupation || '');
      setEmergencyName(p.emergency_contact_name || '');
      setEmergencyPhone(p.emergency_contact_phone || '');
      setEmergencyRel(p.emergency_contact_relationship || '');
      setGuardianRel(p.guardian_relationship || 'parent');
    } catch (err) {
      console.error('Failed to load parent profile:', err);
    } finally {
      setLoading(false);
    }
  }

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setProfileError('');
    setProfileMessage('');

    try {
      setSavingProfile(true);
      await axiosClient.patch('/parent/profile', {
        phone,
        alt_phone: altPhone,
        address,
        occupation,
        emergency_contact_name: emergencyName,
        emergency_contact_phone: emergencyPhone,
        emergency_contact_relationship: emergencyRel,
        guardian_relationship: guardianRel,
      });
      setProfileMessage('Profile information updated successfully!');
      setTimeout(() => setProfileMessage(''), 3000);
    } catch (err) {
      setProfileError(err.response?.data?.error || 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordMessage('');

    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirm password do not match.');
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters long.');
      return;
    }

    try {
      setSavingPassword(true);
      await axiosClient.post('/parent/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setPasswordMessage('Your password has been changed successfully!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => setPasswordMessage(''), 3000);
    } catch (err) {
      setPasswordError(err.response?.data?.error || 'Failed to change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSaveParentPin = async (e) => {
    e.preventDefault();
    setParentPinError('');
    setParentPinMessage('');
    if (parentPin !== confirmParentPin) {
      setParentPinError('Parent PINs do not match.');
      return;
    }

    try {
      setSavingParentPin(true);
      await axiosClient.put('/parent/parent-pin', {
        pin: parentPin,
        current_pin: currentParentPin || undefined,
      });
      setParentPinSet(true);
      setParentPin('');
      setCurrentParentPin('');
      setConfirmParentPin('');
      setParentPinMessage('Parent PIN saved successfully.');
    } catch (err) {
      setParentPinError(err.response?.data?.error || 'Failed to save parent PIN.');
    } finally {
      setSavingParentPin(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" />
        <span className="text-sm font-semibold text-slate-500">Loading profile...</span>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-4xl mx-auto pb-12 animate-fade-in">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
          <MdPerson className="text-blue-600 text-3xl" />
          <span>Parent Profile & Account</span>
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Manage your contact details, emergency information, and account security.
        </p>
      </div>

      {/* Profile Overview Card */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white font-black text-2xl flex items-center justify-center shadow-md overflow-hidden">
            {profile?.profile_image_url ? (
              <img src={resolveFileUrl(profile.profile_image_url)} alt="" className="w-full h-full object-cover" />
            ) : (
              profile?.full_name?.charAt(0) || 'P'
            )}
          </div>
          <div>
            <h2 className="text-xl font-black text-slate-900">{profile?.full_name}</h2>
            <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
              <MdEmail className="text-xs" />
              <span>{profile?.email}</span>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800">
                Active Parent
              </span>
              <span className="text-xs text-slate-400">
                Children: <strong className="text-slate-700">{profile?.children_count || 0}</strong>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={() => setActiveTab('profile')}
            className={`flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'profile' ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Profile Information
          </button>
          <button
            onClick={() => setActiveTab('security')}
            className={`flex-1 sm:flex-initial px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === 'security' ? 'bg-blue-600 text-white shadow-sm' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Password & Security
          </button>
        </div>
      </div>

      {/* ── TAB 1: PROFILE INFORMATION ── */}
      {activeTab === 'profile' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h3 className="text-lg font-black text-slate-900">Personal & Contact Details</h3>
            <p className="text-xs text-slate-500">Keep your contact information up-to-date for school notifications</p>
          </div>

          {profileMessage && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-2xl flex items-center gap-2">
              <MdCheckCircle className="text-lg text-emerald-600" />
              <span>{profileMessage}</span>
            </div>
          )}

          {profileError && (
            <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold rounded-2xl flex items-center gap-2">
              <MdCancel className="text-lg text-rose-600" />
              <span>{profileError}</span>
            </div>
          )}

          <form onSubmit={handleUpdateProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={profile?.full_name || ''}
                  disabled
                  className="w-full px-3.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm text-slate-500 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  value={profile?.email || ''}
                  disabled
                  className="w-full px-3.5 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-sm text-slate-500 cursor-not-allowed"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Primary Phone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Alternative Phone</label>
                <input
                  type="tel"
                  value={altPhone}
                  onChange={(e) => setAltPhone(e.target.value)}
                  placeholder="Secondary phone"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Residential Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street or house location"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Occupation</label>
                <input
                  type="text"
                  value={occupation}
                  onChange={(e) => setOccupation(e.target.value)}
                  placeholder="Profession / Occupation"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100">
              <h4 className="text-xs font-black uppercase text-slate-400 mb-3">Emergency Contact</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Contact Name</label>
                  <input
                    type="text"
                    value={emergencyName}
                    onChange={(e) => setEmergencyName(e.target.value)}
                    placeholder="Emergency Contact Name"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Relationship</label>
                  <input
                    type="text"
                    value={emergencyRel}
                    onChange={(e) => setEmergencyRel(e.target.value)}
                    placeholder="e.g. Uncle / Aunt"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Contact Phone</label>
                  <input
                    type="tel"
                    value={emergencyPhone}
                    onChange={(e) => setEmergencyPhone(e.target.value)}
                    placeholder="Phone number"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            <div className="pt-4 flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm rounded-xl shadow-md transition disabled:opacity-50"
              >
                {savingProfile ? 'Saving Changes...' : 'Save Profile Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ── TAB 2: SECURITY & PASSWORD ── */}
      {activeTab === 'security' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 space-y-4">
            <div className="border-b border-amber-200 pb-3">
              <h3 className="text-lg font-black text-slate-900">Child Portal Parent PIN</h3>
              <p className="mt-1 text-xs text-slate-600">
                Require your six-digit PIN before your child can log out or open account settings.
              </p>
            </div>

            {parentPinMessage && (
              <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
                {parentPinMessage}
              </div>
            )}
            {parentPinError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-800">
                {parentPinError}
              </div>
            )}

            {parentPinStatusLoading ? (
              <p className="text-sm text-slate-600">Checking parent PIN status…</p>
            ) : (
              <form onSubmit={handleSaveParentPin} className="max-w-md space-y-3">
                {parentPinSet && (
                  <div className="relative">
                    <input
                      type={showCurrentParentPin ? 'text' : 'password'}
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      name="current-parent-pin"
                      autoComplete="off"
                      required
                      aria-label="Current parent PIN"
                      placeholder="Current 6-digit PIN"
                      value={currentParentPin}
                      onChange={event => setCurrentParentPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentParentPin(!showCurrentParentPin)}
                      aria-label={showCurrentParentPin ? 'Hide current parent PIN' : 'Show current parent PIN'}
                      title={showCurrentParentPin ? 'Hide PIN' : 'Show PIN'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none"
                    >
                      {showCurrentParentPin ? <MdVisibilityOff className="h-4 w-4" /> : <MdVisibility className="h-4 w-4" />}
                    </button>
                  </div>
                )}
                <div className="relative">
                  <input
                    type={showParentPin ? 'text' : 'password'}
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    name="new-parent-pin"
                    autoComplete="off"
                    required
                    aria-label="New parent PIN"
                    placeholder="New 6-digit PIN"
                    value={parentPin}
                    onChange={event => setParentPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowParentPin(!showParentPin)}
                    aria-label={showParentPin ? 'Hide new parent PIN' : 'Show new parent PIN'}
                    title={showParentPin ? 'Hide PIN' : 'Show PIN'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none"
                  >
                    {showParentPin ? <MdVisibilityOff className="h-4 w-4" /> : <MdVisibility className="h-4 w-4" />}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showConfirmParentPin ? 'text' : 'password'}
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    name="confirm-parent-pin"
                    autoComplete="off"
                    required
                    aria-label="Confirm parent PIN"
                    placeholder="Confirm new PIN"
                    value={confirmParentPin}
                    onChange={event => setConfirmParentPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmParentPin(!showConfirmParentPin)}
                    aria-label={showConfirmParentPin ? 'Hide PIN confirmation' : 'Show PIN confirmation'}
                    title={showConfirmParentPin ? 'Hide PIN' : 'Show PIN'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 focus:outline-none"
                  >
                    {showConfirmParentPin ? <MdVisibilityOff className="h-4 w-4" /> : <MdVisibility className="h-4 w-4" />}
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={savingParentPin || parentPinStatusLoading || parentPin.length !== 6 || confirmParentPin.length !== 6}
                  className="rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-50"
                >
                  {savingParentPin ? 'Saving PIN…' : parentPinSet ? 'Change Parent PIN' : 'Set Parent PIN'}
                </button>
              </form>
            )}
          </section>

          <div className="border-b border-slate-100 pb-4">
            <h3 className="text-lg font-black text-slate-900">Change Password</h3>
            <p className="text-xs text-slate-500">Ensure your account remains safe with a strong, unique password</p>
          </div>

          {passwordMessage && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-2xl flex items-center gap-2">
              <MdCheckCircle className="text-lg text-emerald-600" />
              <span>{passwordMessage}</span>
            </div>
          )}

          {passwordError && (
            <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold rounded-2xl flex items-center gap-2">
              <MdCancel className="text-lg text-rose-600" />
              <span>{passwordError}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Current Password <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showCurrentPassword ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  placeholder="Enter current password"
                  className="w-full px-3.5 py-2.5 pr-10 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                  aria-label={showCurrentPassword ? 'Hide password' : 'Show password'}
                  title={showCurrentPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none p-1"
                >
                  {showCurrentPassword ? <MdVisibilityOff className="w-4 h-4" /> : <MdVisibility className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                New Password <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showNewPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  placeholder="Minimum 8 characters"
                  className="w-full px-3.5 py-2.5 pr-10 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                  title={showNewPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none p-1"
                >
                  {showNewPassword ? <MdVisibilityOff className="w-4 h-4" /> : <MdVisibility className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Confirm New Password <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  placeholder="Repeat new password"
                  className="w-full px-3.5 py-2.5 pr-10 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                  title={showConfirmPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 focus:outline-none p-1"
                >
                  {showConfirmPassword ? <MdVisibilityOff className="w-4 h-4" /> : <MdVisibility className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="pt-4">
              <button
                type="submit"
                disabled={savingPassword}
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm rounded-xl shadow-md transition disabled:opacity-50"
              >
                {savingPassword ? 'Updating Password...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
