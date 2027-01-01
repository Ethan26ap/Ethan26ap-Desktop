import { WORKSPACE_PROJECT_ID } from '../firebase';
import type {
  CurrencyCode,
  InventoryItem,
  OnlineOrderChannel,
  OnlineOrderRecord,
  OnlinePaymentMethod,
  OnlinePaymentStatus,
  SaleRecord,
  WorkbookData,
} from '../types/workbook';
import { buildStockLeftByIdMap, formatMoney } from './formatters';
import { todayISO } from './validation';

export const CHAT_CONSOLE_URL = `https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=${encodeURIComponent(
  WORKSPACE_PROJECT_ID || 'sound-core-nlhpf'
)}`;

export class WorkspaceApiError extends Error {
  status: number;
  isAuthError: boolean;
  isChatConfigError: boolean;

  constructor(message: string, status: number, isChatConfigError = false) {
    super(message);
    this.name = 'WorkspaceApiError';
    this.status = status;
    this.isAuthError = status === 401;
    this.isChatConfigError = isChatConfigError;
  }
}

async function wsFetch<T>(
  url: string,
  accessToken: string,
  options: RequestInit = {},
  context: 'drive' | 'sheets' | 'forms' | 'chat' = 'drive'
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    let rawMsg = `Google API request failed (${res.status})`;
    try {
      const errBody = await res.json();
      rawMsg = errBody?.error?.message || rawMsg;
    } catch {
      try {
        const text = await res.text();
        if (text) rawMsg = text.slice(0, 300);
      } catch {
        // ignore body read errors
      }
    }

    const isChatConfigError =
      context === 'chat' &&
      (res.status === 404 ||
        rawMsg.toLowerCase().includes('chat app not found') ||
        rawMsg.toLowerCase().includes('hangouts-chat') ||
        rawMsg.toLowerCase().includes('configure the app') ||
        rawMsg.toLowerCase().includes('chat api has not been used') ||
        rawMsg.toLowerCase().includes('google workspace'));

    throw new WorkspaceApiError(rawMsg, res.status, isChatConfigError);
  }

  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

// ---------- Drive Listing Helpers ----------
export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export async function listDriveSpreadsheets(accessToken: string): Promise<DriveFileSummary[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,webViewLink)');
  const data = await wsFetch<{ files?: DriveFileSummary[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=30&orderBy=modifiedTime%20desc&fields=${fields}`,
    accessToken,
    {},
    'drive'
  );
  return data.files || [];
}

export async function listDriveForms(accessToken: string): Promise<DriveFileSummary[]> {
  const q = encodeURIComponent("mimeType='application/vnd.google-apps.form' and trashed=false");
  const fields = encodeURIComponent('files(id,name,mimeType,modifiedTime,webViewLink)');
  const data = await wsFetch<{ files?: DriveFileSummary[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=30&orderBy=modifiedTime%20desc&fields=${fields}`,
    accessToken,
    {},
    'drive'
  );
  return data.files || [];
}

// ---------- Google Sheets API ----------
export interface SheetTabMeta {
  sheetId: number;
  title: string;
  rowCount?: number;
  columnCount?: number;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheets: SheetTabMeta[];
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const fields = encodeURIComponent(
    'spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title,gridProperties)'
  );
  const data = await wsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId: number;
        title: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(`https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=${fields}`, accessToken, {}, 'sheets');

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl: data.spreadsheetUrl,
    sheets: (data.sheets || [])
      .map((s) => s.properties)
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map((p) => ({
        sheetId: p.sheetId,
        title: p.title,
        rowCount: p.gridProperties?.rowCount,
        columnCount: p.gridProperties?.columnCount,
      })),
  };
}

