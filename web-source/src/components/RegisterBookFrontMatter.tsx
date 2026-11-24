import React from 'react';
import type {
  OfficerProfileSettings,
  RegisterId,
  ReportTemplateConfig,
} from '../types/allocation';
import {
  formatBnDate,
  formatBnInt,
  formatBnMoney,
  formatBnQty,
  round2,
  round3,
  toBnDigits,
} from '../shared/bnUtils';
import { OfficialDualLogoHeader } from './OfficialDualLogoHeader';

export interface RegisterTopsheetRow {
  monthKey: string;
  monthLabel: string;
  entryCount: number;
  cardCount?: number;
  unusedCardCount?: number;
  openingStockQty?: number;
  allocQty: number;
  doCount: number;
  doQty: number;
  mainChallanAmt: number;
  taxChallanAmt: number;
  recordedAmt?: number;
  depositedAmt?: number;
  balanceAmtOrQty: number;
}

export interface RegisterCoverSummary {
  totalEntries: number;
  activeMonths: number;
  totalCardCount?: number;
  totalUnusedCardCount?: number;
  totalOpeningStockQty?: number;
  hasCardsAndOpeningCols?: boolean;
  totalAllocQty: number;
  totalDoCount: number;
  totalDoQty: number;
  totalMainChallanAmt: number;
  totalTaxChallanAmt: number;
  totalRecordedAmt?: number;
  totalDepositedAmt?: number;
  remainingQtyOrMismatch: number;
  hasChallanCols: boolean;
  isChallanLedger?: boolean;
}

const MM_TO_PX = 3.7795275591;

function clampMm(v: number, fallback = 10): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(2, Math.min(35, n));
}

export interface RegisterCoverPageProps {
  regId: RegisterId;
  registerTitle: string;
  template: ReportTemplateConfig;
  officer: OfficerProfileSettings;
  fiscalYearLabelText: string;
  periodLabelText: string;
  coverSummary: RegisterCoverSummary;
  topsheet: RegisterTopsheetRow[];
}

