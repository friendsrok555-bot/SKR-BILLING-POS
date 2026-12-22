import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Gift,
  Printer,
  Wallet,
  X,
} from 'lucide-react';
import { Party, ShopSettings, SplitPayment } from '../types/pos';
import { formatINR, round2 } from '../utils/posMath';
import { CustomerPartyPicker } from './CustomerPartyPicker';
import { handleSpaceAsTab } from '../utils/keyboardNav';

interface PosSettlementModalProps {
  open: boolean;
  onClose: () => void;
  grandTotal: number;
  mrpSavings: number;
  party: Party;
  customers?: Party[];
  walkInPartyName?: string;
  walkInPartyPhone?: string;
  onSelectParty?: (partyId: string) => void;
  onChangeWalkInParty?: (name: string, phone?: string) => void;
  onSaveNewParty?: (party: Omit<Party, 'id'>) => string;
  onUpdateParty?: (party: Omit<Party, 'id'>, existingId: string) => void;
  shop: ShopSettings;
  nextBillNumber: string;
  initialMode?: 'cash' | 'udhar';
  onConfirmSettle: (split: SplitPayment, cashTendered: number) => void;
}

export function PosSettlementModal({
  open,
  onClose,
  grandTotal,
  mrpSavings,
  party,
  customers = [],
  walkInPartyName = '',
  walkInPartyPhone = '',
  onSelectParty,
  onChangeWalkInParty,
  onSaveNewParty,
  onUpdateParty,
  shop,
  nextBillNumber,
  initialMode = 'cash',
  onConfirmSettle,
}: PosSettlementModalProps) {
  const [cash, setCash] = useState(0);
  const [loyaltyPtsToRedeem, setLoyaltyPtsToRedeem] = useState(0);
  const [udhar, setUdhar] = useState(0);
  const [cashTendered, setCashTendered] = useState(0);
  const [autoBalanceUdhar, setAutoBalanceUdhar] = useState(true);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const cashInputRef = useRef<HTMLInputElement | null>(null);

  const loyaltyEnabled = party.id !== 'pty_walkin' && shop.loyaltyEnabled !== false;
  const availLoyaltyPts = Math.max(0, party.loyaltyPoints ?? 0);
  const pointValue = Math.max(0.1, shop.loyaltyPointValue ?? 1);
  const earnPer100 = Math.max(0, shop.loyaltyEarnPer100 ?? 2);
  const maxRedeemablePts = loyaltyEnabled
    ? Math.min(availLoyaltyPts, Math.floor(grandTotal / pointValue))
    : 0;

  useEffect(() => {
    if (open) {
      const startCredit = initialMode === 'udhar';
      setCash(startCredit ? 0 : grandTotal);
      setLoyaltyPtsToRedeem(0);
      setUdhar(startCredit ? grandTotal : 0);
      setCashTendered(startCredit ? 0 : grandTotal);
      setAutoBalanceUdhar(true);
      setTimeout(() => {
        cashInputRef.current?.focus();
        cashInputRef.current?.select();
      }, 20);
    }
  }, [open, grandTotal, initialMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.altKey && (e.key === '1' || e.key.toLowerCase() === 'c')) {
        e.preventDefault();
        applyQuickMode('cash');
      } else if (e.altKey && (e.key === '2' || e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        applyQuickMode('udhar');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open) return null;

  const loyaltyRupees = loyaltyEnabled ? round2(loyaltyPtsToRedeem * pointValue) : 0;
  const paidNow = round2(cash);
  const netBillAfterLoyalty = round2(Math.max(0, grandTotal - loyaltyRupees));
  const effectiveUdhar = autoBalanceUdhar
    ? round2(Math.max(0, netBillAfterLoyalty - paidNow))
    : udhar;
  const allocated = round2(paidNow + loyaltyRupees + effectiveUdhar);
  const remaining = round2(grandTotal - allocated);
  const isOverpaid = round2(paidNow + loyaltyRupees) > round2(grandTotal + 0.05);
  const changeReturned = round2(Math.max(0, cashTendered - cash));

  const projectedBalance = round2(party.currentBalance + effectiveUdhar);
  const isWalkInUdhar = party.id === 'pty_walkin' && effectiveUdhar > 0;
  const exceedsCreditLimit =
    party.creditLimit > 0 && effectiveUdhar > 0 && projectedBalance > party.creditLimit;
  const pointsToEarn = loyaltyEnabled
    ? Math.floor((netBillAfterLoyalty / 100) * earnPer100)
    : 0;

  function applyQuickMode(mode: 'cash' | 'udhar') {
    const targetAmt = netBillAfterLoyalty;
    setAutoBalanceUdhar(true);
    setCash(mode === 'cash' ? targetAmt : 0);
    setUdhar(mode === 'udhar' ? targetAmt : 0);
    setCashTendered(mode === 'cash' ? targetAmt : 0);
    setTimeout(() => {
      cashInputRef.current?.focus();
      cashInputRef.current?.select();
    }, 10);
  }

  function handleLoyaltyToggle(useMax: boolean) {
    const nextPts = useMax ? maxRedeemablePts : 0;
    setLoyaltyPtsToRedeem(nextPts);
    const nextLoyaltyRupees = round2(nextPts * pointValue);
    const nextTarget = round2(Math.max(0, grandTotal - nextLoyaltyRupees));
    if (cash >= paidNow) {
      setCash(nextTarget);
      setCashTendered(nextTarget);
    }
  }

  function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (Math.abs(remaining) > 0.05 || isOverpaid) return;
    onConfirmSettle(
      {
        cash,
        upi: 0,
        card: 0,
        loyaltyRedeemed: loyaltyRupees > 0 ? loyaltyRupees : undefined,
        udhar: effectiveUdhar,
      },
      cashTendered,
    );
  }

  const activePartyDisplayName =
    party.id === 'pty_walkin' && walkInPartyName.trim()
      ? walkInPartyName.trim()
      : party.name;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div
        ref={modalRef}
        onKeyDown={(e) => handleSpaceAsTab(e, modalRef.current)}
        className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[94vh] flex flex-col overflow-hidden"
      >
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#0B2545] text-white shrink-0">
          <div>
            <h3 className="text-base font-semibold">Settle Bill &amp; Print Receipt (F9)</h3>
            <p className="text-xs text-slate-300 font-mono-num">
              {nextBillNumber} · {activePartyDisplayName}
              {loyaltyEnabled ? ` · Loyalty: ${availLoyaltyPts} pts` : ''}
            </p>
          </div>
          <button
            type="button"
            data-skip-space-nav="true"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="p-5 space-y-3.5 overflow-y-auto">
          {customers.length > 0 && onSelectParty && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1">
              <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Customer / Party Name
              </label>
              <CustomerPartyPicker
                customers={customers}
                selectedPartyId={party.id}
                walkInPartyName={walkInPartyName}
                walkInPartyPhone={walkInPartyPhone}
                defaultStateCode={shop.stateCode}
                onSelectParty={onSelectParty}
                onChangeWalkInParty={onChangeWalkInParty ?? (() => {})}
                onSaveNewParty={onSaveNewParty ?? (() => party.id)}
                onUpdateParty={onUpdateParty}
                compact
              />
            </div>
          )}

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-500">Total Bill Amount</p>
                <p className="text-2xl font-bold text-slate-900 font-mono-num">{formatINR(grandTotal)}</p>
              </div>
              {effectiveUdhar > 0 ? (
                <div className="text-right font-mono-num">
                  <p className="text-xs font-semibold text-emerald-700">
                    Cash Paid: {formatINR(paidNow + loyaltyRupees)}
                  </p>
                  <p className="text-sm font-bold text-orange-700">
                    Credit Due: {formatINR(effectiveUdhar)}
                  </p>
                </div>
              ) : mrpSavings > 0 ? (
                <div className="text-right">
                  <p className="text-[11px] text-emerald-700 font-medium">Customer Saved</p>
                  <p className="text-sm font-semibold text-emerald-700 font-mono-num">
                    {formatINR(mrpSavings)}
                  </p>
                </div>
              ) : null}
            </div>

            {(party.currentBalance !== 0 || effectiveUdhar > 0 || party.id !== 'pty_walkin') && (
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs font-mono-num">
                <span className="text-slate-600">
                  Previous Balance: <strong className="text-slate-900">{formatINR(party.currentBalance)}</strong>
                </span>
                <span className="text-[#0B2545]">
                  Current Balance:{' '}
                  <strong className={projectedBalance > 0 ? 'text-orange-700' : 'text-emerald-700'}>
                    {formatINR(projectedBalance)}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {loyaltyEnabled && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Gift className="w-4 h-4 text-orange-600 shrink-0" />
                <div>
                  <span className="font-semibold text-slate-900">
                    Loyalty: <span className="font-mono-num">{availLoyaltyPts} pts</span> ({formatINR(availLoyaltyPts * pointValue)})
                  </span>
                  <span className="block text-[10px] text-slate-600 font-mono-num">
                    Will earn +{pointsToEarn} pts on this bill
                  </span>
                </div>
              </div>
              {maxRedeemablePts > 0 && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="0"
                    max={maxRedeemablePts}
                    value={loyaltyPtsToRedeem}
                    onChange={(e) => {
                      const pts = Math.min(
                        maxRedeemablePts,
                        Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      );
                      setLoyaltyPtsToRedeem(pts);
                    }}
                    aria-label="Redeem loyalty points"
                    className="w-16 px-2 py-1 text-center font-mono-num bg-white border border-amber-300 rounded text-xs"
                  />
                  <button
                    type="button"
                    data-skip-space-nav="true"
                    onClick={() => handleLoyaltyToggle(loyaltyPtsToRedeem < maxRedeemablePts)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold border whitespace-nowrap ${
                      loyaltyPtsToRedeem > 0
                        ? 'bg-orange-600 text-white border-orange-600'
                        : 'bg-white text-orange-800 border-amber-300 hover:bg-amber-100'
                    }`}
                  >
                    {loyaltyPtsToRedeem > 0 ? 'Clear Pts' : `Redeem ${maxRedeemablePts}`}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Quick Payment Mode Buttons: Cash & Credit only */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => applyQuickMode('cash')}
              title="Cash (Alt+C)"
              aria-keyshortcuts="Alt+C Alt+1"
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-semibold ${
                cash === netBillAfterLoyalty && effectiveUdhar === 0
                  ? 'border-[#0B2545] bg-[#0B2545] text-white'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Banknote className="w-4 h-4" />
              <span>Cash</span>
              <kbd className="px-1 py-0.5 text-[10px] font-mono-num font-medium leading-none rounded bg-black/10">
                Alt+C
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => applyQuickMode('udhar')}
              title="Credit (Alt+K)"
              aria-keyshortcuts="Alt+K Alt+2"
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-semibold ${
                effectiveUdhar > 0
                  ? 'border-orange-600 bg-orange-600 text-white'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Wallet className="w-4 h-4" />
              <span>Credit</span>
              <kbd className="px-1 py-0.5 text-[10px] font-mono-num font-medium leading-none rounded bg-black/10">
                Alt+K
              </kbd>
            </button>
          </div>

          <label className="flex items-center justify-between gap-2 bg-orange-50/70 border border-orange-200 rounded-lg px-3 py-2 cursor-pointer">
            <span className="text-xs font-medium text-slate-800">
              Auto-add unpaid balance to Credit (e.g. ₹60 cash → ₹40 credit)
            </span>
            <input
              type="checkbox"
              checked={autoBalanceUdhar}
              onChange={(e) => {
                const checked = e.target.checked;
                setAutoBalanceUdhar(checked);
                if (checked) {
                  setUdhar(round2(Math.max(0, netBillAfterLoyalty - paidNow)));
                }
              }}
              className="w-4 h-4 accent-orange-600"
            />
          </label>

          {/* Cash & Credit Inputs */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Amount Received (₹)</label>
              <input
                ref={cashInputRef}
                type="number"
                min="0"
                step="any"
                value={cash}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const v = Math.max(0, Number(e.target.value) || 0);
                  setCash(v);
                  setCashTendered(v);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Balance / Credit (₹)
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={effectiveUdhar}
                disabled={autoBalanceUdhar}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setUdhar(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num disabled:bg-orange-50 disabled:border-orange-300 disabled:text-orange-800 disabled:font-bold"
              />
            </div>
          </div>

          {cash > 0 && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Cash Tendered (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={cashTendered}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setCashTendered(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5 flex flex-col justify-center">
                <span className="text-[11px] text-emerald-700">Change to Return</span>
                <span className="text-base font-bold text-emerald-800 font-mono-num">
                  {formatINR(changeReturned)}
                </span>
              </div>
            </div>
          )}

          {(isOverpaid || Math.abs(remaining) > 0.05) && (
            <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 font-mono-num">
              {isOverpaid
                ? `Paid amount (${formatINR(paidNow + loyaltyRupees)}) exceeds bill total (${formatINR(grandTotal)}). Put extra cash in "Cash Tendered" for change.`
                : `Amount mismatch: Remaining ${formatINR(remaining)}`}
            </div>
          )}

          {isWalkInUdhar && (
            <div className="space-y-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  Select customer for <strong>{formatINR(effectiveUdhar)} Credit</strong> tracking (currently Walk-in):
                </span>
              </div>
              {customers.length > 0 && onSelectParty && (
                <select
                  value={party.id}
                  onChange={(e) => onSelectParty(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-medium bg-white border border-amber-300 rounded-md text-slate-900"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.currentBalance > 0 ? `(Existing Due ₹${c.currentBalance})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {exceedsCreditLimit && !isWalkInUdhar && (
            <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                Credit Limit Alert: New balance {formatINR(projectedBalance)} exceeds {party.name}&apos;s limit of {formatINR(party.creditLimit)}.
              </span>
            </div>
          )}

          <div className="pt-1 space-y-2">
            <button
              type="submit"
              disabled={Math.abs(remaining) > 0.05 || isOverpaid}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-orange-600 rounded-lg hover:bg-orange-700 disabled:opacity-40"
            >
              <Printer className="w-4 h-4 shrink-0" />
              {effectiveUdhar > 0 && paidNow + loyaltyRupees > 0
                ? `Save (${formatINR(paidNow + loyaltyRupees, 0)} Cash + ${formatINR(effectiveUdhar, 0)} Credit)`
                : effectiveUdhar === netBillAfterLoyalty && netBillAfterLoyalty > 0
                  ? `Save Credit (${formatINR(effectiveUdhar, 0)})`
                  : 'Confirm Cash & Print (Enter)'}
            </button>
            <p className="text-[10px] text-slate-400 font-mono-num text-center">
              Alt+1 Cash · Alt+2 Credit · Enter Save
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
