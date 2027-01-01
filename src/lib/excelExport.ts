import ExcelJS from 'exceljs';
import {
  buildSupplierOptions,
  computePurchasedQtyMap,
  computeRenumberedInventory,
  formatAddressLine,
  sortSalesByInvoice,
} from './formatters';
import {
  CUSTOMER_SEGMENTS,
  CUSTOMER_STATUSES,
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_METHODS,
  EXPENSE_STATUSES,
  INVENTORY_CATEGORIES,
  OPERATING_STATUSES,
  PAY_FREQUENCIES,
  PRODUCE_UNITS,
  PURCHASE_STATUSES,
  SALE_CATEGORIES,
  SALE_PAYMENT_METHODS,
  SALE_STATUSES,
  STAFF_DEPARTMENTS,
  STAFF_STATUSES,
  SUPPLIER_STATUSES,
} from './validation';
import {
  DEFAULT_LOCATION,
  DEFAULT_PHONE,
  DEFAULT_TAGLINE,
  DEFAULT_WELCOME_MESSAGE,
  formatFullDate,
  getTimeGreeting,
} from './authBranding';
import {
  FRM_SIGNIN_SNIPPET,
  getVBACodeBundle,
  THISWORKBOOK_SNIPPET,
} from './vbaMacros';
import {
  computeFinancialYearReport,
  eastAfricaISODate,
  eastAfricaYear,
  YEAR_CLOSE_MONTH_LABELS,
} from './yearClose';
import type { CurrencyCode, WorkbookData } from '../types/workbook';

const GREEN_DARK = 'FF14532D';
const GREEN_MID = 'FF166534';
const GREEN_LIGHT = 'FFECFDF5';
const GOLD = 'FFD4A017';
const NAVY = 'FF14532D';
const TEAL = 'FF166534';
const TEAL_LIGHT = 'FFECFDF5';
const SLATE_BG = 'FFF4F6F4';
const HEADER_SUB = 'FFE2E8E2';
const BORDER_COLOR = 'FFCBD5CC';
const MUTED_TEXT = 'FF475569';
const WHITE = 'FFFFFFFF';

function currencyFormat(currency: CurrencyCode): string {
  switch (currency) {
    case 'UGX':
      return '"UGX "#,##0';
    case 'USD':
    case 'CAD':
    case 'AUD':
      return '"$"#,##0.00';
    case 'EUR':
      return '"€"#,##0.00';
    case 'GBP':
      return '"£"#,##0.00';
    default:
      return `"${currency} "#,##0.00`;
  }
}

const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: BORDER_COLOR } },
  left: { style: 'thin', color: { argb: BORDER_COLOR } },
  bottom: { style: 'thin', color: { argb: BORDER_COLOR } },
  right: { style: 'thin', color: { argb: BORDER_COLOR } },
};

function colLetterToIndex(col: string): number {
  let num = 0;
  for (let i = 0; i < col.length; i += 1) {
    num = num * 26 + (col.charCodeAt(i) - 64);
  }
  return num;
}

function indexToColLetter(idx: number): string {
  let n = idx;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

interface TitleBannerFormAction {
  label: string;
  macroName: string;
  targetRef: string;
  spanCols?: number;
}

interface DashboardMiniKpi {
  startCol: string;
  endCol: string;
  label: string;
  formula: string;
  numFmt: string;
  highlight?: boolean;
}

function styleTitleBanner(
  ws: ExcelJS.Worksheet,
  lastColLetter: string,
  title: string,
  businessName: string,
  subtitle: string,
  includeBackLink = true,
  formAction?: TitleBannerFormAction,
  miniKpis?: DashboardMiniKpi[],
  dashboardSummaryFormula?: string
) {
  const lastColIdx = colLetterToIndex(lastColLetter);

  if (miniKpis && miniKpis.length > 0 && lastColIdx >= 6) {
    // Wide sheets: Frozen Live Dashboard Bar across Rows 1-2
    ws.mergeCells('A1:B1');
    const back = ws.getCell('A1');
    back.value = { text: '← Dashboard', hyperlink: "#'Dashboard'!A1" };
    back.font = {
      name: 'Calibri',
      size: 9,
      bold: true,
      color: { argb: 'FFF3D266' },
      underline: true,
    };
    back.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_DARK } };
    back.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    ws.mergeCells('A2:B2');
    const titleCell = ws.getCell('A2');
    titleCell.value = title;
    titleCell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: WHITE } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_DARK } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true };

    miniKpis.forEach((k) => {
      const sIdx = colLetterToIndex(k.startCol);
      const eIdx = colLetterToIndex(k.endCol);
      if (eIdx > sIdx) {
        ws.mergeCells(`${k.startCol}1:${k.endCol}1`);
        ws.mergeCells(`${k.startCol}2:${k.endCol}2`);
      }
      const bg = k.highlight ? GREEN_MID : 'FF104022';
      const lbl = ws.getCell(`${k.startCol}1`);
      lbl.value = k.label.toUpperCase();
      lbl.font = {
        name: 'Calibri',
        size: 8,
        bold: true,
        color: { argb: k.highlight ? 'FFF3D266' : 'FFA7F3D0' },
      };
      lbl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      lbl.alignment = { vertical: 'middle', horizontal: 'center' };

      const val = ws.getCell(`${k.startCol}2`);
      val.value = { formula: k.formula };
      val.numFmt = k.numFmt;
      val.font = {
        name: 'Calibri',
        size: 11,
        bold: true,
        color: { argb: k.highlight ? 'FFF3D266' : WHITE },
      };
      val.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      val.alignment = { vertical: 'middle', horizontal: 'center' };

      for (let c = sIdx; c <= eIdx; c += 1) {
        ws.getCell(1, c).border = {
          left: { style: 'thin', color: { argb: GREEN_MID } },
        };
        ws.getCell(2, c).border = {
          left: { style: 'thin', color: { argb: GREEN_MID } },
          bottom: { style: 'thick', color: { argb: GOLD } },
        };
      }
    });

    ws.getCell(2, 1).border = { bottom: { style: 'thick', color: { argb: GOLD } } };
    ws.getCell(2, 2).border = { bottom: { style: 'thick', color: { argb: GOLD } } };
    ws.getRow(1).height = 19;
    ws.getRow(2).height = 29;
  } else if (dashboardSummaryFormula && lastColIdx >= 2) {
    // Narrow sheets (Profile, Settings, AuditLog, VBA Macros): Live Dashboard ticker formula in Row 1
    const back = ws.getCell('A1');
    back.value = { text: '← Back to Dashboard', hyperlink: "#'Dashboard'!A1" };
    back.font = {
      name: 'Calibri',
      size: 9,
      bold: true,
      color: { argb: 'FFF3D266' },
      underline: true,
    };
    back.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_DARK } };
    back.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    if (lastColIdx > 2) {
      ws.mergeCells(`B1:${lastColLetter}1`);
    }
    const ticker = ws.getCell('B1');
    ticker.value = { formula: dashboardSummaryFormula };
    ticker.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFECFDF5' } };
    ticker.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF104022' } };
    ticker.alignment = { vertical: 'middle', horizontal: 'right', indent: 1, wrapText: true };
    ws.getRow(1).height = 24;

    ws.mergeCells(`A2:${lastColLetter}2`);
    const titleCell = ws.getCell('A2');
    titleCell.value = `${businessName}  —  ${title}`;
    titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: WHITE } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_DARK } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    titleCell.border = { bottom: { style: 'thick', color: { argb: GOLD } } };
    ws.getRow(2).height = 32;
  } else {
    ws.mergeCells(`A1:${lastColLetter}1`);
    const top = ws.getCell('A1');
    top.value = includeBackLink
      ? { text: '← Back to Dashboard', hyperlink: "#'Dashboard'!A1" }
      : title;
    top.font = {
      name: 'Calibri',
      size: includeBackLink ? 10 : 12,
      bold: true,
      color: { argb: includeBackLink ? 'FFF3D266' : WHITE },
      underline: includeBackLink,
    };
    top.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_DARK } };
    top.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(1).height = 24;

    ws.mergeCells(`A2:${lastColLetter}2`);
    const titleCell = ws.getCell('A2');
    titleCell.value = `${businessName}  —  ${title}`;
    titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: WHITE } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_DARK } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    titleCell.border = { bottom: { style: 'thick', color: { argb: GOLD } } };
    ws.getRow(2).height = 34;
  }

  if (formAction && lastColIdx >= 3) {
    const span = Math.min(Math.max(formAction.spanCols ?? (lastColIdx >= 6 ? 2 : 1), 1), lastColIdx - 1);
    const btnStartIdx = lastColIdx - span + 1;
    const subEndCol = indexToColLetter(btnStartIdx - 1);
    const btnStartCol = indexToColLetter(btnStartIdx);

    ws.mergeCells(`A3:${subEndCol}3`);
    const subCell = ws.getCell('A3');
    subCell.value = subtitle;
    subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: MUTED_TEXT } };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_BG } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true };

    if (span > 1) {
      ws.mergeCells(`${btnStartCol}3:${lastColLetter}3`);
    }
    const btnCell = ws.getCell(`${btnStartCol}3`);
    btnCell.value = {
      text: formAction.label,
      hyperlink: formAction.targetRef,
      tooltip: `Jump to next entry row — in .xlsm assign macro ${formAction.macroName} to launch the Data Entry Form popup`,
    };
    btnCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: WHITE } };
    btnCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_MID } };
    btnCell.alignment = { vertical: 'middle', horizontal: 'center' };
    for (let c = btnStartIdx; c <= lastColIdx; c += 1) {
      ws.getCell(3, c).border = {
        top: { style: 'thin', color: { argb: GOLD } },
        bottom: { style: 'thin', color: { argb: GOLD } },
        left: c === btnStartIdx ? { style: 'medium', color: { argb: GOLD } } : undefined,
        right: c === lastColIdx ? { style: 'medium', color: { argb: GOLD } } : undefined,
      };
    }
    ws.getRow(3).height = 25;
  } else {
    ws.mergeCells(`A3:${lastColLetter}3`);
    const subCell = ws.getCell('A3');
    subCell.value = subtitle;
    subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: MUTED_TEXT } };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_BG } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(3).height = 20;
  }
}

function styleTableHeader(ws: ExcelJS.Worksheet, rowIdx: number, headers: string[], widths: number[]) {
  const row = ws.getRow(rowIdx);
  headers.forEach((h, idx) => {
    const colNum = idx + 1;
    ws.getColumn(colNum).width = widths[idx] ?? 16;
    const cell = row.getCell(colNum);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: WHITE } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = thinBorder;
  });
  row.height = 26;
}

