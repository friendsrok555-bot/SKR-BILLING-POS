import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Fingerprint,
  HardDrive,
  History,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Monitor,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { defaultPermissionsForRole, usePosStore } from '../contexts/PosStoreContext';
import {
  ActivityCategory,
  SalesmanGpsLog,
  StaffMember,
  StaffPermissions,
  StaffRole,
} from '../types/pos';
import {
  detectCurrentDeviceInfo,
  getStaffRoleLabel,
  STAFF_ROLE_CATALOG,
} from '../utils/staffRoles';
import { buildTallyXml } from '../utils/tallyXmlExport';
import {
  downloadItemsExcelTemplate,
  downloadPartiesExcelTemplate,
  parseItemsSpreadsheet,
  parsePartiesSpreadsheet,
} from '../utils/excelBulkImport';
import { todayISO } from '../utils/posMath';
import { DriveBackupFile } from '../utils/googleDriveBackup';

function OfficialGoogleSignInButton({
  onClick,
  busy,
  label = 'Sign in with Google',
}: {
  onClick: () => void;
  busy?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="inline-flex items-center gap-3 px-4 h-10 bg-white border border-slate-300 rounded-lg shadow-xs hover:bg-slate-50 text-xs font-semibold text-slate-800 whitespace-nowrap disabled:opacity-60"
    >
      <svg
        version="1.1"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        className="w-4 h-4 shrink-0"
        aria-hidden="true"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
      <span>{busy ? 'Connecting Google...' : label}</span>
    </button>
  );
}

