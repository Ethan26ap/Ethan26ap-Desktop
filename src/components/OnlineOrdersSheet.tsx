import React, { useEffect, useMemo, useState } from 'react';
import { Download, ExternalLink, FileSpreadsheet, Mail, Send, CheckCircle2, Clock, Trash2, Plus, Search, Sparkles, X, ShoppingCart } from 'lucide-react';
import { WhatsAppIcon } from './WhatsAppIcon';
import { buildStockLeftByIdMap, exportRowsToCSV, formatDateShort, formatMoney, nextUniqueCode } from '../lib/formatters';
import { LIMITS, round2, todayISO } from '../lib/validation';
import type {
  CurrencyCode,
  InventoryItem,
  OnlineOrderChannel,
  OnlineOrderRecord,
  OnlineOrderStatus,
  OnlinePaymentMethod,
  OnlinePaymentStatus,
  SaleRecord,
} from '../types/workbook';
import { AddableSelect } from './AddableSelect';
import {
  FormField,
  inputClass,
  StatusText,
  textareaClass,
} from './FormPrimitives';

interface OnlineOrdersSheetProps {
  orders: OnlineOrderRecord[];
  inventory: InventoryItem[];
  sales?: SaleRecord[];
  currency: CurrencyCode;
  businessName?: string;
  businessPhone?: string;
  businessEmail?: string;
  onSave: (
    input: Omit<OnlineOrderRecord, 'id' | 'ownerId' | 'total' | 'createdAt' | 'updatedAt'>,
    editId?: string
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onConvertToSale?: (order: OnlineOrderRecord) => Promise<void>;
  onOpenAiChat: () => void;
  onOpenWorkspace?: () => void;
}

const CHANNELS: OnlineOrderChannel[] = ['WhatsApp', 'Email', 'TikTok', 'Online Web Form', 'Direct'];
const STATUSES: OnlineOrderStatus[] = ['Pending', 'Confirmed', 'Completed', 'Cancelled'];

const makeNextOrderNo = (orders: OnlineOrderRecord[]) =>
  nextUniqueCode(
    orders.map((o) => o.orderNo),
    'ORD-',
    1001,
    4
  );

export const OnlineOrdersSheet: React.FC<OnlineOrdersSheetProps> = ({
  orders,
  inventory,
  sales = [],
  currency,
  businessName = 'Ethan Grain & Produce Store',
  businessPhone = '',
  businessEmail = '',
  onSave,
  onDelete,
  onConvertToSale,
  onOpenAiChat,
  onOpenWorkspace,
}) => {
  const [formOpen, setFormOpen] = useState(false);
  const [clientPortalModalOpen, setClientPortalModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | OnlineOrderStatus>('All');
  const [channelFilter, setChannelFilter] = useState<'All' | OnlineOrderChannel>('All');

  const [orderNo, setOrderNo] = useState(() => makeNextOrderNo(orders));
  const [orderNoTouched, setOrderNoTouched] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [channel, setChannel] = useState<OnlineOrderChannel>('Online Web Form');
  const [itemDescription, setItemDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [status, setStatus] = useState<OnlineOrderStatus>('Pending');
  const [paymentStatus, setPaymentStatus] = useState<OnlinePaymentStatus>('Unpaid');
  const [paymentMethod, setPaymentMethod] = useState<OnlinePaymentMethod>('MTN MoMo');
  const [paymentRef, setPaymentRef] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!editingId && !orderNoTouched) {
      setOrderNo(makeNextOrderNo(orders));
    }
  }, [orders, editingId, orderNoTouched]);

  const duplicateOrderRow = useMemo(() => {
    const clean = orderNo.trim().toUpperCase();
    if (!clean) return null;
    return (
      orders.find(
        (o) => o.id !== editingId && (o.orderNo || '').trim().toUpperCase() === clean
      ) || null
    );
  }, [orders, orderNo, editingId]);

  const stockLeftById = useMemo(
    () => buildStockLeftByIdMap(inventory, sales),
    [inventory, sales]
  );

  const getQtyLeft = (item: InventoryItem): number =>
    stockLeftById.get(item.id) ?? (Number(item.quantity) || 0);

