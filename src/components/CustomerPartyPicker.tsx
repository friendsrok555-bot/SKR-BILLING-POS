import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Edit3,
  Phone,
  Search,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { CustomerSegment, Party } from '../types/pos';
import { formatINR } from '../utils/posMath';

interface CustomerPartyPickerProps {
  customers: Party[];
  selectedPartyId: string;
  walkInPartyName: string;
  walkInPartyPhone?: string;
  defaultStateCode: string;
  onSelectParty: (partyId: string) => void;
  onChangeWalkInParty: (name: string, phone?: string) => void;
  onSaveNewParty: (party: Omit<Party, 'id'>) => string;
  onUpdateParty?: (party: Omit<Party, 'id'>, existingId: string) => void;
  onCommitEnter?: () => void;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
  compact?: boolean;
  placeholder?: string;
}

export function CustomerPartyPicker({
  customers,
  selectedPartyId,
  walkInPartyName,
  walkInPartyPhone = '',
  defaultStateCode,
  onSelectParty,
  onChangeWalkInParty,
  onSaveNewParty,
  onUpdateParty,
  onCommitEnter,
  triggerRef,
  compact = false,
  placeholder = 'Customer / Party Name',
}: CustomerPartyPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [creating, setCreating] = useState(false);
  const [editingPartyTarget, setEditingPartyTarget] = useState<Party | null>(null);

  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newGstin, setNewGstin] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newStateCode, setNewStateCode] = useState(defaultStateCode);
  const [newCreditLimit, setNewCreditLimit] = useState('');
  const [newSegment, setNewSegment] = useState<CustomerSegment>('retail');
  const [formError, setFormError] = useState('');

  const [walkInPhoneDraft, setWalkInPhoneDraft] = useState(walkInPartyPhone);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const newNameRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setWalkInPhoneDraft(walkInPartyPhone);
  }, [walkInPartyPhone]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setCreating(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const selectedParty = useMemo(
    () => customers.find((c) => c.id === selectedPartyId) || customers[0],
    [customers, selectedPartyId],
  );

  const filteredCustomers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.gstin || '').toLowerCase().includes(q),
    );
  }, [customers, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, open]);

  const trimmedQuery = query.trim();
  const hasExactMatch = useMemo(() => {
    if (!trimmedQuery) return true;
    const q = trimmedQuery.toLowerCase();
    return customers.some((c) => c.name.toLowerCase() === q);
  }, [customers, trimmedQuery]);

  const isCustomBillName = selectedPartyId === 'pty_walkin' && Boolean(walkInPartyName.trim());
  const displayLabel = isCustomBillName
    ? walkInPartyName.trim()
    : selectedParty?.id === 'pty_walkin'
      ? 'Counter Sale (Walk-In)'
      : selectedParty?.name || 'Counter Sale (Walk-In)';

  function openDropdown(startCreating = false, editParty?: Party) {
    setOpen(true);
    setFormError('');
    if (editParty) {
      setCreating(true);
      setEditingPartyTarget(editParty);
      setNewName(editParty.name);
      setNewPhone(editParty.phone || '');
      setNewGstin(editParty.gstin || '');
      setNewAddress(editParty.address || '');
      setNewStateCode(editParty.stateCode || defaultStateCode);
      setNewCreditLimit(String(editParty.creditLimit ?? 0));
      setNewSegment(editParty.segment);
      setTimeout(() => newNameRef.current?.focus(), 10);
    } else if (startCreating) {
      setCreating(true);
      setEditingPartyTarget(null);
      setNewName(trimmedQuery || (isCustomBillName ? walkInPartyName.trim() : ''));
      setNewPhone(walkInPhoneDraft);
      setNewGstin('');
      setNewAddress('');
      setNewStateCode(defaultStateCode);
      setNewCreditLimit('5000');
      setNewSegment('retail');
      setTimeout(() => newNameRef.current?.focus(), 10);
    } else {
      setCreating(false);
      setEditingPartyTarget(null);
      setQuery('');
      setTimeout(() => searchRef.current?.focus(), 10);
    }
  }

  function handlePickParty(party: Party) {
    onChangeWalkInParty('', '');
    onSelectParty(party.id);
    setOpen(false);
    setCreating(false);
    setEditingPartyTarget(null);
    setQuery('');
    onCommitEnter?.();
  }

  function handleApplyWalkInName(name: string, phone?: string) {
    onSelectParty('pty_walkin');
    onChangeWalkInParty(name.trim(), (phone ?? walkInPhoneDraft).trim());
    setOpen(false);
    setCreating(false);
    setEditingPartyTarget(null);
    setQuery('');
    onCommitEnter?.();
  }

  function handleSavePartySubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanedName = newName.trim();
    if (!cleanedName) {
      setFormError('Enter customer or party name.');
      return;
    }

    if (editingPartyTarget && onUpdateParty) {
      const parsedLimit = Number(newCreditLimit);
      onUpdateParty(
        {
          ...editingPartyTarget,
          name: cleanedName,
          phone: newPhone.trim(),
          gstin: newGstin.trim().toUpperCase() || undefined,
          address: newAddress.trim() || undefined,
          stateCode: newStateCode.trim() || editingPartyTarget.stateCode || defaultStateCode,
          creditLimit: Number.isFinite(parsedLimit) && parsedLimit >= 0 ? parsedLimit : editingPartyTarget.creditLimit,
          segment: editingPartyTarget.kind === 'supplier' ? editingPartyTarget.segment : newSegment,
        },
        editingPartyTarget.id,
      );
      onChangeWalkInParty('', '');
      onSelectParty(editingPartyTarget.id);
      setOpen(false);
      setCreating(false);
      setEditingPartyTarget(null);
      setQuery('');
      onCommitEnter?.();
      return;
    }

    const newId = onSaveNewParty({
      kind: 'customer',
      segment: newSegment,
      name: cleanedName,
      phone: newPhone.trim(),
      gstin: newGstin.trim().toUpperCase() || undefined,
      address: newAddress.trim() || undefined,
      stateCode: newStateCode.trim() || defaultStateCode,
      creditLimit:
        newCreditLimit !== '' && Number.isFinite(Number(newCreditLimit))
          ? Math.max(0, Number(newCreditLimit))
          : newSegment === 'wholesale'
            ? 25000
            : newSegment === 'udhar'
              ? 10000
              : 5000,
      currentBalance: 0,
      loyaltyPoints: 0,
    });
    onChangeWalkInParty('', '');
    onSelectParty(newId);
    setOpen(false);
    setCreating(false);
    setEditingPartyTarget(null);
    setQuery('');
    setNewName('');
    setNewPhone('');
    setNewGstin('');
    setNewAddress('');
    onCommitEnter?.();
  }

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="flex items-center gap-1.5">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => (open ? setOpen(false) : openDropdown(false))}
          aria-label={placeholder}
          className={`flex-1 min-w-0 flex items-center justify-between gap-2 text-left bg-white border rounded-lg transition-colors hover:border-[#0B2545] focus:outline-none focus:ring-2 focus:ring-[#0B2545] ${
            compact ? 'h-8 px-2.5 text-xs' : 'h-9 px-2.5 text-xs'
          } ${
            isCustomBillName || (selectedParty && selectedParty.id !== 'pty_walkin')
              ? 'border-[#0B2545]/40 text-slate-900'
              : 'border-slate-200 text-slate-700'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0 flex-1">
            <UserCheck className="w-3.5 h-3.5 text-[#0B2545] shrink-0" />
            <span className="font-semibold truncate">{displayLabel}</span>
            {isCustomBillName && (
              <span className="text-[10px] font-medium text-[#EA580C] shrink-0">
                (Bill Name)
              </span>
            )}
            {!isCustomBillName && selectedParty && selectedParty.currentBalance > 0 && (
              <span className="text-[10px] font-mono-num text-amber-700 shrink-0">
                (Due {formatINR(selectedParty.currentBalance, 0)})
              </span>
            )}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        </button>

        {(isCustomBillName || selectedPartyId !== 'pty_walkin') && (
          <button
            type="button"
            onClick={() => {
              onChangeWalkInParty('', '');
              onSelectParty('pty_walkin');
            }}
            title="Reset to Walk-In Counter Sale"
            aria-label="Reset customer to walk-in"
            className={`rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 ${
              compact ? 'w-8 h-8' : 'w-9 h-9'
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        {onUpdateParty && !isCustomBillName && selectedParty && selectedParty.id !== 'pty_walkin' && (
          <button
            type="button"
            onClick={() => openDropdown(false, selectedParty)}
            title={`Edit ${selectedParty.name} details`}
            aria-label={`Edit ${selectedParty.name} details`}
            className={`inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors ${
              compact ? 'h-8 px-2' : 'h-9 px-2.5'
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Edit</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => openDropdown(true)}
          title="Add new customer or party"
          className={`inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-[#0B2545] hover:text-white hover:border-[#0B2545] text-[#0B2545] font-semibold text-xs whitespace-nowrap shrink-0 transition-colors ${
            compact ? 'h-8 px-2' : 'h-9 px-2.5'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">New</span>
        </button>
      </div>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 z-40 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden min-w-[270px]">
          {!creating ? (
            <>
              <div className="p-2 border-b border-slate-100 bg-slate-50/70">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={searchRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setActiveIdx((prev) =>
                          Math.min(Math.max(0, filteredCustomers.length - 1), prev + 1),
                        );
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setActiveIdx((prev) => Math.max(0, prev - 1));
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setOpen(false);
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        if (filteredCustomers[activeIdx]) {
                          handlePickParty(filteredCustomers[activeIdx]);
                        } else if (trimmedQuery) {
                          handleApplyWalkInName(trimmedQuery);
                        }
                      }
                    }}
                    placeholder="Type customer / party name or phone..."
                    className="w-full h-8 pl-8 pr-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
                  />
                </div>
              </div>

              {trimmedQuery && !hasExactMatch && (
                <div className="p-1.5 border-b border-slate-100 bg-orange-50/60 space-y-1">
                  <button
                    type="button"
                    onClick={() => handleApplyWalkInName(trimmedQuery)}
                    className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs font-semibold text-[#0B2545] hover:bg-orange-100/70 rounded-lg"
                  >
                    <span className="truncate">
                      Use &ldquo;{trimmedQuery}&rdquo; on this bill
                    </span>
                    <span className="text-[10px] text-[#EA580C] shrink-0">One-time</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openDropdown(true)}
                    className="w-full flex items-center gap-1.5 px-2.5 py-1.5 text-left text-xs font-semibold text-[#EA580C] hover:bg-orange-100/70 rounded-lg"
                  >
                    <UserPlus className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Save &ldquo;{trimmedQuery}&rdquo; as New Party</span>
                  </button>
                </div>
              )}

              <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                {filteredCustomers.length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-slate-500">
                    No saved party matching &ldquo;{trimmedQuery}&rdquo;
                  </p>
                ) : (
                  filteredCustomers.map((c, idx) => {
                    const isSelected = !isCustomBillName && c.id === selectedPartyId;
                    const isHighlighted = idx === activeIdx;
                    return (
                      <div
                        key={c.id}
                        onMouseEnter={() => setActiveIdx(idx)}
                        className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                          isHighlighted
                            ? 'bg-slate-100'
                            : isSelected
                              ? 'bg-slate-50'
                              : 'hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handlePickParty(c)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-900 truncate">
                              {c.id === 'pty_walkin' ? 'Counter Sale (Walk-In)' : c.name}
                            </span>
                            {c.segment === 'wholesale' && (
                              <span className="text-[10px] font-semibold text-[#EA580C] shrink-0">
                                Wholesale
                              </span>
                            )}
                          </div>
                          {c.phone && c.id !== 'pty_walkin' && (
                            <p className="text-[10px] font-mono-num text-slate-500 flex items-center gap-1 mt-0.5">
                              <Phone className="w-2.5 h-2.5" />
                              {c.phone}
                              {c.gstin ? ` · ${c.gstin}` : ''}
                            </p>
                          )}
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {c.currentBalance > 0 && (
                            <span className="text-[10px] font-mono-num font-semibold text-amber-800">
                              Due {formatINR(c.currentBalance, 0)}
                            </span>
                          )}
                          {isSelected && <Check className="w-3.5 h-3.5 text-[#0B2545]" />}
                          {onUpdateParty && c.id !== 'pty_walkin' && (
                            <button
                              type="button"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                openDropdown(false, c);
                              }}
                              title={`Edit ${c.name}`}
                              aria-label={`Edit ${c.name}`}
                              className="p-1 text-slate-400 hover:text-[#0B2545] hover:bg-white rounded"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {isCustomBillName && (
                <div className="p-2 border-t border-slate-100 bg-slate-50 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="tel"
                    value={walkInPhoneDraft}
                    onChange={(e) => {
                      setWalkInPhoneDraft(e.target.value);
                      onChangeWalkInParty(walkInPartyName, e.target.value);
                    }}
                    placeholder="Bill phone (optional)"
                    className="flex-1 h-7 px-2 text-[11px] font-mono-num bg-white border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-[#0B2545]"
                  />
                </div>
              )}

              <div className="p-1.5 border-t border-slate-100 bg-slate-50/70">
                <button
                  type="button"
                  onClick={() => openDropdown(true)}
                  className="w-full py-1.5 px-2.5 text-xs font-semibold text-[#0B2545] hover:bg-slate-200/70 rounded-lg flex items-center justify-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Add New Customer / Party
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={handleSavePartySubmit} className="p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0B2545]">
                  {editingPartyTarget ? 'Edit Party Details' : 'New Customer / Party'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCreating(false);
                    setEditingPartyTarget(null);
                  }}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-900"
                >
                  Back to list
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Customer / Party Name *
                </label>
                <input
                  ref={newNameRef}
                  type="text"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    setFormError('');
                  }}
                  placeholder="e.g. Ramesh Traders / Amit Verma"
                  className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Mobile No.
                  </label>
                  <input
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="98XXXXXXXX"
                    className="w-full h-8 px-2.5 text-xs font-mono-num bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    GSTIN (Opt.)
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={newGstin}
                    onChange={(e) => setNewGstin(e.target.value.toUpperCase())}
                    placeholder="27ABCDE..."
                    className="w-full h-8 px-2.5 text-xs font-mono-num uppercase bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Address (Opt.)
                  </label>
                  <input
                    type="text"
                    value={newAddress}
                    onChange={(e) => setNewAddress(e.target.value)}
                    placeholder="Shop / Area, City"
                    className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    State Code
                  </label>
                  <input
                    type="text"
                    maxLength={2}
                    value={newStateCode}
                    onChange={(e) => setNewStateCode(e.target.value)}
                    placeholder="27"
                    className="w-full h-8 px-2.5 text-xs font-mono-num bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 items-end">
                <div className="col-span-2">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Party Segment
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded-lg">
                    {(['retail', 'wholesale', 'udhar'] as CustomerSegment[]).map((seg) => (
                      <button
                        key={seg}
                        type="button"
                        onClick={() => setNewSegment(seg)}
                        className={`py-1 text-[11px] font-semibold rounded-md capitalize transition-colors ${
                          newSegment === seg
                            ? 'bg-[#0B2545] text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {seg}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Credit Limit (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={newCreditLimit}
                    onChange={(e) => setNewCreditLimit(e.target.value)}
                    className="w-full h-8 px-2 text-xs font-mono-num bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B2545]"
                  />
                </div>
              </div>

              {formError && <p className="text-[11px] text-rose-600 font-medium">{formError}</p>}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setEditingPartyTarget(null);
                  }}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#EA580C] hover:bg-orange-700 rounded-lg"
                >
                  {editingPartyTarget ? 'Update Party' : 'Save & Select'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
