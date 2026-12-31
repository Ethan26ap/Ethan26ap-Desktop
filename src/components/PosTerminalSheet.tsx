import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Minus,
  Plus,
  ReceiptText,
  RotateCcw,
  ScanBarcode,
  Search,
  Share2,
  ShoppingCart,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { buildStockLeftByIdMap, compareChronological, localISODate } from '../lib/formatters';
import {
  completePosCheckout,
  deletePosReceipt,
  refundPosReceipt,
  type CartLineInput,
} from '../lib/posService';
import { todayISO } from '../lib/validation';
import {
  calculatePosVat,
  categoryEmoji,
  detectUgandaNetwork,
  formatAmountUG,
  generateMomoRef,
  isValidUgandaPhone,
  playScanBeep,
  POS_PAYMENT_METHODS,
  POS_VAT_MODES,
  roleEmoji,
} from '../lib/ugandaPos';
import type {
  BusinessProfile,
  CurrencyCode,
  CustomerCreditRecord,
  CustomerRecord,
  InventoryItem,
  PosAccountEntry,
  PosPaymentMethod,
  PosReceipt,
  PosUser,
  PosVatMode,
  SaleRecord,
} from '../types/workbook';
import { inputClass, selectClass } from './FormPrimitives';
import { ThermalReceiptModal } from './ThermalReceiptModal';

interface PosTerminalSheetProps {
  ownerId: string;
  hasProfile: boolean;
  profile: BusinessProfile | null;
  inventory: InventoryItem[];
  sales: SaleRecord[];
  customers: CustomerRecord[];
  posReceipts: PosReceipt[];
  posAccounts?: PosAccountEntry[];
  customerCredits?: CustomerCreditRecord[];
  currency: CurrencyCode;
  activeOperator: { name: string; role: string; canDiscount: boolean; canFiscalize: boolean; canRefund?: boolean };
  posUsers: PosUser[];
  onSwitchOperatorClick: () => void;
  onGoToInventory: () => void;
  onGoToRestock?: (itemId: string) => void;
  onOpenKpiSummary?: () => void;
  onCheckoutComplete: (payload: {
    receipt: PosReceipt;
    sale: SaleRecord;
    sales?: SaleRecord[];
    accountEntry: PosAccountEntry | null;
    creditRecord: CustomerCreditRecord | null;
    updatedInventory: InventoryItem[];
    createdProfile: BusinessProfile | null;
  }) => void;
  onReceiptUpdated?: (
    updated: PosReceipt,
    refundEntry?: PosAccountEntry | null,
    updatedInventory?: InventoryItem[],
    removedSaleIds?: string[],
    removedCreditIds?: string[]
  ) => void;
  onReceiptDeleted?: (
    receiptId: string,
    updatedInventory?: InventoryItem[],
    removedSaleIds?: string[],
    removedAccountIds?: string[],
    removedCreditIds?: string[]
  ) => void;
}

function formatPosError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed?.error) {
      if (parsed.error.toLowerCase().includes('missing or insufficient permissions')) {
        const diagMatch = parsed.error.match(/\[diag:[^\]]+\]/);
        return diagMatch
          ? `Permission denied while saving to the database. Please refresh and retry. ${diagMatch[0]}`
          : 'Permission denied while saving to the database. Please refresh the page and ensure you are signed in with a verified account.';
      }
      return parsed.error;
    }
  } catch {
    // Plain string error
  }
  return raw;
}