export async function readSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  maxRows = 100
): Promise<string[][]> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const quotedTitle = `'${sheetTitle.replace(/'/g, "''")}'!A1:Z${maxRows}`;
  const safeRange = encodeURIComponent(quotedTitle);
  const data = await wsFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${safeRange}`,
    accessToken,
    {},
    'sheets'
  );
  return data.values || [];
}

export type WorkbookExportDataset =
  | 'onlineOrders'
  | 'inventory'
  | 'sales'
  | 'expenses'
  | 'customers';

export function buildDatasetRows(
  data: WorkbookData,
  dataset: WorkbookExportDataset
): (string | number)[][] {
  switch (dataset) {
    case 'onlineOrders':
      return [
        [
          'Order No',
          'Date',
          'Customer',
          'Phone',
          'Email',
          'Location',
          'Channel',
          'Item / Booking',
          'Qty',
          'Unit Price',
          'Total',
          'Status',
          'Payment Status',
          'Payment Method',
          'Payment Ref',
          'Refund Amount',
          'Refund Date',
          'Notes',
        ],
        ...(data.onlineOrders || []).map((o) => [
          o.orderNo,
          o.date,
          o.customerName,
          o.customerPhone || '',
          o.customerEmail || '',
          o.deliveryLocation || '',
          o.channel,
          o.itemDescription,
          o.quantity,
          o.unitPrice,
          o.total,
          o.status,
          o.paymentStatus || 'Unpaid',
          o.paymentMethod || 'None',
          o.paymentRef || '',
          o.refundAmount || 0,
          o.refundDate || '',
          o.notes || '',
        ]),
      ];
    case 'inventory':
      return [
        [
          'SKU',
          'Item Name',
          'Category',
          'Supplier',
          'Unit',
          'Qty On Hand',
          'Reorder Level',
          'Unit Cost',
          'Selling Price',
          'Stock Value',
          'Status',
        ],
        ...data.inventory.map((i) => [
          i.sku,
          i.name,
          i.category,
          i.supplier,
          i.unit,
          i.quantity,
          i.reorderLevel,
          i.unitCost,
          i.sellingPrice,
          i.stockValue,
          i.status,
        ]),
      ];
    case 'sales':
      return [
        [
          'Invoice No',
          'Date',
          'Customer',
          'Item',
          'Category',
          'Qty',
          'Unit Price',
          'Subtotal',
          'Tax',
          'Total',
          'Payment Method',
          'Status',
        ],
        ...data.sales.map((s) => [
          s.invoiceNo,
          s.date,
          s.customerName,
          s.itemDescription,
          s.category,
          s.quantity,
          s.unitPrice,
          s.subtotal,
          s.taxAmount,
          s.total,
          s.paymentMethod,
          s.status,
        ]),
      ];
    case 'expenses':
      return [
        ['Ref No', 'Date', 'Vendor', 'Category', 'Description', 'Amount', 'Method', 'Status'],
        ...data.expenses.map((e) => [
          e.refNo,
          e.date,
          e.vendor,
          e.category,
          e.description,
          e.amount,
          e.paymentMethod,
          e.status,
        ]),
      ];
    case 'customers':
      return [
        ['Code', 'Name', 'Company', 'Phone', 'Email', 'Location', 'Segment', 'Status'],
        ...data.customers.map((c) => [
          c.code,
          c.name,
          c.company,
          c.phone,
          c.email,
          c.location,
          c.segment,
          c.status,
        ]),
      ];
  }
}

export async function writeSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  rows: (string | number)[][]
): Promise<{ updatedCells: number; updatedRange: string }> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const quotedTitle = `'${sheetTitle.replace(/'/g, "''")}'!A1`;
  const safeClearRange = encodeURIComponent(`'${sheetTitle.replace(/'/g, "''")}'!A1:Z2000`);
  const safeRange = encodeURIComponent(quotedTitle);

  await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${safeClearRange}:clear`,
    accessToken,
    { method: 'POST' },
    'sheets'
  );

  const res = await wsFetch<{ updatedCells?: number; updatedRange?: string }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${safeRange}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values: rows }),
    },
    'sheets'
  );

  return {
    updatedCells: res.updatedCells || 0,
    updatedRange: res.updatedRange || sheetTitle,
  };
}

export async function createLedgerSpreadsheet(
  accessToken: string,
  data: WorkbookData,
  title?: string
): Promise<SpreadsheetMeta> {
  const bizName = data.profile?.businessName?.trim() || 'Ethan Grain & Produce Store';
  const sheetTitle = title?.trim() || `${bizName} — UG Online Produce Store (${todayISO()})`;
  const tabDefs: Array<{ title: string; dataset: WorkbookExportDataset }> = [
    { title: 'Online Orders', dataset: 'onlineOrders' },
    { title: 'Inventory', dataset: 'inventory' },
    { title: 'Sales', dataset: 'sales' },
    { title: 'Expenses', dataset: 'expenses' },
    { title: 'Customers', dataset: 'customers' },
  ];

  const created = await wsFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId: number; title: string } }>;
  }>(
    'https://sheets.googleapis.com/v4/spreadsheets',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: sheetTitle },
        sheets: tabDefs.map((t) => ({ properties: { title: t.title } })),
      }),
    },
    'sheets'
  );

  const safeId = encodeURIComponent(created.spreadsheetId);
  await wsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: tabDefs.map((t) => ({
          range: `'${t.title.replace(/'/g, "''")}'!A1`,
          values: buildDatasetRows(data, t.dataset),
        })),
      }),
    },
    'sheets'
  );

  return {
    spreadsheetId: created.spreadsheetId,
    title: created.properties?.title || sheetTitle,
    spreadsheetUrl: created.spreadsheetUrl,
    sheets: (created.sheets || [])
      .map((s) => s.properties)
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .map((p) => ({ sheetId: p.sheetId, title: p.title })),
  };
}

