import React, { useEffect, useMemo, useState } from 'react';
import {
  Armchair,
  ArrowLeft,
  ArrowRight,
  BadgePercent,
  Banknote,
  BookOpen,
  Building2,
  Calculator,
  Car,
  Check,
  ClipboardList,
  CloudDownload,
  CloudUpload,
  Coins,
  Database,
  Edit3,
  FileSpreadsheet,
  FileText,
  FolderSearch,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  Layers,
  Mail,
  Megaphone,
  Package,
  PenTool,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Stamp,
  Trash2,
  Users,
  Wallet,
  Wheat,
  Wifi,
  Wrench,
  X,
  Zap,
  CheckCircle2,
} from 'lucide-react';
import type {
  AccountsBill,
  AccountsKhaEntry,
  AccountsMexpMonth,
  AccountsOfficeSettings,
  AccountsPayMasterEntry,
  AccountsProcurementRates,
  AccountsReg1Row,
  AccountsSalaryRow,
  AccountsTaxRate,
  AllocationDatabase,
} from '../types/allocation';
import type { DiscoveredAccountsSpreadsheet } from '../shared/accountsSheetsSync';
import { SOURCE_DATA_SPREADSHEET_ID } from '../types/grain';
import type { GoogleAuthUser } from '../shared/googleAuth';
import {
  SAL_CODES,
  accNum,
  calcBillTotals,
  computeBudgetGroupTotals,
  computeReg2Totals,
  currentMxMonth,
  ensureAccountsData,
  formatInrZeroBn,
  getProcurementRatesForFy,
  k2,
  listAvailableFys,
} from '../shared/accountsEngine';
import { bnToEnDigits, getEffectiveDefaultFy, listFiscalYearOptions, toBnDigits } from '../shared/bnUtils';
import { AccountsTr21BillView } from './AccountsTr21BillView';
import { AccountsBillWithdrawalView } from './AccountsBillWithdrawalView';
import {
  KhaScheduleView,
  MexpView,
  PayMasterView,
  ProcurementDemandView,
  Reg1View,
  Reg2View,
  ReimbursementReportView,
  SalaryScheduleView,
  SurrenderView,
} from './AccountsReportsViews';

export type AccountsTabKey =
  | 'allocations'
  | 'bills'
  | 'withdrawals'
  | 'registers'
  | 'schedules'
  | 'reports'
  | 'settings';

type ActionResult = { ok: boolean; message?: string; error?: string };

type ScheduleKey = 'sal' | 'paymaster' | 'kha' | 'cal' | 'bnk';
type ReportKey = 'rep' | 'mexp' | 'surr';
type SettingsSubKey =
  | 'settings-office'
  | 'settings-reports'
  | 'settings-tax'
  | 'settings-sectors'
  | 'settings-import';

interface AccountsWorkspaceViewProps {
  db: AllocationDatabase;
  activeTab?: AccountsTabKey;
  onChangeTab?: (tab: AccountsTabKey) => void;
  googleUser?: GoogleAuthUser | null;
  hasGoogleToken?: boolean;
  isSyncingSheets?: boolean;
  onGoogleSignIn?: () => Promise<ActionResult>;
  onPushToSheet?: () => Promise<ActionResult>;
  onUpdateSettings: (patch: Partial<AccountsOfficeSettings>) => ActionResult;
  onSaveProcRatesForFy: (fy: string, rates: AccountsProcurementRates) => ActionResult;
  onAddSector: (code: string, name: string) => ActionResult;
  onDeleteSector: (code: string) => ActionResult;
  onSaveTaxRates: (taxRates: Record<string, AccountsTaxRate>) => ActionResult;
  onSaveReg1Rows: (fy: string, code: string, rows: AccountsReg1Row[]) => ActionResult;
  onSaveBill: (
    bill: Omit<AccountsBill, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
  ) => ActionResult & { billId?: string };
  onDeleteBill: (billId: string) => ActionResult;
  onSaveSalaryRows: (fy: string, rows: AccountsSalaryRow[]) => ActionResult;
  onSavePayMasterEntry: (
    entry: Omit<AccountsPayMasterEntry, 'id' | 'createdAt'> & { id?: string }
  ) => ActionResult;
  onDeletePayMasterEntry: (id: string) => ActionResult;
  onSaveKhaEntries: (fy: string, entries: AccountsKhaEntry[]) => ActionResult;
  onSaveMexpMonth: (monthEntry: AccountsMexpMonth) => ActionResult;
  onSaveNotesPrefix: (
    fy: string,
    prefix: string,
    values: Record<string, string>
  ) => ActionResult;
  onScanDriveSheets: () => Promise<{
    ok: boolean;
    candidates?: DiscoveredAccountsSpreadsheet[];
    error?: string;
  }>;
  onImportOldSheet: (rawIdOrUrl: string) => Promise<ActionResult>;
}

interface SectorGraphicMeta {
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}

