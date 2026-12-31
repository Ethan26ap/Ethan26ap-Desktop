import { buildQrMatrix, formatAmountUG } from './ugandaPos';
import { buildStockLeftByIdMap } from './formatters';
import { round2 } from './validation';
import type {
  BusinessProfile,
  CurrencyCode,
  CustomerRecord,
  InventoryItem,
  PosPaymentMethod,
  PosReceipt,
  PosReceiptLineItem,
  PosVatMode,
  SalePaymentMethod,
  SaleRecord,
} from '../types/workbook';

export type ReceiptExportFormat = 'png' | 'jpeg' | 'pdf';

export interface ReceiptShareResult {
  outcome: 'shared' | 'downloaded' | 'cancelled';
  filename: string;
}

export interface ReceiptDisplayMeta {
  /** Overrides printed payment method label (e.g. "Card", "Check", "Mobile Money"). */
  displayPaymentMethod?: string;
  /** Marks receipt as originating from the Sales sheet rather than a fiscalized POS checkout. */
  isSalesSheetReceipt?: boolean;
  /** Optional customer phone for WhatsApp share link. */
  customerPhone?: string;
}

function sanitizeFilenamePart(raw: string): string {
  return (raw || 'receipt').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'receipt';
}

function mapSaleMethodToPosMethod(method: SalePaymentMethod): PosPaymentMethod {
  if (method === 'Mobile Money') return 'MTN MoMo';
  if (method === 'Bank Transfer') return 'Bank Transfer';
  if (method === 'Cash') return 'Cash';
  return 'Bank Transfer';
}

function findCustomerPhone(customerName: string, customers: CustomerRecord[]): string {
  const key = customerName.trim().toLowerCase();
  if (!key) return '';
  const match = customers.find(
    (c) =>
      (c.company || '').trim().toLowerCase() === key ||
      (c.name || '').trim().toLowerCase() === key
  );
  return (match?.phone || '').trim();
}

/**
 * Resolves a shareable receipt object from a SaleRecord row.
 * Prefers the linked PosReceipt when the sale originated in POS Checkout so
 * EFRIS FDN/QR, MoMo references, discounts, and cashier metadata are preserved.
 * Otherwise builds a clean unified receipt across all Sales rows sharing invoiceNo.
 * Never includes internal cost data (unitCost / costOfSales / profit).
 */
