import { useState } from 'react';
import axiosClient, { setParentPinApprovalToken } from '../api/axiosClient';

export default function ParentPinPrompt({ action, onVerified, onCancel }) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [verifying, setVerifying] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setVerifying(true);
    try {
      const { data } = await axiosClient.post('/auth/parent-pin/verify', { pin, action });
      setParentPinApprovalToken(data.approval_token);
      onVerified();
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Unable to verify the parent PIN.');
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
        <div>
          <h2 className="text-xl font-black text-slate-900">Parent check</h2>
          <p className="mt-1 text-sm text-slate-600">Ask your parent to enter their six-digit PIN.</p>
        </div>
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]{6}"
          maxLength={6}
          autoComplete="one-time-code"
          autoFocus
          required
          aria-label="Parent PIN"
          placeholder="6-digit parent PIN"
          value={pin}
          onChange={event => setPin(event.target.value.replace(/\D/g, '').slice(0, 6))}
          style={{ WebkitTextSecurity: 'disc' }}
          className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-2xl tracking-[0.5em] focus:border-indigo-500 focus:outline-none"
        />
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onCancel} className="rounded-xl px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100">
            Cancel
          </button>
          <button type="submit" disabled={verifying || pin.length !== 6} className="rounded-xl bg-indigo-600 px-4 py-2 font-bold text-white hover:bg-indigo-700 disabled:opacity-50">
            {verifying ? 'Checking…' : 'Continue'}
          </button>
        </div>
      </form>
    </div>
  );
}