// ---------- Google Forms API ----------
export interface GoogleFormQuestion {
  questionId: string;
  title: string;
}

export interface GoogleFormMeta {
  formId: string;
  title: string;
  description?: string;
  responderUri?: string;
  questions: GoogleFormQuestion[];
}

export interface GoogleFormResponseItem {
  responseId: string;
  createTime: string;
  respondentEmail?: string;
  answersByTitle: Record<string, string>;
}

export async function getGoogleForm(
  accessToken: string,
  formId: string
): Promise<GoogleFormMeta> {
  const safeFormId = encodeURIComponent(formId.trim());
  const data = await wsFetch<{
    formId: string;
    info?: { title?: string; documentTitle?: string; description?: string };
    responderUri?: string;
    items?: Array<{
      title?: string;
      questionItem?: { question?: { questionId?: string } };
    }>;
  }>(`https://forms.googleapis.com/v1/forms/${safeFormId}`, accessToken, {}, 'forms');

  const questions: GoogleFormQuestion[] = [];
  for (const item of data.items || []) {
    const qId = item.questionItem?.question?.questionId;
    if (qId && item.title) {
      questions.push({ questionId: qId, title: item.title });
    }
  }

  return {
    formId: data.formId,
    title: data.info?.title || data.info?.documentTitle || 'Untitled Form',
    description: data.info?.description,
    responderUri: data.responderUri,
    questions,
  };
}

export async function listGoogleFormResponses(
  accessToken: string,
  formMeta: GoogleFormMeta
): Promise<GoogleFormResponseItem[]> {
  const safeFormId = encodeURIComponent(formMeta.formId.trim());
  const data = await wsFetch<{
    responses?: Array<{
      responseId: string;
      createTime?: string;
      lastSubmittedTime?: string;
      respondentEmail?: string;
      answers?: Record<
        string,
        { textAnswers?: { answers?: Array<{ value?: string }> } }
      >;
    }>;
  }>(
    `https://forms.googleapis.com/v1/forms/${safeFormId}/responses?pageSize=50`,
    accessToken,
    {},
    'forms'
  );

  const titleMap = new Map(formMeta.questions.map((q) => [q.questionId, q.title]));
  return (data.responses || []).map((r) => {
    const answersByTitle: Record<string, string> = {};
    for (const [qId, ans] of Object.entries(r.answers || {})) {
      const label = titleMap.get(qId) || qId;
      const values = (ans.textAnswers?.answers || [])
        .map((a) => a.value || '')
        .filter(Boolean);
      if (values.length > 0) {
        answersByTitle[label] = values.join(', ');
      }
    }
    return {
      responseId: r.responseId,
      createTime: r.lastSubmittedTime || r.createTime || new Date().toISOString(),
      respondentEmail: r.respondentEmail,
      answersByTitle,
    };
  });
}

export interface CreateCustomerOrderFormOptions {
  sales?: SaleRecord[];
  phone?: string;
  email?: string;
}

