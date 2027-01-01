import { useCallback, useEffect, useMemo, useState } from 'react';

export type CustomOptionListKey =
  | 'sale_categories'
  | 'sale_payment_methods'
  | 'sale_statuses'
  | 'sale_customers'
  | 'sale_items'
  | 'expense_categories'
  | 'expense_payment_methods'
  | 'expense_statuses'
  | 'inventory_categories'
  | 'produce_units'
  | 'purchase_payment_methods'
  | 'purchase_statuses'
  | 'suppliers'
  | 'customer_segments'
  | 'customer_statuses'
  | 'supplier_statuses'
  | 'staff_departments'
  | 'pay_frequencies'
  | 'staff_statuses'
  | 'operating_statuses'
  | 'currencies'
  | 'pos_vat_modes'
  | 'pos_accounts'
  | 'pos_entry_types'
  | 'online_order_channels'
  | 'online_order_statuses'
  | 'online_payment_statuses'
  | 'online_payment_methods'
  | 'marketing_sources';

const STORAGE_KEY = 'ledgersheet:custom-options:v1';
const CHANGE_EVENT = 'ledgersheet:custom-options-changed';

type OptionsStore = Partial<Record<CustomOptionListKey, string[]>>;

function readStore(): OptionsStore {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as OptionsStore;
  } catch {
    return {};
  }
}

function writeStore(store: OptionsStore): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function getCustomOptions(listKey: CustomOptionListKey): string[] {
  const store = readStore();
  const list = store[listKey];
  if (!Array.isArray(list)) return [];
  return list.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

export function addCustomOption(
  listKey: CustomOptionListKey,
  rawValue: string,
  maxLength = 60,
  transform?: (raw: string) => string
): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;
  const formatted = (transform ? transform(trimmed) : trimmed).slice(0, maxLength).trim();
  if (!formatted) return null;

  const store = readStore();
  const current = Array.isArray(store[listKey]) ? store[listKey]! : [];
  const existing = current.find((item) => item.toLowerCase() === formatted.toLowerCase());
  if (existing) {
    return existing;
  }
  store[listKey] = [...current, formatted];
  writeStore(store);
  return formatted;
}

export function mergeWithCustomOptions(
  baseOptions: readonly string[],
  customOptions: readonly string[]
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const opt of [...baseOptions, ...customOptions]) {
    const clean = opt.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

export function useCustomOptions(
  listKey: CustomOptionListKey,
  baseOptions: readonly string[] = []
): {
  customOptions: string[];
  options: string[];
  addOption: (rawValue: string, maxLength?: number, transform?: (raw: string) => string) => string | null;
} {
  const [customOptions, setCustomOptions] = useState<string[]>(() => getCustomOptions(listKey));

  useEffect(() => {
    const sync = () => setCustomOptions(getCustomOptions(listKey));
    sync();
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [listKey]);

  const addOption = useCallback(
    (rawValue: string, maxLength = 60, transform?: (raw: string) => string) => {
      const added = addCustomOption(listKey, rawValue, maxLength, transform);
      if (added) {
        setCustomOptions(getCustomOptions(listKey));
      }
      return added;
    },
    [listKey]
  );

  const options = useMemo(
    () => mergeWithCustomOptions(baseOptions, customOptions),
    [baseOptions, customOptions]
  );

  return { customOptions, options, addOption };
}
