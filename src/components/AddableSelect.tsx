import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';
import {
  type CustomOptionListKey,
  useCustomOptions,
} from '../lib/customOptions';
import { inputClass } from './FormPrimitives';

export interface SelectOptionItem {
  value: string;
  label: string;
  disabled?: boolean;
}

interface AddableSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<string | SelectOptionItem>;
  listKey?: CustomOptionListKey;
  onAddCustom?: (value: string) => void;
  placeholderOption?: string;
  addPlaceholder?: string;
  addTitle?: string;
  maxLength?: number;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  ariaLabel?: string;
  className?: string;
  selectClassName?: string;
  trailingOptions?: ReadonlyArray<SelectOptionItem>;
  transformValue?: (raw: string) => string;
  allowCreate?: boolean;
}

export const AddableSelect: React.FC<AddableSelectProps> = ({
  value,
  onChange,
  options,
  listKey,
  onAddCustom,
  placeholderOption,
  addPlaceholder = 'Type or select...',
  addTitle = 'Add new option',
  maxLength = 60,
  required = false,
  disabled = false,
  id,
  ariaLabel,
  className = '',
  selectClassName = inputClass,
  trailingOptions,
  transformValue,
  allowCreate = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipBlurCommitRef = useRef(false);

  const [isOpen, setIsOpen] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  // Always call hook unconditionally; when listKey is absent, fallback key is never written.
  const { customOptions, addOption } = useCustomOptions(
    listKey ?? 'sale_categories',
    []
  );
  const activeCustomOptions = useMemo(
    () => (listKey ? customOptions : []),
    [listKey, customOptions]
  );

  const normalizedOptions = useMemo<SelectOptionItem[]>(() => {
    const items: SelectOptionItem[] = [];
    const seen = new Set<string>();

    const pushItem = (entry: string | SelectOptionItem) => {
      const obj =
        typeof entry === 'string'
          ? { value: entry, label: entry }
          : entry;
      const key = obj.value.trim().toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      items.push(obj);
    };

    for (const opt of options) {
      pushItem(opt);
    }

    // Custom added options appear cleanly after built-in options (including after "Other")
    for (const custom of activeCustomOptions) {
      pushItem(custom);
    }

    // Ensure currently selected value stays visible even if it came from an older/imported record
    if (value && value.trim().length > 0 && !seen.has(value.trim().toLowerCase())) {
      const inTrailing = trailingOptions?.some((t) => t.value === value);
      if (!inTrailing) {
        pushItem(value);
      }
    }

    if (trailingOptions) {
      for (const opt of trailingOptions) {
        pushItem(opt);
      }
    }

    return items;
  }, [options, activeCustomOptions, value, trailingOptions]);

  const selectedLabel = useMemo(() => {
    if (!value) return '';
    const found = normalizedOptions.find((o) => o.value === value);
    return found ? found.label : value;
  }, [value, normalizedOptions]);

  const filteredOptions = useMemo(() => {
    const q = isTyping ? query.trim().toLowerCase() : '';
    if (!q) return normalizedOptions;
    return normalizedOptions.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q)
    );
  }, [normalizedOptions, isTyping, query]);

  const trimmedTyped = isTyping ? query.trim() : '';
  const hasExactMatch = useMemo(() => {
    if (!trimmedTyped) return true;
    const lower = trimmedTyped.toLowerCase();
    return normalizedOptions.some(
      (o) =>
        o.value.trim().toLowerCase() === lower ||
        o.label.trim().toLowerCase() === lower
    );
  }, [normalizedOptions, trimmedTyped]);

  const canAddTyped = allowCreate && trimmedTyped.length > 0 && !hasExactMatch;
  const totalSelectableCount = filteredOptions.length + (canAddTyped ? 1 : 0);

  useEffect(() => {
    if (!isOpen) return;
    setHighlightedIndex((prev) => {
      if (totalSelectableCount <= 0) return 0;
      return Math.min(prev, totalSelectableCount - 1);
    });
  }, [isOpen, totalSelectableCount]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setIsTyping(false);
        setQuery('');
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [isOpen]);

  const selectExisting = useCallback(
    (item: SelectOptionItem) => {
      if (item.disabled) return;
      skipBlurCommitRef.current = true;
      onChange(item.value);
      setIsOpen(false);
      setIsTyping(false);
      setQuery('');
      window.setTimeout(() => {
        skipBlurCommitRef.current = false;
      }, 0);
    },
    [onChange]
  );

  const commitNewValue = useCallback(
    (rawInput: string, persist = true) => {
      const raw = rawInput.trim();
      if (!raw) return;
      const formatted = (transformValue ? transformValue(raw) : raw)
        .slice(0, maxLength)
        .trim();
      if (!formatted) return;

      const existing = normalizedOptions.find(
        (o) =>
          o.value.trim().toLowerCase() === formatted.toLowerCase() ||
          o.label.trim().toLowerCase() === formatted.toLowerCase()
      );
      if (existing) {
        selectExisting(existing);
        return;
      }

      if (!allowCreate) return;

      skipBlurCommitRef.current = true;
      let finalValue = formatted;
      if (persist && listKey) {
        finalValue = addOption(formatted, maxLength, transformValue) ?? formatted;
      }
      if (onAddCustom) {
        onAddCustom(finalValue);
      } else {
        onChange(finalValue);
      }
      setIsOpen(false);
      setIsTyping(false);
      setQuery('');
      window.setTimeout(() => {
        skipBlurCommitRef.current = false;
      }, 0);
    },
    [
      transformValue,
      maxLength,
      normalizedOptions,
      allowCreate,
      listKey,
      addOption,
      onAddCustom,
      onChange,
      selectExisting,
    ]
  );

  const handleInputFocus = () => {
    if (disabled) return;
    setIsOpen(true);
    setHighlightedIndex(0);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setQuery(next);
    setIsTyping(true);
    setIsOpen(true);
    setHighlightedIndex(0);
    if (next === '' && placeholderOption !== undefined) {
      onChange('');
    }
  };

  const handleInputBlur = () => {
    if (skipBlurCommitRef.current) {
      skipBlurCommitRef.current = false;
      return;
    }
    if (isTyping) {
      const raw = query.trim();
      if (raw) {
        const match = normalizedOptions.find(
          (o) =>
            o.value.trim().toLowerCase() === raw.toLowerCase() ||
            o.label.trim().toLowerCase() === raw.toLowerCase()
        );
        if (match) {
          onChange(match.value);
        } else if (allowCreate) {
          // Immediately commit typed custom entry when user clicks straight to another button/field
          const formatted = (transformValue ? transformValue(raw) : raw)
            .slice(0, maxLength)
            .trim();
          if (formatted) {
            const finalValue = listKey
              ? addOption(formatted, maxLength, transformValue) ?? formatted
              : formatted;
            if (onAddCustom) {
              onAddCustom(finalValue);
            } else {
              onChange(finalValue);
            }
          }
        }
      }
    }
    setIsOpen(false);
    setIsTyping(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(0);
      } else if (totalSelectableCount > 0) {
        setHighlightedIndex((i) => (i + 1) % totalSelectableCount);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(Math.max(0, totalSelectableCount - 1));
      } else if (totalSelectableCount > 0) {
        setHighlightedIndex((i) => (i - 1 + totalSelectableCount) % totalSelectableCount);
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (isOpen && highlightedIndex < filteredOptions.length && filteredOptions[highlightedIndex]) {
        selectExisting(filteredOptions[highlightedIndex]);
        inputRef.current?.blur();
        return;
      }
      if (canAddTyped) {
        commitNewValue(query, true);
        inputRef.current?.blur();
        return;
      }
      setIsOpen(false);
      setIsTyping(false);
      setQuery('');
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      skipBlurCommitRef.current = true;
      setIsOpen(false);
      setIsTyping(false);
      setQuery('');
      inputRef.current?.blur();
      window.setTimeout(() => {
        skipBlurCommitRef.current = false;
      }, 0);
    }
  };

  const handlePlusClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled || !allowCreate) return;
    if (isTyping && query.trim()) {
      commitNewValue(query, true);
      inputRef.current?.blur();
      return;
    }
    setIsTyping(true);
    setQuery('');
    setIsOpen(true);
    setHighlightedIndex(0);
    inputRef.current?.focus();
  };

  const handleToggleOpen = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    if (isOpen && !isTyping) {
      setIsOpen(false);
    } else {
      setIsOpen(true);
      setIsTyping(false);
      setQuery('');
      setHighlightedIndex(0);
      inputRef.current?.focus();
    }
  };

  const handleClearTyped = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setQuery('');
    setIsTyping(true);
    setIsOpen(true);
    setHighlightedIndex(0);
    inputRef.current?.focus();
  };

  const displayedInputValue = isTyping ? query : selectedLabel;
  const inputPlaceholder = placeholderOption ?? addPlaceholder;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1 min-w-0">
          <input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            aria-expanded={isOpen}
            aria-autocomplete="list"
            aria-label={ariaLabel || placeholderOption || addPlaceholder}
            autoComplete="off"
            required={required && !value}
            disabled={disabled}
            maxLength={maxLength}
            value={displayedInputValue}
            placeholder={inputPlaceholder}
            onFocus={handleInputFocus}
            onChange={handleInputChange}
            onBlur={handleInputBlur}
            onKeyDown={handleKeyDown}
            className={`${selectClassName} pr-12 truncate ${
              disabled ? 'opacity-60 cursor-not-allowed bg-slate-50' : ''
            }`}
          />

          <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
            {!disabled && isTyping && query.length > 0 && (
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={handleClearTyped}
                aria-label="Clear typed text"
                title="Clear"
                className="p-1 rounded text-[#633A1E] hover:text-[#1C0E05] hover:bg-orange-50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              onMouseDown={handleToggleOpen}
              aria-label="Toggle dropdown options"
              className="p-1 rounded text-[#633A1E] hover:text-[#1C0E05] hover:bg-orange-50 cursor-pointer disabled:opacity-50"
            >
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-100 ${
                  isOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>
        </div>

        {!disabled && allowCreate && (
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={handlePlusClick}
            title={isTyping && query.trim() ? `Add "${query.trim()}"` : addTitle}
            aria-label={isTyping && query.trim() ? `Add "${query.trim()}"` : addTitle}
            className={`h-10 w-10 shrink-0 rounded-lg border flex items-center justify-center transition-colors duration-75 cursor-pointer ${
              isTyping && query.trim()
                ? 'border-[#0F766E] bg-[#0F766E] text-white hover:bg-[#115E59]'
                : 'border-orange-200/80 bg-white hover:bg-orange-50 text-[#4A2511] hover:border-orange-400'
            }`}
          >
            {isTyping && query.trim() ? (
              <Check className="w-4 h-4" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {isOpen && !disabled && (
        <div
          role="listbox"
          aria-label={ariaLabel || placeholderOption || 'Options'}
          className="absolute left-0 right-0 z-50 mt-1 max-h-60 overflow-y-auto rounded-lg border border-orange-200 bg-white shadow-lg py-1"
        >
          {canAddTyped && (
            <button
              type="button"
              role="option"
              aria-selected={highlightedIndex === filteredOptions.length}
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                commitNewValue(query, true);
                inputRef.current?.blur();
              }}
              className="w-full px-3 py-2 text-left text-xs font-semibold text-[#0F766E] bg-teal-50/70 hover:bg-teal-100 flex items-center gap-2 border-b border-teal-100 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Add &ldquo;{trimmedTyped}&rdquo;</span>
            </button>
          )}

          {placeholderOption !== undefined && !isTyping && (
            <button
              type="button"
              role="option"
              aria-selected={value === ''}
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                selectExisting({ value: '', label: placeholderOption });
                inputRef.current?.blur();
              }}
              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                value === ''
                  ? 'bg-orange-50 text-[#23140A] font-semibold'
                  : 'text-[#633A1E] hover:bg-orange-50/60'
              }`}
            >
              <span className="truncate">{placeholderOption}</span>
              {value === '' && <Check className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />}
            </button>
          )}

          {filteredOptions.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightedIndex;
            return (
              <button
                key={`${opt.value}-${idx}`}
                type="button"
                role="option"
                disabled={opt.disabled}
                aria-selected={isSelected}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  selectExisting(opt);
                  inputRef.current?.blur();
                }}
                onMouseEnter={() => setHighlightedIndex(idx)}
                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors duration-75 ${
                  opt.disabled
                    ? 'opacity-45 cursor-not-allowed text-slate-400'
                    : isSelected
                    ? 'bg-emerald-50 text-[#14532D] font-semibold cursor-pointer'
                    : isHighlighted
                    ? 'bg-orange-50 text-[#1C0E05] cursor-pointer'
                    : 'text-[#23140A] hover:bg-orange-50/60 cursor-pointer'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#14532D] shrink-0" />}
              </button>
            );
          })}

          {filteredOptions.length === 0 && !canAddTyped && (
            <div className="px-3 py-2.5 text-xs text-[#633A1E]">
              {allowCreate
                ? 'Type a new entry above to add it.'
                : 'No matching items found.'}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
