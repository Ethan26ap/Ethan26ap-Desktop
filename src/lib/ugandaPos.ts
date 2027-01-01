import { triggerCsvDownload } from './formatters';
import type {
  CustomerCreditRecord,
  InventoryItem,
  PosAccountType,
  PosPaymentMethod,
  PosReceipt,
  PosUserRole,
  PosVatMode,
} from '../types/workbook';

export const UGANDA_VAT_RATE = 0.18;

export const POS_VAT_MODES: { value: PosVatMode; label: string; note: string }[] = [
  { value: 'Exempt', label: 'Exempt (0%)', note: 'Raw grains, beans & unprocessed produce' },
  { value: 'Standard 18%', label: 'Standard VAT (18%)', note: 'Milled, packaged & taxable goods' },
  { value: 'Zero-Rated 0%', label: 'Zero-Rated (0%)', note: 'Approved exports / institutional supply' },
];

export const POS_PAYMENT_METHODS: {
  value: PosPaymentMethod;
  label: string;
  emoji: string;
  short: string;
  ussd?: string;
}[] = [
  { value: 'Cash', label: 'Cash (UGX)', emoji: '💵', short: 'Cash' },
  { value: 'MTN MoMo', label: 'MTN MoMo', emoji: '📱', short: 'MTN MoMo', ussd: '*165*3#' },
  { value: 'Airtel Money', label: 'Airtel Money', emoji: '📲', short: 'Airtel Money', ussd: '*185*9#' },
  { value: 'Bank Transfer', label: 'Bank Transfer', emoji: '🏦', short: 'Bank' },
  { value: 'Split', label: 'Split Payment', emoji: '🔀', short: 'Split' },
  { value: 'Credit', label: 'Credit (Debtors)', emoji: '📒', short: 'Credit' },
];

export const POS_ACCOUNTS: {
  name: PosAccountType;
  emoji: string;
  subtitle: string;
  accent: string;
}[] = [
  { name: 'Cash Drawer', emoji: '💵', subtitle: 'Counter till & daily float (UGX)', accent: 'emerald' },
  { name: 'MTN MoMo Wallet', emoji: '📱', subtitle: 'Merchant pay code *165*3#', accent: 'amber' },
  { name: 'Airtel Money Wallet', emoji: '📲', subtitle: 'Merchant pay code *185*9#', accent: 'rose' },
  { name: 'Bank Account', emoji: '🏦', subtitle: 'Stanbic / Centenary / Equity Ug.', accent: 'slate' },
];

export const POS_ROLES: {
  role: PosUserRole;
  emoji: string;
  description: string;
}[] = [
  { role: 'Owner', emoji: '👑', description: 'Full access across sales, EFRIS, accounts, stock, and user administration.' },
  { role: 'Manager', emoji: '🧑‍💼', description: 'Manages counter sales, discounts, refunds, EFRIS, and stock levels.' },
  { role: 'Cashier', emoji: '🛒', description: 'Processes counter checkouts, Mobile Money prompts, and receipt printing.' },
  { role: 'Accountant', emoji: '📊', description: 'Oversees cashbook, wallet reconciliations, EFRIS VAT, and Z-reports.' },
];

export function getDefaultPermissions(role: PosUserRole) {
  switch (role) {
    case 'Owner':
      return {
        canSell: true,
        canDiscount: true,
        canFiscalize: true,
        canRefund: true,
        canManageStock: true,
        canViewAccounts: true,
        canManageUsers: true,
      };
    case 'Manager':
      return {
        canSell: true,
        canDiscount: true,
        canFiscalize: true,
        canRefund: true,
        canManageStock: true,
        canViewAccounts: true,
        canManageUsers: false,
      };
    case 'Accountant':
      return {
        canSell: false,
        canDiscount: false,
        canFiscalize: true,
        canRefund: false,
        canManageStock: false,
        canViewAccounts: true,
        canManageUsers: false,
      };
    case 'Cashier':
    default:
      return {
        canSell: true,
        canDiscount: false,
        canFiscalize: true,
        canRefund: false,
        canManageStock: false,
        canViewAccounts: false,
        canManageUsers: false,
      };
  }
}

export function categoryEmoji(category: string): string {
  const c = category.toLowerCase();
  if (c.includes('maize') || c.includes('posho')) return '🌽';
  if (c.includes('bean') || c.includes('pea') || c.includes('legume')) return '🫘';
  if (c.includes('rice')) return '🍚';
  if (c.includes('millet') || c.includes('sorghum')) return '🌾';
  if (c.includes('groundnut') || c.includes('simsim') || c.includes('nut')) return '🥜';
  if (c.includes('cassava') || c.includes('tuber')) return '🥔';
  if (c.includes('sack') || c.includes('pack')) return '🧺';
  if (c.includes('wholesale')) return '📦';
  return '🛍️';
}