export const PosTerminalSheet: React.FC<PosTerminalSheetProps> = ({
  ownerId,
  hasProfile,
  profile,
  inventory,
  sales,
  customers,
  posReceipts,
  posAccounts = [],
  customerCredits = [],
  currency,
  activeOperator,
  posUsers,
  onSwitchOperatorClick,
  onGoToInventory,
  onGoToRestock,
  onOpenKpiSummary,
  onCheckoutComplete,
  onReceiptUpdated,
  onReceiptDeleted,
}) => {
  const defaultDueDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return localISODate(d);
  };
  const [searchTerm, setSearchTerm] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [scanFeedback, setScanFeedback] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [cart, setCart] = useState<CartLineInput[]>([]);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [costDrafts, setCostDrafts] = useState<Record<string, string>>({});
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [saleDate, setSaleDate] = useState<string>(() => todayISO());
  const [creditDueDate, setCreditDueDate] = useState(defaultDueDate);
  const [buyerTin, setBuyerTin] = useState('');
  const [discountInput, setDiscountInput] = useState('0');
  const [vatMode, setVatMode] = useState<PosVatMode>('Exempt');
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>('Cash');
  const [tenderedInput, setTenderedInput] = useState('');
  const [momoPhone, setMomoPhone] = useState('');
  const [paymentRef, setPaymentRef] = useState('');
  const [autoFiscalize, setAutoFiscalize] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [busyReceiptId, setBusyReceiptId] = useState<string | null>(null);
  const [confirmDeleteReceiptId, setConfirmDeleteReceiptId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [momoModalOpen, setMomoModalOpen] = useState(false);
  const [momoStep, setMomoStep] = useState<'prompt' | 'sending' | 'confirmed'>('prompt');
  const [lastReceipt, setLastReceipt] = useState<PosReceipt | null>(null);
  const [lastReceiptPhone, setLastReceiptPhone] = useState('');

  const stockLeftById = useMemo(
    () => buildStockLeftByIdMap(inventory, sales),
    [inventory, sales]
  );

  const getQtyLeft = (item: InventoryItem): number =>
    stockLeftById.get(item.id) ?? (Number(item.quantity) || 0);

  const lowStockItems = useMemo(
    () =>
      inventory.filter((i) => {
        const left = stockLeftById.get(i.id) ?? (Number(i.quantity) || 0);
        return left <= i.reorderLevel;
      }),
    [inventory, stockLeftById]
  );

  const categories = useMemo(() => {
    const uniq = Array.from(new Set(inventory.map((i) => i.category).filter(Boolean)));
    return ['All', ...uniq];
  }, [inventory]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return inventory.filter((item) => {
      const catOk = categoryFilter === 'All' || item.category === categoryFilter;
      const qOk =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [inventory, searchTerm, categoryFilter]);

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0),
    [cart]
  );
  const cartCostOfSales = useMemo(
    () =>
      cart.reduce(
        (sum, l) => sum + l.quantity * (l.unitCost ?? Number(l.item.unitCost) ?? 0),
        0
      ),
    [cart]
  );

  const discount = activeOperator.canDiscount
    ? Math.min(Math.max(0, Number(discountInput) || 0), cartSubtotal)
    : 0;
  const taxableBase = Math.max(0, cartSubtotal - discount);
  const cartGrossProfit = taxableBase - cartCostOfSales;
  const cartMarginPct = taxableBase > 0 ? (cartGrossProfit / taxableBase) * 100 : 0;
  const vatAmount = useMemo(() => calculatePosVat(taxableBase, vatMode), [taxableBase, vatMode]);
  const totalDue = taxableBase + vatAmount;
  const tenderedAmount =
    paymentMethod === 'Cash'
      ? Math.max(0, Number(tenderedInput) || 0)
      : totalDue;
  const changeDue = paymentMethod === 'Cash' ? Math.max(0, tenderedAmount - totalDue) : 0;

  const detectedNetwork = momoPhone ? detectUgandaNetwork(momoPhone) : null;

  const addToCart = (item: InventoryItem) => {
    setErrorMsg(null);
    const available = getQtyLeft(item);
    if (available <= 0) {
      setErrorMsg(`${item.name} is out of stock. Restock via Stock Purchases first.`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((l) => l.item.id === item.id);
      if (existing) {
        if (existing.quantity + 1 > available) {
          setErrorMsg(`Only ${available} ${item.unit} of ${item.name} left in stock.`);
          return prev;
        }
        return prev.map((l) =>
          l.item.id === item.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      if (prev.length >= 15) {
        setErrorMsg('You can include up to 15 different items per POS receipt. Complete this checkout to ring up more.');
        return prev;
      }
      return [
        ...prev,
        {
          item,
          quantity: 1,
          unitPrice: Number(item.sellingPrice) || 0,
          unitCost: Number(item.unitCost) || 0,
        },
      ];
    });
  };

  const updateCartQty = (itemId: string, nextQty: number) => {
    setErrorMsg(null);
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((l) => l.item.id !== itemId));
      setQtyDrafts((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      setPriceDrafts((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      setCostDrafts((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      return;
    }
    setCart((prev) =>
      prev.map((l) => {
        if (l.item.id !== itemId) return l;
        const available = Math.max(0, getQtyLeft(l.item));
        const rounded = Math.round(nextQty * 100) / 100;
        const capped = Math.min(rounded, available);
        if (rounded > available) {
          setErrorMsg(`Stock limit reached: ${available} ${l.item.unit} left in stock.`);
        }
        setQtyDrafts((drafts) => {
          if (!(itemId in drafts)) return drafts;
          const copy = { ...drafts };
          delete copy[itemId];
          return copy;
        });
        return { ...l, quantity: capped };
      })
    );
  };

  const handleQtyInputChange = (line: CartLineInput, raw: string) => {
    setQtyDrafts((prev) => ({ ...prev, [line.item.id]: raw }));
    setErrorMsg(null);
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const available = Math.max(0, getQtyLeft(line.item));
    const rounded = Math.round(parsed * 100) / 100;
    const capped = Math.min(rounded, available);
    if (rounded > available) {
      setErrorMsg(`Stock limit reached: ${available} ${line.item.unit} left in stock.`);
      setQtyDrafts((prev) => ({ ...prev, [line.item.id]: String(capped) }));
    }
    setCart((prev) =>
      prev.map((l) => (l.item.id === line.item.id ? { ...l, quantity: capped } : l))
    );
  };

  const handleQtyInputBlur = (line: CartLineInput) => {
    const raw = qtyDrafts[line.item.id];
    if (raw === undefined) return;
    const parsed = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(parsed) || parsed <= 0) {
      setQtyDrafts((prev) => {
        const next = { ...prev };
        delete next[line.item.id];
        return next;
      });
      return;
    }
    updateCartQty(line.item.id, parsed);
  };

  const handlePriceInputChange = (line: CartLineInput, raw: string) => {
    setPriceDrafts((prev) => ({ ...prev, [line.item.id]: raw }));
    setErrorMsg(null);
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const rounded = Math.round(parsed * 100) / 100;
    setCart((prev) =>
      prev.map((l) => (l.item.id === line.item.id ? { ...l, unitPrice: rounded } : l))
    );
  };

  const handlePriceInputBlur = (line: CartLineInput) => {
    const raw = priceDrafts[line.item.id];
    if (raw === undefined) return;
    const parsed = Number(raw);
    setPriceDrafts((prev) => {
      const next = { ...prev };
      delete next[line.item.id];
      return next;
    });
    if (raw.trim() === '' || !Number.isFinite(parsed) || parsed < 0) return;
    const rounded = Math.round(parsed * 100) / 100;
    setCart((prev) =>
      prev.map((l) => (l.item.id === line.item.id ? { ...l, unitPrice: rounded } : l))
    );
  };

  const handleCostInputChange = (line: CartLineInput, raw: string) => {
    setCostDrafts((prev) => ({ ...prev, [line.item.id]: raw }));
    setErrorMsg(null);
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const rounded = Math.round(parsed * 100) / 100;
    setCart((prev) =>
      prev.map((l) => (l.item.id === line.item.id ? { ...l, unitCost: rounded } : l))
    );
  };

  const handleCostInputBlur = (line: CartLineInput) => {
    const raw = costDrafts[line.item.id];
    if (raw === undefined) return;
    const parsed = Number(raw);
    setCostDrafts((prev) => {
      const next = { ...prev };
      delete next[line.item.id];
      return next;
    });
    if (raw.trim() === '' || !Number.isFinite(parsed) || parsed < 0) return;
    const rounded = Math.round(parsed * 100) / 100;
    setCart((prev) =>
      prev.map((l) => (l.item.id === line.item.id ? { ...l, unitCost: rounded } : l))
    );
  };

  const resetLinePrice = (line: CartLineInput) => {
    setPriceDrafts((prev) => {
      const next = { ...prev };
      delete next[line.item.id];
      return next;
    });
    setCart((prev) =>
      prev.map((l) =>
        l.item.id === line.item.id
          ? { ...l, unitPrice: Number(l.item.sellingPrice) || 0 }
          : l
      )
    );
  };

  const resetLineCost = (line: CartLineInput) => {
    setCostDrafts((prev) => {
      const next = { ...prev };
      delete next[line.item.id];
      return next;
    });
    setCart((prev) =>
      prev.map((l) =>
        l.item.id === line.item.id
          ? { ...l, unitCost: Number(l.item.unitCost) || 0 }
          : l
      )
    );
  };

  const clearCart = () => {
    setCart([]);
    setQtyDrafts({});
    setPriceDrafts({});
    setCostDrafts({});
    setDiscountInput('0');
    setTenderedInput('');
    setMomoPhone('');
    setPaymentRef('');
    setBuyerTin('');
    setCustomerPhone('');
    setCreditDueDate(defaultDueDate());
    setCustomerName('Walk-in Customer');
    setErrorMsg(null);
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = barcodeInput.trim().toLowerCase();
    if (!raw) return;
    const match =
      inventory.find((i) => i.sku.toLowerCase() === raw) ||
      inventory.find((i) => (i.notes || '').toLowerCase().includes(raw)) ||
      inventory.find((i) => i.name.toLowerCase() === raw);
    if (!match) {
      setErrorMsg(`No SKU or barcode matched "${barcodeInput.trim()}". Check the Inventory SKU column.`);
      setScanFeedback(null);
      return;
    }
    if (getQtyLeft(match) <= 0) {
      setErrorMsg(`${match.name} (${match.sku}) is out of stock.`);
      setScanFeedback(null);
      setBarcodeInput('');
      return;
    }
    addToCart(match);
    playScanBeep();
    setScanFeedback(`Added ${match.name} (${match.sku})`);
    setBarcodeInput('');
    window.setTimeout(() => setScanFeedback(null), 2600);
  };

  const executeFinalizeSale = async (confirmedRef?: string) => {
    setProcessing(true);
    setErrorMsg(null);
    try {
      const selectedCustomer = customers.find((c) => (c.company || c.name) === customerName);
      const resolvedPhone = customerPhone || selectedCustomer?.phone || momoPhone || '';
      const finalTendered =
        paymentMethod === 'Credit'
          ? 0
          : paymentMethod === 'Cash'
          ? Math.max(totalDue, Number(tenderedInput) || totalDue)
          : totalDue;
      const result = await completePosCheckout(
        ownerId,
        hasProfile,
        {
          cart,
          customerName,
          buyerTin,
          cashierName: activeOperator.name,
          cashierRole: activeOperator.role,
          discount,
          vatMode,
          vatAmount,
          subtotal: cartSubtotal,
          total: totalDue,
          amountTendered: finalTendered,
          changeDue: paymentMethod === 'Credit' ? 0 : Math.max(0, finalTendered - totalDue),
          paymentMethod,
          momoPhone:
            paymentMethod === 'MTN MoMo' || paymentMethod === 'Airtel Money' ? momoPhone : '',
          paymentRef: confirmedRef || paymentRef || generateMomoRef(paymentMethod),
          autoFiscalize: activeOperator.canFiscalize && autoFiscalize,
          sellerTin: profile?.taxId || 'TIN-1018492034',
          creditDueDate,
          customerPhone: resolvedPhone,
          saleDate,
        },
        inventory,
        posReceipts.length,
        posReceipts.map((r) => r.receiptNo),
        sales
      );
      onCheckoutComplete(result);
      const lineCount = result.sales.length;
      setNotice(
        `Sale ${result.receipt.receiptNo} recorded directly in the Sales sheet (${lineCount} item${
          lineCount === 1 ? '' : 's'
        }) — Left in Stock updated automatically.`
      );
      window.setTimeout(() => setNotice(null), 5000);
      setLastReceiptPhone(resolvedPhone);
      setLastReceipt(result.receipt);
      setMomoModalOpen(false);
      setMomoStep('prompt');
      clearCart();
    } catch (err) {
      setErrorMsg(formatPosError(err, 'Unable to complete checkout.'));
    } finally {
      setProcessing(false);
    }
  };

  const handleVoidOrRefundReceipt = async (rec: PosReceipt) => {
    if (activeOperator.canRefund === false) {
      setErrorMsg('Current operator role does not have Refund/Void permission. Switch to Owner or Manager.');
      return;
    }
    setBusyReceiptId(rec.id);
    setErrorMsg(null);
    try {
      const {
        updatedReceipt,
        refundEntry,
        updatedInventory,
        removedSaleIds,
        removedCreditIds,
        restoredUnits,
        restoredItems,
      } = await refundPosReceipt(
        ownerId,
        rec,
        activeOperator.name,
        `Voided / refunded from POS Checkout by ${activeOperator.name}`,
        inventory,
        sales,
        customerCredits
      );
      onReceiptUpdated?.(
        updatedReceipt,
        refundEntry,
        updatedInventory,
        removedSaleIds,
        removedCreditIds
      );
      const detail =
        removedSaleIds.length > 0
          ? `${removedSaleIds.length} linked line${removedSaleIds.length === 1 ? '' : 's'} removed from Sales sheet & Left in Stock recalculated.`
          : restoredItems > 0
          ? `${restoredUnits} unit(s) refunded to Inventory.`
          : 'Left in Stock recalculated.';
      setNotice(`Receipt ${rec.receiptNo} voided & refunded — ${detail}`);
      window.setTimeout(() => setNotice(null), 5500);
    } catch (err) {
      setErrorMsg(formatPosError(err, 'Unable to void receipt.'));
    } finally {
      setBusyReceiptId(null);
    }
  };

  const handleDeleteReceipt = async (rec: PosReceipt) => {
    if (activeOperator.canRefund === false) {
      setErrorMsg('Current operator role does not have permission to delete receipts. Switch to Owner or Manager.');
      return;
    }
    setBusyReceiptId(rec.id);
    setErrorMsg(null);
    try {
      const {
        updatedInventory,
        removedSaleIds,
        removedAccountIds,
        removedCreditIds,
        restoredUnits,
        restoredItems,
      } = await deletePosReceipt(
        ownerId,
        rec,
        inventory,
        sales,
        posAccounts,
        customerCredits
      );
      setConfirmDeleteReceiptId(null);
      onReceiptDeleted?.(
        rec.id,
        updatedInventory,
        removedSaleIds,
        removedAccountIds,
        removedCreditIds
      );
      const detail =
        removedSaleIds.length > 0
          ? `${removedSaleIds.length} linked line${removedSaleIds.length === 1 ? '' : 's'} removed from Sales sheet & Left in Stock recalculated.`
          : restoredItems > 0
          ? `${restoredUnits} unit(s) refunded to Inventory.`
          : 'Sales & Inventory synced.';
      setNotice(`Receipt ${rec.receiptNo} deleted from POS Checkout — ${detail}`);
      window.setTimeout(() => setNotice(null), 5500);
    } catch (err) {
      setErrorMsg(formatPosError(err, 'Unable to delete receipt.'));
    } finally {
      setBusyReceiptId(null);
    }
  };

  const handleCheckoutClick = () => {
    setErrorMsg(null);
    if (cart.length === 0) {
      setErrorMsg('Add at least one item from the catalog to start checkout.');
      return;
    }
    if (cart.length > 15) {
      setErrorMsg('Maximum 15 distinct items per receipt. Complete checkout in two batches.');
      return;
    }
    if (paymentMethod === 'Credit' && (!customerName.trim() || customerName === 'Walk-in Customer')) {
      setErrorMsg('Select a named customer before recording a Credit (debtors ledger) sale.');
      return;
    }
    if (paymentMethod === 'Cash' && tenderedInput !== '' && tenderedAmount < totalDue) {
      setErrorMsg(`Cash received (${formatAmountUG(tenderedAmount, currency)}) is less than total due.`);
      return;
    }
    if (paymentMethod === 'MTN MoMo' || paymentMethod === 'Airtel Money') {
      setMomoStep('prompt');
      setPaymentRef(generateMomoRef(paymentMethod));
      setMomoModalOpen(true);
      return;
    }
    void executeFinalizeSale();
  };

  const handleSendMomoPush = () => {
    if (!isValidUgandaPhone(momoPhone)) {
      setErrorMsg('Enter a valid Ugandan phone number (e.g. 0772 123 456 or 0752 123 456).');
      return;
    }
    setErrorMsg(null);
    setMomoStep('sending');
    window.setTimeout(() => {
      setMomoStep('confirmed');
    }, 1100);
  };

  const quickCashAmounts = useMemo(() => {
    if (totalDue <= 0) return [5000, 10000, 20000, 50000];
    const roundedTotal = Math.round(totalDue);
    const roundUp = (step: number) => Math.ceil(roundedTotal / step) * step;
    const set = new Set<number>([
      roundedTotal,
      roundUp(5000),
      roundUp(10000),
      roundUp(20000),
      roundUp(50000),
      roundUp(100000),
    ]);
    return Array.from(set).sort((a, b) => a - b).slice(0, 5);
  }, [totalDue]);

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="v22-glass-bar flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 rounded-2xl">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1C0E05]">
            🛒 Counter POS Terminal 🇺🇬
          </h1>
          <p className="text-sm text-[#4E2B16] mt-0.5">
            Fast retail checkout synced live with Inventory, Sales, Accounts &amp; URA EFRIS receipts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onSwitchOperatorClick}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1C0E05] cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#166534]" />
            <span>
              {roleEmoji(activeOperator.role)} {activeOperator.name} · {activeOperator.role}
            </span>
            {posUsers.length > 0 && (
              <span className="text-orange-700 hover:text-orange-900 underline ml-1">Switch</span>
            )}
          </button>
          {onOpenKpiSummary && (
            <button
              type="button"
              onClick={onOpenKpiSummary}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 text-[#7C2D12] text-xs font-semibold cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>KPI Summary</span>
            </button>
          )}
          <button
            type="button"
            onClick={onGoToInventory}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#166534]/30 bg-emerald-50 hover:bg-emerald-100 text-[#14532D] text-xs font-semibold cursor-pointer"
          >
            📦 Manage Stock
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 text-xs font-semibold cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-600 hover:text-rose-800 text-xs font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {lowStockItems.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
            <span className="truncate">
              <strong>Low-stock alert ({lowStockItems.length}):</strong>{' '}
              {lowStockItems
                .slice(0, 3)
                .map((i) => `${i.name} (${getQtyLeft(i)} ${i.unit})`)
                .join(' · ')}
              {lowStockItems.length > 3 ? ` · +${lowStockItems.length - 3} more` : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={() => (onGoToRestock && lowStockItems[0] ? onGoToRestock(lowStockItems[0].id) : onGoToInventory())}
            className="text-amber-900 underline font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Restock Now
          </button>
        </div>
      )}

      {/* Split Counter Layout: Product Grid (Left) + Cart & Checkout (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Catalog Panel */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#633A1E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search grain, rice, beans..."
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#166534]"
              />
            </div>
            <form onSubmit={handleBarcodeSubmit} className="relative flex items-center gap-1.5">
              <div className="relative flex-1">
                <ScanBarcode className="w-4 h-4 text-[#166534] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  placeholder="Scan barcode / SKU + Enter"
                  className="w-full pl-9 pr-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#166534]"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                Add
              </button>
            </form>
          </div>
          {scanFeedback && (
            <div className="text-xs font-medium text-emerald-700">
              ✅ {scanFeedback}
            </div>
          )}

          {/* Interactive Category Filter Buttons */}
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => {
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#14532D] text-white'
                      : 'bg-slate-100 text-[#2E170A] hover:bg-slate-200'
                  }`}
                >
                  {cat === 'All' ? '🛍️ All Items' : `${categoryEmoji(cat)} ${cat}`}
                </button>
              );
            })}
          </div>

          {filteredItems.length === 0 ? (
            <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl space-y-2">
              <div className="text-2xl">📦</div>
              <div className="text-sm font-semibold text-[#1C0E05]">No stock items match your filter</div>
              <p className="text-xs text-[#4E2B16] max-w-xs mx-auto">
                Add items in the Inventory sheet or load Ugandan sample data from the Overview dashboard.
              </p>
              <button
                type="button"
                onClick={onGoToInventory}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#166534] text-white text-xs font-semibold cursor-pointer"
              >
                Open Inventory Sheet
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[540px] overflow-y-auto pr-1">
              {filteredItems.map((item) => {
                const inCartQty = cart.find((c) => c.item.id === item.id)?.quantity || 0;
                const qtyLeft = getQtyLeft(item);
                const out = qtyLeft <= 0;
                const low = !out && qtyLeft <= item.reorderLevel;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={out}
                    onClick={() => addToCart(item)}
                    className={`text-left rounded-xl border p-3.5 transition-all flex flex-col justify-between gap-2.5 cursor-pointer ${
                      out
                        ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                        : inCartQty > 0
                        ? 'bg-emerald-50/70 border-[#166534] ring-1 ring-[#166534]/30'
                        : 'bg-white border-slate-200 hover:border-[#166534] hover:bg-slate-50/50'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-lg leading-none" aria-hidden="true">
                          {categoryEmoji(item.category)}
                        </span>
                        <span className="font-mono text-[10px] text-[#4E2B16]">{item.sku}</span>
                      </div>
                      <div className="text-sm font-semibold text-[#1C0E05] leading-snug line-clamp-2">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-[#4E2B16]">
                        {item.category} · {item.unit}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-end justify-between gap-2">
                      <div>
                        <div className="font-mono text-sm font-bold text-[#14532D] tabular-nums">
                          {formatAmountUG(item.sellingPrice, currency)}
                        </div>
                        <div
                          className={`text-[11px] tabular-nums ${
                            out
                              ? 'text-rose-700 font-semibold'
                              : low
                              ? 'text-amber-700 font-medium'
                              : 'text-[#4E2B16]'
                          }`}
                        >
                          {out ? 'Out of stock' : `${qtyLeft} ${item.unit} left`}
                        </div>
                      </div>
                      {inCartQty > 0 && (
                        <span className="font-mono text-xs font-bold text-[#14532D]">
                          ×{inCartQty}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Recent POS Receipts Quick Manager (View / Void / Delete) */}
          {posReceipts.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-[#2E170A]">
                  Recent Counter Receipts (Synced with Sales)
                </div>
                <span className="text-[11px] text-[#633A1E]">
                  Voiding or deleting removes the linked sale &amp; recalculates stock left
                </span>
              </div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden bg-slate-50/40">
                {[...posReceipts]
                  .sort((a, b) => compareChronological(b, a))
                  .slice(0, 6)
                  .map((rec) => {
                  const isVoid =
                    rec.status === 'Refunded' ||
                    rec.status === 'Voided' ||
                    rec.efrisStatus === 'Voided';
                  return (
                    <div
                      key={rec.id}
                      className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-white/80 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const matchCust = customers.find(
                            (c) => (c.company || c.name).trim().toLowerCase() === (rec.customerName || '').trim().toLowerCase()
                          );
                          setLastReceiptPhone(rec.momoPhone || matchCust?.phone || '');
                          setLastReceipt(rec);
                        }}
                        className="min-w-0 flex-1 text-left flex flex-wrap items-center gap-x-2 gap-y-0.5 cursor-pointer"
                        title="Open receipt (Print / PDF / PNG / JPEG / Share)"
                      >
                        <span className="font-mono font-semibold text-[#1C0E05] inline-flex items-center gap-1">
                          <ReceiptText className="w-3 h-3 text-[#166534]" />
                          {rec.receiptNo}
                        </span>
                        <span className="text-[#4E2B16] truncate max-w-[180px]">
                          {rec.customerName}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-[#1C0E05]">
                          {formatAmountUG(rec.total, currency)}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            isVoid
                              ? 'text-rose-700'
                              : rec.status === 'Pending'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {rec.status}
                        </span>
                      </button>

                      <div className="inline-flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const matchCust = customers.find(
                              (c) => (c.company || c.name).trim().toLowerCase() === (rec.customerName || '').trim().toLowerCase()
                            );
                            setLastReceiptPhone(rec.momoPhone || matchCust?.phone || '');
                            setLastReceipt(rec);
                          }}
                          title="Share / Export receipt (PDF, PNG, JPEG)"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-[#14532D] hover:bg-emerald-100 text-[11px] font-medium cursor-pointer"
                        >
                          <Share2 className="w-3 h-3" />
                          Receipt
                        </button>
                        {!isVoid && (
                          <button
                            type="button"
                            disabled={busyReceiptId === rec.id}
                            onClick={() => void handleVoidOrRefundReceipt(rec)}
                            title="Void / Refund receipt & remove from Sales sheet"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-200 text-rose-700 hover:bg-rose-50 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Void
                          </button>
                        )}
                        {confirmDeleteReceiptId === rec.id ? (
                          <span className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyReceiptId === rec.id}
                              onClick={() => void handleDeleteReceipt(rec)}
                              className="px-2 py-1 rounded-md bg-rose-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Remove
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteReceiptId(null)}
                              className="px-2 py-1 rounded-md border border-slate-200 bg-white text-[#3E200F] text-[11px] hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busyReceiptId === rec.id}
                            onClick={() => setConfirmDeleteReceiptId(rec.id)}
                            title="Delete receipt & adjust Sales sheet and Stock Left"
                            className="p-1 rounded-md border border-slate-200 bg-white text-[#4E2B16] hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Cart & Checkout Panel */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="bg-[#14532D] border-b-2 border-[#D49B1A] px-5 py-3 flex items-center justify-between text-white">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <ShoppingCart className="w-4 h-4" />
              <span>Current Basket ({cart.reduce((s, l) => s + l.quantity, 0)})</span>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="text-xs text-emerald-100 hover:text-white underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {/* Sale Date Calendar */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="pos-sale-date"
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#3E200F]"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#166534]" />
                  <span>Checkout Date</span>
                </label>
                {saleDate !== todayISO() && (
                  <button
                    type="button"
                    onClick={() => setSaleDate(todayISO())}
                    className="text-[11px] font-medium text-teal-700 hover:text-teal-800 underline cursor-pointer"
                  >
                    Reset to today
                  </button>
                )}
              </div>
              <input
                id="pos-sale-date"
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value || todayISO())}
                className={`${inputClass} font-mono tabular-nums cursor-pointer`}
              />
            </div>

            {/* Customer & Buyer TIN */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#3E200F] mb-1">
                  Customer
                </label>
                <select
                  value={customerName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setCustomerName(nextName);
                    if (nextName === 'Walk-in Customer') {
                      setCustomerPhone('');
                      return;
                    }
                    const found = customers.find(
                      (c) => (c.company || c.name).trim() === nextName
                    );
                    if (found?.phone) {
                      setCustomerPhone(found.phone);
                    } else {
                      setCustomerPhone('');
                    }
                  }}
                  className={selectClass}
                >
                  <option value="Walk-in Customer">Walk-in Customer</option>
                  {[...customers]
                    .filter((c) => (c.company || c.name).trim().length > 0)
                    .sort((a, b) => (a.company || a.name).localeCompare(b.company || b.name))
                    .map((c) => {
                      const label = (c.company || c.name).trim();
                      return (
                        <option key={c.id} value={label}>
                          {label}
                          {c.phone ? ` — ${c.phone}` : ''}
                        </option>
                      );
                    })}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#3E200F] mb-1">
                  Buyer URA TIN (Optional)
                </label>
                <input
                  type="text"
                  value={buyerTin}
                  onChange={(e) => setBuyerTin(e.target.value)}
                  placeholder="e.g. 1014582901"
                  maxLength={20}
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>

            {/* Cart Lines */}
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
              {cart.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#633A1E]">
                  Tap any grain or produce card to add it to the basket.
                </div>
              ) : (
                cart.map((line) => {
                  const qtyLeft = getQtyLeft(line.item);
                  const qtyValue = qtyDrafts[line.item.id] ?? String(line.quantity);
                  const lineUnitCost = line.unitCost ?? (Number(line.item.unitCost) || 0);
                  const priceValue = priceDrafts[line.item.id] ?? String(line.unitPrice);
                  const costValue = costDrafts[line.item.id] ?? String(lineUnitCost);
                  const catalogPrice = Number(line.item.sellingPrice) || 0;
                  const catalogCost = Number(line.item.unitCost) || 0;
                  const priceAdjusted = Math.round(line.unitPrice * 100) !== Math.round(catalogPrice * 100);
                  const costAdjusted = Math.round(lineUnitCost * 100) !== Math.round(catalogCost * 100);
                  const lineTotal = line.quantity * line.unitPrice;
                  const lineCogs = line.quantity * lineUnitCost;
                  const lineProfit = lineTotal - lineCogs;
                  const lineMarginPct = lineTotal > 0 ? (lineProfit / lineTotal) * 100 : 0;

                  return (
                    <div
                      key={line.item.id}
                      className="p-3 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-[#1C0E05] truncate">
                            {categoryEmoji(line.item.category)} {line.item.name}
                          </div>
                          <div className="font-mono text-[11px] text-[#4E2B16] tabular-nums mt-0.5">
                            {formatAmountUG(line.unitPrice, currency)} / {line.item.unit}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="font-mono font-semibold text-[#1C0E05] tabular-nums text-right">
                            {formatAmountUG(lineTotal, currency)}
                          </div>
                          <button
                            type="button"
                            onClick={() => updateCartQty(line.item.id, 0)}
                            aria-label={`Remove ${line.item.name}`}
                            className="p-1 text-[#633A1E] hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor={`pos-qty-${line.item.id}`}
                            className="text-[11px] font-semibold text-[#3E200F] whitespace-nowrap"
                          >
                            Qty ({line.item.unit})
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => updateCartQty(line.item.id, line.quantity - 1)}
                              aria-label={`Decrease ${line.item.name}`}
                              className="w-7 h-7 rounded-md border border-slate-200 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              id={`pos-qty-${line.item.id}`}
                              type="number"
                              inputMode="decimal"
                              step="any"
                              min={0.01}
                              max={Math.max(1, qtyLeft)}
                              value={qtyValue}
                              onChange={(e) => handleQtyInputChange(line, e.target.value)}
                              onBlur={() => handleQtyInputBlur(line)}
                              aria-label={`Quantity for ${line.item.name}`}
                              className="w-20 text-center font-mono text-xs font-semibold py-1.5 px-2 border border-slate-300 rounded-md tabular-nums focus:outline-none focus:ring-2 focus:ring-[#166534] bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => updateCartQty(line.item.id, line.quantity + 1)}
                              aria-label={`Increase ${line.item.name}`}
                              className="w-7 h-7 rounded-md border border-slate-200 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-[#4E2B16] tabular-nums">
                          {qtyLeft} {line.item.unit} left
                        </span>
                      </div>

                      {/* Adjustable Selling Price & Cost of Sales */}
                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <label
                              htmlFor={`pos-price-${line.item.id}`}
                              className="text-[10px] font-semibold text-[#3E200F]"
                            >
                              Sell Price ({currency})
                            </label>
                            {priceAdjusted && (
                              <button
                                type="button"
                                onClick={() => resetLinePrice(line)}
                                className="inline-flex items-center gap-0.5 text-[10px] text-teal-700 hover:text-teal-900 font-medium underline cursor-pointer"
                                title={`Reset to catalog price ${formatAmountUG(catalogPrice, currency)}`}
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                Reset
                              </button>
                            )}
                          </div>
                          <input
                            id={`pos-price-${line.item.id}`}
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min={0}
                            value={priceValue}
                            onChange={(e) => handlePriceInputChange(line, e.target.value)}
                            onBlur={() => handlePriceInputBlur(line)}
                            aria-label={`Selling price for ${line.item.name}`}
                            className={`w-full font-mono text-xs font-semibold py-1 px-2 border rounded-md tabular-nums focus:outline-none focus:ring-2 focus:ring-[#166534] ${
                              priceAdjusted
                                ? 'border-amber-400 bg-amber-50/50 text-[#1C0E05]'
                                : 'border-slate-300 bg-white text-[#1C0E05]'
                            }`}
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <label
                              htmlFor={`pos-cost-${line.item.id}`}
                              className="text-[10px] font-semibold text-[#3E200F]"
                            >
                              Cost / Unit ({currency})
                            </label>
                            {costAdjusted && (
                              <button
                                type="button"
                                onClick={() => resetLineCost(line)}
                                className="inline-flex items-center gap-0.5 text-[10px] text-teal-700 hover:text-teal-900 font-medium underline cursor-pointer"
                                title={`Reset to catalog cost ${formatAmountUG(catalogCost, currency)}`}
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                Reset
                              </button>
                            )}
                          </div>
                          <input
                            id={`pos-cost-${line.item.id}`}
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min={0}
                            value={costValue}
                            onChange={(e) => handleCostInputChange(line, e.target.value)}
                            onBlur={() => handleCostInputBlur(line)}
                            aria-label={`Unit cost for ${line.item.name}`}
                            className={`w-full font-mono text-xs font-semibold py-1 px-2 border rounded-md tabular-nums focus:outline-none focus:ring-2 focus:ring-[#166534] ${
                              costAdjusted
                                ? 'border-amber-400 bg-amber-50/50 text-[#1C0E05]'
                                : 'border-slate-300 bg-white text-[#1C0E05]'
                            }`}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#4E2B16]">
                        <span>COGS: {formatAmountUG(lineCogs, currency)}</span>
                        <span className={lineProfit < 0 ? 'font-bold text-rose-700' : 'font-semibold text-emerald-700'}>
                          Profit: {lineProfit >= 0 ? '+' : ''}{formatAmountUG(lineProfit, currency)}
                          {lineTotal > 0 ? ` (${lineMarginPct.toFixed(1)}%)` : ''}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* VAT Mode & Discount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#3E200F] mb-1">
                  URA EFRIS VAT Category
                </label>
                <select
                  value={vatMode}
                  onChange={(e) => setVatMode(e.target.value as PosVatMode)}
                  className={selectClass}
                >
                  {POS_VAT_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#3E200F] mb-1">
                  Discount ({currency}) {!activeOperator.canDiscount && '· Locked'}
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!activeOperator.canDiscount}
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums disabled:bg-slate-100`}
                />
              </div>
            </div>

            {/* Totals Breakdown */}
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-[#3E200F]">
                <span>Subtotal</span>
                <span className="font-mono">{formatAmountUG(cartSubtotal, currency)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono">-{formatAmountUG(discount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#3E200F]">
                <span>VAT ({vatMode})</span>
                <span className="font-mono">{formatAmountUG(vatAmount, currency)}</span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                <span className="text-sm font-bold text-[#1C0E05]">Total Due</span>
                <span className="font-mono text-xl font-bold text-[#14532D]">
                  {formatAmountUG(totalDue, currency)}
                </span>
              </div>
              {cart.length > 0 && (
                <div className="pt-2 mt-1 border-t border-dashed border-slate-200 space-y-1 text-[11px]">
                  <div className="flex justify-between text-[#4E2B16]">
                    <span>Est. Cost of Sales (COGS)</span>
                    <span className="font-mono">{formatAmountUG(cartCostOfSales, currency)}</span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span className={cartGrossProfit < 0 ? 'text-rose-700' : 'text-emerald-700'}>
                      Est. Gross Profit {taxableBase > 0 ? `(${cartMarginPct.toFixed(1)}%)` : ''}
                    </span>
                    <span className={`font-mono ${cartGrossProfit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {cartGrossProfit >= 0 ? '+' : ''}
                      {formatAmountUG(cartGrossProfit, currency)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Payment Method Buttons */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-[#3E200F]">Payment Method</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {POS_PAYMENT_METHODS.map((pm) => {
                  const active = paymentMethod === pm.value;
                  return (
                    <button
                      key={pm.value}
                      type="button"
                      onClick={() => setPaymentMethod(pm.value)}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#166534] border-[#166534] text-white'
                          : 'bg-white border-slate-200 text-[#2E170A] hover:border-[#166534]'
                      }`}
                    >
                      {pm.emoji} {pm.short}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cash Tendered / Change */}
            {paymentMethod === 'Cash' && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#3E200F] mb-1">
                      Cash Received ({currency})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={tenderedInput}
                      onChange={(e) => setTenderedInput(e.target.value)}
                      placeholder={String(Math.round(totalDue))}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div className="pb-1.5 text-right">
                    <div className="text-[11px] text-[#4E2B16]">Change Due</div>
                    <div className="font-mono text-base font-bold text-[#1C0E05] tabular-nums">
                      {formatAmountUG(changeDue, currency)}
                    </div>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] text-[#4E2B16]">Select cash received</div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Select cash received amount">
                    {quickCashAmounts.map((amt) => {
                      const roundedAmt = Math.round(amt);
                      const isSelected =
                        tenderedInput.trim() !== '' &&
                        Number.isFinite(Number(tenderedInput)) &&
                        Math.round(Number(tenderedInput)) === roundedAmt;
                      const isExact = totalDue > 0 && roundedAmt === Math.round(totalDue);
                      return (
                        <button
                          key={roundedAmt}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            setTenderedInput(String(roundedAmt));
                            setErrorMsg(null);
                          }}
                          className={`px-3 py-1.5 rounded-lg border font-mono text-[11px] font-semibold transition-colors cursor-pointer tabular-nums ${
                            isSelected
                              ? 'bg-[#166534] border-[#166534] text-white'
                              : 'bg-white border-slate-200 text-[#1C0E05] hover:border-[#166534] hover:bg-emerald-50/50'
                          }`}
                        >
                          {formatAmountUG(roundedAmt, currency)}
                          {isExact ? ' (Exact)' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Mobile Money Phone Input Preview */}
            {(paymentMethod === 'MTN MoMo' || paymentMethod === 'Airtel Money') && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-[#3E200F]">
                  Customer {paymentMethod} Number
                </label>
                <input
                  type="tel"
                  value={momoPhone}
                  onChange={(e) => setMomoPhone(e.target.value)}
                  placeholder={paymentMethod === 'MTN MoMo' ? '0772 123 456' : '0752 123 456'}
                  className={`${inputClass} font-mono`}
                />
                {momoPhone && (
                  <div className="text-[11px] text-[#4E2B16]">
                    Detected network: <strong className="text-[#1C0E05]">{detectedNetwork}</strong>
                  </div>
                )}
              </div>
            )}

            {paymentMethod === 'Bank Transfer' && (
              <div>
                <label className="block text-[11px] font-semibold text-[#3E200F] mb-1">
                  Bank Transfer / EFT Reference
                </label>
                <input
                  type="text"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="e.g. STB-882491"
                  className={`${inputClass} font-mono`}
                />
              </div>
            )}

            {paymentMethod === 'Credit' && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-2.5">
                <div className="text-[11px] font-semibold text-amber-900">
                  📒 Record as Customer Credit (Debtors Ledger)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#3E200F] mb-1">
                      Phone (for WhatsApp reminder)
                    </label>
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="0772 123 456"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#3E200F] mb-1">
                      Due Date
                    </label>
                    <input
                      type="date"
                      value={creditDueDate}
                      onChange={(e) => setCreditDueDate(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>
                <p className="text-[11px] text-amber-800">
                  Sale will be recorded in the <strong>Sales</strong> sheet, <strong>Left in Stock</strong> updates immediately, and the balance appears under <strong>Credit &amp; Debtors</strong> until repaid.
                </p>
              </div>
            )}

            {/* EFRIS Auto-Fiscalize Option */}
            <label className="flex items-center justify-between gap-3 py-2 border-t border-slate-100 text-xs text-[#2E170A] cursor-pointer">
              <span>
                🧾 Issue URA EFRIS fiscal invoice &amp; QR code (sandbox)
              </span>
              <input
                type="checkbox"
                checked={autoFiscalize}
                disabled={!activeOperator.canFiscalize}
                onChange={(e) => setAutoFiscalize(e.target.checked)}
                className="w-4 h-4 accent-[#166534]"
              />
            </label>

            <button
              type="button"
              disabled={processing || cart.length === 0}
              onClick={handleCheckoutClick}
              className="w-full py-3 rounded-xl bg-[#166534] hover:bg-[#14532D] disabled:opacity-50 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              {processing
                ? 'Processing Sale...'
                : paymentMethod === 'MTN MoMo' || paymentMethod === 'Airtel Money'
                ? `${paymentMethod === 'MTN MoMo' ? '📱' : '📲'} Request ${paymentMethod} (${formatAmountUG(totalDue, currency)})`
                : paymentMethod === 'Credit'
                ? `📒 Save Credit Sale (${formatAmountUG(totalDue, currency)})`
                : `✅ Complete Sale & Issue Receipt (${formatAmountUG(totalDue, currency)})`}
            </button>
          </div>
        </section>
      </div>

      {/* Mobile Money USSD Push Simulation Modal */}
      {momoModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !processing && setMomoModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-3.5 flex items-center justify-between text-white ${
                paymentMethod === 'MTN MoMo' ? 'bg-amber-600' : 'bg-rose-700'
              }`}
            >
              <div className="text-sm font-bold">
                {paymentMethod === 'MTN MoMo' ? '📱 MTN MoMo Merchant Prompt' : '📲 Airtel Money Prompt'}
              </div>
              <button
                type="button"
                onClick={() => setMomoModalOpen(false)}
                className="p-1 rounded-md hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 text-center">
                <div className="text-xs text-[#4E2B16]">Amount to collect</div>
                <div className="font-mono text-2xl font-bold text-[#1C0E05] tabular-nums mt-0.5">
                  {formatAmountUG(totalDue, currency)}
                </div>
                <div className="text-[11px] font-mono text-[#4E2B16] mt-1">
                  Ref: {paymentRef} · Sandbox Simulation
                </div>
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {errorMsg}
                </div>
              )}

              {momoStep === 'prompt' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#2E170A] mb-1">
                      Confirm Customer Mobile Money Number
                    </label>
                    <input
                      type="tel"
                      value={momoPhone}
                      onChange={(e) => setMomoPhone(e.target.value)}
                      placeholder="0772 123 456"
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                  <p className="text-xs text-[#4E2B16] leading-relaxed">
                    In sandbox mode, this simulates sending a USSD PIN push ({paymentMethod === 'MTN MoMo' ? '*165*3#' : '*185*9#'}) and confirms the transaction ID so you can test receipts and wallet syncing.
                  </p>
                  <button
                    type="button"
                    onClick={handleSendMomoPush}
                    className="w-full py-2.5 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-sm font-semibold cursor-pointer"
                  >
                    Send Payment Prompt
                  </button>
                </div>
              )}

              {momoStep === 'sending' && (
                <div className="py-6 text-center space-y-2">
                  <div className="text-3xl">⏳</div>
                  <div className="text-sm font-semibold text-[#1C0E05]">
                    Waiting for PIN confirmation on {momoPhone}...
                  </div>
                  <div className="text-xs text-[#4E2B16]">Checking {paymentMethod} gateway (sandbox)</div>
                </div>
              )}

              {momoStep === 'confirmed' && (
                <div className="space-y-4">
                  <div className="flex flex-col items-center text-center gap-1.5 py-2">
                    <CheckCircle2 className="w-10 h-10 text-emerald-600" />
                    <div className="text-sm font-bold text-[#1C0E05]">
                      Payment Confirmed (Sandbox)
                    </div>
                    <div className="text-xs text-[#4E2B16] font-mono">
                      {momoPhone} · Txn {paymentRef}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => void executeFinalizeSale(paymentRef)}
                    className="w-full py-2.5 rounded-lg bg-[#166534] hover:bg-[#14532D] disabled:opacity-60 text-white text-sm font-bold cursor-pointer"
                  >
                    {processing ? 'Issuing Receipt...' : '✅ Save Sale & Issue EFRIS Receipt'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ThermalReceiptModal
        receipt={lastReceipt}
        profile={profile}
        currency={currency}
        customerPhone={lastReceiptPhone}
        onClose={() => setLastReceipt(null)}
      />
    </div>
  );
};
