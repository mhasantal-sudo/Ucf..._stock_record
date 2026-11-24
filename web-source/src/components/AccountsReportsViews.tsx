import React, { useEffect, useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import {
  AlertCircle,
  Check,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Printer,
  Save,
  Sprout,
  Trash2,
  UserPlus,
  Wheat,
  X,
} from 'lucide-react';
import type {
  AccountsKhaEntry,
  AccountsMexpApprovedBill,
  AccountsMexpMonth,
  AccountsMexpRow,
  AccountsPayMasterEntry,
  AccountsProcurementRates,
  AccountsReg1Row,
  AccountsSalaryRow,
  AllocationDatabase,
  OfficerProfileSettings,
} from '../types/allocation';
import { OfficialDualLogoHeader } from './OfficialDualLogoHeader';
import {
  ACCOUNTS_MONTHS,
  MXL_GROUPS,
  SAL_CODES,
  SURRENDER_GROUP_LABELS,
  accNum,
  blankSalaryRow,
  buildKhaMap,
  buildNotesPrefixMap,
  calcBillTotals,
  computeDemandSchedule,
  computeMexpState,
  computeReg1Running,
  computeReg2Totals,
  computeReimbursementValues,
  ensureAccountsData,
  formatInrBn,
  formatInrPlainBn,
  formatInrZeroBn,
  formatMtfBn,
  fyPrev,
  fyShort,
  getLsdProcurementByFyAndMonth,
  getProcurementRatesForFy,
  k2,
  khaSectorList,
  mxYear,
  salaryRowTotal,
} from '../shared/accountsEngine';
import { bnToEnDigits, toBnDigits } from '../shared/bnUtils';

type ActionResult = { ok: boolean; message?: string; error?: string };

/* Common Header + Signatory + Print Bar helpers */
function AccountsOfficialHeader({
  office,
  officeId,
  fy,
  fyCustom,
  title,
  officer,
}: {
  office: string;
  officeId: string;
  fy: string;
  fyCustom?: string;
  title: React.ReactNode;
  officer?: OfficerProfileSettings;
}) {
  return (
    <OfficialDualLogoHeader officer={officer} mode="report" className="mb-3">
      <div className="text-center leading-relaxed">
        <div className="text-xs sm:text-sm">অফিসের নামঃ {office}</div>
        <div className="text-xs sm:text-sm">অফিস আইডি নং-{toBnDigits(officeId || '------')}</div>
        <div className="text-xs sm:text-sm">অর্থবছরঃ {toBnDigits(fyCustom || fy)}</div>
        <div className="text-sm sm:text-base font-bold mt-1">{title}</div>
      </div>
    </OfficialDualLogoHeader>
  );
}

function AccountsSignBlock({
  signName,
  signDesig,
  signPlace,
}: {
  signName: string;
  signDesig: string;
  signPlace: string;
}) {
  return (
    <div className="mt-8 text-right text-xs leading-relaxed">
      <div className="font-bold">{signName}</div>
      <div>{signDesig}</div>
      <div>{signPlace}</div>
    </div>
  );
}

function useAccountsSheetPdf(defaultName: string, onNotify?: (ok: boolean, text: string) => void) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const downloadPdf = async (landscape = true) => {
    const el = sheetRef.current;
    if (!el) return;
    setIsGenerating(true);
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const cv = await html2canvas(el, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
      });
      const pdf = new jsPDF({
        unit: 'mm',
        format: 'a4',
        orientation: landscape ? 'landscape' : 'portrait',
        compress: true,
      });
      const pageW = landscape ? 297 : 210;
      const pageH = landscape ? 210 : 297;
      const margin = 8;
      const usableW = pageW - margin * 2;
      const usableH = pageH - margin * 2;
      const imgH = (usableW * cv.height) / cv.width;
      const dataUrl = cv.toDataURL('image/jpeg', 0.96);

      if (imgH <= usableH) {
        pdf.addImage(dataUrl, 'JPEG', margin, margin, usableW, imgH);
      } else {
        let remaining = imgH;
        let offsetY = margin;
        let pageIdx = 0;
        while (remaining > 0) {
          if (pageIdx > 0) pdf.addPage();
          pdf.addImage(dataUrl, 'JPEG', margin, offsetY, usableW, imgH);
          remaining -= usableH;
          offsetY -= usableH;
          pageIdx++;
        }
      }
      const cleanName = `${defaultName}.pdf`.replace(/[^\w\-.]+/g, '_');
      pdf.save(cleanName);
      onNotify?.(true, 'পিডিএফ ডাউনলোড হয়েছে।');
    } catch (err) {
      onNotify?.(
        false,
        `পিডিএফ তৈরি হয়নি: ${err instanceof Error ? err.message : 'ত্রুটি'}`
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return { sheetRef, isGenerating, downloadPdf };
}

/* ============================================================================
 * 1. অর্থ বরাদ্দ রেজিস্টার-১
 * ============================================================================ */
export const Reg1View: React.FC<{
  db: AllocationDatabase;
  fy: string;
  initialCode?: string;
  hideCodeSelector?: boolean;
  quickAllocationMode?: boolean;
  onSaveReg1Rows: (fy: string, code: string, rows: AccountsReg1Row[]) => ActionResult;
  onNotify?: (ok: boolean, text: string) => void;
}> = ({
  db,
  fy,
  initialCode,
  hideCodeSelector = false,
  quickAllocationMode = false,
  onSaveReg1Rows,
  onNotify,
}) => {
  const accounts = useMemo(() => ensureAccountsData(db.accounts, db.officer), [db.accounts, db.officer]);
  const normFy = bnToEnDigits(fy).trim();
  const [selectedCode, setSelectedCode] = useState(
    () => (initialCode ? bnToEnDigits(initialCode).trim() : '') || accounts.sectors[0]?.code || '3111101'
  );
  const [editMode, setEditMode] = useState(false);
  const [quickEntryKind, setQuickEntryKind] = useState<'allot' | 'surrender'>('allot');
  const [quickDate, setQuickDate] = useState('');
  const [quickAllotNo, setQuickAllotNo] = useState('');
  const [quickAllotAmt, setQuickAllotAmt] = useState('');

  useEffect(() => {
    if (initialCode) {
      setSelectedCode(bnToEnDigits(initialCode).trim());
    }
  }, [initialCode]);

  const sectorName = useMemo(
    () => accounts.sectors.find((s) => s.code === selectedCode)?.name || '',
    [accounts.sectors, selectedCode]
  );

  const savedRows = useMemo(
    () =>
      accounts.reg1.filter(
        (r) =>
          bnToEnDigits(r.fy).trim() === normFy &&
          bnToEnDigits(r.code).trim() === bnToEnDigits(selectedCode).trim()
      ),
    [accounts.reg1, normFy, selectedCode]
  );

  const makeBlankRow = (): AccountsReg1Row => ({
    id: `reg1-tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fy: normFy,
    code: selectedCode,
    date: '',
    allotNo: '',
    allot: 0,
    billNo: '',
    billAmt: 0,
    sig: '',
  });

  const [draftRows, setDraftRows] = useState<AccountsReg1Row[]>([]);

  useEffect(() => {
    setEditMode(false);
    setDraftRows(savedRows.length > 0 ? savedRows.map((r) => ({ ...r })) : [makeBlankRow()]);
  }, [normFy, selectedCode, savedRows]);

  const activeRows = editMode ? draftRows : savedRows;
  const computed = useMemo(() => computeReg1Running(activeRows), [activeRows]);
  const lastComputed = computed[computed.length - 1];
  const { sheetRef, isGenerating, downloadPdf } = useAccountsSheetPdf(
    `Register1_${selectedCode}_${normFy}`,
    onNotify
  );

  const handleSave = () => {
    const res = onSaveReg1Rows(normFy, selectedCode, draftRows);
    if (res.ok) setEditMode(false);
    onNotify?.(res.ok, res.ok ? res.message || 'সেভ হয়েছে।' : res.error || 'ত্রুটি');
  };

  const handleQuickAddAllocation = (e: React.FormEvent) => {
    e.preventDefault();
    const rawAmt = Math.abs(accNum(quickAllotAmt));
    if (rawAmt <= 0) {
      onNotify?.(
        false,
        quickEntryKind === 'surrender'
          ? 'সারেন্ডারের সঠিক টাকার পরিমাণ দিন।'
          : 'প্রাপ্ত বরাদ্দের সঠিক টাকার পরিমাণ দিন।'
      );
      return;
    }
    const finalAllot = quickEntryKind === 'surrender' ? -rawAmt : rawAmt;
    const newRow: AccountsReg1Row = {
      id: `reg1-alloc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fy: normFy,
      code: selectedCode,
      date: quickDate.trim(),
      allotNo: quickAllotNo.trim(),
      allot: finalAllot,
      billNo: '',
      billAmt: 0,
      sig: '',
    };
    const nextRows = [...savedRows, newRow];
    const res = onSaveReg1Rows(normFy, selectedCode, nextRows);
    if (res.ok) {
      setQuickDate('');
      setQuickAllotNo('');
      setQuickAllotAmt('');
    }
    onNotify?.(
      res.ok,
      res.ok
        ? quickEntryKind === 'surrender'
          ? 'অর্থ সারেন্ডার সেভ হয়েছে।'
          : 'প্রাপ্ত বরাদ্দ সেভ হয়েছে।'
        : res.error || 'সেভ হয়নি।'
    );
  };

  return (
    <div className="space-y-3">
      {quickAllocationMode && (
        <form
          onSubmit={handleQuickAddAllocation}
          className="no-print rounded-2xl border border-rose-200 bg-rose-50/35 p-3.5 text-xs space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-slate-900">
              {quickEntryKind === 'surrender' ? 'অর্থ সমর্পণ / সারেন্ডার এন্ট্রি' : 'নতুন প্রাপ্ত বরাদ্দ এন্ট্রি'} —{' '}
              {toBnDigits(selectedCode)} ({sectorName})
            </div>
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setQuickEntryKind('allot')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
                  quickEntryKind === 'allot'
                    ? 'bg-[#E2136E] text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                প্রাপ্ত বরাদ্দ (+)
              </button>
              <button
                type="button"
                onClick={() => setQuickEntryKind('surrender')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
                  quickEntryKind === 'surrender'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                অর্থ সারেন্ডার (-)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
            <div>
              <label className="block font-bold text-slate-700 mb-1">তারিখ</label>
              <input
                type="text"
                value={quickDate}
                onChange={(e) => setQuickDate(e.target.value)}
                placeholder="যেমন: ১০/১১/২০২৬"
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                {quickEntryKind === 'surrender' ? 'সারেন্ডার স্মারক / পত্র নং' : 'বরাদ্দ স্মারক / পত্র নং'}
              </label>
              <input
                type="text"
                value={quickAllotNo}
                onChange={(e) => setQuickAllotNo(e.target.value)}
                placeholder="স্মারক / পত্র নং"
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                {quickEntryKind === 'surrender' ? 'সারেন্ডারকৃত অর্থ (টাকা)' : 'প্রাপ্ত বরাদ্দ (টাকা)'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={quickAllotAmt}
                onChange={(e) => setQuickAllotAmt(e.target.value)}
                placeholder="০"
                className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-right font-bold tabular-nums"
              />
            </div>
            <button
              type="submit"
              className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 font-bold text-white cursor-pointer ${
                quickEntryKind === 'surrender'
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-[#E2136E] hover:bg-[#B80D58]'
              }`}
            >
              <Plus className="h-4 w-4" />
              <span>{quickEntryKind === 'surrender' ? 'সারেন্ডার সেভ করুন' : 'বরাদ্দ সেভ করুন'}</span>
            </button>
          </div>
        </form>
      )}

      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        {!hideCodeSelector ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-bold text-slate-700">খাত কোড:</label>
            <select
              value={selectedCode}
              onChange={(e) => setSelectedCode(e.target.value)}
              className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
            >
              {accounts.sectors.map((s) => (
                <option key={s.code} value={s.code}>
                  {toBnDigits(s.code)} — {s.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="text-xs font-bold text-slate-800">
            {toBnDigits(selectedCode)} — {sectorName}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {editMode ? (
            <>
              <button
                type="button"
                onClick={() => setDraftRows((prev) => [...prev, makeBlankRow()])}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>+ সারি</span>
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>সব সেভ করুন</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditMode(false);
                  setDraftRows(
                    savedRows.length > 0 ? savedRows.map((r) => ({ ...r })) : [makeBlankRow()]
                  );
                }}
                className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 cursor-pointer"
              >
                বাতিল
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setDraftRows(
                    savedRows.length > 0 ? savedRows.map((r) => ({ ...r })) : [makeBlankRow()]
                  );
                  setEditMode(true);
                }}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>এডিট মোড</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-[#E2136E]" />
                <span>প্রিন্ট / PDF</span>
              </button>
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void downloadPdf(true)}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>পিডিএফ</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div
        ref={sheetRef}
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 overflow-x-auto"
      >
        <AccountsOfficialHeader
          officer={db.officer}
          office={accounts.settings.office}
          officeId={accounts.settings.officeId}
          fy={normFy}
          title={
            <>
              অর্থ বরাদ্দ রেজিস্টার (১)
              <div className="text-xs font-semibold mt-0.5">
                খাত নংঃ {toBnDigits(selectedCode)} {sectorName}
              </div>
            </>
          }
        />

        <table className="official-table text-xs">
          <thead>
            <tr>
              <th>ক্রঃ নং</th>
              <th>তারিখ</th>
              <th>বরাদ্দ পত্র নং</th>
              <th>প্রাপ্ত বরাদ্দ টাকা</th>
              <th>মোট প্রাপ্ত বরাদ্দ</th>
              <th>বিল/ভাউচার নং</th>
              <th>খরচ</th>
              <th>মোট খরচ</th>
              <th>অবশিষ্ট টাকা</th>
              <th>স্বাক্ষর</th>
              {editMode && <th className="no-print" />}
            </tr>
            <tr className="text-[11px] text-slate-500 text-center">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
                <td key={i}>{toBnDigits(i)}</td>
              ))}
              {editMode && <td className="no-print" />}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {computed.length === 0 && (
              <tr>
                <td colSpan={editMode ? 11 : 10} className="py-6 text-center text-slate-500">
                  এই খাতে এখনো কোনো বরাদ্দ বা বিল এন্ট্রি নেই। “এডিট মোড” থেকে যোগ করুন অথবা টি.আর. ফরম ২১ বিল তৈরি করুন।
                </td>
              </tr>
            )}
            {computed.map((r, idx) => (
              <tr key={r.id || idx}>
                <td className="text-center">{toBnDigits(idx + 1)}</td>
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={r.date}
                      onChange={(e) =>
                        setDraftRows((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, date: e.target.value } : row))
                        )
                      }
                      className="w-full min-w-[85px] border border-slate-300 rounded px-1.5 py-1"
                    />
                  ) : (
                    toBnDigits(r.date)
                  )}
                </td>
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={r.allotNo}
                      onChange={(e) =>
                        setDraftRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, allotNo: e.target.value } : row
                          )
                        )
                      }
                      className="w-full min-w-[110px] border border-slate-300 rounded px-1.5 py-1"
                    />
                  ) : (
                    toBnDigits(r.allotNo)
                  )}
                </td>
                <td className="text-right">
                  {editMode ? (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={r.allot ? String(r.allot) : ''}
                      onChange={(e) =>
                        setDraftRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, allot: accNum(e.target.value) } : row
                          )
                        )
                      }
                      className="w-full min-w-[85px] border border-slate-300 rounded px-1.5 py-1 text-right"
                    />
                  ) : (
                    formatInrBn(r.allot)
                  )}
                </td>
                <td className="text-right font-semibold">{formatInrBn(r.ta)}</td>
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={r.billNo}
                      onChange={(e) =>
                        setDraftRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, billNo: e.target.value } : row
                          )
                        )
                      }
                      className="w-full min-w-[110px] border border-slate-300 rounded px-1.5 py-1"
                    />
                  ) : (
                    toBnDigits(r.billNo)
                  )}
                </td>
                <td className="text-right">
                  {editMode ? (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={r.billAmt ? String(r.billAmt) : ''}
                      onChange={(e) =>
                        setDraftRows((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, billAmt: accNum(e.target.value) } : row
                          )
                        )
                      }
                      className="w-full min-w-[85px] border border-slate-300 rounded px-1.5 py-1 text-right"
                    />
                  ) : (
                    formatInrBn(r.billAmt)
                  )}
                </td>
                <td className="text-right font-semibold">{formatInrBn(r.tb)}</td>
                <td className={`text-right font-bold ${r.rem < 0 ? 'text-rose-700' : ''}`}>
                  {r.ta || r.tb ? formatInrZeroBn(r.rem) : ''}
                </td>
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={r.sig}
                      onChange={(e) =>
                        setDraftRows((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, sig: e.target.value } : row))
                        )
                      }
                      className="w-full min-w-[80px] border border-slate-300 rounded px-1.5 py-1"
                    />
                  ) : (
                    r.sig
                  )}
                </td>
                {editMode && (
                  <td className="no-print text-center">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftRows((prev) => {
                          const next = prev.filter((_, i) => i !== idx);
                          return next.length > 0 ? next : [makeBlankRow()];
                        })
                      }
                      className="p-1 rounded text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
            <tr className="bg-slate-50 font-bold">
              <td colSpan={3} className="text-right">
                সর্বমোট
              </td>
              <td className="text-right">{lastComputed ? formatInrZeroBn(lastComputed.ta) : ''}</td>
              <td className="text-right">{lastComputed ? formatInrZeroBn(lastComputed.ta) : ''}</td>
              <td />
              <td className="text-right">{lastComputed ? formatInrZeroBn(lastComputed.tb) : ''}</td>
              <td className="text-right">{lastComputed ? formatInrZeroBn(lastComputed.tb) : ''}</td>
              <td
                className={`text-right ${lastComputed && lastComputed.rem < 0 ? 'text-rose-700' : ''}`}
              >
                {lastComputed ? formatInrZeroBn(lastComputed.rem) : ''}
              </td>
              <td />
              {editMode && <td className="no-print" />}
            </tr>
          </tbody>
        </table>

        <AccountsSignBlock
          signName={accounts.settings.signName}
          signDesig={accounts.settings.signDesig}
          signPlace={accounts.settings.signPlace}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. অর্থ বরাদ্দ রেজিস্টার-২
 * ============================================================================ */
export const Reg2View: React.FC<{
  db: AllocationDatabase;
  fy: string;
  onSaveNotesPrefix: (fy: string, prefix: string, values: Record<string, string>) => ActionResult;
  onNotify?: (ok: boolean, text: string) => void;
}> = ({ db, fy, onSaveNotesPrefix, onNotify }) => {
  const accounts = useMemo(() => ensureAccountsData(db.accounts, db.officer), [db.accounts, db.officer]);
  const normFy = bnToEnDigits(fy).trim();
  const totals = useMemo(() => computeReg2Totals(accounts.reg1, normFy), [accounts.reg1, normFy]);
  const savedReg2Notes = useMemo(
    () => buildNotesPrefixMap(accounts.notes, normFy, 'reg2:'),
    [accounts.notes, normFy]
  );

  const [editMode, setEditMode] = useState(false);
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    setEditMode(false);
    setDraftNotes({ ...savedReg2Notes });
  }, [normFy, savedReg2Notes]);

  const { sheetRef, isGenerating, downloadPdf } = useAccountsSheetPdf(`Register2_${normFy}`, onNotify);

  let grandA = 0;
  let grandB = 0;
  for (const s of accounts.sectors) {
    const t = totals[s.code] || { a: 0, b: 0 };
    grandA = k2(grandA + t.a);
    grandB = k2(grandB + t.b);
  }

  const handleSave = () => {
    const res = onSaveNotesPrefix(normFy, 'reg2:', draftNotes);
    if (res.ok) setEditMode(false);
    onNotify?.(res.ok, res.ok ? res.message || 'সেভ হয়েছে।' : res.error || 'ত্রুটি');
  };

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center justify-end gap-2">
        {editMode ? (
          <>
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>সব সেভ করুন</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftNotes({ ...savedReg2Notes });
                setEditMode(false);
              }}
              className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 cursor-pointer"
            >
              বাতিল
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                setDraftNotes({ ...savedReg2Notes });
                setEditMode(true);
              }}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>এডিট মোড</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5 text-[#E2136E]" />
              <span>প্রিন্ট / PDF</span>
            </button>
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => void downloadPdf(true)}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>পিডিএফ</span>
            </button>
          </>
        )}
      </div>

      <div
        ref={sheetRef}
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 overflow-x-auto"
      >
        <AccountsOfficialHeader
          officer={db.officer}
          office={accounts.settings.office}
          officeId={accounts.settings.officeId}
          fy={normFy}
          title={
            <>
              অর্থ বরাদ্দ রেজিস্টার (২)
              <div className="text-xs font-semibold">(সকল খাত একসাথে)</div>
            </>
          }
        />

        <table className="official-table text-xs">
          <thead>
            <tr>
              <th>অর্থনৈতিক কোড নং</th>
              <th>খাতের বিবরণ</th>
              <th>মোট প্রাপ্ত বরাদ্দ টাকা</th>
              <th>মোট খরচ</th>
              <th>অবশিষ্ট টাকা</th>
              <th>মন্তব্য</th>
              <th>স্বাক্ষর</th>
            </tr>
            <tr className="text-[11px] text-slate-500 text-center">
              {[1, 2, 3, 4, 5, 6, 7].map((i) => (
                <td key={i}>{toBnDigits(i)}</td>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {accounts.sectors.map((s) => {
              const t = totals[s.code] || { a: 0, b: 0 };
              const rem = k2(t.a - t.b);
              const remarkKey = `${s.code}:remark`;
              const sigKey = `${s.code}:sig`;
              return (
                <tr key={s.code}>
                  <td className="text-center font-semibold">{toBnDigits(s.code)}</td>
                  <td>{s.name}</td>
                  <td className="text-right">{formatInrBn(t.a)}</td>
                  <td className="text-right">{formatInrBn(t.b)}</td>
                  <td className={`text-right font-bold ${rem < 0 ? 'text-rose-700' : ''}`}>
                    {t.a || t.b ? formatInrZeroBn(rem) : ''}
                  </td>
                  <td>
                    {editMode ? (
                      <input
                        type="text"
                        value={draftNotes[remarkKey] || ''}
                        onChange={(e) =>
                          setDraftNotes((prev) => ({ ...prev, [remarkKey]: e.target.value }))
                        }
                        className="w-full min-w-[100px] border border-slate-300 rounded px-1.5 py-1"
                      />
                    ) : (
                      savedReg2Notes[remarkKey] || ''
                    )}
                  </td>
                  <td>
                    {editMode ? (
                      <input
                        type="text"
                        value={draftNotes[sigKey] || ''}
                        onChange={(e) =>
                          setDraftNotes((prev) => ({ ...prev, [sigKey]: e.target.value }))
                        }
                        className="w-full min-w-[90px] border border-slate-300 rounded px-1.5 py-1"
                      />
                    ) : (
                      savedReg2Notes[sigKey] || ''
                    )}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-slate-50 font-bold">
              <td />
              <td>সর্বমোট</td>
              <td className="text-right">{formatInrZeroBn(grandA)}</td>
              <td className="text-right">{formatInrZeroBn(grandB)}</td>
              <td className="text-right">{formatInrZeroBn(grandA - grandB)}</td>
              <td />
              <td />
            </tr>
          </tbody>
        </table>

        <AccountsSignBlock
          signName={accounts.settings.signName}
          signDesig={accounts.settings.signDesig}
          signPlace={accounts.settings.signPlace}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. ছক-ক (বেতন-ভাতা)
 * ============================================================================ */
export const SalaryScheduleView: React.FC<{
  db: AllocationDatabase;
  fy: string;
  onSaveSalaryRows: (fy: string, rows: AccountsSalaryRow[]) => ActionResult;
  onNotify?: (ok: boolean, text: string) => void;
}> = ({ db, fy, onSaveSalaryRows, onNotify }) => {
  const accounts = useMemo(() => ensureAccountsData(db.accounts, db.officer), [db.accounts, db.officer]);
  const normFy = bnToEnDigits(fy).trim();
  const saved = useMemo(
    () => accounts.salary.filter((r) => bnToEnDigits(r.fy).trim() === normFy),
    [accounts.salary, normFy]
  );

  const [editMode, setEditMode] = useState(false);
  const [draft, setDraft] = useState<AccountsSalaryRow[]>([]);

  useEffect(() => {
    setEditMode(false);
    setDraft(
      saved.length > 0
        ? saved.map((r) => ({ ...r, c: [...r.c] }))
        : [blankSalaryRow(normFy, `sal-tmp-${Date.now()}`)]
    );
  }, [normFy, saved]);

  const activeRows = editMode ? draft : saved;
  const colSums = useMemo(() => {
    let annualSum = 0;
    const cSums = Array(16).fill(0);
    let grand = 0;
    for (const r of activeRows) {
      annualSum = k2(annualSum + accNum(r.annual));
      r.c.forEach((v, idx) => {
        cSums[idx] = k2(cSums[idx] + accNum(v));
      });
      grand = k2(grand + salaryRowTotal(r));
    }
    return { annualSum, cSums, grand };
  }, [activeRows]);

  const fyStartTwo = normFy.split('-')[0]?.slice(2) || '২৬';
  const monthlyHeader = `১লা জুলাই/${toBnDigits(fyStartTwo)} তারিখে মাসিক মূল বেতন`;
  const { sheetRef, isGenerating, downloadPdf } = useAccountsSheetPdf(`Salary_ChakKa_${normFy}`, onNotify);

  const handleSave = () => {
    const res = onSaveSalaryRows(normFy, draft);
    if (res.ok) setEditMode(false);
    onNotify?.(res.ok, res.ok ? res.message || 'সেভ হয়েছে।' : res.error || 'ত্রুটি');
  };

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        {editMode ? (
          <button
            type="button"
            onClick={() =>
              setDraft((prev) => [
                ...prev,
                blankSalaryRow(normFy, `sal-tmp-${Date.now()}-${prev.length}`),
              ])
            }
            className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>+ কর্মকর্তা/কর্মচারী</span>
          </button>
        ) : (
          <div />
        )}
        <div className="flex flex-wrap items-center gap-2">
          {editMode ? (
            <>
              <button
                type="button"
                onClick={handleSave}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>সব সেভ করুন</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditMode(false);
                  setDraft(
                    saved.length > 0
                      ? saved.map((r) => ({ ...r, c: [...r.c] }))
                      : [blankSalaryRow(normFy, `sal-tmp-${Date.now()}`)]
                  );
                }}
                className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 cursor-pointer"
              >
                বাতিল
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setDraft(
                    saved.length > 0
                      ? saved.map((r) => ({ ...r, c: [...r.c] }))
                      : [blankSalaryRow(normFy, `sal-tmp-${Date.now()}`)]
                  );
                  setEditMode(true);
                }}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>এডিট মোড</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-[#E2136E]" />
                <span>প্রিন্ট / PDF</span>
              </button>
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void downloadPdf(true)}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>পিডিএফ</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div
        ref={sheetRef}
        className="rounded-2xl border border-slate-200 bg-white p-4 overflow-x-auto"
      >
        <AccountsOfficialHeader
          officer={db.officer}
          office={accounts.settings.office}
          officeId={accounts.settings.officeId}
          fy={normFy}
          title={
            <>
              ছক “ক”
              <div className="text-xs font-bold">
                অর্থবছর ভিত্তিক কর্মকর্তা/কর্মচারীদের বেতন-ভাতাদি বাবদ প্রয়োজনীয় অর্থ চাহিদার বিবরণী
              </div>
            </>
          }
        />

        <table className="official-table official-table--compact text-[11px]">
          <thead>
            <tr>
              <th>ক্রঃ নং</th>
              <th>কর্মকর্তা/ কর্মচারীর নাম</th>
              <th>পদবী</th>
              <th>{monthlyHeader}</th>
              <th>বাৎসরিক</th>
              {SAL_CODES.map(([c, n]) => (
                <th key={c}>
                  {toBnDigits(c)}
                  <br />
                  {n}
                </th>
              ))}
              <th>মোট (৫ থেকে ২১)</th>
              <th>মন্তব্য (পিআরএল এ গেলে ল্যাম্পগ্রান্টের পরিমাণ)</th>
              {editMode && <th className="no-print" />}
            </tr>
            <tr className="text-[10px] text-slate-500 text-center">
              {Array.from({ length: 23 }, (_, i) => (
                <td key={i}>{toBnDigits(i + 1)}</td>
              ))}
              {editMode && <td className="no-print" />}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {activeRows.length === 0 && (
              <tr>
                <td colSpan={editMode ? 24 : 23} className="py-6 text-center text-slate-500">
                  কোনো কর্মকর্তা/কর্মচারীর তথ্য নেই। “এডিট মোড” থেকে যোগ করুন।
                </td>
              </tr>
            )}
            {activeRows.map((r, idx) => (
              <tr key={r.id || idx}>
                <td className="text-center">{toBnDigits(idx + 1)}</td>
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={r.name}
                      onChange={(e) =>
                        setDraft((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row))
                        )
                      }
                      className="min-w-[110px] border border-slate-300 rounded px-1 py-0.5"
                    />
                  ) : (
                    r.name
                  )}
                </td>
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={r.desig}
                      onChange={(e) =>
                        setDraft((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, desig: e.target.value } : row
                          )
                        )
                      }
                      className="min-w-[95px] border border-slate-300 rounded px-1 py-0.5"
                    />
                  ) : (
                    r.desig
                  )}
                </td>
                <td className="text-right">
                  {editMode ? (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={r.monthly ? String(r.monthly) : ''}
                      onChange={(e) =>
                        setDraft((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, monthly: accNum(e.target.value) } : row
                          )
                        )
                      }
                      className="min-w-[65px] border border-slate-300 rounded px-1 py-0.5 text-right"
                    />
                  ) : (
                    formatInrBn(r.monthly)
                  )}
                </td>
                <td className="text-right">
                  {editMode ? (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={r.annual ? String(r.annual) : ''}
                      onChange={(e) =>
                        setDraft((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, annual: accNum(e.target.value) } : row
                          )
                        )
                      }
                      className="min-w-[65px] border border-slate-300 rounded px-1 py-0.5 text-right"
                    />
                  ) : (
                    formatInrBn(r.annual)
                  )}
                </td>
                {SAL_CODES.map(([code], j) => (
                  <td key={code} className="text-right">
                    {editMode ? (
                      <input
                        type="text"
                        inputMode="decimal"
                        value={r.c[j] ? String(r.c[j]) : ''}
                        onChange={(e) =>
                          setDraft((prev) =>
                            prev.map((row, i) => {
                              if (i !== idx) return row;
                              const nextC = [...row.c];
                              nextC[j] = accNum(e.target.value);
                              return { ...row, c: nextC };
                            })
                          )
                        }
                        className="min-w-[60px] border border-slate-300 rounded px-1 py-0.5 text-right"
                      />
                    ) : (
                      formatInrBn(r.c[j] || 0)
                    )}
                  </td>
                ))}
                <td className="text-right font-bold">{formatInrBn(salaryRowTotal(r))}</td>
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={r.remark}
                      onChange={(e) =>
                        setDraft((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, remark: e.target.value } : row
                          )
                        )
                      }
                      className="min-w-[90px] border border-slate-300 rounded px-1 py-0.5"
                    />
                  ) : (
                    r.remark
                  )}
                </td>
                {editMode && (
                  <td className="no-print text-center">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => {
                          const next = prev.filter((_, i) => i !== idx);
                          return next.length > 0
                            ? next
                            : [blankSalaryRow(normFy, `sal-tmp-${Date.now()}`)];
                        })
                      }
                      className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
            <tr className="bg-slate-50 font-bold">
              <td colSpan={4}>সর্বমোট</td>
              <td className="text-right">{formatInrZeroBn(colSums.annualSum)}</td>
              {colSums.cSums.map((s, j) => (
                <td key={j} className="text-right">
                  {formatInrZeroBn(s)}
                </td>
              ))}
              <td className="text-right">{formatInrZeroBn(colSums.grand)}</td>
              <td />
              {editMode && <td className="no-print" />}
            </tr>
          </tbody>
        </table>

        <AccountsSignBlock
          signName={accounts.settings.signName}
          signDesig={accounts.settings.signDesig}
          signPlace={accounts.settings.signPlace}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. বেতন মাস্টার
 * ============================================================================ */
export const PayMasterView: React.FC<{
  db: AllocationDatabase;
  fy: string;
  onSavePayMasterEntry: (
    entry: Omit<AccountsPayMasterEntry, 'id' | 'createdAt'> & { id?: string }
  ) => ActionResult;
  onDeletePayMasterEntry: (id: string) => ActionResult;
  onNotify?: (ok: boolean, text: string) => void;
}> = ({ db, fy, onSavePayMasterEntry, onDeletePayMasterEntry, onNotify }) => {
  const accounts = useMemo(() => ensureAccountsData(db.accounts, db.officer), [db.accounts, db.officer]);
  const normFy = bnToEnDigits(fy).trim();
  const list = useMemo(
    () => accounts.payMaster.filter((p) => bnToEnDigits(p.fy).trim() === normFy),
    [accounts.payMaster, normFy]
  );

  const blankForm = () => ({
    id: undefined as string | undefined,
    name: '',
    desig: '',
    office: accounts.settings.office || '',
    officeId: accounts.settings.officeId || '',
    nid: '',
    amounts: Object.fromEntries(SAL_CODES.map(([c]) => [c, ''])) as Record<string, string>,
  });

  const [form, setForm] = useState(blankForm);
  const [confirmDelId, setConfirmDelId] = useState<string | null>(null);

  useEffect(() => {
    setForm(blankForm());
  }, [normFy]);

  const handleSave = () => {
    const res = onSavePayMasterEntry({
      id: form.id,
      fy: normFy,
      name: form.name,
      desig: form.desig,
      office: form.office,
      officeId: form.officeId,
      nid: form.nid,
      items: SAL_CODES.map(([code, name]) => ({
        code,
        name,
        amt: accNum(form.amounts[code] || 0),
      })),
    });
    if (res.ok) setForm(blankForm());
    onNotify?.(res.ok, res.ok ? res.message || 'সেভ হয়েছে।' : res.error || 'ত্রুটি');
  };

  const totalEntered = useMemo(
    () => SAL_CODES.reduce((s, [c]) => k2(s + accNum(form.amounts[c] || 0)), 0),
    [form.amounts]
  );

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-rose-200 bg-rose-50/25 p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <UserPlus className="h-4 w-4 text-[#E2136E]" />
            <span>{form.id ? 'কর্মকর্তা/কর্মচারী তথ্য হালনাগাদ' : 'নতুন কর্মকর্তা/কর্মচারী বেতন মাস্টার'}</span>
          </h3>
          {form.id && (
            <button
              type="button"
              onClick={() => setForm(blankForm())}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-bold text-slate-700 cursor-pointer"
            >
              + নতুন এন্ট্রি
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div>
            <label className="block font-bold text-slate-700 mb-1">নাম *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">পদবী</label>
            <input
              type="text"
              value={form.desig}
              onChange={(e) => setForm({ ...form, desig: e.target.value })}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">দপ্তর</label>
            <input
              type="text"
              value={form.office}
              onChange={(e) => setForm({ ...form, office: e.target.value })}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">প্রাতিষ্ঠানিক কোড</label>
            <input
              type="text"
              value={form.officeId}
              onChange={(e) => setForm({ ...form, officeId: e.target.value })}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1">NID নং</label>
            <input
              type="text"
              value={form.nid}
              onChange={(e) => setForm({ ...form, nid: e.target.value })}
              className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          {SAL_CODES.map(([code, name]) => (
            <div key={code} className="rounded-xl border border-slate-200 bg-white p-2">
              <div className="text-[11px] font-bold text-slate-600 truncate" title={name}>
                {toBnDigits(code)} · {name}
              </div>
              <input
                type="text"
                inputMode="decimal"
                value={form.amounts[code] || ''}
                onChange={(e) =>
                  setForm({
                    ...form,
                    amounts: { ...form.amounts, [code]: e.target.value },
                  })
                }
                placeholder="০"
                className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1 text-right font-bold tabular-nums"
              />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="font-bold text-slate-800 tabular-nums">
            মোট মাসিক বেতন-ভাতা: <span className="text-[#E2136E]">{formatInrZeroBn(totalEntered)}</span>
          </div>
          <button
            type="button"
            onClick={handleSave}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-4 py-2 font-bold text-white cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>{form.id ? 'আপডেট সেভ করুন' : 'বেতন মাস্টারে সেভ করুন'}</span>
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
        <h3 className="text-sm font-bold text-slate-900">
          সংরক্ষিত কর্মকর্তা/কর্মচারী ({toBnDigits(list.length)} জন) — অর্থবছর {toBnDigits(normFy)}
        </h3>
        {list.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            এই অর্থবছরে এখনো কোনো কর্মকর্তা/কর্মচারী বেতন মাস্টারে যুক্ত হয়নি।
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                  <th className="py-2 px-3 text-left font-bold">নাম ও পদবী</th>
                  <th className="py-2 px-3 text-left font-bold">NID / কোড</th>
                  <th className="py-2 px-3 text-right font-bold">মোট বেতন-ভাতা</th>
                  <th className="py-2 px-3 text-right font-bold">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {list.map((p) => {
                  const sum = (p.items || []).reduce((s, it) => k2(s + accNum(it.amt)), 0);
                  return (
                    <tr key={p.id}>
                      <td className="py-2 px-3">
                        <div className="font-bold text-slate-900">{p.name}</div>
                        <div className="text-[11px] text-slate-500">{p.desig}</div>
                      </td>
                      <td className="py-2 px-3 text-[11px] text-slate-600">
                        {p.nid ? `NID: ${toBnDigits(p.nid)}` : ''}
                        {p.officeId ? ` · কোড: ${toBnDigits(p.officeId)}` : ''}
                      </td>
                      <td className="py-2 px-3 text-right font-bold text-emerald-700">
                        {formatInrZeroBn(sum)}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const nextAmts = Object.fromEntries(SAL_CODES.map(([c]) => [c, '']));
                              for (const it of p.items || []) {
                                if (it.amt > 0) nextAmts[it.code] = String(it.amt);
                              }
                              setForm({
                                id: p.id,
                                name: p.name,
                                desig: p.desig,
                                office: p.office,
                                officeId: p.officeId,
                                nid: p.nid,
                                amounts: nextAmts,
                              });
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E] cursor-pointer"
                          >
                            এডিট
                          </button>
                          {confirmDelId === p.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                const res = onDeletePayMasterEntry(p.id);
                                setConfirmDelId(null);
                                onNotify?.(res.ok, res.message || 'মুছে ফেলা হয়েছে।');
                              }}
                              className="rounded-lg bg-rose-600 text-white px-2 py-1 text-[11px] font-bold cursor-pointer"
                            >
                              নিশ্চিত
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDelId(p.id)}
                              className="rounded-lg border border-rose-200 bg-rose-50 text-rose-700 p-1 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. ছক-খ (বেতন ব্যতীত চাহিদা)
 * ============================================================================ */
export const KhaScheduleView: React.FC<{
  db: AllocationDatabase;
  fy: string;
  onSaveKhaEntries: (fy: string, entries: AccountsKhaEntry[]) => ActionResult;
  onNotify?: (ok: boolean, text: string) => void;
}> = ({ db, fy, onSaveKhaEntries, onNotify }) => {
  const accounts = useMemo(() => ensureAccountsData(db.accounts, db.officer), [db.accounts, db.officer]);
  const normFy = bnToEnDigits(fy).trim();
  const prevFy = fyPrev(normFy);

  const curTotals = useMemo(() => computeReg2Totals(accounts.reg1, normFy), [accounts.reg1, normFy]);
  const prevTotals = useMemo(() => computeReg2Totals(accounts.reg1, prevFy), [accounts.reg1, prevFy]);
  const savedMap = useMemo(() => buildKhaMap(accounts.kha, normFy), [accounts.kha, normFy]);
  const allSectors = useMemo(() => khaSectorList(accounts.sectors), [accounts.sectors]);

  const [editMode, setEditMode] = useState(false);
  const [draft, setDraft] = useState<Record<string, { arrears: string; demand: string; remark: string }>>({});

  useEffect(() => {
    setEditMode(false);
    const m: Record<string, { arrears: string; demand: string; remark: string }> = {};
    for (const s of allSectors) {
      const e = savedMap[s.code];
      m[s.code] = {
        arrears: e?.arrears ? String(e.arrears) : '',
        demand: e?.demand ? String(e.demand) : '',
        remark: e?.remark || '',
      };
    }
    setDraft(m);
  }, [normFy, savedMap, allSectors]);

  const { sheetRef, isGenerating, downloadPdf } = useAccountsSheetPdf(`ChakKha_${normFy}`, onNotify);
  const visibleList = editMode
    ? allSectors
    : allSectors.filter((s) => accNum(savedMap[s.code]?.demand) > 0);

  const handleSave = () => {
    const entries: AccountsKhaEntry[] = allSectors.map((s) => {
      const d = draft[s.code] || { arrears: '', demand: '', remark: '' };
      return {
        id: `${normFy}::${s.code}`,
        fy: normFy,
        code: s.code,
        arrears: accNum(d.arrears),
        demand: accNum(d.demand),
        remark: d.remark,
      };
    });
    const res = onSaveKhaEntries(normFy, entries);
    if (res.ok) setEditMode(false);
    onNotify?.(res.ok, res.ok ? res.message || 'সেভ হয়েছে।' : res.error || 'ত্রুটি');
  };

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center justify-end gap-2">
        {editMode ? (
          <>
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>সব সেভ করুন</span>
            </button>
            <button
              type="button"
              onClick={() => setEditMode(false)}
              className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 cursor-pointer"
            >
              বাতিল
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setEditMode(true)}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>ডেটা এন্ট্রি / এডিট</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5 text-[#E2136E]" />
              <span>প্রিন্ট / PDF</span>
            </button>
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => void downloadPdf(true)}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>পিডিএফ</span>
            </button>
          </>
        )}
      </div>

      <div
        ref={sheetRef}
        className="rounded-2xl border border-slate-200 bg-white p-4 overflow-x-auto"
      >
        <AccountsOfficialHeader
          officer={db.officer}
          office={accounts.settings.office}
          officeId={accounts.settings.officeId}
          fy={normFy}
          title={
            <>
              ছক-“খ”
              <br />
              চাহিদাপত্র প্রেরণের ‘ছক’
              <div className="text-xs font-semibold">(বেতন ও ভাতাদি ব্যতীত)</div>
            </>
          }
        />

        <table className="official-table text-xs">
          <thead>
            <tr>
              <th rowSpan={2}>অর্থনৈতিক কোড নং</th>
              <th rowSpan={2}>খাতের নাম</th>
              <th colSpan={2}>
                পূর্ববর্তী অর্থ বছর
                <br />
                {toBnDigits(prevFy)}
              </th>
              <th colSpan={5}>চলতি অর্থ বছর {toBnDigits(normFy)}</th>
            </tr>
            <tr>
              <th>প্রকৃত ব্যয়</th>
              <th>বকেয়ার পরিমাণ (যদি থাকে)</th>
              <th>এ পর্যন্ত প্রাপ্ত বরাদ্দ</th>
              <th>এ পর্যন্ত প্রকৃত ব্যয়</th>
              <th>বর্তমান অবশিষ্ট</th>
              <th>চাহিদার পরিমাণ বকেয়াসহ</th>
              <th>মন্তব্য</th>
            </tr>
            <tr className="text-[11px] text-slate-500 text-center">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
                <td key={i}>{toBnDigits(i)}</td>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {visibleList.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-6 text-center text-slate-500">
                  কোনো খাতে চাহিদা (কলাম ৮) দেওয়া হয়নি। “ডেটা এন্ট্রি / এডিট” বাটনে ক্লিক করে দিন।
                </td>
              </tr>
            ) : (
              visibleList.map((s) => {
                const cur = curTotals[s.code] || { a: 0, b: 0 };
                const pr = prevTotals[s.code] || { b: 0 };
                const d = draft[s.code] || { arrears: '', demand: '', remark: '' };
                const rem = k2(cur.a - cur.b);
                return (
                  <tr key={s.code}>
                    <td className="text-center font-semibold">{toBnDigits(s.code)}</td>
                    <td>{s.name}</td>
                    <td className="text-right">{formatInrBn(pr.b)}</td>
                    <td className="text-right">
                      {editMode ? (
                        <input
                          type="text"
                          inputMode="decimal"
                          value={d.arrears}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              [s.code]: { ...d, arrears: e.target.value },
                            }))
                          }
                          className="w-full min-w-[75px] border border-slate-300 rounded px-1.5 py-1 text-right"
                        />
                      ) : (
                        formatInrBn(accNum(d.arrears))
                      )}
                    </td>
                    <td className="text-right">{formatInrBn(cur.a)}</td>
                    <td className="text-right">{formatInrBn(cur.b)}</td>
                    <td className="text-right font-semibold">
                      {cur.a || cur.b ? formatInrZeroBn(rem) : ''}
                    </td>
                    <td className="text-right">
                      {editMode ? (
                        <input
                          type="text"
                          inputMode="decimal"
                          value={d.demand}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              [s.code]: { ...d, demand: e.target.value },
                            }))
                          }
                          className="w-full min-w-[75px] border border-slate-300 rounded px-1.5 py-1 text-right"
                        />
                      ) : (
                        formatInrBn(accNum(d.demand))
                      )}
                    </td>
                    <td>
                      {editMode ? (
                        <input
                          type="text"
                          value={d.remark}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              [s.code]: { ...d, remark: e.target.value },
                            }))
                          }
                          className="w-full min-w-[90px] border border-slate-300 rounded px-1.5 py-1"
                        />
                      ) : (
                        d.remark
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        <AccountsSignBlock
          signName={accounts.settings.signName}
          signDesig={accounts.settings.signDesig}
          signPlace={accounts.settings.signPlace}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * 6. ছক-ক (খাত ভিত্তিক সমর্পণকৃত টাকার হিসাব)
 * ============================================================================ */
export const SurrenderView: React.FC<{
  db: AllocationDatabase;
  fy: string;
  allowContentEdit?: boolean;
  onSaveNotesPrefix: (fy: string, prefix: string, values: Record<string, string>) => ActionResult;
  onNotify?: (ok: boolean, text: string) => void;
}> = ({ db, fy, allowContentEdit = true, onSaveNotesPrefix, onNotify }) => {
  const accounts = useMemo(() => ensureAccountsData(db.accounts, db.officer), [db.accounts, db.officer]);
  const normFy = bnToEnDigits(fy).trim();
  const totals = useMemo(() => computeReg2Totals(accounts.reg1, normFy), [accounts.reg1, normFy]);
  const savedSurr = useMemo(
    () => buildNotesPrefixMap(accounts.notes, normFy, 'surr:'),
    [accounts.notes, normFy]
  );

  const [editMode, setEditMode] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [metaMemo, setMetaMemo] = useState<string>(savedSurr.__memo || '');
  const [metaDate, setMetaDate] = useState<string>(savedSurr.__date || '');

  useEffect(() => {
    setEditMode(false);
    setDraft({ ...savedSurr });
    setMetaMemo(savedSurr.__memo || '');
    setMetaDate(savedSurr.__date || '');
  }, [normFy, savedSurr]);

  const rowsList = useMemo(
    () =>
      accounts.sectors.filter(
        (s) => s.code !== '3211109' && s.code !== '4124101' && s.code !== '3221108'
      ),
    [accounts.sectors]
  );

  let A = 0;
  let B = 0;
  for (const s of rowsList) {
    const t = totals[s.code] || { a: 0, b: 0 };
    A = k2(A + t.a);
    B = k2(B + t.b);
  }

  const { sheetRef, isGenerating, downloadPdf } = useAccountsSheetPdf(`Surrender_${normFy}`, onNotify);

  const handleSave = () => {
    const res = onSaveNotesPrefix(normFy, 'surr:', {
      ...draft,
      __memo: metaMemo,
      __date: metaDate,
    });
    if (res.ok) setEditMode(false);
    onNotify?.(res.ok, res.ok ? res.message || 'সেভ হয়েছে।' : res.error || 'ত্রুটি');
  };

  const handleSaveMetaOnly = () => {
    const res = onSaveNotesPrefix(normFy, 'surr:', {
      ...savedSurr,
      __memo: metaMemo,
      __date: metaDate,
    });
    onNotify?.(res.ok, res.ok ? 'তারিখ ও স্মারক সেভ হয়েছে।' : res.error || 'ত্রুটি');
  };

  let lastGroup = '';

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="font-bold text-slate-700">
            স্মারক:
            <input
              type="text"
              value={metaMemo}
              onChange={(e) => setMetaMemo(e.target.value)}
              placeholder="স্মারক নং"
              className="ml-1.5 min-h-[34px] w-40 rounded-xl border border-slate-300 bg-white px-2.5 py-1"
            />
          </label>
          <label className="font-bold text-slate-700">
            তারিখ:
            <input
              type="text"
              value={metaDate}
              onChange={(e) => setMetaDate(e.target.value)}
              placeholder="তারিখ"
              className="ml-1.5 min-h-[34px] w-32 rounded-xl border border-slate-300 bg-white px-2.5 py-1"
            />
          </label>
          {!allowContentEdit && (
            <button
              type="button"
              onClick={handleSaveMetaOnly}
              className="min-h-[34px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3 py-1 text-xs font-bold text-white cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>তারিখ ও স্মারক সেভ</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allowContentEdit && editMode ? (
            <>
              <button
                type="button"
                onClick={handleSave}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>সব সেভ করুন</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft({ ...savedSurr });
                  setEditMode(false);
                }}
                className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 cursor-pointer"
              >
                বাতিল
              </button>
            </>
          ) : (
            <>
              {allowContentEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft({ ...savedSurr });
                    setEditMode(true);
                  }}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>এডিট মোড</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-[#E2136E]" />
                <span>প্রিন্ট / PDF</span>
              </button>
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void downloadPdf(true)}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>পিডিএফ</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div
        ref={sheetRef}
        className="rounded-2xl border border-slate-200 bg-white p-4 overflow-x-auto"
      >
        {(metaMemo || metaDate) && (
          <div className="flex justify-between items-center text-xs mb-2">
            <div>স্মারক নং: {toBnDigits(metaMemo || '................')}</div>
            <div>তারিখ: {toBnDigits(metaDate || '............')}</div>
          </div>
        )}
        <AccountsOfficialHeader
          officer={db.officer}
          office={accounts.settings.office}
          officeId={accounts.settings.officeId}
          fy={normFy}
          fyCustom={fyShort(normFy)}
          title={
            <>
              ছক-“ক”
              <br />
              খাত ভিত্তিক সমর্পণকৃত টাকার হিসাব
            </>
          }
        />

        <table className="official-table text-xs">
          <thead>
            <tr>
              <th>অর্থনৈতিক কোড নং</th>
              <th>খাতের বিবরণ</th>
              <th>মোট বরাদ্দের পরিমাণ</th>
              <th>মোট খরচের পরিমাণ</th>
              <th>সমর্পণকৃত টাকার পরিমাণ</th>
              <th>মন্তব্য</th>
            </tr>
            <tr className="text-[11px] text-slate-500 text-center">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <td key={i}>{toBnDigits(i)}</td>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rowsList.map((s) => {
              const g = s.code.slice(0, 2);
              const showGroup = g !== lastGroup;
              lastGroup = g;
              const t = totals[s.code] || { a: 0, b: 0 };
              const surrAmt = k2(t.a - t.b);
              return (
                <React.Fragment key={s.code}>
                  {showGroup && (
                    <tr className="bg-slate-50/80 font-bold">
                      <td className="text-center">{toBnDigits(g)}</td>
                      <td>{SURRENDER_GROUP_LABELS[g] || ''}</td>
                      <td />
                      <td />
                      <td />
                      <td />
                    </tr>
                  )}
                  <tr>
                    <td className="text-center">{toBnDigits(s.code)}</td>
                    <td>{s.name}</td>
                    <td className="text-right">{formatInrBn(t.a)}</td>
                    <td className="text-right">{formatInrBn(t.b)}</td>
                    <td className="text-right font-bold">{formatInrBn(surrAmt)}</td>
                    <td>
                      {editMode ? (
                        <input
                          type="text"
                          value={draft[s.code] || ''}
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, [s.code]: e.target.value }))
                          }
                          className="w-full min-w-[90px] border border-slate-300 rounded px-1.5 py-1"
                        />
                      ) : (
                        savedSurr[s.code] || ''
                      )}
                    </td>
                  </tr>
                </React.Fragment>
              );
            })}
            <tr className="bg-slate-50 font-bold">
              <td />
              <td>সর্বমোট=</td>
              <td className="text-right">{formatInrZeroBn(A)}</td>
              <td className="text-right">{formatInrZeroBn(B)}</td>
              <td className="text-right">{formatInrZeroBn(A - B)}</td>
              <td />
            </tr>
          </tbody>
        </table>

        <AccountsSignBlock
          signName={accounts.settings.signName}
          signDesig={accounts.settings.signDesig}
          signPlace={accounts.settings.signPlace}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * 7. চাল ক্রয় (৪১২৪১০১) ও ব্যাংক চার্জ (৩২২১১০৮) চাহিদা
 * ============================================================================ */
export const ProcurementDemandView: React.FC<{
  kind: 'cal' | 'bnk';
  db: AllocationDatabase;
  fy: string;
  onSaveNotesPrefix: (fy: string, prefix: string, values: Record<string, string>) => ActionResult;
  onNotify?: (ok: boolean, text: string) => void;
}> = ({ kind, db, fy, onSaveNotesPrefix, onNotify }) => {
  const accounts = useMemo(() => ensureAccountsData(db.accounts, db.officer), [db.accounts, db.officer]);
  const normFy = bnToEnDigits(fy).trim();
  const prevFy = fyPrev(normFy);

  const savedRepNotes = useMemo(
    () => buildNotesPrefixMap(accounts.notes, normFy, 'rep:'),
    [accounts.notes, normFy]
  );
  const savedDemNotes = useMemo(
    () => buildNotesPrefixMap(accounts.notes, normFy, 'dem:'),
    [accounts.notes, normFy]
  );
  const prevRepNotes = useMemo(
    () => buildNotesPrefixMap(accounts.notes, prevFy, 'rep:'),
    [accounts.notes, prevFy]
  );

  const placeParts = (accounts.settings.signPlace || '').split(',').map((s) => s.trim());
  const defaultMon = savedRepNotes.month || 'জুন';

  const [editMode, setEditMode] = useState(false);
  const [draftDem, setDraftDem] = useState<Record<string, string>>({});

  useEffect(() => {
    setEditMode(false);
    setDraftDem({
      cal_dist: savedDemNotes.cal_dist || placeParts[1] || '',
      cal_upz: savedDemNotes.cal_upz || placeParts[0] || '',
      cal_paidArr: savedDemNotes.cal_paidArr || '',
      cal_remark: savedDemNotes.cal_remark || '',
      bnk_dist: savedDemNotes.bnk_dist || placeParts[1] || '',
      bnk_upz: savedDemNotes.bnk_upz || placeParts[0] || '',
      bnk_arrears: savedDemNotes.bnk_arrears || '',
      bnk_paidArr: savedDemNotes.bnk_paidArr || '',
      bnk_remark: savedDemNotes.bnk_remark || '',
    });
  }, [normFy, savedDemNotes]);

  const lsdProc = useMemo(
    () => getLsdProcurementByFyAndMonth(db.lsdKhamars || [], db.lsdReceiptSectors, normFy, defaultMon),
    [db.lsdKhamars, db.lsdReceiptSectors, normFy, defaultMon]
  );
  const rates = useMemo(
    () => getProcurementRatesForFy(accounts.settings, normFy),
    [accounts.settings, normFy]
  );
  const reg2Totals = useMemo(
    () => computeReg2Totals(accounts.reg1, normFy),
    [accounts.reg1, normFy]
  );

  const repCalc = useMemo(
    () =>
      computeReimbursementValues({
        arDhan: accNum(savedRepNotes.ar_dhan),
        arChal: accNum(savedRepNotes.ar_chal),
        q: {
          bd: lsdProc.boroDhanMt,
          ad: lsdProc.amonDhanMt,
          bc: lsdProc.boroChalMt,
          ac: lsdProc.amonChalMt,
        },
        r: rates,
        reg2Totals,
      }),
    [savedRepNotes, lsdProc, rates, reg2Totals]
  );

  const demValues = useMemo(
    () => computeDemandSchedule(kind, repCalc, editMode ? draftDem : savedDemNotes),
    [kind, repCalc, draftDem, savedDemNotes, editMode]
  );

  const prevClosing = prevRepNotes.closing;
  const mismatch =
    prevClosing !== undefined && Math.abs(accNum(prevClosing) - repCalc.c5) > 0.01;

  const { sheetRef, isGenerating, downloadPdf } = useAccountsSheetPdf(
    `${kind === 'cal' ? 'Chal_Demand_4124101' : 'Bank_Charge_3221108'}_${normFy}`,
    onNotify
  );

  const handleSave = () => {
    const merged = { ...savedDemNotes, ...draftDem };
    const res = onSaveNotesPrefix(normFy, 'dem:', merged);
    if (res.ok) setEditMode(false);
    onNotify?.(res.ok, res.ok ? res.message || 'সেভ হয়েছে।' : res.error || 'ত্রুটি');
  };

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold text-slate-600">
          পুনর্ভরণ রিপোর্টের মাস ({defaultMon}) ও এলএসডি সংগ্রহ ({toBnDigits(lsdProc.usedKhamars.length)}টি খামাল) থেকে স্বয়ংক্রিয়ভাবে হিসাবকৃত
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editMode ? (
            <>
              <button
                type="button"
                onClick={handleSave}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>সব সেভ করুন</span>
              </button>
              <button
                type="button"
                onClick={() => setEditMode(false)}
                className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 cursor-pointer"
              >
                বাতিল
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setEditMode(true)}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>এডিট মোড</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-[#E2136E]" />
                <span>প্রিন্ট / PDF</span>
              </button>
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void downloadPdf(true)}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>পিডিএফ</span>
              </button>
            </>
          )}
        </div>
      </div>

      {mismatch && (
        <div className="no-print rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-950 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            সতর্কতা: গত অর্থবছর ({toBnDigits(prevFy)}) জুন মাসের অপরিশোধিত বিল ছিল{' '}
            {formatInrZeroBn(accNum(prevClosing))}, কিন্তু চলতি বছরের বকেয়া {formatInrZeroBn(repCalc.c5)} — পুনর্ভরণ রিপোর্টে যাচাই করুন।
          </span>
        </div>
      )}

      <div
        ref={sheetRef}
        className="rounded-2xl border border-slate-200 bg-white p-4 overflow-x-auto"
      >
        <AccountsOfficialHeader
          officer={db.officer}
          office={accounts.settings.office}
          officeId={accounts.settings.officeId}
          fy={normFy}
          title={
            kind === 'cal' ? (
              <>
                ছক “ক”
                <br />
                {toBnDigits(normFy)} অর্থবছরে কোড নং- ৪১২৪১০১ এ চাল ক্রয় চাহিদা প্রেরণের ছক
              </>
            ) : (
              <>
                ছক “খ”
                <br />
                {toBnDigits(normFy)} অর্থবছরে অর্থনৈতিক কোড নং- ৩২২১১০৮ এ ব্যাংক চার্জ চাহিদা প্রেরণের ছক
              </>
            )
          }
        />

        {kind === 'cal' ? (
          <table className="official-table text-xs">
            <thead>
              <tr>
                <th rowSpan={2}>ক্রঃ নং</th>
                <th rowSpan={2}>জেলার নাম</th>
                <th rowSpan={2}>উপজেলার নাম</th>
                <th colSpan={3}>উপজেলায় অভ্যন্তরীণ ধান ও চাল সংগ্রহ বাবদ মোট বিল (টাকায়)</th>
                <th rowSpan={2}>{toBnDigits(normFy)} অর্থবছরে বরাদ্দকৃত টাকার পরিমাণ</th>
                <th colSpan={3}>এ পর্যন্ত পরিশোধিত টাকার পরিমাণ</th>
                <th rowSpan={2}>অব্যয়িত টাকার পরিমাণ (৭-১০)</th>
                <th rowSpan={2}>নতুন চাহিদার পরিমাণ (৬-৭)</th>
                <th rowSpan={2}>মন্তব্য</th>
              </tr>
              <tr>
                <th>চলতি বছরে সংগৃহীত ধান ও চালের মূল্য বাবদ বিল</th>
                <th>গত বছরের বকেয়া</th>
                <th>সর্বমোট (৪+৫)</th>
                <th>বকেয়া পরিশোধ</th>
                <th>চলতি বিল পরিশোধ</th>
                <th>সর্বমোট</th>
              </tr>
              <tr className="text-[11px] text-slate-500 text-center">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((i) => (
                  <td key={i}>{toBnDigits(i)}</td>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              <tr>
                <td className="text-center">{toBnDigits(1)}</td>
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={draftDem.cal_dist || ''}
                      onChange={(e) => setDraftDem({ ...draftDem, cal_dist: e.target.value })}
                      className="min-w-[80px] border border-slate-300 rounded px-1.5 py-1"
                    />
                  ) : (
                    draftDem.cal_dist || ''
                  )}
                </td>
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={draftDem.cal_upz || ''}
                      onChange={(e) => setDraftDem({ ...draftDem, cal_upz: e.target.value })}
                      className="min-w-[80px] border border-slate-300 rounded px-1.5 py-1"
                    />
                  ) : (
                    draftDem.cal_upz || ''
                  )}
                </td>
                {[4, 5, 6, 7].map((idx) => (
                  <td key={idx} className="text-right">
                    {formatInrPlainBn(demValues[idx])}
                  </td>
                ))}
                <td className="text-right">
                  {editMode ? (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={draftDem.cal_paidArr || ''}
                      onChange={(e) => setDraftDem({ ...draftDem, cal_paidArr: e.target.value })}
                      className="min-w-[75px] border border-slate-300 rounded px-1.5 py-1 text-right"
                    />
                  ) : (
                    formatInrPlainBn(demValues[8])
                  )}
                </td>
                {[9, 10, 11, 12].map((idx) => (
                  <td key={idx} className="text-right font-semibold">
                    {formatInrPlainBn(demValues[idx])}
                  </td>
                ))}
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={draftDem.cal_remark || ''}
                      onChange={(e) => setDraftDem({ ...draftDem, cal_remark: e.target.value })}
                      className="min-w-[85px] border border-slate-300 rounded px-1.5 py-1"
                    />
                  ) : (
                    draftDem.cal_remark || ''
                  )}
                </td>
              </tr>
              <tr className="bg-slate-50 font-bold">
                <td colSpan={3} className="text-center">
                  সর্বমোট=
                </td>
                {[4, 5, 6, 7, 8, 9, 10, 11, 12].map((idx) => (
                  <td key={idx} className="text-right">
                    {formatInrPlainBn(demValues[idx])}
                  </td>
                ))}
                <td />
              </tr>
            </tbody>
          </table>
        ) : (
          <table className="official-table text-xs">
            <thead>
              <tr>
                <th rowSpan={2}>ক্রঃ নং</th>
                <th rowSpan={2}>জেলার নাম</th>
                <th rowSpan={2}>উপজেলার নাম</th>
                <th rowSpan={2}>চলতি অর্থবছরের ধান ও চাল ক্রয়ের পরিমাণ (টাকায়)</th>
                <th colSpan={3}>১% হারে ব্যাংক চার্জের চাহিদা</th>
                <th rowSpan={2}>{toBnDigits(normFy)} অর্থবছরে বরাদ্দকৃত টাকার পরিমাণ</th>
                <th colSpan={3}>এ পর্যন্ত পরিশোধিত টাকার পরিমাণ</th>
                <th rowSpan={2}>অব্যয়িত টাকার পরিমাণ (৮-১১)</th>
                <th rowSpan={2}>নতুন চাহিদার পরিমাণ (৭-৮)</th>
                <th rowSpan={2}>মন্তব্য</th>
              </tr>
              <tr>
                <th>চলতি বছর</th>
                <th>বকেয়া</th>
                <th>মোট</th>
                <th>বকেয়া পরিশোধ</th>
                <th>চলতি বিল পরিশোধ</th>
                <th>সর্বমোট</th>
              </tr>
              <tr className="text-[11px] text-slate-500 text-center">
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((i) => (
                  <td key={i}>{toBnDigits(i)}</td>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              <tr>
                <td className="text-center">{toBnDigits(1)}</td>
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={draftDem.bnk_dist || ''}
                      onChange={(e) => setDraftDem({ ...draftDem, bnk_dist: e.target.value })}
                      className="min-w-[80px] border border-slate-300 rounded px-1.5 py-1"
                    />
                  ) : (
                    draftDem.bnk_dist || ''
                  )}
                </td>
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={draftDem.bnk_upz || ''}
                      onChange={(e) => setDraftDem({ ...draftDem, bnk_upz: e.target.value })}
                      className="min-w-[80px] border border-slate-300 rounded px-1.5 py-1"
                    />
                  ) : (
                    draftDem.bnk_upz || ''
                  )}
                </td>
                <td className="text-right">{formatInrPlainBn(demValues[4])}</td>
                <td className="text-right">{formatInrPlainBn(demValues[5])}</td>
                <td className="text-right">
                  {editMode ? (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={draftDem.bnk_arrears || ''}
                      onChange={(e) => setDraftDem({ ...draftDem, bnk_arrears: e.target.value })}
                      className="min-w-[75px] border border-slate-300 rounded px-1.5 py-1 text-right"
                    />
                  ) : (
                    formatInrPlainBn(demValues[6])
                  )}
                </td>
                <td className="text-right font-semibold">{formatInrPlainBn(demValues[7])}</td>
                <td className="text-right">{formatInrPlainBn(demValues[8])}</td>
                <td className="text-right">
                  {editMode ? (
                    <input
                      type="text"
                      inputMode="decimal"
                      value={draftDem.bnk_paidArr || ''}
                      onChange={(e) => setDraftDem({ ...draftDem, bnk_paidArr: e.target.value })}
                      className="min-w-[75px] border border-slate-300 rounded px-1.5 py-1 text-right"
                    />
                  ) : (
                    formatInrPlainBn(demValues[9])
                  )}
                </td>
                {[10, 11, 12, 13].map((idx) => (
                  <td key={idx} className="text-right font-semibold">
                    {formatInrPlainBn(demValues[idx])}
                  </td>
                ))}
                <td>
                  {editMode ? (
                    <input
                      type="text"
                      value={draftDem.bnk_remark || ''}
                      onChange={(e) => setDraftDem({ ...draftDem, bnk_remark: e.target.value })}
                      className="min-w-[85px] border border-slate-300 rounded px-1.5 py-1"
                    />
                  ) : (
                    draftDem.bnk_remark || ''
                  )}
                </td>
              </tr>
              <tr className="bg-slate-50 font-bold">
                <td colSpan={3} className="text-center">
                  সর্বমোট=
                </td>
                {[4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((idx) => (
                  <td key={idx} className="text-right">
                    {formatInrPlainBn(demValues[idx])}
                  </td>
                ))}
                <td />
              </tr>
            </tbody>
          </table>
        )}

        <AccountsSignBlock
          signName={accounts.settings.signName}
          signDesig={accounts.settings.signDesig}
          signPlace={accounts.settings.signPlace}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * 8. মাসিক প্রকৃত ব্যয়ের হিসাব বিবরণী (`MexpView`)
 * ============================================================================ */
export const MexpView: React.FC<{
  db: AllocationDatabase;
  fy: string;
  allowContentEdit?: boolean;
  onSaveMexpMonth: (monthEntry: AccountsMexpMonth) => ActionResult;
  onNotify?: (ok: boolean, text: string) => void;
}> = ({ db, fy, allowContentEdit = true, onSaveMexpMonth, onNotify }) => {
  const accounts = useMemo(() => ensureAccountsData(db.accounts, db.officer), [db.accounts, db.officer]);
  const normFy = bnToEnDigits(fy).trim();

  const [month, setMonth] = useState<string>('জুলাই');
  const [editMode, setEditMode] = useState(false);
  const [showDraft, setShowDraft] = useState(false);
  const [showSalaryModal, setShowSalaryModal] = useState(false);
  const [selectedPmIds, setSelectedPmIds] = useState<Record<string, boolean>>({});
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualSectorCode, setManualSectorCode] = useState(accounts.sectors[0]?.code || '3111101');
  const [manualAmount, setManualAmount] = useState('');

  const computed = useMemo(
    () => computeMexpState(accounts.mexp, normFy, month, accounts.sectors),
    [accounts.mexp, normFy, month, accounts.sectors]
  );

  const [draftMeta, setDraftMeta] = useState<{ memo?: string; date?: string }>({});
  const [draftRows, setDraftRows] = useState<AccountsMexpRow[]>([]);
  const [draftApproved, setDraftApproved] = useState<AccountsMexpApprovedBill[]>([]);

  useEffect(() => {
    setEditMode(false);
    setDraftMeta(computed.currentEntry.meta || {});
    setDraftRows(computed.rows.map((r) => ({ ...r })));
    setDraftApproved((computed.currentEntry.approved || []).map((a) => ({ ...a })));
  }, [normFy, month, computed.currentEntry, computed.rows]);

  const activeRows = allowContentEdit && editMode ? draftRows : computed.rows;
  const activeApproved = allowContentEdit && editMode ? draftApproved : computed.currentEntry.approved || [];
  const activeMeta = editMode || !allowContentEdit ? draftMeta : computed.currentEntry.meta || {};

  const fyBills = useMemo(
    () => accounts.bills.filter((b) => bnToEnDigits(b.fy).trim() === normFy),
    [accounts.bills, normFy]
  );
  const fyPayMaster = useMemo(
    () => accounts.payMaster.filter((p) => bnToEnDigits(p.fy).trim() === normFy),
    [accounts.payMaster, normFy]
  );

  const sectorNameByCode = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of accounts.sectors) m.set(s.code, s.name);
    return m;
  }, [accounts.sectors]);

  const adjustRowAmount = (code: string, delta: number) => {
    const cleanCode = bnToEnDigits(code).trim();
    setDraftRows((prev) => {
      const idx = prev.findIndex((r) => bnToEnDigits(r.code).trim() === cleanCode);
      if (idx >= 0) {
        return prev.map((r, i) =>
          i === idx ? { ...r, cur: Math.max(0, k2(accNum(r.cur) + delta)) } : r
        );
      }
      if (delta <= 0) return prev;
      return [
        ...prev,
        {
          code: cleanCode,
          name: sectorNameByCode.get(cleanCode) || 'অন্যান্য খাত',
          cur: k2(delta),
          note: '',
        },
      ];
    });
  };

  const approveBill = (billId: string, code: string, gross: number, salaryBreakdown?: Array<{ code: string; name: string; amt: number }>) => {
    if (!editMode) return;
    if (computed.usedIds[billId]) {
      onNotify?.(
        false,
        `এই বিলটি ইতিমধ্যে "${computed.usedIds[billId]}" মাসে অনুমোদন করা হয়েছে।`
      );
      return;
    }
    if (draftApproved.some((a) => a.id === billId || a.id.startsWith(`${billId}::`))) return;
    if (salaryBreakdown && salaryBreakdown.length > 0) {
      const entries = salaryBreakdown
        .filter((sb) => accNum(sb.amt) > 0)
        .map((sb) => ({ id: `${billId}::${sb.code}`, code: sb.code, amt: accNum(sb.amt) }));
      setDraftApproved((prev) => [...prev, ...entries]);
      entries.forEach((e) => adjustRowAmount(e.code, e.amt));
      return;
    }
    setDraftApproved((prev) => [...prev, { id: billId, code, amt: gross }]);
    adjustRowAmount(code, gross);
  };

  const unapproveBill = (billId: string) => {
    if (!editMode) return;
    const matched = draftApproved.filter((a) => a.id === billId || a.id.startsWith(`${billId}::`));
    if (matched.length === 0) return;
    setDraftApproved((prev) => prev.filter((a) => a.id !== billId && !a.id.startsWith(`${billId}::`)));
    for (const item of matched) {
      adjustRowAmount(item.code, -accNum(item.amt));
    }
  };

  const handleApplySalaryMaster = () => {
    const chosen = fyPayMaster.filter((p) => selectedPmIds[p.id]);
    if (!chosen.length) {
      onNotify?.(false, 'কমপক্ষে একজন কর্মকর্তা/কর্মচারী নির্বাচন করুন।');
      return;
    }
    for (const emp of chosen) {
      for (const it of emp.items || []) {
        if (accNum(it.amt) > 0) adjustRowAmount(it.code, accNum(it.amt));
      }
    }
    setShowSalaryModal(false);
    setSelectedPmIds({});
    onNotify?.(true, `${toBnDigits(chosen.length)} জনের বেতন-ভাতা চলতি মাসে যোগ হয়েছে।`);
  };

  const handleApplyManualAdd = () => {
    const amt = accNum(manualAmount);
    if (!amt) {
      onNotify?.(false, 'সঠিক টাকার পরিমাণ দিন।');
      return;
    }
    adjustRowAmount(manualSectorCode, amt);
    setManualAmount('');
    setShowManualModal(false);
    onNotify?.(true, 'খাতে টাকা যোগ হয়েছে।');
  };

  const handleSave = () => {
    const res = onSaveMexpMonth({
      id: `${normFy}::${month}`,
      fy: normFy,
      month,
      meta: draftMeta,
      rows: draftRows,
      approved: draftApproved,
    });
    if (res.ok) setEditMode(false);
    onNotify?.(res.ok, res.ok ? res.message || 'সেভ হয়েছে।' : res.error || 'ত্রুটি');
  };

  // Build grouped display model matching GAS `mxModel()`
  const groupedSections = useMemo(() => {
    const rowByCode = new Map<string, { row: AccountsMexpRow; idx: number }>();
    activeRows.forEach((r, idx) => rowByCode.set(bnToEnDigits(r.code).trim(), { row: r, idx }));
    const usedCodes = new Set<string>();
    const sections: Array<{
      g: string;
      rows: Array<{
        code: string;
        showCode: string;
        name: string;
        prev: number;
        cur: number;
        cum: number;
        note: string;
        idx: number;
        extra: boolean;
      }>;
    }> = [];

    for (const grp of MXL_GROUPS) {
      const list = grp.rows.map(([code, defName, displayCode]) => {
        usedCodes.add(code);
        const found = rowByCode.get(code);
        const prev = accNum(computed.cumPrev[code] || 0);
        const cur = found ? accNum(found.row.cur) : 0;
        return {
          code,
          showCode: displayCode || code,
          name: defName,
          prev,
          cur,
          cum: k2(prev + cur),
          note: found?.row.note || '',
          idx: found ? found.idx : -1,
          extra: false,
        };
      });
      sections.push({ g: grp.g, rows: list });
    }

    const extras: Array<{
      code: string;
      showCode: string;
      name: string;
      prev: number;
      cur: number;
      cum: number;
      note: string;
      idx: number;
      extra: boolean;
    }> = [];

    activeRows.forEach((r, idx) => {
      const c = bnToEnDigits(r.code).trim();
      if (usedCodes.has(c)) return;
      usedCodes.add(c);
      const prev = accNum(computed.cumPrev[c] || 0);
      const cur = accNum(r.cur);
      extras.push({
        code: c,
        showCode: c,
        name: sectorNameByCode.get(c) || r.name || 'অন্যান্য খাত',
        prev,
        cur,
        cum: k2(prev + cur),
        note: r.note || '',
        idx,
        extra: true,
      });
    });

    for (const c of Object.keys(computed.cumPrev)) {
      if (usedCodes.has(c) || !computed.cumPrev[c]) continue;
      const prev = accNum(computed.cumPrev[c]);
      extras.push({
        code: c,
        showCode: c,
        name: sectorNameByCode.get(c) || 'অন্যান্য খাত',
        prev,
        cur: 0,
        cum: prev,
        note: '',
        idx: -1,
        extra: true,
      });
    }

    if (extras.length > 0) {
      const targetSp = sections.find((s) => s.g.includes('বিশেষ কার্যক্রম'));
      if (targetSp) {
        targetSp.rows.push(...extras);
      } else {
        sections.push({ g: 'অন্যান্য খাত', rows: extras });
      }
    }
    return sections;
  }, [activeRows, computed.cumPrev, sectorNameByCode]);

  const grandSums = useMemo(() => {
    let p = 0;
    let c = 0;
    for (const s of groupedSections) {
      for (const r of s.rows) {
        p = k2(p + r.prev);
        c = k2(c + r.cur);
      }
    }
    return { p, c, t: k2(p + c) };
  }, [groupedSections]);

  const yrStr = mxYear(normFy, month);
  const officeParts = String(accounts.settings.office || '').split(',');
  const officeLine1 = officeParts[0] || '';
  const officeLine2 = officeParts.slice(1).join(',').trim();
  const { sheetRef, isGenerating, downloadPdf } = useAccountsSheetPdf(
    `Mexp_${month}_${yrStr}_${normFy}`,
    onNotify
  );

  const handleSaveMetaOnly = () => {
    const res = onSaveMexpMonth({
      id: `${normFy}::${month}`,
      fy: normFy,
      month,
      meta: draftMeta,
      rows: computed.rows,
      approved: computed.currentEntry.approved || [],
    });
    onNotify?.(res.ok, res.ok ? 'মাসের তারিখ ও স্মারক সেভ হয়েছে।' : res.error || 'ত্রুটি');
  };

  return (
    <div className="space-y-3">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="font-bold text-slate-700">হিসাবের মাস:</label>
          <select
            value={month}
            onChange={(e) => {
              setEditMode(false);
              setMonth(e.target.value);
            }}
            className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
          >
            {ACCOUNTS_MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          {!allowContentEdit && (
            <>
              <input
                type="text"
                value={draftMeta.memo || ''}
                onChange={(e) => setDraftMeta({ ...draftMeta, memo: e.target.value })}
                placeholder="স্মারক নং"
                className="min-h-[36px] w-36 rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
              <input
                type="text"
                value={draftMeta.date || ''}
                onChange={(e) => setDraftMeta({ ...draftMeta, date: e.target.value })}
                placeholder="তারিখ"
                className="min-h-[36px] w-28 rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={handleSaveMetaOnly}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>তারিখ ও স্মারক সেভ</span>
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allowContentEdit && (
            <button
              type="button"
              onClick={() => setShowDraft((v) => !v)}
              className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                showDraft
                  ? 'border-[#E2136E] bg-rose-50 text-[#E2136E]'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              খসড়া ছক (বিল বাছাই)
            </button>
          )}

          {allowContentEdit && editMode ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setSelectedPmIds({});
                  setShowSalaryModal(true);
                }}
                className="min-h-[36px] rounded-xl border border-sky-300 bg-sky-50 hover:bg-sky-100 px-3 py-1.5 text-xs font-bold text-sky-900 cursor-pointer"
              >
                বেতন মাস্টার থেকে যোগ
              </button>
              <button
                type="button"
                onClick={() => setShowManualModal(true)}
                className="min-h-[36px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 cursor-pointer"
              >
                ম্যানুয়াল যোগ
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>সব সেভ করুন</span>
              </button>
              <button
                type="button"
                onClick={() => setEditMode(false)}
                className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 cursor-pointer"
              >
                বাতিল
              </button>
            </>
          ) : (
            <>
              {allowContentEdit && (
                <button
                  type="button"
                  onClick={() => setEditMode(true)}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>এডিট মোড</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-[#E2136E]" />
                <span>প্রিন্ট / PDF</span>
              </button>
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void downloadPdf(false)}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>পিডিএফ</span>
              </button>
            </>
          )}
        </div>
      </div>

      {computed.missMonths.length > 0 && (
        <div className="no-print rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-950 font-semibold">
          তথ্য: {computed.missMonths.join(', ')} মাসের ব্যয় সেভ করা নেই, তাই “পূর্ববর্তী মাস পর্যন্ত”
          কলামে সেগুলো ধরা হয়নি।
        </div>
      )}

      {/* খসড়া ছক (বিল বাছাই) */}
      {allowContentEdit && showDraft && (
        <div className="no-print rounded-2xl border border-rose-200 bg-rose-50/30 p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="font-bold text-slate-900">খসড়া ছক (টি.আর. ২১ বিল বাছাই)</h4>
              <p className="text-[11px] text-slate-600">
                অনুমোদিত বিলের মোট (ক) সংশ্লিষ্ট খাতের চলতি মাসে যোগ হয়। আগে “এডিট মোড” চালু করে অনুমোদন/বাতিল করুন।
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDraft(false)}
              className="p-1 rounded-lg hover:bg-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {fyBills.length === 0 ? (
            <p className="text-slate-500">
              এই অর্থবছরে কোনো বিল নেই। আগে “বিল (টি.আর. ফরম ২১)” থেকে বিল তৈরি করুন।
            </p>
          ) : (
            <div className="overflow-x-auto bg-white rounded-xl border border-slate-200">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="py-2 px-2.5 text-left">ভাউচার / প্রাপক</th>
                    <th className="py-2 px-2.5 text-left">খাত</th>
                    <th className="py-2 px-2.5 text-right">মোট (ক)</th>
                    <th className="py-2 px-2.5 text-right">অবস্থা</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {fyBills.map((b) => {
                    const isMine = activeApproved.some(
                      (a) => a.id === b.id || a.id.startsWith(`${b.id}::`)
                    );
                    const otherMonth = computed.usedIds[b.id];
                    const bGross = calcBillTotals(b, 0).g;
                    return (
                      <tr key={b.id}>
                        <td className="py-2 px-2.5">
                          <span className="font-bold">
                            {b.billKind === 'salary'
                              ? `বেতন বিল${b.voucher ? ` (${toBnDigits(b.voucher)})` : ''}`
                              : toBnDigits(b.voucher || '(ভাউচার নেই)')}
                          </span>
                          {b.payee ? ` — ${b.payee}` : ''}
                        </td>
                        <td className="py-2 px-2.5">
                          {b.billKind === 'salary'
                            ? `${b.title || 'বেতন-ভাতাদি'} (${toBnDigits(b.salaryBreakdown?.length || b.items.length)}টি খাত)`
                            : `${toBnDigits(b.code)} · ${sectorNameByCode.get(b.code) || b.title}`}
                        </td>
                        <td className="py-2 px-2.5 text-right font-bold">
                          {formatInrZeroBn(bGross)}
                        </td>
                        <td className="py-2 px-2.5 text-right">
                          {editMode ? (
                            isMine ? (
                              <button
                                type="button"
                                onClick={() => unapproveBill(b.id)}
                                className="rounded-lg border border-rose-300 bg-rose-50 text-rose-700 px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                              >
                                বাতিল
                              </button>
                            ) : otherMonth ? (
                              <span className="text-[11px] text-slate-500">
                                {otherMonth} মাসে অনুমোদিত
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => approveBill(b.id, b.code, bGross, b.salaryBreakdown)}
                                className="rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                              >
                                অনুমোদন
                              </button>
                            )
                          ) : isMine ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                              <Check className="h-3.5 w-3.5" /> এই মাসে অনুমোদিত
                            </span>
                          ) : otherMonth ? (
                            <span className="text-slate-500">{otherMonth} মাসে অনুমোদিত</span>
                          ) : (
                            <span className="text-slate-400">অনুমোদিত নয়</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Printable Official Statement */}
      <div
        ref={sheetRef}
        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 overflow-x-auto text-xs"
      >
        <OfficialDualLogoHeader officer={db.officer} mode="report" className="mb-3">
          <div className="text-center leading-relaxed">
            <div className="text-sm sm:text-base font-bold">গণপ্রজাতন্ত্রী বাংলাদেশ সরকার</div>
            <div>{officeLine1}</div>
            {officeLine2 && <div>{officeLine2}</div>}
          </div>
        </OfficialDualLogoHeader>

        <div className="flex flex-wrap justify-between items-center gap-3 mb-2">
          <div>
            স্মারক নং :{' '}
            {editMode ? (
              <input
                type="text"
                value={activeMeta.memo || ''}
                onChange={(e) => setDraftMeta({ ...draftMeta, memo: e.target.value })}
                className="min-w-[220px] border border-slate-300 rounded px-2 py-1"
              />
            ) : (
              toBnDigits(activeMeta.memo || '................................')
            )}
          </div>
          <div>
            তারিখ:{' '}
            {editMode ? (
              <input
                type="text"
                value={activeMeta.date || ''}
                onChange={(e) => setDraftMeta({ ...draftMeta, date: e.target.value })}
                className="min-w-[120px] border border-slate-300 rounded px-2 py-1"
              />
            ) : (
              toBnDigits(activeMeta.date || '................')
            )}
          </div>
        </div>

        <p className="font-semibold mb-3 leading-relaxed">
          বিষয়: মাসিক প্রকৃত ব্যয়ের হিসাব বিবরণী।
          <br />
          অর্থবছর - {toBnDigits(normFy)}
          <br />
          হিসাবের মাস: {month}/{toBnDigits(yrStr)}
        </p>

        <table className="official-table text-xs">
          <thead>
            <tr>
              <th>অর্থনৈতিক খাতের বিবরণ</th>
              <th>কোড নং</th>
              <th>পূর্ববর্তী মাস পর্যন্ত প্রকৃত ব্যয়</th>
              <th>
                চলতি মাসের প্রকৃত ব্যয় ({month}/{toBnDigits(yrStr)} খ্রিঃ)
              </th>
              <th>
                ক্রমপুঞ্জিত প্রকৃত ব্যয় (জুলাই/{toBnDigits(normFy.slice(2, 4))} হতে {month}/
                {toBnDigits(yrStr.slice(2))})
              </th>
              <th>মন্তব্য</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {groupedSections.map((grp) => {
              const visibleRows = grp.rows.filter(
                (r) => editMode || !r.extra || r.prev || r.cur || r.cum || r.note
              );
              return (
                <React.Fragment key={grp.g}>
                  <tr className="bg-slate-100/80 font-bold">
                    <td colSpan={6}>{grp.g}</td>
                  </tr>
                  {visibleRows.map((r) => (
                    <tr key={r.code}>
                      <td>{r.name}</td>
                      <td className="text-center">{toBnDigits(r.showCode)}</td>
                      <td className="text-right">{r.prev ? formatInrZeroBn(r.prev) : ''}</td>
                      <td className="text-right">
                        {editMode && r.idx >= 0 ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={draftRows[r.idx]?.cur ? String(draftRows[r.idx].cur) : ''}
                            onChange={(e) =>
                              setDraftRows((prev) =>
                                prev.map((row, i) =>
                                  i === r.idx ? { ...row, cur: accNum(e.target.value) } : row
                                )
                              )
                            }
                            className="w-full min-w-[90px] border border-slate-300 rounded px-1.5 py-0.5 text-right"
                          />
                        ) : r.cur ? (
                          formatInrZeroBn(r.cur)
                        ) : (
                          ''
                        )}
                      </td>
                      <td className="text-right font-semibold">
                        {r.cum ? formatInrZeroBn(r.cum) : ''}
                      </td>
                      <td>
                        {editMode && r.idx >= 0 ? (
                          <input
                            type="text"
                            value={draftRows[r.idx]?.note || ''}
                            onChange={(e) =>
                              setDraftRows((prev) =>
                                prev.map((row, i) =>
                                  i === r.idx ? { ...row, note: e.target.value } : row
                                )
                              )
                            }
                            className="w-full min-w-[85px] border border-slate-300 rounded px-1.5 py-0.5"
                          />
                        ) : (
                          r.note
                        )}
                      </td>
                    </tr>
                  ))}
                </React.Fragment>
              );
            })}
            <tr className="bg-slate-50 font-bold">
              <td colSpan={2}>সর্বমোট:</td>
              <td className="text-right">{formatInrZeroBn(grandSums.p)}</td>
              <td className="text-right">{formatInrZeroBn(grandSums.c)}</td>
              <td className="text-right">{formatInrZeroBn(grandSums.t)}</td>
              <td />
            </tr>
          </tbody>
        </table>

        <div className="flex flex-wrap justify-between items-end gap-4 mt-8">
          <div className="leading-relaxed">
            <div className="font-bold">প্রাপক:</div>
            <div>{accounts.settings.rcptName}</div>
            <div>{accounts.settings.rcptDesig}</div>
          </div>
          <AccountsSignBlock
            signName={accounts.settings.signName}
            signDesig={accounts.settings.signDesig}
            signPlace={accounts.settings.signPlace}
          />
        </div>
      </div>

      {/* Salary Master Modal */}
      {showSalaryModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowSalaryModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-4 space-y-3 shadow-xl border border-slate-200 max-h-[80vh] overflow-y-auto text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-sm font-bold text-slate-900">বেতন মাস্টার থেকে যোগ</h4>
            {fyPayMaster.length === 0 ? (
              <p className="text-slate-500">
                এই অর্থবছরে কোনো কর্মকর্তা/কর্মচারী বেতন মাস্টারে নেই। আগে “বেতন মাস্টার” পেজে যোগ করুন।
              </p>
            ) : (
              <div className="space-y-1.5">
                {fyPayMaster.map((emp) => {
                  const sum = (emp.items || []).reduce((s, it) => k2(s + accNum(it.amt)), 0);
                  return (
                    <label
                      key={emp.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-2.5 cursor-pointer hover:bg-rose-50/40"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedPmIds[emp.id])}
                          onChange={(e) =>
                            setSelectedPmIds((prev) => ({ ...prev, [emp.id]: e.target.checked }))
                          }
                        />
                        <span className="font-bold text-slate-800">{emp.name}</span>
                        <span className="text-slate-500">({emp.desig})</span>
                      </div>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        {formatInrZeroBn(sum)}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSalaryModal(false)}
                className="rounded-xl border border-slate-300 px-3 py-1.5 font-bold cursor-pointer"
              >
                বাতিল
              </button>
              {fyPayMaster.length > 0 && (
                <button
                  type="button"
                  onClick={handleApplySalaryMaster}
                  className="rounded-xl bg-[#E2136E] text-white px-4 py-1.5 font-bold cursor-pointer"
                >
                  যোগ করুন
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Manual Add Modal */}
      {showManualModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowManualModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-4 space-y-3 shadow-xl border border-slate-200 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-sm font-bold text-slate-900">ম্যানুয়াল খাত যোগ</h4>
            <div>
              <label className="block font-bold text-slate-700 mb-1">অর্থনৈতিক খাত</label>
              <select
                value={manualSectorCode}
                onChange={(e) => setManualSectorCode(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-slate-300 px-2.5 py-1.5 font-bold"
              >
                {accounts.sectors.map((s) => (
                  <option key={s.code} value={s.code}>
                    {toBnDigits(s.code)} — {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">টাকার পরিমাণ</label>
              <input
                type="text"
                inputMode="decimal"
                value={manualAmount}
                onChange={(e) => setManualAmount(e.target.value)}
                placeholder="০"
                className="w-full min-h-[38px] rounded-xl border border-slate-300 px-2.5 py-1.5 font-bold tabular-nums"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowManualModal(false)}
                className="rounded-xl border border-slate-300 px-3 py-1.5 font-bold cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleApplyManualAdd}
                className="rounded-xl bg-[#E2136E] text-white px-4 py-1.5 font-bold cursor-pointer"
              >
                যোগ করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 9. পুনর্ভরণ রিপোর্ট (`ReimbursementReportView`) — এলএসডি সংগ্রহ লিংকসহ
 * ============================================================================ */
export const ReimbursementReportView: React.FC<{
  db: AllocationDatabase;
  fy: string;
  allowContentEdit?: boolean;
  onSaveNotesPrefix: (fy: string, prefix: string, values: Record<string, string>) => ActionResult;
  onSaveProcRatesForFy?: (fy: string, rates: AccountsProcurementRates) => ActionResult;
  onNotify?: (ok: boolean, text: string) => void;
}> = ({ db, fy, allowContentEdit = true, onSaveNotesPrefix, onNotify }) => {
  const accounts = useMemo(() => ensureAccountsData(db.accounts, db.officer), [db.accounts, db.officer]);
  const normFy = bnToEnDigits(fy).trim();
  const prevFy = fyPrev(normFy);

  const savedRep = useMemo(
    () => buildNotesPrefixMap(accounts.notes, normFy, 'rep:'),
    [accounts.notes, normFy]
  );
  const prevRep = useMemo(
    () => buildNotesPrefixMap(accounts.notes, prevFy, 'rep:'),
    [accounts.notes, prevFy]
  );
  const reg2Totals = useMemo(
    () => computeReg2Totals(accounts.reg1, normFy),
    [accounts.reg1, normFy]
  );
  const placeParts = (accounts.settings.signPlace || '').split(',').map((s) => s.trim());

  const [month, setMonth] = useState<string>(() => savedRep.month || 'জুলাই');
  const [editMode, setEditMode] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});

  const activeRates = useMemo(
    () => getProcurementRatesForFy(accounts.settings, normFy),
    [accounts.settings, normFy]
  );

  useEffect(() => {
    setEditMode(false);
    setMonth(savedRep.month || 'জুলাই');
    setDraft({
      memo: savedRep.memo || '',
      date: savedRep.date || '',
      upz: savedRep.upz || placeParts[0] || '',
      ar_dhan: savedRep.ar_dhan || '',
      ar_chal: savedRep.ar_chal || '',
      rcpt:
        savedRep.rcpt ||
        `জেলা খাদ্য নিয়ন্ত্রক${placeParts[1] ? `, ${placeParts[1]}` : ''}`,
    });
  }, [normFy, savedRep, activeRates]);

  // Pull farmer/internal procurement ONLY from LSD khamars within [FY Start .. Month End]
  // Strictly excludes ভি ইনভয়েস, ফলিত, and গম
  const lsdProc = useMemo(
    () => getLsdProcurementByFyAndMonth(db.lsdKhamars || [], db.lsdReceiptSectors, normFy, month),
    [db.lsdKhamars, db.lsdReceiptSectors, normFy, month]
  );

  const rep = useMemo(
    () =>
      computeReimbursementValues({
        arDhan: accNum(allowContentEdit && editMode ? draft.ar_dhan : savedRep.ar_dhan),
        arChal: accNum(allowContentEdit && editMode ? draft.ar_chal : savedRep.ar_chal),
        q: {
          bd: lsdProc.boroDhanMt,
          ad: lsdProc.amonDhanMt,
          bc: lsdProc.boroChalMt,
          ac: lsdProc.amonChalMt,
        },
        r: activeRates,
        reg2Totals,
      }),
    [allowContentEdit, editMode, draft.ar_dhan, draft.ar_chal, savedRep, lsdProc, activeRates, reg2Totals]
  );

  const prevClosing = prevRep.closing;
  const hasClosingMismatch =
    prevClosing !== undefined && Math.abs(accNum(prevClosing) - rep.c5) > 0.01;
  const yrStr = mxYear(normFy, month);

  const { sheetRef, isGenerating, downloadPdf } = useAccountsSheetPdf(
    `Reimbursement_${month}_${yrStr}_${normFy}`,
    onNotify
  );

  const handleSave = () => {
    const nextNotes: Record<string, string> = {
      ...savedRep,
      ...draft,
      month,
    };
    if (month === 'জুন') {
      nextNotes.closing = String(rep.c15);
    }
    const res = onSaveNotesPrefix(normFy, 'rep:', nextNotes);
    if (res.ok) setEditMode(false);
    onNotify?.(res.ok, res.ok ? res.message || 'সেভ হয়েছে।' : res.error || 'ত্রুটি');
  };

  const handleSaveMetaOnly = () => {
    const nextNotes: Record<string, string> = {
      ...savedRep,
      memo: draft.memo || '',
      date: draft.date || '',
      month,
    };
    if (month === 'জুন') {
      nextNotes.closing = String(rep.c15);
    }
    const res = onSaveNotesPrefix(normFy, 'rep:', nextNotes);
    onNotify?.(res.ok, res.ok ? 'মাসের তারিখ ও স্মারক সেভ হয়েছে।' : res.error || 'ত্রুটি');
  };

  return (
    <div className="space-y-3">
      {/* Top Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="font-bold text-slate-700">প্রতিবেদনাধীন মাস:</label>
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
          >
            {ACCOUNTS_MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          {!allowContentEdit && (
            <>
              <input
                type="text"
                value={draft.memo || ''}
                onChange={(e) => setDraft({ ...draft, memo: e.target.value })}
                placeholder="স্মারক নং"
                className="min-h-[36px] w-40 rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
              <input
                type="text"
                value={draft.date || ''}
                onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                placeholder="তারিখ"
                className="min-h-[36px] w-28 rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={handleSaveMetaOnly}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>তারিখ ও স্মারক সেভ</span>
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allowContentEdit && editMode ? (
            <>
              <button
                type="button"
                onClick={handleSave}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>সব সেভ করুন</span>
              </button>
              <button
                type="button"
                onClick={() => setEditMode(false)}
                className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 cursor-pointer"
              >
                বাতিল
              </button>
            </>
          ) : (
            <>
              {allowContentEdit && (
                <button
                  type="button"
                  onClick={() => setEditMode(true)}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>এডিট মোড</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-[#E2136E]" />
                <span>প্রিন্ট / PDF</span>
              </button>
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void downloadPdf(true)}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>পিডিএফ</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* LSD Live Quantity Strip */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
          <div className="text-[11px] font-bold text-slate-500">বোরো ধান সংগ্রহ</div>
          <div className="font-bold text-slate-900 mt-0.5">{formatMtfBn(lsdProc.boroDhanMt)}</div>
          <div className="text-[11px] text-slate-600">দর: {formatInrZeroBn(activeRates.bd)}/মে.টন</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
          <div className="text-[11px] font-bold text-slate-500">আমন ধান সংগ্রহ</div>
          <div className="font-bold text-slate-900 mt-0.5">{formatMtfBn(lsdProc.amonDhanMt)}</div>
          <div className="text-[11px] text-slate-600">দর: {formatInrZeroBn(activeRates.ad)}/মে.টন</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
          <div className="text-[11px] font-bold text-slate-500">বোরো চাল সংগ্রহ</div>
          <div className="font-bold text-slate-900 mt-0.5">{formatMtfBn(lsdProc.boroChalMt)}</div>
          <div className="text-[11px] text-slate-600">দর: {formatInrZeroBn(activeRates.bc)}/মে.টন</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
          <div className="text-[11px] font-bold text-slate-500">আমন চাল সংগ্রহ</div>
          <div className="font-bold text-slate-900 mt-0.5">{formatMtfBn(lsdProc.amonChalMt)}</div>
          <div className="text-[11px] text-slate-600">দর: {formatInrZeroBn(activeRates.ac)}/মে.টন</div>
        </div>
      </div>

      {hasClosingMismatch && (
        <div className="no-print rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-950 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            মিল নেই: গত অর্থবছর ({toBnDigits(prevFy)}) জুন মাসের অপরিশোধিত বিল ছিল{' '}
            {formatInrZeroBn(accNum(prevClosing))}, আর এখানে কলাম ৫-এ মোট বকেয়া হচ্ছে{' '}
            {formatInrZeroBn(rep.c5)}।
          </span>
        </div>
      )}

      {/* Printable Official 15-Column Reimbursement Report */}
      <div
        ref={sheetRef}
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 overflow-x-auto text-xs"
      >
        <OfficialDualLogoHeader officer={db.officer} mode="report" className="mb-3">
          <div className="text-center leading-relaxed">
            <div className="text-sm sm:text-base font-bold">গণপ্রজাতন্ত্রী বাংলাদেশ সরকার</div>
            <div>{accounts.settings.office}</div>
          </div>
        </OfficialDualLogoHeader>

        <div className="flex flex-wrap justify-between items-center gap-3 mb-2">
          <div>
            স্মারক নং -{' '}
            {allowContentEdit && editMode ? (
              <input
                type="text"
                value={draft.memo || ''}
                onChange={(e) => setDraft({ ...draft, memo: e.target.value })}
                className="min-w-[220px] border border-slate-300 rounded px-2 py-1"
              />
            ) : (
              toBnDigits(draft.memo || '................................')
            )}
          </div>
          <div>
            তারিখঃ{' '}
            {allowContentEdit && editMode ? (
              <input
                type="text"
                value={draft.date || ''}
                onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                className="min-w-[110px] border border-slate-300 rounded px-2 py-1"
              />
            ) : (
              toBnDigits(draft.date || '................')
            )}
          </div>
        </div>

        <p className="font-semibold mb-3 leading-relaxed">
          বিষয়ঃ পূনর্ভরণ রিপোর্ট - মাসের নামঃ {month}/{toBnDigits(yrStr)} খ্রি. অর্থবছরঃ{' '}
          {toBnDigits(normFy)}
          <br />
          অফিস আইডি নং-{toBnDigits(accounts.settings.officeId || '------')}
        </p>

        <table className="official-table official-table--compact text-[11px]">
          <thead>
            <tr>
              <th rowSpan={3}>ক্রঃ নং</th>
              <th rowSpan={3}>উপজেলার নাম</th>
              <th colSpan={3}>পূর্ববর্তী অর্থবছরের বকেয়ার পরিমাণ (টাকায়)</th>
              <th colSpan={5}>
                চলতি অর্থবছরের প্রতিবেদনাধীন মাস পর্যন্ত সংগৃহীত খাদ্যশস্যের পরিমাণ ও মূল্য
              </th>
              <th rowSpan={3}>
                পূর্ববর্তী অর্থবছরের বকেয়াসহ প্রতিবেদনাধীন মাস পর্যন্ত সংগৃহীত খাদ্যশস্যের মোট (টাকায়)
              </th>
              <th rowSpan={3}>চলতি অর্থবছরে প্রাপ্ত বরাদ্দের পরিমাণ (টাকায়)</th>
              <th rowSpan={3}>এ পর্যন্ত পরিশোধিত অর্থের পরিমাণ (টাকায়)</th>
              <th rowSpan={3}>বর্তমানে অব্যয়িত অর্থের পরিমাণ (টাকায়)</th>
              <th rowSpan={3}>অপরিশোধিত পুনর্ভরণ বিলের পরিমাণ (টাকায়)</th>
            </tr>
            <tr>
              <th rowSpan={2}>ধান</th>
              <th rowSpan={2}>চাল</th>
              <th rowSpan={2}>মোট</th>
              <th colSpan={2}>পরিমাণ (মে.টন)</th>
              <th colSpan={3}>মূল্য (টাকায়)</th>
            </tr>
            <tr>
              <th>ধান</th>
              <th>চাল</th>
              <th>ধান</th>
              <th>চাল</th>
              <th>মোট</th>
            </tr>
            <tr className="text-[10px] text-slate-500 text-center">
              {[
                '১',
                '২',
                '৩',
                '৪',
                '৫(৩+৪)',
                '৬',
                '৭',
                '৮',
                '৯',
                '১০(৮+৯)',
                '১১(৫+১০)',
                '১২',
                '১৩',
                '১৪(১২-১৩)',
                '১৫(১১-১৩)',
              ].map((lbl) => (
                <td key={lbl}>{lbl}</td>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            <tr>
              <td className="text-center">{toBnDigits(1)}</td>
              <td>
                {allowContentEdit && editMode ? (
                  <input
                    type="text"
                    value={draft.upz || ''}
                    onChange={(e) => setDraft({ ...draft, upz: e.target.value })}
                    className="min-w-[85px] border border-slate-300 rounded px-1 py-0.5"
                  />
                ) : (
                  draft.upz || ''
                )}
              </td>
              <td className="text-right">
                {allowContentEdit && editMode ? (
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft.ar_dhan || ''}
                    onChange={(e) => setDraft({ ...draft, ar_dhan: e.target.value })}
                    className="min-w-[65px] border border-slate-300 rounded px-1 py-0.5 text-right"
                  />
                ) : (
                  formatInrBn(rep.c3, true)
                )}
              </td>
              <td className="text-right">
                {allowContentEdit && editMode ? (
                  <input
                    type="text"
                    inputMode="decimal"
                    value={draft.ar_chal || ''}
                    onChange={(e) => setDraft({ ...draft, ar_chal: e.target.value })}
                    className="min-w-[65px] border border-slate-300 rounded px-1 py-0.5 text-right"
                  />
                ) : (
                  formatInrBn(rep.c4, true)
                )}
              </td>
              <td className="text-right font-semibold">{formatInrBn(rep.c5, true)}</td>
              <td className="text-right">{formatMtfBn(rep.c6)}</td>
              <td className="text-right">{formatMtfBn(rep.c7)}</td>
              <td className="text-right">{formatInrBn(rep.c8, true)}</td>
              <td className="text-right">{formatInrBn(rep.c9, true)}</td>
              <td className="text-right font-semibold">{formatInrBn(rep.c10, true)}</td>
              <td className="text-right font-bold">{formatInrBn(rep.c11, true)}</td>
              <td className="text-right">{formatInrBn(rep.c12, true)}</td>
              <td className="text-right">{formatInrBn(rep.c13, true)}</td>
              <td className="text-right">{formatInrBn(rep.c14, true)}</td>
              <td className="text-right font-bold text-[#E2136E]">
                {formatInrBn(rep.c15, true)}
              </td>
            </tr>
            <tr className="bg-slate-50 font-bold">
              <td colSpan={2} className="text-center">
                মোট
              </td>
              <td className="text-right">{formatInrBn(rep.c3, true)}</td>
              <td className="text-right">{formatInrBn(rep.c4, true)}</td>
              <td className="text-right">{formatInrBn(rep.c5, true)}</td>
              <td className="text-right">{formatMtfBn(rep.c6)}</td>
              <td className="text-right">{formatMtfBn(rep.c7)}</td>
              <td className="text-right">{formatInrBn(rep.c8, true)}</td>
              <td className="text-right">{formatInrBn(rep.c9, true)}</td>
              <td className="text-right">{formatInrBn(rep.c10, true)}</td>
              <td className="text-right">{formatInrBn(rep.c11, true)}</td>
              <td className="text-right">{formatInrBn(rep.c12, true)}</td>
              <td className="text-right">{formatInrBn(rep.c13, true)}</td>
              <td className="text-right">{formatInrBn(rep.c14, true)}</td>
              <td className="text-right">{formatInrBn(rep.c15, true)}</td>
            </tr>
          </tbody>
        </table>

        <div className="flex flex-wrap justify-between items-end gap-4 mt-8">
          <div>
            <div className="font-bold">প্রাপকঃ</div>
            {allowContentEdit && editMode ? (
              <input
                type="text"
                value={draft.rcpt || ''}
                onChange={(e) => setDraft({ ...draft, rcpt: e.target.value })}
                className="mt-1 min-w-[240px] border border-slate-300 rounded px-2 py-1"
              />
            ) : (
              <div>{draft.rcpt || ''}</div>
            )}
          </div>
          <AccountsSignBlock
            signName={accounts.settings.signName}
            signDesig={accounts.settings.signDesig}
            signPlace={accounts.settings.signPlace}
          />
        </div>
      </div>

      {/* Breakdown of included LSD Procurement Khamals */}
      <div className="no-print rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <FileSpreadsheet className="h-4 w-4 text-[#E2136E]" />
            <span>এলএসডি থেকে প্রাপ্ত ধান ও চাল সংগ্রহ খামালের তালিকা ({toBnDigits(lsdProc.usedKhamars.length)}টি)</span>
          </h4>
          <span className="text-[11px] text-slate-500">
            শুধুমাত্র কৃষক ও অভ্যন্তরীণ ধান/চাল সংগ্রহ খামাল ধরা হয়েছে (ভি ইনভয়েস, ফলিত ও গম সম্পূর্ণ বাদ)।
          </span>
        </div>

        {lsdProc.usedKhamars.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500">
            {toBnDigits(normFy)} অর্থবছরের {month} মাস পর্যন্ত এলএসডি শাখায় কোনো বোরো/আমন ধান বা চাল সংগ্রহ খামাল এন্ট্রি পাওয়া যায়নি।
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                  <th className="py-2 px-3 text-left font-bold">তারিখ</th>
                  <th className="py-2 px-3 text-left font-bold">খামাল নং</th>
                  <th className="py-2 px-3 text-left font-bold">খাত</th>
                  <th className="py-2 px-3 text-center font-bold">পণ্য</th>
                  <th className="py-2 px-3 text-right font-bold">পরিমাণ (মে.টন)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {lsdProc.usedKhamars.map((k) => (
                  <tr key={k.id}>
                    <td className="py-2 px-3">{toBnDigits(k.receiptDate)}</td>
                    <td className="py-2 px-3 font-bold text-slate-900">{k.khamarNo}</td>
                    <td className="py-2 px-3">{k.sectorName}</td>
                    <td className="py-2 px-3 text-center font-bold text-[#E2136E]">{k.commodity}</td>
                    <td className="py-2 px-3 text-right font-bold">{toBnDigits(k.initialQty.toFixed(3))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