export function paymentEmoji(method: string): string {
  if (method.includes('MTN')) return '📱';
  if (method.includes('Airtel')) return '📲';
  if (method.includes('Mobile')) return '📱';
  if (method.includes('Bank')) return '🏦';
  if (method.includes('Split')) return '🔀';
  if (method.includes('Credit')) return '📒';
  if (method.includes('Cash')) return '💵';
  return '💳';
}

export function accountEmoji(account: PosAccountType | string): string {
  if (account === 'Cash Drawer') return '💵';
  if (account === 'MTN MoMo Wallet') return '📱';
  if (account === 'Airtel Money Wallet') return '📲';
  if (account === 'Bank Account') return '🏦';
  return '💰';
}

export function roleEmoji(role: PosUserRole | string): string {
  if (role === 'Owner') return '👑';
  if (role === 'Manager') return '🧑‍💼';
  if (role === 'Accountant') return '📊';
  return '🛒';
}

export function formatAmountUG(amount: number, currency = 'UGX'): string {
  const rounded = currency === 'UGX' || currency === 'KES' ? Math.round(amount) : amount;
  return `${currency} ${rounded.toLocaleString('en-UG', {
    minimumFractionDigits: currency === 'UGX' ? 0 : 2,
    maximumFractionDigits: currency === 'UGX' ? 0 : 2,
  })}`;
}

export function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('en-UG', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function detectUgandaNetwork(phone: string): 'MTN Uganda' | 'Airtel Uganda' | 'Other / Unknown' {
  const digits = phone.replace(/\D/g, '');
  const local = digits.startsWith('256') ? `0${digits.slice(3)}` : digits;
  if (/^0(77|78|76|39)/.test(local)) return 'MTN Uganda';
  if (/^0(70|75|74)/.test(local)) return 'Airtel Uganda';
  return 'Other / Unknown';
}

export function isValidUgandaPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('256')) return digits.length === 12;
  if (digits.startsWith('0')) return digits.length === 10;
  return false;
}

export function calculatePosVat(taxableAmount: number, mode: PosVatMode): number {
  if (taxableAmount <= 0) return 0;
  if (mode === 'Standard 18%') return Math.round(taxableAmount * UGANDA_VAT_RATE);
  return 0;
}

export function generateEfrisFdn(): string {
  const num1 = Math.floor(320000000 + Math.random() * 670000000);
  const num2 = Math.floor(100 + Math.random() * 899);
  return `${num1}${num2}`;
}

export function generateVerificationCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 20; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function buildEfrisQrString(fdn: string, verificationCode: string, sellerTin: string, total: number): string {
  const cleanTin = sellerTin || '1018492034';
  return `URA-EFRIS|FDN:${fdn}|VC:${verificationCode}|TIN:${cleanTin}|TOT:${Math.round(total)}`;
}

export function generateMomoRef(method: PosPaymentMethod): string {
  const prefix = method === 'Airtel Money' ? 'AM' : method === 'MTN MoMo' ? 'MM' : 'TX';
  const ts = String(Date.now()).slice(-7);
  const rand = Math.floor(100 + Math.random() * 899);
  return `${prefix}${ts}${rand}`;
}

export function paymentMethodToAccount(method: PosPaymentMethod): PosAccountType {
  if (method === 'MTN MoMo') return 'MTN MoMo Wallet';
  if (method === 'Airtel Money') return 'Airtel Money Wallet';
  if (method === 'Bank Transfer') return 'Bank Account';
  return 'Cash Drawer';
}

export function paymentMethodToSaleMethod(method: PosPaymentMethod): 'Cash' | 'Mobile Money' | 'Bank Transfer' | 'Card' {
  if (method === 'MTN MoMo' || method === 'Airtel Money') return 'Mobile Money';
  if (method === 'Bank Transfer') return 'Bank Transfer';
  return 'Cash';
}