export function CompaniesFyPanel({
  onFeedback,
}: {
  onFeedback: (msg: string, isError?: boolean) => void;
}) {
  const {
    companies,
    activeCompany,
    switchCompany,
    createCompanyOrFY,
    deleteCompany,
    dbState,
  } = usePosStore();

  const [newName, setNewName] = useState(dbState.shop.name);
  const [newGstin, setNewGstin] = useState(dbState.shop.gstin);
  const [newFy, setNewFy] = useState('FY 2027-28');
  const [mode, setMode] = useState<'fresh' | 'clone_masters' | 'carry_forward_fy'>(
    'carry_forward_fy',
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const created = createCompanyOrFY({
      name: newName,
      gstin: newGstin,
      financialYear: newFy,
      mode,
    });
    onFeedback(
      `Created and switched to "${created.name}" (${created.financialYear}). All bills and ledgers are isolated cleanly.`,
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Existing Companies & Financial Years */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Companies & Financial Years ({companies.length})
            </h3>
            <p className="text-xs text-slate-500">
              Manage multiple store branches or separate financial years under one POS workspace.
            </p>
          </div>
          <Building2 className="w-5 h-5 text-[#0B2545] shrink-0" />
        </div>

        <div className="space-y-2.5">
          {companies.map((cmp) => {
            const isActive = cmp.id === activeCompany.id;
            return (
              <div
                key={cmp.id}
                className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isActive ? 'border-[#EA580C] bg-orange-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-bold text-slate-900 truncate">{cmp.name}</p>
                    <span className="px-2 py-0.5 text-[10px] font-mono-num font-semibold rounded bg-slate-100 text-[#0B2545]">
                      {cmp.financialYear}
                    </span>
                    {isActive && (
                      <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-100 text-emerald-800">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-mono-num text-slate-500 mt-0.5">
                    GSTIN: {cmp.gstin || 'Unregistered / Composite'} · Created{' '}
                    {cmp.createdAt.slice(0, 10)}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => {
                        switchCompany(cmp.id);
                        onFeedback(`Switched workspace to ${cmp.name} (${cmp.financialYear}).`);
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg whitespace-nowrap"
                    >
                      Open Book
                    </button>
                  )}
                  {companies.length > 1 &&
                    (confirmDeleteId === cmp.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            deleteCompany(cmp.id);
                            setConfirmDeleteId(null);
                            onFeedback(`Removed book "${cmp.name} (${cmp.financialYear})".`);
                          }}
                          className="px-2.5 py-1 text-xs font-semibold bg-rose-600 text-white rounded-md"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 text-xs text-slate-600 bg-slate-100 rounded-md"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(cmp.id)}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                        title="Delete Company Book"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Create New Company / Financial Year */}
      <form
        onSubmit={handleCreate}
        className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 text-xs"
      >
        <h3 className="text-sm font-semibold text-slate-900">
          Add New Company or Financial Year
        </h3>
        <div>
          <label className="block font-medium text-slate-600 mb-1">Business / Branch Name</label>
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Mahalaxmi Mart — Branch 2"
            className="w-full h-9 px-3 border border-slate-300 rounded-lg"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-medium text-slate-600 mb-1">Financial Year</label>
            <input
              type="text"
              required
              value={newFy}
              onChange={(e) => setNewFy(e.target.value)}
              placeholder="FY 2027-28"
              className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">GSTIN (Optional)</label>
            <input
              type="text"
              maxLength={15}
              value={newGstin}
              onChange={(e) => setNewGstin(e.target.value.toUpperCase())}
              className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
        </div>
        <div>
          <label className="block font-medium text-slate-600 mb-1">Data Initialization Mode</label>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
            className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg"
          >
            <option value="carry_forward_fy">
              New Financial Year (Carry Closing Stock & Party Balances)
            </option>
            <option value="clone_masters">
              New Branch (Copy Items & Parties with 0 Stock/Balance)
            </option>
            <option value="fresh">Fresh Blank Business</option>
          </select>
        </div>

        <button
          type="submit"
          className="w-full h-9 inline-flex items-center justify-center gap-1.5 bg-[#EA580C] hover:bg-orange-700 text-white font-semibold rounded-lg"
        >
          <Plus className="w-4 h-4" />
          Create & Switch Book
        </button>
      </form>
    </div>
  );
}

export function StaffGpsPanel({
  onFeedback,
}: {
  onFeedback: (msg: string, isError?: boolean) => void;
}) {
  const {
    dbState,
    user,
    staffMembers,
    activeStaff,
    isPrimaryAdmin,
    joinedStore,
    switchStaff,
    saveStaffMember,
    deleteStaffMember,
    revokeStaffAccess,
    restoreStaffAccess,
    issueDeviceInvite,
    cloudMembers,
    cloudInvites,
    revokeCloudMember,
    restoreCloudMember,
    activityLogs,
    recordSalesmanGpsCheckin,
  } = usePosStore();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('5555');
  const [role, setRole] = useState<StaffRole>('cashier');
  const [permissions, setPermissions] = useState<StaffPermissions>(() =>
    defaultPermissionsForRole('cashier'),
  );
  const [gpsEnabled, setGpsEnabled] = useState(false);

  const [inviteStaffId, setInviteStaffId] = useState<string | null>(null);
  const [inviteChannel, setInviteChannel] = useState<'phone' | 'email'>('phone');
  const [inviteContact, setInviteContact] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [latestSyncCode, setLatestSyncCode] = useState<{
    staffName: string;
    targetContact: string;
    channel: 'email' | 'phone';
    fullSyncCode: string;
  } | null>(null);

  const [logCategoryFilter, setLogCategoryFilter] = useState<'all' | ActivityCategory>('all');
  const [logSearch, setLogSearch] = useState('');

  const [gpsPartyId, setGpsPartyId] = useState('');
  const [gpsActivity, setGpsActivity] = useState<SalesmanGpsLog['activityType']>('checkin');
  const [gpsNote, setGpsNote] = useState('');
  const [gpsBusy, setGpsBusy] = useState(false);

  const gpsLogs = dbState.gpsLogs || [];
  const canViewAuditLogs = isPrimaryAdmin || Boolean(activeStaff.permissions.viewActivityLogs);

  const filteredActivityLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return activityLogs.filter((entry) => {
      if (logCategoryFilter !== 'all' && entry.category !== logCategoryFilter) return false;
      if (!q) return true;
      return (
        entry.action.toLowerCase().includes(q) ||
        entry.actorName.toLowerCase().includes(q) ||
        entry.deviceName.toLowerCase().includes(q) ||
        (entry.details || '').toLowerCase().includes(q)
      );
    });
  }, [activityLogs, logCategoryFilter, logSearch]);

  function handleRoleChange(nextRole: StaffRole) {
    setRole(nextRole);
    setPermissions(defaultPermissionsForRole(nextRole));
    setGpsEnabled(nextRole === 'salesman');
  }

  function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || pin.trim().length < 4) {
      onFeedback('Enter staff name and a 4+ digit login PIN.', true);
      return;
    }
    saveStaffMember({
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim().toLowerCase() || undefined,
      pin: pin.trim(),
      role,
      active: true,
      gpsTrackingEnabled: gpsEnabled,
      permissions,
    });
    const label = getStaffRoleLabel(role);
    const createdName = name.trim();
    setName('');
    setPhone('');
    setEmail('');
    setPin('5555');
    onFeedback(`Added ${createdName} (${label}) with role-based permissions.`);
  }

  async function handleIssueInvite(staffId: string, contact: string) {
    setInviteBusy(true);
    try {
      const res = await issueDeviceInvite(staffId, contact);
      const staff = staffMembers.find((s) => s.id === staffId);
      setLatestSyncCode({
        staffName: staff?.name || 'Staff Member',
        targetContact: res.targetContact,
        channel: res.channel,
        fullSyncCode: res.fullSyncCode,
      });
      setInviteStaffId(null);
      setInviteContact('');
      onFeedback(
        `Created multi-device invite code ${res.inviteCode} for ${res.targetContact} (${res.channel === 'phone' ? 'Phone OTP' : 'Google Email'}).`,
      );
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Unable to generate device invite.', true);
    } finally {
      setInviteBusy(false);
    }
  }

  async function handleCopySyncCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      onFeedback('Copied Store Sync Code to clipboard.');
    } catch {
      onFeedback('Select and copy the Store Sync Code manually.', true);
    }
  }

  async function handleGpsCheckin() {
    setGpsBusy(true);
    try {
      const log = await recordSalesmanGpsCheckin({
        partyId: gpsPartyId || undefined,
        activityType: gpsActivity,
        note: gpsNote,
      });
      setGpsNote('');
      onFeedback(
        `GPS check-in saved at ${log.lat}, ${log.lng} (±${log.accuracyMeters}m) for ${log.staffName}.`,
      );
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Unable to fetch GPS location.', true);
    } finally {
      setGpsBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Primary Admin Ownership & Control Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0B2545] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <p className="font-bold text-slate-900">
              {joinedStore
                ? `Connected to ${joinedStore.businessName} · Role: ${getStaffRoleLabel(joinedStore.role)}`
                : 'Primary Admin Ownership & Access Control'}
            </p>
            <p className="text-slate-500 mt-0.5">
              {joinedStore
                ? 'Permissions and live cloud sync are enforced by the Primary Admin. Changes reflect instantly across Desktop & Mobile.'
                : 'As Primary Admin, you own all company data, can invite Secondary Admins, Billers, CA/Accountants, Stock Keepers, and Field Salesmen, and can revoke any access in one click.'}
            </p>
          </div>
        </div>
        <div className="font-mono-num text-[11px] text-slate-600 whitespace-nowrap shrink-0">
          Active User: <strong className="text-slate-900">{activeStaff.name}</strong> ·{' '}
          {getStaffRoleLabel(activeStaff.role)}
        </div>
      </div>

      {/* Latest Generated Store Sync Code Callout */}
      {latestSyncCode && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-1 min-w-0">
            <p className="font-bold text-emerald-950">
              Multi-Device Sync Code Ready for {latestSyncCode.staffName} ({latestSyncCode.targetContact})
            </p>
            <p className="text-emerald-800">
              On the staff&apos;s Android/iOS mobile or secondary Desktop counter, sign in using{' '}
              <strong>
                {latestSyncCode.channel === 'phone' ? 'Phone Number (OTP)' : 'Google Email'}
              </strong>{' '}
              (<span className="font-semibold font-mono-num">{latestSyncCode.targetContact}</span>) and enter this code under{' '}
              <strong>Sync, Backups &amp; Security</strong>:
            </p>
            <p className="font-mono-num font-bold text-sm text-[#0B2545] break-all">
              {latestSyncCode.fullSyncCode}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => handleCopySyncCode(latestSyncCode.fullSyncCode)}
              className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold bg-[#0B2545] text-white rounded-lg hover:bg-[#133863]"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy Code
            </button>
            <button
              type="button"
              onClick={() =>
                handleCopySyncCode(
                  `KiranaSetu Store Invite for ${latestSyncCode.staffName}\n1. Open KiranaSetu -> Utilities & Settings -> Sync, Backups & Security\n2. Sign in via ${latestSyncCode.channel === 'phone' ? 'Phone OTP' : 'Google Email'} (${latestSyncCode.targetContact})\n3. Paste Store Sync Code: ${latestSyncCode.fullSyncCode}`,
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy WhatsApp Instructions
            </button>
            <button
              type="button"
              onClick={() => setLatestSyncCode(null)}
              className="px-2.5 py-2 font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Staff Directory, Permissions & 1-Click Revocation */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Role-Based Staff Accounts &amp; Instant Access Control
              </h3>
              <p className="text-xs text-slate-500">
                Switch counter logins, invite Desktop/Mobile devices, or revoke access with one click.
              </p>
            </div>
            <Users className="w-5 h-5 text-[#0B2545]" />
          </div>

          <div className="space-y-2.5">
            {staffMembers.map((stf) => {
              const isCurrent = stf.id === activeStaff.id;
              const isOwner = stf.role === 'owner';
              const isInviting = inviteStaffId === stf.id;

              return (
                <div
                  key={stf.id}
                  className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                    !stf.active
                      ? 'border-rose-200 bg-rose-50/40'
                      : isCurrent
                        ? 'border-[#0B2545] bg-slate-50'
                        : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900">{stf.name}</span>
                        <span className="text-[11px] font-semibold text-[#0B2545]">
                          {getStaffRoleLabel(stf.role)}
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-500">
                          · PIN {stf.pin}
                        </span>
                        {stf.phone && (
                          <span className="font-mono-num text-[11px] text-slate-500">
                            · {stf.phone}
                          </span>
                        )}
                        {stf.email && (
                          <span className="font-mono-num text-[11px] text-slate-500 truncate">
                            · {stf.email}
                          </span>
                        )}
                        {!stf.active && (
                          <span className="text-[11px] font-bold text-rose-700">
                            · Revoked
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {stf.permissions.createBills !== false ? 'Billing On' : 'No Billing'} ·{' '}
                        {stf.permissions.viewPurchaseCost ? 'Cost Visible' : 'Cost Hidden'} ·{' '}
                        {stf.permissions.viewProfitReports ? 'Profit Reports' : 'Reports Hidden'} ·{' '}
                        {stf.permissions.editStock ? 'Edit Stock' : 'Read-Only Stock'} ·{' '}
                        {stf.permissions.manageAccounting ? 'Accounts' : 'No Banking'}
                        {stf.gpsTrackingEnabled ? ' · GPS Field' : ''}
                      </p>
                      {!stf.active && stf.revokedAt && (
                        <p className="text-[11px] text-rose-700 font-mono-num">
                          Access revoked on {new Date(stf.revokedAt).toLocaleString('en-IN')}
                          {stf.revokedBy ? ` by ${stf.revokedBy}` : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      {stf.active && !isCurrent && (
                        <button
                          type="button"
                          onClick={() => {
                            switchStaff(stf.id);
                            onFeedback(
                              `Switched session to ${stf.name} (${getStaffRoleLabel(stf.role)}).`,
                            );
                          }}
                          className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg whitespace-nowrap"
                        >
                          Test Login
                        </button>
                      )}
                      {isCurrent && (
                        <span className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-100 text-emerald-800 rounded-md">
                          Current
                        </span>
                      )}

                      {isPrimaryAdmin && stf.active && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isInviting) {
                              setInviteStaffId(null);
                              return;
                            }
                            const defaultChannel: 'phone' | 'email' =
                              stf.phone ? 'phone' : stf.email ? 'email' : 'phone';
                            setInviteChannel(defaultChannel);
                            setInviteContact(
                              defaultChannel === 'phone' ? stf.phone || '' : stf.email || '',
                            );
                            setInviteStaffId(stf.id);
                          }}
                          disabled={inviteBusy}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap disabled:opacity-50"
                          title="Invite via Phone No. (OTP) or Google Email"
                        >
                          <Link2 className="w-3 h-3" />
                          Invite Device
                        </button>
                      )}

                      {!isOwner && (
                        <>
                          {stf.active ? (
                            <button
                              type="button"
                              onClick={() => {
                                revokeStaffAccess(stf.id)
                                  .then(() =>
                                    onFeedback(
                                      `Revoked access for "${stf.name}". All active sessions are blocked immediately.`,
                                    ),
                                  )
                                  .catch((err) =>
                                    onFeedback(
                                      err instanceof Error ? err.message : 'Revoke failed',
                                      true,
                                    ),
                                  );
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg whitespace-nowrap"
                              title="Revoke access with one click"
                            >
                              <ShieldOff className="w-3 h-3" />
                              Revoke
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                restoreStaffAccess(stf.id)
                                  .then(() => onFeedback(`Restored access for "${stf.name}".`))
                                  .catch((err) =>
                                    onFeedback(
                                      err instanceof Error ? err.message : 'Restore failed',
                                      true,
                                    ),
                                  );
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg whitespace-nowrap"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Restore
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              deleteStaffMember(stf.id);
                              onFeedback(`Removed staff account "${stf.name}".`);
                            }}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                            title="Remove staff"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {isInviting && (
                    <div className="pt-2.5 border-t border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-[11px] font-semibold">
                          <button
                            type="button"
                            onClick={() => {
                              setInviteChannel('phone');
                              setInviteContact(stf.phone || '');
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md ${
                              inviteChannel === 'phone'
                                ? 'bg-[#0B2545] text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <Phone className="w-3 h-3" />
                            Phone No. (OTP)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setInviteChannel('email');
                              setInviteContact(stf.email || '');
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md ${
                              inviteChannel === 'email'
                                ? 'bg-[#0B2545] text-white'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            <Mail className="w-3 h-3" />
                            Google Email
                          </button>
                        </div>
                        {!user && (
                          <span className="text-[11px] text-amber-700 font-medium">
                            Sign in with Phone OTP or Google under Sync &amp; Security first.
                          </span>
                        )}
                      </div>
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <input
                          type={inviteChannel === 'phone' ? 'tel' : 'email'}
                          value={inviteContact}
                          onChange={(e) => setInviteContact(e.target.value)}
                          placeholder={
                            inviteChannel === 'phone'
                              ? 'Staff Mobile No. (e.g. 9876543210 or +919876543210)'
                              : 'Staff Google Email (e.g. partner@gmail.com)'
                          }
                          className="flex-1 h-8 px-2.5 border border-slate-300 rounded-lg text-xs font-mono-num"
                        />
                        <button
                          type="button"
                          disabled={inviteBusy}
                          onClick={() => handleIssueInvite(stf.id, inviteContact)}
                          className="h-8 px-3 text-xs font-semibold bg-[#EA580C] text-white rounded-lg hover:bg-orange-700 disabled:opacity-50 whitespace-nowrap"
                        >
                          {inviteBusy ? 'Generating...' : 'Generate Sync Code'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setInviteStaffId(null)}
                          className="h-8 px-2.5 text-xs text-slate-600 bg-slate-100 rounded-lg"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Add Staff Member */}
        <form
          onSubmit={handleAddStaff}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#EA580C]" />
            <h3 className="text-sm font-semibold text-slate-900">
              Add Staff, Partner, or Accountant
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <label className="block font-medium text-slate-600 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. CA Meera Joshi / Amit Verma"
                className="w-full h-9 px-3 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => handleRoleChange(e.target.value as StaffRole)}
                className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg"
              >
                {STAFF_ROLE_CATALOG.map((meta) => (
                  <option key={meta.id} value={meta.id}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">Login PIN (4–6 digits)</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">
                Mobile No. (Phone OTP Sync)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98XXXXXXXX"
                className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-600 mb-1">
                Google Email (Email Sync)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff@gmail.com"
                className="w-full h-9 px-3 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            <p className="font-semibold text-slate-700">Restricted Role Permissions</p>
            {(
              [
                ['createBills', 'Create Sale Invoices & Touch POS Bills'],
                ['manageParties', 'View & Manage Parties / Khata Ledger'],
                ['viewPurchaseCost', 'Show Purchase Cost & Stock Valuation'],
                ['viewProfitReports', 'Show Profit Margin & GST / CA Reports'],
                ['editStock', 'Allow Stock Add / Edit / Adjustments'],
                ['manageAccounting', 'Allow Cash, Bank & Expense Accounting'],
                ['deleteDocs', 'Allow Deleting Invoices, Items or Parties'],
                ['viewActivityLogs', 'View Admin Activity & Audit Logs'],
                ['manageSettings', 'Allow Store Settings & Backups'],
              ] as Array<[keyof StaffPermissions, string]>
            ).map(([k, lbl]) => (
              <label key={k} className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(permissions[k])}
                  onChange={(e) => setPermissions({ ...permissions, [k]: e.target.checked })}
                  className="accent-orange-600"
                />
                <span>{lbl}</span>
              </label>
            ))}
            <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={gpsEnabled}
                onChange={(e) => setGpsEnabled(e.target.checked)}
                className="accent-orange-600"
              />
              <span>Enable GPS Field Salesman Tracking</span>
            </label>
          </div>

          <button
            type="submit"
            className="w-full h-9 bg-[#EA580C] hover:bg-orange-700 text-white font-semibold rounded-lg"
          >
            Save Staff User
          </button>
        </form>
      </div>

      {/* Cloud Collaborators & Multi-Device Invites */}
      {isPrimaryAdmin && (cloudMembers.length > 0 || cloudInvites.length > 0) && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Cloud Collaborators &amp; Pending Device Invites
              </h3>
              <p className="text-xs text-slate-500">
                Collaborators signed in on separate Desktop or Mobile devices. Revoke cloud access anytime.
              </p>
            </div>
            <Shield className="w-5 h-5 text-[#0B2545]" />
          </div>

          {cloudMembers.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-3">Collaborator</th>
                    <th className="py-2 px-3">Account (Email / Phone)</th>
                    <th className="py-2 px-3">Assigned Role</th>
                    <th className="py-2 px-3">Cloud Status</th>
                    <th className="py-2 px-3 text-right">Control</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cloudMembers.map((m) => (
                    <tr key={m.uid}>
                      <td className="py-2 px-3 font-semibold text-slate-900">{m.staffName}</td>
                      <td className="py-2 px-3 font-mono-num text-slate-600">
                        {m.email || m.phoneNumber || m.uid}
                      </td>
                      <td className="py-2 px-3 text-slate-700">{getStaffRoleLabel(m.role)}</td>
                      <td className="py-2 px-3 font-semibold">
                        <span className={m.status === 'active' ? 'text-emerald-700' : 'text-rose-700'}>
                          {m.status === 'active' ? 'Active' : 'Revoked'}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right">
                        {m.status === 'active' ? (
                          <button
                            type="button"
                            onClick={() =>
                              revokeCloudMember(m.uid)
                                .then(() =>
                                  onFeedback(
                                    `Revoked cloud access for ${m.email || m.phoneNumber || m.staffName}.`,
                                  ),
                                )
                                .catch((e) =>
                                  onFeedback(e instanceof Error ? e.message : 'Revoke failed', true),
                                )
                            }
                            className="px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-md hover:bg-rose-100"
                          >
                            Revoke Access
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              restoreCloudMember(m.uid)
                                .then(() =>
                                  onFeedback(
                                    `Restored cloud access for ${m.email || m.phoneNumber || m.staffName}.`,
                                  ),
                                )
                                .catch((e) =>
                                  onFeedback(e instanceof Error ? e.message : 'Restore failed', true),
                                )
                            }
                            className="px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                          >
                            Restore
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {cloudInvites.length > 0 && (
            <div className="space-y-1.5 text-xs pt-2 border-t border-slate-100">
              <p className="font-semibold text-slate-700">Issued Device Invite Codes</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {cloudInvites.slice(0, 6).map((inv) => (
                  <div
                    key={inv.inviteCode}
                    className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {inv.staffName} · <span className="font-mono-num">{inv.inviteCode}</span>
                      </p>
                      <p className="text-[11px] text-slate-500 truncate font-mono-num">
                        {inv.invitedPhone || inv.invitedEmail || '—'} · {getStaffRoleLabel(inv.role)} ·{' '}
                        <span className="uppercase">{inv.status}</span>
                      </p>
                    </div>
                    {inv.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => handleCopySyncCode(`${inv.businessId}:${inv.inviteCode}`)}
                        className="px-2.5 py-1 text-[11px] font-semibold text-[#0B2545] bg-white border border-slate-300 rounded hover:bg-slate-100 shrink-0"
                      >
                        Copy Code
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Admin Activity Tracking & Audit Logs */}
      {canViewAuditLogs && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Activity className="w-4 h-4 text-[#EA580C] shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Admin Activity Tracking &amp; Audit Trail ({filteredActivityLogs.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Monitor billing, stock updates, payments, logins, and access revocations across every connected device.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <select
                value={logCategoryFilter}
                onChange={(e) => setLogCategoryFilter(e.target.value as 'all' | ActivityCategory)}
                className="h-8 px-2.5 bg-white border border-slate-300 rounded-lg"
              >
                <option value="all">All Categories</option>
                <option value="invoice">Billing &amp; Returns</option>
                <option value="stock">Stock &amp; Items</option>
                <option value="payment">Payments, Cash &amp; Expenses</option>
                <option value="party">Parties &amp; Khata</option>
                <option value="purchase">Purchases</option>
                <option value="staff">Roles, Staff &amp; Access</option>
                <option value="security">PIN Lock, Settings &amp; Devices</option>
                <option value="sync">Multi-Device Sync</option>
              </select>
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search user, action, device..."
                className="h-8 px-2.5 border border-slate-300 rounded-lg w-48"
              />
            </div>
          </div>

          {filteredActivityLogs.length === 0 ? (
            <p className="text-xs text-slate-400 py-3">
              No activity entries match your current filter yet.
            </p>
          ) : (
            <div className="overflow-x-auto max-h-80 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-3">Timestamp</th>
                    <th className="py-2 px-3">Staff &amp; Role</th>
                    <th className="py-2 px-3">Device</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3">Activity &amp; Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredActivityLogs.slice(0, 60).map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 px-3 font-mono-num text-slate-500 whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 px-3">
                        <p className="font-semibold text-slate-900">{log.actorName}</p>
                        <p className="text-[11px] text-slate-500">
                          {getStaffRoleLabel(log.actorRole)}
                        </p>
                      </td>
                      <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                        {log.deviceName}
                      </td>
                      <td className="py-2 px-3 capitalize font-medium text-slate-700 whitespace-nowrap">
                        {log.category}
                      </td>
                      <td className="py-2 px-3">
                        <p className="font-medium text-slate-900">{log.action}</p>
                        {log.details && (
                          <p className="text-[11px] text-slate-500">{log.details}</p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* GPS Salesman Tracking & Field Check-In Log */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Field Salesman GPS Check-In &amp; Visit Log
            </h3>
            <p className="text-xs text-slate-500">
              Capture live device GPS coordinates during customer visits, order booking, or udhar collection.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGpsCheckin}
            disabled={gpsBusy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg whitespace-nowrap disabled:opacity-60"
          >
            <Navigation className="w-3.5 h-3.5" />
            {gpsBusy ? 'Capturing GPS...' : 'Log Live GPS Check-In'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <select
            value={gpsPartyId}
            onChange={(e) => setGpsPartyId(e.target.value)}
            className="h-9 px-3 bg-white border border-slate-300 rounded-lg"
          >
            <option value="">General Route Check-In (No Party)</option>
            {dbState.parties
              .filter((p) => p.id !== 'pty_walkin')
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.kind})
                </option>
              ))}
          </select>
          <select
            value={gpsActivity}
            onChange={(e) => setGpsActivity(e.target.value as SalesmanGpsLog['activityType'])}
            className="h-9 px-3 bg-white border border-slate-300 rounded-lg"
          >
            <option value="checkin">Shop / Beat Check-In</option>
            <option value="order_visit">Order Booking Visit</option>
            <option value="collection">Udhar Collection Visit</option>
            <option value="checkout">Day Checkout</option>
          </select>
          <input
            type="text"
            value={gpsNote}
            onChange={(e) => setGpsNote(e.target.value)}
            placeholder="Visit note (e.g. Took 20-bag rice order)"
            className="h-9 px-3 border border-slate-300 rounded-lg"
          />
        </div>

        {gpsLogs.length === 0 ? (
          <p className="text-xs text-slate-400 py-3">
            No GPS salesman check-ins recorded yet. Click &ldquo;Log Live GPS Check-In&rdquo; to test device location capture.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2 px-3">Timestamp</th>
                  <th className="py-2 px-3">Staff</th>
                  <th className="py-2 px-3">Activity / Party</th>
                  <th className="py-2 px-3">GPS Coordinates</th>
                  <th className="py-2 px-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {gpsLogs.slice(0, 15).map((g) => (
                  <tr key={g.id}>
                    <td className="py-2 px-3 font-mono-num text-slate-500">
                      {new Date(g.timestamp).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2 px-3 font-semibold text-slate-900">{g.staffName}</td>
                    <td className="py-2 px-3">
                      <span className="capitalize font-medium text-slate-800">
                        {g.activityType.replace('_', ' ')}
                      </span>
                      {g.partyName && (
                        <span className="block text-[11px] text-slate-500">{g.partyName}</span>
                      )}
                    </td>
                    <td className="py-2 px-3 font-mono-num text-[#0B2545]">
                      {g.lat}, {g.lng}{' '}
                      <span className="text-slate-400">(±{g.accuracyMeters}m)</span>
                    </td>
                    <td className="py-2 px-3 text-slate-600">{g.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function SyncBackupsSecurityPanel({
  onFeedback,
}: {
  onFeedback: (msg: string, isError?: boolean) => void;
}) {
  const {
    user,
    isOnline,
    pendingSyncCount,
    cloudSyncing,
    lastCloudSync,
    lastCounterSync,
    liveSyncActive,
    isPrimaryAdmin,
    joinedStore,
    staffMembers,
    cloudInvites,
    issueDeviceInvite,
    connectedDevices,
    joinStoreWithCode,
    leaveJoinedStore,
    revokeDeviceAccess,
    restoreDeviceAccess,
    signOutGoogle,
    sendPhoneOtp,
    confirmPhoneOtp,
    cancelPhoneOtp,
    syncToCloud,
    pullFromCloud,
    autoBackups,
    createLocalSnapshot,
    restoreAutoBackup,
    exportBackupJson,
    importBackupJson,
    driveTokenReady,
    driveBackups,
    driveBusy,
    connectGoogleDrive,
    refreshDriveBackups,
    backupToGoogleDrive,
    restoreFromGoogleDrive,
    deleteGoogleDriveBackup,
    securityConfig,
    updateSecurityConfig,
    lockApp,
    registerBiometricLock,
  } = usePosStore();

  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const recaptchaContainerRef = useRef<HTMLDivElement | null>(null);
  const [newPasscode, setNewPasscode] = useState(securityConfig.passcode);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joiningBusy, setJoiningBusy] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [otpCodeInput, setOtpCodeInput] = useState('');
  const [phoneOtpBusy, setPhoneOtpBusy] = useState(false);
  const activeStaffOptions = useMemo(() => staffMembers.filter((s) => s.active), [staffMembers]);
  const [quickInviteStaffId, setQuickInviteStaffId] = useState<string>(() => {
    const firstNonOwner = staffMembers.find((s) => s.active && s.role !== 'owner');
    return firstNonOwner?.id || staffMembers[0]?.id || '';
  });
  const [quickInviteChannel, setQuickInviteChannel] = useState<'phone' | 'email'>('phone');
  const [quickInviteContact, setQuickInviteContact] = useState('');
  const [quickInviteBusy, setQuickInviteBusy] = useState(false);
  const [quickGeneratedSyncCode, setQuickGeneratedSyncCode] = useState<{
    staffName: string;
    targetContact: string;
    channel: 'email' | 'phone';
    fullSyncCode: string;
  } | null>(null);
  const pendingInvites = useMemo(
    () => cloudInvites.filter((inv) => inv.status === 'pending'),
    [cloudInvites],
  );
  const currentDevice = useMemo(() => detectCurrentDeviceInfo(), []);
  const [pendingConfirm, setPendingConfirm] = useState<
    | { type: 'overwrite_drive'; file: DriveBackupFile }
    | { type: 'delete_drive'; file: DriveBackupFile }
    | { type: 'restore_drive'; file: DriveBackupFile }
    | null
  >(null);

  async function handleConnectDrive() {
    try {
      const ok = await connectGoogleDrive();
      if (ok) {
        onFeedback('Connected Google account successfully. Live multi-device cloud sync is ready.');
      } else {
        onFeedback('Signed in, but Drive token was not returned. Retry Google sign-in.', true);
      }
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Google connection failed.', true);
    }
  }

  async function handleSendPhoneOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!phoneInput.trim()) {
      onFeedback('Enter your 10-digit mobile number or +91 number.', true);
      return;
    }
    if (!recaptchaContainerRef.current) {
      onFeedback('Security verification widget is loading. Please retry.', true);
      return;
    }
    setPhoneOtpBusy(true);
    try {
      const formattedPhone = await sendPhoneOtp(phoneInput, recaptchaContainerRef.current);
      setOtpSentTo(formattedPhone);
      setOtpCodeInput('');
      onFeedback(`OTP sent via SMS to ${formattedPhone}. Enter the 6-digit code below.`);
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Could not send OTP.', true);
    } finally {
      setPhoneOtpBusy(false);
    }
  }

  async function handleVerifyPhoneOtp(e: React.FormEvent) {
    e.preventDefault();
    if (otpCodeInput.trim().length < 6) {
      onFeedback('Enter the 6-digit OTP received on your phone.', true);
      return;
    }
    setPhoneOtpBusy(true);
    try {
      const signedInUser = await confirmPhoneOtp(otpCodeInput);
      setOtpSentTo(null);
      setOtpCodeInput('');
      setPhoneInput('');
      onFeedback(
        `Verified ${signedInUser.phoneNumber || 'Phone Number'}. Live multi-device cloud sync is ready.`,
      );
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Invalid or expired OTP.', true);
    } finally {
      setPhoneOtpBusy(false);
    }
  }

  function handleChangePhoneNumber() {
    cancelPhoneOtp();
    setOtpSentTo(null);
    setOtpCodeInput('');
  }

  async function handleQuickGenerateSyncCode(e: React.FormEvent) {
    e.preventDefault();
    const selectedId =
      activeStaffOptions.find((s) => s.id === quickInviteStaffId)?.id || activeStaffOptions[0]?.id;
    if (!selectedId) {
      onFeedback('Add at least one active staff account first.', true);
      return;
    }
    if (!quickInviteContact.trim()) {
      onFeedback(
        quickInviteChannel === 'phone'
          ? 'Enter the mobile number for the second device.'
          : 'Enter the Google email for the second device.',
        true,
      );
      return;
    }
    setQuickInviteBusy(true);
    try {
      const res = await issueDeviceInvite(selectedId, quickInviteContact);
      const staff = activeStaffOptions.find((s) => s.id === selectedId);
      setQuickGeneratedSyncCode({
        staffName: staff?.name || 'Staff Member',
        targetContact: res.targetContact,
        channel: res.channel,
        fullSyncCode: res.fullSyncCode,
      });
      setQuickInviteContact('');
      onFeedback(`Sync Code ${res.inviteCode} created for ${res.targetContact}.`);
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Unable to create Sync Code.', true);
    } finally {
      setQuickInviteBusy(false);
    }
  }

  async function handleCopySyncText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      onFeedback('Copied Sync Code to clipboard.');
    } catch {
      onFeedback('Select and copy the Sync Code manually.', true);
    }
  }

  async function handleJoinStore(e: React.FormEvent) {
    e.preventDefault();
    if (!joinCodeInput.trim()) {
      onFeedback('Paste the Store Sync Code from your Primary Admin.', true);
      return;
    }
    setJoiningBusy(true);
    try {
      const binding = await joinStoreWithCode(joinCodeInput);
      setJoinCodeInput('');
      onFeedback(
        `Connected this device (${currentDevice.deviceName}) to "${binding.businessName}" as ${getStaffRoleLabel(binding.role)}.`,
      );
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Unable to connect device.', true);
    } finally {
      setJoiningBusy(false);
    }
  }

  async function handleNewDriveBackup() {
    try {
      const file = await backupToGoogleDrive();
      onFeedback(`Saved backup "${file.name}" to your Google Drive.`);
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to upload Drive backup.', true);
    }
  }

  async function handleConfirmDriveAction() {
    if (!pendingConfirm) return;
    const action = pendingConfirm;
    setPendingConfirm(null);
    try {
      if (action.type === 'overwrite_drive') {
        const updated = await backupToGoogleDrive(action.file.id);
        onFeedback(`Overwrote Google Drive backup "${updated.name}".`);
      } else if (action.type === 'delete_drive') {
        await deleteGoogleDriveBackup(action.file.id);
        onFeedback(`Deleted "${action.file.name}" from Google Drive.`);
      } else if (action.type === 'restore_drive') {
        await restoreFromGoogleDrive(action.file.id);
        onFeedback(`Restored store database from Google Drive file "${action.file.name}".`);
      }
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Google Drive action failed.', true);
    }
  }

  async function handleEnableBiometric() {
    try {
      const ok = await registerBiometricLock();
      if (ok) {
        onFeedback('Device biometric / passkey unlock enabled for this terminal.');
      }
    } catch (err) {
      onFeedback(
        err instanceof Error
          ? err.message
          : 'Biometric setup unavailable on this browser/device. PIN lock remains active.',
        true,
      );
    }
  }

  return (
    <div className="space-y-5">
      {/* Multi-Device Live Sync + Data Encryption Security */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Multi-Device Live Sync &amp; Data Encryption
              </h3>
              <p className="text-xs text-slate-500">
                Connect Desktop billing counters with Android/iOS mobile devices for instant invoice, payment &amp; stock updates.
              </p>
            </div>
            {isOnline ? (
              <Cloud className="w-5 h-5 text-emerald-700" />
            ) : (
              <CloudOff className="w-5 h-5 text-amber-700" />
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-[11px] text-slate-500">Live Sync</p>
              <p className="font-bold text-slate-900 mt-0.5">
                {!isOnline ? 'Offline Mode' : liveSyncActive ? 'Live Encrypted' : 'Local Ready'}
              </p>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-[11px] text-slate-500">Encryption</p>
              <p className="font-bold font-mono-num text-slate-900 mt-0.5">TLS 1.3 · AES-256</p>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <p className="text-[11px] text-slate-500">Pending / Sync</p>
              <p className="font-bold font-mono-num text-slate-900 mt-0.5 truncate">
                {pendingSyncCount} · {lastCounterSync || 'Ready'}
              </p>
            </div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              Cloud Security Protection Active
            </p>
            <p>
              All invoices, stock updates, and payments sync over encrypted HTTPS/TLS 1.3 channels with AES-256 cloud storage and role-verified Firestore access rules.
            </p>
          </div>

          {user ? (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    {user.displayName || (user.phoneNumber ? 'Phone OTP Account' : 'Google Account')}
                  </p>
                  <p className="text-slate-500 font-mono-num">
                    {user.email || user.phoneNumber}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={signOutGoogle}
                  className="inline-flex items-center gap-1 text-rose-700 hover:underline font-medium"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>

              {joinedStore && (
                <div className="flex items-center justify-between gap-2 text-xs bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-sky-950 truncate">
                      Synced to: {joinedStore.businessName}
                    </p>
                    <p className="text-[11px] text-sky-800">
                      Role: {getStaffRoleLabel(joinedStore.role)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      leaveJoinedStore();
                      onFeedback('Disconnected this device from the shared store.');
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-white border border-rose-200 rounded hover:bg-rose-50 shrink-0"
                  >
                    Disconnect
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    syncToCloud()
                      .then(() => onFeedback('Synced business data across encrypted cloud.'))
                      .catch((e) => onFeedback(e instanceof Error ? e.message : 'Sync failed', true))
                  }
                  disabled={cloudSyncing || !isOnline}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg disabled:opacity-60"
                >
                  {cloudSyncing ? 'Syncing...' : 'Sync Now'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    pullFromCloud()
                      .then((ok) =>
                        onFeedback(
                          ok
                            ? 'Pulled latest store state from cloud.'
                            : 'No cloud snapshot found yet.',
                        ),
                      )
                      .catch((e) => onFeedback(e instanceof Error ? e.message : 'Pull failed', true))
                  }
                  disabled={cloudSyncing || !isOnline}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60"
                >
                  Pull from Cloud
                </button>
                {lastCloudSync && (
                  <span className="text-[11px] font-mono-num text-emerald-700">
                    Last sync: {lastCloudSync}
                  </span>
                )}
              </div>

              {!joinedStore && isPrimaryAdmin && (
                <div className="pt-2.5 border-t border-slate-200 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <Link2 className="w-3.5 h-3.5 text-[#0B2545]" />
                      Generate Store Sync Code (Invite Another Phone or Email)
                    </p>
                    <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setQuickInviteChannel('phone')}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${
                          quickInviteChannel === 'phone'
                            ? 'bg-[#0B2545] text-white'
                            : 'text-slate-600'
                        }`}
                      >
                        <Phone className="w-3 h-3" />
                        Phone No.
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickInviteChannel('email')}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${
                          quickInviteChannel === 'email'
                            ? 'bg-[#0B2545] text-white'
                            : 'text-slate-600'
                        }`}
                      >
                        <Mail className="w-3 h-3" />
                        Email
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Using the <strong>same</strong> account ({user.email || user.phoneNumber}) on another device? Just sign in there—no Sync Code needed. Generate a Sync Code here to connect a <strong>different</strong> staff Phone No. or Email.
                  </p>
                  <form onSubmit={handleQuickGenerateSyncCode} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <select
                      value={
                        activeStaffOptions.some((s) => s.id === quickInviteStaffId)
                          ? quickInviteStaffId
                          : activeStaffOptions[0]?.id || ''
                      }
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setQuickInviteStaffId(nextId);
                        const chosen = activeStaffOptions.find((s) => s.id === nextId);
                        if (chosen) {
                          if (quickInviteChannel === 'phone' && chosen.phone) {
                            setQuickInviteContact(chosen.phone);
                          } else if (quickInviteChannel === 'email' && chosen.email) {
                            setQuickInviteContact(chosen.email);
                          }
                        }
                      }}
                      className="sm:col-span-4 h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs"
                    >
                      {activeStaffOptions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.role === 'owner' ? '2nd Counter Admin' : getStaffRoleLabel(s.role)})
                        </option>
                      ))}
                    </select>
                    <input
                      type={quickInviteChannel === 'phone' ? 'tel' : 'email'}
                      value={quickInviteContact}
                      onChange={(e) => setQuickInviteContact(e.target.value)}
                      placeholder={
                        quickInviteChannel === 'phone'
                          ? '2nd Device Mobile (98XXXXXXXX)'
                          : '2nd Device Gmail (staff@gmail.com)'
                      }
                      className="sm:col-span-5 h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={quickInviteBusy || !isOnline}
                      className="sm:col-span-3 h-9 px-3 font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg whitespace-nowrap disabled:opacity-50"
                    >
                      {quickInviteBusy ? 'Creating...' : 'Get Sync Code'}
                    </button>
                  </form>

                  {quickGeneratedSyncCode && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg space-y-1.5">
                      <p className="font-bold text-emerald-950">
                        Sync Code for {quickGeneratedSyncCode.staffName} ({quickGeneratedSyncCode.targetContact}):
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <code className="font-mono-num font-bold text-xs text-[#0B2545] break-all">
                          {quickGeneratedSyncCode.fullSyncCode}
                        </code>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopySyncText(quickGeneratedSyncCode.fullSyncCode)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#0B2545] text-white rounded-md"
                          >
                            <Copy className="w-3 h-3" />
                            Copy Code
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopySyncText(
                                `KiranaSetu Store Sync Code for ${quickGeneratedSyncCode.staffName}\nSign in via ${quickGeneratedSyncCode.channel === 'phone' ? 'Phone OTP' : 'Google Email'} (${quickGeneratedSyncCode.targetContact})\nCode: ${quickGeneratedSyncCode.fullSyncCode}`,
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-700 text-white rounded-md"
                          >
                            <Copy className="w-3 h-3" />
                            Copy Instructions
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {pendingInvites.length > 0 && (
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold text-slate-600">
                        Active Pending Sync Codes ({pendingInvites.length})
                      </p>
                      <div className="space-y-1">
                        {pendingInvites.slice(0, 4).map((inv) => {
                          const code = `${inv.businessId}:${inv.inviteCode}`;
                          return (
                            <div
                              key={inv.inviteCode}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                            >
                              <div className="min-w-0">
                                <p className="font-mono-num text-[11px] font-semibold text-slate-900 truncate">
                                  {code}
                                </p>
                                <p className="text-[10px] text-slate-500 truncate font-mono-num">
                                  {inv.staffName} · {inv.invitedPhone || inv.invitedEmail || '—'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCopySyncText(code)}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#0B2545] bg-white border border-slate-300 rounded hover:bg-slate-100 shrink-0"
                              >
                                <Copy className="w-3 h-3" />
                                Copy
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {!joinedStore && (
                <form
                  onSubmit={handleJoinStore}
                  className="pt-2 border-t border-slate-200 space-y-1.5 text-xs"
                >
                  <label className="block font-semibold text-slate-700">
                    Connect This Mobile / Counter Device to Another Store
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Signed in as <strong className="font-mono-num">{user.email || user.phoneNumber}</strong>. Paste the Store Sync Code issued for this phone number or email.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value)}
                      placeholder="Paste Store Sync Code (e.g. pos_xxx:KS-ABC123)"
                      className="flex-1 h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={joiningBusy || !isOnline}
                      className="h-9 px-3.5 font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg whitespace-nowrap disabled:opacity-50"
                    >
                      {joiningBusy ? 'Connecting...' : 'Join Store'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#EA580C]" />
                    Sign in with Phone Number (OTP)
                  </p>
                  <span className="text-[10px] font-medium text-slate-500">
                    SMS Verification
                  </span>
                </div>

                {!otpSentTo ? (
                  <form onSubmit={handleSendPhoneOtp} className="flex items-center gap-2">
                    <input
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="Mobile No. (e.g. 9876543210 or +919876543210)"
                      className="flex-1 h-9 px-3 text-xs font-mono-num bg-white border border-slate-300 rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={phoneOtpBusy || !isOnline}
                      className="h-9 px-3.5 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg whitespace-nowrap disabled:opacity-50"
                    >
                      {phoneOtpBusy ? 'Sending OTP...' : 'Send OTP'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyPhoneOtp} className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                      <span>
                        OTP sent to <strong className="font-mono-num">{otpSentTo}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={handleChangePhoneNumber}
                        className="font-semibold text-[#0B2545] hover:underline"
                      >
                        Change Number
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCodeInput}
                        onChange={(e) => setOtpCodeInput(e.target.value.replace(/\D/g, ''))}
                        placeholder="Enter 6-digit OTP"
                        className="flex-1 h-9 px-3 text-xs font-mono-num bg-white border border-slate-300 rounded-lg tracking-widest"
                      />
                      <button
                        type="submit"
                        disabled={phoneOtpBusy || !isOnline}
                        className="h-9 px-3.5 text-xs font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg whitespace-nowrap disabled:opacity-50"
                      >
                        {phoneOtpBusy ? 'Verifying...' : 'Verify & Connect'}
                      </button>
                    </div>
                  </form>
                )}
                <div ref={recaptchaContainerRef} />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
                <OfficialGoogleSignInButton
                  onClick={handleConnectDrive}
                  busy={driveBusy}
                  label="Sign in with Google Email"
                />
                <p className="text-[11px] text-slate-500">
                  Admin creates invite code in <strong>Staff &amp; Roles</strong>; second device signs in above &amp; pastes code.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Passcode PIN & Biometric Lock */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Passcode PIN &amp; Biometric Security Lock
              </h3>
              <p className="text-xs text-slate-500">
                Protect store data when stepping away from the billing counter or mobile device.
              </p>
            </div>
            <Shield className="w-5 h-5 text-[#EA580C]" />
          </div>

          <label className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
            <span className="font-semibold text-slate-800">
              Require Passcode PIN when opening KiranaSetu
            </span>
            <input
              type="checkbox"
              checked={securityConfig.pinLockEnabled}
              onChange={(e) => {
                updateSecurityConfig({ pinLockEnabled: e.target.checked });
                onFeedback(
                  e.target.checked
                    ? 'Startup PIN lock enabled.'
                    : 'Startup PIN lock disabled.',
                );
              }}
              className="w-4 h-4 accent-orange-600"
            />
          </label>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label className="block font-medium text-slate-600 mb-1">
                Master Unlock Passcode (4–8 digits)
              </label>
              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value.replace(/\D/g, ''))}
                  className="w-full h-9 pl-8 pr-3 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (newPasscode.length < 4) {
                  onFeedback('Passcode must be at least 4 digits.', true);
                  return;
                }
                updateSecurityConfig({ passcode: newPasscode });
                onFeedback('Updated master unlock passcode.');
              }}
              className="h-9 px-3.5 bg-[#0B2545] text-white font-semibold rounded-lg whitespace-nowrap"
            >
              Update PIN
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleEnableBiometric}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <Fingerprint className="w-4 h-4 text-[#0B2545]" />
              {securityConfig.biometricEnabled
                ? 'Biometric Enabled (Re-register)'
                : 'Enable Fingerprint / Face ID'}
            </button>
            <button
              type="button"
              onClick={lockApp}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg"
            >
              <Lock className="w-4 h-4" />
              Lock Counter Now
            </button>
          </div>
        </div>
      </div>

      {/* Connected Devices Registry (Desktop, Android, iOS) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Connected Desktop &amp; Mobile Devices ({connectedDevices.length})
            </h3>
            <p className="text-xs text-slate-500">
              Every counter terminal and Android/iOS mobile linked to this company. Primary Admin can revoke any device instantly.
            </p>
          </div>
          <span className="text-xs font-mono-num text-slate-500">
            This Device: {currentDevice.deviceName}
          </span>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2 px-3">Device &amp; Platform</th>
                <th className="py-2 px-3">Account (Email / Phone)</th>
                <th className="py-2 px-3">Staff &amp; Role</th>
                <th className="py-2 px-3">Last Active</th>
                <th className="py-2 px-3">Status</th>
                {isPrimaryAdmin && <th className="py-2 px-3 text-right">Admin Control</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {connectedDevices.map((dev) => {
                const isThisDevice = dev.id === currentDevice.deviceId;
                const isMobile = dev.platform === 'android' || dev.platform === 'ios' || dev.platform === 'tablet';
                return (
                  <tr key={dev.id}>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        {isMobile ? (
                          <Smartphone className="w-4 h-4 text-[#0B2545] shrink-0" />
                        ) : (
                          <Monitor className="w-4 h-4 text-[#0B2545] shrink-0" />
                        )}
                        <div>
                          <p className="font-semibold text-slate-900">
                            {dev.deviceName}
                            {isThisDevice ? ' (Current)' : ''}
                          </p>
                          <p className="text-[11px] text-slate-500 uppercase font-mono-num">
                            {dev.platform}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600">
                      {dev.userEmail || dev.userPhone || '—'}
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-medium text-slate-900">{dev.staffName || 'Owner'}</p>
                      <p className="text-[11px] text-slate-500">
                        {getStaffRoleLabel(dev.staffRole)}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-500 whitespace-nowrap">
                      {new Date(dev.lastSeenAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-3 font-semibold">
                      <span className={dev.status === 'active' ? 'text-emerald-700' : 'text-rose-700'}>
                        {dev.status === 'active' ? 'Active' : 'Revoked'}
                      </span>
                    </td>
                    {isPrimaryAdmin && (
                      <td className="py-2.5 px-3 text-right">
                        {isThisDevice ? (
                          <span className="text-[11px] text-slate-400">Primary Terminal</span>
                        ) : dev.status === 'active' ? (
                          <button
                            type="button"
                            onClick={() =>
                              revokeDeviceAccess(dev.id)
                                .then(() => onFeedback(`Revoked device "${dev.deviceName}".`))
                                .catch((e) =>
                                  onFeedback(e instanceof Error ? e.message : 'Revoke failed', true),
                                )
                            }
                            className="px-2.5 py-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded hover:bg-rose-100"
                          >
                            Revoke Device
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              restoreDeviceAccess(dev.id)
                                .then(() => onFeedback(`Restored device "${dev.deviceName}".`))
                                .catch((e) =>
                                  onFeedback(e instanceof Error ? e.message : 'Restore failed', true),
                                )
                            }
                            className="px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                          >
                            Restore
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Google Drive Backup & Restore */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Google Drive Backups
            </h3>
            <p className="text-xs text-slate-500">
              Save full JSON snapshots directly to your Google Drive and restore on Windows Desktop or Android Mobile.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {!driveTokenReady ? (
              <OfficialGoogleSignInButton
                onClick={handleConnectDrive}
                busy={driveBusy}
                label="Connect Google Drive"
              />
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    refreshDriveBackups().catch((e) =>
                      onFeedback(e instanceof Error ? e.message : 'Refresh failed', true),
                    )
                  }
                  disabled={driveBusy}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh Drive List
                </button>
                <button
                  type="button"
                  onClick={handleNewDriveBackup}
                  disabled={driveBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg disabled:opacity-60"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {driveBusy ? 'Working...' : 'Backup to Google Drive'}
                </button>
              </>
            )}
          </div>
        </div>

        {driveTokenReady && (
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            {driveBackups.length === 0 ? (
              <p className="text-xs text-slate-500 p-4">
                No KiranaSetu backup files found in Google Drive yet. Click &ldquo;Backup to Google Drive&rdquo; to upload your first snapshot.
              </p>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-3">Drive File Name</th>
                    <th className="py-2 px-3">Modified</th>
                    <th className="py-2 px-3 text-right">Size</th>
                    <th className="py-2 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {driveBackups.map((f) => (
                    <tr key={f.id}>
                      <td className="py-2 px-3 font-mono-num font-semibold text-slate-900">
                        {f.name}
                      </td>
                      <td className="py-2 px-3 font-mono-num text-slate-500">
                        {f.modifiedTime ? new Date(f.modifiedTime).toLocaleString('en-IN') : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num text-slate-600">
                        {f.size ? `${Math.max(1, Math.round(Number(f.size) / 1024))} KB` : '—'}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPendingConfirm({ type: 'restore_drive', file: f })}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded hover:bg-emerald-100"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingConfirm({ type: 'overwrite_drive', file: f })}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 text-slate-700 rounded hover:bg-slate-200"
                          >
                            Overwrite
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingConfirm({ type: 'delete_drive', file: f })}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                            title="Delete Drive Backup"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Automatic Rolling Local Backups + Manual JSON Export/Restore */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Automatic Local Snapshots & JSON Backup
            </h3>
            <p className="text-xs text-slate-500">
              Rolling local snapshots save automatically during billing. Export or restore JSON anytime.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                createLocalSnapshot('Manual');
                onFeedback('Created local instant backup snapshot.');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B2545] bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              <HardDrive className="w-3.5 h-3.5" />
              Save Snapshot Now
            </button>
            <button
              type="button"
              onClick={exportBackupJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              <Download className="w-3.5 h-3.5" />
              Download JSON
            </button>
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  importBackupJson(await file.text());
                  onFeedback('Store backup JSON restored successfully.');
                } catch (err) {
                  onFeedback(
                    err instanceof Error ? err.message : 'Failed to restore JSON.',
                    true,
                  );
                } finally {
                  e.target.value = '';
                }
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              <Upload className="w-3.5 h-3.5" />
              Import JSON
            </button>
          </div>
        </div>

        {autoBackups.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {autoBackups.map((snap) => (
              <div
                key={snap.id}
                className="p-3 border border-slate-200 rounded-lg flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <History className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{snap.companyName}</span>
                  </div>
                  <p className="text-[11px] font-mono-num text-slate-500 mt-0.5">
                    {new Date(snap.createdAt).toLocaleString('en-IN')} · {snap.itemCount} items ·{' '}
                    {snap.invoiceCount} bills · {snap.sizeKb} KB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (restoreAutoBackup(snap.id)) {
                      onFeedback('Restored selected local auto-backup snapshot.');
                    }
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-[#0B2545] rounded-md shrink-0"
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Explicit Confirmation Modal for Google Drive Destructive / Overwrite / Restore Operations */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl text-xs">
            <h4 className="text-sm font-bold text-slate-900">
              {pendingConfirm.type === 'delete_drive'
                ? 'Delete Google Drive Backup File?'
                : pendingConfirm.type === 'overwrite_drive'
                  ? 'Overwrite Existing Google Drive Backup?'
                  : 'Restore Store Data from Google Drive?'}
            </h4>
            <p className="text-slate-600 leading-relaxed">
              {pendingConfirm.type === 'delete_drive' && (
                <>
                  Are you sure you want to permanently delete{' '}
                  <strong className="font-mono-num">{pendingConfirm.file.name}</strong> from your
                  Google Drive? This action cannot be undone.
                </>
              )}
              {pendingConfirm.type === 'overwrite_drive' && (
                <>
                  This will replace the contents of{' '}
                  <strong className="font-mono-num">{pendingConfirm.file.name}</strong> in Google
                  Drive with your current store database snapshot.
                </>
              )}
              {pendingConfirm.type === 'restore_drive' && (
                <>
                  This will replace your current active company data with the snapshot inside{' '}
                  <strong className="font-mono-num">{pendingConfirm.file.name}</strong>. Save a
                  local snapshot first if needed.
                </>
              )}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-3.5 py-2 font-medium text-slate-700 bg-slate-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDriveAction}
                className={`px-4 py-2 font-semibold text-white rounded-lg ${
                  pendingConfirm.type === 'delete_drive'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#0B2545] hover:bg-[#133863]'
                }`}
              >
                {pendingConfirm.type === 'delete_drive'
                  ? 'Confirm Delete'
                  : pendingConfirm.type === 'overwrite_drive'
                    ? 'Confirm Overwrite'
                    : 'Confirm Restore'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ImportTallyPanel({
  onFeedback,
}: {
  onFeedback: (msg: string, isError?: boolean) => void;
}) {
  const { dbState, activeCompany, bulkImportItems, bulkImportParties } = usePosStore();
  const itemFileRef = useRef<HTMLInputElement | null>(null);
  const partyFileRef = useRef<HTMLInputElement | null>(null);

  const [fromDate, setFromDate] = useState('2026-04-01');
  const [toDate, setToDate] = useState(todayISO());
  const [importLog, setImportLog] = useState<string[]>([]);

  const tallyPreview = useMemo(
    () =>
      buildTallyXml(dbState, {
        fromDate,
        toDate,
        companyName: activeCompany.name,
      }),
    [dbState, fromDate, toDate, activeCompany.name],
  );

  async function handleImportItems(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseItemsSpreadsheet(buf);
      setImportLog(parsed.warnings);
      if (parsed.items.length === 0) {
        onFeedback(
          parsed.warnings[0] ||
            `No valid items found in "${file.name}". Ensure there is an "Item Name" or "Name" column.`,
          true,
        );
        return;
      }
      const count = bulkImportItems(parsed.items);
      onFeedback(
        `Imported ${count} inventory item(s) from "${file.name}"${
          parsed.detectedSheet ? ` (${parsed.detectedSheet})` : ''
        }.${parsed.skippedRows > 0 ? ` (${parsed.skippedRows} row(s) skipped)` : ''}`,
      );
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to parse items file.', true);
    } finally {
      e.target.value = '';
    }
  }

  async function handleImportParties(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parsePartiesSpreadsheet(buf);
      setImportLog(parsed.warnings);
      if (parsed.parties.length === 0) {
        onFeedback(
          parsed.warnings[0] ||
            `No valid parties found in "${file.name}". Ensure there is a "Name" or "Party Name" column.`,
          true,
        );
        return;
      }
      const count = bulkImportParties(parsed.parties);
      onFeedback(
        `Imported ${count} party profile(s) from "${file.name}".${
          parsed.skippedRows > 0 ? ` (${parsed.skippedRows} row(s) skipped)` : ''
        }`,
      );
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to parse parties file.', true);
    } finally {
      e.target.value = '';
    }
  }

  function handleDownloadTallyXml() {
    const blob = new Blob([tallyPreview.xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = activeCompany.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24);
    a.download = `kiranasetu_tally_${safeName}_${todayISO()}.xml`;
    a.click();
    URL.revokeObjectURL(url);
    onFeedback(
      `Exported Tally XML with ${tallyPreview.stats.ledgerCount} ledgers and ${tallyPreview.stats.totalVouchers} vouchers.`,
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Bulk Excel Item & Party Importer */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Bulk Excel / CSV Item & Party Import
            </h3>
            <p className="text-xs text-slate-500">
              Import hundreds of products or customer/supplier ledgers from .xlsx, .xls, or .csv.
            </p>
          </div>
          <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
        </div>

        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5 text-xs">
          <p className="font-semibold text-slate-900">1. Bulk Import Inventory Items</p>
          <p className="text-slate-500">
            Matches existing items by Name or creates new SKUs with HSN, GST%, MRP, Retail/Wholesale rates & opening stock.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={downloadItemsExcelTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
            >
              <Download className="w-3.5 h-3.5" />
              Download Items .xlsx Template
            </button>
            <input
              ref={itemFileRef}
              type="file"
              accept=".xlsx,.xls,.csv,.tsv,.ods,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              onChange={handleImportItems}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => itemFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#0B2545] hover:bg-[#133863] rounded-lg"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Items Excel/CSV
            </button>
          </div>
        </div>

        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5 text-xs">
          <p className="font-semibold text-slate-900">2. Bulk Import Customers & Suppliers</p>
          <p className="text-slate-500">
            Imports party GSTIN, state code, credit limit, group, and opening Udhar / payable balances.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={downloadPartiesExcelTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
            >
              <Download className="w-3.5 h-3.5" />
              Download Parties .xlsx Template
            </button>
            <input
              ref={partyFileRef}
              type="file"
              accept=".xlsx,.xls,.csv,.tsv,.ods,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              onChange={handleImportParties}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => partyFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload Parties Excel/CSV
            </button>
          </div>
        </div>

        {importLog.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-[11px] text-amber-900 space-y-1 max-h-32 overflow-y-auto">
            {importLog.map((w, idx) => (
              <p key={idx}>{w}</p>
            ))}
          </div>
        )}
      </div>

      {/* Direct Tally XML Export for CAs */}
      <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Direct Tally XML Export for CAs
            </h3>
            <p className="text-xs text-slate-500">
              Generates TallyPrime / Tally.ERP 9 compatible XML with Ledger Masters & GST Vouchers.
            </p>
          </div>
          <FileText className="w-5 h-5 text-[#0B2545]" />
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-600 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full h-9 px-3 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-[11px] text-slate-500">Ledger Masters</p>
            <p className="font-bold font-mono-num text-slate-900">
              {tallyPreview.stats.ledgerCount}
            </p>
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-[11px] text-slate-500">Sales & Credit Notes</p>
            <p className="font-bold font-mono-num text-slate-900">
              {tallyPreview.stats.salesVoucherCount}
            </p>
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-[11px] text-slate-500">Purchase & Debit Notes</p>
            <p className="font-bold font-mono-num text-slate-900">
              {tallyPreview.stats.purchaseVoucherCount}
            </p>
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-[11px] text-slate-500">Receipts & Payments</p>
            <p className="font-bold font-mono-num text-slate-900">
              {tallyPreview.stats.receiptPaymentCount}
            </p>
          </div>
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            <p className="text-[11px] text-slate-500">Expense / Income</p>
            <p className="font-bold font-mono-num text-slate-900">
              {tallyPreview.stats.expenseVoucherCount}
            </p>
          </div>
          <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg">
            <p className="text-[11px] text-emerald-800">Total Vouchers</p>
            <p className="font-bold font-mono-num text-emerald-900">
              {tallyPreview.stats.totalVouchers}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownloadTallyXml}
          className="w-full h-10 inline-flex items-center justify-center gap-2 bg-[#0B2545] hover:bg-[#133863] text-white text-xs font-semibold rounded-lg"
        >
          <Download className="w-4 h-4" />
          Export TallyPrime XML ({tallyPreview.stats.totalVouchers} Vouchers)
        </button>

        <div className="flex items-start gap-2 text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
          <span>
            In TallyPrime, go to <strong>Import → Vouchers / Masters</strong> and select this XML file to import CGST, SGST, IGST, Sundry Debtors, Sundry Creditors & Cash/Bank entries.
          </span>
        </div>
      </div>
    </div>
  );
}