export const RegisterCoverPage: React.FC<RegisterCoverPageProps> = ({
  regId,
  registerTitle,
  template,
  officer,
  fiscalYearLabelText,
  periodLabelText,
  coverSummary,
  topsheet,
}) => {
  const isLandscape = template.orientation === 'landscape';
  const pageWidthPx = isLandscape ? 1123 : 794;
  const pageHeightPx = isLandscape ? 794 : 1123;
  const padTopPx = Math.round(clampMm(template.marginTopMm, 10) * MM_TO_PX);
  const padRightPx = Math.round(clampMm(template.marginRightMm, 10) * MM_TO_PX);
  const padBottomPx = Math.round(clampMm(template.marginBottomMm, 10) * MM_TO_PX);
  const padLeftPx = Math.round(clampMm(template.marginLeftMm, 10) * MM_TO_PX);

  const logoSize = Math.max(54, Math.min(96, Number(officer.logoSizePx || 62)));
  const maxBarVal = Math.max(
    1,
    ...topsheet.map((t) =>
      coverSummary.isChallanLedger
        ? Math.max(t.recordedAmt || 0, t.depositedAmt || 0)
        : Math.max(t.allocQty, t.doQty)
    )
  );
  const visibleBars = topsheet.slice(0, isLandscape ? 12 : 12);
  const todayIso = new Date().toISOString().slice(0, 10);
  const sigSrc = officer.signatureImageUrl || '';
  const fontPt = Math.max(8, Math.min(12, Number(template.fontSizePt) || 9.5));

  return (
    <div
      className={`official-a4-page ${
        isLandscape ? 'official-a4-page--landscape' : 'official-a4-page--portrait'
      } bg-white border border-slate-300 shadow-sm font-nikosh flex flex-col justify-between shrink-0 relative`}
      style={{
        width: `${pageWidthPx}px`,
        height: `${pageHeightPx}px`,
        paddingTop: `${padTopPx}px`,
        paddingRight: `${padRightPx}px`,
        paddingBottom: `${padBottomPx}px`,
        paddingLeft: `${padLeftPx}px`,
        boxSizing: 'border-box',
      }}
    >
      {/* Bound Ledger Outer Double Hairline Frame + Left Spine Accent */}
      <div className="flex-1 min-h-0 flex flex-col justify-between border-[1.75px] border-slate-900 p-[4px] bg-white">
        <div
          className="flex-1 min-h-0 flex flex-col justify-between border border-slate-600 relative"
          style={{
            padding: isLandscape ? '14px 20px 12px 26px' : '22px 24px 16px 30px',
            backgroundColor: '#fdfcfa',
          }}
        >
          {/* Binding Spine Hairline + Archival Stitch Ticks */}
          <div
            aria-hidden="true"
            className="absolute top-0 bottom-0 left-[10px] w-[4px] border-r border-l border-slate-800/80 bg-slate-100"
          />

          {/* Top Institutional Header with Dual Logos */}
          <div>
            <OfficialDualLogoHeader
              officer={officer}
              mode="register"
              customSizePx={logoSize}
              className="pb-2"
            >
              <div className="text-center leading-snug text-slate-950">
                {template.govLine && (
                  <div style={{ fontSize: `${fontPt + 1}pt` }} className="font-bold tracking-wide">
                    {toBnDigits(template.govLine)}
                  </div>
                )}
                {template.office1 && (
                  <div style={{ fontSize: `${fontPt + 3.5}pt` }} className="font-bold mt-0.5">
                    {toBnDigits(template.office1)}
                  </div>
                )}
                {template.office2 && (
                  <div style={{ fontSize: `${fontPt + 1}pt` }} className="font-semibold text-slate-800">
                    {toBnDigits(template.office2)}
                  </div>
                )}
                {template.office3 && (
                  <div style={{ fontSize: `${fontPt}pt` }} className="text-slate-700">
                    {toBnDigits(template.office3)}
                  </div>
                )}
              </div>
            </OfficialDualLogoHeader>

            {/* Archival Divider with Center Ornament */}
            <div className="flex items-center gap-3 my-2">
              <div className="flex-1 border-t border-b border-slate-800 h-[3px]" />
              <span className="text-[9pt] font-bold tracking-widest text-slate-800 uppercase px-2">
                ◆ দাপ্তরিক স্থায়ী রেজিস্টার বই ◆
              </span>
              <div className="flex-1 border-t border-b border-slate-800 h-[3px]" />
            </div>
          </div>

          {/* Center Hero Ledger Binding Plaque */}
          <div className={isLandscape ? 'my-1.5' : 'my-3'}>
            <div className="border-[1.5px] border-slate-900 bg-white px-6 py-4 text-center shadow-[0_1px_0_#0f172a]">
              <div className="text-[9.5pt] font-bold tracking-wider text-slate-600 uppercase">
                বাংলাদেশ খাদ্য বিভাগ · বরাদ্দ ও বিতরণ সংরক্ষণ ভলিউম
              </div>
              <h1
                className="font-bold text-slate-950 mt-1.5 leading-tight"
                style={{ fontSize: isLandscape ? '21pt' : '24pt' }}
              >
                {toBnDigits(registerTitle)}
              </h1>
              <div className="mt-2 inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-b border-slate-300 py-1.5 px-5 text-[10.5pt] font-bold text-slate-900 bg-slate-50">
                <span>অর্থবছর: {toBnDigits(fiscalYearLabelText)}</span>
                <span className="text-slate-400">|</span>
                <span>সময়কাল: {toBnDigits(periodLabelText)}</span>
              </div>
            </div>

            {/* Key Ledger Figures — Tabular Architectural Index Grid */}
            <div
              className={`grid gap-2 ${isLandscape ? 'mt-2.5 grid-cols-6' : 'mt-4 grid-cols-3'}`}
            >
              <div className="border border-slate-800 bg-white px-2.5 py-2 text-center">
                <div className="text-[8.5pt] font-bold text-slate-600">মোট এন্ট্রি / সারি</div>
                <div className="text-[13pt] font-bold text-slate-950 tabular-nums mt-0.5">
                  {formatBnInt(coverSummary.totalEntries)}টি
                </div>
                <div className="text-[8pt] text-slate-600">
                  সক্রিয় মাস: {formatBnInt(coverSummary.activeMonths)}টি
                </div>
              </div>

              {!coverSummary.isChallanLedger ? (
                <>
                  <div className="border border-slate-800 bg-white px-2.5 py-2 text-center">
                    <div className="text-[8.5pt] font-bold text-slate-600">মোট উপ-বরাদ্দ</div>
                    <div className="text-[13pt] font-bold text-slate-950 tabular-nums mt-0.5">
                      {formatBnQty(coverSummary.totalAllocQty)}
                    </div>
                    <div className="text-[8pt] text-slate-600">মেট্রিক টন</div>
                  </div>

                  <div className="border border-slate-800 bg-white px-2.5 py-2 text-center">
                    <div className="text-[8.5pt] font-bold text-slate-600">মোট ইস্যুকৃত ডিও</div>
                    <div className="text-[13pt] font-bold text-slate-950 tabular-nums mt-0.5">
                      {formatBnQty(coverSummary.totalDoQty)}
                    </div>
                    <div className="text-[8pt] text-slate-600">
                      ডিও সংখ্যা: {formatBnInt(coverSummary.totalDoCount)}টি
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="border border-slate-800 bg-white px-2.5 py-2 text-center">
                    <div className="text-[8.5pt] font-bold text-slate-600">রেকর্ডকৃত টাকা</div>
                    <div className="text-[12pt] font-bold text-slate-950 tabular-nums mt-0.5">
                      {formatBnMoney(coverSummary.totalRecordedAmt || 0)} ৳
                    </div>
                    <div className="text-[8pt] text-slate-600">প্রাপ্য মোট</div>
                  </div>

                  <div className="border border-slate-800 bg-white px-2.5 py-2 text-center">
                    <div className="text-[8.5pt] font-bold text-slate-600">জমাকৃত টাকা</div>
                    <div className="text-[12pt] font-bold text-slate-950 tabular-nums mt-0.5">
                      {formatBnMoney(coverSummary.totalDepositedAmt || 0)} ৳
                    </div>
                    <div className="text-[8pt] text-slate-600">মোট জমা</div>
                  </div>
                </>
              )}

              {coverSummary.hasChallanCols ? (
                <>
                  <div className="border border-slate-800 bg-white px-2.5 py-2 text-center">
                    <div className="text-[8.5pt] font-bold text-slate-600">মূল চালান যোগফল</div>
                    <div className="text-[12pt] font-bold text-slate-950 tabular-nums mt-0.5">
                      {formatBnMoney(coverSummary.totalMainChallanAmt)} ৳
                    </div>
                    <div className="text-[8pt] text-slate-600">টাকা</div>
                  </div>

                  <div className="border border-slate-800 bg-white px-2.5 py-2 text-center">
                    <div className="text-[8.5pt] font-bold text-slate-600">আয়কর চালান যোগফল</div>
                    <div className="text-[12pt] font-bold text-slate-950 tabular-nums mt-0.5">
                      {formatBnMoney(coverSummary.totalTaxChallanAmt)} ৳
                    </div>
                    <div className="text-[8pt] text-slate-600">টাকা</div>
                  </div>
                </>
              ) : (
                <>
                  <div className="border border-slate-800 bg-white px-2.5 py-2 text-center">
                    <div className="text-[8.5pt] font-bold text-slate-600">ডিও নিষ্পত্তি হার</div>
                    <div className="text-[13pt] font-bold text-slate-950 tabular-nums mt-0.5">
                      {coverSummary.totalAllocQty > 0
                        ? toBnDigits(
                            Math.min(
                              100,
                              Math.round((coverSummary.totalDoQty / coverSummary.totalAllocQty) * 100)
                            )
                          )
                        : '০'}
                      %
                    </div>
                    <div className="text-[8pt] text-slate-600">বিতরণ অগ্রগতি</div>
                  </div>

                  <div className="border border-slate-800 bg-white px-2.5 py-2 text-center">
                    <div className="text-[8.5pt] font-bold text-slate-600">নথি কোড</div>
                    <div className="text-[11pt] font-bold text-slate-950 tabular-nums mt-1">
                      {regId.toUpperCase()}
                    </div>
                    <div className="text-[8pt] text-slate-600">স্থায়ী খাত</div>
                  </div>
                </>
              )}

              <div className="border border-slate-800 bg-white px-2.5 py-2 text-center">
                <div className="text-[8.5pt] font-bold text-slate-600">
                  {coverSummary.isChallanLedger ? 'নীট পার্থক্য' : 'অবশিষ্ট (ডিও বাকি)'}
                </div>
                <div className="text-[12pt] font-bold text-slate-950 tabular-nums mt-0.5">
                  {coverSummary.isChallanLedger
                    ? `${coverSummary.remainingQtyOrMismatch >= 0 ? '+' : ''}${formatBnMoney(
                        coverSummary.remainingQtyOrMismatch
                      )} ৳`
                    : `${formatBnQty(coverSummary.remainingQtyOrMismatch)}`}
                </div>
                <div className="text-[8pt] text-slate-600">
                  {coverSummary.isChallanLedger ? 'জমা বনাম প্রাপ্য' : 'মেট্রিক টন'}
                </div>
              </div>
            </div>

            {coverSummary.hasCardsAndOpeningCols && (
              <div className="grid grid-cols-2 gap-2 mt-2">
                <div className="border border-slate-800 bg-white px-3 py-1.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[8pt] font-bold text-slate-600">মোট কার্ড সংখ্যা (যোগফল)</div>
                    {(coverSummary.totalUnusedCardCount || 0) > 0 && (
                      <div className="text-[7.5pt] text-slate-600">
                        বিক্রয় শেষে অবশিষ্ট কার্ড: {formatBnInt(coverSummary.totalUnusedCardCount || 0)}টি
                      </div>
                    )}
                  </div>
                  <div className="text-[12.5pt] font-bold text-slate-950 tabular-nums">
                    {formatBnInt(coverSummary.totalCardCount || 0)}টি
                  </div>
                </div>
                <div className="border border-slate-800 bg-white px-3 py-1.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[8pt] font-bold text-slate-600">মোট প্রারম্ভিক মজুদ (যোগফল)</div>
                    <div className="text-[7.5pt] text-slate-600">পূর্ববর্তী মাসের অবশিষ্ট চালের পরিমাণ</div>
                  </div>
                  <div className="text-[12.5pt] font-bold text-slate-950 tabular-nums">
                    {formatBnQty(coverSummary.totalOpeningStockQty || 0)} মে.টন
                  </div>
                </div>
              </div>
            )}

            {/* Monthly Distribution Graphic Index (Clean Monochrome Architectural Bar Matrix) */}
            {visibleBars.length > 0 && (
              <div
                className={`border border-slate-700 bg-white px-4 ${
                  isLandscape ? 'py-2 mt-2.5' : 'py-3 mt-4'
                }`}
              >
                <div className="flex items-center justify-between border-b border-slate-300 pb-1 mb-2">
                  <span className="text-[9pt] font-bold text-slate-900">
                    মাসভিত্তিক {coverSummary.isChallanLedger ? 'চালান জমার' : 'বরাদ্দ ও ডিও বিতরণের'} লেখচিত্র সূচি
                  </span>
                  <span className="text-[8pt] text-slate-600 flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block w-2.5 h-2.5 bg-slate-400 border border-slate-700" />
                      {coverSummary.isChallanLedger ? 'রেকর্ডকৃত' : 'উপ-বরাদ্দ'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block w-2.5 h-2.5 bg-slate-900" />
                      {coverSummary.isChallanLedger ? 'জমাকৃত' : 'মোট ডিও'}
                    </span>
                  </span>
                </div>

                <div
                  className="grid gap-1.5"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, visibleBars.length)}, minmax(0, 1fr))`,
                  }}
                >
                  {visibleBars.map((t) => {
                    const primary = coverSummary.isChallanLedger ? t.recordedAmt || 0 : t.allocQty;
                    const secondary = coverSummary.isChallanLedger ? t.depositedAmt || 0 : t.doQty;
                    const h1 = Math.max(4, Math.round((primary / maxBarVal) * (isLandscape ? 46 : 74)));
                    const h2 = Math.max(4, Math.round((secondary / maxBarVal) * (isLandscape ? 46 : 74)));
                    return (
                      <div key={t.monthKey} className="flex flex-col items-center">
                        <div
                          className="w-full flex items-end justify-center gap-0.5 border-b border-slate-500 pb-0.5"
                          style={{ height: isLandscape ? '52px' : '82px' }}
                        >
                          <div
                            className="w-2.5 bg-slate-300 border border-slate-700"
                            style={{ height: `${h1}px` }}
                          />
                          <div className="w-2.5 bg-slate-900" style={{ height: `${h2}px` }} />
                        </div>
                        <div className="text-[7.5pt] font-bold text-slate-800 text-center mt-1 leading-tight truncate w-full">
                          {toBnDigits(t.monthLabel.split(' ')[0])}
                        </div>
                        <div className="text-[7pt] text-slate-600 tabular-nums leading-tight">
                          {coverSummary.isChallanLedger
                            ? formatBnInt(Math.round(secondary / 1000)) + 'হাজ.'
                            : formatBnQty(secondary)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Book Custodian & Signature Metadata Table */}
          <div className="border-t border-slate-800 pt-2.5">
            <div className="flex items-end justify-between gap-6">
              <div className="text-[9pt] leading-relaxed text-slate-800 space-y-0.5">
                <div>
                  <span className="font-bold text-slate-950">সংরক্ষণকারী দপ্তর: </span>
                  <span>
                    {toBnDigits(officer.officeLine1)}
                    {officer.officeLine2 ? `, ${toBnDigits(officer.officeLine2)}` : ''}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-slate-950">ভলিউম সূচি: </span>
                  <span>১. প্রচ্ছদ ও সারসংক্ষেপ · ২. মাসভিত্তিক টপশিট · ৩. বিস্তারিত রেজিস্টার</span>
                </div>
                <div>
                  <span className="font-bold text-slate-950">বই প্রস্তুত ও মুদ্রণের তারিখ: </span>
                  <span>{formatBnDate(todayIso)}</span>
                </div>
              </div>

              <div className="w-60 text-center shrink-0">
                {sigSrc && (
                  <div className="flex justify-center items-end mb-1" style={{ minHeight: '34px' }}>
                    <img
                      src={sigSrc}
                      alt="দায়িত্বপ্রাপ্ত কর্মকর্তার স্বাক্ষর"
                      crossOrigin="anonymous"
                      style={{ maxHeight: '34px', maxWidth: '170px', objectFit: 'contain' }}
                    />
                  </div>
                )}
                <div className="border-t border-slate-800 pt-1 text-[9pt] font-bold text-slate-950 leading-tight">
                  <div>{toBnDigits(officer.officerName || 'উপজেলা খাদ্য নিয়ন্ত্রক')}</div>
                  <div className="font-semibold text-slate-800">
                    {toBnDigits(officer.officerDesignation || '')}
                  </div>
                  {officer.officerPlace && (
                    <div className="font-normal text-slate-700">
                      {toBnDigits(officer.officerPlace)}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Bottom Spine Footer */}
      <div className="pt-1 flex justify-between items-center text-[7.5pt] text-slate-500">
        <span>{toBnDigits(officer.officeLine1)} · {toBnDigits(registerTitle)}</span>
        <span className="font-bold text-slate-700">প্রচ্ছদ ও বাইন্ডিং পাতা</span>
      </div>
    </div>
  );
};

export interface RegisterTopsheetPagesProps {
  registerTitle: string;
  template: ReportTemplateConfig;
  officer: OfficerProfileSettings;
  fiscalYearLabelText: string;
  periodLabelText: string;
  topsheet: RegisterTopsheetRow[];
  coverSummary: RegisterCoverSummary;
}

export const RegisterTopsheetPages: React.FC<RegisterTopsheetPagesProps> = ({
  registerTitle,
  template,
  officer,
  fiscalYearLabelText,
  periodLabelText,
  topsheet,
  coverSummary,
}) => {
  if (!topsheet || topsheet.length === 0) return null;

  const isLandscape = template.orientation === 'landscape';
  const pageWidthPx = isLandscape ? 1123 : 794;
  const pageHeightPx = isLandscape ? 794 : 1123;
  const padTopPx = Math.round(clampMm(template.marginTopMm, 10) * MM_TO_PX);
  const padRightPx = Math.round(clampMm(template.marginRightMm, 10) * MM_TO_PX);
  const padBottomPx = Math.round(clampMm(template.marginBottomMm, 10) * MM_TO_PX);
  const padLeftPx = Math.round(clampMm(template.marginLeftMm, 10) * MM_TO_PX);
  const fontPt = Math.max(8, Math.min(11, Number(template.fontSizePt) || 9.5));

  const rowsPerPage = isLandscape ? 14 : 22;
  const chunks: RegisterTopsheetRow[][] = [];
  for (let i = 0; i < topsheet.length; i += rowsPerPage) {
    chunks.push(topsheet.slice(i, i + rowsPerPage));
  }

  const grandTotals = topsheet.reduce(
    (acc, r) => ({
      entryCount: acc.entryCount + r.entryCount,
      cardCount: acc.cardCount + (r.cardCount || 0),
      unusedCardCount: acc.unusedCardCount + (r.unusedCardCount || 0),
      openingStockQty: round3(acc.openingStockQty + (r.openingStockQty || 0)),
      allocQty: round3(acc.allocQty + r.allocQty),
      doCount: acc.doCount + r.doCount,
      doQty: round3(acc.doQty + r.doQty),
      mainChallanAmt: round2(acc.mainChallanAmt + r.mainChallanAmt),
      taxChallanAmt: round2(acc.taxChallanAmt + r.taxChallanAmt),
      recordedAmt: round2(acc.recordedAmt + (r.recordedAmt || 0)),
      depositedAmt: round2(acc.depositedAmt + (r.depositedAmt || 0)),
      balanceAmtOrQty: coverSummary.isChallanLedger
        ? round2(acc.balanceAmtOrQty + r.balanceAmtOrQty)
        : round3(acc.balanceAmtOrQty + r.balanceAmtOrQty),
    }),
    {
      entryCount: 0,
      cardCount: 0,
      unusedCardCount: 0,
      openingStockQty: 0,
      allocQty: 0,
      doCount: 0,
      doQty: 0,
      mainChallanAmt: 0,
      taxChallanAmt: 0,
      recordedAmt: 0,
      depositedAmt: 0,
      balanceAmtOrQty: 0,
    }
  );

  const sigSrc = officer.signatureImageUrl || '';

  return (
    <>
      {chunks.map((chunk, chunkIdx) => {
        const isLast = chunkIdx === chunks.length - 1;
        const startIdx = chunkIdx * rowsPerPage;
        return (
          <div
            key={`topsheet-${chunkIdx}`}
            className={`official-a4-page ${
              isLandscape ? 'official-a4-page--landscape' : 'official-a4-page--portrait'
            } bg-white border border-slate-300 shadow-sm font-nikosh flex flex-col justify-between shrink-0`}
            style={{
              width: `${pageWidthPx}px`,
              height: `${pageHeightPx}px`,
              paddingTop: `${padTopPx}px`,
              paddingRight: `${padRightPx}px`,
              paddingBottom: `${padBottomPx}px`,
              paddingLeft: `${padLeftPx}px`,
              boxSizing: 'border-box',
            }}
          >
            <div className="min-h-0 flex-1 overflow-hidden">
              <OfficialDualLogoHeader officer={officer} mode="register" className="mb-2">
                <div className="text-center leading-snug text-slate-950">
                  {template.govLine && (
                    <div style={{ fontSize: `${fontPt + 0.5}pt` }} className="font-bold">
                      {toBnDigits(template.govLine)}
                    </div>
                  )}
                  {template.office1 && (
                    <div style={{ fontSize: `${fontPt + 2}pt` }} className="font-bold">
                      {toBnDigits(template.office1)}
                    </div>
                  )}
                  {template.office2 && (
                    <div style={{ fontSize: `${fontPt + 0.5}pt` }} className="font-semibold">
                      {toBnDigits(template.office2)}
                    </div>
                  )}
                  <div
                    style={{ fontSize: `${fontPt + 1.5}pt` }}
                    className="font-bold mt-1.5 inline-block border-b border-slate-800 px-3 pb-0.5"
                  >
                    মাস ভিত্তিক সারসংক্ষেপ টপশিট — {toBnDigits(registerTitle)}
                  </div>
                  <div style={{ fontSize: `${fontPt - 0.5}pt` }} className="mt-1 text-slate-700 font-semibold">
                    অর্থবছর: {toBnDigits(fiscalYearLabelText)} · সময়কাল: {toBnDigits(periodLabelText)}
                  </div>
                </div>
              </OfficialDualLogoHeader>

              <table
                className="official-table mt-2"
                style={{ fontSize: `${Math.max(8, fontPt - 0.5)}pt` }}
              >
                <thead>
                  <tr>
                    <th style={{ width: '42px' }}>ক্রমিক</th>
                    <th>মাস ও বছর</th>
                    <th>এন্ট্রি সংখ্যা</th>
                    {!coverSummary.isChallanLedger ? (
                      <>
                        {coverSummary.hasCardsAndOpeningCols && (
                          <>
                            <th>মোট কার্ড সংখ্যা</th>
                            <th>প্রারম্ভিক মজুদ (মে.টন)</th>
                          </>
                        )}
                        <th>বরাদ্দ / উপ-বরাদ্দ (মে.টন)</th>
                        <th>ইস্যুকৃত ডিও সংখ্যা</th>
                        <th>মোট ডিও পরিমাণ (মে.টন)</th>
                        {coverSummary.hasChallanCols && (
                          <>
                            <th>মূল চালান যোগফল (৳)</th>
                            <th>আয়কর চালান যোগফল (৳)</th>
                          </>
                        )}
                        <th>অবশিষ্ট / ডিও বাকি (মে.টন)</th>
                      </>
                    ) : (
                      <>
                        <th>রেকর্ড অনুযায়ী (৳)</th>
                        <th>মোট জমাকৃত (৳)</th>
                        <th>মূল চালান জমা (৳)</th>
                        <th>আয়কর চালান জমা (৳)</th>
                        <th>পার্থক্য / গরমিল (৳)</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {chunk.map((row, idx) => (
                    <tr key={row.monthKey}>
                      <td className="text-center font-semibold">
                        {toBnDigits(startIdx + idx + 1)}
                      </td>
                      <td className="text-left font-bold text-slate-900">
                        {toBnDigits(row.monthLabel)}
                      </td>
                      <td className="text-center tabular-nums">
                        {formatBnInt(row.entryCount)}টি
                      </td>
                      {!coverSummary.isChallanLedger ? (
                        <>
                          {coverSummary.hasCardsAndOpeningCols && (
                            <>
                              <td className="text-center tabular-nums">
                                {formatBnInt(row.cardCount || 0)}টি
                              </td>
                              <td className="text-right tabular-nums">
                                {formatBnQty(row.openingStockQty || 0)}
                              </td>
                            </>
                          )}
                          <td className="text-right tabular-nums">
                            {formatBnQty(row.allocQty)}
                          </td>
                          <td className="text-center tabular-nums">
                            {formatBnInt(row.doCount)}টি
                          </td>
                          <td className="text-right font-bold tabular-nums">
                            {formatBnQty(row.doQty)}
                          </td>
                          {coverSummary.hasChallanCols && (
                            <>
                              <td className="text-right tabular-nums">
                                {formatBnMoney(row.mainChallanAmt)}
                              </td>
                              <td className="text-right tabular-nums">
                                {formatBnMoney(row.taxChallanAmt)}
                              </td>
                            </>
                          )}
                          <td className="text-right tabular-nums">
                            {formatBnQty(row.balanceAmtOrQty)}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="text-right tabular-nums">
                            {formatBnMoney(row.recordedAmt || 0)}
                          </td>
                          <td className="text-right font-bold tabular-nums">
                            {formatBnMoney(row.depositedAmt || 0)}
                          </td>
                          <td className="text-right tabular-nums">
                            {formatBnMoney(row.mainChallanAmt)}
                          </td>
                          <td className="text-right tabular-nums">
                            {formatBnMoney(row.taxChallanAmt)}
                          </td>
                          <td className="text-right tabular-nums">
                            {row.balanceAmtOrQty >= 0 ? '+' : '-'}
                            {formatBnMoney(Math.abs(row.balanceAmtOrQty))}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}

                  {isLast && (
                    <tr className="bg-slate-100 font-bold text-slate-950">
                      <td colSpan={2} className="text-right">
                        সর্বমোট (সকল মাস)
                      </td>
                      <td className="text-center tabular-nums">
                        {formatBnInt(grandTotals.entryCount)}টি
                      </td>
                      {!coverSummary.isChallanLedger ? (
                        <>
                          {coverSummary.hasCardsAndOpeningCols && (
                            <>
                              <td className="text-center tabular-nums">
                                {formatBnInt(grandTotals.cardCount)}টি
                              </td>
                              <td className="text-right tabular-nums">
                                {formatBnQty(grandTotals.openingStockQty)} মে.টন
                              </td>
                            </>
                          )}
                          <td className="text-right tabular-nums">
                            {formatBnQty(grandTotals.allocQty)} মে.টন
                          </td>
                          <td className="text-center tabular-nums">
                            {formatBnInt(grandTotals.doCount)}টি
                          </td>
                          <td className="text-right tabular-nums">
                            {formatBnQty(grandTotals.doQty)} মে.টন
                          </td>
                          {coverSummary.hasChallanCols && (
                            <>
                              <td className="text-right tabular-nums">
                                {formatBnMoney(grandTotals.mainChallanAmt)} ৳
                              </td>
                              <td className="text-right tabular-nums">
                                {formatBnMoney(grandTotals.taxChallanAmt)} ৳
                              </td>
                            </>
                          )}
                          <td className="text-right tabular-nums">
                            {formatBnQty(grandTotals.balanceAmtOrQty)} মে.টন
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="text-right tabular-nums">
                            {formatBnMoney(grandTotals.recordedAmt)} ৳
                          </td>
                          <td className="text-right tabular-nums">
                            {formatBnMoney(grandTotals.depositedAmt)} ৳
                          </td>
                          <td className="text-right tabular-nums">
                            {formatBnMoney(grandTotals.mainChallanAmt)} ৳
                          </td>
                          <td className="text-right tabular-nums">
                            {formatBnMoney(grandTotals.taxChallanAmt)} ৳
                          </td>
                          <td className="text-right tabular-nums">
                            {grandTotals.balanceAmtOrQty >= 0 ? '+' : '-'}
                            {formatBnMoney(Math.abs(grandTotals.balanceAmtOrQty))} ৳
                          </td>
                        </>
                      )}
                    </tr>
                  )}
                </tbody>
              </table>

              {isLast && (
                <div className="mt-6 flex justify-between items-end px-2 text-[9pt]">
                  <div className="text-slate-700 leading-snug max-w-[60%]">
                    <div className="font-bold text-slate-900">টপশিট নোট:</div>
                    <div>
                      উপরিউক্ত মাসভিত্তিক সারসংক্ষেপের বিস্তারিত এন্ট্রি, স্মারক ও ডিও বিবরণী পরবর্তী রেজিস্টার পাতাসমূহে সংরক্ষিত রয়েছে।
                    </div>
                  </div>
                  <div className="w-56 text-center shrink-0">
                    {sigSrc && (
                      <div className="flex justify-center items-end mb-0.5" style={{ minHeight: '28px' }}>
                        <img
                          src={sigSrc}
                          alt="স্বাক্ষর"
                          crossOrigin="anonymous"
                          style={{ maxHeight: '28px', maxWidth: '150px', objectFit: 'contain' }}
                        />
                      </div>
                    )}
                    <div className="border-t border-slate-700 pt-1 font-bold leading-tight text-slate-900">
                      <div>{toBnDigits(officer.officerName || 'উপজেলা খাদ্য নিয়ন্ত্রক')}</div>
                      <div className="font-semibold text-[8.5pt]">
                        {toBnDigits(officer.officerDesignation || '')}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div
              style={{ fontSize: `${Math.max(7.5, fontPt - 1.5)}pt` }}
              className="pt-1.5 border-t border-slate-200 flex justify-between items-center text-slate-500 shrink-0 bg-white"
            >
              <span>{toBnDigits(template.office1)}, {toBnDigits(template.office2)}</span>
              <span className="font-semibold text-slate-700">
                টপশিট পাতা {toBnDigits(chunkIdx + 1)} / {toBnDigits(chunks.length)}
              </span>
            </div>
          </div>
        );
      })}
    </>
  );
};