export async function hashPosPin(ownerId: string, pin: string): Promise<string> {
  const input = `${ownerId}:ugpos:${pin.trim()}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(input);
      const buf = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 48);
    }
  } catch {
    // Fallback deterministic hash below
  }
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Generates a crisp deterministic 21x21 QR-like SVG matrix (with authentic finder squares)
 * for thermal 80mm receipt previews. Clearly marked as EFRIS Sandbox QR when printed.
 */
export function buildQrMatrix(seed: string, size = 21): boolean[][] {
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 7; c += 1) {
        const border = r === 0 || r === 6 || c === 0 || c === 6;
        const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = border || inner;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let state = 1779033703;
  for (let i = 0; i < seed.length; i += 1) {
    state = Math.imul(state ^ seed.charCodeAt(i), 2654435761) >>> 0;
  }

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      if (r === 6 || c === 6) {
        grid[r][c] = (r + c) % 2 === 0;
        continue;
      }
      state = Math.imul(state ^ (state >>> 15), 2246822507) >>> 0;
      state = (state + r * 31 + c * 17) >>> 0;
      grid[r][c] = (state & 1) === 1;
    }
  }
  return grid;
}

export function exportRowsToCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  triggerCsvDownload(filename, csv);
}

export function sanitizeUgandaWhatsAppPhone(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('256') && digits.length >= 12) return digits.slice(0, 12);
  if (digits.startsWith('0') && digits.length === 10) return `256${digits.slice(1)}`;
  if (digits.length >= 9 && digits.length <= 15) return digits;
  return '';
}

export function buildWhatsAppReceiptUrl(
  receipt: PosReceipt,
  businessName: string,
  sellerTin: string,
  currency = 'UGX',
  customerPhone?: string
): string {
  const lines = [
    `*${businessName}*`,
    `Receipt: ${receipt.receiptNo} (${receipt.date})`,
    `Customer: ${receipt.customerName}`,
    `Items: ${receipt.itemsSummary}`,
    `Subtotal: ${formatAmountUG(receipt.subtotal, currency)}`,
    ...(receipt.discount > 0 ? [`Discount: -${formatAmountUG(receipt.discount, currency)}`] : []),
    `VAT (${receipt.vatMode}): ${formatAmountUG(receipt.vatAmount, currency)}`,
    `*TOTAL: ${formatAmountUG(receipt.total, currency)}*`,
    `Payment: ${receipt.paymentMethod}${receipt.paymentRef ? ` (${receipt.paymentRef})` : ''}`,
    ...(receipt.efrisFdn ? [`URA Seller ${sellerTin}`, `EFRIS FDN: ${receipt.efrisFdn}`, `VC: ${receipt.efrisVerificationCode}`] : []),
    '',
    'Webale nnyo! Thank you for shopping with us.',
  ];
  const intlPhone = sanitizeUgandaWhatsAppPhone(customerPhone || receipt.momoPhone);
  const text = encodeURIComponent(lines.join('\n'));
  return intlPhone ? `https://wa.me/${intlPhone}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function buildWhatsAppCreditReminderUrl(
  credit: CustomerCreditRecord,
  businessName: string,
  currency = 'UGX'
): string {
  const lines = [
    `Hello ${credit.customerName},`,
    `Friendly reminder from *${businessName}* regarding your account balance:`,
    `Ref: ${credit.creditRef}${credit.receiptNo ? ` (Receipt ${credit.receiptNo})` : ''}`,
    `Original Amount: ${formatAmountUG(credit.originalAmount, currency)}`,
    `Paid So Far: ${formatAmountUG(credit.paidAmount, currency)}`,
    `*Balance Due: ${formatAmountUG(credit.balance, currency)}*`,
    ...(credit.dueDate ? [`Due Date: ${credit.dueDate}`] : []),
    '',
    'You can pay via Cash, MTN MoMo (*165*3#), or Airtel Money (*185*9#). Thank you!',
  ];
  const intlPhone = sanitizeUgandaWhatsAppPhone(credit.customerPhone);
  const text = encodeURIComponent(lines.join('\n'));
  return intlPhone ? `https://wa.me/${intlPhone}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1120;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.07);
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // Audio feedback is optional
  }
}

export function findInventoryItemByBarcode(
  inventory: InventoryItem[],
  rawCode: string
): InventoryItem | null {
  const trimmed = rawCode.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  const candidateCodes = new Set<string>([lower]);
  if (/^\d{12}$/.test(lower)) {
    candidateCodes.add(`0${lower}`);
  } else if (/^0\d{12}$/.test(lower)) {
    candidateCodes.add(lower.slice(1));
  }

  const matchesToken = (text: string): boolean => {
    const tokens = text
      .toLowerCase()
      .split(/[\s,;|\n\r/]+/)
      .map((t) => t.replace(/^(barcode|ean|upc|sku)[:=]?/i, '').trim())
      .filter(Boolean);
    return tokens.some((t) => candidateCodes.has(t));
  };

  return (
    inventory.find((i) => candidateCodes.has((i.sku || '').trim().toLowerCase())) ||
    inventory.find((i) => matchesToken(i.notes || '')) ||
    inventory.find((i) => (i.name || '').trim().toLowerCase() === lower) ||
    (!/^\d+$/.test(lower) && lower.length >= 3
      ? inventory.find((i) => (i.notes || '').toLowerCase().includes(lower))
      : undefined) ||
    null
  );
}

export function appendBarcodeToNotes(existingNotes: string | undefined, barcode: string): string {
  const cleanCode = barcode.trim();
  if (!cleanCode) return existingNotes || '';
  const current = (existingNotes || '').trim();
  const alreadyHas = current
    .toLowerCase()
    .split(/[\s,;|\n\r]+/)
    .some((t) => t.replace(/^(barcode|ean|upc|sku)[:=]?/i, '') === cleanCode.toLowerCase());
  if (alreadyHas) return current;
  return current ? `${current} · Barcode: ${cleanCode}` : `Barcode: ${cleanCode}`;
}