export function buildReceiptFromSaleGroup(
  sale: SaleRecord,
  allSales: SaleRecord[],
  posReceipts: PosReceipt[],
  customers: CustomerRecord[],
  profile: BusinessProfile | null,
  inventory: InventoryItem[] = []
): { receipt: PosReceipt; meta: ReceiptDisplayMeta } {
  const invKey = (sale.invoiceNo || '').trim().toLowerCase();
  const stockLeftById = buildStockLeftByIdMap(inventory, allSales);

  const linkedPos = posReceipts.find(
    (r) =>
      (r.saleIds && r.saleIds.includes(sale.id)) ||
      (r.saleId && r.saleId === sale.id) ||
      (invKey && (r.receiptNo || '').trim().toLowerCase() === invKey)
  );

  if (linkedPos) {
    const enrichedLineItems = linkedPos.lineItems?.map((li) => {
      if (li.stockLeft !== undefined) return li;
      const matchedInv = inventory.find(
        (inv) =>
          inv.id === li.itemId ||
          (inv.sku || '').trim().toLowerCase() === (li.sku || '').trim().toLowerCase() ||
          (inv.name || '').trim().toLowerCase() === (li.name || '').trim().toLowerCase()
      );
      return {
        ...li,
        stockLeft: matchedInv ? stockLeftById.get(matchedInv.id) : undefined,
      };
    });
    const phone =
      linkedPos.momoPhone || findCustomerPhone(linkedPos.customerName || sale.customerName, customers);
    return {
      receipt: {
        ...linkedPos,
        lineItems: enrichedLineItems,
      },
      meta: {
        isSalesSheetReceipt: false,
        customerPhone: phone,
      },
    };
  }

  const group = invKey
    ? allSales.filter((s) => (s.invoiceNo || '').trim().toLowerCase() === invKey)
    : [sale];
  const lines = group.length > 0 ? group : [sale];

  const subtotal = round2(lines.reduce((s, r) => s + (Number(r.subtotal) || 0), 0));
  const taxAmount = round2(lines.reduce((s, r) => s + (Number(r.taxAmount) || 0), 0));
  const total = round2(lines.reduce((s, r) => s + (Number(r.total) || 0), 0));
  const itemsCount = round2(lines.reduce((s, r) => s + (Number(r.quantity) || 0), 0));

  const lineItems: PosReceiptLineItem[] = lines.map((r) => {
    const matchedInv = inventory.find(
      (inv) =>
        inv.id === r.id ||
        (inv.name || '').trim().toLowerCase() === (r.itemDescription || '').trim().toLowerCase()
    );
    const stockLeft = matchedInv ? stockLeftById.get(matchedInv.id) : undefined;
    return {
      itemId: r.id,
      sku: matchedInv?.sku || '',
      name: r.itemDescription || 'Item',
      unit: matchedInv?.unit || 'Unit',
      quantity: Number(r.quantity) || 0,
      unitPrice: Number(r.unitPrice) || 0,
      stockLeft,
    };
  });

  const maxTaxRate = lines.reduce((m, r) => Math.max(m, Number(r.taxRate) || 0), 0);
  const vatMode: PosVatMode = maxTaxRate > 0 ? 'Standard 18%' : 'Exempt';
  const allPaid = lines.every((r) => r.status === 'Paid');

  const receipt: PosReceipt = {
    id: `sale-rcp-${sale.id}`,
    ownerId: sale.ownerId,
    receiptNo: sale.invoiceNo || 'INV-0001',
    date: sale.date,
    time: '',
    customerName: sale.customerName || 'Walk-in Customer',
    buyerTin: '',
    cashierName: profile?.ownerName || 'Sales Desk',
    cashierRole: 'Sales',
    itemsSummary: lines
      .map((r) => `${r.itemDescription || 'Item'} (${r.quantity})`)
      .join(', '),
    itemsCount,
    lineItems,
    subtotal,
    discount: 0,
    vatMode,
    vatAmount: taxAmount,
    total,
    amountTendered: allPaid ? total : 0,
    changeDue: 0,
    paymentMethod: mapSaleMethodToPosMethod(sale.paymentMethod),
    paymentRef: '',
    momoPhone: '',
    momoStatus: 'Not Applicable',
    efrisStatus: 'Pending',
    efrisFdn: '',
    efrisVerificationCode: '',
    efrisQrData: '',
    saleId: sale.id,
    saleIds: lines.map((r) => r.id),
    inventoryDeducted: false,
    status: allPaid ? 'Completed' : 'Pending',
    notes: sale.notes || '',
  };

  return {
    receipt,
    meta: {
      displayPaymentMethod: sale.paymentMethod,
      isSalesSheetReceipt: true,
      customerPhone: findCustomerPhone(sale.customerName, customers),
    },
  };
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = String(text || '').split(/\r?\n/);
  const result: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      result.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) result.push(current);
        // Break overly long single tokens
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) result.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) result.push(current);
  }

  return result;
}

/**
 * Renders a crisp, print-grade 80mm receipt directly onto an HTML5 Canvas
 * so PNG, JPEG, and PDF exports work reliably offline and across browsers
 * without relying on DOM screenshot hacks.
 */