export async function createCustomerOrderForm(
  accessToken: string,
  businessName: string,
  currency: string,
  inventory: InventoryItem[],
  options: CreateCustomerOrderFormOptions = {}
): Promise<GoogleFormMeta> {
  const safeBusinessName = businessName?.trim() || 'Ethan Grain & Produce Store';
  const title = `${safeBusinessName} — Client Online Order & Inquiry Portal`;
  const created = await wsFetch<{
    formId: string;
    responderUri?: string;
    info?: { title?: string };
  }>(
    'https://forms.googleapis.com/v1/forms',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        info: {
          title,
          documentTitle: title,
        },
      }),
    },
    'forms'
  );

  const stockLeftById = buildStockLeftByIdMap(inventory, options.sales || []);
  const seenOptions = new Set<string>();
  const catalogOptions: string[] = [];
  const availableItems = inventory
    .filter((i) => (stockLeftById.get(i.id) ?? (Number(i.quantity) || 0)) > 0)
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 60);

  for (const item of availableItems) {
    const qtyLeft = stockLeftById.get(item.id) ?? (Number(item.quantity) || 0);
    const label = `${item.name} — ${qtyLeft} ${item.unit || 'units'} left · ${formatMoney(
      item.sellingPrice,
      currency as CurrencyCode
    )}`;
    if (!seenOptions.has(label)) {
      seenOptions.add(label);
      catalogOptions.push(label);
    }
  }
  const inquiryOption = 'Other / General Inquiry';
  if (!seenOptions.has(inquiryOption)) {
    catalogOptions.push(inquiryOption);
  }

  const handleSlug =
    safeBusinessName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 24) || 'store';
  const contactLines = [
    options.phone?.trim() ? `WhatsApp / Phone: ${options.phone.trim()}` : '',
    options.email?.trim() ? `Email: ${options.email.trim()}` : '',
    `TikTok Shop: @${handleSlug}`,
  ]
    .filter(Boolean)
    .join('  |  ');

  const formDescription = [
    'Submit your grain orders or questions directly to our sales desk.',
    contactLines,
    'Pay via MTN MoMo, Airtel Money, Bank Transfer, Card, or Pay on Delivery. Cancelled/voided paid orders qualify for automatic refund recording.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const requests: Record<string, unknown>[] = [
    {
      updateFormInfo: {
        info: {
          description: formDescription,
        },
        updateMask: 'description',
      },
    },
    {
      createItem: {
        item: {
          title: 'Your Full Name',
          description: 'e.g. John Mukasa',
          questionItem: { question: { required: true, textQuestion: { paragraph: false } } },
        },
        location: { index: 0 },
      },
    },
    {
      createItem: {
        item: {
          title: 'WhatsApp / Phone Number',
          description: 'e.g. +256 700 000000',
          questionItem: { question: { required: true, textQuestion: { paragraph: false } } },
        },
        location: { index: 1 },
      },
    },
    {
      createItem: {
        item: {
          title: 'Email Address',
          description: 'e.g. client@example.com',
          questionItem: { question: { required: false, textQuestion: { paragraph: false } } },
        },
        location: { index: 2 },
      },
    },
    {
      createItem: {
        item: {
          title: 'Delivery Location',
          description: 'e.g. Kasese Town / Kampala',
          questionItem: { question: { required: false, textQuestion: { paragraph: false } } },
        },
        location: { index: 3 },
      },
    },
    {
      createItem: {
        item: {
          title: 'Select Produce Item',
          description: 'Choose an available item from our catalog (shows current qty left and unit price).',
          questionItem: {
            question:
              catalogOptions.length > 0
                ? {
                    required: true,
                    choiceQuestion: {
                      type: 'DROP_DOWN',
                      options: catalogOptions.map((value) => ({ value })),
                    },
                  }
                : { required: true, textQuestion: { paragraph: false } },
          },
        },
        location: { index: 4 },
      },
    },
    {
      createItem: {
        item: {
          title: 'Quantity',
          description: 'Enter a numeric quantity (e.g. 1, 2, 5.5). Our sales desk will confirm your estimated total.',
          questionItem: { question: { required: true, textQuestion: { paragraph: false } } },
        },
        location: { index: 5 },
      },
    },
    {
      createItem: {
        item: {
          title: 'Payment Method',
          questionItem: {
            question: {
              required: true,
              choiceQuestion: {
                type: 'RADIO',
                options: [
                  { value: 'MTN MoMo' },
                  { value: 'Airtel Money' },
                  { value: 'Bank Transfer' },
                  { value: 'Card' },
                  { value: 'Pay on Delivery' },
                ],
              },
            },
          },
        },
        location: { index: 6 },
      },
    },
    {
      createItem: {
        item: {
          title: 'Payment Status',
          questionItem: {
            question: {
              required: true,
              choiceQuestion: {
                type: 'RADIO',
                options: [
                  { value: 'Pay Later / Unpaid' },
                  { value: 'Paid Online' },
                ],
              },
            },
          },
        },
        location: { index: 7 },
      },
    },
    {
      createItem: {
        item: {
          title: 'Transaction Reference (if Paid Online)',
          description: 'e.g. MOMO-TRX-88412 or Bank ref',
          questionItem: { question: { required: false, textQuestion: { paragraph: false } } },
        },
        location: { index: 8 },
      },
    },
    {
      createItem: {
        item: {
          title: 'Special Notes / Inquiry Details',
          description: 'Any specific instructions or questions?',
          questionItem: { question: { required: false, textQuestion: { paragraph: true } } },
        },
        location: { index: 9 },
      },
    },
  ];

  const safeFormId = encodeURIComponent(created.formId.trim());
  await wsFetch(
    `https://forms.googleapis.com/v1/forms/${safeFormId}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ requests }),
    },
    'forms'
  );

  return getGoogleForm(accessToken, created.formId);
}

export function mapFormResponseToOrderDraft(
  resp: GoogleFormResponseItem,
  inventory: InventoryItem[],
  orderNo: string
): Omit<OnlineOrderRecord, 'id' | 'ownerId' | 'total' | 'createdAt' | 'updatedAt'> {
  const findAnswer = (keywords: string[]): string => {
    for (const [label, value] of Object.entries(resp.answersByTitle)) {
      const low = label.toLowerCase();
      if (keywords.some((k) => low.includes(k))) return value.trim();
    }
    return '';
  };

  const rawName = findAnswer(['name']) || resp.respondentEmail?.split('@')[0] || 'Google Form Customer';
  const rawPhone = findAnswer(['phone', 'whatsapp', 'tel']);
  const rawEmail = findAnswer(['email']) || resp.respondentEmail || '';
  const rawLocation = findAnswer(['location', 'address', 'pickup', 'delivery']);
  const rawItem = findAnswer(['select produce item', 'item', 'product', 'produce', 'booking']) || 'Online Form Order';
  const rawQty = parseFloat(findAnswer(['qty', 'quantity']).replace(/[^\d.]/g, '')) || 1;
  const rawPayMethod = findAnswer(['payment method', 'method']).toLowerCase();
  const rawPayStatus = findAnswer(['payment status', 'pay status']).toLowerCase();
  const rawPayRef = findAnswer(['reference', 'trx', 'transaction', 'ref']);
  const rawNotes = findAnswer(['special notes', 'inquiry details', 'note', 'request', 'comment', 'message']);

  const itemPrefix = rawItem.split(' — ')[0].trim().toLowerCase();
  const matchedInv = [...inventory]
    .sort((a, b) => b.name.length - a.name.length)
    .find(
      (i) =>
        i.name.trim().toLowerCase() === itemPrefix ||
        rawItem.toLowerCase().includes(i.name.trim().toLowerCase())
    );

  let paymentMethod: OnlinePaymentMethod = 'None';
  if (rawPayMethod.includes('mtn') || rawPayMethod.includes('momo')) paymentMethod = 'MTN MoMo';
  else if (rawPayMethod.includes('airtel')) paymentMethod = 'Airtel Money';
  else if (rawPayMethod.includes('bank')) paymentMethod = 'Bank Transfer';
  else if (rawPayMethod.includes('card')) paymentMethod = 'Card';

  const paymentStatus: OnlinePaymentStatus =
    rawPayStatus.includes('paid online') || rawPayStatus === 'paid' || (!rawPayStatus && Boolean(rawPayRef))
      ? 'Paid Online'
      : 'Unpaid';
  const channel: OnlineOrderChannel = 'Online Web Form';

  return {
    orderNo,
    date: resp.createTime.slice(0, 10) || todayISO(),
    customerName: rawName.slice(0, 120),
    customerPhone: rawPhone.slice(0, 40),
    customerEmail: rawEmail.slice(0, 120),
    deliveryLocation: rawLocation.slice(0, 120),
    channel,
    itemDescription: (matchedInv ? matchedInv.name : rawItem).slice(0, 200),
    quantity: Math.max(0.1, rawQty),
    unitPrice: matchedInv ? matchedInv.sellingPrice : 0,
    status: 'Pending',
    paymentStatus,
    paymentMethod,
    paymentRef: rawPayRef.slice(0, 50),
    refundAmount: 0,
    refundDate: '',
    refundReason: '',
    notes: [rawNotes, `Google Form Response ID: ${resp.responseId}`]
      .filter(Boolean)
      .join(' · ')
      .slice(0, 300),
  };
}

// ---------- Google Chat API ----------
export interface GoogleChatSpace {
  name: string;
  displayName?: string;
  type?: string;
  spaceType?: string;
  singleUserBotDm?: boolean;
}

export interface GoogleChatMessage {
  name: string;
  text?: string;
  createTime?: string;
  sender?: {
    displayName?: string;
    type?: string;
    name?: string;
  };
}

export async function listChatSpaces(accessToken: string): Promise<GoogleChatSpace[]> {
  const data = await wsFetch<{ spaces?: GoogleChatSpace[] }>(
    'https://chat.googleapis.com/v1/spaces?pageSize=30',
    accessToken,
    {},
    'chat'
  );
  return data.spaces || [];
}

export async function listChatMessages(
  accessToken: string,
  spaceName: string
): Promise<GoogleChatMessage[]> {
  const safeSpace = spaceName
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const data = await wsFetch<{ messages?: GoogleChatMessage[] }>(
    `https://chat.googleapis.com/v1/${safeSpace}/messages?pageSize=25&orderBy=createTime%20desc`,
    accessToken,
    {},
    'chat'
  );
  return data.messages || [];
}

