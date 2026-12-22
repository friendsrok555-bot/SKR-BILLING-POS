import React, { useState } from 'react';
import { Fingerprint, KeyRound, Lock, ShieldCheck, Store, UserCheck, X } from 'lucide-react';
import { usePosStore } from '../contexts/PosStoreContext';
import { getStaffRoleLabel } from '../utils/staffRoles';

export function SecurityLockOverlay() {
  const {
    dbState,
    activeCompany,
    staffMembers,
    activeStaff,
    securityConfig,
    isAppLocked,
    unlockWithPin,
    unlockWithBiometric,
  } = usePosStore();

  const [selectedStaffId, setSelectedStaffId] = useState(activeStaff.id);
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [bioBusy, setBioBusy] = useState(false);

  if (!isAppLocked) return null;

  const activeList = staffMembers.filter((s) => s.active);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    if (!pin.trim()) {
      setErrorMsg('Enter PIN to unlock counter.');
      return;
    }
    const ok = unlockWithPin(pin, selectedStaffId || undefined);
    if (!ok) {
      setErrorMsg('Incorrect PIN for selected staff account.');
      setPin('');
      return;
    }
    setPin('');
  }

  async function handleBiometric() {
    setErrorMsg('');
    setBioBusy(true);
    try {
      const ok = await unlockWithBiometric();
      if (!ok) setErrorMsg('Biometric verification did not complete.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Biometric unlock unavailable. Use PIN instead.',
      );
    } finally {
      setBioBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] bg-[#0B2545] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EA580C] text-white flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-[#0B2545] truncate">
              {dbState.shop.name || activeCompany.name}
            </p>
            <p className="text-[11px] text-slate-500 font-mono-num truncate">
              {activeCompany.financialYear} · Counter Security Lock
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="text-xs">
            <label className="block font-semibold text-slate-700 mb-1.5">
              Unlock as Staff Member
            </label>
            <select
              value={selectedStaffId}
              onChange={(e) => {
                setSelectedStaffId(e.target.value);
                setErrorMsg('');
              }}
              className="w-full h-10 px-3 bg-white border border-slate-300 rounded-lg font-medium text-slate-900"
            >
              {activeList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({getStaffRoleLabel(s.role)})
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs">
            <label className="block font-semibold text-slate-700 mb-1.5">
              Staff / Store Passcode PIN
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoFocus
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="Enter 4-6 digit PIN"
                className="w-full h-11 pl-9 pr-3 text-base tracking-[0.35em] font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1 font-mono-num">
              PINs: Owner 1234 · Partner 2222 · Biller 3333 · CA 6666 · Stock 7777 · Field 4444
            </p>
          </div>

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-lg px-3 py-2">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', '⌫'].map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  if (key === 'Clear') setPin('');
                  else if (key === '⌫') setPin((p) => p.slice(0, -1));
                  else setPin((p) => (p.length < 8 ? `${p}${key}` : p));
                }}
                className="h-10 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-semibold font-mono-num text-slate-800"
              >
                {key}
              </button>
            ))}
          </div>

          <button
            type="submit"
            className="w-full h-11 bg-[#EA580C] hover:bg-orange-700 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            Unlock Counter
          </button>

          {securityConfig.biometricEnabled && (
            <button
              type="button"
              onClick={handleBiometric}
              disabled={bioBusy}
              className="w-full h-10 bg-slate-100 hover:bg-slate-200 text-[#0B2545] text-xs font-semibold rounded-lg flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Fingerprint className="w-4 h-4" />
              {bioBusy ? 'Verifying Biometric...' : 'Unlock with Fingerprint / Face ID'}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}

export function StaffSwitcherModal({
  open,
  onClose,
  onSwitched,
}: {
  open: boolean;
  onClose: () => void;
  onSwitched?: () => void;
}) {
  const { staffMembers, activeStaff, switchStaff } = usePosStore();
  const [targetId, setTargetId] = useState(activeStaff.id);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');

  if (!open) return null;

  const activeList = staffMembers.filter((s) => s.active);

  function handleSwitch(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const ok = switchStaff(targetId, pin);
    if (!ok) {
      setErr('Incorrect staff PIN. Check Staff Roles settings or try again.');
      return;
    }
    setPin('');
    onSwitched?.();
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#0B2545]" />
            <h3 className="text-sm font-bold text-slate-900">Switch Staff Login</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
            aria-label="Close staff switcher"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSwitch} className="p-5 space-y-4 text-xs">
          <div className="space-y-2">
            <label className="block font-semibold text-slate-700">Select Staff Account</label>
            <div className="space-y-1.5">
              {activeList.map((s) => (
                <label
                  key={s.id}
                  className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer ${
                    targetId === s.id
                      ? 'border-[#0B2545] bg-slate-50'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="staffMember"
                      checked={targetId === s.id}
                      onChange={() => {
                        setTargetId(s.id);
                        setErr('');
                      }}
                      className="accent-[#0B2545]"
                    />
                    <div>
                      <p className="font-semibold text-slate-900">{s.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {getStaffRoleLabel(s.role)} ·{' '}
                        {s.permissions.viewPurchaseCost
                          ? 'Cost & Profit Visible'
                          : 'Cost & Profit Hidden'}
                      </p>
                    </div>
                  </div>
                  {s.id === activeStaff.id && (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                      Active
                    </span>
                  )}
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Staff PIN (Owner 1234 · Partner 2222 · Biller 3333 · CA 6666 · Stock 7777 · Field 4444)
            </label>
            <input
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter PIN"
              required
              className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>

          {err && (
            <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-lg px-3 py-2">
              {err}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg"
            >
              <Store className="w-3.5 h-3.5" />
              Switch Role
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
