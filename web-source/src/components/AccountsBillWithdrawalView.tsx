import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Landmark,
  Receipt,
  RotateCcw,
  Save,
  Search,
  Users,
  X,
} from 'lucide-react';
import type { AccountsBill, AllocationDatabase } from '../types/allocation';
import {
  ACCOUNTS_MONTHS,
  calcBillTotals,
  currentMxMonth,
  detectAccountsMonthFromDate,
  ensureAccountsData,
  formatInrZeroBn,
} from '../shared/accountsEngine';
import { bnToEnDigits, toBnDigits } from '../shared/bnUtils';

type ActionResult = { ok: boolean; billId?: string; message?: string; error?: string };

interface AccountsBillWithdrawalViewProps {
  db: AllocationDatabase;
  fy: string;
  onSaveBill: (bill: Omit<AccountsBill, 'id' | 'createdAt'> & { id?: string }) => ActionResult;
  onNotify?: (ok: boolean, text: string) => void;
}

export const AccountsBillWithdrawalView: React.FC<AccountsBillWithdrawalViewProps> = ({
  db,
  fy,
  onSaveBill,
  onNotify,
}) => {
  const accounts = useMemo(
    () => ensureAccountsData(db.accounts, db.officer),
    [db.accounts, db.officer]
  );
  const normFy = bnToEnDigits(fy).trim();

  const sectorNameByCode = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of accounts.sectors) {
      m.set(bnToEnDigits(s.code).trim(), s.name);
    }
    return m;
  }, [accounts.sectors]);

  const [listMode, setListMode] = useState<'pending' | 'withdrawn'>('pending');
  const [searchTerm, setSearchTerm] = useState('');

  const [activeBill, setActiveBill] = useState<AccountsBill | null>(null);
  const [withdrawDate, setWithdrawDate] = useState('');
  const [token, setToken] = useState('');
  const [tokenDate, setTokenDate] = useState('');
  const [withdrawMonth, setWithdrawMonth] = useState<string>(() => currentMxMonth());

  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const fyBillsLatestFirst = useMemo(() => {
    return accounts.bills
      .map((b, idx) => ({ b, idx }))
      .filter(({ b }) => bnToEnDigits(b.fy).trim() === normFy)
      .sort((a, b) => {
        const ca = String(a.b.createdAt || '');
        const cb = String(b.b.createdAt || '');
        if (ca && cb && ca !== cb) return ca < cb ? 1 : -1;
        return b.idx - a.idx;
      })
      .map(({ b }) => b);
  }, [accounts.bills, normFy]);

  const pendingBills = useMemo(
    () => fyBillsLatestFirst.filter((b) => !b.withdrawn),
    [fyBillsLatestFirst]
  );

  const withdrawnBills = useMemo(
    () => fyBillsLatestFirst.filter((b) => Boolean(b.withdrawn)),
    [fyBillsLatestFirst]
  );

  const visibleBills = useMemo(() => {
    const base = listMode === 'pending' ? pendingBills : withdrawnBills;
    const q = searchTerm.trim().toLowerCase();
    if (!q) return base;
    const qEn = bnToEnDigits(q);
    return base.filter((b) => {
      const code = bnToEnDigits(b.code || '').trim();
      const sName = (sectorNameByCode.get(code) || b.title || '').toLowerCase();
      const breakdownMatch = (b.salaryBreakdown || []).some(
        (sb) =>
          bnToEnDigits(sb.code).includes(qEn) ||
          toBnDigits(sb.code).includes(q) ||
          sb.name.toLowerCase().includes(q)
      );
      const empMatch = (b.salaryEmployeeNames || []).some((n) => n.toLowerCase().includes(q));
      return (
        code.toLowerCase().includes(qEn) ||
        toBnDigits(code).includes(q) ||
        sName.includes(q) ||
        String(b.title || '').toLowerCase().includes(q) ||
        String(b.voucher || '').toLowerCase().includes(q) ||
        String(b.payee || '').toLowerCase().includes(q) ||
        String(b.token || '').toLowerCase().includes(q) ||
        breakdownMatch ||
        empMatch
      );
    });
  }, [listMode, pendingBills, withdrawnBills, searchTerm, sectorNameByCode]);

  const openBillForWithdraw = (b: AccountsBill) => {
    const initWithdrawDate = b.withdrawDate || b.tokenDate || '';
    const detected = detectAccountsMonthFromDate(initWithdrawDate || b.voucherDate || '');
    setActiveBill(b);
    setWithdrawDate(initWithdrawDate);
    setToken(b.token || '');
    setTokenDate(b.tokenDate || initWithdrawDate);
    setWithdrawMonth(b.withdrawMonth || detected || currentMxMonth());
  };

  const handleWithdrawDateChange = (val: string) => {
    const prevDate = withdrawDate;
    setWithdrawDate(val);
    if (!tokenDate || tokenDate === prevDate) {
      setTokenDate(val);
    }
    const detected = detectAccountsMonthFromDate(val);
    if (detected) {
      setWithdrawMonth(detected);
    }
  };

  const handleSaveWithdrawal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBill) return;
    if (!withdrawDate.trim() && !tokenDate.trim()) {
      onNotify?.(false, 'বিল উত্তোলনের তারিখ অথবা টোকেন তারিখ লিখুন।');
      return;
    }
    if (!token.trim()) {
      onNotify?.(false, 'টোকেন নং লিখুন।');
      return;
    }
    const finalMonth =
      withdrawMonth ||
      detectAccountsMonthFromDate(withdrawDate || tokenDate || '') ||
      currentMxMonth();

    const res = onSaveBill({
      ...activeBill,
      withdrawn: true,
      withdrawDate: withdrawDate.trim() || tokenDate.trim(),
      token: token.trim(),
      tokenDate: tokenDate.trim() || withdrawDate.trim(),
      withdrawMonth: finalMonth,
    });
    if (res.ok) {
      setActiveBill(null);
    }
    onNotify?.(
      res.ok,
      res.ok ? res.message || 'বিল উত্তোলন সেভ হয়েছে।' : res.error || 'সেভ হয়নি।'
    );
  };

  const handleRevertWithdrawal = () => {
    if (!activeBill) return;
    const res = onSaveBill({
      ...activeBill,
      withdrawn: false,
      withdrawDate: '',
      withdrawMonth: '',
    });
    if (res.ok) {
      setActiveBill(null);
    }
    onNotify?.(
      res.ok,
      res.ok
        ? 'বিলটি অ-উত্তোলিত অবস্থায় ফেরত নেওয়া হয়েছে এবং মাসিক ব্যয় থেকে সমন্বয় হয়েছে।'
        : res.error || 'বাতিল করা যায়নি।'
    );
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!swipeStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - swipeStartRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    if (dx < 0 && listMode === 'pending') {
      setListMode('withdrawn');
    } else if (dx > 0 && listMode === 'withdrawn') {
      setListMode('pending');
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="space-y-4"
    >
      {/* Top Bar: Switch Pending vs Withdrawn + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex rounded-2xl border border-slate-200 bg-slate-100/80 p-1">
          <button
            type="button"
            onClick={() => setListMode('pending')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
              listMode === 'pending'
                ? 'bg-[#E2136E] text-white shadow-xs'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>সর্বশেষ অ-উত্তোলিত বিল ({toBnDigits(pendingBills.length)})</span>
          </button>

          <button
            type="button"
            onClick={() => setListMode('withdrawn')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
              listMode === 'withdrawn'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-700 hover:bg-white'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>ইতিপূর্বে উত্তোলনকৃত ({toBnDigits(withdrawnBills.length)})</span>
          </button>
        </div>

        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="খাত, ভাউচার, টোকেন বা প্রাপক..."
            className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white pl-9 pr-8 py-1.5 text-xs font-medium text-slate-900 outline-none focus:border-[#E2136E]"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="খোঁজা মুছুন"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Subtle mobile/touch swipe indicator */}
      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 px-1">
        <span className="inline-flex items-center gap-1">
          {listMode === 'pending' ? (
            <>
              <span>বামে স্লাইড করলে বা “ইতিপূর্বে উত্তোলনকৃত” বাটনে চাপলে উত্তোলিত বিল দেখাবে</span>
              <ArrowRight className="h-3 w-3 text-slate-400" />
            </>
          ) : (
            <>
              <ArrowLeft className="h-3 w-3 text-slate-400" />
              <span>ডানে স্লাইড করলে অপেক্ষমাণ সর্বশেষ বিলগুলো দেখাবে</span>
            </>
          )}
        </span>
        <span className="tabular-nums text-slate-600 font-bold">
          মোট {toBnDigits(visibleBills.length)}টি বিল
        </span>
      </div>

      {/* Active Bill Withdrawal Form (when a bill is selected for withdrawal or edit) */}
      {activeBill && (
        <form
          onSubmit={handleSaveWithdrawal}
          className="rounded-2xl border-2 border-[#E2136E]/40 bg-rose-50/40 p-4 space-y-3.5 text-xs shadow-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-rose-200/80">
            <div>
              <div className="text-[11px] font-bold text-[#E2136E] flex items-center gap-1.5">
                <Landmark className="h-3.5 w-3.5" />
                <span>
                  {activeBill.withdrawn
                    ? 'উত্তোলিত বিলের তথ্য এডিট করুন'
                    : 'বিল উত্তোলনের তথ্য এন্ট্রি করুন'}
                </span>
              </div>
              <h4 className="text-sm font-bold text-slate-900 mt-0.5 flex flex-wrap items-center gap-1.5">
                {activeBill.billKind === 'salary' ? (
                  <>
                    <Users className="h-4 w-4 text-[#E2136E] shrink-0" />
                    <span>{activeBill.title || 'বেতন-ভাতাদি বিল'}</span>
                    {activeBill.salaryBreakdown && activeBill.salaryBreakdown.length > 0 && (
                      <span className="text-[11px] font-bold text-[#E2136E]">
                        ({toBnDigits(activeBill.salaryBreakdown.length)}টি খাত)
                      </span>
                    )}
                  </>
                ) : (
                  <span>
                    খাত {toBnDigits(activeBill.code)} —{' '}
                    {sectorNameByCode.get(bnToEnDigits(activeBill.code).trim()) ||
                      activeBill.title}
                  </span>
                )}
              </h4>
              <div className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
                ভাউচার: <strong>{toBnDigits(activeBill.voucher || '—')}</strong>
                {activeBill.voucherDate ? ` (তাং: ${toBnDigits(activeBill.voucherDate)})` : ''}
                {activeBill.payee ? ` · প্রাপক: ${activeBill.payee}` : ''} · মোট:{' '}
                <strong className="text-slate-900">
                  {formatInrZeroBn(calcBillTotals(activeBill, 0).g)}
                </strong>
                {' · '}প্রদেয়:{' '}
                <strong className="text-[#E2136E]">
                  {formatInrZeroBn(calcBillTotals(activeBill, 0).p)}
                </strong>
              </div>
              {activeBill.billKind === 'salary' &&
                activeBill.salaryBreakdown &&
                activeBill.salaryBreakdown.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10.5px] tabular-nums">
                    {activeBill.salaryBreakdown.map((sb) => (
                      <span
                        key={sb.code}
                        className="rounded-lg border border-rose-200 bg-white px-2 py-0.5 font-semibold text-slate-700"
                      >
                        {toBnDigits(sb.code)}: <strong className="text-slate-900">{formatInrZeroBn(sb.amt)}</strong>
                      </span>
                    ))}
                  </div>
                )}
            </div>

            <button
              type="button"
              onClick={() => setActiveBill(null)}
              aria-label="বন্ধ করুন"
              className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                উত্তোলন তারিখ *
              </label>
              <input
                type="text"
                value={withdrawDate}
                onChange={(e) => handleWithdrawDateChange(e.target.value)}
                placeholder="যেমন: ২২/১১/২০২৬"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-medium"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                টোকেন নং *
              </label>
              <input
                type="text"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="টোকেন নং লিখুন"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                টোকেন তারিখ
              </label>
              <input
                type="text"
                value={tokenDate}
                onChange={(e) => setTokenDate(e.target.value)}
                placeholder="যেমন: ২২/১১/২০২৬"
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-medium"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                মাসিক প্রকৃত ব্যয়ের মাস
              </label>
              <select
                value={withdrawMonth}
                onChange={(e) => setWithdrawMonth(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-bold text-[#E2136E]"
              >
                {ACCOUNTS_MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 px-3 py-2 text-[11px] font-semibold text-emerald-950 flex flex-wrap items-center justify-between gap-2">
            <span>
              সেভ করলে রেজিস্টার-১ স্বয়ংক্রিয়ভাবে উত্তোলনের তারিখ ও টোকেন নংসহ আপডেট হবে এবং{' '}
              <strong>“{withdrawMonth}”</strong> মাসের মাসিক প্রকৃত ব্যয় বিবরণীতে{' '}
              <strong>{formatInrZeroBn(calcBillTotals(activeBill, 0).g)}</strong> যুক্ত হবে।
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div>
              {activeBill.withdrawn && (
                <button
                  type="button"
                  onClick={handleRevertWithdrawal}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-900 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>অ-উত্তোলিত করুন</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveBill(null)}
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="submit"
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-4 py-1.5 text-xs font-bold text-white shadow-xs cursor-pointer"
              >
                <Save className="h-4 w-4" />
                <span>সেভ করুন</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Bill Cards / Table List */}
      {visibleBills.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 py-10 px-4 text-center text-xs text-slate-500 space-y-2">
          <Receipt className="h-8 w-8 mx-auto text-slate-300" />
          <p className="font-bold text-slate-700">
            {listMode === 'pending'
              ? 'উত্তোলনের জন্য অপেক্ষমাণ কোনো অ-উত্তোলিত বিল নেই।'
              : 'এই অর্থবছরে এখনো কোনো বিল উত্তোলন করা হয়নি।'}
          </p>
          {listMode === 'pending' && withdrawnBills.length > 0 && (
            <button
              type="button"
              onClick={() => setListMode('withdrawn')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>ইতিপূর্বে উত্তোলনকৃত বিল দেখুন ({toBnDigits(withdrawnBills.length)}টি)</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {visibleBills.map((b) => {
            const code = bnToEnDigits(b.code || '').trim();
            const sectorName = sectorNameByCode.get(code) || b.title || '';
            const totals = calcBillTotals(b, 0);
            const isSelected = activeBill?.id === b.id;
            return (
              <div
                key={b.id}
                onClick={() => openBillForWithdraw(b)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openBillForWithdraw(b);
                  }
                }}
                className={`rounded-2xl border p-3.5 transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                  isSelected
                    ? 'border-[#E2136E] bg-rose-50/40 ring-1 ring-[#E2136E]'
                    : 'border-slate-200 bg-white hover:border-rose-300 hover:shadow-xs'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {b.billKind === 'salary' ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-1.5 py-0.5 text-[10.5px] font-bold text-[#E2136E]">
                          <Users className="h-3 w-3" />
                          <span>বেতন বিল</span>
                        </span>
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {b.title || 'বেতন-ভাতাদি বিল'}
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-[#E2136E] tabular-nums">
                          খাত {toBnDigits(code)}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {sectorName}
                        </span>
                      </div>
                    )}
                    <div className="text-xs font-semibold text-slate-700 mt-1 tabular-nums">
                      ভাউচার: {toBnDigits(b.voucher || '—')}
                      {b.voucherDate ? ` (${toBnDigits(b.voucherDate)})` : ''}
                      {b.payee ? ` · ${b.payee}` : ''}
                    </div>
                    {b.billKind === 'salary' && b.salaryBreakdown && b.salaryBreakdown.length > 0 ? (
                      <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1 tabular-nums">
                        {b.salaryBreakdown
                          .slice(0, 4)
                          .map((sb) => `${toBnDigits(sb.code)}: ${formatInrZeroBn(sb.amt)}`)
                          .join(' · ')}
                        {b.salaryBreakdown.length > 4
                          ? ` (+${toBnDigits(b.salaryBreakdown.length - 4)} খাত)`
                          : ''}
                      </div>
                    ) : (
                      b.items?.[0]?.desc && (
                        <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                          {b.items[0].desc}
                        </div>
                      )
                    )}
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-xs font-bold text-slate-900">
                      {formatInrZeroBn(totals.g)}
                    </div>
                    <div className="text-[11px] font-semibold text-emerald-700">
                      প্রদেয়: {formatInrZeroBn(totals.p)}
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  {b.withdrawn ? (
                    <div className="flex flex-wrap items-center gap-2 text-emerald-800 font-bold tabular-nums">
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5">
                        <Calendar className="h-3 w-3" />
                        <span>উত্তোলন: {toBnDigits(b.withdrawDate || b.tokenDate || '—')}</span>
                      </span>
                      <span>টোকেন: {toBnDigits(b.token || '—')}</span>
                      {b.withdrawMonth && (
                        <span className="text-[#E2136E]">({b.withdrawMonth})</span>
                      )}
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 font-bold text-amber-800">
                      <Clock className="h-3 w-3" />
                      <span>অ-উত্তোলিত</span>
                    </span>
                  )}

                  <span className="inline-flex items-center gap-1 font-bold text-[#E2136E]">
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>{b.withdrawn ? 'এডিট করুন' : 'উত্তোলন এন্ট্রি'}</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