export async function sendChatMessage(
  accessToken: string,
  spaceName: string,
  text: string
): Promise<GoogleChatMessage> {
  const safeSpace = spaceName
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return wsFetch<GoogleChatMessage>(
    `https://chat.googleapis.com/v1/${safeSpace}/messages`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ text: text.trim() }),
    },
    'chat'
  );
}

// ---------- Gmail API ----------
export interface GmailMessageSummary {
  id: string;
  threadId: string;
  snippet?: string;
  subject?: string;
  from?: string;
  to?: string;
  date?: string;
}

export async function listGmailMessages(accessToken: string, maxResults = 25): Promise<GmailMessageSummary[]> {
  const data = await wsFetch<{ messages?: Array<{ id: string; threadId: string }> }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}`,
    accessToken,
    {},
    'drive'
  );
  const msgs = data.messages || [];
  const summaries: GmailMessageSummary[] = [];
  for (const m of msgs.slice(0, 15)) {
    try {
      const detail = await wsFetch<{
        id: string;
        threadId: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Date`,
        accessToken,
        {},
        'drive'
      );

      const headers = detail.payload?.headers || [];
      const subject = headers.find((h) => h.name.toLowerCase() === 'subject')?.value || '(No Subject)';
      const from = headers.find((h) => h.name.toLowerCase() === 'from')?.value || '';
      const to = headers.find((h) => h.name.toLowerCase() === 'to')?.value || '';
      const date = headers.find((h) => h.name.toLowerCase() === 'date')?.value || '';

      summaries.push({
        id: detail.id,
        threadId: detail.threadId,
        snippet: detail.snippet,
        subject,
        from,
        to,
        date,
      });
    } catch {
      // ignore individual message load errors
    }
  }
  return summaries;
}