function escFormulaStr(s: string): string {
  return s.replace(/"/g, '""');
}

function addListValidation(ws: ExcelJS.Worksheet, colLetter: string, startRow: number, endRow: number, values: string[]) {
  const formula = `"${values.join(',')}"`;
  for (let r = startRow; r <= endRow; r += 1) {
    ws.getCell(`${colLetter}${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [formula],
    };
  }
}

function addRangeValidation(
  ws: ExcelJS.Worksheet,
  colLetter: string,
  startRow: number,
  endRow: number,
  rangeFormula: string,
  allowFreeText = true
) {
  for (let r = startRow; r <= endRow; r += 1) {
    ws.getCell(`${colLetter}${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      showErrorMessage: !allowFreeText,
      formulae: [rangeFormula],
    };
  }
}

function safeFilename(businessName: string): string {
  const slug = businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'business'}-workbook.xlsx`;
}

export async function generateAndDownloadExcelWorkbook(
  data: WorkbookData,
  welcomeMessage: string = DEFAULT_WELCOME_MESSAGE,
  selectedYear?: string
): Promise<string> {
  const {
    profile,
    sales,
    purchases,
    expenses,
    inventory,
    customers,
    suppliers = [],
    staff,
    posReceipts = [],
    posAccounts = [],
    posUsers = [],
    customerCredits = [],
  } = data;
  const businessName = profile?.businessName || 'Ethan Grain & Produce Store';
  const currency = profile?.currency || 'UGX';
  const curFmt = currencyFormat(currency);
  const fullAddress = formatAddressLine({
    streetAddress: profile?.streetAddress,
    city: profile?.city,
    stateRegion: profile?.stateRegion,
    postalCode: profile?.postalCode,
    country: profile?.country,
  });

  const wb = new ExcelJS.Workbook();
  wb.creator = businessName;
  wb.created = new Date();
  wb.modified = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };
  wb.views = [
    {
      x: 0,
      y: 0,
      width: 16000,
      height: 10000,
      firstSheet: 0,
      activeTab: 0,
      visibility: 'visible',
    },
  ];

  const resolvedLocation = fullAddress || DEFAULT_LOCATION;
  const resolvedWelcome = welcomeMessage || DEFAULT_WELCOME_MESSAGE;
  const greetingText = getTimeGreeting();

  const {
    ordered: orderedInventory,
    skuById: invSkuById,
    skuByOldSku: invSkuByOldSku,
  } = computeRenumberedInventory(inventory, 'GRN-', 101, 3);

  const supplierOptions = buildSupplierOptions(suppliers, purchases, orderedInventory);
  const supplierByKey = new Map(
    suppliers.map((s) => [s.name.trim().toLowerCase(), s])
  );
  const supplierRows = supplierOptions.map((opt, idx) => {
    const dir = supplierByKey.get(opt.name.trim().toLowerCase());
    return {
      code: dir?.code || `SUP-${String(idx + 1).padStart(3, '0')}`,
      name: dir?.name || opt.name,
      contactPerson: dir?.contactPerson || '',
      phone: dir?.phone || '',
      email: dir?.email || '',
      location: dir?.location || '',
      category: dir?.category || '',
      status: dir?.status || 'Active',
      notes: dir?.notes || (dir ? '' : 'Auto-listed from Stock Purchases / Inventory'),
    };
  });

  const orderedSales = sortSalesByInvoice(sales, 'RCP-');
  const blankBufferRows = 15;
  const maxSaleRow = Math.max(5 + orderedSales.length + blankBufferRows, 25);
  const maxPurRow = Math.max(5 + purchases.length + blankBufferRows, 25);
  const maxExpRow = Math.max(5 + expenses.length + blankBufferRows, 25);
  const maxInvRow = Math.max(5 + orderedInventory.length + blankBufferRows, 25);
  const maxCustRow = Math.max(5 + customers.length + blankBufferRows, 25);
  const maxSupRow = Math.max(5 + supplierRows.length + blankBufferRows, 25);
  const maxStaffRow = Math.max(5 + staff.length + blankBufferRows, 20);
  const maxPosRow = Math.max(5 + posReceipts.length + blankBufferRows, 25);
  const maxAcctRow = Math.max(5 + posAccounts.length + blankBufferRows, 25);
  const maxCredRow = Math.max(5 + customerCredits.length + blankBufferRows, 25);
  const seededUserCount = posUsers.length > 0 ? posUsers.length : 4;
  const maxUsersRow = Math.max(5 + seededUserCount + 12, 20);

  // Create sheets in workbook order (Login opens first!)
  const wsLogin = wb.addWorksheet('Login', {
    properties: { tabColor: { argb: GOLD } },
    views: [{ showGridLines: false }],
  });
  const wsDash = wb.addWorksheet('Dashboard', {
    properties: { tabColor: { argb: TEAL } },
    views: [{ showGridLines: false }],
  });
  const wsSales = wb.addWorksheet('Sales', {
    properties: { tabColor: { argb: NAVY } },
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const wsPurchases = wb.addWorksheet('Stock Purchases', {
    properties: { tabColor: { argb: GOLD } },
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const wsExpenses = wb.addWorksheet('Expenses', {
    properties: { tabColor: { argb: 'FF475569' } },
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const wsInventory = wb.addWorksheet('Inventory', {
    properties: { tabColor: { argb: 'FF0D9488' } },
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const wsCustomers = wb.addWorksheet('Customers', {
    properties: { tabColor: { argb: 'FF1E293B' } },
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const wsSuppliers = wb.addWorksheet('Suppliers', {
    properties: { tabColor: { argb: 'FF0F766E' } },
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const wsStaff = wb.addWorksheet('Team & Payroll', {
    properties: { tabColor: { argb: 'FF334155' } },
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const wsProfile = wb.addWorksheet('Business Profile', {
    properties: { tabColor: { argb: GREEN_MID } },
    views: [{ showGridLines: false, state: 'frozen', ySplit: 4 }],
  });
  const wsSettings = wb.addWorksheet('Settings', {
    properties: { tabColor: { argb: GOLD } },
    views: [{ showGridLines: false, state: 'frozen', ySplit: 4 }],
  });
  const wsAudit = wb.addWorksheet('AuditLog', {
    properties: { tabColor: { argb: 'FF475569' } },
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const wsMacros = wb.addWorksheet('VBA Macros', {
    properties: { tabColor: { argb: GREEN_DARK } },
    views: [{ showGridLines: false, state: 'frozen', ySplit: 4 }],
  });
  const wsPosEfris = wb.addWorksheet('POS & EFRIS', {
    properties: { tabColor: { argb: GREEN_MID } },
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const wsPosAccounts = wb.addWorksheet('Accounts & Till', {
    properties: { tabColor: { argb: TEAL } },
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const wsCredit = wb.addWorksheet('Credit & Debtors', {
    properties: { tabColor: { argb: GOLD } },
    views: [{ state: 'frozen', ySplit: 4 }],
  });
  const wsUsers = wb.addWorksheet('Users', {
    properties: { tabColor: { argb: GREEN_DARK } },
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  const dashboardSummaryFormula = `"REV: ${currency} "&TEXT('Dashboard'!C15,"#,##0")&"   |   EXP: ${currency} "&TEXT('Dashboard'!E15,"#,##0")&"   |   PROFIT: ${currency} "&TEXT('Dashboard'!F15,"#,##0")&"   |   STOCK: ${currency} "&TEXT('Dashboard'!C18,"#,##0")&"   |   LOW/OUT: "&'Dashboard'!D18`;

  // -------------------------------------------------------------------------
  // 00. LOGIN PAGE SHEET (Mirrors the attached 2-column green & gold portal)
  // -------------------------------------------------------------------------
  const resolvedPhone = profile?.phone?.trim() || DEFAULT_PHONE;
  const resolvedSystem = profile?.tagline?.trim() || DEFAULT_TAGLINE;
  const fullDateLabel = formatFullDate();
  const currentYear = new Date().getFullYear();

  // Columns A..K (A = left margin, B..F = left green panel, G..K = right white panel, L = right margin)
  const loginColWidths = [3, 4, 24, 2, 24, 4, 4, 24, 2, 24, 4, 3];
  loginColWidths.forEach((w, idx) => {
    wsLogin.getColumn(idx + 1).width = w;
  });

  const PANEL_GREEN = 'FF184C35';
  const PANEL_GREEN_BTN = 'FF1F6E48';
  const GOLD_BAR = 'FFD49B1A';
  const GOLD_LABEL = 'FFD4A92A';
  const AMBER_STATUS = 'FFB5780C';
  const MINT_SOFT = 'FFEEF5F1';
  const BORDER_SLATE = 'FFCBD5E1';
  const PAGE_BG = 'FFFAFBF9';

  // Soft white page background A1:L35
  for (let r = 1; r <= 35; r += 1) {
    for (let c = 1; c <= 12; c += 1) {
      wsLogin.getCell(r, c).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: PAGE_BG },
      };
    }
  }
  wsLogin.getRow(1).height = 12;

  // Top gold accent bar (B2:K2)
  for (let c = 2; c <= 11; c += 1) {
    wsLogin.getCell(2, c).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: GOLD_BAR },
    };
  }
  wsLogin.getRow(2).height = 6;

  // Paint Left Green Panel (B3:F18) & Right White Panel (G3:K18)
  for (let r = 3; r <= 18; r += 1) {
    for (let c = 2; c <= 6; c += 1) {
      wsLogin.getCell(r, c).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: PANEL_GREEN },
      };
    }
    for (let c = 7; c <= 11; c += 1) {
      wsLogin.getCell(r, c).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: WHITE },
      };
    }
  }

  // ---- LEFT PANEL CONTENT ----
  wsLogin.getRow(3).height = 14;

  wsLogin.mergeCells('C4:E4');
  const welcomeToLbl = wsLogin.getCell('C4');
  welcomeToLbl.value = 'WELCOME TO';
  welcomeToLbl.font = { name: 'Calibri', size: 10, bold: true, color: { argb: GOLD_LABEL } };
  welcomeToLbl.alignment = { vertical: 'middle', horizontal: 'left' };
  wsLogin.getRow(4).height = 20;

  wsLogin.mergeCells('C5:E6');
  const bizTitleCell = wsLogin.getCell('C5');
  bizTitleCell.value = { formula: "'Settings'!B5", result: businessName };
  bizTitleCell.font = { name: 'Calibri', size: 22, bold: true, color: { argb: WHITE } };
  bizTitleCell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  wsLogin.getRow(5).height = 28;
  wsLogin.getRow(6).height = 28;

  wsLogin.mergeCells('C7:E7');
  const locHeading = wsLogin.getCell('C7');
  locHeading.value = 'LOCATION';
  locHeading.font = { name: 'Calibri', size: 9, bold: true, color: { argb: GOLD_LABEL } };
  locHeading.alignment = { vertical: 'bottom', horizontal: 'left' };
  wsLogin.getRow(7).height = 18;

  wsLogin.mergeCells('C8:E8');
  const locVal = wsLogin.getCell('C8');
  locVal.value = { formula: "'Settings'!B6", result: resolvedLocation };
  locVal.font = { name: 'Calibri', size: 11, bold: true, color: { argb: WHITE } };
  locVal.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
  wsLogin.getRow(8).height = 24;

  wsLogin.mergeCells('C9:E9');
  const contactHeading = wsLogin.getCell('C9');
  contactHeading.value = 'CONTACT';
  contactHeading.font = { name: 'Calibri', size: 9, bold: true, color: { argb: GOLD_LABEL } };
  contactHeading.alignment = { vertical: 'bottom', horizontal: 'left' };
  wsLogin.getRow(9).height = 22;

  wsLogin.mergeCells('C10:E10');
  const contactVal = wsLogin.getCell('C10');
  contactVal.value = { formula: "'Settings'!B15", result: resolvedPhone };
  contactVal.font = { name: 'Calibri', size: 11, bold: true, color: { argb: WHITE } };
  contactVal.alignment = { vertical: 'top', horizontal: 'left' };
  wsLogin.getRow(10).height = 24;

  wsLogin.mergeCells('C11:E11');
  const sysHeading = wsLogin.getCell('C11');
  sysHeading.value = 'SYSTEM';
  sysHeading.font = { name: 'Calibri', size: 9, bold: true, color: { argb: GOLD_LABEL } };
  sysHeading.alignment = { vertical: 'bottom', horizontal: 'left' };
  wsLogin.getRow(11).height = 16;

  wsLogin.mergeCells('C12:E12');
  const sysVal = wsLogin.getCell('C12');
  sysVal.value = { formula: "'Settings'!B16", result: resolvedSystem };
  sysVal.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFD1FAE5' } };
  sysVal.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
  wsLogin.getRow(12).height = 26;

  const leftBullets = [
    '•  Sales, purchases & stock control',
    '•  POS, EFRIS & mobile money wallets',
    '•  Credit, debtors & supplier tracking',
    '•  Role-based, audited access control',
  ];
  leftBullets.forEach((txt, i) => {
    const rr = 13 + i;
    wsLogin.mergeCells(`C${rr}:E${rr}`);
    const bCell = wsLogin.getCell(`C${rr}`);
    bCell.value = txt;
    bCell.font = { name: 'Calibri', size: 10, color: { argb: 'FFECFDF5' } };
    bCell.alignment = { vertical: 'middle', horizontal: 'left' };
    wsLogin.getRow(rr).height = rr % 2 === 0 ? 26 : 19;
  });

  wsLogin.mergeCells('C17:E17');
  const dateCell = wsLogin.getCell('C17');
  dateCell.value = {
    formula: 'TEXT(TODAY(),"dddd, d mmmm yyyy")',
    result: fullDateLabel,
  };
  dateCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FFD1FAE5' } };
  dateCell.alignment = { vertical: 'bottom', horizontal: 'left' };
  wsLogin.getRow(17).height = 20;

  wsLogin.mergeCells('C18:E18');
  const rolesHint = wsLogin.getCell('C18');
  rolesHint.value = 'Profiles: Admin · Manager · Cashier · Accountant · Viewer';
  rolesHint.font = { name: 'Calibri', size: 8.5, color: { argb: GOLD_LABEL } };
  rolesHint.alignment = { vertical: 'middle', horizontal: 'left' };
  wsLogin.getRow(18).height = 20;

  // ---- RIGHT PANEL CONTENT ----
  wsLogin.mergeCells('H4:J4');
  const rGreeting = wsLogin.getCell('H4');
  rGreeting.value = {
    formula: 'UPPER(IF(HOUR(NOW())<12,"Good morning",IF(HOUR(NOW())<17,"Good afternoon","Good evening")))',
    result: greetingText.toUpperCase(),
  };
  rGreeting.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1D6B48' } };
  rGreeting.alignment = { vertical: 'middle', horizontal: 'left' };

  wsLogin.mergeCells('H5:J5');
  const rTitle = wsLogin.getCell('H5');
  rTitle.value = 'Welcome back';
  rTitle.font = { name: 'Calibri', size: 22, bold: true, color: { argb: PANEL_GREEN } };
  rTitle.alignment = { vertical: 'middle', horizontal: 'left' };

  wsLogin.mergeCells('H6:J6');
  const rDesc = wsLogin.getCell('H6');
  rDesc.value = {
    formula: `"Sign in to unlock sheets permitted for your role at "&'Settings'!B5&"."`,
    result: `Sign in to unlock sheets permitted for your role at ${businessName}.`,
  };
  rDesc.font = { name: 'Calibri', size: 10, color: { argb: MUTED_TEXT } };
  rDesc.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

  wsLogin.mergeCells('H7:J7');
  const howHeading = wsLogin.getCell('H7');
  howHeading.value = 'USER ACCESS PORTAL';
  howHeading.font = { name: 'Calibri', size: 9, bold: true, color: { argb: GOLD_BAR } };
  howHeading.alignment = { vertical: 'bottom', horizontal: 'left' };

  wsLogin.mergeCells('H8:J8');
  const stepSummary = wsLogin.getCell('H8');
  stepSummary.value = '① Enable macros   ② Click SIGN IN below   ③ Enter your username & password';
  stepSummary.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF1E293B' } };
  stepSummary.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

  // Big Green SIGN IN Button with Gold Border (H9:J10)
  wsLogin.mergeCells('H9:J10');
  const signInBtn = wsLogin.getCell('H9');
  signInBtn.value = {
    text: '🔐  SIGN IN',
    hyperlink: "#'Dashboard'!A1",
    tooltip: 'Opens branded frmSignIn login window (assign macro SignInFromSheet in .xlsm)',
  };
  signInBtn.font = { name: 'Calibri', size: 14, bold: true, color: { argb: WHITE } };
  signInBtn.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PANEL_GREEN_BTN } };
  signInBtn.alignment = { vertical: 'middle', horizontal: 'center' };
  const goldMed = { style: 'medium' as const, color: { argb: GOLD_BAR } };
  for (let rr = 9; rr <= 10; rr += 1) {
    for (let cc = 8; cc <= 10; cc += 1) {
      wsLogin.getCell(rr, cc).border = {
        top: rr === 9 ? goldMed : undefined,
        bottom: rr === 10 ? goldMed : undefined,
        left: cc === 8 ? goldMed : undefined,
        right: cc === 10 ? goldMed : undefined,
      };
    }
  }

  const stylePortalBtn = (
    addr: string,
    label: string,
    hyperlink: string,
    tooltip: string,
    opts?: { fg?: string; bg?: string; border?: string; underline?: boolean }
  ) => {
    const cell = wsLogin.getCell(addr);
    cell.value = { text: label, hyperlink, tooltip };
    cell.font = {
      name: 'Calibri',
      size: 10,
      bold: true,
      underline: Boolean(opts?.underline),
      color: { argb: opts?.fg || PANEL_GREEN },
    };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: opts?.bg || MINT_SOFT } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    const bColor = opts?.border || PANEL_GREEN;
    cell.border = {
      top: { style: 'thin', color: { argb: bColor } },
      left: { style: 'thin', color: { argb: bColor } },
      bottom: { style: 'thin', color: { argb: bColor } },
      right: { style: 'thin', color: { argb: bColor } },
    };
  };

  // Row 12: Change Password & Manage Users (Admin)
  stylePortalBtn(
    'H12',
    '🔑 Change Password',
    "#'Users'!A1",
    'Change your password (assign macro ChangeWorkbookPassword in .xlsm)'
  );
  stylePortalBtn(
    'J12',
    '👥 Manage Users (Admin)',
    "#'Users'!A1",
    'Admin only: add users, reset passwords, deactivate or remove profiles (assign ManageUsersFromLogin)',
    { bg: 'FFFEF9C3', border: GOLD_BAR, fg: 'FF713F12' }
  );

  // Row 14: Lock / Sign Out & Rebuild All Forms
  stylePortalBtn(
    'H14',
    '🔒 Lock / Sign Out',
    "#'Login'!B21",
    'Hide all sheets and sign out (assign macro LockAndReturnToLogin in .xlsm)'
  );
  stylePortalBtn(
    'J14',
    '🛠️ Rebuild All Forms',
    "#'VBA Macros'!A1",
    'Build frmSignIn, frmUserManager & sheet Data Entry Forms (assign BuildAllWorkbookForms in .xlsm)'
  );

  // Row 16: Need help? & EXIT
  stylePortalBtn('H16', '❓ Need help?', "#'Login'!B23", 'Jump down to Help & FAQ', {
    underline: true,
    bg: MINT_SOFT,
  });
  stylePortalBtn('J16', '✖ EXIT WORKBOOK', "#'Login'!B20", 'Save, lock & close workbook (assign ExitWorkbook macro)', {
    bg: WHITE,
    border: 'FF991B1B',
    fg: 'FF991B1B',
  });

  // Security caption beneath buttons
  wsLogin.mergeCells('H17:J18');
  const secNote = wsLogin.getCell('H17');
  secNote.value =
    '🔒 All sign-in, password, and Admin actions are recorded in AuditLog. Three failed attempts lock and close the workbook.';
  secNote.font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: MUTED_TEXT } };
  secNote.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

  // Bottom gold stripe under split card (B19:K19)
  for (let c = 2; c <= 11; c += 1) {
    wsLogin.getCell(19, c).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: GOLD_BAR },
    };
  }
  wsLogin.getRow(19).height = 6;

  // SESSION STATUS BAR (B21 stays master status cell for VBA compatibility)
  wsLogin.mergeCells('B20:E20');
  const statusLbl = wsLogin.getCell('B20');
  statusLbl.value = 'SESSION STATUS';
  statusLbl.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF475569' } };
  statusLbl.alignment = { vertical: 'bottom', horizontal: 'center' };

  wsLogin.mergeCells('F20:H20');
  const activeUserLbl = wsLogin.getCell('F20');
  activeUserLbl.value = 'ACTIVE USER';
  activeUserLbl.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF475569' } };
  activeUserLbl.alignment = { vertical: 'bottom', horizontal: 'center' };

  wsLogin.mergeCells('I20:K20');
  const activeRoleLbl = wsLogin.getCell('I20');
  activeRoleLbl.value = 'ACCESS ROLE';
  activeRoleLbl.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF475569' } };
  activeRoleLbl.alignment = { vertical: 'bottom', horizontal: 'center' };
  wsLogin.getRow(20).height = 18;

  wsLogin.mergeCells('B21:E21');
  const statusBar = wsLogin.getCell('B21');
  statusBar.value = 'Not signed in';
  statusBar.font = { name: 'Calibri', size: 11, bold: true, color: { argb: WHITE } };
  statusBar.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMBER_STATUS } };
  statusBar.alignment = { vertical: 'middle', horizontal: 'center' };
  statusBar.border = {
    top: { style: 'thick', color: { argb: PANEL_GREEN } },
    left: { style: 'thick', color: { argb: PANEL_GREEN } },
    bottom: { style: 'thick', color: { argb: PANEL_GREEN } },
    right: { style: 'thin', color: { argb: PANEL_GREEN } },
  };

  wsLogin.mergeCells('F21:H21');
  const activeUserBar = wsLogin.getCell('F21');
  activeUserBar.value = '—';
  activeUserBar.font = { name: 'Calibri', size: 11, bold: true, color: { argb: PANEL_GREEN } };
  activeUserBar.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MINT_SOFT } };
  activeUserBar.alignment = { vertical: 'middle', horizontal: 'center' };
  activeUserBar.border = {
    top: { style: 'thick', color: { argb: PANEL_GREEN } },
    left: { style: 'thin', color: { argb: PANEL_GREEN } },
    bottom: { style: 'thick', color: { argb: PANEL_GREEN } },
    right: { style: 'thin', color: { argb: PANEL_GREEN } },
  };

  wsLogin.mergeCells('I21:K21');
  const activeRoleBar = wsLogin.getCell('I21');
  activeRoleBar.value = '—';
  activeRoleBar.font = { name: 'Calibri', size: 11, bold: true, color: { argb: PANEL_GREEN } };
  activeRoleBar.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MINT_SOFT } };
  activeRoleBar.alignment = { vertical: 'middle', horizontal: 'center' };
  activeRoleBar.border = {
    top: { style: 'thick', color: { argb: PANEL_GREEN } },
    left: { style: 'thin', color: { argb: PANEL_GREEN } },
    bottom: { style: 'thick', color: { argb: PANEL_GREEN } },
    right: { style: 'thick', color: { argb: PANEL_GREEN } },
  };
  wsLogin.getRow(21).height = 28;

  wsLogin.getRow(22).height = 10;

  // HELP & FAQ SECTION
  wsLogin.mergeCells('B23:K23');
  const faqHeading = wsLogin.getCell('B23');
  faqHeading.value = 'HELP & FAQ';
  faqHeading.font = { name: 'Calibri', size: 12, bold: true, color: { argb: PANEL_GREEN } };
  faqHeading.alignment = { vertical: 'middle', horizontal: 'left' };
  wsLogin.getRow(23).height = 24;

  const drawFaqCard = (
    startCol: string,
    endCol: string,
    topRow: number,
    title: string,
    bodyValue: ExcelJS.CellValue
  ) => {
    const cStart = startCol.charCodeAt(0) - 64;
    const cEnd = endCol.charCodeAt(0) - 64;
    // Gold stripe row
    for (let c = cStart; c <= cEnd; c += 1) {
      wsLogin.getCell(topRow, c).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: GOLD_BAR },
      };
    }
    wsLogin.mergeCells(`${startCol}${topRow + 1}:${endCol}${topRow + 1}`);
    const head = wsLogin.getCell(`${startCol}${topRow + 1}`);
    head.value = title;
    head.font = { name: 'Calibri', size: 10, bold: true, color: { argb: PANEL_GREEN } };
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: MINT_SOFT } };
    head.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    head.border = {
      left: { style: 'thin', color: { argb: BORDER_SLATE } },
      right: { style: 'thin', color: { argb: BORDER_SLATE } },
    };

    wsLogin.mergeCells(`${startCol}${topRow + 2}:${endCol}${topRow + 3}`);
    const body = wsLogin.getCell(`${startCol}${topRow + 2}`);
    body.value = bodyValue;
    body.font = { name: 'Calibri', size: 9, color: { argb: MUTED_TEXT } };
    body.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
    body.alignment = { vertical: 'top', horizontal: 'left', wrapText: true, indent: 1 };
    for (let rr = topRow + 2; rr <= topRow + 3; rr += 1) {
      for (let cc = cStart; cc <= cEnd; cc += 1) {
        wsLogin.getCell(rr, cc).border = {
          left: cc === cStart ? { style: 'thin', color: { argb: BORDER_SLATE } } : undefined,
          right: cc === cEnd ? { style: 'thin', color: { argb: BORDER_SLATE } } : undefined,
          bottom: rr === topRow + 3 ? { style: 'thin', color: { argb: BORDER_SLATE } } : undefined,
        };
      }
    }
  };

  wsLogin.getRow(24).height = 5;
  wsLogin.getRow(25).height = 22;
  wsLogin.getRow(26).height = 22;
  wsLogin.getRow(27).height = 24;
  drawFaqCard(
    'B',
    'F',
    24,
    'Macros are disabled?',
    "Close the file, open File ▸ Options ▸ Trust Center ▸ Trust Center Settings ▸ Macro Settings, choose 'Disable all macros with notification', then reopen and click Enable Content."
  );
  drawFaqCard(
    'G',
    'K',
    24,
    'Forgot your password?',
    'Ask the system Administrator to reset it from the Users page. Passwords are never stored in readable form.'
  );

  wsLogin.getRow(28).height = 10;
  wsLogin.getRow(29).height = 5;
  wsLogin.getRow(30).height = 22;
  wsLogin.getRow(31).height = 20;
  wsLogin.getRow(32).height = 20;
  drawFaqCard(
    'B',
    'F',
    29,
    'Locked out?',
    'After three failed attempts the workbook closes to protect your data. Reopen the file and try again — every attempt is logged.'
  );
  drawFaqCard('G', 'K', 29, 'Contact support', {
    formula: `"Call "&'Settings'!B15&" or visit "&'Settings'!B6&"."`,
    result: `Call ${resolvedPhone} or visit ${resolvedLocation}.`,
  });

  wsLogin.getRow(33).height = 10;

  // Footer Row
  wsLogin.mergeCells('B34:G34');
  const footLeft = wsLogin.getCell('B34');
  footLeft.value = {
    formula: `"© ${currentYear} "&'Settings'!B5&" · Secure access"`,
    result: `© ${currentYear} ${businessName} · Secure access`,
  };
  footLeft.font = { name: 'Calibri', size: 9, color: { argb: MUTED_TEXT } };
  footLeft.alignment = { vertical: 'middle', horizontal: 'left' };
  footLeft.border = { top: { style: 'thin', color: { argb: BORDER_SLATE } } };

  wsLogin.mergeCells('H34:K34');
  const footRight = wsLogin.getCell('H34');
  footRight.value = {
    text: '▲ Back to top',
    hyperlink: "#'Login'!A1",
  };
  footRight.font = { name: 'Calibri', size: 9, bold: true, color: { argb: PANEL_GREEN } };
  footRight.alignment = { vertical: 'middle', horizontal: 'right' };
  footRight.border = { top: { style: 'thin', color: { argb: BORDER_SLATE } } };
  wsLogin.getRow(34).height = 22;
  wsLogin.getRow(35).height = 10;

  // -------------------------------------------------------------------------
  // 01. DASHBOARD SHEET (Vertical left navigation tabs + Business Details + Live KPIs)
  // -------------------------------------------------------------------------
  const dashWidths = [24, 3, 22, 22, 22, 22, 22];
  dashWidths.forEach((w, i) => {
    wsDash.getColumn(i + 1).width = w;
  });

  // Banner across top (linked live to Business Profile)
  wsDash.mergeCells('A1:G1');
  const dTop = wsDash.getCell('A1');
  dTop.value = {
    formula: `IF('Business Profile'!B5="","UG Online Produce Store",'Business Profile'!B5&"  ·  UG Online Produce Store")`,
    result: `${businessName}  ·  UG Online Produce Store`,
  };
  dTop.font = { name: 'Calibri', size: 18, bold: true, color: { argb: WHITE } };
  dTop.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  dTop.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsDash.getRow(1).height = 38;

  wsDash.mergeCells('A2:G2');
  const dSub = wsDash.getCell('A2');
  dSub.value = {
    formula: `IF('Business Profile'!B7="","Sales, Expenses, Inventory, Customers & Payroll",'Business Profile'!B7)&IF('Business Profile'!B8="","","   ·   "&'Business Profile'!B8)&IF('Business Profile'!B10="","","   ·   Status: "&'Business Profile'!B10)&IF('Business Profile'!B14="","","   ·   Currency: "&'Business Profile'!B14)`,
    result: [
      profile?.tagline || 'Sales, Expenses, Inventory, Customers & Payroll',
      profile?.industry,
      profile?.operatingStatus ? `Status: ${profile.operatingStatus}` : '',
      `Currency: ${currency}`,
    ]
      .filter(Boolean)
      .join('   ·   '),
  };
  dSub.font = { name: 'Calibri', size: 10, color: { argb: 'FFECFDF5' } };
  dSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_MID } };
  dSub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  dSub.border = { bottom: { style: 'thick', color: { argb: GOLD } } };
  wsDash.getRow(2).height = 26;

  wsDash.getRow(3).height = 10;

  // Left vertical tab rail (Column A)
  const navHeader = wsDash.getCell('A4');
  navHeader.value = 'WORKBOOK SHEETS';
  navHeader.font = { name: 'Calibri', size: 10, bold: true, color: { argb: WHITE } };
  navHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  navHeader.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsDash.getRow(4).height = 24;

  const navItems: { label: string; sheet: string; active?: boolean }[] = [
    { label: '00. Login Page', sheet: 'Login' },
    { label: '01. Dashboard', sheet: 'Dashboard', active: true },
    { label: '02. Sales & Invoices', sheet: 'Sales' },
    { label: '03. Stock Purchases', sheet: 'Stock Purchases' },
    { label: '04. Expenses & Bills', sheet: 'Expenses' },
    { label: '05. Inventory & Stock', sheet: 'Inventory' },
    { label: '06. Customers', sheet: 'Customers' },
    { label: '07. Suppliers', sheet: 'Suppliers' },
    { label: '08. Team & Payroll', sheet: 'Team & Payroll' },
    { label: '09. Business Profile', sheet: 'Business Profile' },
    { label: '10. Settings (Macro)', sheet: 'Settings' },
    { label: '11. Audit Log', sheet: 'AuditLog' },
    { label: '12. VBA Macros Guide', sheet: 'VBA Macros' },
    { label: '13. POS & EFRIS', sheet: 'POS & EFRIS' },
    { label: '14. Accounts & Till', sheet: 'Accounts & Till' },
    { label: '15. Credit & Debtors', sheet: 'Credit & Debtors' },
    { label: '16. Users & Privileges', sheet: 'Users' },
  ];

  navItems.forEach((item, idx) => {
    const r = 5 + idx;
    const cell = wsDash.getCell(`A${r}`);
    cell.value = { text: item.label, hyperlink: `#'${item.sheet}'!A1` };
    cell.font = {
      name: 'Calibri',
      size: 11,
      bold: Boolean(item.active),
      color: { argb: item.active ? WHITE : NAVY },
      underline: !item.active,
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: item.active ? TEAL : SLATE_BG },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    cell.border = thinBorder;
    wsDash.getRow(r).height = 26;
  });

  // Business Details Card (Columns C:G, rows 4-11) — linked live to Business Profile sheet
  wsDash.mergeCells('C4:G4');
  const bdHeader = wsDash.getCell('C4');
  bdHeader.value = 'BUSINESS DETAILS & LOCATION (LINKED TO BUSINESS PROFILE)';
  bdHeader.font = { name: 'Calibri', size: 10, bold: true, color: { argb: WHITE } };
  bdHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  bdHeader.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  const linkCell = (cellRef: string, fallback = '—') =>
    `IF('Business Profile'!${cellRef}="","${fallback}",'Business Profile'!${cellRef})`;

  const addressFormula =
    `IF(TRIM('Business Profile'!B15&'Business Profile'!B16&'Business Profile'!B17&'Business Profile'!B18&'Business Profile'!B19)="","Add address in Business Profile",` +
    `MID(IF('Business Profile'!B15="","",", "&'Business Profile'!B15)` +
    `&IF('Business Profile'!B16="","",", "&'Business Profile'!B16)` +
    `&IF('Business Profile'!B17="","",", "&'Business Profile'!B17)` +
    `&IF('Business Profile'!B18="","",", "&'Business Profile'!B18)` +
    `&IF('Business Profile'!B19="","",", "&'Business Profile'!B19),3,500))`;

  const detailsRows: [string, { formula: string; result: string }, string, { formula: string; result: string }][] = [
    [
      'Legal Name',
      { formula: linkCell('B5'), result: businessName },
      'Entity Type',
      { formula: linkCell('B9'), result: profile?.businessType || '—' },
    ],
    [
      'Trading Name',
      { formula: linkCell('B6'), result: profile?.tradingName || '—' },
      'Industry',
      { formula: linkCell('B8'), result: profile?.industry || '—' },
    ],
    [
      'Full Address',
      { formula: addressFormula, result: fullAddress || 'Add address in Business Profile' },
      'Founded Year',
      { formula: linkCell('B13'), result: profile?.foundedYear || '—' },
    ],
    [
      'Phone',
      { formula: linkCell('B20'), result: profile?.phone || '—' },
      'Registration #',
      { formula: linkCell('B11'), result: profile?.registrationNumber || '—' },
    ],
    [
      'Email',
      { formula: linkCell('B21'), result: profile?.email || '—' },
      'Tax / VAT ID',
      { formula: linkCell('B12'), result: profile?.taxId || '—' },
    ],
    [
      'Website',
      { formula: linkCell('B22'), result: profile?.website || '—' },
      'Owner / Lead',
      { formula: linkCell('B24'), result: profile?.ownerName || '—' },
    ],
    [
      'Hours',
      { formula: linkCell('B23'), result: profile?.businessHours || '—' },
      'Bank / Terms',
      {
        formula: `IF('Business Profile'!B25<>"",'Business Profile'!B25,IF('Business Profile'!B26<>"",'Business Profile'!B26,"—"))`,
        result: profile?.bankInfo || profile?.invoiceTerms || '—',
      },
    ],
  ];

  detailsRows.forEach(([l1, v1, l2, v2], idx) => {
    const r = 5 + idx;
    const cLabel1 = wsDash.getCell(`C${r}`);
    const cVal1 = wsDash.getCell(`D${r}`);
    const cLabel2 = wsDash.getCell(`F${r}`);
    const cVal2 = wsDash.getCell(`G${r}`);
    wsDash.mergeCells(`D${r}:E${r}`);

    cLabel1.value = l1;
    cLabel1.font = { name: 'Calibri', size: 10, bold: true, color: { argb: MUTED_TEXT } };
    cLabel1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_BG } };
    cLabel1.border = thinBorder;
    cLabel1.alignment = { vertical: 'middle', indent: 1 };

    cVal1.value = v1;
    cVal1.font = { name: 'Calibri', size: 10, color: { argb: NAVY } };
    cVal1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
    cVal1.border = thinBorder;
    cVal1.alignment = { vertical: 'middle', wrapText: true, indent: 1 };

    cLabel2.value = l2;
    cLabel2.font = { name: 'Calibri', size: 10, bold: true, color: { argb: MUTED_TEXT } };
    cLabel2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_BG } };
    cLabel2.border = thinBorder;
    cLabel2.alignment = { vertical: 'middle', indent: 1 };

    cVal2.value = v2;
    cVal2.font = { name: 'Calibri', size: 10, color: { argb: NAVY } };
    cVal2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
    cVal2.border = thinBorder;
    cVal2.alignment = { vertical: 'middle', wrapText: true, indent: 1 };
  });

  wsDash.getRow(12).height = 12;

  // Live Formula KPI Section
  wsDash.mergeCells('C13:G13');
  const kpiTitle = wsDash.getCell('C13');
  kpiTitle.value = 'LIVE FINANCIAL & OPERATIONS SUMMARY (AUTO-CALCULATED FROM SHEETS)';
  kpiTitle.font = { name: 'Calibri', size: 10, bold: true, color: { argb: WHITE } };
  kpiTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  kpiTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsDash.getRow(13).height = 24;

  const eatToday = eastAfricaISODate();
  const currentEatYear = eastAfricaYear();
  const targetKpiYear =
    selectedYear && /^\d{4}$/.test(selectedYear) ? selectedYear : currentEatYear;
  const kpiReport = computeFinancialYearReport(data, targetKpiYear, {
    openingCashBalance: profile?.openingCashBalance,
    openingCashDate: profile?.openingCashDate,
  });
  const totalRecordedSalesExcel = data.sales.reduce((s, r) => s + (Number(r.total) || 0), 0);
  const totalExpensesForExcel = data.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);

  const kpiDefs: { col: string; label: string; formula: string; result?: number; numFmt: string; highlight?: boolean }[] = [
    { col: 'C', label: `Cash Revenue (FY ${kpiReport.year})`, formula: `'KPI Summary'!B6`, result: kpiReport.revenue, numFmt: curFmt },
    { col: 'D', label: 'Full Recorded Sales', formula: `SUM('Sales'!J5:J${maxSaleRow})`, result: totalRecordedSalesExcel, numFmt: curFmt },
    { col: 'E', label: 'Total Expenses', formula: `SUM('Expenses'!F5:F${maxExpRow})`, result: totalExpensesForExcel, numFmt: curFmt },
    { col: 'F', label: `Net Profit (FY ${kpiReport.year})`, formula: `'KPI Summary'!B10`, result: kpiReport.netProfit, numFmt: curFmt, highlight: true },
    { col: 'G', label: 'Profit Margin', formula: 'IF(C15>0,F15/C15,0)', result: kpiReport.revenue > 0 ? kpiReport.netProfit / kpiReport.revenue : 0, numFmt: '0.0%' },
  ];

  wsDash.getRow(14).height = 24;
  wsDash.getRow(15).height = 34;

  kpiDefs.forEach((k) => {
    const lbl = wsDash.getCell(`${k.col}14`);
    lbl.value = k.label;
    lbl.font = { name: 'Calibri', size: 9, bold: true, color: { argb: MUTED_TEXT } };
    lbl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.highlight ? TEAL_LIGHT : SLATE_BG } };
    lbl.alignment = { vertical: 'middle', horizontal: 'center' };
    lbl.border = { top: thinBorder.top, left: thinBorder.left, right: thinBorder.right };

    const val = wsDash.getCell(`${k.col}15`);
    val.value = k.result !== undefined ? { formula: k.formula, result: k.result } : { formula: k.formula };
    val.numFmt = k.numFmt;
    val.font = { name: 'Calibri', size: 14, bold: true, color: { argb: k.highlight ? TEAL : NAVY } };
    val.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.highlight ? TEAL_LIGHT : WHITE } };
    val.alignment = { vertical: 'middle', horizontal: 'center' };
    val.border = { bottom: thinBorder.bottom, left: thinBorder.left, right: thinBorder.right };
  });

  wsDash.getRow(16).height = 10;

  const opsDefs: { col: string; label: string; formula: string; numFmt: string }[] = [
    { col: 'C', label: 'Inventory Stock Value', formula: `SUM('Inventory'!J5:J${maxInvRow})`, numFmt: curFmt },
    { col: 'D', label: 'Low / Out of Stock SKUs', formula: `COUNTIF('Inventory'!L5:L${maxInvRow},"Low Stock")+COUNTIF('Inventory'!L5:L${maxInvRow},"Out of Stock")`, numFmt: '#,##0' },
    { col: 'E', label: 'Active Customers', formula: `COUNTIF('Customers'!H5:H${maxCustRow},"Active")`, numFmt: '#,##0' },
    { col: 'F', label: 'Active Staff', formula: `COUNTIF('Team & Payroll'!J5:J${maxStaffRow},"Active")`, numFmt: '#,##0' },
    { col: 'G', label: 'Est. Monthly Payroll', formula: `SUMIF('Team & Payroll'!J5:J${maxStaffRow},"Active",'Team & Payroll'!I5:I${maxStaffRow})`, numFmt: curFmt },
  ];

  wsDash.getRow(17).height = 20;
  wsDash.getRow(18).height = 32;

  opsDefs.forEach((k) => {
    const lbl = wsDash.getCell(`${k.col}17`);
    lbl.value = k.label;
    lbl.font = { name: 'Calibri', size: 9, bold: true, color: { argb: MUTED_TEXT } };
    lbl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_BG } };
    lbl.alignment = { vertical: 'middle', horizontal: 'center' };
    lbl.border = { top: thinBorder.top, left: thinBorder.left, right: thinBorder.right };

    const val = wsDash.getCell(`${k.col}18`);
    val.value = { formula: k.formula };
    val.numFmt = k.numFmt;
    val.font = { name: 'Calibri', size: 13, bold: true, color: { argb: NAVY } };
    val.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
    val.alignment = { vertical: 'middle', horizontal: 'center' };
    val.border = { bottom: thinBorder.bottom, left: thinBorder.left, right: thinBorder.right };
  });

  wsDash.getRow(19).height = 10;

  const posOpsDefs: { col: string; label: string; formula: string; result?: number; numFmt: string }[] = [
    { col: 'C', label: 'POS Fiscal Revenue', formula: `SUM('POS & EFRIS'!I5:I${maxPosRow})`, numFmt: curFmt },
    {
      col: 'D',
      label: 'Total Wallet & Cash',
      formula: `SUMIF('Accounts & Till'!E5:E${maxAcctRow},"In",'Accounts & Till'!F5:F${maxAcctRow})-SUMIF('Accounts & Till'!E5:E${maxAcctRow},"Out",'Accounts & Till'!F5:F${maxAcctRow})`,
      numFmt: curFmt,
    },
    { col: 'E', label: 'Outstanding Debts', formula: `'KPI Summary'!B18`, result: kpiReport.unpaidCustomerDebts, numFmt: curFmt },
    { col: 'F', label: `Credit Given (FY ${kpiReport.year})`, formula: `'KPI Summary'!B17`, result: kpiReport.creditGiven, numFmt: curFmt },
    { col: 'G', label: 'Active User Profiles', formula: `COUNTIF('Users'!E5:E${maxUsersRow},"Active")`, numFmt: '#,##0' },
  ];

  wsDash.getRow(20).height = 20;
  wsDash.getRow(21).height = 30;

  posOpsDefs.forEach((k) => {
    const lbl = wsDash.getCell(`${k.col}20`);
    lbl.value = k.label;
    lbl.font = { name: 'Calibri', size: 9, bold: true, color: { argb: MUTED_TEXT } };
    lbl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_BG } };
    lbl.alignment = { vertical: 'middle', horizontal: 'center' };
    lbl.border = { top: thinBorder.top, left: thinBorder.left, right: thinBorder.right };

    const val = wsDash.getCell(`${k.col}21`);
    val.value = k.result !== undefined ? { formula: k.formula, result: k.result } : { formula: k.formula };
    val.numFmt = k.numFmt;
    val.font = { name: 'Calibri', size: 12, bold: true, color: { argb: TEAL } };
    val.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
    val.alignment = { vertical: 'middle', horizontal: 'center' };
    val.border = { bottom: thinBorder.bottom, left: thinBorder.left, right: thinBorder.right };
  });

  // Quick guidance box inside Left Column below nav (16 nav rows: A5:A20)
  wsDash.mergeCells('A21:A24');
  const noteBox = wsDash.getCell('A21');
  noteBox.value =
    'MACRO-READY WORKBOOK:\n• Import the .bas file (Alt + F11).\n• Run BuildAllWorkbookForms once.\n• Save As .xlsm to activate login, Admin & data entry forms.';
  noteBox.font = { name: 'Calibri', size: 9, color: { argb: MUTED_TEXT } };
  noteBox.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_LIGHT } };
  noteBox.alignment = { vertical: 'top', horizontal: 'left', wrapText: true, indent: 1 };
  noteBox.border = thinBorder;

  wsDash.mergeCells('C23:G23');
  const foot = wsDash.getCell('C23');
  foot.value = {
    formula: `"Live Workbook  ·  "&'Business Profile'!B5&IF('Business Profile'!B27="","","  ·  "&'Business Profile'!B27)&"  ·  Updated: "&TEXT(TODAY(),"d mmm yyyy")`,
    result: `Live Workbook  ·  ${businessName}${fullAddress ? `  ·  ${fullAddress}` : ''}  ·  Updated: ${fullDateLabel}`,
  };
  foot.font = { name: 'Calibri', size: 9, italic: true, color: { argb: MUTED_TEXT } };

  // -------------------------------------------------------------------------
  // 02. SALES SHEET
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsSales,
    'U',
    'Sales & Invoices',
    businessName,
    'Enter Customer & Item (or use + Open Data Entry Form). Unit Price, Category & COGS auto-detect from Inventory & Purchases; Net Profit = Rev - COGS - Exp.',
    true,
    {
      label: '＋ Open Data Entry Form',
      macroName: 'OpenSalesEntryForm',
      targetRef: `#'Sales'!A${5 + sales.length}`,
      spanCols: 2,
    },
    [
      { startCol: 'C', endCol: 'D', label: 'Revenue', formula: "'Dashboard'!C15", numFmt: curFmt },
      { startCol: 'E', endCol: 'F', label: 'Collected', formula: "'Dashboard'!D15", numFmt: curFmt },
      { startCol: 'G', endCol: 'H', label: 'Expenses', formula: "'Dashboard'!E15", numFmt: curFmt },
      { startCol: 'I', endCol: 'K', label: 'Net Profit', formula: "'Dashboard'!F15", numFmt: curFmt, highlight: true },
      { startCol: 'L', endCol: 'M', label: 'Margin', formula: "'Dashboard'!G15", numFmt: '0.0%' },
      { startCol: 'N', endCol: 'P', label: 'Stock Value', formula: "'Dashboard'!C18", numFmt: curFmt },
      { startCol: 'Q', endCol: 'U', label: 'Low / Out SKUs', formula: "'Dashboard'!D18", numFmt: '#,##0' },
    ]
  );
  styleTableHeader(
    wsSales,
    4,
    [
      'Invoice No.',
      'Date',
      'Customer',
      'Description',
      'Qty',
      'Unit Price (Auto)',
      'Tax %',
      'Subtotal',
      'Tax Amount',
      'Total',
      'Payment Method',
      'Status',
      'Notes',
      'Customer Phone (Auto)',
      'SKU (Auto)',
      'Unit (Auto)',
      'Catalog Price (Auto)',
      'Est. Profit (Auto)',
      'Segment (Auto)',
      'Category (Auto)',
      'COGS (Auto)',
    ],
    [14, 13, 22, 28, 9, 13, 9, 13, 13, 14, 16, 12, 24, 17, 13, 11, 15, 14, 13, 18, 15]
  );

  for (let r = 5; r <= maxSaleRow; r += 1) {
    const s = orderedSales[r - 5];
    const row = wsSales.getRow(r);
    row.getCell(1).value = s
      ? s.invoiceNo
      : {
          formula: `IF(AND(C${r}="",D${r}=""),"",IF(TRIM('Settings'!$B$9)="","RCP-",'Settings'!$B$9)&TEXT(1000+(ROW()-4),"0000"))`,
        };
    row.getCell(2).value = s?.date ?? '';
    row.getCell(3).value = s?.customerName ?? '';
    row.getCell(4).value = s?.itemDescription ?? '';
    row.getCell(5).value = s ? s.quantity : null;
    const unitPriceFallback = s ? String(s.unitPrice) : '""';
    const invPriceLookup = `IF(D${r}="","",IFERROR(INDEX('Inventory'!$I$5:$I$${maxInvRow},MATCH(D${r},'Inventory'!$B$5:$B$${maxInvRow},0)),IFERROR(INDEX('Inventory'!$I$5:$I$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0)),${unitPriceFallback})))`;
    row.getCell(6).value = {
      formula: invPriceLookup,
      result: s?.unitPrice,
    };
    row.getCell(7).value = s ? s.taxRate : null;
    row.getCell(8).value = { formula: `IF(AND(E${r}<>"",F${r}<>""),E${r}*F${r},"")`, result: s?.subtotal };
    row.getCell(9).value = { formula: `IF(H${r}<>"",H${r}*(IF(G${r}="",0,G${r})/100),"")`, result: s?.taxAmount };
    row.getCell(10).value = { formula: `IF(H${r}<>"",H${r}+I${r},"")`, result: s?.total };
    row.getCell(11).value = s?.paymentMethod ?? '';
    row.getCell(12).value = s?.status ?? '';
    row.getCell(13).value = s?.notes ?? '';
    row.getCell(14).value = {
      formula: `IF(C${r}="","",IFERROR(INDEX('Customers'!$E$5:$E$${maxCustRow},MATCH(C${r},'Customers'!$C$5:$C$${maxCustRow},0)),IFERROR(INDEX('Customers'!$E$5:$E$${maxCustRow},MATCH(C${r},'Customers'!$B$5:$B$${maxCustRow},0)),"")))`,
    };
    row.getCell(15).value = {
      formula: `IF(D${r}="","",IFERROR(INDEX('Inventory'!$A$5:$A$${maxInvRow},MATCH(D${r},'Inventory'!$B$5:$B$${maxInvRow},0)),IFERROR(INDEX('Inventory'!$A$5:$A$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0)),"")))`,
    };
    row.getCell(16).value = {
      formula: `IF(D${r}="","",IFERROR(INDEX('Inventory'!$E$5:$E$${maxInvRow},MATCH(D${r},'Inventory'!$B$5:$B$${maxInvRow},0)),IFERROR(INDEX('Inventory'!$E$5:$E$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0)),"")))`,
    };
    row.getCell(17).value = {
      formula: `IF(D${r}="","",IFERROR(INDEX('Inventory'!$I$5:$I$${maxInvRow},MATCH(D${r},'Inventory'!$B$5:$B$${maxInvRow},0)),IFERROR(INDEX('Inventory'!$I$5:$I$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0)),"")))`,
    };
    row.getCell(18).value = {
      formula: `IF(OR(D${r}="",J${r}=""),"",J${r}-IF(U${r}="",0,U${r}))`,
    };
    row.getCell(19).value = {
      formula: `IF(C${r}="","",IFERROR(INDEX('Customers'!$G$5:$G$${maxCustRow},MATCH(C${r},'Customers'!$C$5:$C$${maxCustRow},0)),IFERROR(INDEX('Customers'!$G$5:$G$${maxCustRow},MATCH(C${r},'Customers'!$B$5:$B$${maxCustRow},0)),"")))`,
    };
    const catFallback = s?.category ? `"${escFormulaStr(s.category)}"` : '""';
    row.getCell(20).value = {
      formula: `IF(D${r}="","",IFERROR(INDEX('Inventory'!$C$5:$C$${maxInvRow},MATCH(D${r},'Inventory'!$B$5:$B$${maxInvRow},0)),IFERROR(INDEX('Inventory'!$C$5:$C$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0)),IFERROR(INDEX('Stock Purchases'!$F$5:$F$${maxPurRow},MATCH(D${r},'Stock Purchases'!$E$5:$E$${maxPurRow},0)),IFERROR(INDEX('Stock Purchases'!$F$5:$F$${maxPurRow},MATCH(D${r},'Stock Purchases'!$D$5:$D$${maxPurRow},0)),${catFallback})))))`,
      result: s?.category || undefined,
    };
    row.getCell(21).value = {
      formula: `IF(OR(D${r}="",E${r}=""),"",IFERROR(E${r}*INDEX('Inventory'!$H$5:$H$${maxInvRow},MATCH(D${r},'Inventory'!$B$5:$B$${maxInvRow},0)),IFERROR(E${r}*INDEX('Inventory'!$H$5:$H$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0)),IFERROR(E${r}*INDEX('Stock Purchases'!$I$5:$I$${maxPurRow},MATCH(D${r},'Stock Purchases'!$E$5:$E$${maxPurRow},0)),IFERROR(E${r}*INDEX('Stock Purchases'!$I$5:$I$${maxPurRow},MATCH(D${r},'Stock Purchases'!$D$5:$D$${maxPurRow},0)),0)))))`,
    };

    for (let c = 1; c <= 21; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: c === 6 || c >= 14 ? GREEN_MID : NAVY } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: (c >= 5 && c <= 10) || c === 17 || c === 18 || c === 21 ? 'right' : 'left',
      };
      if (!s && r % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(6).numFmt = curFmt;
    row.getCell(7).numFmt = '0.0';
    row.getCell(8).numFmt = curFmt;
    row.getCell(9).numFmt = curFmt;
    row.getCell(10).numFmt = curFmt;
    row.getCell(17).numFmt = curFmt;
    row.getCell(18).numFmt = curFmt;
    row.getCell(21).numFmt = curFmt;
    row.height = 20;
  }

  const saleTotalRow = wsSales.getRow(maxSaleRow + 1);
  saleTotalRow.getCell(1).value = 'TOTAL';
  saleTotalRow.getCell(8).value = { formula: `SUM(H5:H${maxSaleRow})` };
  saleTotalRow.getCell(9).value = { formula: `SUM(I5:I${maxSaleRow})` };
  saleTotalRow.getCell(10).value = { formula: `SUM(J5:J${maxSaleRow})` };
  saleTotalRow.getCell(18).value = { formula: `SUM(R5:R${maxSaleRow})` };
  saleTotalRow.getCell(21).value = { formula: `SUM(U5:U${maxSaleRow})` };
  for (let c = 1; c <= 21; c += 1) {
    const cell = saleTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
    if ((c >= 8 && c <= 10) || c === 18 || c === 21) {
      cell.numFmt = curFmt;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }
  saleTotalRow.height = 24;
  wsSales.autoFilter = `A4:U${maxSaleRow}`;
  addRangeValidation(wsSales, 'C', 5, maxSaleRow, `'Customers'!$O$5:$O$${maxCustRow}`, true);
  addRangeValidation(wsSales, 'D', 5, maxSaleRow, `'Inventory'!$B$5:$B$${maxInvRow}`, true);
  addListValidation(wsSales, 'K', 5, maxSaleRow, SALE_PAYMENT_METHODS);
  addListValidation(wsSales, 'L', 5, maxSaleRow, SALE_STATUSES);

  // Per-item Summary: Quantity Sold & Left in Stock (live from Sales & Inventory)
  const saleSumTitleRow = maxSaleRow + 3;
  wsSales.mergeCells(`A${saleSumTitleRow}:I${saleSumTitleRow}`);
  const saleSumTitle = wsSales.getCell(`A${saleSumTitleRow}`);
  saleSumTitle.value = 'ITEM SUMMARY — QUANTITY SOLD & LEFT IN STOCK (AUTO-UPDATED)';
  saleSumTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  saleSumTitle.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  saleSumTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsSales.getRow(saleSumTitleRow).height = 22;

  const saleSumHdrRow = saleSumTitleRow + 1;
  const saleSumHeaders = [
    'SKU',
    'Unit',
    'Category',
    'Item Name',
    'Qty Sold',
    'Qty Stocked',
    'Left in Stock',
    'Sales Revenue',
    'Stock Status',
  ];
  saleSumHeaders.forEach((lbl, idx) => {
    const cell = wsSales.getRow(saleSumHdrRow).getCell(idx + 1);
    cell.value = lbl;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
    cell.alignment = {
      vertical: 'middle',
      horizontal: idx >= 4 && idx <= 7 ? 'right' : 'left',
    };
  });
  wsSales.getRow(saleSumHdrRow).height = 21;

  const saleSumFirstRow = saleSumHdrRow + 1;
  const saleSumCount = maxInvRow - 4;
  const saleSumLastRow = saleSumFirstRow + saleSumCount - 1;
  for (let i = 0; i < saleSumCount; i += 1) {
    const invR = 5 + i;
    const sr = saleSumFirstRow + i;
    const row = wsSales.getRow(sr);
    row.getCell(1).value = { formula: `IF('Inventory'!B${invR}="","",'Inventory'!A${invR})` };
    row.getCell(2).value = { formula: `IF('Inventory'!B${invR}="","",'Inventory'!E${invR})` };
    row.getCell(3).value = { formula: `IF('Inventory'!B${invR}="","",'Inventory'!C${invR})` };
    row.getCell(4).value = { formula: `IF('Inventory'!B${invR}="","",'Inventory'!B${invR})` };
    row.getCell(5).value = {
      formula: `IF(D${sr}="","",SUMIFS('Sales'!$E$5:$E$${maxSaleRow},'Sales'!$D$5:$D$${maxSaleRow},D${sr})+IF(AND(A${sr}<>"",A${sr}<>D${sr}),SUMIFS('Sales'!$E$5:$E$${maxSaleRow},'Sales'!$D$5:$D$${maxSaleRow},A${sr}),0))`,
    };
    row.getCell(6).value = { formula: `IF('Inventory'!B${invR}="","",'Inventory'!F${invR})` };
    row.getCell(7).value = {
      formula: `IF(D${sr}="","",IF(F${sr}="",0,F${sr})-IF(E${sr}="",0,E${sr}))`,
    };
    row.getCell(8).value = {
      formula: `IF(D${sr}="","",SUMIFS('Sales'!$J$5:$J$${maxSaleRow},'Sales'!$D$5:$D$${maxSaleRow},D${sr})+IF(AND(A${sr}<>"",A${sr}<>D${sr}),SUMIFS('Sales'!$J$5:$J$${maxSaleRow},'Sales'!$D$5:$D$${maxSaleRow},A${sr}),0))`,
    };
    row.getCell(9).value = {
      formula: `IF('Inventory'!B${invR}="","",IF(G${sr}<=0,"Out of Stock",IF(G${sr}<=IF('Inventory'!G${invR}="",0,'Inventory'!G${invR}),"Low Stock","In Stock")))`,
    };
    for (let c = 1; c <= 9; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: c === 5 || c === 7 ? GREEN_MID : NAVY } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c >= 5 && c <= 8 ? 'right' : 'left',
      };
      if (i % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(5).numFmt = '#,##0.##';
    row.getCell(6).numFmt = '#,##0.##';
    row.getCell(7).numFmt = '#,##0.##';
    row.getCell(8).numFmt = curFmt;
    row.height = 19;
  }

  const saleSumTotRow = wsSales.getRow(saleSumLastRow + 1);
  saleSumTotRow.getCell(1).value = 'SUMMARY TOTAL';
  saleSumTotRow.getCell(5).value = { formula: `SUM(E${saleSumFirstRow}:E${saleSumLastRow})` };
  saleSumTotRow.getCell(6).value = { formula: `SUM(F${saleSumFirstRow}:F${saleSumLastRow})` };
  saleSumTotRow.getCell(7).value = { formula: `SUM(G${saleSumFirstRow}:G${saleSumLastRow})` };
  saleSumTotRow.getCell(8).value = { formula: `SUM(H${saleSumFirstRow}:H${saleSumLastRow})` };
  for (let c = 1; c <= 9; c += 1) {
    const cell = saleSumTotRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
    if (c >= 5 && c <= 8) {
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }
  saleSumTotRow.getCell(5).numFmt = '#,##0.##';
  saleSumTotRow.getCell(6).numFmt = '#,##0.##';
  saleSumTotRow.getCell(7).numFmt = '#,##0.##';
  saleSumTotRow.getCell(8).numFmt = curFmt;
  saleSumTotRow.height = 22;

  // -------------------------------------------------------------------------
  // 02b. STOCK PURCHASES SHEET (Linked directly to Inventory & Stock)
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsPurchases,
    'Q',
    'Stock Purchases',
    businessName,
    'Select an Inventory SKU in col D to auto-fill Product, Category, Unit, Stock, Status, Shortfall & Cost Variance. PO No. auto-generates on new rows.',
    true,
    {
      label: '＋ Open Data Entry Form',
      macroName: 'OpenPurchaseEntryForm',
      targetRef: `#'Stock Purchases'!A${5 + purchases.length}`,
      spanCols: 2,
    },
    [
      { startCol: 'C', endCol: 'D', label: 'Revenue', formula: "'Dashboard'!C15", numFmt: curFmt },
      { startCol: 'E', endCol: 'F', label: 'Collected', formula: "'Dashboard'!D15", numFmt: curFmt },
      { startCol: 'G', endCol: 'H', label: 'Expenses', formula: "'Dashboard'!E15", numFmt: curFmt },
      { startCol: 'I', endCol: 'K', label: 'Net Profit', formula: "'Dashboard'!F15", numFmt: curFmt, highlight: true },
      { startCol: 'L', endCol: 'M', label: 'Margin', formula: "'Dashboard'!G15", numFmt: '0.0%' },
      { startCol: 'N', endCol: 'O', label: 'Stock Value', formula: "'Dashboard'!C18", numFmt: curFmt },
      { startCol: 'P', endCol: 'Q', label: 'Low / Out SKUs', formula: "'Dashboard'!D18", numFmt: '#,##0' },
    ]
  );
  styleTableHeader(
    wsPurchases,
    4,
    [
      'PO No.',
      'Date',
      'Supplier',
      'SKU (Link)',
      'Product Name',
      'Category',
      'Unit',
      'Qty',
      'Unit Cost',
      'Total Cost',
      'Payment Method',
      'Status',
      'Notes',
      'Current Stock (Auto)',
      'Stock Status (Auto)',
      'Reorder Gap (Auto)',
      'Cost Variance (Auto)',
    ],
    [13, 13, 22, 13, 26, 16, 11, 10, 13, 14, 16, 12, 24, 15, 14, 14, 15]
  );

  for (let r = 5; r <= maxPurRow; r += 1) {
    const p = purchases[r - 5];
    const row = wsPurchases.getRow(r);
    row.getCell(1).value = p
      ? p.purchaseNo
      : {
          formula: `IF(AND(C${r}="",D${r}=""),"","PO-"&TEXT(3000+(ROW()-4),"0000"))`,
        };
    row.getCell(2).value = p?.date ?? '';
    row.getCell(3).value = p?.supplier ?? '';
    const mappedPurchaseSku = p
      ? invSkuById.get(p.itemId) ||
        invSkuByOldSku.get((p.sku || '').trim().toUpperCase()) ||
        p.sku
      : '';
    row.getCell(4).value = mappedPurchaseSku;
    row.getCell(5).value = {
      formula: `IF(D${r}="","",IFERROR(INDEX('Inventory'!$B$5:$B$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0)),""))`,
      result: p?.itemName || undefined,
    };
    row.getCell(6).value = {
      formula: `IF(D${r}="","",IFERROR(INDEX('Inventory'!$C$5:$C$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0)),""))`,
      result: p?.category || undefined,
    };
    row.getCell(7).value = {
      formula: `IF(D${r}="","",IFERROR(INDEX('Inventory'!$E$5:$E$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0)),""))`,
      result: p?.unit || undefined,
    };
    row.getCell(8).value = p ? p.quantity : null;
    row.getCell(9).value = p ? p.unitCost : null;
    row.getCell(10).value = {
      formula: `IF(AND(H${r}<>"",I${r}<>""),H${r}*I${r},"")`,
      result: p?.totalCost,
    };
    row.getCell(11).value = p?.paymentMethod ?? '';
    row.getCell(12).value = p?.status ?? '';
    row.getCell(13).value = p?.notes ?? '';
    row.getCell(14).value = {
      formula: `IF(D${r}="","",IFERROR(INDEX('Inventory'!$F$5:$F$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0)),""))`,
    };
    row.getCell(15).value = {
      formula: `IF(D${r}="","",IFERROR(INDEX('Inventory'!$L$5:$L$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0)),""))`,
    };
    row.getCell(16).value = {
      formula: `IF(D${r}="","",IFERROR(MAX(0,INDEX('Inventory'!$G$5:$G$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0))-INDEX('Inventory'!$F$5:$F$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0))),""))`,
    };
    row.getCell(17).value = {
      formula: `IF(OR(D${r}="",I${r}=""),"",IFERROR(I${r}-INDEX('Inventory'!$H$5:$H$${maxInvRow},MATCH(D${r},'Inventory'!$A$5:$A$${maxInvRow},0)),""))`,
    };

    for (let c = 1; c <= 17; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: c >= 14 ? GREEN_MID : NAVY } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: (c >= 8 && c <= 10) || c === 14 || c >= 16 ? 'right' : 'left',
      };
      if (!p && r % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(9).numFmt = curFmt;
    row.getCell(10).numFmt = curFmt;
    row.getCell(14).numFmt = '#,##0.##';
    row.getCell(16).numFmt = '#,##0.##';
    row.getCell(17).numFmt = curFmt;
    row.height = 20;

    // SKU dropdown referencing live Inventory sheet
    wsPurchases.getCell(`D${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [`'Inventory'!$A$5:$A$${maxInvRow}`],
    };
  }

  const purTotalRow = wsPurchases.getRow(maxPurRow + 1);
  purTotalRow.getCell(1).value = 'TOTAL';
  purTotalRow.getCell(8).value = { formula: `SUM(H5:H${maxPurRow})` };
  purTotalRow.getCell(10).value = { formula: `SUM(J5:J${maxPurRow})` };
  for (let c = 1; c <= 17; c += 1) {
    const cell = purTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
  }
  purTotalRow.getCell(8).alignment = { horizontal: 'right', vertical: 'middle' };
  purTotalRow.getCell(10).numFmt = curFmt;
  purTotalRow.getCell(10).alignment = { horizontal: 'right', vertical: 'middle' };
  purTotalRow.height = 24;

  const purRecRow = wsPurchases.getRow(maxPurRow + 2);
  wsPurchases.mergeCells(`A${maxPurRow + 2}:I${maxPurRow + 2}`);
  purRecRow.getCell(1).value = 'TOTAL RECEIVED PURCHASES (SYNCED TO INVENTORY)';
  purRecRow.getCell(1).font = { name: 'Calibri', size: 9, bold: true, color: { argb: GREEN_DARK } };
  purRecRow.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' };
  purRecRow.getCell(10).value = { formula: `SUMIF(L5:L${maxPurRow},"Received",J5:J${maxPurRow})` };
  purRecRow.getCell(10).numFmt = curFmt;
  purRecRow.getCell(10).font = { name: 'Calibri', size: 10, bold: true, color: { argb: GREEN_DARK } };
  purRecRow.getCell(10).alignment = { horizontal: 'right', vertical: 'middle' };
  for (let c = 1; c <= 17; c += 1) {
    const cell = purRecRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_LIGHT } };
    cell.border = thinBorder;
  }
  purRecRow.height = 22;

  wsPurchases.autoFilter = `A4:Q${maxPurRow}`;
  addRangeValidation(wsPurchases, 'C', 5, maxPurRow, `'Suppliers'!$B$5:$B$${maxSupRow}`, true);
  addListValidation(wsPurchases, 'K', 5, maxPurRow, EXPENSE_PAYMENT_METHODS);
  addListValidation(wsPurchases, 'L', 5, maxPurRow, PURCHASE_STATUSES);

  // -------------------------------------------------------------------------
  // 03. EXPENSES SHEET
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsExpenses,
    'L',
    'Expenses & Bills',
    businessName,
    'Ref No., % of Total, Category Total, and Vendor Spend auto-calculate live and feed into Dashboard profit.',
    true,
    {
      label: '＋ Open Data Entry Form',
      macroName: 'OpenExpenseEntryForm',
      targetRef: `#'Expenses'!A${5 + expenses.length}`,
      spanCols: 2,
    },
    [
      { startCol: 'C', endCol: 'D', label: 'Revenue', formula: "'Dashboard'!C15", numFmt: curFmt },
      { startCol: 'E', endCol: 'F', label: 'Expenses', formula: "'Dashboard'!E15", numFmt: curFmt },
      { startCol: 'G', endCol: 'H', label: 'Net Profit', formula: "'Dashboard'!F15", numFmt: curFmt, highlight: true },
      { startCol: 'I', endCol: 'J', label: 'Stock Value', formula: "'Dashboard'!C18", numFmt: curFmt },
      { startCol: 'K', endCol: 'L', label: 'Low / Out SKUs', formula: "'Dashboard'!D18", numFmt: '#,##0' },
    ]
  );
  styleTableHeader(
    wsExpenses,
    4,
    [
      'Ref No.',
      'Date',
      'Vendor / Payee',
      'Category',
      'Description',
      'Amount',
      'Payment Method',
      'Status',
      'Notes',
      '% of Total (Auto)',
      'Category Total (Auto)',
      'Vendor Total (Auto)',
    ],
    [14, 13, 24, 20, 30, 14, 18, 12, 24, 14, 17, 17]
  );

  for (let r = 5; r <= maxExpRow; r += 1) {
    const e = expenses[r - 5];
    const row = wsExpenses.getRow(r);
    row.getCell(1).value = e
      ? e.refNo
      : {
          formula: `IF(AND(C${r}="",F${r}=""),"","EXP-"&TEXT(2000+(ROW()-4),"0000"))`,
        };
    row.getCell(2).value = e?.date ?? '';
    row.getCell(3).value = e?.vendor ?? '';
    row.getCell(4).value = e?.category ?? '';
    row.getCell(5).value = e?.description ?? '';
    row.getCell(6).value = e ? e.amount : null;
    row.getCell(7).value = e?.paymentMethod ?? '';
    row.getCell(8).value = e?.status ?? '';
    row.getCell(9).value = e?.notes ?? '';
    row.getCell(10).value = {
      formula: `IF(F${r}="","",IF($F$${maxExpRow + 1}>0,F${r}/$F$${maxExpRow + 1},0))`,
    };
    row.getCell(11).value = {
      formula: `IF(D${r}="","",SUMIF($D$5:$D$${maxExpRow},D${r},$F$5:$F$${maxExpRow}))`,
    };
    row.getCell(12).value = {
      formula: `IF(C${r}="","",SUMIF($C$5:$C$${maxExpRow},C${r},$F$5:$F$${maxExpRow}))`,
    };

    for (let c = 1; c <= 12; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: c >= 10 ? GREEN_MID : NAVY } };
      cell.alignment = { vertical: 'middle', horizontal: c === 6 || c >= 10 ? 'right' : 'left' };
      if (!e && r % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(6).numFmt = curFmt;
    row.getCell(10).numFmt = '0.0%';
    row.getCell(11).numFmt = curFmt;
    row.getCell(12).numFmt = curFmt;
    row.height = 20;
  }

  const expTotalRow = wsExpenses.getRow(maxExpRow + 1);
  expTotalRow.getCell(1).value = 'TOTAL';
  expTotalRow.getCell(6).value = { formula: `SUM(F5:F${maxExpRow})` };
  expTotalRow.getCell(10).value = { formula: `SUM(J5:J${maxExpRow})` };
  for (let c = 1; c <= 12; c += 1) {
    const cell = expTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
  }
  expTotalRow.getCell(6).numFmt = curFmt;
  expTotalRow.getCell(6).alignment = { horizontal: 'right', vertical: 'middle' };
  expTotalRow.getCell(10).numFmt = '0.0%';
  expTotalRow.getCell(10).alignment = { horizontal: 'right', vertical: 'middle' };
  expTotalRow.height = 24;
  wsExpenses.autoFilter = `A4:L${maxExpRow}`;
  addListValidation(wsExpenses, 'D', 5, maxExpRow, EXPENSE_CATEGORIES);
  addListValidation(wsExpenses, 'G', 5, maxExpRow, EXPENSE_PAYMENT_METHODS);
  addListValidation(wsExpenses, 'H', 5, maxExpRow, EXPENSE_STATUSES);

  // -------------------------------------------------------------------------
  // 04. INVENTORY SHEET (Column N live-links Received Qty from Stock Purchases)
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsInventory,
    'T',
    'Inventory & Stock',
    businessName,
    'SKU auto-generates on new rows. Left in Stock = Quantity Stocked minus Sold Qty (Sales). Status & margins auto-calculate live.',
    true,
    {
      label: '＋ Open Data Entry Form',
      macroName: 'OpenInventoryEntryForm',
      targetRef: `#'Inventory'!A${5 + inventory.length}`,
      spanCols: 2,
    },
    [
      { startCol: 'C', endCol: 'D', label: 'Revenue', formula: "'Dashboard'!C15", numFmt: curFmt },
      { startCol: 'E', endCol: 'F', label: 'Expenses', formula: "'Dashboard'!E15", numFmt: curFmt },
      { startCol: 'G', endCol: 'I', label: 'Net Profit', formula: "'Dashboard'!F15", numFmt: curFmt, highlight: true },
      { startCol: 'J', endCol: 'K', label: 'Margin', formula: "'Dashboard'!G15", numFmt: '0.0%' },
      { startCol: 'L', endCol: 'N', label: 'Stock Value', formula: "'Dashboard'!C18", numFmt: curFmt },
      { startCol: 'O', endCol: 'Q', label: 'Low / Out SKUs', formula: "'Dashboard'!D18", numFmt: '#,##0' },
      { startCol: 'R', endCol: 'T', label: 'Customers', formula: "'Dashboard'!E18", numFmt: '#,##0' },
    ]
  );
  styleTableHeader(
    wsInventory,
    4,
    [
      'SKU',
      'Product Name',
      'Category',
      'Supplier',
      'Unit',
      'Qty Stocked',
      'Reorder Level',
      'Unit Cost',
      'Selling Price',
      'Stock Value',
      'Location',
      'Status',
      'Notes',
      'Purchased Qty',
      'Sold Qty (Sales)',
      'Gross Margin %',
      'Reorder Qty (Auto)',
      'Est. Retail Val (Auto)',
      'Est. Profit (Auto)',
      'Left in Stock (Auto)',
    ],
    [13, 26, 16, 22, 11, 12, 13, 13, 13, 14, 14, 14, 22, 14, 14, 14, 14, 16, 15, 16]
  );

  const invPurchasedMap = computePurchasedQtyMap(orderedInventory, purchases);
  for (let r = 5; r <= maxInvRow; r += 1) {
    const item = orderedInventory[r - 5];
    const row = wsInventory.getRow(r);
    row.getCell(1).value = {
      formula: `IF(B${r}="","",IF(TRIM('Settings'!$B$10)="","GRN-",'Settings'!$B$10)&TEXT(100+COUNTIF(INDEX($B:$B,5):B${r},"?*"),"000"))`,
      result: item?.sku || undefined,
    };
    row.getCell(2).value = item?.name ?? '';
    row.getCell(3).value = item?.category ?? '';
    row.getCell(4).value = item?.supplier ?? '';
    row.getCell(5).value = item?.unit ?? '';
    row.getCell(6).value = item ? item.quantity : null;
    row.getCell(7).value = item ? item.reorderLevel : null;
    row.getCell(8).value = item ? item.unitCost : null;
    row.getCell(9).value = item ? item.sellingPrice : null;
    row.getCell(10).value = { formula: `IF(AND(F${r}<>"",H${r}<>""),F${r}*H${r},"")`, result: item?.stockValue };
    row.getCell(11).value = item?.location ?? '';
    row.getCell(12).value = {
      formula: `IF(F${r}="","",IF(T${r}<=0,"Out of Stock",IF(T${r}<=IF(G${r}="",0,G${r}),"Low Stock","In Stock")))`,
      result: item?.status,
    };
    row.getCell(13).value = item?.notes ?? '';
    row.getCell(14).value = {
      formula: `IF(A${r}="","",SUMIFS('Stock Purchases'!$H$5:$H$${maxPurRow},'Stock Purchases'!$D$5:$D$${maxPurRow},A${r},'Stock Purchases'!$L$5:$L$${maxPurRow},"Received"))`,
      result: item ? (invPurchasedMap.get(item.id)?.receivedQty ?? 0) : undefined,
    };
    row.getCell(15).value = {
      formula: `IF(B${r}="","",SUMIFS('Sales'!$E$5:$E$${maxSaleRow},'Sales'!$D$5:$D$${maxSaleRow},B${r})+IF(AND(A${r}<>"",A${r}<>B${r}),SUMIFS('Sales'!$E$5:$E$${maxSaleRow},'Sales'!$D$5:$D$${maxSaleRow},A${r}),0))`,
    };
    row.getCell(16).value = {
      formula: `IF(AND(I${r}<>"",I${r}>0,H${r}<>""),(I${r}-H${r})/I${r},"")`,
    };
    row.getCell(17).value = {
      formula: `IF(F${r}="","",IF(T${r}<=IF(G${r}="",0,G${r}),MAX(IF(G${r}="",0,G${r})*2-T${r},0),0))`,
    };
    row.getCell(18).value = {
      formula: `IF(AND(F${r}<>"",I${r}<>""),F${r}*I${r},"")`,
    };
    row.getCell(19).value = {
      formula: `IF(AND(R${r}<>"",J${r}<>""),R${r}-J${r},"")`,
    };
    row.getCell(20).value = {
      formula: `IF(F${r}="","",F${r}-IF(O${r}="",0,O${r}))`,
    };

    for (let c = 1; c <= 20; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = {
        name: 'Calibri',
        size: 10,
        color: { argb: c >= 14 ? GREEN_MID : NAVY },
        bold: (c === 14 || c === 20) && Boolean(item),
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: (c >= 6 && c <= 10) || c >= 14 ? 'right' : 'left',
      };
      if (!item && r % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(8).numFmt = curFmt;
    row.getCell(9).numFmt = curFmt;
    row.getCell(10).numFmt = curFmt;
    row.getCell(14).numFmt = '#,##0.##';
    row.getCell(15).numFmt = '#,##0.##';
    row.getCell(16).numFmt = '0.0%';
    row.getCell(17).numFmt = '#,##0.##';
    row.getCell(18).numFmt = curFmt;
    row.getCell(19).numFmt = curFmt;
    row.getCell(20).numFmt = '#,##0.##';
    row.height = 20;
  }
  addRangeValidation(wsInventory, 'D', 5, maxInvRow, `'Suppliers'!$B$5:$B$${maxSupRow}`, true);

  const invTotalRow = wsInventory.getRow(maxInvRow + 1);
  invTotalRow.getCell(1).value = 'TOTAL';
  invTotalRow.getCell(6).value = { formula: `SUM(F5:F${maxInvRow})` };
  invTotalRow.getCell(10).value = { formula: `SUM(J5:J${maxInvRow})` };
  invTotalRow.getCell(14).value = { formula: `SUM(N5:N${maxInvRow})` };
  invTotalRow.getCell(15).value = { formula: `SUM(O5:O${maxInvRow})` };
  invTotalRow.getCell(17).value = { formula: `SUM(Q5:Q${maxInvRow})` };
  invTotalRow.getCell(18).value = { formula: `SUM(R5:R${maxInvRow})` };
  invTotalRow.getCell(19).value = { formula: `SUM(S5:S${maxInvRow})` };
  invTotalRow.getCell(20).value = { formula: `SUM(T5:T${maxInvRow})` };
  for (let c = 1; c <= 20; c += 1) {
    const cell = invTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
  }
  invTotalRow.getCell(6).alignment = { horizontal: 'right', vertical: 'middle' };
  invTotalRow.getCell(10).numFmt = curFmt;
  invTotalRow.getCell(10).alignment = { horizontal: 'right', vertical: 'middle' };
  invTotalRow.getCell(14).numFmt = '#,##0.##';
  invTotalRow.getCell(14).alignment = { horizontal: 'right', vertical: 'middle' };
  invTotalRow.getCell(15).numFmt = '#,##0.##';
  invTotalRow.getCell(15).alignment = { horizontal: 'right', vertical: 'middle' };
  invTotalRow.getCell(17).numFmt = '#,##0.##';
  invTotalRow.getCell(17).alignment = { horizontal: 'right', vertical: 'middle' };
  invTotalRow.getCell(18).numFmt = curFmt;
  invTotalRow.getCell(18).alignment = { horizontal: 'right', vertical: 'middle' };
  invTotalRow.getCell(19).numFmt = curFmt;
  invTotalRow.getCell(19).alignment = { horizontal: 'right', vertical: 'middle' };
  invTotalRow.getCell(20).numFmt = '#,##0.##';
  invTotalRow.getCell(20).alignment = { horizontal: 'right', vertical: 'middle' };
  invTotalRow.height = 24;
  wsInventory.autoFilter = `A4:T${maxInvRow}`;
  addListValidation(wsInventory, 'C', 5, maxInvRow, INVENTORY_CATEGORIES);
  addListValidation(wsInventory, 'E', 5, maxInvRow, PRODUCE_UNITS);

  // Per-item Summary: Quantity Stocked, Sold & Left in Stock (live from Inventory & Sales)
  const invSumTitleRow = maxInvRow + 3;
  wsInventory.mergeCells(`A${invSumTitleRow}:I${invSumTitleRow}`);
  const invSumTitle = wsInventory.getCell(`A${invSumTitleRow}`);
  invSumTitle.value = 'ITEM SUMMARY — QUANTITY SOLD & LEFT IN STOCK (STOCKED MINUS SOLD)';
  invSumTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  invSumTitle.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
  invSumTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsInventory.getRow(invSumTitleRow).height = 22;

  const invSumHdrRow = invSumTitleRow + 1;
  const invSumHeaders = [
    'SKU',
    'Item Name',
    'Category',
    'Sales Revenue',
    'Unit',
    'Qty Stocked',
    'Qty Sold',
    'Left in Stock',
    'Stock Status',
  ];
  invSumHeaders.forEach((lbl, idx) => {
    const cell = wsInventory.getRow(invSumHdrRow).getCell(idx + 1);
    cell.value = lbl;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
    cell.alignment = {
      vertical: 'middle',
      horizontal: idx === 3 || (idx >= 5 && idx <= 7) ? 'right' : 'left',
    };
  });
  wsInventory.getRow(invSumHdrRow).height = 21;

  const invSumFirstRow = invSumHdrRow + 1;
  const invSumCount = maxInvRow - 4;
  const invSumLastRow = invSumFirstRow + invSumCount - 1;
  for (let i = 0; i < invSumCount; i += 1) {
    const invR = 5 + i;
    const sr = invSumFirstRow + i;
    const row = wsInventory.getRow(sr);
    row.getCell(1).value = { formula: `IF(B${invR}="","",A${invR})` };
    row.getCell(2).value = { formula: `IF(B${invR}="","",B${invR})` };
    row.getCell(3).value = { formula: `IF(B${invR}="","",C${invR})` };
    row.getCell(4).value = {
      formula: `IF(B${invR}="","",SUMIFS('Sales'!$J$5:$J$${maxSaleRow},'Sales'!$D$5:$D$${maxSaleRow},B${invR})+IF(AND(A${invR}<>"",A${invR}<>B${invR}),SUMIFS('Sales'!$J$5:$J$${maxSaleRow},'Sales'!$D$5:$D$${maxSaleRow},A${invR}),0))`,
    };
    row.getCell(5).value = { formula: `IF(B${invR}="","",E${invR})` };
    row.getCell(6).value = { formula: `IF(B${invR}="","",F${invR})` };
    row.getCell(7).value = { formula: `IF(B${invR}="","",O${invR})` };
    row.getCell(8).value = {
      formula: `IF(B${invR}="","",IF(F${sr}="",0,F${sr})-IF(G${sr}="",0,G${sr}))`,
    };
    row.getCell(9).value = { formula: `IF(B${invR}="","",L${invR})` };
    for (let c = 1; c <= 9; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: c === 7 || c === 8 ? GREEN_MID : NAVY } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 4 || (c >= 6 && c <= 8) ? 'right' : 'left',
      };
      if (i % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(4).numFmt = curFmt;
    row.getCell(6).numFmt = '#,##0.##';
    row.getCell(7).numFmt = '#,##0.##';
    row.getCell(8).numFmt = '#,##0.##';
    row.height = 19;
  }

  const invSumTotRow = wsInventory.getRow(invSumLastRow + 1);
  invSumTotRow.getCell(1).value = 'SUMMARY TOTAL';
  invSumTotRow.getCell(4).value = { formula: `SUM(D${invSumFirstRow}:D${invSumLastRow})` };
  invSumTotRow.getCell(6).value = { formula: `SUM(F${invSumFirstRow}:F${invSumLastRow})` };
  invSumTotRow.getCell(7).value = { formula: `SUM(G${invSumFirstRow}:G${invSumLastRow})` };
  invSumTotRow.getCell(8).value = { formula: `SUM(H${invSumFirstRow}:H${invSumLastRow})` };
  for (let c = 1; c <= 9; c += 1) {
    const cell = invSumTotRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
    if (c === 4 || (c >= 6 && c <= 8)) {
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }
  invSumTotRow.getCell(4).numFmt = curFmt;
  invSumTotRow.getCell(6).numFmt = '#,##0.##';
  invSumTotRow.getCell(7).numFmt = '#,##0.##';
  invSumTotRow.getCell(8).numFmt = '#,##0.##';
  invSumTotRow.height = 22;

  // -------------------------------------------------------------------------
  // 05. CUSTOMERS SHEET
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsCustomers,
    'O',
    'Customers',
    businessName,
    'Customer ID & Selector (col O) auto-generate so Sales, POS & Credit dropdowns list every company and individual customer.',
    true,
    {
      label: '＋ Open Data Entry Form',
      macroName: 'OpenCustomerEntryForm',
      targetRef: `#'Customers'!A${5 + customers.length}`,
      spanCols: 2,
    },
    [
      { startCol: 'C', endCol: 'D', label: 'Revenue', formula: "'Dashboard'!C15", numFmt: curFmt },
      { startCol: 'E', endCol: 'F', label: 'Expenses', formula: "'Dashboard'!E15", numFmt: curFmt },
      { startCol: 'G', endCol: 'H', label: 'Net Profit', formula: "'Dashboard'!F15", numFmt: curFmt, highlight: true },
      { startCol: 'I', endCol: 'J', label: 'Debtors Owed', formula: "'Dashboard'!E21", numFmt: curFmt },
      { startCol: 'K', endCol: 'L', label: 'Active Clients', formula: "'Dashboard'!E18", numFmt: '#,##0' },
      { startCol: 'M', endCol: 'N', label: 'Low / Out SKUs', formula: "'Dashboard'!D18", numFmt: '#,##0' },
    ]
  );
  styleTableHeader(
    wsCustomers,
    4,
    [
      'Customer ID',
      'Contact Name',
      'Company',
      'Email',
      'Phone',
      'Location',
      'Segment',
      'Status',
      'Linked Sales',
      'Notes',
      'Credit Owed (Auto)',
      'Unpaid Invoices',
      'POS Spend (Auto)',
      'Total Spend (Auto)',
      'Customer Selector (Auto)',
    ],
    [13, 20, 24, 24, 17, 18, 13, 12, 15, 22, 16, 14, 15, 16, 24]
  );

  for (let r = 5; r <= maxCustRow; r += 1) {
    const cu = customers[r - 5];
    const row = wsCustomers.getRow(r);
    row.getCell(1).value = cu
      ? cu.code
      : {
          formula: `IF(AND(B${r}="",C${r}=""),"","CUS-"&TEXT(ROW()-4,"000"))`,
        };
    row.getCell(2).value = cu?.name ?? '';
    row.getCell(3).value = cu?.company ?? '';
    row.getCell(4).value = cu?.email ?? '';
    row.getCell(5).value = cu?.phone ?? '';
    row.getCell(6).value = cu?.location ?? '';
    row.getCell(7).value = cu?.segment ?? '';
    row.getCell(8).value = cu?.status ?? '';
    row.getCell(9).value = {
      formula: `IF(AND(B${r}="",C${r}=""),"",IF(C${r}<>"",SUMIF('Sales'!$C$5:$C$${maxSaleRow},C${r},'Sales'!$J$5:$J$${maxSaleRow}),0)+IF(AND(B${r}<>"",B${r}<>C${r}),SUMIF('Sales'!$C$5:$C$${maxSaleRow},B${r},'Sales'!$J$5:$J$${maxSaleRow}),0))`,
    };
    row.getCell(10).value = cu?.notes ?? '';
    row.getCell(11).value = {
      formula: `IF(AND(B${r}="",C${r}=""),"",IF(C${r}<>"",SUMIFS('Credit & Debtors'!$I$5:$I$${maxCredRow},'Credit & Debtors'!$D$5:$D$${maxCredRow},C${r}),0)+IF(AND(B${r}<>"",B${r}<>C${r}),SUMIFS('Credit & Debtors'!$I$5:$I$${maxCredRow},'Credit & Debtors'!$D$5:$D$${maxCredRow},B${r}),0))`,
    };
    row.getCell(12).value = {
      formula: `IF(AND(B${r}="",C${r}=""),"",COUNTIFS('Sales'!$C$5:$C$${maxSaleRow},IF(C${r}<>"",C${r},B${r}),'Sales'!$L$5:$L$${maxSaleRow},"Pending")+COUNTIFS('Sales'!$C$5:$C$${maxSaleRow},IF(C${r}<>"",C${r},B${r}),'Sales'!$L$5:$L$${maxSaleRow},"Overdue"))`,
    };
    row.getCell(13).value = {
      formula: `IF(AND(B${r}="",C${r}=""),"",IF(C${r}<>"",SUMIF('POS & EFRIS'!$D$5:$D$${maxPosRow},C${r},'POS & EFRIS'!$I$5:$I$${maxPosRow}),0)+IF(AND(B${r}<>"",B${r}<>C${r}),SUMIF('POS & EFRIS'!$D$5:$D$${maxPosRow},B${r},'POS & EFRIS'!$I$5:$I$${maxPosRow}),0))`,
    };
    row.getCell(14).value = {
      formula: `IF(AND(B${r}="",C${r}=""),"",IF(I${r}="",0,I${r})+IF(M${r}="",0,M${r}))`,
    };
    row.getCell(15).value = {
      formula: `IF(AND(B${r}="",C${r}=""),"",IF(TRIM(C${r})<>"",C${r},B${r}))`,
    };

    for (let c = 1; c <= 15; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: c === 9 || c >= 11 ? GREEN_MID : NAVY } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 9 || (c >= 11 && c <= 14) ? 'right' : 'left',
      };
      if (!cu && r % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(9).numFmt = curFmt;
    row.getCell(11).numFmt = curFmt;
    row.getCell(12).numFmt = '#,##0';
    row.getCell(13).numFmt = curFmt;
    row.getCell(14).numFmt = curFmt;
    row.height = 20;
  }

  const custTotalRow = wsCustomers.getRow(maxCustRow + 1);
  custTotalRow.getCell(1).value = 'TOTAL';
  custTotalRow.getCell(9).value = { formula: `SUM(I5:I${maxCustRow})` };
  custTotalRow.getCell(11).value = { formula: `SUM(K5:K${maxCustRow})` };
  custTotalRow.getCell(12).value = { formula: `SUM(L5:L${maxCustRow})` };
  custTotalRow.getCell(13).value = { formula: `SUM(M5:M${maxCustRow})` };
  custTotalRow.getCell(14).value = { formula: `SUM(N5:N${maxCustRow})` };
  for (let c = 1; c <= 15; c += 1) {
    const cell = custTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
  }
  [9, 11, 13, 14].forEach((c) => {
    custTotalRow.getCell(c).numFmt = curFmt;
    custTotalRow.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
  });
  custTotalRow.getCell(12).numFmt = '#,##0';
  custTotalRow.getCell(12).alignment = { horizontal: 'right', vertical: 'middle' };
  custTotalRow.height = 24;

  wsCustomers.autoFilter = `A4:O${maxCustRow}`;
  addListValidation(wsCustomers, 'G', 5, maxCustRow, CUSTOMER_SEGMENTS);
  addListValidation(wsCustomers, 'H', 5, maxCustRow, CUSTOMER_STATUSES);

  // -------------------------------------------------------------------------
  // 05b. SUPPLIERS SHEET (Ranked most-used first; feeds Stock & Inventory dropdowns)
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsSuppliers,
    'M',
    'Suppliers Directory',
    businessName,
    'Most-used suppliers are listed first to feed Stock Purchases & Inventory dropdowns. New supplier names typed there auto-add here via VBA.',
    true,
    {
      label: '＋ Open Purchase Form',
      macroName: 'OpenPurchaseEntryForm',
      targetRef: `#'Stock Purchases'!A${5 + purchases.length}`,
      spanCols: 2,
    },
    [
      { startCol: 'C', endCol: 'D', label: 'Revenue', formula: "'Dashboard'!C15", numFmt: curFmt },
      { startCol: 'E', endCol: 'F', label: 'Expenses', formula: "'Dashboard'!E15", numFmt: curFmt },
      { startCol: 'G', endCol: 'H', label: 'Net Profit', formula: "'Dashboard'!F15", numFmt: curFmt, highlight: true },
      { startCol: 'I', endCol: 'J', label: 'Stock Value', formula: "'Dashboard'!C18", numFmt: curFmt },
      { startCol: 'K', endCol: 'L', label: 'Suppliers', formula: `COUNTA(B5:B${maxSupRow})`, numFmt: '#,##0' },
    ]
  );
  styleTableHeader(
    wsSuppliers,
    4,
    [
      'Supplier ID',
      'Supplier Name',
      'Contact Person',
      'Phone',
      'Email',
      'Location',
      'Category',
      'Status',
      'POs (Auto)',
      'SKUs (Auto)',
      'Total Purchased',
      'Total Uses',
      'Notes',
    ],
    [13, 26, 20, 17, 24, 18, 18, 12, 12, 12, 16, 12, 26]
  );

  for (let r = 5; r <= maxSupRow; r += 1) {
    const sup = supplierRows[r - 5];
    const row = wsSuppliers.getRow(r);
    row.getCell(1).value = sup
      ? sup.code
      : {
          formula: `IF(B${r}="","","SUP-"&TEXT(ROW()-4,"000"))`,
        };
    row.getCell(2).value = sup?.name ?? '';
    row.getCell(3).value = sup?.contactPerson ?? '';
    row.getCell(4).value = sup?.phone ?? '';
    row.getCell(5).value = sup?.email ?? '';
    row.getCell(6).value = sup?.location ?? '';
    row.getCell(7).value = sup?.category ?? '';
    row.getCell(8).value = sup?.status ?? '';
    row.getCell(9).value = {
      formula: `IF(B${r}="","",COUNTIF('Stock Purchases'!$C$5:$C$${maxPurRow},B${r}))`,
    };
    row.getCell(10).value = {
      formula: `IF(B${r}="","",COUNTIF('Inventory'!$D$5:$D$${maxInvRow},B${r}))`,
    };
    row.getCell(11).value = {
      formula: `IF(B${r}="","",SUMIFS('Stock Purchases'!$J$5:$J$${maxPurRow},'Stock Purchases'!$C$5:$C$${maxPurRow},B${r},'Stock Purchases'!$L$5:$L$${maxPurRow},"<>Cancelled"))`,
    };
    row.getCell(12).value = {
      formula: `IF(B${r}="","",IF(I${r}="",0,I${r})+IF(J${r}="",0,J${r}))`,
    };
    row.getCell(13).value = sup?.notes ?? '';

    for (let c = 1; c <= 13; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = {
        name: 'Calibri',
        size: 10,
        color: { argb: c >= 9 && c <= 12 ? GREEN_MID : NAVY },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c >= 9 && c <= 12 ? 'right' : 'left',
      };
      if (!sup && r % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(9).numFmt = '#,##0';
    row.getCell(10).numFmt = '#,##0';
    row.getCell(11).numFmt = curFmt;
    row.getCell(12).numFmt = '#,##0';
    row.height = 20;
  }

  const supTotalRow = wsSuppliers.getRow(maxSupRow + 1);
  supTotalRow.getCell(1).value = 'TOTAL';
  supTotalRow.getCell(9).value = { formula: `SUM(I5:I${maxSupRow})` };
  supTotalRow.getCell(10).value = { formula: `SUM(J5:J${maxSupRow})` };
  supTotalRow.getCell(11).value = { formula: `SUM(K5:K${maxSupRow})` };
  supTotalRow.getCell(12).value = { formula: `SUM(L5:L${maxSupRow})` };
  for (let c = 1; c <= 13; c += 1) {
    const cell = supTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
  }
  [9, 10, 12].forEach((c) => {
    supTotalRow.getCell(c).numFmt = '#,##0';
    supTotalRow.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
  });
  supTotalRow.getCell(11).numFmt = curFmt;
  supTotalRow.getCell(11).alignment = { horizontal: 'right', vertical: 'middle' };
  supTotalRow.height = 24;

  wsSuppliers.autoFilter = `A4:M${maxSupRow}`;
  addListValidation(wsSuppliers, 'G', 5, maxSupRow, INVENTORY_CATEGORIES);
  addListValidation(wsSuppliers, 'H', 5, maxSupRow, SUPPLIER_STATUSES);

  // -------------------------------------------------------------------------
  // 06. TEAM & PAYROLL SHEET
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsStaff,
    'N',
    'Team & Payroll',
    businessName,
    'Employee ID auto-generates on new rows. Est. Monthly Pay, Login Role (from Users) & POS Sales Logged (from POS & EFRIS) update automatically.',
    true,
    {
      label: '＋ Open Data Entry Form',
      macroName: 'OpenStaffEntryForm',
      targetRef: `#'Team & Payroll'!A${5 + staff.length}`,
      spanCols: 2,
    },
    [
      { startCol: 'C', endCol: 'D', label: 'Revenue', formula: "'Dashboard'!C15", numFmt: curFmt },
      { startCol: 'E', endCol: 'F', label: 'Expenses', formula: "'Dashboard'!E15", numFmt: curFmt },
      { startCol: 'G', endCol: 'H', label: 'Net Profit', formula: "'Dashboard'!F15", numFmt: curFmt, highlight: true },
      { startCol: 'I', endCol: 'J', label: 'Payroll / Mo', formula: "'Dashboard'!G18", numFmt: curFmt },
      { startCol: 'K', endCol: 'L', label: 'Stock Value', formula: "'Dashboard'!C18", numFmt: curFmt },
      { startCol: 'M', endCol: 'N', label: 'Low / Out SKUs', formula: "'Dashboard'!D18", numFmt: '#,##0' },
    ]
  );
  styleTableHeader(
    wsStaff,
    4,
    [
      'Employee ID',
      'Full Name',
      'Role / Title',
      'Department',
      'Email',
      'Phone',
      'Pay Rate',
      'Frequency',
      'Est. Monthly Pay',
      'Status',
      'Start Date',
      'Notes',
      'Login Role (Auto)',
      'POS Sales (Auto)',
    ],
    [13, 22, 22, 16, 26, 17, 13, 13, 16, 12, 13, 22, 15, 16]
  );

  for (let r = 5; r <= maxStaffRow; r += 1) {
    const st = staff[r - 5];
    const row = wsStaff.getRow(r);
    row.getCell(1).value = st
      ? st.employeeCode
      : {
          formula: `IF(B${r}="","","EMP-"&TEXT(ROW()-4,"00"))`,
        };
    row.getCell(2).value = st?.fullName ?? '';
    row.getCell(3).value = st?.role ?? '';
    row.getCell(4).value = st?.department ?? '';
    row.getCell(5).value = st?.email ?? '';
    row.getCell(6).value = st?.phone ?? '';
    row.getCell(7).value = st ? st.payRate : null;
    row.getCell(8).value = st?.payFrequency ?? '';
    row.getCell(9).value = {
      formula: `IF(G${r}="","",IF(H${r}="Bi-Weekly",G${r}*2.1667,IF(H${r}="Hourly",G${r}*160,G${r})))`,
    };
    row.getCell(10).value = st?.status ?? '';
    row.getCell(11).value = st?.startDate ?? '';
    row.getCell(12).value = st?.notes ?? '';
    row.getCell(13).value = {
      formula: `IF(B${r}="","",IFERROR(INDEX('Users'!$C$5:$C$${maxUsersRow},MATCH(B${r},'Users'!$B$5:$B$${maxUsersRow},0)),"—"))`,
    };
    row.getCell(14).value = {
      formula: `IF(B${r}="","",SUMIF('POS & EFRIS'!$F$5:$F$${maxPosRow},B${r},'POS & EFRIS'!$I$5:$I$${maxPosRow}))`,
    };

    for (let c = 1; c <= 14; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: c === 9 || c >= 13 ? GREEN_MID : NAVY } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 7 || c === 9 || c === 14 ? 'right' : c === 13 ? 'center' : 'left',
      };
      if (!st && r % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(7).numFmt = curFmt;
    row.getCell(9).numFmt = curFmt;
    row.getCell(14).numFmt = curFmt;
    row.height = 20;
  }

  const staffTotalRow = wsStaff.getRow(maxStaffRow + 1);
  staffTotalRow.getCell(1).value = 'ACTIVE MONTHLY TOTAL';
  staffTotalRow.getCell(9).value = {
    formula: `SUMIF(J5:J${maxStaffRow},"Active",I5:I${maxStaffRow})`,
  };
  staffTotalRow.getCell(14).value = { formula: `SUM(N5:N${maxStaffRow})` };
  for (let c = 1; c <= 14; c += 1) {
    const cell = staffTotalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
  }
  staffTotalRow.getCell(9).numFmt = curFmt;
  staffTotalRow.getCell(9).alignment = { horizontal: 'right', vertical: 'middle' };
  staffTotalRow.getCell(14).numFmt = curFmt;
  staffTotalRow.getCell(14).alignment = { horizontal: 'right', vertical: 'middle' };
  staffTotalRow.height = 24;
  wsStaff.autoFilter = `A4:N${maxStaffRow}`;
  addListValidation(wsStaff, 'D', 5, maxStaffRow, STAFF_DEPARTMENTS);
  addListValidation(wsStaff, 'H', 5, maxStaffRow, PAY_FREQUENCIES);
  addListValidation(wsStaff, 'J', 5, maxStaffRow, STAFF_STATUSES);

  // -------------------------------------------------------------------------
  // 07. BUSINESS PROFILE SHEET
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsProfile,
    'C',
    'Business Profile & Details',
    businessName,
    'Edit any highlighted cell in Column B below to update your company record.',
    true,
    {
      label: '＋ Edit Profile Form',
      macroName: 'OpenBusinessProfileForm',
      targetRef: "#'Business Profile'!B5",
      spanCols: 1,
    },
    undefined,
    dashboardSummaryFormula
  );
  styleTableHeader(wsProfile, 4, ['Field', 'Editable Form Input (Value)', 'Notes / Guidance'], [28, 48, 36]);

  const profileRows: [string, string, string][] = [
    ['Business Legal Name', profile?.businessName || '', 'Shown in header & Dashboard'],
    ['Trading / Short Name', profile?.tradingName || '', 'Optional short display name'],
    ['Tagline / Offering', profile?.tagline || '', 'One-line business summary'],
    ['Industry / Sector', profile?.industry || '', 'Primary sector'],
    ['Entity Type', profile?.businessType || '', 'e.g. LLC, Ltd, Sole Prop'],
    ['Operating Status', profile?.operatingStatus || 'Open', 'Open / By Appointment / Seasonal / Closed'],
    ['Registration / License No.', profile?.registrationNumber || '', 'Official company registration ID'],
    ['Tax / VAT / EIN ID', profile?.taxId || '', 'Shown on invoices & reports'],
    ['Founded Year', profile?.foundedYear || '', 'Year established'],
    ['Reporting Currency', currency, 'Used across dashboard KPIs'],
    ['Street Address', profile?.streetAddress || '', 'Primary operating street address'],
    ['City / Town', profile?.city || '', 'City'],
    ['State / Region', profile?.stateRegion || '', 'State, province, or county'],
    ['Postal / ZIP Code', profile?.postalCode || '', 'Postal code'],
    ['Country', profile?.country || '', 'Country'],
    ['Business Phone', profile?.phone || '', 'Main contact line'],
    ['Business Email', profile?.email || '', 'Official contact email'],
    ['Website', profile?.website || '', 'Company URL'],
    ['Business Hours', profile?.businessHours || '', 'Operating schedule'],
    ['Owner / Manager Name', profile?.ownerName || '', 'Primary contact person'],
    ['Bank / Payment Info', profile?.bankInfo || '', 'Settlement instructions'],
    ['Standard Invoice Terms', profile?.invoiceTerms || '', 'Default payment terms'],
  ];

  profileRows.forEach(([label, val, note], idx) => {
    const r = 5 + idx;
    const row = wsProfile.getRow(r);
    row.getCell(1).value = label;
    row.getCell(2).value = val;
    row.getCell(3).value = note;
    row.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_BG } };
    row.getCell(2).font = { name: 'Calibri', size: 10, color: { argb: GREEN_DARK } };
    row.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_LIGHT } };
    row.getCell(3).font = { name: 'Calibri', size: 9, italic: true, color: { argb: MUTED_TEXT } };
    row.getCell(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
    [1, 2, 3].forEach((c) => {
      row.getCell(c).border =
        c === 2
          ? {
              top: { style: 'thin', color: { argb: GREEN_MID } },
              left: { style: 'thin', color: { argb: GREEN_MID } },
              bottom: { style: 'thin', color: { argb: GREEN_MID } },
              right: { style: 'thin', color: { argb: GREEN_MID } },
            }
          : thinBorder;
      row.getCell(c).alignment = { vertical: 'middle', wrapText: true, indent: 1 };
    });
    row.height = 22;
  });

  // Add Operating Status dropdown on row 10 (index 5)
  addListValidation(wsProfile, 'B', 10, 10, OPERATING_STATUSES);

  // Auto-calculated summary rows on Business Profile (feeds Settings, Dashboard & Login)
  const profileAutoRows: [string, { formula: string; result?: string }, string][] = [
    [
      'Full Address Preview (Auto)',
      {
        formula:
          `IF(TRIM(B15&B16&B17&B18&B19)="","",MID(IF(B15="","",", "&B15)&IF(B16="","",", "&B16)&IF(B17="","",", "&B17)&IF(B18="","",", "&B18)&IF(B19="","",", "&B19),3,500))`,
        result: fullAddress || '',
      },
      'Auto-linked to Settings, Dashboard & Login',
    ],
    [
      'Profile Completeness (Auto)',
      {
        formula: `COUNTA(B5:B26)&" / 22 fields ("&TEXT(COUNTA(B5:B26)/22,"0%")&")"`,
      },
      'Live completion meter for business details',
    ],
  ];
  profileAutoRows.forEach(([label, val, note], idx) => {
    const r = 27 + idx;
    const row = wsProfile.getRow(r);
    row.getCell(1).value = label;
    row.getCell(2).value = val;
    row.getCell(3).value = note;
    row.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: GREEN_DARK } };
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    row.getCell(2).font = { name: 'Calibri', size: 10, bold: true, color: { argb: GREEN_MID } };
    row.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL_LIGHT } };
    row.getCell(3).font = { name: 'Calibri', size: 9, italic: true, color: { argb: MUTED_TEXT } };
    row.getCell(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
    [1, 2, 3].forEach((c) => {
      row.getCell(c).border = thinBorder;
      row.getCell(c).alignment = { vertical: 'middle', wrapText: true, indent: 1 };
    });
    row.height = 22;
  });

  // -------------------------------------------------------------------------
  // 08. SETTINGS SHEET (Linked live to Business Profile; read by Login & VBA)
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsSettings,
    'C',
    'Workbook Settings (Macro Configuration)',
    businessName,
    'Rows marked (Auto) link directly from Business Profile; edit green cells in Column B to customize portal & prefixes.',
    true,
    {
      label: '＋ Edit Settings Form',
      macroName: 'OpenSettingsForm',
      targetRef: "#'Settings'!B7",
      spanCols: 1,
    },
    undefined,
    dashboardSummaryFormula
  );
  styleTableHeader(wsSettings, 4, ['Setting Key', 'Value (Editable / Auto-Linked)', 'Description'], [32, 52, 46]);

  const settingRows: { key: string; val: ExcelJS.CellValue; desc: string; auto?: boolean }[] = [
    {
      key: 'Business Name',
      val: {
        formula: `IF('Business Profile'!B5="","${escFormulaStr(businessName)}",'Business Profile'!B5)`,
        result: businessName,
      },
      desc: 'Auto-linked from Business Profile (feeds Login & Password headers)',
      auto: true,
    },
    {
      key: 'Location',
      val: {
        formula: `IF('Business Profile'!B27="","${escFormulaStr(resolvedLocation)}",'Business Profile'!B27)`,
        result: resolvedLocation,
      },
      desc: 'Auto-linked from Business Profile address (feeds Login page)',
      auto: true,
    },
    {
      key: 'Welcome Message',
      val: welcomeMessage || DEFAULT_WELCOME_MESSAGE,
      desc: 'Shown after Good morning / afternoon / evening',
    },
    {
      key: 'Currency',
      val: {
        formula: `IF('Business Profile'!B14="","${escFormulaStr(currency)}",'Business Profile'!B14)`,
        result: currency,
      },
      desc: 'Auto-linked from Business Profile reporting currency',
      auto: true,
    },
    {
      key: 'Receipt Prefix',
      val: 'RCP-',
      desc: 'Auto-prefix used for blank Invoice rows & NewGrainReceipt macro',
    },
    {
      key: 'SKU Prefix',
      val: 'GRN-',
      desc: 'Auto-prefix used for blank Inventory SKU rows',
    },
    {
      key: 'Security Footer',
      val: 'Secure access | All sign-in activity is recorded',
      desc: 'Displayed at the bottom of login & password windows',
    },
    {
      key: 'Admin Username',
      val: profile?.email || 'admin',
      desc: 'Authorized username checked by Excel VBA sign-in macro',
    },
    {
      key: 'Admin Password (Change Me)',
      val: '',
      desc: 'Leave blank until first open in Excel; macro prompts setup',
    },
    {
      key: 'Last Exported',
      val: new Date().toISOString().slice(0, 19).replace('T', ' '),
      desc: 'Timestamp of last export from the web workbook',
    },
    {
      key: 'Contact Phone',
      val: {
        formula: `IF('Business Profile'!B20="","${escFormulaStr(resolvedPhone)}",'Business Profile'!B20)`,
        result: resolvedPhone,
      },
      desc: 'Auto-linked from Business Profile phone (feeds Login support card)',
      auto: true,
    },
    {
      key: 'System Title',
      val: {
        formula: `IF('Business Profile'!B7="","${escFormulaStr(resolvedSystem)}",'Business Profile'!B7)`,
        result: resolvedSystem,
      },
      desc: 'Auto-linked from Business Profile tagline (feeds Login brand panel)',
      auto: true,
    },
    {
      key: 'Active Users Summary (Auto)',
      val: {
        formula: `COUNTIF('Users'!E5:E${maxUsersRow},"Active")&" active / "&COUNTIF('Users'!A5:A${maxUsersRow},"?*")&" total profiles"`,
      },
      desc: 'Auto-calculated from Users sheet',
      auto: true,
    },
    {
      key: 'Workbook Record Total (Auto)',
      val: {
        formula: `COUNTIF('Sales'!D5:D${maxSaleRow},"?*")+COUNTIF('Stock Purchases'!D5:D${maxPurRow},"?*")+COUNTIF('Expenses'!C5:C${maxExpRow},"?*")+COUNTIF('Inventory'!B5:B${maxInvRow},"?*")+COUNTIF('Customers'!B5:B${maxCustRow},"?*")+COUNTIF('Team & Payroll'!B5:B${maxStaffRow},"?*")+COUNTIF('POS & EFRIS'!D5:D${maxPosRow},"?*")+COUNTIF('Credit & Debtors'!D5:D${maxCredRow},"?*")`,
      },
      desc: 'Total active records across all operational ledger sheets',
      auto: true,
    },
  ];

  settingRows.forEach(({ key, val, desc, auto }, idx) => {
    const r = 5 + idx;
    const row = wsSettings.getRow(r);
    row.getCell(1).value = key;
    row.getCell(2).value = val;
    row.getCell(3).value = desc;
    row.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: GREEN_DARK } };
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_BG } };
    row.getCell(2).font = { name: 'Calibri', size: 10, bold: Boolean(auto), color: { argb: auto ? GREEN_MID : GREEN_DARK } };
    row.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: auto ? HEADER_SUB : GREEN_LIGHT } };
    row.getCell(3).font = { name: 'Calibri', size: 9, italic: true, color: { argb: MUTED_TEXT } };
    row.getCell(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
    [1, 2, 3].forEach((c) => {
      row.getCell(c).border =
        c === 2
          ? {
              top: { style: 'thin', color: { argb: GREEN_MID } },
              left: { style: 'thin', color: { argb: GREEN_MID } },
              bottom: { style: 'thin', color: { argb: GREEN_MID } },
              right: { style: 'thin', color: { argb: GREEN_MID } },
            }
          : thinBorder;
      row.getCell(c).alignment = { vertical: 'middle', wrapText: true, indent: 1 };
    });
    row.height = 24;
  });

  // -------------------------------------------------------------------------
  // 09. AUDIT LOG SHEET (Records sign-in and password activity from VBA)
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsAudit,
    'F',
    'Sign-In & Activity Audit Log',
    businessName,
    'All sign-in & admin activity is recorded automatically. User Role auto-fills from the Users sheet.',
    true,
    undefined,
    undefined,
    dashboardSummaryFormula
  );
  styleTableHeader(
    wsAudit,
    4,
    ['Timestamp', 'Username', 'Action', 'Outcome', 'Notes', 'User Role (Auto)'],
    [22, 26, 20, 16, 44, 17]
  );

  const initialAuditRow = wsAudit.getRow(5);
  initialAuditRow.getCell(1).value = new Date().toISOString().slice(0, 19).replace('T', ' ');
  initialAuditRow.getCell(2).value = profile?.email || 'owner';
  initialAuditRow.getCell(3).value = 'Workbook Export';
  initialAuditRow.getCell(4).value = 'Success';
  initialAuditRow.getCell(5).value = 'Exported macro-ready workbook from web app';
  initialAuditRow.getCell(6).value = {
    formula: `IF(B5="","",IFERROR(INDEX('Users'!$C$5:$C$${maxUsersRow},MATCH(B5,'Users'!$A$5:$A$${maxUsersRow},0)),IFERROR(INDEX('Users'!$C$5:$C$${maxUsersRow},MATCH(B5,'Users'!$B$5:$B$${maxUsersRow},0)),"System")))`,
  };
  for (let c = 1; c <= 6; c += 1) {
    const cell = initialAuditRow.getCell(c);
    cell.border = thinBorder;
    cell.font = { name: 'Calibri', size: 10, color: { argb: c === 6 ? GREEN_MID : GREEN_DARK } };
    cell.alignment = { vertical: 'middle', indent: 1, horizontal: c === 6 ? 'center' : 'left' };
  }
  initialAuditRow.height = 22;

  for (let r = 6; r <= 30; r += 1) {
    const row = wsAudit.getRow(r);
    row.getCell(6).value = {
      formula: `IF(B${r}="","",IFERROR(INDEX('Users'!$C$5:$C$${maxUsersRow},MATCH(B${r},'Users'!$A$5:$A$${maxUsersRow},0)),IFERROR(INDEX('Users'!$C$5:$C$${maxUsersRow},MATCH(B${r},'Users'!$B$5:$B$${maxUsersRow},0)),"System")))`,
    };
    for (let c = 1; c <= 6; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: c === 6 ? GREEN_MID : GREEN_DARK } };
      cell.alignment = { vertical: 'middle', indent: 1, horizontal: c === 6 ? 'center' : 'left' };
      if (r % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBF9' } };
      }
    }
    row.height = 20;
  }

  const auditTotRow = wsAudit.getRow(31);
  auditTotRow.getCell(1).value = 'SUMMARY';
  auditTotRow.getCell(2).value = { formula: `"Total Events: "&COUNTIF(A5:A30,"?*")` };
  auditTotRow.getCell(3).value = { formula: `"Success: "&COUNTIF(D5:D30,"Success")` };
  auditTotRow.getCell(4).value = { formula: `"Failed: "&(COUNTIF(D5:D30,"Failed")+COUNTIF(D5:D30,"Denied"))` };
  for (let c = 1; c <= 6; c += 1) {
    const cell = auditTotRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
    cell.alignment = { vertical: 'middle', indent: 1 };
  }
  auditTotRow.height = 24;
  wsAudit.autoFilter = 'A4:F30';

  // -------------------------------------------------------------------------
  // 10. VBA MACROS GUIDE SHEET (Convert .xlsx -> .xlsm safely in Excel)
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsMacros,
    'B',
    'VBA Macro Guide & .XLSM Setup',
    businessName,
    'Because browsers cannot compile binary vbaProject.bin streams directly, import the downloaded .bas file in Excel and Save As .xlsm.',
    true,
    undefined,
    undefined,
    dashboardSummaryFormula
  );
  styleTableHeader(wsMacros, 4, ['Section / Step', 'Instructions & Ready-to-Paste VBA Code'], [28, 108]);

  const vbaGuideRows: [string, string, number][] = [
    [
      'Step 1: Import .bas File',
      'In the web app header, click "VBA (.bas)" to download modGrainRetailMacros.bas. Open this workbook in Microsoft Excel, press Alt + F11, click File -> Import File..., and choose the .bas file.',
      44,
    ],
    [
      'Step 2: Save As .XLSM',
      'Close the VBA Editor, click File -> Save As, change file type to "Excel Macro-Enabled Workbook (*.xlsm)", and click Save. Re-open the .xlsm file and click "Enable Content" to activate macros.',
      44,
    ],
    [
      'Step 3: ThisWorkbook Code',
      THISWORKBOOK_SNIPPET,
      260,
    ],
    [
      'Step 4: Data Entry & Admin Forms',
      [
        'Every sheet has a "+ Open Data Entry Form" button in row 3. Run "BuildAllWorkbookForms" (Alt + F8) once on Windows Excel to design ALL styled green/gold UserForms automatically (with graceful InputBox fallback on Mac Excel):',
        '• Login -> SignInFromSheet (frmSignIn: Sign In, Change Password, Manage Users, Exit, 3-attempt lock)',
        '• Users -> ManageUsersFromLogin (frmUserManager: Admin add, reset password, deactivate/remove)',
        '• Sales -> OpenSalesEntryForm (frmSalesEntry with Customer & Inventory autofill)',
        '• Stock Purchases -> OpenPurchaseEntryForm (frmPurchaseEntry auto-syncs Inventory)',
        '• Expenses -> OpenExpenseEntryForm (frmExpenseEntry)',
        '• Inventory -> OpenInventoryEntryForm (frmInventoryEntry with Margin % preview)',
        '• Customers -> OpenCustomerEntryForm (frmCustomerEntry)',
        '• Team & Payroll -> OpenStaffEntryForm (frmStaffEntry with Monthly Pay preview)',
        '• POS & EFRIS -> OpenPosEntryForm (frmPosEntry with live 18% VAT calculation)',
        '• Accounts & Till -> OpenAccountEntryForm (frmAccountEntry)',
        '• Credit & Debtors -> OpenCreditEntryForm (frmCreditEntry with Customer phone autofill)',
        '• Business Profile / Settings -> OpenBusinessProfileForm / OpenSettingsForm',
        '• Any active sheet -> OpenActiveSheetDataForm',
      ].join('\n'),
      210,
    ],
    [
      'Step 5: Branded Forms & Roles',
      FRM_SIGNIN_SNIPPET,
      360,
    ],
  ];

  // Split the full VBA module at line boundaries to stay safely under Excel's 32,767-char cell limit
  const fullModuleCode = getVBACodeBundle({
    businessName,
    location: resolvedLocation,
    welcomeMessage: welcomeMessage || DEFAULT_WELCOME_MESSAGE,
    currency,
  });
  const MAX_CELL_CHARS = 26000;
  const moduleChunks: string[] = [];
  let cursor = 0;
  while (cursor < fullModuleCode.length) {
    let end = Math.min(cursor + MAX_CELL_CHARS, fullModuleCode.length);
    if (end < fullModuleCode.length) {
      const nl = fullModuleCode.lastIndexOf('\n', end);
      if (nl > cursor) end = nl + 1;
    }
    moduleChunks.push(fullModuleCode.slice(cursor, end));
    cursor = end;
  }
  moduleChunks.forEach((chunk, idx) => {
    const label =
      moduleChunks.length === 1
        ? 'Step 6: Full Module Reference'
        : `Step 6 (Part ${idx + 1}/${moduleChunks.length}): Full Module Reference`;
    vbaGuideRows.push([label, chunk, 520]);
  });

  vbaGuideRows.forEach(([label, body, height], idx) => {
    const r = 5 + idx;
    const row = wsMacros.getRow(r);
    row.getCell(1).value = label;
    row.getCell(2).value = body;
    row.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: GREEN_DARK } };
    row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_BG } };
    row.getCell(1).alignment = { vertical: 'top', wrapText: true, indent: 1 };
    row.getCell(2).font = {
      name: idx >= 2 ? 'Consolas' : 'Calibri',
      size: idx >= 2 ? 9 : 10,
      color: { argb: 'FF0F172A' },
    };
    row.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } };
    row.getCell(2).alignment = { vertical: 'top', wrapText: true, indent: 1 };
    row.getCell(1).border = thinBorder;
    row.getCell(2).border = thinBorder;
    row.height = height;
  });

  // Live cross-sheet status ticker at bottom of VBA Macros guide
  const macroStatusRow = wsMacros.getRow(5 + vbaGuideRows.length);
  macroStatusRow.getCell(1).value = 'Live Sheet Sync Status (Auto)';
  macroStatusRow.getCell(2).value = {
    formula: `"Sales: "&COUNTIF('Sales'!D5:D${maxSaleRow},"?*")&"   |   Purchases: "&COUNTIF('Stock Purchases'!D5:D${maxPurRow},"?*")&"   |   Expenses: "&COUNTIF('Expenses'!C5:C${maxExpRow},"?*")&"   |   Inventory: "&COUNTIF('Inventory'!B5:B${maxInvRow},"?*")&"   |   Customers: "&COUNTIF('Customers'!B5:B${maxCustRow},"?*")&"   |   Staff: "&COUNTIF('Team & Payroll'!B5:B${maxStaffRow},"?*")&"   |   POS: "&COUNTIF('POS & EFRIS'!A5:A${maxPosRow},"?*")&"   |   Users: "&COUNTIF('Users'!A5:A${maxUsersRow},"?*")`,
  };
  macroStatusRow.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: GREEN_DARK } };
  macroStatusRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
  macroStatusRow.getCell(2).font = { name: 'Calibri', size: 10, bold: true, color: { argb: GREEN_MID } };
  macroStatusRow.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL_LIGHT } };
  macroStatusRow.getCell(1).alignment = { vertical: 'middle', indent: 1 };
  macroStatusRow.getCell(2).alignment = { vertical: 'middle', indent: 1, wrapText: true };
  macroStatusRow.getCell(1).border = thinBorder;
  macroStatusRow.getCell(2).border = thinBorder;
  macroStatusRow.height = 26;

  // -------------------------------------------------------------------------
  // 12. POS & EFRIS SUMMARY SHEET
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsPosEfris,
    'P',
    'POS & EFRIS Fiscal Register',
    businessName,
    'Receipt No., 18% VAT, Net Ex-VAT, Buyer Phone, Cashier Role & Customer Credit Owed auto-calculate from linked sheets.',
    true,
    {
      label: '＋ Open Data Entry Form',
      macroName: 'OpenPosEntryForm',
      targetRef: `#'POS & EFRIS'!A${5 + posReceipts.length}`,
      spanCols: 2,
    },
    [
      { startCol: 'C', endCol: 'E', label: 'POS Revenue', formula: `SUM(I5:I${maxPosRow})`, numFmt: curFmt, highlight: true },
      { startCol: 'F', endCol: 'G', label: 'Total VAT', formula: `SUM(H5:H${maxPosRow})`, numFmt: curFmt },
      { startCol: 'H', endCol: 'I', label: 'Receipts', formula: `COUNTIF(A5:A${maxPosRow},"?*")`, numFmt: '#,##0' },
      { startCol: 'J', endCol: 'M', label: 'MoMo Sales', formula: `SUMIF(J5:J${maxPosRow},"MTN MoMo",I5:I${maxPosRow})+SUMIF(J5:J${maxPosRow},"Airtel Money",I5:I${maxPosRow})`, numFmt: curFmt },
      { startCol: 'N', endCol: 'P', label: 'Credit Sales', formula: `SUMIF(J5:J${maxPosRow},"Credit",I5:I${maxPosRow})`, numFmt: curFmt },
    ]
  );
  styleTableHeader(
    wsPosEfris,
    4,
    [
      'Receipt No.',
      'Date',
      'Time',
      'Customer',
      'Buyer TIN',
      'Cashier',
      'VAT Mode',
      'VAT Amount',
      'Total',
      'Payment Method',
      'MoMo / Txn Ref',
      'EFRIS FDN',
      'Buyer Phone (Auto)',
      'Net Ex-VAT (Auto)',
      'Cashier Role (Auto)',
      'Credit Owed (Auto)',
    ],
    [13, 12, 10, 22, 14, 18, 15, 13, 14, 15, 16, 18, 17, 15, 15, 16]
  );

  for (let r = 5; r <= maxPosRow; r += 1) {
    const rec = posReceipts[r - 5];
    const row = wsPosEfris.getRow(r);
    row.getCell(1).value = rec
      ? rec.receiptNo
      : {
          formula: `IF(AND(D${r}="",I${r}=""),"","POS-"&TEXT(ROW()-4,"0000"))`,
        };
    row.getCell(2).value = rec?.date ?? '';
    row.getCell(3).value = rec?.time ?? '';
    row.getCell(4).value = rec?.customerName ?? '';
    row.getCell(5).value = rec?.buyerTin ?? '';
    row.getCell(6).value = rec?.cashierName ?? '';
    row.getCell(7).value = rec?.vatMode ?? '';
    row.getCell(8).value = {
      formula: `IF(I${r}="","",IF(LEFT(G${r},8)="Standard",ROUND(I${r}*18/118,0),0))`,
      result: rec?.vatAmount,
    };
    row.getCell(9).value = rec ? rec.total : null;
    row.getCell(10).value = rec?.paymentMethod ?? '';
    row.getCell(11).value = rec?.paymentRef ?? '';
    row.getCell(12).value = rec?.efrisFdn ?? '';
    row.getCell(13).value = {
      formula: `IF(D${r}="","",IFERROR(INDEX('Customers'!$E$5:$E$${maxCustRow},MATCH(D${r},'Customers'!$C$5:$C$${maxCustRow},0)),IFERROR(INDEX('Customers'!$E$5:$E$${maxCustRow},MATCH(D${r},'Customers'!$B$5:$B$${maxCustRow},0)),"")))`,
    };
    row.getCell(14).value = {
      formula: `IF(I${r}="","",I${r}-IF(H${r}="",0,H${r}))`,
    };
    row.getCell(15).value = {
      formula: `IF(F${r}="","",IFERROR(INDEX('Users'!$C$5:$C$${maxUsersRow},MATCH(F${r},'Users'!$B$5:$B$${maxUsersRow},0)),IFERROR(INDEX('Users'!$C$5:$C$${maxUsersRow},MATCH(F${r},'Users'!$A$5:$A$${maxUsersRow},0)),"")))`,
    };
    row.getCell(16).value = {
      formula: `IF(D${r}="","",IFERROR(SUMIFS('Credit & Debtors'!$I$5:$I$${maxCredRow},'Credit & Debtors'!$D$5:$D$${maxCredRow},D${r}),0))`,
    };
    for (let c = 1; c <= 16; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: c >= 13 ? GREEN_MID : NAVY } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 8 || c === 9 || c === 14 || c === 16 ? 'right' : c === 15 ? 'center' : 'left',
      };
      if (!rec && r % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(8).numFmt = curFmt;
    row.getCell(9).numFmt = curFmt;
    row.getCell(14).numFmt = curFmt;
    row.getCell(16).numFmt = curFmt;
    row.height = 20;
  }
  const posTotRow = wsPosEfris.getRow(maxPosRow + 1);
  posTotRow.getCell(1).value = 'TOTAL';
  posTotRow.getCell(8).value = { formula: `SUM(H5:H${maxPosRow})` };
  posTotRow.getCell(9).value = { formula: `SUM(I5:I${maxPosRow})` };
  posTotRow.getCell(14).value = { formula: `SUM(N5:N${maxPosRow})` };
  for (let c = 1; c <= 16; c += 1) {
    const cell = posTotRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
    if (c === 8 || c === 9 || c === 14) {
      cell.numFmt = curFmt;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }
  posTotRow.height = 24;
  wsPosEfris.autoFilter = `A4:P${maxPosRow}`;
  addRangeValidation(wsPosEfris, 'D', 5, maxPosRow, `'Customers'!$O$5:$O$${maxCustRow}`, true);
  addListValidation(wsPosEfris, 'G', 5, maxPosRow, ['Standard 18%', 'Zero-Rated 0%', 'Exempt']);
  addListValidation(wsPosEfris, 'J', 5, maxPosRow, ['Cash', 'MTN MoMo', 'Airtel Money', 'Bank Transfer', 'Card', 'Credit']);

  // -------------------------------------------------------------------------
  // 13. ACCOUNTS & TILL SHEET
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsPosAccounts,
    'M',
    'Accounts, Till & Mobile Money Wallets',
    businessName,
    'Ref No., Signed Amount, Running Balance, Wallet Balance After & Operator Role auto-calculate live.',
    true,
    {
      label: '＋ Open Data Entry Form',
      macroName: 'OpenAccountEntryForm',
      targetRef: `#'Accounts & Till'!A${5 + posAccounts.length}`,
      spanCols: 2,
    },
    [
      {
        startCol: 'C',
        endCol: 'D',
        label: 'Cash Drawer',
        formula: `SUMIFS(F5:F${maxAcctRow},C5:C${maxAcctRow},"Cash Drawer",E5:E${maxAcctRow},"In")-SUMIFS(F5:F${maxAcctRow},C5:C${maxAcctRow},"Cash Drawer",E5:E${maxAcctRow},"Out")`,
        numFmt: curFmt,
      },
      {
        startCol: 'E',
        endCol: 'F',
        label: 'MTN MoMo',
        formula: `SUMIFS(F5:F${maxAcctRow},C5:C${maxAcctRow},"MTN MoMo Wallet",E5:E${maxAcctRow},"In")-SUMIFS(F5:F${maxAcctRow},C5:C${maxAcctRow},"MTN MoMo Wallet",E5:E${maxAcctRow},"Out")`,
        numFmt: curFmt,
      },
      {
        startCol: 'G',
        endCol: 'H',
        label: 'Airtel Money',
        formula: `SUMIFS(F5:F${maxAcctRow},C5:C${maxAcctRow},"Airtel Money Wallet",E5:E${maxAcctRow},"In")-SUMIFS(F5:F${maxAcctRow},C5:C${maxAcctRow},"Airtel Money Wallet",E5:E${maxAcctRow},"Out")`,
        numFmt: curFmt,
      },
      {
        startCol: 'I',
        endCol: 'K',
        label: 'Bank Account',
        formula: `SUMIFS(F5:F${maxAcctRow},C5:C${maxAcctRow},"Bank Account",E5:E${maxAcctRow},"In")-SUMIFS(F5:F${maxAcctRow},C5:C${maxAcctRow},"Bank Account",E5:E${maxAcctRow},"Out")`,
        numFmt: curFmt,
      },
      {
        startCol: 'L',
        endCol: 'M',
        label: 'Net Total',
        formula: `SUMIF(E5:E${maxAcctRow},"In",F5:F${maxAcctRow})-SUMIF(E5:E${maxAcctRow},"Out",F5:F${maxAcctRow})`,
        numFmt: curFmt,
        highlight: true,
      },
    ]
  );
  styleTableHeader(
    wsPosAccounts,
    4,
    [
      'Ref No.',
      'Date',
      'Account / Wallet',
      'Entry Type',
      'Direction',
      'Amount',
      'Description',
      'Operator',
      'Status',
      'Signed Amt (Auto)',
      'Running Bal (Auto)',
      'Wallet Bal After (Auto)',
      'Operator Role (Auto)',
    ],
    [14, 12, 20, 18, 10, 15, 30, 18, 12, 16, 16, 18, 16]
  );

  for (let r = 5; r <= maxAcctRow; r += 1) {
    const entry = posAccounts[r - 5];
    const row = wsPosAccounts.getRow(r);
    row.getCell(1).value = entry
      ? entry.refNo
      : {
          formula: `IF(AND(C${r}="",F${r}=""),"","ACC-"&TEXT(ROW()-4,"0000"))`,
        };
    row.getCell(2).value = entry?.date ?? '';
    row.getCell(3).value = entry?.account ?? '';
    row.getCell(4).value = entry?.entryType ?? '';
    row.getCell(5).value = entry?.direction ?? '';
    row.getCell(6).value = entry ? entry.amount : null;
    row.getCell(7).value = entry?.description ?? '';
    row.getCell(8).value = entry?.operatorName ?? '';
    row.getCell(9).value = entry?.status ?? '';
    row.getCell(10).value = {
      formula: `IF(F${r}="","",IF(E${r}="Out",-F${r},F${r}))`,
    };
    row.getCell(11).value = {
      formula: `IF(F${r}="","",SUMIF($E$5:E${r},"In",$F$5:F${r})-SUMIF($E$5:E${r},"Out",$F$5:F${r}))`,
    };
    row.getCell(12).value = {
      formula: `IF(OR(C${r}="",F${r}=""),"",SUMIFS($F$5:F${r},$C$5:C${r},C${r},$E$5:E${r},"In")-SUMIFS($F$5:F${r},$C$5:C${r},C${r},$E$5:E${r},"Out"))`,
    };
    row.getCell(13).value = {
      formula: `IF(H${r}="","",IFERROR(INDEX('Users'!$C$5:$C$${maxUsersRow},MATCH(H${r},'Users'!$B$5:$B$${maxUsersRow},0)),IFERROR(INDEX('Users'!$C$5:$C$${maxUsersRow},MATCH(H${r},'Users'!$A$5:$A$${maxUsersRow},0)),"")))`,
    };
    for (let c = 1; c <= 13; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: c >= 10 ? GREEN_MID : NAVY } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 6 || (c >= 10 && c <= 12) ? 'right' : c === 13 ? 'center' : 'left',
      };
      if (!entry && r % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(6).numFmt = curFmt;
    row.getCell(10).numFmt = curFmt;
    row.getCell(11).numFmt = curFmt;
    row.getCell(12).numFmt = curFmt;
    row.height = 20;
  }
  const acctTotRow = wsPosAccounts.getRow(maxAcctRow + 1);
  acctTotRow.getCell(1).value = 'NET BALANCE';
  acctTotRow.getCell(6).value = {
    formula: `SUMIF(E5:E${maxAcctRow},"In",F5:F${maxAcctRow})-SUMIF(E5:E${maxAcctRow},"Out",F5:F${maxAcctRow})`,
  };
  acctTotRow.getCell(10).value = { formula: `SUM(J5:J${maxAcctRow})` };
  for (let c = 1; c <= 13; c += 1) {
    const cell = acctTotRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
    if (c === 6 || c === 10) {
      cell.numFmt = curFmt;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }
  acctTotRow.height = 24;
  wsPosAccounts.autoFilter = `A4:M${maxAcctRow}`;
  addListValidation(wsPosAccounts, 'C', 5, maxAcctRow, ['Cash Drawer', 'MTN MoMo Wallet', 'Airtel Money Wallet', 'Bank Account']);
  addListValidation(wsPosAccounts, 'E', 5, maxAcctRow, ['In', 'Out']);
  addListValidation(wsPosAccounts, 'I', 5, maxAcctRow, ['Posted', 'Pending', 'Reconciled']);

  // -------------------------------------------------------------------------
  // 14. CREDIT & DEBTORS LEDGER SHEET
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsCredit,
    'M',
    'Customer Credit & Debtors Ledger',
    businessName,
    'Ref, Balance, Overdue aging status, Days Left/Overdue, Customer Phone, Location & Total Sales auto-calculate across sheets.',
    true,
    {
      label: '＋ Open Data Entry Form',
      macroName: 'OpenCreditEntryForm',
      targetRef: `#'Credit & Debtors'!A${5 + customerCredits.length}`,
      spanCols: 2,
    },
    [
      { startCol: 'C', endCol: 'E', label: 'Total Issued', formula: `SUM(G5:G${maxCredRow})`, numFmt: curFmt },
      { startCol: 'F', endCol: 'G', label: 'Collected', formula: `SUM(H5:H${maxCredRow})`, numFmt: curFmt },
      { startCol: 'H', endCol: 'J', label: 'Balance Owed', formula: `SUM(I5:I${maxCredRow})`, numFmt: curFmt, highlight: true },
      { startCol: 'K', endCol: 'M', label: 'Overdue Accts', formula: `COUNTIF(J5:J${maxCredRow},"Overdue")`, numFmt: '#,##0' },
    ]
  );
  styleTableHeader(
    wsCredit,
    4,
    [
      'Ref',
      'Date',
      'Due Date',
      'Customer',
      'Phone (Auto)',
      'Items',
      'Original Amount',
      'Paid',
      'Balance',
      'Status (Auto)',
      'Aging (Auto)',
      'Location (Auto)',
      'Cust Sales (Auto)',
    ],
    [13, 12, 12, 22, 16, 26, 15, 14, 15, 13, 14, 18, 16]
  );

  for (let r = 5; r <= maxCredRow; r += 1) {
    const cr = customerCredits[r - 5];
    const row = wsCredit.getRow(r);
    const parsedDueExpr = `IF(ISNUMBER(C${r}),C${r},IFERROR(DATEVALUE(C${r}),""))`;
    row.getCell(1).value = cr
      ? cr.creditRef
      : {
          formula: `IF(AND(D${r}="",G${r}=""),"","CRD-"&TEXT(ROW()-4,"0000"))`,
        };
    row.getCell(2).value = cr?.date ?? '';
    row.getCell(3).value = cr?.dueDate ?? '';
    row.getCell(4).value = cr?.customerName ?? '';
    row.getCell(5).value = cr?.customerPhone
      ? cr.customerPhone
      : {
          formula: `IF(D${r}="","",IFERROR(INDEX('Customers'!$E$5:$E$${maxCustRow},MATCH(D${r},'Customers'!$C$5:$C$${maxCustRow},0)),IFERROR(INDEX('Customers'!$E$5:$E$${maxCustRow},MATCH(D${r},'Customers'!$B$5:$B$${maxCustRow},0)),"")))`,
        };
    row.getCell(6).value = cr?.itemsSummary ?? '';
    row.getCell(7).value = cr ? cr.originalAmount : null;
    row.getCell(8).value = cr ? cr.paidAmount : null;
    row.getCell(9).value = {
      formula: `IF(G${r}<>"",G${r}-IF(H${r}="",0,H${r}),"")`,
      result: cr?.balance,
    };
    row.getCell(10).value = {
      formula: `IF(G${r}="","",IF(I${r}<=0,"Paid",IF(AND(${parsedDueExpr}<>"",${parsedDueExpr}<TODAY()),"Overdue",IF(IF(H${r}="",0,H${r})>0,"Partial","Open"))))`,
      result: cr?.status,
    };
    row.getCell(11).value = {
      formula: `IF(OR(G${r}="",I${r}<=0),"",IF(${parsedDueExpr}="","",IF(${parsedDueExpr}<TODAY(),"Overdue "&(TODAY()-${parsedDueExpr})&"d","Due in "&(${parsedDueExpr}-TODAY())&"d")))`,
    };
    row.getCell(12).value = {
      formula: `IF(D${r}="","",IFERROR(INDEX('Customers'!$F$5:$F$${maxCustRow},MATCH(D${r},'Customers'!$C$5:$C$${maxCustRow},0)),IFERROR(INDEX('Customers'!$F$5:$F$${maxCustRow},MATCH(D${r},'Customers'!$B$5:$B$${maxCustRow},0)),"")))`,
    };
    row.getCell(13).value = {
      formula: `IF(D${r}="","",SUMIF('Sales'!$C$5:$C$${maxSaleRow},D${r},'Sales'!$J$5:$J$${maxSaleRow}))`,
    };
    for (let c = 1; c <= 13; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: c === 5 || c >= 10 ? GREEN_MID : NAVY } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: (c >= 7 && c <= 9) || c === 13 ? 'right' : c === 10 || c === 11 ? 'center' : 'left',
      };
      if (!cr && r % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(7).numFmt = curFmt;
    row.getCell(8).numFmt = curFmt;
    row.getCell(9).numFmt = curFmt;
    row.getCell(13).numFmt = curFmt;
    row.height = 20;
  }
  const credTotRow = wsCredit.getRow(maxCredRow + 1);
  credTotRow.getCell(1).value = 'TOTAL';
  credTotRow.getCell(7).value = { formula: `SUM(G5:G${maxCredRow})` };
  credTotRow.getCell(8).value = { formula: `SUM(H5:H${maxCredRow})` };
  credTotRow.getCell(9).value = { formula: `SUM(I5:I${maxCredRow})` };
  for (let c = 1; c <= 13; c += 1) {
    const cell = credTotRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_SUB } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: NAVY } };
    cell.border = thinBorder;
    if (c >= 7 && c <= 9) {
      cell.numFmt = curFmt;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }
  credTotRow.height = 24;
  wsCredit.autoFilter = `A4:M${maxCredRow}`;
  addRangeValidation(wsCredit, 'D', 5, maxCredRow, `'Customers'!$O$5:$O$${maxCustRow}`, true);

  // -------------------------------------------------------------------------
  // 15. USERS & ACCESS PRIVILEGES SHEET (Multi-Role Control & Admin Form)
  // -------------------------------------------------------------------------
  styleTitleBanner(
    wsUsers,
    'R',
    'Users & Role Privileges (Admin Only)',
    businessName,
    'Changing a user Role auto-updates privilege columns. Staff Phone, POS Receipts, Audit Events & Account State auto-link across sheets.',
    true,
    {
      label: '👥 Manage Users Form',
      macroName: 'ManageUsersFromLogin',
      targetRef: `#'Users'!A5`,
      spanCols: 2,
    },
    [
      { startCol: 'C', endCol: 'F', label: 'Total Profiles', formula: `COUNTIF(A5:A${maxUsersRow},"?*")`, numFmt: '#,##0' },
      { startCol: 'G', endCol: 'J', label: 'Active Users', formula: `COUNTIF(E5:E${maxUsersRow},"Active")`, numFmt: '#,##0', highlight: true },
      { startCol: 'K', endCol: 'N', label: 'Active Admins', formula: `COUNTIFS(C5:C${maxUsersRow},"Admin",E5:E${maxUsersRow},"Active")`, numFmt: '#,##0' },
      { startCol: 'O', endCol: 'R', label: 'Inactive', formula: `COUNTIF(E5:E${maxUsersRow},"Inactive")`, numFmt: '#,##0' },
    ]
  );
  styleTableHeader(
    wsUsers,
    4,
    [
      'Username',
      'Full Name',
      'Role',
      'Password (Set in Excel)',
      'Status',
      'Dashboard',
      'Sales / POS',
      'Purchases / Stock',
      'Expenses',
      'Customers / Credit',
      'Accounts / Payroll',
      'Manage Users',
      'Last Login',
      'Notes',
      'Staff Phone (Auto)',
      'POS Receipts (Auto)',
      'Audit Events (Auto)',
      'Account State (Auto)',
    ],
    [18, 22, 13, 18, 11, 10, 12, 15, 11, 15, 15, 13, 19, 24, 16, 14, 14, 15]
  );

  const mappedUsers: Array<{
    username: string;
    fullName: string;
    role: string;
    status: string;
    notes: string;
  }> =
    posUsers.length > 0
      ? posUsers.map((u) => ({
          username: u.username,
          fullName: u.fullName,
          role: u.role === 'Owner' ? 'Admin' : u.role,
          status: u.status === 'Suspended' ? 'Inactive' : 'Active',
          notes: u.notes || 'Synced from web app — set Excel password before sharing',
        }))
      : [
          {
            username: profile?.email || 'admin',
            fullName: profile?.ownerName || 'Workspace Admin',
            role: 'Admin',
            status: 'Active',
            notes: 'Full access incl. adding users, resetting passwords & deactivating profiles',
          },
          {
            username: 'manager',
            fullName: 'Store Manager',
            role: 'Manager',
            status: 'Active',
            notes: 'Full operations, stock, payroll & reports (no Admin user management)',
          },
          {
            username: 'cashier',
            fullName: 'POS Counter Cashier',
            role: 'Cashier',
            status: 'Active',
            notes: 'Sales, POS, Inventory view, Customers & Credit desk',
          },
          {
            username: 'accountant',
            fullName: 'Accounts & Audit',
            role: 'Accountant',
            status: 'Active',
            notes: 'Expenses, Accounts & Till, Credit, Payroll & AuditLog',
          },
        ];

  for (let r = 5; r <= maxUsersRow; r += 1) {
    const usr = mappedUsers[r - 5];
    const row = wsUsers.getRow(r);
    row.getCell(1).value = usr?.username ?? '';
    row.getCell(2).value = usr?.fullName ?? '';
    row.getCell(3).value = usr?.role ?? '';
    row.getCell(4).value = '';
    row.getCell(5).value = usr?.status ?? '';
    row.getCell(6).value = { formula: `IF($C${r}="","","Yes")` };
    row.getCell(7).value = {
      formula: `IF($C${r}="","",IF(OR($C${r}="Admin",$C${r}="Manager",$C${r}="Cashier"),"Yes","View"))`,
    };
    row.getCell(8).value = {
      formula: `IF($C${r}="","",IF(OR($C${r}="Admin",$C${r}="Manager"),"Yes",IF($C${r}="Accountant","View","No")))`,
    };
    row.getCell(9).value = {
      formula: `IF($C${r}="","",IF(OR($C${r}="Admin",$C${r}="Manager",$C${r}="Accountant"),"Yes","No"))`,
    };
    row.getCell(10).value = {
      formula: `IF($C${r}="","",IF(OR($C${r}="Admin",$C${r}="Manager",$C${r}="Cashier",$C${r}="Accountant"),"Yes","View"))`,
    };
    row.getCell(11).value = {
      formula: `IF($C${r}="","",IF(OR($C${r}="Admin",$C${r}="Manager",$C${r}="Accountant"),"Yes","No"))`,
    };
    row.getCell(12).value = {
      formula: `IF($C${r}="","",IF($C${r}="Admin","Yes","No"))`,
    };
    row.getCell(13).value = '';
    row.getCell(14).value = usr?.notes ?? '';
    row.getCell(15).value = {
      formula: `IF(B${r}="","",IFERROR(INDEX('Team & Payroll'!$F$5:$F$${maxStaffRow},MATCH(B${r},'Team & Payroll'!$B$5:$B$${maxStaffRow},0)),""))`,
    };
    row.getCell(16).value = {
      formula: `IF(A${r}="","",COUNTIF('POS & EFRIS'!$F$5:$F$${maxPosRow},B${r})+IF(B${r}<>A${r},COUNTIF('POS & EFRIS'!$F$5:$F$${maxPosRow},A${r}),0))`,
    };
    row.getCell(17).value = {
      formula: `IF(A${r}="","",COUNTIF('AuditLog'!$B$5:$B$30,A${r}))`,
    };
    row.getCell(18).value = {
      formula: `IF(A${r}="","",IF(E${r}="Active",IF(D${r}="","Needs Password","Ready"),"Locked"))`,
    };

    for (let c = 1; c <= 18; c += 1) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: c === 3 || c === 12,
        color: { argb: (c >= 6 && c <= 12) || c >= 15 ? GREEN_MID : NAVY },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal: (c >= 5 && c <= 12) || c >= 16 ? 'center' : 'left',
      };
      if (c === 4) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF9C3' } };
      } else if (!usr && r % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    row.getCell(16).numFmt = '#,##0';
    row.getCell(17).numFmt = '#,##0';
    row.height = 20;
  }
  wsUsers.autoFilter = `A4:R${maxUsersRow}`;
  addListValidation(wsUsers, 'C', 5, maxUsersRow, ['Admin', 'Manager', 'Cashier', 'Accountant', 'Viewer']);
  addListValidation(wsUsers, 'E', 5, maxUsersRow, ['Active', 'Inactive']);

  // =========================================================
  // SHEET: KPI Summary (Financial Year Close, EAT)
  // =========================================================
  const wsKpi = wb.addWorksheet('KPI Summary', {
    views: [{ showGridLines: true }],
    properties: { tabColor: { argb: GREEN_MID } },
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  // 15 columns: A=Label/Category, B..M=Jan..Dec, N=Total, O=%/Extra
  wsKpi.columns = [
    { width: 28 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
    { width: 12 },
  ];

  // Title banner
  wsKpi.mergeCells('A1:O1');
  const kpiSheetTitle = wsKpi.getCell('A1');
  kpiSheetTitle.value = `${businessName} — Financial Year ${kpiReport.year} KPI Summary`;
  kpiSheetTitle.font = { name: 'Calibri', size: 15, bold: true, color: { argb: WHITE } };
  kpiSheetTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_DARK } };
  kpiSheetTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsKpi.getRow(1).height = 28;

  wsKpi.mergeCells('A2:O2');
  const kpiSub = wsKpi.getCell('A2');
  const periodLabel = kpiReport.isYtd
    ? `Year-to-Date: ${kpiReport.periodStart} to ${kpiReport.periodEnd} (EAT, UTC+3)`
    : `Full Financial Year: ${kpiReport.periodStart} to ${kpiReport.periodEnd} (EAT, UTC+3)`;
  const closedRec = (data.yearCloses || []).find((r) => String(r.year) === kpiReport.year);
  kpiSub.value = `${periodLabel}   |   Currency: ${currency}   |   Generated: ${eatToday} EAT${closedRec ? `   |   Status: ${closedRec.status} (Rev ${closedRec.revision})` : ''}`;
  kpiSub.font = { name: 'Calibri', size: 10, italic: true, color: { argb: GREEN_DARK } };
  kpiSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_LIGHT } };
  kpiSub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsKpi.getRow(2).height = 20;

  let kr = 4;

  // Section 1: Summary & Year-Close Roll-Forward
  const writeKpiSectionBar = (rowIdx: number, text: string, lastCol = 'O') => {
    wsKpi.mergeCells(`A${rowIdx}:${lastCol}${rowIdx}`);
    const c = wsKpi.getCell(`A${rowIdx}`);
    c.value = text;
    c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: WHITE } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_MID } };
    c.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    wsKpi.getRow(rowIdx).height = 21;
  };

  writeKpiSectionBar(kr, `1. FY ${kpiReport.year} Summary & Year-Close Roll-Forward (1 Jan – ${kpiReport.isYtd ? 'Today' : '31 Dec'}, EAT)`);
  kr += 1;

  const summaryHeaderRow = kr;
  wsKpi.getRow(summaryHeaderRow).values = [
    'Metric',
    'Amount',
    'Notes',
  ];
  wsKpi.mergeCells(`C${summaryHeaderRow}:O${summaryHeaderRow}`);
  for (let c = 1; c <= 15; c += 1) {
    const cell = wsKpi.getRow(summaryHeaderRow).getCell(c);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: GREEN_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.border = thinBorder;
    cell.alignment = { vertical: 'middle', horizontal: c === 2 ? 'right' : 'left' };
  }
  wsKpi.getRow(summaryHeaderRow).height = 19;
  kr += 1;

  const pnlStartPlaceholder = kr;
  const revRowIdx = pnlStartPlaceholder;
  const cogsRowIdx = pnlStartPlaceholder + 1;
  const gpRowIdx = pnlStartPlaceholder + 2;
  const expRowIdx = pnlStartPlaceholder + 3;
  const npRowIdx = pnlStartPlaceholder + 4;

  const summaryMetrics: Array<{ label: string; value: number | { formula: string; result: number }; note: string; bold?: boolean }> = [
    { label: 'Cash Revenue (FY Received)', value: kpiReport.revenue, note: `Sale-date paid ${kpiReport.saleDatePayments.toLocaleString()} + debt repayments ${kpiReport.creditRepaymentsInYear.toLocaleString()} − refunds ${kpiReport.refundsOut.toLocaleString()} (FY ${kpiReport.year})` },
    { label: 'Cost of Goods Sold (Proportional COGS)', value: kpiReport.cogs, note: 'Recognized in the exact same proportion as money received' },
    { label: 'Gross Profit', value: { formula: `B${revRowIdx}-B${cogsRowIdx}`, result: kpiReport.grossProfit }, note: 'Cash Revenue − Proportional COGS', bold: true },
    { label: 'Total Expenses', value: kpiReport.expenses, note: 'Operating expenses dated in this financial year' },
    { label: 'Net Profit', value: { formula: `B${gpRowIdx}-B${expRowIdx}`, result: kpiReport.netProfit }, note: 'Gross Profit − Total Expenses', bold: true },
    { label: `Opening Stock Value (1 Jan ${kpiReport.year})`, value: kpiReport.openingStockValue, note: `${kpiReport.openingStockUnits} units carried forward from 31 Dec ${kpiReport.yearNumber - 1} (not revenue/purchases/profit)` },
    { label: `Closing Stock Value (${kpiReport.periodEnd})`, value: kpiReport.closingStockValue, note: `${kpiReport.closingStockUnits} units at cost — carries forward to 1 Jan ${kpiReport.yearNumber + 1}` },
    { label: `Opening Cash at Hand (1 Jan ${kpiReport.year})`, value: kpiReport.openingCashAtHand, note: `Carried forward from 31 Dec ${kpiReport.yearNumber - 1} (not new revenue)` },
    { label: `Closing Cash at Hand (${kpiReport.periodEnd})`, value: kpiReport.closingCashAtHand, note: `Carries forward to 1 Jan ${kpiReport.yearNumber + 1}` },
    { label: 'Prior-Year Debt Collected (In Revenue)', value: kpiReport.priorYearDebtCollected, note: `Included in FY ${kpiReport.year} cash revenue & proportional COGS` },
    { label: 'Full Sales Value (Recorded)', value: kpiReport.fullSalesValue, note: `${kpiReport.invoiceCount} non-voided sales dated in FY ${kpiReport.year}` },
    { label: 'Credit Given (FY Unpaid at Sale)', value: kpiReport.creditGiven, note: 'Unpaid portion of sales at time of sale (separate from outstanding debts)' },
    { label: 'Outstanding Customer Debts', value: kpiReport.unpaidCustomerDebts, note: `${kpiReport.unpaidCustomerDebtItems.length} collectible unpaid balances (excludes written-off debts)` },
    { label: 'Written-Off Debts', value: kpiReport.writtenOffDebts, note: 'Excluded from revenue and outstanding debts' },
    { label: 'Unpaid Supplier Balances', value: kpiReport.supplierBalances, note: `${kpiReport.supplierBalanceItems.length} open ordered supplier balances visible across years` },
  ];

  for (const m of summaryMetrics) {
    const r = wsKpi.getRow(kr);
    r.getCell(1).value = m.label;
    r.getCell(2).value = m.value;
    r.getCell(2).numFmt = curFmt;
    r.getCell(3).value = m.note;
    wsKpi.mergeCells(`C${kr}:O${kr}`);
    for (let c = 1; c <= 15; c += 1) {
      const cell = r.getCell(c);
      cell.border = thinBorder;
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: Boolean(m.bold || c === 1),
        color: { argb: m.bold ? GREEN_DARK : NAVY },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: m.bold ? GREEN_LIGHT : WHITE },
      };
      cell.alignment = { vertical: 'middle', horizontal: c === 2 ? 'right' : 'left' };
    }
    r.height = 19;
    kr += 1;
  }

  kr += 1;

  // Section 2: Monthly P&L (Jan–Dec)
  writeKpiSectionBar(
    kr,
    `2. FY ${kpiReport.year} Monthly Profit & Loss (Jan–Dec, EAT) — ${kpiReport.isYtd ? 'YTD Total' : 'Full Year Total'}`,
    'H'
  );
  kr += 1;

  const monthlyHeaders = [
    'Month',
    'Invoices',
    'Revenue',
    'COGS',
    'Gross Profit',
    'Expenses',
    'Net Profit',
    'Net Margin',
  ];
  const mhRow = wsKpi.getRow(kr);
  monthlyHeaders.forEach((h, idx) => {
    const cell = mhRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: GREEN_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.border = thinBorder;
    cell.alignment = { vertical: 'middle', horizontal: idx === 0 ? 'left' : 'right' };
  });
  mhRow.height = 19;
  kr += 1;

  const monthFirstRow = kr;
  for (const mo of kpiReport.months) {
    const r = wsKpi.getRow(kr);
    r.getCell(1).value = mo.isFuture ? `${mo.label} (Upcoming)` : mo.label;
    r.getCell(2).value = mo.invoiceCount;
    r.getCell(3).value = mo.revenue;
    r.getCell(4).value = mo.cogs;
    r.getCell(5).value = { formula: `C${kr}-D${kr}`, result: mo.grossProfit };
    r.getCell(6).value = mo.expenses;
    r.getCell(7).value = { formula: `E${kr}-F${kr}`, result: mo.netProfit };
    r.getCell(8).value = { formula: `IF(C${kr}>0,G${kr}/C${kr},0)`, result: mo.revenue > 0 ? mo.netProfit / mo.revenue : 0 };
    r.getCell(2).numFmt = '#,##0';
    for (let c = 3; c <= 7; c += 1) r.getCell(c).numFmt = curFmt;
    r.getCell(8).numFmt = '0.0%';
    for (let c = 1; c <= 8; c += 1) {
      const cell = r.getCell(c);
      cell.border = thinBorder;
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: c === 5 || c === 7,
        italic: mo.isFuture,
        color: { argb: mo.isFuture ? 'FF94A3B8' : NAVY },
      };
      cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'right' };
      if (kr % 2 === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
    }
    r.height = 18;
    kr += 1;
  }
  const monthLastRow = kr - 1;
  const mtRow = wsKpi.getRow(kr);
  mtRow.getCell(1).value = kpiReport.isYtd ? `YTD Total (to ${kpiReport.periodEnd})` : `Full Year Total (${kpiReport.year})`;
  mtRow.getCell(2).value = { formula: `SUM(B${monthFirstRow}:B${monthLastRow})`, result: kpiReport.invoiceCount };
  mtRow.getCell(3).value = { formula: `SUM(C${monthFirstRow}:C${monthLastRow})`, result: kpiReport.revenue };
  mtRow.getCell(4).value = { formula: `SUM(D${monthFirstRow}:D${monthLastRow})`, result: kpiReport.cogs };
  mtRow.getCell(5).value = { formula: `SUM(E${monthFirstRow}:E${monthLastRow})`, result: kpiReport.grossProfit };
  mtRow.getCell(6).value = { formula: `SUM(F${monthFirstRow}:F${monthLastRow})`, result: kpiReport.expenses };
  mtRow.getCell(7).value = { formula: `SUM(G${monthFirstRow}:G${monthLastRow})`, result: kpiReport.netProfit };
  mtRow.getCell(8).value = { formula: `IF(C${kr}>0,G${kr}/C${kr},0)`, result: kpiReport.revenue > 0 ? kpiReport.netProfit / kpiReport.revenue : 0 };
  mtRow.getCell(2).numFmt = '#,##0';
  for (let c = 3; c <= 7; c += 1) mtRow.getCell(c).numFmt = curFmt;
  mtRow.getCell(8).numFmt = '0.0%';
  for (let c = 1; c <= 8; c += 1) {
    const cell = mtRow.getCell(c);
    cell.border = thinBorder;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: GREEN_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_LIGHT } };
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'right' };
  }
  mtRow.height = 20;
  kr += 2;

  // Section 3: Expense Breakdown by Category (Jan–Dec + Year Total + %)
  writeKpiSectionBar(kr, `3. FY ${kpiReport.year} Expense Breakdown by Category (Monthly & Year Total)`, 'O');
  kr += 1;

  const expHeaders = ['Category', ...YEAR_CLOSE_MONTH_LABELS, 'Year Total', '% Share'];
  const ehRow = wsKpi.getRow(kr);
  expHeaders.forEach((h, idx) => {
    const cell = ehRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: GREEN_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.border = thinBorder;
    cell.alignment = { vertical: 'middle', horizontal: idx === 0 ? 'left' : 'right' };
  });
  ehRow.height = 19;
  kr += 1;

  const expFirstRow = kr;
  if (kpiReport.expenseCategoryMatrix.length === 0) {
    wsKpi.mergeCells(`A${kr}:O${kr}`);
    const emptyCell = wsKpi.getCell(`A${kr}`);
    emptyCell.value = `No expenses recorded in FY ${kpiReport.year}.`;
    emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF64748B' } };
    emptyCell.border = thinBorder;
    wsKpi.getRow(kr).height = 19;
    kr += 1;
  } else {
    const expTotalRowIdx = expFirstRow + kpiReport.expenseCategoryMatrix.length;
    for (const cat of kpiReport.expenseCategoryMatrix) {
      const r = wsKpi.getRow(kr);
      r.getCell(1).value = cat.category;
      for (let m = 0; m < 12; m += 1) {
        r.getCell(m + 2).value = cat.monthly[m] || 0;
        r.getCell(m + 2).numFmt = curFmt;
      }
      r.getCell(14).value = { formula: `SUM(B${kr}:M${kr})`, result: cat.total };
      r.getCell(14).numFmt = curFmt;
      r.getCell(15).value = { formula: `IF($N$${expTotalRowIdx}>0,N${kr}/$N$${expTotalRowIdx},0)`, result: kpiReport.expenses > 0 ? cat.total / kpiReport.expenses : 0 };
      r.getCell(15).numFmt = '0.0%';
      for (let c = 1; c <= 15; c += 1) {
        const cell = r.getCell(c);
        cell.border = thinBorder;
        cell.font = { name: 'Calibri', size: 9, bold: c === 1 || c === 14, color: { argb: NAVY } };
        cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'right' };
        if (kr % 2 === 0) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFBFD' } };
      }
      r.height = 18;
      kr += 1;
    }
    const expLastRow = kr - 1;
    const etRow = wsKpi.getRow(kr);
    etRow.getCell(1).value = 'Total Expenses';
    for (let m = 0; m < 12; m += 1) {
      const colL = String.fromCharCode(66 + m);
      etRow.getCell(m + 2).value = {
        formula: `SUM(${colL}${expFirstRow}:${colL}${expLastRow})`,
        result: kpiReport.monthlyExpenseTotals[m] || 0,
      };
      etRow.getCell(m + 2).numFmt = curFmt;
    }
    etRow.getCell(14).value = { formula: `SUM(N${expFirstRow}:N${expLastRow})`, result: kpiReport.expenses };
    etRow.getCell(14).numFmt = curFmt;
    etRow.getCell(15).value = kpiReport.expenses > 0 ? 1 : 0;
    etRow.getCell(15).numFmt = '0.0%';
    for (let c = 1; c <= 15; c += 1) {
      const cell = etRow.getCell(c);
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: GREEN_DARK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_LIGHT } };
      cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'right' };
    }
    etRow.height = 20;
    kr += 1;
  }
  kr += 1;

  // Section 4: Opening & Closing Stock Snapshot at Cost
  const writeStockTable = (title: string, items: typeof kpiReport.closingStockItems, totalVal: number) => {
    writeKpiSectionBar(kr, title, 'G');
    kr += 1;
    const sh = wsKpi.getRow(kr);
    ['SKU', 'Item', 'Category', 'Unit', 'Qty', 'Unit Cost', 'Cost Value'].forEach((h, idx) => {
      const cell = sh.getCell(idx + 1);
      cell.value = h;
      cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: GREEN_DARK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      cell.border = thinBorder;
      cell.alignment = { vertical: 'middle', horizontal: idx >= 4 ? 'right' : 'left' };
    });
    sh.height = 18;
    kr += 1;
    const sFirst = kr;
    if (items.length === 0) {
      wsKpi.mergeCells(`A${kr}:G${kr}`);
      const c = wsKpi.getCell(`A${kr}`);
      c.value = 'No stock held at this date.';
      c.font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF64748B' } };
      c.border = thinBorder;
      wsKpi.getRow(kr).height = 18;
      kr += 1;
    } else {
      for (const it of items) {
        const r = wsKpi.getRow(kr);
        r.getCell(1).value = it.sku;
        r.getCell(2).value = it.name;
        r.getCell(3).value = it.category;
        r.getCell(4).value = it.unit;
        r.getCell(5).value = it.quantity;
        r.getCell(6).value = it.unitCost;
        r.getCell(7).value = { formula: `E${kr}*F${kr}`, result: it.costValue };
        r.getCell(5).numFmt = '#,##0.##';
        r.getCell(6).numFmt = curFmt;
        r.getCell(7).numFmt = curFmt;
        for (let c = 1; c <= 7; c += 1) {
          const cell = r.getCell(c);
          cell.border = thinBorder;
          cell.font = { name: 'Calibri', size: 9, color: { argb: NAVY } };
          cell.alignment = { vertical: 'middle', horizontal: c >= 5 ? 'right' : 'left' };
        }
        r.height = 17;
        kr += 1;
      }
      const sLast = kr - 1;
      const st = wsKpi.getRow(kr);
      st.getCell(1).value = 'Total';
      wsKpi.mergeCells(`A${kr}:D${kr}`);
      st.getCell(5).value = { formula: `SUM(E${sFirst}:E${sLast})` };
      st.getCell(5).numFmt = '#,##0.##';
      st.getCell(7).value = { formula: `SUM(G${sFirst}:G${sLast})`, result: totalVal };
      st.getCell(7).numFmt = curFmt;
      for (let c = 1; c <= 7; c += 1) {
        const cell = st.getCell(c);
        cell.border = thinBorder;
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: GREEN_DARK } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_LIGHT } };
        cell.alignment = { vertical: 'middle', horizontal: c >= 5 ? 'right' : 'left' };
      }
      st.height = 19;
      kr += 1;
    }
    kr += 1;
  };

  writeStockTable(`4A. Opening Stock Snapshot (1 Jan ${kpiReport.year} — Carried Forward)`, kpiReport.openingStockItems, kpiReport.openingStockValue);
  writeStockTable(`4B. Closing Stock Snapshot (${kpiReport.periodEnd} — Carries Forward at Cost)`, kpiReport.closingStockItems, kpiReport.closingStockValue);

  // Section 5: Unpaid Customer Debts & Supplier Balances
  writeKpiSectionBar(kr, `5. Unpaid Customer Debts & Supplier Balances (Visible Across Years)`, 'F');
  kr += 1;
  const balHeaders = ['Type', 'Reference', 'Date', 'Party', 'Status / Item', 'Balance'];
  const bh = wsKpi.getRow(kr);
  balHeaders.forEach((h, idx) => {
    const cell = bh.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: GREEN_DARK } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.border = thinBorder;
    cell.alignment = { vertical: 'middle', horizontal: idx === 5 ? 'right' : 'left' };
  });
  bh.height = 18;
  kr += 1;

  const combinedBalances = [
    ...kpiReport.unpaidCustomerDebtItems.map((d) => ({
      type: `Customer Debt (${d.source})`,
      ref: d.refNo,
      date: d.date,
      party: d.customerName,
      detail: d.status,
      amount: d.balance,
    })),
    ...kpiReport.supplierBalanceItems.map((s) => ({
      type: 'Supplier Balance (Ordered)',
      ref: s.purchaseNo,
      date: s.date,
      party: s.supplier,
      detail: s.itemName,
      amount: s.amount,
    })),
  ];

  if (combinedBalances.length === 0) {
    wsKpi.mergeCells(`A${kr}:F${kr}`);
    const c = wsKpi.getCell(`A${kr}`);
    c.value = 'No unpaid customer debts or supplier balances as of this period end.';
    c.font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF64748B' } };
    c.border = thinBorder;
    wsKpi.getRow(kr).height = 18;
    kr += 1;
  } else {
    for (const rowItem of combinedBalances) {
      const r = wsKpi.getRow(kr);
      r.getCell(1).value = rowItem.type;
      r.getCell(2).value = rowItem.ref;
      r.getCell(3).value = rowItem.date;
      r.getCell(4).value = rowItem.party;
      r.getCell(5).value = rowItem.detail;
      r.getCell(6).value = rowItem.amount;
      r.getCell(6).numFmt = curFmt;
      for (let c = 1; c <= 6; c += 1) {
        const cell = r.getCell(c);
        cell.border = thinBorder;
        cell.font = { name: 'Calibri', size: 9, color: { argb: NAVY } };
        cell.alignment = { vertical: 'middle', horizontal: c === 6 ? 'right' : 'left' };
      }
      r.height = 17;
      kr += 1;
    }
  }

  // Trigger real browser download
  const buffer = await wb.xlsx.writeBuffer();
  const filename = safeFilename(businessName);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return filename;
}
