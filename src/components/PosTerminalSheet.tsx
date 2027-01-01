import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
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
import { round2, todayISO } from '../lib/validation';
import {
  calculatePosVat,
  categoryEmoji,
  detectUgandaNetwork,
  findInventoryItemByBarcode,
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
import { AddableSelect } from './AddableSelect';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { inputClass } from './FormPrimitives';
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
  activeOperator: { name: string; role: string; canDiscount: boolean; canFiscalize: boolean; canRefund?: boolean; canManageStock?: boolean };
  posUsers: PosUser[];
  onSwitchOperatorClick: () => void;
  onGoToInventory: () => void;
  onGoToRestock?: (itemId: string) => void;
  onLinkBarcodeToItem?: (item: InventoryItem, barcode: string) => Promise<InventoryItem | void>;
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
  onLinkBarcodeToItem,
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
  const [balanceDrafts, setBalanceDrafts] = useState<Record<string, string>>({});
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
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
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
  const linePaymentMap = useMemo(() => {
    const map = new Map<
      string,
      { lineTotal: number; balanceDue: number; amountPaid: number }
    >();
    let remainingDiscount = discount;
    let remainingVat = vatAmount;
    cart.forEach((line, idx) => {
      const isLast = idx === cart.length - 1;
      const lineGross = round2(line.quantity * line.unitPrice);
      const share = cartSubtotal > 0 ? lineGross / cartSubtotal : 1 / Math.max(1, cart.length);
      const lineDiscount = isLast
        ? remainingDiscount
        : round2(Math.min(remainingDiscount, discount * share));
      remainingDiscount = round2(Math.max(0, remainingDiscount - lineDiscount));
      const lineSubtotal = round2(Math.max(0, lineGross - lineDiscount));
      const lineTax = isLast
        ? remainingVat
        : round2(Math.min(remainingVat, vatAmount * share));
      remainingVat = round2(Math.max(0, remainingVat - lineTax));
      const lineTotal = round2(lineSubtotal + lineTax);
      const hasExplicitBalance =
        typeof line.balanceDue === 'number' && Number.isFinite(line.balanceDue);
      const balanceDue = hasExplicitBalance
        ? round2(Math.min(Math.max(0, line.balanceDue!), lineTotal))
        : paymentMethod === 'Credit'
          ? lineTotal
          : 0;
      const amountPaid = round2(Math.max(0, lineTotal - balanceDue));
      map.set(line.item.id, { lineTotal, balanceDue, amountPaid });
    });
    return map;
  }, [cart, cartSubtotal, discount, vatAmount, paymentMethod]);

  const cartTotalBalanceDue = useMemo(() => {
    let sum = 0;
    linePaymentMap.forEach((entry) => {
      sum += entry.balanceDue;
    });
    return round2(Math.min(Math.max(0, sum), totalDue));
  }, [linePaymentMap, totalDue]);
  const cartTotalPaidNow = round2(Math.max(0, totalDue - cartTotalBalanceDue));
  const hasBalanceOwed = cartTotalBalanceDue > 0.01;

  const tenderedAmount =
    paymentMethod === 'Cash'
      ? Math.max(0, Number(tenderedInput) || 0)
      : cartTotalPaidNow;
  const changeDue =
    paymentMethod === 'Cash' && cartTotalPaidNow > 0.01
      ? Math.max(0, tenderedAmount - cartTotalPaidNow)
      : 0;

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
      setBalanceDrafts((prev) => {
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

  const handleBalanceInputChange = (line: CartLineInput, raw: string) => {
    setBalanceDrafts((prev) => ({ ...prev, [line.item.id]: raw }));
    setErrorMsg(null);
    if (raw.trim() === '') {
      setCart((prev) =>
        prev.map((l) => (l.item.id === line.item.id ? { ...l, balanceDue: undefined } : l))
      );
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const maxLineTotal = linePaymentMap.get(line.item.id)?.lineTotal ?? line.quantity * line.unitPrice;
    const clamped = round2(Math.min(parsed, maxLineTotal));
    setCart((prev) =>
      prev.map((l) => (l.item.id === line.item.id ? { ...l, balanceDue: clamped } : l))
    );
  };

  const handleBalanceInputBlur = (line: CartLineInput) => {
    const raw = balanceDrafts[line.item.id];
    if (raw === undefined) return;
    const parsed = Number(raw);
    setBalanceDrafts((prev) => {
      const next = { ...prev };
      delete next[line.item.id];
      return next;
    });
    if (raw.trim() === '') {
      setCart((prev) =>
        prev.map((l) => (l.item.id === line.item.id ? { ...l, balanceDue: undefined } : l))
      );
      return;
    }
    if (!Number.isFinite(parsed) || parsed < 0) return;
    const maxLineTotal = linePaymentMap.get(line.item.id)?.lineTotal ?? line.quantity * line.unitPrice;
    const clamped = round2(Math.min(parsed, maxLineTotal));
    setCart((prev) =>
      prev.map((l) => (l.item.id === line.item.id ? { ...l, balanceDue: clamped } : l))
    );
  };

  const setLineBalanceExact = (line: CartLineInput, amount: number) => {
    setBalanceDrafts((prev) => {
      const next = { ...prev };
      delete next[line.item.id];
      return next;
    });
    const maxLineTotal = linePaymentMap.get(line.item.id)?.lineTotal ?? line.quantity * line.unitPrice;
    const clamped = round2(Math.min(Math.max(0, amount), maxLineTotal));
    setCart((prev) =>
      prev.map((l) => (l.item.id === line.item.id ? { ...l, balanceDue: clamped } : l))
    );
  };

  const clearCart = () => {
    setCart([]);
    setQtyDrafts({});
    setPriceDrafts({});
    setCostDrafts({});
    setBalanceDrafts({});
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
    const raw = barcodeInput.trim();
    if (!raw) return;
    const match = findInventoryItemByBarcode(inventory, raw);
    if (!match) {
      setErrorMsg(`No SKU or barcode matched "${raw}". Check the Inventory SKU column or use Camera Scan to link it.`);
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
      const normalizedCart: CartLineInput[] = cart.map((line) => ({
        ...line,
        balanceDue: linePaymentMap.get(line.item.id)?.balanceDue ?? 0,
      }));
      const finalTendered =
        cartTotalPaidNow <= 0.01
          ? 0
          : paymentMethod === 'Cash'
            ? Math.max(cartTotalPaidNow, Number(tenderedInput) || cartTotalPaidNow)
            : cartTotalPaidNow;
      const result = await completePosCheckout(
        ownerId,
        hasProfile,
        {
          cart: normalizedCart,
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
          changeDue:
            cartTotalPaidNow <= 0.01 || paymentMethod !== 'Cash'
              ? 0
              : Math.max(0, finalTendered - cartTotalPaidNow),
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
        sales,
        customerCredits.map((c) => c.creditRef)
      );
      onCheckoutComplete(result);
      const lineCount = result.sales.length;
      setNotice(
        hasBalanceOwed
          ? `Sale ${result.receipt.receiptNo} saved — Paid ${formatAmountUG(cartTotalPaidNow, currency)}, Cash Owed ${formatAmountUG(cartTotalBalanceDue, currency)} linked to Credit & Debtors.`
          : `Sale ${result.receipt.receiptNo} recorded directly in the Sales sheet (${lineCount} item${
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
    if ((paymentMethod === 'Credit' || hasBalanceOwed) && (!customerName.trim() || customerName === 'Walk-in Customer')) {
      setErrorMsg('Select a named customer before recording a sale with Cash Owed / Credit balance.');
      return;
    }
    if (paymentMethod === 'Cash' && cartTotalPaidNow > 0.01 && tenderedInput !== '' && tenderedAmount < cartTotalPaidNow) {
      setErrorMsg(`Cash received (${formatAmountUG(tenderedAmount, currency)}) is less than amount paid now (${formatAmountUG(cartTotalPaidNow, currency)}).`);
      return;
    }
    if ((paymentMethod === 'MTN MoMo' || paymentMethod === 'Airtel Money') && cartTotalPaidNow > 0.01) {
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
    if (cartTotalPaidNow <= 0) return [5000, 10000, 20000, 50000];
    const roundedTotal = Math.round(cartTotalPaidNow);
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
  }, [cartTotalPaidNow]);

  const totalUnitsInCart = cart.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <div className="space-y-5">
      {/* Terminal Header */}
      <div className="v22-glass-bar flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-5 sm:px-6 py-4 rounded-xl">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1C0E05] tracking-tight">
            🛒 Counter POS Terminal 🇺🇬
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm text-[#4E2B16] mt-0.5">
            <span>Uganda Retail Checkout</span>
            <span aria-hidden="true">·</span>
            <span>Synced with Inventory, Sales, Accounts, and URA EFRIS receipts</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onSwitchOperatorClick}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1C0E05] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#166534] shrink-0" />
            <span>
              {roleEmoji(activeOperator.role)} {activeOperator.name}
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-medium text-[#4E2B16]">{activeOperator.role}</span>
            {posUsers.length > 0 && (
              <span className="text-[#166534] underline ml-0.5">Switch</span>
            )}
          </button>

          {onOpenKpiSummary && (
            <button
              type="button"
              onClick={onOpenKpiSummary}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1C0E05] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5 text-[#4E2B16] shrink-0" />
              <span>KPI Summary</span>
            </button>
          )}

          <button
            type="button"
            onClick={onGoToInventory}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#166534]/30 bg-emerald-50 hover:bg-emerald-100 text-[#14532D] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>📦 Manage Stock</span>
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {notice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 flex items-center justify-between gap-3"
        >
          <span className="min-w-0">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-800 hover:text-emerald-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800 flex items-center justify-between gap-3"
        >
          <span className="min-w-0">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-700 hover:text-rose-900 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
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
              <strong className="font-semibold">Low Stock Alert ({lowStockItems.length}):</strong>{' '}
              {lowStockItems
                .slice(0, 3)
                .map((i) => `${i.name} (${getQtyLeft(i)} ${i.unit} left)`)
                .join(' · ')}
              {lowStockItems.length > 3 ? ` · +${lowStockItems.length - 3} more` : ''}
            </span>
          </div>
          <button
            type="button"
            onClick={() => (onGoToRestock && lowStockItems[0] ? onGoToRestock(lowStockItems[0].id) : onGoToInventory())}
            className="text-amber-900 hover:text-amber-950 underline font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Restock Now
          </button>
        </div>
      )}

      {/* Main Split Terminal: Product Catalog (Left) + Order & Checkout (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Product Catalog & Recent Receipts */}
        <section className="xl:col-span-7 space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-100">
              <h2 className="font-display text-base font-bold text-[#1C0E05]">Product Catalog</h2>
              <span className="text-xs text-[#633A1E] tabular-nums">
                {filteredItems.length} of {inventory.length} item{inventory.length === 1 ? '' : 's'} shown
              </span>
            </div>

            {/* Search & Barcode Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-[#633A1E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search by item name, SKU, or category"
                  aria-label="Search product catalog"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#1C0E05] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#166534]/30 focus:border-[#166534]"
                />
              </div>

              <form onSubmit={handleBarcodeSubmit} className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <ScanBarcode className="w-4 h-4 text-[#166534] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    placeholder="Scan barcode or enter SKU"
                    aria-label="Scan barcode or SKU"
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-slate-300 rounded-lg bg-white text-[#1C0E05] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#166534]/30 focus:border-[#166534]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => setScannerModalOpen(true)}
                  aria-label="Open camera barcode scanner"
                  title="Scan barcode with device camera"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#166534]/30 bg-emerald-50 hover:bg-emerald-100 text-[#14532D] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 shrink-0" />
                  <span>Camera</span>
                </button>
              </form>
            </div>

            {scanFeedback && (
              <div className="text-xs font-medium text-emerald-700 inline-flex items-center gap-1.5">
                <span>✅ {scanFeedback}</span>
              </div>
            )}

            {/* Category Filter Bar */}
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter items by category">
              {categories.map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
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

            {/* Product Grid */}
            {filteredItems.length === 0 ? (
              <div className="py-12 px-4 text-center border border-dashed border-slate-200 rounded-xl space-y-2">
                <div className="text-2xl" aria-hidden="true">📦</div>
                <div className="text-sm font-semibold text-[#1C0E05]">
                  No items match your current filter
                </div>
                <p className="text-xs text-[#4E2B16] max-w-xs mx-auto">
                  Adjust your search or category, or add new stock items in the Inventory sheet.
                </p>
                <button
                  type="button"
                  onClick={onGoToInventory}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold transition-colors cursor-pointer"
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
                      className={`text-left rounded-lg border p-3.5 transition-colors flex flex-col justify-between gap-3 ${
                        out
                          ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                          : inCartQty > 0
                          ? 'bg-emerald-50/60 border-[#166534] ring-1 ring-[#166534]/25 cursor-pointer'
                          : 'bg-white border-slate-200 hover:border-[#166534] hover:bg-slate-50/70 cursor-pointer'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-[#633A1E]">
                          <span className="inline-flex items-center gap-1 min-w-0 truncate">
                            <span className="text-sm leading-none shrink-0" aria-hidden="true">
                              {categoryEmoji(item.category)}
                            </span>
                            <span className="truncate">{item.category}</span>
                          </span>
                          <span className="font-mono shrink-0">{item.sku}</span>
                        </div>
                        <div className="text-sm font-semibold text-[#1C0E05] leading-snug line-clamp-2">
                          {item.name}
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-slate-100 flex items-end justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono text-sm font-bold text-[#14532D] tabular-nums">
                            {formatAmountUG(item.sellingPrice, currency)}
                          </div>
                          <div
                            className={`text-[11px] tabular-nums mt-0.5 ${
                              out
                                ? 'text-rose-700 font-semibold'
                                : low
                                ? 'text-amber-700 font-medium'
                                : 'text-[#633A1E]'
                            }`}
                          >
                            {out ? 'Out of stock' : `${qtyLeft} ${item.unit} available`}
                          </div>
                        </div>
                        {inCartQty > 0 && (
                          <span className="font-mono text-xs font-bold text-[#14532D] tabular-nums shrink-0">
                            Qty {inCartQty}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recent Counter Receipts */}
          {posReceipts.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[#1C0E05]">
                  Recent Counter Receipts
                </h2>
                <span className="text-[11px] text-[#633A1E]">
                  Voiding or removing a receipt reverses the linked sale and updates stock
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {[...posReceipts]
                  .sort((a, b) => compareChronological(b, a))
                  .slice(0, 6)
                  .map((rec) => {
                    const isVoid =
                      rec.status === 'Refunded' ||
                      rec.status === 'Voided' ||
                      rec.efrisStatus === 'Voided';
                    const balanceOwed = !isVoid ? (rec.balanceDue ?? 0) : 0;
                    return (
                      <div
                        key={rec.id}
                        className="px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-slate-50/70 transition-colors"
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
                          <span className="font-mono font-semibold text-[#1C0E05] inline-flex items-center gap-1.5 whitespace-nowrap">
                            <ReceiptText className="w-3.5 h-3.5 text-[#166534] shrink-0" />
                            {rec.receiptNo}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="text-[#4E2B16] truncate max-w-[180px]">
                            {rec.customerName}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-mono tabular-nums font-semibold text-[#1C0E05] whitespace-nowrap">
                            {formatAmountUG(rec.total, currency)}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span
                            className={`font-medium whitespace-nowrap ${
                              isVoid
                                ? 'text-rose-700'
                                : rec.status === 'Pending'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {rec.status}
                          </span>
                          {balanceOwed > 0.01 && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="font-mono tabular-nums font-semibold text-amber-800 whitespace-nowrap">
                                Balance {formatAmountUG(balanceOwed, currency)}
                              </span>
                            </>
                          )}
                        </button>

                        <div className="inline-flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const matchCust = customers.find(
                                (c) => (c.company || c.name).trim().toLowerCase() === (rec.customerName || '').trim().toLowerCase()
                              );
                              setLastReceiptPhone(rec.momoPhone || matchCust?.phone || '');
                              setLastReceipt(rec);
                            }}
                            title="Open or share receipt (PDF, PNG, JPEG)"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[#1C0E05] text-[11px] font-medium whitespace-nowrap cursor-pointer"
                          >
                            <Share2 className="w-3 h-3 text-[#166534]" />
                            <span>Receipt</span>
                          </button>
                          {!isVoid && (
                            <button
                              type="button"
                              disabled={busyReceiptId === rec.id}
                              onClick={() => void handleVoidOrRefundReceipt(rec)}
                              title="Void or refund receipt and remove linked sale"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 text-[11px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Void</span>
                            </button>
                          )}
                          {confirmDeleteReceiptId === rec.id ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busyReceiptId === rec.id}
                                onClick={() => void handleDeleteReceipt(rec)}
                                className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                              >
                                Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteReceiptId(null)}
                                className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-[#3E200F] text-[11px] hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busyReceiptId === rec.id}
                              onClick={() => setConfirmDeleteReceiptId(rec.id)}
                              aria-label={`Delete receipt ${rec.receiptNo}`}
                              title="Delete receipt and adjust Sales and Stock"
                              className="p-1.5 rounded-md border border-slate-200 bg-white text-[#4E2B16] hover:text-rose-700 hover:border-rose-200 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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

        {/* Order & Checkout Panel */}
        <section className="xl:col-span-5 xl:sticky xl:top-4 bg-white border border-slate-200 rounded-xl overflow-visible flex flex-col">
          <div className="bg-[#14532D] border-b-2 border-[#D49B1A] rounded-t-xl px-5 py-3.5 flex items-center justify-between text-white">
            <div className="flex items-center gap-2 min-w-0">
              <ShoppingCart className="w-4 h-4 shrink-0" />
              <span className="font-display text-sm font-bold tracking-tight">Current Order</span>
              <span className="text-xs text-emerald-100 tabular-nums whitespace-nowrap">
                · {cart.length} {cart.length === 1 ? 'line' : 'lines'} ({totalUnitsInCart} {totalUnitsInCart === 1 ? 'unit' : 'units'})
              </span>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="text-xs font-medium text-emerald-100 hover:text-white underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear All
              </button>
            )}
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {/* Order Details */}
            <div className="space-y-3 pb-4 border-b border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="pos-sale-date"
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#3E200F]"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#166534]" />
                  <span>Sale Date</span>
                </label>
                {saleDate !== todayISO() && (
                  <button
                    type="button"
                    onClick={() => setSaleDate(todayISO())}
                    className="text-[11px] font-medium text-teal-700 hover:text-teal-900 underline cursor-pointer"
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-[#3E200F] mb-1">
                    Customer
                  </label>
                  <AddableSelect
                    value={customerName}
                    onChange={(nextName) => {
                      setCustomerName(nextName);
                      if (nextName === 'Walk-in Customer') {
                        setCustomerPhone('');
                        return;
                      }
                      const found = customers.find(
                        (c) => (c.company || c.name).trim() === nextName
                      );
                      setCustomerPhone(found?.phone || '');
                    }}
                    options={[
                      { value: 'Walk-in Customer', label: 'Walk-in Customer' },
                      ...[...customers]
                        .filter((c) => (c.company || c.name).trim().length > 0)
                        .sort((a, b) => (a.company || a.name).localeCompare(b.company || b.name))
                        .map((c) => {
                          const label = (c.company || c.name).trim();
                          return {
                            value: label,
                            label: `${label}${c.phone ? ` — ${c.phone}` : ''}`,
                          };
                        }),
                    ]}
                    listKey="sale_customers"
                    addPlaceholder="New customer name..."
                    addTitle="Add new customer"
                    maxLength={120}
                  />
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
            </div>

            {/* Order Line Items */}
            <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto border-b border-slate-100">
              {cart.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#633A1E]">
                  Select an item from the catalog or scan a barcode to begin an order.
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
                  const linePay = linePaymentMap.get(line.item.id) ?? {
                    lineTotal,
                    balanceDue: 0,
                    amountPaid: lineTotal,
                  };
                  const balanceValue =
                    balanceDrafts[line.item.id] ?? String(linePay.balanceDue);
                  const lineCogs = line.quantity * lineUnitCost;
                  const lineProfit = lineTotal - lineCogs;
                  const lineMarginPct = lineTotal > 0 ? (lineProfit / lineTotal) * 100 : 0;

                  return (
                    <div key={line.item.id} className="py-3.5 first:pt-0 space-y-2.5 text-xs">
                      {/* Item Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-[#1C0E05] truncate">
                            {categoryEmoji(line.item.category)} {line.item.name}
                          </div>
                          <div className="font-mono text-[11px] text-[#633A1E] tabular-nums mt-0.5">
                            {line.item.sku} · {formatAmountUG(line.unitPrice, currency)} / {line.item.unit}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <div className="font-mono font-bold text-[#1C0E05] tabular-nums text-right">
                            {formatAmountUG(lineTotal, currency)}
                          </div>
                          <button
                            type="button"
                            onClick={() => updateCartQty(line.item.id, 0)}
                            aria-label={`Remove ${line.item.name}`}
                            className="p-1 rounded text-[#633A1E] hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Quantity Stepper */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor={`pos-qty-${line.item.id}`}
                            className="text-[11px] font-medium text-[#4E2B16] whitespace-nowrap"
                          >
                            Quantity ({line.item.unit})
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => updateCartQty(line.item.id, line.quantity - 1)}
                              aria-label={`Decrease quantity for ${line.item.name}`}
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
                              className="w-16 text-center font-mono text-xs font-semibold py-1 px-1.5 border border-slate-300 rounded-md tabular-nums focus:outline-none focus:ring-2 focus:ring-[#166534]/30 focus:border-[#166534] bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => updateCartQty(line.item.id, line.quantity + 1)}
                              aria-label={`Increase quantity for ${line.item.name}`}
                              className="w-7 h-7 rounded-md border border-slate-200 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-[#633A1E] tabular-nums">
                          {qtyLeft} {line.item.unit} available
                        </span>
                      </div>

                      {/* Price, Cost, Cash Owed & Auto-Paid Grid */}
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <label
                              htmlFor={`pos-price-${line.item.id}`}
                              className="text-[11px] font-medium text-[#4E2B16]"
                            >
                              Unit Price ({currency})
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
                            className={`w-full font-mono text-xs font-semibold py-1.5 px-2 border rounded-md tabular-nums focus:outline-none focus:ring-2 focus:ring-[#166534]/30 focus:border-[#166534] ${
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
                              className="text-[11px] font-medium text-[#4E2B16]"
                            >
                              Unit Cost ({currency})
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
                            className={`w-full font-mono text-xs font-semibold py-1.5 px-2 border rounded-md tabular-nums focus:outline-none focus:ring-2 focus:ring-[#166534]/30 focus:border-[#166534] ${
                              costAdjusted
                                ? 'border-amber-400 bg-amber-50/50 text-[#1C0E05]'
                                : 'border-slate-300 bg-white text-[#1C0E05]'
                            }`}
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <label
                              htmlFor={`pos-balance-${line.item.id}`}
                              className="text-[11px] font-medium text-[#4E2B16]"
                            >
                              Cash Owed ({currency})
                            </label>
                            {linePay.balanceDue > 0.01 ? (
                              <button
                                type="button"
                                onClick={() => setLineBalanceExact(line, 0)}
                                className="text-[10px] text-teal-700 hover:text-teal-900 font-medium underline cursor-pointer"
                              >
                                Mark paid
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setLineBalanceExact(line, linePay.lineTotal)}
                                className="text-[10px] text-amber-800 hover:text-amber-950 font-medium underline cursor-pointer"
                              >
                                Full balance
                              </button>
                            )}
                          </div>
                          <input
                            id={`pos-balance-${line.item.id}`}
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min={0}
                            max={linePay.lineTotal}
                            value={balanceValue}
                            onChange={(e) => handleBalanceInputChange(line, e.target.value)}
                            onBlur={() => handleBalanceInputBlur(line)}
                            aria-label={`Cash owed for ${line.item.name}`}
                            className={`w-full font-mono text-xs font-semibold py-1.5 px-2 border rounded-md tabular-nums focus:outline-none focus:ring-2 focus:ring-[#166534]/30 focus:border-[#166534] ${
                              linePay.balanceDue > 0.01
                                ? 'border-amber-400 bg-amber-50/50 text-amber-900'
                                : 'border-slate-300 bg-white text-[#1C0E05]'
                            }`}
                          />
                        </div>

                        <div className="flex flex-col justify-end">
                          <div className="text-[11px] font-medium text-emerald-800 mb-0.5 text-right">
                            Amount Paid
                          </div>
                          <div className="w-full rounded-md border border-emerald-200 bg-emerald-50/60 px-2 py-1.5 font-mono text-xs font-bold text-emerald-900 tabular-nums text-right">
                            {formatAmountUG(linePay.amountPaid, currency)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#633A1E]">
                        <span>COGS {formatAmountUG(lineCogs, currency)}</span>
                        <span className={lineProfit < 0 ? 'font-semibold text-rose-700' : 'font-semibold text-emerald-700'}>
                          Profit {lineProfit >= 0 ? '+' : ''}{formatAmountUG(lineProfit, currency)}
                          {lineTotal > 0 ? ` (${lineMarginPct.toFixed(1)}%)` : ''}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Tax & Discount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#3E200F] mb-1">
                  URA EFRIS VAT Category
                </label>
                <AddableSelect
                  value={vatMode}
                  onChange={(val) => setVatMode(val as PosVatMode)}
                  options={POS_VAT_MODES.map((m) => ({ value: m.value, label: m.label }))}
                  listKey="pos_vat_modes"
                  addPlaceholder="New VAT category..."
                  addTitle="Add new VAT category"
                  maxLength={40}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#3E200F] mb-1">
                  Discount ({currency}){!activeOperator.canDiscount ? ' · Restricted' : ''}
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

            {/* Order Totals */}
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-[#3E200F]">
                <span>Subtotal</span>
                <span className="font-mono">{formatAmountUG(cartSubtotal, currency)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span className="font-mono">−{formatAmountUG(discount, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#3E200F]">
                <span>VAT ({vatMode})</span>
                <span className="font-mono">{formatAmountUG(vatAmount, currency)}</span>
              </div>
              <div className="pt-2.5 mt-1 border-t border-slate-200 flex justify-between items-baseline">
                <span className="text-sm font-bold text-[#1C0E05]">Total Due</span>
                <span className="font-mono text-xl font-bold text-[#14532D]">
                  {formatAmountUG(totalDue, currency)}
                </span>
              </div>
              {cart.length > 0 && hasBalanceOwed && (
                <div className="pt-2 mt-1 space-y-1 text-xs border-t border-amber-200">
                  <div className="flex justify-between font-semibold text-emerald-800">
                    <span>Amount Paid Now</span>
                    <span className="font-mono">{formatAmountUG(cartTotalPaidNow, currency)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-amber-800">
                    <span>Total Cash Owed</span>
                    <span className="font-mono">{formatAmountUG(cartTotalBalanceDue, currency)}</span>
                  </div>
                </div>
              )}
              {cart.length > 0 && (
                <div className="pt-2 mt-1 border-t border-slate-200 space-y-1 text-[11px]">
                  <div className="flex justify-between text-[#633A1E]">
                    <span>Estimated Cost of Sales</span>
                    <span className="font-mono">{formatAmountUG(cartCostOfSales, currency)}</span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span className={cartGrossProfit < 0 ? 'text-rose-700' : 'text-emerald-700'}>
                      Estimated Gross Profit{taxableBase > 0 ? ` (${cartMarginPct.toFixed(1)}%)` : ''}
                    </span>
                    <span className={`font-mono ${cartGrossProfit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {cartGrossProfit >= 0 ? '+' : ''}
                      {formatAmountUG(cartGrossProfit, currency)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Payment Method */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-[#3E200F]">Payment Method</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {POS_PAYMENT_METHODS.map((pm) => {
                  const active = paymentMethod === pm.value;
                  return (
                    <button
                      key={pm.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPaymentMethod(pm.value)}
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#14532D] border-[#14532D] text-white'
                          : 'bg-white border-slate-200 text-[#2E170A] hover:border-[#166534] hover:bg-slate-50'
                      }`}
                    >
                      <span aria-hidden="true">{pm.emoji}</span>
                      <span>{pm.short}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Cash Received & Change */}
            {paymentMethod === 'Cash' && cartTotalPaidNow > 0.01 && (
              <div className="space-y-2.5 pt-1">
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
                      placeholder={String(Math.round(cartTotalPaidNow))}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div className="pb-1.5 text-right">
                    <div className="text-[11px] text-[#633A1E]">Change Due</div>
                    <div className="font-mono text-base font-bold text-[#1C0E05] tabular-nums">
                      {formatAmountUG(changeDue, currency)}
                    </div>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] text-[#633A1E]">Quick amounts</div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick cash received amounts">
                    {quickCashAmounts.map((amt) => {
                      const roundedAmt = Math.round(amt);
                      const isSelected =
                        tenderedInput.trim() !== '' &&
                        Number.isFinite(Number(tenderedInput)) &&
                        Math.round(Number(tenderedInput)) === roundedAmt;
                      const isExact = cartTotalPaidNow > 0 && roundedAmt === Math.round(cartTotalPaidNow);
                      return (
                        <button
                          key={roundedAmt}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            setTenderedInput(String(roundedAmt));
                            setErrorMsg(null);
                          }}
                          className={`px-3 py-1.5 rounded-md border font-mono text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                            isSelected
                              ? 'bg-[#14532D] border-[#14532D] text-white'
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

            {/* Mobile Money Phone */}
            {(paymentMethod === 'MTN MoMo' || paymentMethod === 'Airtel Money') && (
              <div className="space-y-1.5 pt-1">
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
                  <div className="text-[11px] text-[#633A1E]">
                    Detected network: <strong className="text-[#1C0E05]">{detectedNetwork}</strong>
                  </div>
                )}
              </div>
            )}

            {paymentMethod === 'Bank Transfer' && (
              <div className="pt-1">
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

            {(paymentMethod === 'Credit' || hasBalanceOwed) && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 space-y-2.5">
                <div className="text-xs font-semibold text-amber-900">
                  📒 Linked to Credit &amp; Debtors · {formatAmountUG(cartTotalBalanceDue, currency)} unpaid
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#3E200F] mb-1">
                      Customer Phone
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
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  Unpaid balance of <strong>{formatAmountUG(cartTotalBalanceDue, currency)}</strong> is recorded under <strong>Credit &amp; Debtors</strong>. Only <strong>{formatAmountUG(cartTotalPaidNow, currency)}</strong> posts to cash or mobile money now.
                </p>
              </div>
            )}

            {/* EFRIS Option */}
            <label className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs text-[#2E170A] cursor-pointer">
              <span>
                🧾 Issue URA EFRIS fiscal invoice &amp; QR code (sandbox)
              </span>
              <input
                type="checkbox"
                checked={autoFiscalize}
                disabled={!activeOperator.canFiscalize}
                onChange={(e) => setAutoFiscalize(e.target.checked)}
                className="w-4 h-4 accent-[#166534] shrink-0"
              />
            </label>

            {/* Primary Checkout Action */}
            <button
              type="button"
              disabled={processing || cart.length === 0}
              onClick={handleCheckoutClick}
              className="w-full py-3 px-4 rounded-lg bg-[#14532D] hover:bg-[#166534] disabled:opacity-50 text-white text-sm font-bold tracking-tight transition-colors cursor-pointer"
            >
              {processing
                ? 'Processing Sale...'
                : (paymentMethod === 'MTN MoMo' || paymentMethod === 'Airtel Money') && cartTotalPaidNow > 0.01
                ? hasBalanceOwed
                  ? `${paymentMethod === 'MTN MoMo' ? '📱' : '📲'} Request ${paymentMethod} (${formatAmountUG(cartTotalPaidNow, currency)} paid · ${formatAmountUG(cartTotalBalanceDue, currency)} owed)`
                  : `${paymentMethod === 'MTN MoMo' ? '📱' : '📲'} Request ${paymentMethod} · ${formatAmountUG(cartTotalPaidNow, currency)}`
                : paymentMethod === 'Credit' || cartTotalPaidNow <= 0.01
                ? `📒 Save Credit Sale · ${formatAmountUG(cartTotalBalanceDue, currency)}`
                : hasBalanceOwed
                ? `✅ Save Sale (${formatAmountUG(cartTotalPaidNow, currency)} paid · ${formatAmountUG(cartTotalBalanceDue, currency)} owed)`
                : `✅ Complete Sale & Issue Receipt · ${formatAmountUG(totalDue, currency)}`}
            </button>
          </div>
        </section>
      </div>

      {/* Mobile Money USSD Push Modal (Sandbox) */}
      {momoModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !processing && setMomoModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`px-5 py-3.5 flex items-center justify-between text-white ${
                paymentMethod === 'MTN MoMo' ? 'bg-amber-600' : 'bg-rose-700'
              }`}
            >
              <div className="text-sm font-bold">
                {paymentMethod === 'MTN MoMo' ? '📱 MTN MoMo Payment Request' : '📲 Airtel Money Payment Request'}
              </div>
              <button
                type="button"
                onClick={() => setMomoModalOpen(false)}
                aria-label="Close payment request dialog"
                className="p-1 rounded-md hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 text-center">
                <div className="text-xs text-[#633A1E]">Amount to collect</div>
                <div className="font-mono text-2xl font-bold text-[#1C0E05] tabular-nums mt-0.5">
                  {formatAmountUG(cartTotalPaidNow, currency)}
                </div>
                <div className="text-[11px] font-mono text-[#633A1E] mt-1">
                  Reference: {paymentRef} · Sandbox Simulation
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
                    In sandbox mode, this simulates a USSD PIN push ({paymentMethod === 'MTN MoMo' ? '*165*3#' : '*185*9#'}) and confirms the transaction reference so you can verify receipts and wallet balances.
                  </p>
                  <button
                    type="button"
                    onClick={handleSendMomoPush}
                    className="w-full py-2.5 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Send Payment Prompt
                  </button>
                </div>
              )}

              {momoStep === 'sending' && (
                <div className="py-6 text-center space-y-2">
                  <div className="text-3xl" aria-hidden="true">⏳</div>
                  <div className="text-sm font-semibold text-[#1C0E05]">
                    Waiting for PIN confirmation on {momoPhone}...
                  </div>
                  <div className="text-xs text-[#633A1E]">
                    Checking {paymentMethod} gateway (sandbox)
                  </div>
                </div>
              )}

              {momoStep === 'confirmed' && (
                <div className="space-y-4">
                  <div className="flex flex-col items-center text-center gap-1.5 py-2">
                    <CheckCircle2 className="w-10 h-10 text-emerald-600" />
                    <div className="text-sm font-bold text-[#1C0E05]">
                      Payment Confirmed (Sandbox)
                    </div>
                    <div className="text-xs text-[#633A1E] font-mono">
                      {momoPhone} · Reference {paymentRef}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => void executeFinalizeSale(paymentRef)}
                    className="w-full py-2.5 rounded-lg bg-[#14532D] hover:bg-[#166534] disabled:opacity-60 text-white text-sm font-bold transition-colors cursor-pointer"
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

      <BarcodeScannerModal
        open={scannerModalOpen}
        onClose={() => setScannerModalOpen(false)}
        inventory={inventory}
        stockLeftById={stockLeftById}
        cart={cart}
        currency={currency}
        canManageStock={activeOperator.canManageStock ?? true}
        onAddToCart={addToCart}
        onUpdateCartQty={updateCartQty}
        onGoToRestock={onGoToRestock}
        onSearchCatalog={(query) => {
          setSearchTerm(query);
          setCategoryFilter('All');
        }}
        onLinkBarcodeToItem={onLinkBarcodeToItem}
      />
    </div>
  );
};