  const stockedItems = useMemo(
    () =>
      inventory
        .filter((i) => (stockLeftById.get(i.id) ?? (Number(i.quantity) || 0)) > 0)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [inventory, stockLeftById]
  );

  const selectedItem = useMemo(
    () => stockedItems.find((i) => i.name === itemDescription) ?? null,
    [stockedItems, itemDescription]
  );

  const qtyNum = parseFloat(quantity) || 0;
  const selectedQtyLeft = selectedItem ? getQtyLeft(selectedItem) : 0;
  const exceedsStock = selectedItem !== null && qtyNum > selectedQtyLeft;
  const priceNum = parseFloat(unitPrice) || 0;
  const previewTotal = round2(qtyNum * priceNum);

  const handleSelectItem = (val: string) => {
    setItemDescription(val);
    const matched = stockedItems.find((i) => i.name === val);
    if (matched) {
      setUnitPrice(String(matched.sellingPrice));
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setOrderNoTouched(false);
    setOrderNo(makeNextOrderNo(orders));
    setDate(todayISO());
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setDeliveryLocation('');
    setChannel('Online Web Form');
    setItemDescription('');
    setQuantity('1');
    setUnitPrice('');
    setStatus('Pending');
    setPaymentStatus('Unpaid');
    setPaymentMethod('MTN MoMo');
    setPaymentRef('');
    setNotes('');
  };

  const handleEdit = (row: OnlineOrderRecord) => {
    setEditingId(row.id);
    setOrderNoTouched(true);
    setOrderNo(row.orderNo);
    setDate(row.date);
    setCustomerName(row.customerName);
    setCustomerPhone(row.customerPhone || '');
    setCustomerEmail(row.customerEmail || '');
    setDeliveryLocation(row.deliveryLocation || '');
    setChannel(row.channel);
    setItemDescription(row.itemDescription);
    setQuantity(String(row.quantity));
    setUnitPrice(String(row.unitPrice));
    setStatus(row.status);
    setPaymentStatus(row.paymentStatus || 'Unpaid');
    setPaymentMethod(row.paymentMethod || 'MTN MoMo');
    setPaymentRef(row.paymentRef || '');
    setNotes(row.notes || '');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !itemDescription.trim() || duplicateOrderRow) return;
    setSaving(true);
    try {
      const q = parseFloat(quantity) || 0;
      const p = parseFloat(unitPrice) || 0;
      const tot = round2(q * p);
      const isCancelled = status === 'Cancelled';

      await onSave(
        {
          orderNo,
          date,
          customerName,
          customerPhone,
          customerEmail,
          deliveryLocation,
          channel,
          itemDescription,
          quantity: q,
          unitPrice: p,
          status,
          paymentStatus: isCancelled && paymentStatus === 'Paid Online' ? 'Refunded' : paymentStatus,
          paymentMethod,
          paymentRef,
          refundAmount: isCancelled && paymentStatus === 'Paid Online' ? tot : 0,
          refundDate: isCancelled && paymentStatus === 'Paid Online' ? todayISO() : '',
          refundReason: isCancelled && paymentStatus === 'Paid Online' ? 'Automatic refund processed upon order cancellation/void' : '',
          notes,
        },
        editingId || undefined
      );
      resetForm();
      setFormOpen(false);
      setClientPortalModalOpen(false);
      setNotice('Online order/query submitted and recorded successfully.');
      window.setTimeout(() => setNotice(null), 5000);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (channelFilter !== 'All' && o.channel !== channelFilter) return false;
      if (!q) return true;
      return (
        o.orderNo.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.itemDescription.toLowerCase().includes(q) ||
        (o.customerPhone || '').toLowerCase().includes(q) ||
        o.channel.toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter, channelFilter]);

  const filteredTotal = filtered.reduce((sum, o) => sum + o.total, 0);

  const cleanPhone = businessPhone.replace(/[^0-9]/g, '');
  const handleSlug =
    businessName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 24) || 'ourbusiness';
  const tiktokHandle = `@${handleSlug}`;
  const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
    `Hello ${businessName}, I would like to make an inquiry / place an order for produce.`
  )}`;
  const emailUrl = `mailto:${businessEmail}?subject=${encodeURIComponent(
    `${businessName} — Online Order & Inquiry`
  )}`;
  const tiktokUrl = `https://www.tiktok.com/${tiktokHandle}`;

  return (
    <div className="space-y-6">
      <header className="v22-glass-bar rounded-2xl px-6 py-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold text-[#23140A] tracking-tight text-balance">
              Online Orders &amp; Customer Queries
            </h1>
            <p className="text-sm text-[#432210] mt-1 max-w-2xl leading-relaxed">
              Capture and manage orders and inquiries from WhatsApp, Email, TikTok, and the Online Web Form, with instant Ethan AI assistant support.
            </p>
          </div>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setClientPortalModalOpen(true)}
              className="h-10 inline-flex items-center justify-center gap-2 px-4 rounded-xl border border-[#166534]/25 bg-white/90 hover:bg-white text-sm font-semibold text-[#166534] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#166534]/40"
            >
              <ShoppingCart className="w-4 h-4 shrink-0" />
              <span>Client Order Portal</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setFormOpen((v) => !v);
              }}
              className="h-10 inline-flex items-center justify-center gap-2 v32-btn-primary px-4 rounded-xl text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
            >
              {formOpen ? <X className="w-4 h-4 shrink-0" /> : <Plus className="w-4 h-4 shrink-0" />}
              <span>{formOpen ? 'Hide Entry Form' : 'New Online Order'}</span>
            </button>
          </div>
        </div>

        <div className="pt-3.5 border-t border-orange-950/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenAiChat}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>Chat with Ethan</span>
            </button>
            {onOpenWorkspace && (
              <button
                type="button"
                onClick={onOpenWorkspace}
                className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#2E170A] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/40"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#166534] shrink-0" />
                <span>Google Workspace</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              exportRowsToCSV(
                'online-orders',
                [
                  { key: 'orderNo', label: 'Order No' },
                  { key: 'date', label: 'Date' },
                  { key: 'customerName', label: 'Customer' },
                  { key: 'customerPhone', label: 'Phone / WhatsApp' },
                  { key: 'channel', label: 'Channel' },
                  { key: 'itemDescription', label: 'Item / Inquiry' },
                  { key: 'quantity', label: 'Qty' },
                  { key: 'unitPrice', label: 'Unit Price' },
                  { key: 'total', label: 'Total' },
                  { key: 'status', label: 'Status' },
                  { key: 'deliveryLocation', label: 'Location' },
                  { key: 'notes', label: 'Notes' },
                ],
                filtered
              )
            }
            disabled={filtered.length === 0}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-[#2E170A] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400/40"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Export CSV</span>
          </button>
        </div>
      </header>

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-1 rounded hover:bg-emerald-100 text-emerald-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Online Channels Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3.5 p-4 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100/70 transition-colors shadow-sm group"
        >
          <div className="w-10 h-10 rounded-lg bg-[#25D366] flex items-center justify-center text-white shrink-0 shadow-sm">
            <WhatsAppIcon className="w-6 h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-emerald-900 group-hover:underline flex items-center gap-1">
              WhatsApp Ordering <ExternalLink className="w-3 h-3" />
            </div>
            <div className="text-[11px] text-emerald-700 truncate">{businessPhone}</div>
          </div>
        </a>

        <a
          href={emailUrl}
          className="flex items-center gap-3.5 p-4 rounded-xl bg-blue-50 border border-blue-200 hover:bg-blue-100/70 transition-colors shadow-sm group"
        >
          <div className="w-10 h-10 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0 shadow-sm">
            <Mail className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-blue-900 group-hover:underline flex items-center gap-1">
              Email Inquiries <ExternalLink className="w-3 h-3" />
            </div>
            <div className="text-[11px] text-blue-700 truncate">{businessEmail}</div>
          </div>
        </a>

        <a
          href={tiktokUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3.5 p-4 rounded-xl bg-purple-50 border border-purple-200 hover:bg-purple-100/70 transition-colors shadow-sm group"
        >
          <div className="w-10 h-10 rounded-lg bg-purple-600 flex items-center justify-center text-white shrink-0 shadow-sm font-display font-bold text-base">
            🡝
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-purple-900 group-hover:underline flex items-center gap-1">
              TikTok Shop & Live <ExternalLink className="w-3 h-3" />
            </div>
            <div className="text-[11px] text-purple-700 truncate">{tiktokHandle}</div>
          </div>
        </a>

        <button
          type="button"
          onClick={() => setClientPortalModalOpen(true)}
          className="flex items-center gap-3.5 p-4 rounded-xl bg-teal-50 border border-teal-200 hover:bg-teal-100/70 transition-colors shadow-sm text-left cursor-pointer group"
        >
          <div className="w-10 h-10 rounded-lg bg-teal-700 flex items-center justify-center text-white shrink-0 shadow-sm">
            <Send className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-teal-900 group-hover:underline flex items-center gap-1">
              Online Web Form <ExternalLink className="w-3 h-3" />
            </div>
            <div className="text-[11px] text-teal-700 truncate">Client order submission portal</div>
          </div>
        </button>
      </div>

      {/* Form Section */}
      {formOpen && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="font-display text-sm font-bold text-[#1C0E05]">
              {editingId ? `Edit Online Order (${orderNo})` : 'New Online Order Entry'}
            </span>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1 rounded hover:bg-slate-200 text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <FormField label="Order No." required>
                <div className="space-y-1">
                  <input
                    type="text"
                    required
                    maxLength={LIMITS.code}
                    value={orderNo}
                    onChange={(e) => {
                      setOrderNoTouched(true);
                      setOrderNo(e.target.value);
                    }}
                    className={`${inputClass} font-mono ${duplicateOrderRow ? 'border-rose-400 focus:border-rose-500' : ''}`}
                  />
                  {duplicateOrderRow && (
                    <p className="text-[11px] font-medium text-rose-700">
                      Order {duplicateOrderRow.orderNo} already exists.
                    </p>
                  )}
                </div>
              </FormField>
              <FormField label="Order Date" required>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </FormField>
              <FormField label="Customer Name" required>
                <input
                  type="text"
                  required
                  maxLength={LIMITS.name}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Sarah Namubiru"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Channel" required>
                <AddableSelect
                  value={channel}
                  onChange={(val) => setChannel(val as OnlineOrderChannel)}
                  options={CHANNELS}
                  listKey="online_order_channels"
                  addPlaceholder="New order channel..."
                  addTitle="Add new channel"
                  maxLength={40}
                  required
                />
              </FormField>

              <FormField label="Phone / WhatsApp">
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+256 700 000000"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Email Address">
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="client@example.com"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Delivery Location">
                <input
                  type="text"
                  value={deliveryLocation}
                  onChange={(e) => setDeliveryLocation(e.target.value)}
                  placeholder="e.g. Kasese Town / Kampala"
                  className={inputClass}
                />
              </FormField>
              <FormField label="Order Status" required>
                <AddableSelect
                  value={status}
                  onChange={(val) => setStatus(val as OnlineOrderStatus)}
                  options={STATUSES}
                  listKey="online_order_statuses"
                  addPlaceholder="New order status..."
                  addTitle="Add new order status"
                  maxLength={40}
                  required
                />
              </FormField>

              <FormField label="Produce Item / Inquiry Description" required className="sm:col-span-2">
                {stockedItems.length > 0 ? (
                  <div className="space-y-1.5">
                    <AddableSelect
                      value={selectedItem ? selectedItem.name : itemDescription}
                      onChange={handleSelectItem}
                      onAddCustom={(val) => setItemDescription(val)}
                      options={stockedItems.map((item) => ({
                        value: item.name,
                        label: `${item.name} — ${getQtyLeft(item)} ${item.unit || 'units'} left · ${formatMoney(item.sellingPrice, currency)}`,
                      }))}
                      listKey="sale_items"
                      placeholderOption="Select from Inventory catalog..."
                      addPlaceholder="New produce item..."
                      addTitle="Add new item"
                      maxLength={200}
                    />
                    <input
                      type="text"
                      required
                      value={itemDescription}
                      onChange={(e) => setItemDescription(e.target.value)}
                      placeholder="Or enter custom item / inquiry details"
                      className={inputClass}
                    />
                    {selectedItem && (
                      <p
                        className={`text-[11px] font-medium tabular-nums ${
                          exceedsStock ? 'text-amber-700' : 'text-teal-700'
                        }`}
                      >
                        {exceedsStock
                          ? `Only ${selectedQtyLeft} ${selectedItem.unit || 'units'} left in stock.`
                          : `${selectedQtyLeft} ${selectedItem.unit || 'units'} left · Unit price auto-filled`}
                      </p>
                    )}
                  </div>
                ) : (
                  <input
                    type="text"
                    required
                    value={itemDescription}
                    onChange={(e) => setItemDescription(e.target.value)}
                    placeholder="e.g. Super Grade Maize Flour (50kg Bag)"
                    className={inputClass}
                  />
                )}
              </FormField>

              <FormField label="Quantity" required>
                <input
                  type="number"
                  required
                  min="0.1"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </FormField>

              <FormField label={`Unit Price (${currency})`} required>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  placeholder="0"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </FormField>

              <FormField label="Online Payment Status">
                <AddableSelect
                  value={paymentStatus}
                  onChange={(val) => setPaymentStatus(val as OnlinePaymentStatus)}
                  options={[
                    { value: 'Unpaid', label: 'Unpaid' },
                    { value: 'Paid Online', label: 'Paid Online' },
                    { value: 'Refunded', label: 'Refunded (Auto on Void)' },
                  ]}
                  listKey="online_payment_statuses"
                  addPlaceholder="New payment status..."
                  addTitle="Add new payment status"
                  maxLength={40}
                />
              </FormField>

              <FormField label="Payment Method">
                <AddableSelect
                  value={paymentMethod}
                  onChange={(val) => setPaymentMethod(val as OnlinePaymentMethod)}
                  options={[
                    { value: 'MTN MoMo', label: 'MTN MoMo' },
                    { value: 'Airtel Money', label: 'Airtel Money' },
                    { value: 'Bank Transfer', label: 'Bank Transfer' },
                    { value: 'Card', label: 'Card' },
                    { value: 'None', label: 'None' },
                  ]}
                  listKey="online_payment_methods"
                  addPlaceholder="New payment method..."
                  addTitle="Add new payment method"
                  maxLength={40}
                />
              </FormField>

              <FormField label="Payment Reference">
                <input
                  type="text"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="e.g. MOMO-TRX-88412"
                  className={inputClass}
                />
              </FormField>

              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2 flex flex-col justify-center">
                <div className="text-[11px] text-[#4E2B16]">Total Amount</div>
                <div className="font-mono tabular-nums text-base font-bold text-[#1C0E05]">
                  {formatMoney(previewTotal, currency)}
                </div>
                {status === 'Cancelled' && paymentStatus === 'Paid Online' && (
                  <div className="text-[10px] text-red-700 font-semibold mt-1">
                    ⚡ Auto-refund of {formatMoney(previewTotal, currency)} will be issued upon void.
                  </div>
                )}
              </div>

              <FormField label="Notes / Special Requests" className="sm:col-span-2 lg:col-span-3">
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Delivery timing, transport instructions, or customer query details"
                  className={textareaClass}
                />
              </FormField>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setFormOpen(false);
                }}
                className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-[#2E170A] hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : editingId ? 'Update Order' : 'Save Online Order'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Orders Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#633A1E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order no, customer, item, phone..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              {(['All', ...CHANNELS] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannelFilter(ch)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    channelFilter === ch
                      ? 'bg-white text-[#1C0E05] shadow-sm'
                      : 'text-[#3E200F] hover:text-[#1C0E05]'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              {(['All', ...STATUSES] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                    statusFilter === st
                      ? 'bg-white text-[#1C0E05] shadow-sm'
                      : 'text-[#3E200F] hover:text-[#1C0E05]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="text-xs text-[#4E2B16] font-mono tabular-nums whitespace-nowrap">
              {filtered.length} orders · <span className="font-semibold text-[#1C0E05]">{formatMoney(filteredTotal, currency)}</span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filtered.length > 0 ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-[#4E2B16] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">Order No</th>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-4 font-medium">Customer & Contact</th>
                  <th className="py-2.5 px-4 font-medium whitespace-nowrap">Channel</th>
                  <th className="py-2.5 px-4 font-medium">Item & Inquiry</th>
                  <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Total</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Payment & Refund</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#1C0E05] whitespace-nowrap">
                      {row.orderNo}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#3E200F] whitespace-nowrap">
                      {formatDateShort(row.date)}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[#1C0E05]">{row.customerName}</div>
                      <div className="text-[11px] font-mono text-[#633A1E]">
                        {row.customerPhone || row.customerEmail || 'No contact'}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium ${
                        row.channel === 'WhatsApp' ? 'bg-emerald-100 text-emerald-900' :
                        row.channel === 'Email' ? 'bg-blue-100 text-blue-800' :
                        row.channel === 'TikTok' ? 'bg-purple-100 text-purple-800' :
                        'bg-teal-100 text-teal-800'
                      }`}>
                        {row.channel === 'WhatsApp' && <WhatsAppIcon branded className="w-3.5 h-3.5 shrink-0" />}
                        {row.channel}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-[#3E200F]">
                      <div className="font-medium">{row.itemDescription}</div>
                      <div className="text-[11px] font-mono text-[#633A1E]">
                        Qty: {row.quantity} · {formatMoney(row.unitPrice, currency)}/unit
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                      {formatMoney(row.total, currency)}
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusText status={row.status} />
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="space-y-1">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                          row.paymentStatus === 'Paid Online' ? 'bg-emerald-100 text-emerald-800' :
                          row.paymentStatus === 'Refunded' ? 'bg-red-100 text-red-800' :
                          'bg-amber-100 text-amber-800'
                        }`}>
                          {row.paymentStatus || 'Unpaid'} ({row.paymentMethod || 'None'})
                        </span>
                        {row.paymentRef && (
                          <div className="text-[10px] font-mono text-[#633A1E]">Ref: {row.paymentRef}</div>
                        )}
                        {row.refundAmount > 0 && (
                          <div className="text-[10px] font-semibold text-red-700">
                            Refunded: {formatMoney(row.refundAmount, currency)}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {confirmDeleteId === row.id ? (
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDelete(row.id);
                              setConfirmDeleteId(null);
                              setNotice(`Order ${row.orderNo} deleted.`);
                              window.setTimeout(() => setNotice(null), 4000);
                            }}
                            className="px-2 py-1 rounded bg-red-600 text-white font-medium hover:bg-red-700 cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded border border-slate-200 text-[#3E200F] hover:bg-slate-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : confirmVoidId === row.id ? (
                        <span className="inline-flex items-center gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={async () => {
                              const isPaid = row.paymentStatus === 'Paid Online';
                              await onSave(
                                {
                                  orderNo: row.orderNo,
                                  date: row.date,
                                  customerName: row.customerName,
                                  customerPhone: row.customerPhone || '',
                                  customerEmail: row.customerEmail || '',
                                  deliveryLocation: row.deliveryLocation || '',
                                  channel: row.channel,
                                  itemDescription: row.itemDescription,
                                  quantity: row.quantity,
                                  unitPrice: row.unitPrice,
                                  status: 'Cancelled',
                                  paymentStatus: isPaid ? 'Refunded' : row.paymentStatus || 'Unpaid',
                                  paymentMethod: row.paymentMethod || 'None',
                                  paymentRef: row.paymentRef || '',
                                  refundAmount: isPaid ? row.total : row.refundAmount || 0,
                                  refundDate: isPaid ? todayISO() : row.refundDate || '',
                                  refundReason: isPaid
                                    ? 'Automatic refund processed upon order void/cancellation'
                                    : row.refundReason || '',
                                  notes: row.notes || '',
                                },
                                row.id
                              );
                              setConfirmVoidId(null);
                              setNotice(
                                isPaid
                                  ? `Order ${row.orderNo} voided — automatic refund of ${formatMoney(row.total, currency)} recorded.`
                                  : `Order ${row.orderNo} voided.`
                              );
                              window.setTimeout(() => setNotice(null), 5500);
                            }}
                            className="px-2 py-1 rounded bg-amber-700 text-white font-semibold hover:bg-amber-800 cursor-pointer"
                          >
                            {row.paymentStatus === 'Paid Online' ? 'Confirm Void & Refund' : 'Confirm Void'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmVoidId(null)}
                            className="px-2 py-1 rounded border border-slate-200 text-[#3E200F] hover:bg-slate-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          {onConvertToSale && row.status !== 'Completed' && row.status !== 'Cancelled' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await onConvertToSale(row);
                                setNotice(`Order ${row.orderNo} converted to Sales invoice successfully!`);
                                window.setTimeout(() => setNotice(null), 5000);
                              }}
                              title="Convert to Sales Invoice"
                              className="px-2 py-1 rounded bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              Convert to Sale
                            </button>
                          )}
                          {row.status !== 'Cancelled' && (
                            <button
                              type="button"
                              onClick={() => setConfirmVoidId(row.id)}
                              title={
                                row.paymentStatus === 'Paid Online'
                                  ? 'Void Order & Auto-Refund'
                                  : 'Void Order'
                              }
                              className="px-2 py-1 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold cursor-pointer"
                            >
                              {row.paymentStatus === 'Paid Online' ? 'Void & Refund' : 'Void'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleEdit(row)}
                            className="p-1.5 rounded-md text-[#633A1E] hover:text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                            title="Edit"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(row.id)}
                            className="p-1.5 rounded-md text-[#633A1E] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="p-12 text-center text-sm text-[#4E2B16]">
              {orders.length === 0
                ? 'No online orders or queries received yet. Click "Client Order Portal" to view the public order form or add one above.'
                : 'No online orders match your current filter.'}
            </div>
          )}
        </div>
      </section>

      {/* Public Client Order Portal Modal */}
      {clientPortalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 bg-[#184C35] text-white flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-base">Client Online Order & Inquiry Portal</h3>
                <p className="text-xs text-emerald-100">Submit your grain orders or questions directly to our sales desk</p>
              </div>
              <button
                type="button"
                onClick={() => setClientPortalModalOpen(false)}
                className="p-1.5 rounded-lg bg-emerald-800 hover:bg-emerald-700 text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-center hover:bg-emerald-100 transition-colors"
                >
                  <WhatsAppIcon branded className="w-7 h-7 mx-auto mb-1" />
                  <div className="text-xs font-bold text-emerald-900">Chat on WhatsApp</div>
                  <div className="text-[10px] text-emerald-700 font-mono">{businessPhone}</div>
                </a>
                <a
                  href={emailUrl}
                  className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-center hover:bg-blue-100 transition-colors"
                >
                  <Mail className="w-6 h-6 mx-auto text-blue-600 mb-1" />
                  <div className="text-xs font-bold text-blue-900">Send Email</div>
                  <div className="text-[10px] text-blue-700 truncate">{businessEmail}</div>
                </a>
                <a
                  href={tiktokUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3.5 rounded-xl bg-purple-50 border border-purple-200 text-center hover:bg-purple-100 transition-colors"
                >
                  <ExternalLink className="w-6 h-6 mx-auto text-purple-600 mb-1" />
                  <div className="text-xs font-bold text-purple-900">TikTok Shop</div>
                  <div className="text-[10px] text-purple-700">{tiktokHandle}</div>
                </a>
              </div>

              <div className="border-t border-slate-200 pt-4">
                <h4 className="text-xs font-bold text-[#1C0E05] uppercase tracking-wider mb-3">
                  Or Submit Order via Web Form
                </h4>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <FormField label="Your Full Name" required>
                      <input
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="e.g. John Mukasa"
                        className={inputClass}
                      />
                    </FormField>
                    <FormField label="WhatsApp / Phone Number" required>
                      <input
                        type="text"
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="+256 700 000000"
                        className={inputClass}
                      />
                    </FormField>
                    <FormField label="Email Address">
                      <input
                        type="email"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="client@example.com"
                        className={inputClass}
                      />
                    </FormField>
                    <FormField label="Delivery Location">
                      <input
                        type="text"
                        value={deliveryLocation}
                        onChange={(e) => setDeliveryLocation(e.target.value)}
                        placeholder="e.g. Kasese Town / Kampala"
                        className={inputClass}
                      />
                    </FormField>
                    <FormField label="Select Produce Item" required className="sm:col-span-2">
                      <AddableSelect
                        required
                        value={itemDescription}
                        onChange={handleSelectItem}
                        onAddCustom={(val) => setItemDescription(val)}
                        options={stockedItems.map((item) => ({
                          value: item.name,
                          label: `${item.name} — ${getQtyLeft(item)} ${item.unit || 'units'} left · ${formatMoney(item.sellingPrice, currency)}`,
                        }))}
                        listKey="sale_items"
                        placeholderOption="Choose item from catalog..."
                        addPlaceholder="New produce item..."
                        addTitle="Add new item"
                        maxLength={200}
                      />
                      {selectedItem && (
                        <p
                          className={`mt-1 text-[11px] font-medium tabular-nums ${
                            exceedsStock ? 'text-amber-700' : 'text-teal-700'
                          }`}
                        >
                          {exceedsStock
                            ? `Only ${selectedQtyLeft} ${selectedItem.unit || 'units'} left in stock.`
                            : `${selectedQtyLeft} ${selectedItem.unit || 'units'} left in stock`}
                        </p>
                      )}
                    </FormField>
                    <FormField label="Quantity" required>
                      <input
                        type="number"
                        required
                        min="0.1"
                        step="any"
                        value={quantity}
                        onChange={(e) => setQuantity(e.target.value)}
                        className={`${inputClass} font-mono`}
                      />
                    </FormField>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-col justify-center">
                      <div className="text-[11px] text-[#4E2B16]">Estimated Total</div>
                      <div className="font-mono tabular-nums text-sm font-bold text-[#1C0E05]">
                        {formatMoney(previewTotal, currency)}
                      </div>
                    </div>
                    <FormField label="Payment Method">
                      <AddableSelect
                        value={paymentMethod}
                        onChange={(val) => setPaymentMethod(val as OnlinePaymentMethod)}
                        options={[
                          { value: 'MTN MoMo', label: 'MTN MoMo' },
                          { value: 'Airtel Money', label: 'Airtel Money' },
                          { value: 'Bank Transfer', label: 'Bank Transfer' },
                          { value: 'Card', label: 'Card' },
                          { value: 'None', label: 'Pay on Delivery' },
                        ]}
                        listKey="online_payment_methods"
                        addPlaceholder="New payment method..."
                        addTitle="Add new payment method"
                        maxLength={40}
                      />
                    </FormField>
                    <FormField label="Payment Status">
                      <AddableSelect
                        value={paymentStatus}
                        onChange={(val) => setPaymentStatus(val as OnlinePaymentStatus)}
                        options={[
                          { value: 'Unpaid', label: 'Pay Later / Unpaid' },
                          { value: 'Paid Online', label: 'Paid Online' },
                        ]}
                        listKey="online_payment_statuses"
                        addPlaceholder="New payment status..."
                        addTitle="Add new payment status"
                        maxLength={40}
                      />
                    </FormField>
                    <FormField label="Transaction Reference (if Paid Online)" className="sm:col-span-2">
                      <input
                        type="text"
                        value={paymentRef}
                        onChange={(e) => setPaymentRef(e.target.value)}
                        placeholder="e.g. MOMO-TRX-88412 or Bank ref"
                        className={inputClass}
                      />
                    </FormField>
                    <FormField label="Special Notes / Inquiry Details" className="sm:col-span-2">
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Any specific instructions or questions?"
                        className={textareaClass}
                      />
                    </FormField>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setClientPortalModalOpen(false)}
                      className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-[#2E170A] hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-5 py-2 rounded-lg bg-[#184C35] hover:bg-[#123828] text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {saving ? 'Submitting Order...' : 'Submit Order / Inquiry'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