export function renderReceiptCanvas(
  receipt: PosReceipt,
  profile: BusinessProfile | null,
  currency: CurrencyCode,
  meta?: ReceiptDisplayMeta,
  scale = 2.5
): HTMLCanvasElement {
  const width = 360;
  const padX = 22;
  const innerW = width - padX * 2;
  const mono = '"JetBrains Mono", "SFMono-Regular", Menlo, Consolas, monospace';
  const sans = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  const businessName = profile?.businessName || 'My Business';
  const address =
    [profile?.streetAddress, profile?.city, profile?.country].filter(Boolean).join(', ') || '';
  const sellerTin = profile?.taxId || '';
  const isVoid =
    receipt.status === 'Refunded' ||
    receipt.status === 'Voided' ||
    receipt.efrisStatus === 'Voided';
  const isSalesOnly = Boolean(meta?.isSalesSheetReceipt && !receipt.efrisFdn);
  const docTitle = isVoid
    ? 'VOIDED / REFUNDED RECEIPT'
    : receipt.efrisStatus === 'Fiscalized' && receipt.efrisFdn
      ? 'TAX INVOICE / EFRIS RECEIPT'
      : isSalesOnly
        ? receipt.status === 'Pending'
          ? 'SALES INVOICE (PAYMENT PENDING)'
          : 'OFFICIAL SALES RECEIPT'
        : 'SALES RECEIPT (PENDING EFRIS)';

  const paymentLabel = meta?.displayPaymentMethod || receipt.paymentMethod;
  const hasLineItems = Array.isArray(receipt.lineItems) && receipt.lineItems.length > 0;
  const qrMatrix = receipt.efrisFdn
    ? buildQrMatrix(receipt.efrisQrData || receipt.receiptNo, 21)
    : null;

  // Measure pass
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = width;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext('2d')!;

  const drawOrMeasure = (ctx: CanvasRenderingContext2D, paint: boolean): number => {
    let y = 0;

    // Top brand accent strip
    if (paint) {
      ctx.fillStyle = '#14532D';
      ctx.fillRect(0, 0, width, 10);
      ctx.fillStyle = '#D49B1A';
      ctx.fillRect(0, 10, width, 3);
    }
    y = 30;

    const drawDashedRule = () => {
      if (paint) {
        ctx.save();
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(padX, y);
        ctx.lineTo(width - padX, y);
        ctx.stroke();
        ctx.restore();
      }
      y += 14;
    };

    const drawCenteredWrapped = (
      text: string,
      font: string,
      color: string,
      lineH: number
    ) => {
      ctx.font = font;
      const lines = wrapTextLines(ctx, text, innerW);
      if (paint) {
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
      }
      for (const ln of lines) {
        if (paint) ctx.fillText(ln, width / 2, y);
        y += lineH;
      }
    };

    const drawPair = (
      left: string,
      right: string,
      options?: {
        leftColor?: string;
        rightColor?: string;
        leftFont?: string;
        rightFont?: string;
        lineH?: number;
      }
    ) => {
      const lFont = options?.leftFont || `400 10.5px ${mono}`;
      const rFont = options?.rightFont || `500 10.5px ${mono}`;
      const lineH = options?.lineH || 15;
      ctx.font = rFont;
      const rightW = ctx.measureText(right).width;
      const maxLeftW = Math.max(80, innerW - rightW - 10);
      ctx.font = lFont;
      const leftLines = wrapTextLines(ctx, left, maxLeftW);

      if (paint) {
        ctx.textBaseline = 'top';
        ctx.fillStyle = options?.leftColor || '#4E2B16';
        ctx.textAlign = 'left';
        leftLines.forEach((ln, idx) => {
          ctx.fillText(ln, padX, y + idx * lineH);
        });
        ctx.font = rFont;
        ctx.fillStyle = options?.rightColor || '#1C0E05';
        ctx.textAlign = 'right';
        ctx.fillText(right, width - padX, y);
      }
      y += Math.max(1, leftLines.length) * lineH;
    };

    // Business Header
    drawCenteredWrapped(businessName, `700 16px ${sans}`, '#14532D', 20);
    y += 2;
    if (address) drawCenteredWrapped(address, `400 10px ${sans}`, '#3E200F', 14);
    if (profile?.phone) drawCenteredWrapped(`Tel: ${profile.phone}`, `400 10px ${mono}`, '#3E200F', 14);
    if (profile?.email) drawCenteredWrapped(profile.email, `400 9.5px ${sans}`, '#4E2B16', 13);
    if (sellerTin) {
      drawCenteredWrapped(`TIN / Tax ID: ${sellerTin}`, `600 10px ${mono}`, '#1C0E05', 14);
    }
    y += 5;
    drawCenteredWrapped(
      docTitle,
      `700 10.5px ${mono}`,
      isVoid ? '#BE123C' : '#14532D',
      15
    );
    y += 6;
    drawDashedRule();

    // Receipt Metadata
    drawPair('Receipt / Inv No:', receipt.receiptNo, { rightFont: `700 10.5px ${mono}` });
    drawPair('Date:', `${receipt.date}${receipt.time ? ` ${receipt.time}` : ''}`);
    if (receipt.cashierName) {
      const cashierText = receipt.cashierRole
        ? `${receipt.cashierName} (${receipt.cashierRole})`
        : receipt.cashierName;
      drawPair('Served By:', cashierText);
    }
    drawPair('Customer:', receipt.customerName || 'Walk-in Customer', {
      rightFont: `600 10.5px ${mono}`,
    });
    if (receipt.buyerTin) drawPair('Buyer TIN:', receipt.buyerTin);
    y += 4;
    drawDashedRule();

    // Items Section (strictly customer-facing — never prints unitCost or costOfSales)
    if (paint) {
      ctx.font = `700 10px ${mono}`;
      ctx.fillStyle = '#2E170A';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`ITEMS (${receipt.itemsCount})`, padX, y);
      ctx.textAlign = 'right';
      ctx.fillText('AMOUNT', width - padX, y);
    }
    y += 17;

    if (hasLineItems) {
      for (const line of receipt.lineItems!) {
        const lineTotal = round2((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0));
        const unitLabel = line.unit && line.unit !== 'Unit' ? ` ${line.unit}` : '';
        const itemLabel = line.name || 'Item';
        ctx.font = `600 10.5px ${mono}`;
        const nameLines = wrapTextLines(ctx, itemLabel, innerW);
        if (paint) {
          ctx.fillStyle = '#1C0E05';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          nameLines.forEach((ln, idx) => ctx.fillText(ln, padX, y + idx * 14));
        }
        y += nameLines.length * 14;
        drawPair(
          `  ${line.quantity}${unitLabel} × ${formatAmountUG(Number(line.unitPrice) || 0, currency)}`,
          formatAmountUG(lineTotal, currency),
          {
            leftColor: '#4E2B16',
            rightColor: '#1C0E05',
            leftFont: `400 10px ${mono}`,
            rightFont: `500 10px ${mono}`,
            lineH: 14,
          }
        );
        if (line.stockLeft !== undefined && Number.isFinite(line.stockLeft)) {
          if (paint) {
            ctx.font = `italic 400 9px ${mono}`;
            ctx.fillStyle = '#64748B';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(`  Qty left after sale: ${line.stockLeft}${unitLabel}`, padX, y);
          }
          y += 13;
        }
        y += 3;
      }
    } else {
      ctx.font = `400 10.5px ${mono}`;
      const summaryLines = wrapTextLines(ctx, receipt.itemsSummary || 'Sale Item', innerW);
      if (paint) {
        ctx.fillStyle = '#1C0E05';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        summaryLines.forEach((ln, idx) => ctx.fillText(ln, padX, y + idx * 15));
      }
      y += summaryLines.length * 15 + 4;
    }

    y += 4;
    drawDashedRule();

    // Totals Block
    drawPair('Subtotal', formatAmountUG(receipt.subtotal, currency));
    if (receipt.discount > 0) {
      drawPair('Discount', `-${formatAmountUG(receipt.discount, currency)}`, {
        leftColor: '#047857',
        rightColor: '#047857',
      });
    }
    const taxLabel = isSalesOnly
      ? receipt.vatAmount > 0
        ? 'Tax / VAT'
        : 'Tax / VAT (0%)'
      : `VAT (${receipt.vatMode})`;
    drawPair(taxLabel, formatAmountUG(receipt.vatAmount, currency));

    y += 4;
    if (paint) {
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(width - padX, y);
      ctx.stroke();
    }
    y += 8;

    drawPair('TOTAL', formatAmountUG(receipt.total, currency), {
      leftColor: '#1C0E05',
      rightColor: '#14532D',
      leftFont: `700 13.5px ${mono}`,
      rightFont: `700 13.5px ${mono}`,
      lineH: 20,
    });
    y += 4;
    drawDashedRule();

    // Payment Block
    drawPair('Payment Method', paymentLabel, { rightFont: `700 10.5px ${mono}` });
    drawPair('Status', receipt.status, {
      rightColor: isVoid ? '#BE123C' : receipt.status === 'Pending' ? '#B45309' : '#14532D',
      rightFont: `700 10.5px ${mono}`,
    });
    if (receipt.momoPhone) drawPair('MoMo Phone', receipt.momoPhone);
    if (receipt.paymentRef) drawPair('Reference', receipt.paymentRef);
    if (receipt.amountTendered > 0 || receipt.changeDue > 0) {
      drawPair('Amount Tendered', formatAmountUG(receipt.amountTendered, currency));
      drawPair('Change Due', formatAmountUG(receipt.changeDue, currency), {
        rightFont: `700 10.5px ${mono}`,
      });
    }
    y += 4;
    drawDashedRule();

    // EFRIS QR Section (only when fiscalized with FDN)
    if (receipt.efrisFdn && qrMatrix) {
      drawCenteredWrapped('URA EFRIS FISCAL INFORMATION (SANDBOX)', `700 9px ${mono}`, '#14532D', 13);
      y += 2;
      drawCenteredWrapped(`FDN: ${receipt.efrisFdn}`, `600 10px ${mono}`, '#1C0E05', 14);
      if (receipt.efrisVerificationCode) {
        drawCenteredWrapped(`VC: ${receipt.efrisVerificationCode}`, `500 9.5px ${mono}`, '#2E170A', 13);
      }
      y += 6;
      const qrSize = 108;
      const qrX = (width - qrSize) / 2;
      const cellSize = (qrSize - 10) / qrMatrix.length;
      if (paint) {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1;
        ctx.fillRect(qrX, y, qrSize, qrSize);
        ctx.strokeRect(qrX, y, qrSize, qrSize);
        ctx.fillStyle = '#0F172A';
        qrMatrix.forEach((row, r) => {
          row.forEach((cell, c) => {
            if (cell) {
              ctx.fillRect(
                qrX + 5 + c * cellSize,
                y + 5 + r * cellSize,
                cellSize + 0.25,
                cellSize + 0.25
              );
            }
          });
        });
      }
      y += qrSize + 8;
      drawCenteredWrapped('Verify on efris.ura.go.ug', `400 9px ${mono}`, '#4E2B16', 13);
      y += 4;
    }

    if (profile?.invoiceTerms) {
      drawCenteredWrapped(profile.invoiceTerms, `400 9px ${sans}`, '#64748B', 12);
      y += 4;
    }

    drawCenteredWrapped('Webale nnyo! Thank you for your business.', `600 10px ${sans}`, '#14532D', 14);
    if (profile?.website) {
      drawCenteredWrapped(profile.website, `400 9px ${sans}`, '#64748B', 12);
    }

    y += 18;
    // Bottom subtle gold bar
    if (paint) {
      ctx.fillStyle = '#D49B1A';
      ctx.fillRect(0, y - 4, width, 4);
    }

    return y;
  };

  const totalHeight = drawOrMeasure(mctx, false);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(totalHeight * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Solid crisp white background (important for JPEG which lacks transparency)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalHeight);

  drawOrMeasure(ctx, true);

  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not generate receipt image.'));
      },
      mimeType,
      quality
    );
  });
}