function getSectorGraphic(code: string, name: string): SectorGraphicMeta {
  const c = bnToEnDigits(code).trim();
  const n = name || '';
  if (c === '4124101') return { icon: Wheat, tone: 'bg-amber-50 text-amber-700 border-amber-200' };
  if (c === '3221108') return { icon: Landmark, tone: 'bg-cyan-50 text-cyan-700 border-cyan-200' };
  if (c === '3111101' || c === '3111201')
    return { icon: Banknote, tone: 'bg-rose-50 text-[#E2136E] border-rose-200' };
  if (c === '3111310') return { icon: Home, tone: 'bg-sky-50 text-sky-700 border-sky-200' };
  if (c === '3111311') return { icon: HeartPulse, tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  if (c === '3111325' || c === '3111335' || c === '3111328')
    return { icon: Sparkles, tone: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200' };
  if (c === '3111306') return { icon: BookOpen, tone: 'bg-violet-50 text-violet-700 border-violet-200' };
  if (c.startsWith('31')) return { icon: Users, tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
  if (c === '3211113' || n.includes('বিদ্যুৎ'))
    return { icon: Zap, tone: 'bg-amber-50 text-amber-700 border-amber-200' };
  if (c === '3211117' || n.includes('টেলিফোন') || n.includes('ইন্টারনেট'))
    return { icon: Wifi, tone: 'bg-sky-50 text-sky-700 border-sky-200' };
  if (c === '3211119' || n.includes('ডাক'))
    return { icon: Mail, tone: 'bg-teal-50 text-teal-700 border-teal-200' };
  if (c === '3211125' || n.includes('প্রচার'))
    return { icon: Megaphone, tone: 'bg-orange-50 text-orange-700 border-orange-200' };
  if (c === '3211129' || n.includes('ভবন ভাড়া'))
    return { icon: Building2, tone: 'bg-slate-100 text-slate-700 border-slate-300' };
  if (c === '3244101' || c === '3244102' || n.includes('ভ্রমণ') || n.includes('বদলী'))
    return { icon: Car, tone: 'bg-lime-50 text-lime-700 border-lime-200' };
  if (c === '3255101' || c === '3258103' || n.includes('কম্পিউটার'))
    return { icon: Laptop, tone: 'bg-violet-50 text-violet-700 border-violet-200' };
  if (c === '3255102' || n.includes('মুদ্রণ'))
    return { icon: Printer, tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
  if (c === '3255104' || n.includes('স্ট্যাম্প'))
    return { icon: Stamp, tone: 'bg-rose-50 text-rose-700 border-rose-200' };
  if (c === '3255105' || n.includes('মনোহারী'))
    return { icon: PenTool, tone: 'bg-pink-50 text-pink-700 border-pink-200' };
  if (c === '3258102' || n.includes('মেরামত'))
    return { icon: Wrench, tone: 'bg-amber-50 text-amber-800 border-amber-200' };
  if (c === '4112314' || n.includes('আসবাব'))
    return { icon: Armchair, tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  if (c === '4113302' || n.includes('ডাটাবেজ'))
    return { icon: Database, tone: 'bg-cyan-50 text-cyan-700 border-cyan-200' };
  if (c.startsWith('41')) return { icon: Package, tone: 'bg-teal-50 text-teal-700 border-teal-200' };
  return { icon: Coins, tone: 'bg-rose-50 text-[#E2136E] border-rose-200' };
}

export const AccountsWorkspaceView: React.FC<AccountsWorkspaceViewProps> = ({
  db,
  activeTab,
  onChangeTab,
  googleUser,
  hasGoogleToken,
  isSyncingSheets,
  onGoogleSignIn,
  onPushToSheet,
  onUpdateSettings,
  onSaveProcRatesForFy,
  onAddSector,
  onDeleteSector,
  onSaveTaxRates,
  onSaveReg1Rows,
  onSaveBill,
  onDeleteBill,
  onSaveSalaryRows,
  onSavePayMasterEntry,
  onDeletePayMasterEntry,
  onSaveKhaEntries,
  onSaveMexpMonth,
  onSaveNotesPrefix,
  onScanDriveSheets,
  onImportOldSheet,
}) => {
  const accounts = useMemo(
    () => ensureAccountsData(db.accounts, db.officer),
    [db.accounts, db.officer]
  );

  const [internalTab, setInternalTab] = useState<AccountsTabKey>('allocations');
  const tab = activeTab ?? internalTab;
  const setTab = onChangeTab ?? setInternalTab;

  const toAccountsFyFormat = (raw: string): string => {
    const en = bnToEnDigits(raw).trim();
    const m4 = en.match(/^(\d{4})-(\d{4})$/);
    if (m4) return `${m4[1]}-${m4[2]}`;
    const m2 = en.match(/^(\d{4})-(\d{2})$/);
    if (m2) return `${m2[1]}-${m2[1].slice(0, 2)}${m2[2]}`;
    return en;
  };

  const globalDefaultAccountsFy = useMemo(() => {
    if (db.officer?.defaultFiscalYear && db.officer.defaultFiscalYear !== 'AUTO') {
      const converted = toAccountsFyFormat(db.officer.defaultFiscalYear);
      if (/^\d{4}-\d{4}$/.test(converted)) return converted;
    }
    const autoConverted = toAccountsFyFormat(getEffectiveDefaultFy(db.officer));
    return /^\d{4}-\d{4}$/.test(autoConverted) ? autoConverted : accounts.settings.fy;
  }, [db.officer, accounts.settings.fy]);

  const [selectedFy, setSelectedFy] = useState<string>(() => globalDefaultAccountsFy || accounts.settings.fy);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Per-tab local navigation states
  const [allocSearch, setAllocSearch] = useState('');
  const [showAllAllocSectors, setShowAllAllocSectors] = useState(false);
  const [allocEntryCode, setAllocEntryCode] = useState<string | null>(null);

  const [selectedBillCode, setSelectedBillCode] = useState<string | null>(null);
  const [billViewMode, setBillViewMode] = useState<'tr21' | 'salary'>('tr21');
  const [salarySelectedEmpIds, setSalarySelectedEmpIds] = useState<Record<string, boolean>>({});
  const [salaryVoucherNo, setSalaryVoucherNo] = useState('');
  const [salaryVoucherDate, setSalaryVoucherDate] = useState('');
  const [salaryBillTitle, setSalaryBillTitle] = useState(() => `${currentMxMonth()} মাসের বেতন-ভাতাদি বিল`);
  const [salaryPayeeNote, setSalaryPayeeNote] = useState('');
  const [editingSalaryBillId, setEditingSalaryBillId] = useState<string | undefined>(undefined);
  const [salaryManualAmts, setSalaryManualAmts] = useState<Record<string, string>>({});

  const [activeRegisterTarget, setActiveRegisterTarget] = useState<'reg2' | string | null>(null);
  const [activeSchedule, setActiveSchedule] = useState<ScheduleKey | null>(null);
  const [activeReport, setActiveReport] = useState<ReportKey | null>(null);

  const [settingsSub, setSettingsSub] = useState<SettingsSubKey>('settings-office');
  const [settingsReportKey, setSettingsReportKey] = useState<ReportKey>('rep');

  const notify = (ok: boolean, text: string) => {
    setFeedback({ ok, text });
    window.setTimeout(() => setFeedback(null), 5000);
  };

  const handleActionResult = (res: ActionResult) => {
    notify(res.ok, res.ok ? res.message || 'সম্পন্ন!' : res.error || 'ব্যর্থ হয়েছে।');
  };

  useEffect(() => {
    if (globalDefaultAccountsFy) {
      setSelectedFy(globalDefaultAccountsFy);
    } else if (accounts.settings.fy && !selectedFy) {
      setSelectedFy(accounts.settings.fy);
    }
  }, [globalDefaultAccountsFy, accounts.settings.fy]);

  // Reset detail selection cleanly when top tab changes so clicking menus shows icon grids as expected
  useEffect(() => {
    if (tab !== 'allocations') setAllocEntryCode(null);
    if (tab !== 'bills') setBillViewMode('tr21');
    if (tab !== 'registers') setActiveRegisterTarget(null);
    if (tab !== 'schedules') setActiveSchedule(null);
    if (tab !== 'reports') setActiveReport(null);
  }, [tab]);

  const availableFys = useMemo(() => {
    const base = new Set(listAvailableFys(accounts));
    for (const fy of listFiscalYearOptions(db)) {
      const conv = toAccountsFyFormat(fy);
      if (/^\d{4}-\d{4}$/.test(conv)) base.add(conv);
    }
    return Array.from(base).sort();
  }, [accounts, db]);
  const normFy = bnToEnDigits(selectedFy || accounts.settings.fy).trim();

  const fyPayMaster = useMemo(
    () => accounts.payMaster.filter((p) => bnToEnDigits(p.fy).trim() === normFy),
    [accounts.payMaster, normFy]
  );

  const fySalaryBills = useMemo(
    () =>
      accounts.bills
        .filter((b) => bnToEnDigits(b.fy).trim() === normFy && b.billKind === 'salary')
        .slice()
        .reverse(),
    [accounts.bills, normFy]
  );

  const openSalaryBillPanel = () => {
    const allChecked: Record<string, boolean> = {};
    for (const p of fyPayMaster) allChecked[p.id] = true;
    setSalarySelectedEmpIds(allChecked);
    setSalaryManualAmts({});
    setEditingSalaryBillId(undefined);
    setSalaryVoucherNo('');
    setSalaryVoucherDate('');
    setSalaryBillTitle(`${currentMxMonth()} মাসের বেতন-ভাতাদি বিল`);
    setSalaryPayeeNote(
      fyPayMaster.length > 0
        ? fyPayMaster.map((p) => p.name).join(', ')
        : ''
    );
    setBillViewMode('salary');
  };

  const editSalaryBill = (sb: AccountsBill) => {
    const matchedIds: Record<string, boolean> = {};
    const namesSet = new Set(sb.salaryEmployeeNames || []);
    for (const p of fyPayMaster) {
      if (namesSet.size === 0 || namesSet.has(p.name)) {
        matchedIds[p.id] = true;
      }
    }
    if (Object.keys(matchedIds).length === 0) {
      for (const p of fyPayMaster) matchedIds[p.id] = true;
    }
    const manualMap: Record<string, string> = {};
    for (const row of sb.salaryBreakdown || []) {
      const clean = bnToEnDigits(row.code || '').trim();
      if (clean) manualMap[clean] = String(row.amt);
    }
    setSalarySelectedEmpIds(matchedIds);
    setSalaryManualAmts(manualMap);
    setEditingSalaryBillId(sb.id);
    setSalaryVoucherNo(sb.voucher || '');
    setSalaryVoucherDate(sb.voucherDate || '');
    setSalaryBillTitle(sb.title || '');
    setSalaryPayeeNote(sb.payee || '');
    setBillViewMode('salary');
  };

  const computedSalaryBreakdown = useMemo(() => {
    const chosen = fyPayMaster.filter((p) => salarySelectedEmpIds[p.id]);
    const totals = new Map<string, { code: string; name: string; amt: number }>();
    for (const [c, n] of SAL_CODES) {
      totals.set(c, { code: c, name: n, amt: 0 });
    }
    for (const emp of chosen) {
      for (const it of emp.items || []) {
        const code = bnToEnDigits(it.code || '').trim();
        const val = accNum(it.amt);
        if (!code || val <= 0) continue;
        const prev = totals.get(code) || { code, name: it.name || code, amt: 0 };
        totals.set(code, { ...prev, amt: k2(prev.amt + val) });
      }
    }
    const list: Array<{ code: string; name: string; amt: number }> = [];
    for (const entry of totals.values()) {
      const override = salaryManualAmts[entry.code];
      const finalAmt = override !== undefined ? accNum(override) : entry.amt;
      if (finalAmt > 0) {
        list.push({ ...entry, amt: k2(finalAmt) });
      }
    }
    for (const [code, raw] of Object.entries(salaryManualAmts)) {
      const clean = bnToEnDigits(code).trim();
      if (!totals.has(clean) && accNum(raw) > 0) {
        const sName =
          accounts.sectors.find((s) => bnToEnDigits(s.code).trim() === clean)?.name || clean;
        list.push({ code: clean, name: sName, amt: k2(accNum(raw)) });
      }
    }
    return {
      chosen,
      list,
      totalAmt: k2(list.reduce((s, r) => s + r.amt, 0)),
    };
  }, [fyPayMaster, salarySelectedEmpIds, salaryManualAmts, accounts.sectors]);

  const handleSubmitSalaryBill = (e: React.FormEvent) => {
    e.preventDefault();
    if (computedSalaryBreakdown.list.length === 0 || computedSalaryBreakdown.totalAmt <= 0) {
      notify(false, 'বেতন মাস্টার থেকে কমপক্ষে একজন কর্মকর্তা/কর্মচারী নির্বাচন করুন (যার বেতন ০-এর বেশি)।');
      return;
    }
    const primaryCode = computedSalaryBreakdown.list[0].code;
    const empNames = computedSalaryBreakdown.chosen.map((c) => c.name);
    const titleStr = salaryBillTitle.trim() || `${currentMxMonth()} মাসের বেতন-ভাতাদি বিল`;
    const payeeStr =
      salaryPayeeNote.trim() ||
      (empNames.length > 0
        ? `${empNames.slice(0, 3).join(', ')}${empNames.length > 3 ? ` ও আরও ${toBnDigits(empNames.length - 3)} জন` : ''}`
        : 'কর্মকর্তা ও কর্মচারীবৃন্দ');
    const existingBill = editingSalaryBillId
      ? accounts.bills.find((b) => b.id === editingSalaryBillId)
      : undefined;

    const res = onSaveBill({
      id: editingSalaryBillId,
      fy: normFy,
      code: primaryCode,
      title: titleStr,
      token: existingBill?.token || '',
      tokenDate: existingBill?.tokenDate || '',
      voucher: salaryVoucherNo.trim(),
      voucherDate: salaryVoucherDate.trim(),
      tin: '',
      bin: '',
      payee: payeeStr,
      reward: '',
      prev: 0,
      extra: 0,
      extraRef: '',
      reduce: 0,
      reduceRef: '',
      purta: 0,
      items: computedSalaryBreakdown.list.map((sb) => ({
        desc: `${toBnDigits(sb.code)} — ${sb.name}`,
        amt: sb.amt,
      })),
      deds: [],
      billKind: 'salary',
      salaryBreakdown: computedSalaryBreakdown.list,
      salaryEmployeeNames: empNames,
      withdrawn: existingBill?.withdrawn || false,
      withdrawDate: existingBill?.withdrawDate || '',
      withdrawMonth: existingBill?.withdrawMonth || '',
      createdAt: existingBill?.createdAt,
    });
    if (res.ok) {
      setEditingSalaryBillId(undefined);
    }
    handleActionResult(res);
  };

  const reg2Totals = useMemo(
    () => computeReg2Totals(accounts.reg1, normFy),
    [accounts.reg1, normFy]
  );

  const groupTotals = useMemo(
    () => computeBudgetGroupTotals(accounts.sectors, reg2Totals),
    [accounts.sectors, reg2Totals]
  );

  const allocatedSectors = useMemo(() => {
    return accounts.sectors.filter((s) => {
      const t = reg2Totals[bnToEnDigits(s.code).trim()];
      return t && t.a > 0;
    });
  }, [accounts.sectors, reg2Totals]);

  const filteredAllocatedSectors = useMemo(() => {
    const q = allocSearch.trim().toLowerCase();
    if (!q) return allocatedSectors;
    const qEn = bnToEnDigits(q);
    return allocatedSectors.filter(
      (s) =>
        s.code.toLowerCase().includes(qEn) ||
        toBnDigits(s.code).includes(q) ||
        s.name.toLowerCase().includes(q)
    );
  }, [allocatedSectors, allocSearch]);

  const filteredAllSectors = useMemo(() => {
    const q = allocSearch.trim().toLowerCase();
    if (!q) return accounts.sectors;
    const qEn = bnToEnDigits(q);
    return accounts.sectors.filter(
      (s) =>
        s.code.toLowerCase().includes(qEn) ||
        toBnDigits(s.code).includes(q) ||
        s.name.toLowerCase().includes(q)
    );
  }, [accounts.sectors, allocSearch]);

  // Ensure default selected bill sector picks first allocated sector when bills tab opens
  useEffect(() => {
    if (tab === 'bills' && allocatedSectors.length > 0) {
      const stillValid =
        selectedBillCode &&
        allocatedSectors.some(
          (s) => bnToEnDigits(s.code).trim() === bnToEnDigits(selectedBillCode).trim()
        );
      if (!stillValid) {
        setSelectedBillCode(allocatedSectors[0].code);
      }
    } else if (tab === 'bills' && allocatedSectors.length === 0) {
      setSelectedBillCode(null);
    }
  }, [tab, allocatedSectors, selectedBillCode]);

  const navigateToSettings = (sub: SettingsSubKey = 'settings-office') => {
    setSettingsSub(sub);
    setTab('settings');
  };

  // Settings Sub-state
  const [settingsDraft, setSettingsDraft] = useState<AccountsOfficeSettings>(accounts.settings);
  const [ratesFy, setRatesFy] = useState(normFy);
  const [ratesDraft, setRatesDraft] = useState<AccountsProcurementRates>(() =>
    getProcurementRatesForFy(accounts.settings, normFy)
  );
  useEffect(() => {
    setSettingsDraft(accounts.settings);
  }, [accounts.settings]);
  useEffect(() => {
    setRatesDraft(getProcurementRatesForFy(accounts.settings, ratesFy));
  }, [accounts.settings, ratesFy]);

  // Tax & VAT Master State
  const [bulkTax, setBulkTax] = useState('');
  const [bulkVat, setBulkVat] = useState('');
  const [taxDraft, setTaxDraft] = useState<Record<string, { tax: string; vat: string }>>({});
  useEffect(() => {
    const m: Record<string, { tax: string; vat: string }> = {};
    for (const s of accounts.sectors) {
      const r = accounts.taxRates[s.code];
      m[s.code] = {
        tax: r?.tax !== undefined && r.tax !== 0 ? String(r.tax) : r?.tax === 0 ? '0' : '',
        vat: r?.vat !== undefined && r.vat !== 0 ? String(r.vat) : r?.vat === 0 ? '0' : '',
      };
    }
    setTaxDraft(m);
  }, [accounts.sectors, accounts.taxRates]);

  // Add Sector State
  const [newSecCode, setNewSecCode] = useState('');
  const [newSecName, setNewSecName] = useState('');

  // Old Sheet Migration State
  const [driveCandidates, setDriveCandidates] = useState<DiscoveredAccountsSpreadsheet[] | null>(
    null
  );
  const [isScanningDrive, setIsScanningDrive] = useState(false);
  const [manualSheetUrl, setManualSheetUrl] = useState(SOURCE_DATA_SPREADSHEET_ID);
  const [isImportingSheet, setIsImportingSheet] = useState(false);

  const handleSaveOfficeSettings = () => {
    const res = onUpdateSettings({
      office: settingsDraft.office,
      officeId: settingsDraft.officeId,
      fy: settingsDraft.fy,
      signName: settingsDraft.signName,
      signDesig: settingsDraft.signDesig,
      signPlace: settingsDraft.signPlace,
      rcptName: settingsDraft.rcptName,
      rcptDesig: settingsDraft.rcptDesig,
    });
    if (res.ok && settingsDraft.fy) {
      setSelectedFy(bnToEnDigits(settingsDraft.fy).trim());
    }
    handleActionResult(res);
  };

  const handleSaveRates = () => {
    handleActionResult(onSaveProcRatesForFy(ratesFy, ratesDraft));
  };

  const handleBulkFillTax = () => {
    setTaxDraft((prev) => {
      const next: Record<string, { tax: string; vat: string }> = {};
      for (const s of accounts.sectors) {
        const cur = prev[s.code] || { tax: '', vat: '' };
        next[s.code] = {
          tax: bulkTax.trim() !== '' ? bulkTax.trim() : cur.tax,
          vat: bulkVat.trim() !== '' ? bulkVat.trim() : cur.vat,
        };
      }
      return next;
    });
  };

  const handleSaveTaxRates = () => {
    const out: Record<string, AccountsTaxRate> = {};
    for (const s of accounts.sectors) {
      const entry = taxDraft[s.code];
      if (!entry) continue;
      const tRaw = bnToEnDigits(entry.tax).trim();
      const vRaw = bnToEnDigits(entry.vat).trim();
      if (tRaw === '' && vRaw === '') continue;
      const tNum = tRaw === '' ? undefined : parseFloat(tRaw);
      const vNum = vRaw === '' ? undefined : parseFloat(vRaw);
      if (
        (tNum !== undefined && (Number.isNaN(tNum) || tNum < 0 || tNum > 100)) ||
        (vNum !== undefined && (Number.isNaN(vNum) || vNum < 0 || vNum > 100))
      ) {
        notify(false, `খাত ${toBnDigits(s.code)}-এর হার ০ থেকে ১০০-এর মধ্যে সংখ্যায় দিন।`);
        return;
      }
      out[s.code] = {
        ...(tNum !== undefined ? { tax: tNum } : {}),
        ...(vNum !== undefined ? { vat: vNum } : {}),
      };
    }
    handleActionResult(onSaveTaxRates(out));
  };

  const handleScanDrive = async () => {
    setIsScanningDrive(true);
    try {
      const res = await onScanDriveSheets();
      if (res.ok && res.candidates) {
        setDriveCandidates(res.candidates);
        if (res.candidates.length === 0) {
          notify(
            false,
            'আপনার Google Drive-এ অর্থ/হিসাব শিরোনামের কোনো শিট পাওয়া যায়নি। নিচে পুরোনো শিটের লিংক পেস্ট করুন।'
          );
        }
      } else {
        notify(false, res.error || 'গুগল ড্রাইভ স্ক্যান করা যায়নি।');
      }
    } finally {
      setIsScanningDrive(false);
    }
  };

  const handleImportSheet = async (idOrUrl: string) => {
    if (!idOrUrl.trim()) {
      notify(false, 'পুরোনো Google Sheet-এর লিংক বা ID দিন।');
      return;
    }
    setIsImportingSheet(true);
    try {
      const res = await onImportOldSheet(idOrUrl);
      handleActionResult(res);
    } finally {
      setIsImportingSheet(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Compact Accounts Header Bar + Settings & Global FY Selector */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <Coins className="h-5 w-5 text-[#E2136E] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
              হিসাব ও অর্থ শাখা
            </h2>
            <p className="text-[11px] text-slate-500 truncate">
              {accounts.settings.office}
              {accounts.settings.officeId
                ? ` · কোড: ${toBnDigits(accounts.settings.officeId)}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigateToSettings('settings-office')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-bold cursor-pointer transition-colors ${
              tab === 'settings'
                ? 'border-[#E2136E] bg-[#E2136E] text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:border-rose-300 hover:text-[#E2136E]'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            <span>সেটিংস</span>
          </button>

          <div className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-xs">
            <span className="font-bold text-slate-700">অর্থবছর:</span>
            <select
              value={normFy}
              onChange={(e) => setSelectedFy(e.target.value)}
              className="bg-transparent font-bold text-[#E2136E] outline-none cursor-pointer"
            >
              {availableFys.map((f) => (
                <option key={f} value={f}>
                  {toBnDigits(f)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Single-Line Category Budget Strip Inside Pad: বেতন ভাতাদি / আনুষঙ্গিক / পুনর্ভরণ */}
      <div className="no-print rounded-xl border border-slate-200 bg-slate-50/75 px-3 py-2 overflow-x-auto">
        <div className="flex items-center justify-between gap-4 whitespace-nowrap text-[11px] sm:text-xs tabular-nums min-w-max">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-800">বেতন ভাতাদি:</span>
            <span className="text-slate-600">
              বরাদ্দ <strong className="text-slate-900">{formatInrZeroBn(groupTotals.salary.allot)}</strong>
            </span>
            <span className="text-slate-300">/</span>
            <span className="text-slate-600">
              অবশিষ্ট{' '}
              <strong
                className={
                  groupTotals.salary.rem < 0 ? 'text-rose-700' : 'text-emerald-700'
                }
              >
                {formatInrZeroBn(groupTotals.salary.rem)}
              </strong>
            </span>
          </div>

          <span className="text-slate-300" aria-hidden="true">|</span>

          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-800">আনুষঙ্গিক:</span>
            <span className="text-slate-600">
              বরাদ্দ <strong className="text-slate-900">{formatInrZeroBn(groupTotals.ancillary.allot)}</strong>
            </span>
            <span className="text-slate-300">/</span>
            <span className="text-slate-600">
              অবশিষ্ট{' '}
              <strong
                className={
                  groupTotals.ancillary.rem < 0 ? 'text-rose-700' : 'text-emerald-700'
                }
              >
                {formatInrZeroBn(groupTotals.ancillary.rem)}
              </strong>
            </span>
          </div>

          <span className="text-slate-300" aria-hidden="true">|</span>

          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-800">পুনর্ভরণ:</span>
            <span className="text-slate-600">
              বরাদ্দ <strong className="text-slate-900">{formatInrZeroBn(groupTotals.reimbursement.allot)}</strong>
            </span>
            <span className="text-slate-300">/</span>
            <span className="text-slate-600">
              অবশিষ্ট{' '}
              <strong
                className={
                  groupTotals.reimbursement.rem < 0 ? 'text-rose-700' : 'text-emerald-700'
                }
              >
                {formatInrZeroBn(groupTotals.reimbursement.rem)}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Live Feedback Toast Banner */}
      {feedback && (
        <div
          className={`no-print rounded-xl border px-3.5 py-2.5 text-xs font-bold flex items-center justify-between gap-2 ${
            feedback.ok
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-rose-300 bg-rose-50 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ====================================================================
          MENU 1: প্রাপ্ত বরাদ্দ (`allocations`)
         ==================================================================== */}
      {tab === 'allocations' && (
        <div className="space-y-4">
          {allocEntryCode ? (
            <div className="space-y-3">
              <div className="no-print flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setAllocEntryCode(null)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>খাত আইকন তালিকায় ফিরুন</span>
                </button>
              </div>
              <Reg1View
                db={db}
                fy={normFy}
                initialCode={allocEntryCode}
                hideCodeSelector
                quickAllocationMode
                onSaveReg1Rows={onSaveReg1Rows}
                onNotify={notify}
              />
            </div>
          ) : (
            <div className="space-y-4">
              {/* Search & Show All Sectors Toggle */}
              <div className="no-print flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={allocSearch}
                    onChange={(e) => setAllocSearch(e.target.value)}
                    placeholder="খাত কোড বা নাম দিয়ে খুঁজুন..."
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white pl-9 pr-8 py-1.5 text-xs font-medium text-slate-900 outline-none focus:border-[#E2136E]"
                  />
                  {allocSearch && (
                    <button
                      type="button"
                      onClick={() => setAllocSearch('')}
                      aria-label="খোঁজা মুছুন"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAllAllocSectors((v) => !v)}
                  className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold cursor-pointer transition-colors ${
                    showAllAllocSectors
                      ? 'border-[#E2136E] bg-[#E2136E] text-white'
                      : 'border-slate-300 bg-white text-slate-800 hover:border-rose-300 hover:text-[#E2136E]'
                  }`}
                >
                  <Layers className="h-4 w-4" />
                  <span>{showAllAllocSectors ? 'সকল খাত লুকান' : 'সকল খাত দেখুন'}</span>
                </button>
              </div>

              {/* Allocated Sectors Graphical Circular Icon Grid (Upazila style) */}
              {filteredAllocatedSectors.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 py-8 px-4 text-center text-xs text-slate-500">
                  {allocSearch
                    ? 'অনুসন্ধান অনুযায়ী কোনো বরাদ্দপ্রাপ্ত খাত পাওয়া যায়নি।'
                    : `${toBnDigits(normFy)} অর্থবছরে এখনো কোনো খাতে বরাদ্দ এন্ট্রি নেই। “সকল খাত দেখুন” থেকে খাত বেছে বরাদ্দ দিন।`}
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-y-4 gap-x-2.5">
                  {filteredAllocatedSectors.map((s) => {
                    const cleanCode = bnToEnDigits(s.code).trim();
                    const t = reg2Totals[cleanCode] || { a: 0, b: 0 };
                    const rem = k2(t.a - t.b);
                    const graphic = getSectorGraphic(cleanCode, s.name);
                    const SIcon = graphic.icon;
                    return (
                      <button
                        key={cleanCode}
                        type="button"
                        onClick={() => setAllocEntryCode(cleanCode)}
                        className="group flex flex-col items-center text-center gap-1.5 p-2 rounded-2xl hover:bg-rose-50/60 transition-colors cursor-pointer min-h-[112px]"
                      >
                        <div className="relative inline-flex items-center justify-center">
                          <span
                            className={`h-14 w-14 sm:h-16 sm:w-16 rounded-full border flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform ${graphic.tone}`}
                          >
                            <SIcon className="h-6 w-6 sm:h-7 sm:w-7" />
                          </span>
                        </div>
                        <span className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                          {s.name}
                        </span>
                        <span className="text-[10.5px] font-bold text-[#E2136E] tabular-nums leading-none">
                          {toBnDigits(cleanCode)}
                        </span>
                        <span className="text-[10px] font-semibold text-slate-600 tabular-nums leading-tight">
                          বরাদ্দ {formatInrZeroBn(t.a)} ·{' '}
                          <span className={rem < 0 ? 'text-rose-700 font-bold' : 'text-emerald-700 font-bold'}>
                            বাকি {formatInrZeroBn(rem)}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* All Sectors Circular Icon Grid */}
              {(showAllAllocSectors || Boolean(allocSearch.trim())) && (
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <Layers className="h-4 w-4 text-[#E2136E]" />
                    <span>সকল অর্থনৈতিক খাত ({toBnDigits(filteredAllSectors.length)}টি)</span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-y-4 gap-x-2.5">
                    {filteredAllSectors.map((s) => {
                      const cleanCode = bnToEnDigits(s.code).trim();
                      const t = reg2Totals[cleanCode] || { a: 0, b: 0 };
                      const rem = k2(t.a - t.b);
                      const graphic = getSectorGraphic(cleanCode, s.name);
                      const SIcon = graphic.icon;
                      return (
                        <button
                          key={cleanCode}
                          type="button"
                          onClick={() => setAllocEntryCode(cleanCode)}
                          className="group flex flex-col items-center text-center gap-1.5 p-2 rounded-2xl hover:bg-rose-50/60 transition-colors cursor-pointer min-h-[104px]"
                        >
                          <span
                            className={`h-14 w-14 rounded-full border flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform ${graphic.tone}`}
                          >
                            <SIcon className="h-6 w-6" />
                          </span>
                          <span className="text-[11.5px] font-bold text-slate-900 leading-snug line-clamp-2">
                            {s.name}
                          </span>
                          <span className="text-[10.5px] font-bold text-[#E2136E] tabular-nums leading-none">
                            {toBnDigits(cleanCode)}
                          </span>
                          {t.a > 0 && (
                            <span className="text-[10px] font-semibold text-slate-600 tabular-nums leading-tight">
                              বরাদ্দ {formatInrZeroBn(t.a)} · বাকি {formatInrZeroBn(rem)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          MENU 2: বিল (`bills`) — বেতন বিল বাটন + গোলাকার বরাদ্দপ্রাপ্ত খাত আইকন -> টিআর-২১ ফর্ম
         ==================================================================== */}
      {tab === 'bills' && (
        <div className="space-y-4">
          {/* Top Action Strip with dedicated `বেতন বিল` button */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (billViewMode === 'salary') {
                    setBillViewMode('tr21');
                  } else {
                    openSalaryBillPanel();
                  }
                }}
                className={`min-h-[42px] inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs sm:text-sm font-bold shadow-xs transition-all cursor-pointer ${
                  billViewMode === 'salary'
                    ? 'border-[#E2136E] bg-[#E2136E] text-white'
                    : 'border-rose-300 bg-rose-50/70 text-[#E2136E] hover:bg-rose-100'
                }`}
              >
                <Users className="h-4 w-4 shrink-0" />
                <span>বেতন বিল</span>
                {fySalaryBills.filter((b) => !b.withdrawn).length > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      billViewMode === 'salary'
                        ? 'bg-white text-[#E2136E]'
                        : 'bg-[#E2136E] text-white'
                    }`}
                  >
                    {toBnDigits(fySalaryBills.filter((b) => !b.withdrawn).length)}
                  </span>
                )}
              </button>

              {billViewMode === 'salary' && (
                <button
                  type="button"
                  onClick={() => setBillViewMode('tr21')}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>টি.আর. ফরম ২১ খাতসমূহ</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setTab('withdrawals')}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800 cursor-pointer"
            >
              <span>বিল উত্তোলনে যান</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Salary Bill View (বেতন মাস্টার থেকে তথ্য নিয়ে বেতন বিল জমা) */}
          {billViewMode === 'salary' ? (
            <div className="space-y-4">
              <form
                onSubmit={handleSubmitSalaryBill}
                className="rounded-2xl border border-rose-200 bg-rose-50/30 p-4 space-y-4 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-rose-200/80">
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                      <Users className="h-4 w-4 text-[#E2136E]" />
                      <span>
                        {editingSalaryBillId ? 'বেতন বিল এডিট করুন' : 'বেতন মাস্টার থেকে বেতন বিল জমা'}
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      বেতন মাস্টার থেকে কর্মকর্তা/কর্মচারীদের তথ্য নির্বাচন করে বেতন বিল জমা দিন — যা «বিল উত্তোলন» অপশনে দেখাবে এবং উত্তোলনের পর সংশ্লিষ্ট মাসের মাসিক প্রকৃত ব্যয় বিবরণীতে চলে যাবে।
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTab('schedules');
                      setActiveSchedule('paymaster');
                    }}
                    className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 text-xs font-bold text-indigo-900 cursor-pointer"
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    <span>বেতন মাস্টার দেখুন/সম্পাদনা</span>
                  </button>
                </div>

                {fyPayMaster.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-white py-8 px-4 text-center space-y-2">
                    <Users className="h-8 w-8 mx-auto text-slate-300" />
                    <p className="font-bold text-slate-700">
                      {toBnDigits(normFy)} অর্থবছরের «বেতন মাস্টার»-এ এখনো কোনো কর্মকর্তা/কর্মচারীর তথ্য সংরক্ষিত নেই।
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('schedules');
                        setActiveSchedule('paymaster');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-4 py-2 font-bold text-white cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                      <span>বেতন মাস্টারে তথ্য যোগ করুন</span>
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Employee Checklist from PayMaster */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-800">
                          কর্মকর্তা / কর্মচারী নির্বাচন ({toBnDigits(computedSalaryBreakdown.chosen.length)} /{' '}
                          {toBnDigits(fyPayMaster.length)} জন)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const allSelected =
                              fyPayMaster.length > 0 &&
                              fyPayMaster.every((p) => salarySelectedEmpIds[p.id]);
                            const next: Record<string, boolean> = {};
                            if (!allSelected) {
                              for (const p of fyPayMaster) next[p.id] = true;
                            }
                            setSalarySelectedEmpIds(next);
                          }}
                          className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 cursor-pointer"
                        >
                          {fyPayMaster.every((p) => salarySelectedEmpIds[p.id])
                            ? 'সব বাতিল করুন'
                            : 'সবাই নির্বাচন করুন'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {fyPayMaster.map((emp) => {
                          const checked = Boolean(salarySelectedEmpIds[emp.id]);
                          const empTotal = k2(
                            (emp.items || []).reduce((s, it) => s + accNum(it.amt), 0)
                          );
                          return (
                            <label
                              key={emp.id}
                              className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 cursor-pointer transition-colors ${
                                checked
                                  ? 'border-[#E2136E] bg-white ring-1 ring-[#E2136E]/40'
                                  : 'border-slate-200 bg-white/70 hover:bg-white'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSalarySelectedEmpIds((prev) => ({
                                      ...prev,
                                      [emp.id]: !prev[emp.id],
                                    }))
                                  }
                                  className="h-4 w-4 rounded border-slate-300 text-[#E2136E] focus:ring-[#E2136E]"
                                />
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 truncate">
                                    {emp.name}
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate">
                                    {emp.desig || emp.office}
                                  </div>
                                </div>
                              </div>
                              <span className="font-bold text-[#E2136E] tabular-nums shrink-0">
                                {formatInrZeroBn(empTotal)}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* Sector-wise breakdown from chosen staff */}
                    {computedSalaryBreakdown.list.length > 0 && (
                      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">
                            অর্থনৈতিক কোডভিত্তিক বেতন-ভাতাদির হিসাব ({toBnDigits(computedSalaryBreakdown.list.length)}টি খাত)
                          </span>
                          <span className="text-sm font-bold text-[#E2136E] tabular-nums">
                            সর্বমোট: {formatInrZeroBn(computedSalaryBreakdown.totalAmt)}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {computedSalaryBreakdown.list.map((sb) => (
                            <div
                              key={sb.code}
                              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2"
                            >
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold text-[#E2136E] tabular-nums">
                                  {toBnDigits(sb.code)}
                                </div>
                                <div className="text-xs font-bold text-slate-800 truncate">
                                  {sb.name}
                                </div>
                              </div>
                              <input
                                type="text"
                                inputMode="decimal"
                                value={
                                  salaryManualAmts[sb.code] !== undefined
                                    ? salaryManualAmts[sb.code]
                                    : String(sb.amt)
                                }
                                onChange={(e) =>
                                  setSalaryManualAmts((prev) => ({
                                    ...prev,
                                    [sb.code]: e.target.value,
                                  }))
                                }
                                className="w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 text-right font-bold tabular-nums"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Salary Bill Metadata & Submit */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block font-bold text-slate-700 mb-1">
                          বেতন বিলের বিবরণ / মাস *
                        </label>
                        <input
                          type="text"
                          value={salaryBillTitle}
                          onChange={(e) => setSalaryBillTitle(e.target.value)}
                          placeholder="যেমন: নভেম্বর ২০২৬ মাসের বেতন-ভাতাদি বিল"
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          বিল / ভাউচার নং (ঐচ্ছিক)
                        </label>
                        <input
                          type="text"
                          value={salaryVoucherNo}
                          onChange={(e) => setSalaryVoucherNo(e.target.value)}
                          placeholder="আইবাস++/ভাউচার নং"
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">
                          দাখিলের তারিখ (ঐচ্ছিক)
                        </label>
                        <input
                          type="text"
                          value={salaryVoucherDate}
                          onChange={(e) => setSalaryVoucherDate(e.target.value)}
                          placeholder="যেমন: ২৫/১১/২০২৬"
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5"
                        />
                      </div>
                      <div className="sm:col-span-2 lg:col-span-4">
                        <label className="block font-bold text-slate-700 mb-1">
                          প্রাপক / মন্তব্য
                        </label>
                        <input
                          type="text"
                          value={salaryPayeeNote}
                          onChange={(e) => setSalaryPayeeNote(e.target.value)}
                          placeholder="কর্মকর্তা/কর্মচারী বৃন্দের নাম..."
                          className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                        নির্বাচিত {toBnDigits(computedSalaryBreakdown.chosen.length)} জন · মোট{' '}
                        <strong className="text-[#E2136E]">
                          {formatInrZeroBn(computedSalaryBreakdown.totalAmt)}
                        </strong>
                      </span>
                      <div className="flex items-center gap-2">
                        {editingSalaryBillId && (
                          <button
                            type="button"
                            onClick={() => openSalaryBillPanel()}
                            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-bold text-slate-700 cursor-pointer"
                          >
                            নতুন বেতন বিল
                          </button>
                        )}
                        <button
                          type="submit"
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-5 py-2 font-bold text-white shadow-xs cursor-pointer"
                        >
                          <Save className="h-4 w-4" />
                          <span>
                            {editingSalaryBillId
                              ? 'বেতন বিল আপডেট করুন'
                              : 'বেতন বিল জমা নিন (বিল উত্তোলনে পাঠান)'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </form>

              {/* Saved Salary Bills List */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-slate-900">
                    জমাকৃত বেতন বিল ({toBnDigits(fySalaryBills.length)}টি)
                  </h4>
                </div>
                {fySalaryBills.length === 0 ? (
                  <p className="text-slate-500 py-4 text-center">
                    এই অর্থবছরে এখনো কোনো বেতন বিল জমা নেওয়া হয়নি।
                  </p>
                ) : (
                  <div className="space-y-2">
                    {fySalaryBills.map((sb) => {
                      const sbTotal = calcBillTotals(sb, 0).g;
                      return (
                        <div
                          key={sb.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
                              <span>{sb.title || 'বেতন-ভাতাদি বিল'}</span>
                              {sb.withdrawn ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800">
                                  উত্তোলিত · টোকেন {toBnDigits(sb.token || '-')}
                                  {sb.withdrawMonth ? ` (${sb.withdrawMonth})` : ''}
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10.5px] font-bold text-amber-800">
                                  অ-উত্তোলিত (বিল উত্তোলনে অপেক্ষমাণ)
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
                              {sb.voucher ? `ভাউচার: ${toBnDigits(sb.voucher)} · ` : ''}
                              {sb.voucherDate ? `${toBnDigits(sb.voucherDate)} · ` : ''}
                              মোট: <strong className="text-[#E2136E]">{formatInrZeroBn(sbTotal)}</strong>
                              {sb.payee ? ` · ${sb.payee}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {!sb.withdrawn && (
                              <button
                                type="button"
                                onClick={() => setTab('withdrawals')}
                                className="rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800 cursor-pointer"
                              >
                                উত্তোলন এন্ট্রি
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => editSalaryBill(sb)}
                              className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 p-1.5 text-slate-700 cursor-pointer"
                              title="এডিট"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleActionResult(onDeleteBill(sb.id))}
                              className="rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 p-1.5 text-rose-700 cursor-pointer"
                              title="মুছুন"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Allocated Sectors Circular Icon Selector (Upazila style) */}
              {allocatedSectors.length === 0 ? (
                <div className="no-print rounded-2xl border border-dashed border-slate-300 py-8 px-4 text-center text-xs text-slate-500">
                  {toBnDigits(normFy)} অর্থবছরে এখনো কোনো খাতে প্রাপ্ত বরাদ্দ নেই। আগে “প্রাপ্ত বরাদ্দ” থেকে বরাদ্দ এন্ট্রি দিন, অথবা উপরের «বেতন বিল» বাটন ব্যবহার করুন।
                </div>
              ) : (
                <div className="no-print grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-y-4 gap-x-2.5">
                  {allocatedSectors.map((s) => {
                    const cleanCode = bnToEnDigits(s.code).trim();
                    const t = reg2Totals[cleanCode] || { a: 0, b: 0 };
                    const rem = k2(t.a - t.b);
                    const active =
                      selectedBillCode &&
                      bnToEnDigits(selectedBillCode).trim() === cleanCode;
                    const graphic = getSectorGraphic(cleanCode, s.name);
                    const SIcon = graphic.icon;
                    return (
                      <button
                        key={cleanCode}
                        type="button"
                        onClick={() => {
                          setBillViewMode('tr21');
                          setSelectedBillCode(cleanCode);
                        }}
                        className="group flex flex-col items-center text-center gap-1.5 p-2 rounded-2xl hover:bg-rose-50/60 transition-colors cursor-pointer min-h-[112px]"
                      >
                        <div className="relative inline-flex items-center justify-center">
                          <span
                            className={`h-14 w-14 sm:h-16 sm:w-16 rounded-full border flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform ${graphic.tone} ${
                              active ? 'ring-2 ring-[#E2136E] ring-offset-2' : ''
                            }`}
                          >
                            <SIcon className="h-6 w-6 sm:h-7 sm:w-7" />
                          </span>
                          {active && (
                            <span className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-[#E2136E] text-white border-2 border-white shadow-xs inline-flex items-center justify-center">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                          {s.name}
                        </span>
                        <span className="text-[10.5px] font-bold text-[#E2136E] tabular-nums leading-none">
                          {toBnDigits(cleanCode)}
                        </span>
                        <span className="text-[10px] font-semibold text-slate-600 tabular-nums leading-tight">
                          বরাদ্দ {formatInrZeroBn(t.a)} ·{' '}
                          <span className={rem < 0 ? 'text-rose-700 font-bold' : 'text-emerald-700 font-bold'}>
                            বাকি {formatInrZeroBn(rem)}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Fields on top -> Live TR-21 Form right below */}
              {selectedBillCode && (
                <AccountsTr21BillView
                  db={db}
                  fy={normFy}
                  selectedSectorCode={selectedBillCode}
                  onSaveBill={onSaveBill}
                  onDeleteBill={onDeleteBill}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </div>
      )}

      {/* ====================================================================
          MENU 2B: বিল উত্তোলন (`withdrawals`) — সর্বশেষ বিল ও উত্তোলিত বিল
         ==================================================================== */}
      {tab === 'withdrawals' && (
        <AccountsBillWithdrawalView
          db={db}
          fy={normFy}
          onSaveBill={onSaveBill}
          onNotify={notify}
        />
      )}

      {/* ====================================================================
          MENU 3: রেজিস্টার (`registers`) — গোলাকার আইকন গ্রিড
         ==================================================================== */}
      {tab === 'registers' && (
        <div className="space-y-4">
          {activeRegisterTarget ? (
            <div className="space-y-3">
              <div className="no-print flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setActiveRegisterTarget(null)}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>সব রেজিস্টার আইকনে ফিরুন</span>
                </button>
              </div>
              {activeRegisterTarget === 'reg2' ? (
                <Reg2View
                  db={db}
                  fy={normFy}
                  onSaveNotesPrefix={onSaveNotesPrefix}
                  onNotify={notify}
                />
              ) : (
                <Reg1View
                  db={db}
                  fy={normFy}
                  initialCode={activeRegisterTarget}
                  onSaveReg1Rows={onSaveReg1Rows}
                  onNotify={notify}
                />
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-7 gap-y-4 gap-x-2.5">
                <button
                  type="button"
                  onClick={() => setActiveRegisterTarget('reg2')}
                  className="group flex flex-col items-center text-center gap-1.5 p-2 rounded-2xl hover:bg-rose-50/60 transition-colors cursor-pointer min-h-[110px]"
                >
                  <span className="h-14 w-14 sm:h-16 sm:w-16 rounded-full border border-[#E2136E] bg-[#E2136E] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                    <Layers className="h-6 w-6 sm:h-7 sm:w-7" />
                  </span>
                  <span className="text-xs font-bold text-slate-900 leading-snug">
                    রেজিস্টার-২
                  </span>
                  <span className="text-[10.5px] font-semibold text-slate-600 leading-tight">
                    সকল খাতের সারসংক্ষেপ
                  </span>
                </button>

                {accounts.sectors.map((s) => {
                  const cleanCode = bnToEnDigits(s.code).trim();
                  const t = reg2Totals[cleanCode] || { a: 0, b: 0 };
                  const graphic = getSectorGraphic(cleanCode, s.name);
                  const SIcon = graphic.icon;
                  return (
                    <button
                      key={cleanCode}
                      type="button"
                      onClick={() => setActiveRegisterTarget(cleanCode)}
                      className="group flex flex-col items-center text-center gap-1.5 p-2 rounded-2xl hover:bg-rose-50/60 transition-colors cursor-pointer min-h-[110px]"
                    >
                      <span
                        className={`h-14 w-14 sm:h-16 sm:w-16 rounded-full border flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform ${graphic.tone}`}
                      >
                        <SIcon className="h-6 w-6 sm:h-7 sm:w-7" />
                      </span>
                      <span className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                        {s.name}
                      </span>
                      <span className="text-[10.5px] font-bold text-[#E2136E] tabular-nums leading-none">
                        রেজি-১ · {toBnDigits(cleanCode)}
                      </span>
                      {t.a > 0 && (
                        <span className="text-[10px] font-semibold text-slate-600 tabular-nums leading-tight">
                          বরাদ্দ: {formatInrZeroBn(t.a)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          MENU 4: ছক ও চাহিদা (`schedules`) — গোলাকার আইকন
         ==================================================================== */}
      {tab === 'schedules' && (
        <div className="space-y-4">
          <div className="no-print grid grid-cols-3 sm:grid-cols-5 gap-y-3 gap-x-2.5 max-w-4xl">
            {(
              [
                { key: 'sal', label: 'ছক-ক (বেতন-ভাতা)', icon: Users, tone: 'bg-rose-50 text-[#E2136E] border-rose-200' },
                { key: 'paymaster', label: 'বেতন মাস্টার', icon: ClipboardList, tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
                { key: 'kha', label: 'ছক-খ (বেতন ব্যতীত)', icon: FileSpreadsheet, tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                { key: 'cal', label: 'চাল ক্রয় চাহিদা (৪১২৪১০১)', icon: Wheat, tone: 'bg-amber-50 text-amber-700 border-amber-200' },
                { key: 'bnk', label: 'ব্যাংক চার্জ চাহিদা (৩২২১১০৮)', icon: Landmark, tone: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
              ] as const
            ).map((s) => {
              const SIcon = s.icon;
              const active = activeSchedule === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setActiveSchedule(s.key)}
                  className="group flex flex-col items-center text-center gap-1.5 p-2 rounded-2xl hover:bg-rose-50/60 transition-colors cursor-pointer min-h-[100px]"
                >
                  <div className="relative inline-flex items-center justify-center">
                    <span
                      className={`h-14 w-14 sm:h-16 sm:w-16 rounded-full border flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform ${
                        active
                          ? 'bg-[#E2136E] text-white border-[#E2136E] ring-2 ring-[#E2136E] ring-offset-2'
                          : s.tone
                      }`}
                    >
                      <SIcon className="h-6 w-6 sm:h-7 sm:w-7" />
                    </span>
                  </div>
                  <span className="text-xs font-bold text-slate-900 leading-snug">
                    {s.label}
                  </span>
                </button>
              );
            })}
          </div>

          {activeSchedule === 'sal' && (
            <SalaryScheduleView
              db={db}
              fy={normFy}
              onSaveSalaryRows={onSaveSalaryRows}
              onNotify={notify}
            />
          )}
          {activeSchedule === 'paymaster' && (
            <PayMasterView
              db={db}
              fy={normFy}
              onSavePayMasterEntry={onSavePayMasterEntry}
              onDeletePayMasterEntry={onDeletePayMasterEntry}
              onNotify={notify}
            />
          )}
          {activeSchedule === 'kha' && (
            <KhaScheduleView
              db={db}
              fy={normFy}
              onSaveKhaEntries={onSaveKhaEntries}
              onNotify={notify}
            />
          )}
          {activeSchedule === 'cal' && (
            <ProcurementDemandView
              kind="cal"
              db={db}
              fy={normFy}
              onSaveNotesPrefix={onSaveNotesPrefix}
              onNotify={notify}
            />
          )}
          {activeSchedule === 'bnk' && (
            <ProcurementDemandView
              kind="bnk"
              db={db}
              fy={normFy}
              onSaveNotesPrefix={onSaveNotesPrefix}
              onNotify={notify}
            />
          )}
        </div>
      )}

      {/* ====================================================================
          MENU 5: রিপোর্ট ও সংগ্রহ (`reports`) — গোলাকার আইকন
         ==================================================================== */}
      {tab === 'reports' && (
        <div className="space-y-4">
          <div className="no-print grid grid-cols-3 gap-y-3 gap-x-2.5 max-w-xl">
            {(
              [
                {
                  key: 'rep',
                  label: 'পুনর্ভরণ',
                  icon: Wheat,
                  tone: 'bg-amber-50 text-amber-700 border-amber-200',
                },
                {
                  key: 'mexp',
                  label: 'মাসিক প্রকৃত ব্যয়ের হিসাব',
                  icon: FileText,
                  tone: 'bg-rose-50 text-[#E2136E] border-rose-200',
                },
                {
                  key: 'surr',
                  label: 'সমর্পণ',
                  icon: Calculator,
                  tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                },
              ] as const
            ).map((r) => {
              const RIcon = r.icon;
              const active = activeReport === r.key;
              return (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setActiveReport(r.key)}
                  className="group flex flex-col items-center text-center gap-1.5 p-2 rounded-2xl hover:bg-rose-50/60 transition-colors cursor-pointer min-h-[100px]"
                >
                  <span
                    className={`h-14 w-14 sm:h-16 sm:w-16 rounded-full border flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform ${
                      active
                        ? 'bg-[#E2136E] text-white border-[#E2136E] ring-2 ring-[#E2136E] ring-offset-2'
                        : r.tone
                    }`}
                  >
                    <RIcon className="h-6 w-6 sm:h-7 sm:w-7" />
                  </span>
                  <span className="text-xs font-bold text-slate-900 leading-snug">
                    {r.label}
                  </span>
                </button>
              );
            })}
          </div>

          {activeReport === 'rep' && (
            <ReimbursementReportView
              db={db}
              fy={normFy}
              allowContentEdit={false}
              onSaveNotesPrefix={onSaveNotesPrefix}
              onNotify={notify}
            />
          )}
          {activeReport === 'mexp' && (
            <MexpView
              db={db}
              fy={normFy}
              allowContentEdit={false}
              onSaveMexpMonth={onSaveMexpMonth}
              onNotify={notify}
            />
          )}
          {activeReport === 'surr' && (
            <SurrenderView
              db={db}
              fy={normFy}
              allowContentEdit={false}
              onSaveNotesPrefix={onSaveNotesPrefix}
              onNotify={notify}
            />
          )}
        </div>
      )}

      {/* ====================================================================
          MENU 6: অর্থ সেটিংস (`settings`) — গোলাকার আইকন
         ==================================================================== */}
      {tab === 'settings' && (
        <div className="space-y-4">
          <div className="no-print grid grid-cols-3 sm:grid-cols-5 gap-y-3 gap-x-2 max-w-4xl">
            {(
              [
                { key: 'settings-office', label: 'অফিস ও সংগ্রহ দর', icon: Building2, tone: 'bg-rose-50 text-[#E2136E] border-rose-200' },
                { key: 'settings-reports', label: 'রিপোর্ট এডিট', icon: BookOpen, tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
                { key: 'settings-tax', label: 'মূসক ও আয়কর হার', icon: BadgePercent, tone: 'bg-amber-50 text-amber-700 border-amber-200' },
                { key: 'settings-sectors', label: 'অর্থনৈতিক খাত', icon: Layers, tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                { key: 'settings-import', label: 'শিট ইমপোর্ট ও সিঙ্ক', icon: CloudDownload, tone: 'bg-sky-50 text-sky-700 border-sky-200' },
              ] as const
            ).map((st) => {
              const StIcon = st.icon;
              const active = settingsSub === st.key;
              return (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setSettingsSub(st.key)}
                  className="group flex flex-col items-center text-center gap-1.5 p-2 rounded-2xl hover:bg-rose-50/60 transition-colors cursor-pointer min-h-[92px]"
                >
                  <span
                    className={`h-12 w-12 sm:h-14 sm:w-14 rounded-full border flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform ${
                      active
                        ? 'bg-[#E2136E] text-white border-[#E2136E] ring-2 ring-[#E2136E] ring-offset-2'
                        : st.tone
                    }`}
                  >
                    <StIcon className="h-5 w-5 sm:h-6 sm:w-6" />
                  </span>
                  <span className="text-[11.5px] font-bold text-slate-900 leading-snug">
                    {st.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 6A. Office Info & FY Procurement Prices */}
          {settingsSub === 'settings-office' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Settings className="h-4 w-4 text-[#E2136E]" />
                  <span>অফিসের তথ্য ও স্বাক্ষরকারী</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-1">অফিসের নাম</label>
                    <input
                      type="text"
                      value={settingsDraft.office}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, office: e.target.value })
                      }
                      className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      অফিস আইডি নং (৭ ডিজিট)
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.officeId}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, officeId: e.target.value })
                      }
                      className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      চলতি অর্থবছর (যেমন 2026-2027)
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.fy}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, fy: e.target.value })}
                      className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 py-1.5 font-bold"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">স্বাক্ষরকারীর নাম</label>
                    <input
                      type="text"
                      value={settingsDraft.signName}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, signName: e.target.value })
                      }
                      className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">পদবী</label>
                    <input
                      type="text"
                      value={settingsDraft.signDesig}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, signDesig: e.target.value })
                      }
                      className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      স্থান (যেমন: উজিরপুর, বরিশাল)
                    </label>
                    <input
                      type="text"
                      value={settingsDraft.signPlace}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, signPlace: e.target.value })
                      }
                      className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">প্রাপকের নাম</label>
                    <input
                      type="text"
                      value={settingsDraft.rcptName}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, rcptName: e.target.value })
                      }
                      className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-1">প্রাপকের পদবী ও ঠিকানা</label>
                    <input
                      type="text"
                      value={settingsDraft.rcptDesig}
                      onChange={(e) =>
                        setSettingsDraft({ ...settingsDraft, rcptDesig: e.target.value })
                      }
                      className="w-full min-h-[38px] rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveOfficeSettings}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-4 py-2 font-bold text-white cursor-pointer"
                  >
                    <Save className="h-4 w-4" />
                    <span>অফিস তথ্য সেভ করুন</span>
                  </button>
                </div>
              </div>

              {/* Procurement Prices Per Fiscal Year (Strict Settings Only) */}
              <div className="rounded-2xl border border-amber-200 bg-amber-50/30 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Wheat className="h-4 w-4 text-amber-700" />
                      <span>ধান ও চালের সংগ্রহের দর (প্রতি মে.টন)</span>
                    </h3>
                  </div>
                  <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-2.5 py-1">
                    <span className="font-bold">অর্থবছর:</span>
                    <select
                      value={ratesFy}
                      onChange={(e) => setRatesFy(e.target.value)}
                      className="font-bold text-[#E2136E] bg-transparent outline-none"
                    >
                      {availableFys.map((f) => (
                        <option key={f} value={f}>
                          {toBnDigits(f)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {(
                    [
                      ['bd', 'বোরো ধান সংগ্রহ দর (৳/মে.টন)'],
                      ['ad', 'আমন ধান সংগ্রহ দর (৳/মে.টন)'],
                      ['bc', 'বোরো চাল সংগ্রহ দর (৳/মে.টন)'],
                      ['ac', 'আমন চাল সংগ্রহ দর (৳/মে.টন)'],
                    ] as const
                  ).map(([k, lbl]) => (
                    <div key={k}>
                      <label className="block font-bold text-slate-700 mb-1">{lbl}</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={ratesDraft[k] ? String(ratesDraft[k]) : ''}
                        onChange={(e) =>
                          setRatesDraft({ ...ratesDraft, [k]: accNum(e.target.value) })
                        }
                        placeholder="যেমন: 34000"
                        className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-right font-bold tabular-nums"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleSaveRates}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 px-4 py-2 font-bold text-white cursor-pointer"
                  >
                    <Save className="h-4 w-4" />
                    <span>{toBnDigits(ratesFy)} অর্থবছরের দর সেভ করুন</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 6B. Full Report Content Editor (Strict Settings Only) */}
          {settingsSub === 'settings-reports' && (
            <div className="space-y-4">
              <div className="no-print flex flex-wrap gap-2">
                {(
                  [
                    { key: 'rep', label: 'পুনর্ভরণ রিপোর্ট এডিট', icon: Wheat },
                    { key: 'mexp', label: 'মাসিক প্রকৃত ব্যয় এডিট', icon: FileText },
                    { key: 'surr', label: 'সমর্পণ মন্তব্য এডিট', icon: Calculator },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = settingsReportKey === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setSettingsReportKey(item.key)}
                      className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
                        active
                          ? 'border-[#E2136E] bg-rose-50 text-[#E2136E]'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {settingsReportKey === 'rep' && (
                <ReimbursementReportView
                  db={db}
                  fy={normFy}
                  allowContentEdit
                  onSaveNotesPrefix={onSaveNotesPrefix}
                  onNotify={notify}
                />
              )}
              {settingsReportKey === 'mexp' && (
                <MexpView
                  db={db}
                  fy={normFy}
                  allowContentEdit
                  onSaveMexpMonth={onSaveMexpMonth}
                  onNotify={notify}
                />
              )}
              {settingsReportKey === 'surr' && (
                <SurrenderView
                  db={db}
                  fy={normFy}
                  allowContentEdit
                  onSaveNotesPrefix={onSaveNotesPrefix}
                  onNotify={notify}
                />
              )}
            </div>
          )}

          {/* 6C. VAT & Tax Master Settings */}
          {settingsSub === 'settings-tax' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
              <div>
                <h3 className="text-sm font-bold text-slate-900">মূসক ও আয়কর (মাস্টার সেটিংস)</h3>
              </div>

              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/30 p-3">
                <label className="font-bold text-slate-700">
                  সব খাতে একসাথে — আয়কর %
                  <input
                    type="text"
                    inputMode="decimal"
                    value={bulkTax}
                    onChange={(e) => setBulkTax(e.target.value)}
                    className="ml-1.5 w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-bold"
                  />
                </label>
                <label className="font-bold text-slate-700">
                  মূসক %
                  <input
                    type="text"
                    inputMode="decimal"
                    value={bulkVat}
                    onChange={(e) => setBulkVat(e.target.value)}
                    className="ml-1.5 w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-bold"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleBulkFillTax}
                  className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 font-bold text-slate-700 cursor-pointer"
                >
                  সব খাতে বসান
                </button>
                <div className="ml-auto">
                  <button
                    type="button"
                    onClick={handleSaveTaxRates}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-4 py-1.5 font-bold text-white cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>সব হার সেভ করুন</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                      <th className="py-2 px-3 text-left font-bold">অর্থনৈতিক কোড</th>
                      <th className="py-2 px-3 text-left font-bold">খাতের নাম</th>
                      <th className="py-2 px-3 text-center font-bold">আয়কর (%) ১১১১১০১</th>
                      <th className="py-2 px-3 text-center font-bold">মূসক (%) ১১৪১১০১</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {accounts.sectors.map((s) => {
                      const entry = taxDraft[s.code] || { tax: '', vat: '' };
                      return (
                        <tr key={s.code}>
                          <td className="py-1.5 px-3 font-bold">{toBnDigits(s.code)}</td>
                          <td className="py-1.5 px-3">{s.name}</td>
                          <td className="py-1.5 px-3 text-center">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={entry.tax}
                              onChange={(e) =>
                                setTaxDraft((prev) => ({
                                  ...prev,
                                  [s.code]: { ...entry, tax: e.target.value },
                                }))
                              }
                              className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-center font-bold"
                            />
                          </td>
                          <td className="py-1.5 px-3 text-center">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={entry.vat}
                              onChange={(e) =>
                                setTaxDraft((prev) => ({
                                  ...prev,
                                  [s.code]: { ...entry, vat: e.target.value },
                                }))
                              }
                              className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-center font-bold"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6D. Economic Sectors Master */}
          {settingsSub === 'settings-sectors' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-2xl border border-rose-200 bg-rose-50/25 p-4 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">নতুন অর্থনৈতিক খাত যোগ করুন</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">অর্থনৈতিক কোড</label>
                    <input
                      type="text"
                      value={newSecCode}
                      onChange={(e) => setNewSecCode(e.target.value)}
                      placeholder="যেমন: 3258101"
                      className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">খাতের নাম</label>
                    <input
                      type="text"
                      value={newSecName}
                      onChange={(e) => setNewSecName(e.target.value)}
                      placeholder="যেমন: মেরামত ও সংরক্ষণ"
                      className="w-full min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 py-1.5"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const res = onAddSector(newSecCode, newSecName);
                      if (res.ok) {
                        setNewSecCode('');
                        setNewSecName('');
                      }
                      handleActionResult(res);
                    }}
                    className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-4 py-2 font-bold text-white cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    <span>খাত যোগ করুন</span>
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
                <div className="font-bold text-slate-900">
                  মোট অর্থনৈতিক খাত: {toBnDigits(accounts.sectors.length)}টি
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                        <th className="py-2 px-3 text-left font-bold">কোড</th>
                        <th className="py-2 px-3 text-left font-bold">খাতের নাম</th>
                        <th className="py-2 px-3 text-right font-bold">মুছুন</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {accounts.sectors.map((s) => (
                        <tr key={s.code}>
                          <td className="py-2 px-3 font-bold text-[#E2136E]">
                            {toBnDigits(s.code)}
                          </td>
                          <td className="py-2 px-3">{s.name}</td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleActionResult(onDeleteSector(s.code))}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 6E. Old Google Sheet Migration & Main Sheet Separate Tabs */}
          {settingsSub === 'settings-import' && (
            <div className="space-y-4 text-xs">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <CloudDownload className="h-4 w-4 text-[#E2136E]" />
                      <span>পুরোনো হিসাব ও অর্থ Google Sheet থেকে ডেটা ইমপোর্ট</span>
                    </h3>
                  </div>
                  {googleUser?.email && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-900">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{googleUser.email}</span>
                    </span>
                  )}
                </div>

                {!hasGoogleToken && onGoogleSignIn && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-amber-950 font-semibold flex items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" />
                      <span>
                        প্রাইভেট/শেয়ারকৃত Google Sheet অটো-স্ক্যান করতে প্রথমে Google সাইন-ইন করুন।
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onGoogleSignIn()}
                      className="rounded-xl bg-[#E2136E] hover:bg-[#B80D58] text-white px-3.5 py-1.5 font-bold cursor-pointer"
                    >
                      Google সাইন-ইন
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isScanningDrive}
                    onClick={() => void handleScanDrive()}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 hover:bg-sky-100 px-4 py-2 font-bold text-sky-950 cursor-pointer disabled:opacity-60"
                  >
                    <FolderSearch className="h-4 w-4" />
                    <span>
                      {isScanningDrive
                        ? 'Google Drive খোঁজা হচ্ছে...'
                        : 'ড্রাইভ থেকে পুরোনো অর্থ শিট খুঁজুন'}
                    </span>
                  </button>
                </div>

                {driveCandidates && driveCandidates.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="font-bold text-slate-700">
                      Google Drive-এ পাওয়া শিট ({toBnDigits(driveCandidates.length)}টি):
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {driveCandidates.map((cand) => (
                        <div
                          key={cand.file.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate">{cand.file.name}</div>
                            <div className="text-[10.5px] text-slate-500">
                              ID: {cand.file.id.slice(0, 18)}...
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isImportingSheet}
                            onClick={() => void handleImportSheet(cand.file.id)}
                            className="shrink-0 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3 py-1.5 font-bold text-white cursor-pointer disabled:opacity-60"
                          >
                            {isImportingSheet ? 'আনা হচ্ছে...' : 'ইমপোর্ট করুন'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border-t border-slate-200 pt-3 space-y-2">
                  <label className="block font-bold text-slate-700">
                    পুরোনো Google Sheet-এর লিংক বা Spreadsheet ID:
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={manualSheetUrl}
                      onChange={(e) => setManualSheetUrl(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className="flex-1 min-w-[220px] min-h-[38px] rounded-xl border border-slate-300 px-3 py-1.5"
                    />
                    <button
                      type="button"
                      disabled={isImportingSheet}
                      onClick={() => void handleImportSheet(manualSheetUrl)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-4 py-2 font-bold text-white cursor-pointer disabled:opacity-60"
                    >
                      <CloudDownload className="h-4 w-4" />
                      <span>{isImportingSheet ? 'ইমপোর্ট হচ্ছে...' : 'ডেটা আনুন'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Push to Main App Google Sheet Separate Tabs */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-emerald-950 flex items-center gap-1.5">
                      <CloudUpload className="h-4 w-4 text-emerald-700" />
                      <span>মূল Google Sheet-এ অর্থ শাখার ১০টি আলাদা ট্যাবে সংরক্ষণ</span>
                    </h4>
                    <p className="text-[11px] text-emerald-900/80 mt-0.5 tabular-nums">
                      রেজিস্টার-১ ({toBnDigits(accounts.reg1.length)}), বিল (
                      {toBnDigits(accounts.bills.length)}), বেতন ছক ({toBnDigits(accounts.salary.length)}), বেতন মাস্টার (
                      {toBnDigits(accounts.payMaster.length)}), ছক-খ ({toBnDigits(accounts.kha.length)}), মাসিক ব্যয় (
                      {toBnDigits(accounts.mexp.length)} মাস)।
                    </p>
                  </div>
                  {onPushToSheet && (
                    <button
                      type="button"
                      disabled={isSyncingSheets}
                      onClick={() => void onPushToSheet().then(handleActionResult)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 font-bold text-white cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`h-4 w-4 ${isSyncingSheets ? 'animate-spin' : ''}`}
                      />
                      <span>এখনই মূল Google Sheet-এ সেভ করুন</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