export async function sendGmailMessage(
  accessToken: string,
  to: string,
  subject: string,
  body: string
): Promise<void> {
  const emailLines = [
    `To: ${to}`,
    `Subject: ${subject}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    body,
  ];
  const email = emailLines.join('\r\n');
  const base64EncodedEmail = btoa(unescape(encodeURIComponent(email)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  await wsFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/send`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ raw: base64EncodedEmail }),
    },
    'drive'
  );
}

// ---------- Google Calendar API ----------
export interface CalendarEventSummary {
  id: string;
  summary?: string;
  description?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  htmlLink?: string;
}

export async function listCalendarEvents(accessToken: string, maxResults = 25): Promise<CalendarEventSummary[]> {
  const timeMin = new Date().toISOString();
  const data = await wsFetch<{ items?: CalendarEventSummary[] }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=${maxResults}&orderBy=startTime&singleEvents=true&timeMin=${encodeURIComponent(timeMin)}`,
    accessToken,
    {},
    'drive'
  );
  return data.items || [];
}

export async function createCalendarEvent(
  accessToken: string,
  summary: string,
  description: string,
  startDateTime: string,
  endDateTime: string
): Promise<CalendarEventSummary> {
  return wsFetch<CalendarEventSummary>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        summary: summary.trim(),
        description: description.trim(),
        start: { dateTime: startDateTime },
        end: { dateTime: endDateTime },
      }),
    },
    'drive'
  );
}