export async function generateReceiptFile(
  receipt: PosReceipt,
  profile: BusinessProfile | null,
  currency: CurrencyCode,
  format: ReceiptExportFormat,
  meta?: ReceiptDisplayMeta
): Promise<{ file: File; blob: Blob; filename: string }> {
  const baseName = `receipt-${sanitizeFilenamePart(receipt.receiptNo)}`;
  const canvas = renderReceiptCanvas(receipt, profile, currency, meta, 2.5);

  if (format === 'png') {
    const blob = await canvasToBlob(canvas, 'image/png');
    const filename = `${baseName}.png`;
    return {
      file: new File([blob], filename, { type: 'image/png' }),
      blob,
      filename,
    };
  }

  if (format === 'jpeg') {
    const blob = await canvasToBlob(canvas, 'image/jpeg', 0.94);
    const filename = `${baseName}.jpg`;
    return {
      file: new File([blob], filename, { type: 'image/jpeg' }),
      blob,
      filename,
    };
  }

  // PDF with exact 80mm receipt width and proportional height (zero awkward page splits)
  const { jsPDF } = await import('jspdf');
  const widthMm = 80;
  const heightMm = Math.max(80, Math.round((canvas.height / canvas.width) * widthMm * 10) / 10);
  const docPdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [widthMm, heightMm],
    compress: true,
  });
  const imgData = canvas.toDataURL('image/jpeg', 0.95);
  docPdf.addImage(imgData, 'JPEG', 0, 0, widthMm, heightMm);
  const blob = docPdf.output('blob');
  const filename = `${baseName}.pdf`;
  return {
    file: new File([blob], filename, { type: 'application/pdf' }),
    blob,
    filename,
  };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadReceiptFile(
  receipt: PosReceipt,
  profile: BusinessProfile | null,
  currency: CurrencyCode,
  format: ReceiptExportFormat,
  meta?: ReceiptDisplayMeta
): Promise<string> {
  const { blob, filename } = await generateReceiptFile(receipt, profile, currency, format, meta);
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function shareReceiptFile(
  receipt: PosReceipt,
  profile: BusinessProfile | null,
  currency: CurrencyCode,
  format: ReceiptExportFormat,
  meta?: ReceiptDisplayMeta
): Promise<ReceiptShareResult> {
  const { file, blob, filename } = await generateReceiptFile(receipt, profile, currency, format, meta);
  const businessName = profile?.businessName || 'My Business';
  const shareTitle = `Receipt ${receipt.receiptNo} — ${businessName}`;
  const shareText = `Receipt ${receipt.receiptNo} for ${receipt.customerName} (${formatAmountUG(
    receipt.total,
    currency
  )}) from ${businessName}.`;

  try {
    const nav = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean;
    };
    if (
      typeof nav.share === 'function' &&
      typeof nav.canShare === 'function' &&
      nav.canShare({ files: [file] })
    ) {
      await nav.share({
        title: shareTitle,
        text: shareText,
        files: [file],
      });
      return { outcome: 'shared', filename };
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { outcome: 'cancelled', filename };
    }
    // Fall back to direct file download if share sheet fails in this browser/iframe
  }

  triggerBlobDownload(blob, filename);
  return { outcome: 'downloaded', filename };
}
