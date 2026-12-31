import React, { useMemo, useState } from 'react';
import type { SupplierOption } from '../lib/formatters';
import { LIMITS } from '../lib/validation';
import { inputClass, selectClass } from './FormPrimitives';

const NEW_SUPPLIER_SENTINEL = '__NEW_SUPPLIER__';

interface SupplierSelectFieldProps {
  value: string;
  onChange: (value: string) => void;
  options: SupplierOption[];
  required?: boolean;
  placeholder?: string;
}

export const SupplierSelectField: React.FC<SupplierSelectFieldProps> = ({
  value,
  onChange,
  options,
  required = false,
  placeholder = 'e.g. Kasese Farmers Co-op',
}) => {
  const [customMode, setCustomMode] = useState(false);

  const matchedOption = useMemo(() => {
    const clean = value.trim().toLowerCase();
    if (!clean) return undefined;
    return options.find((opt) => opt.name.trim().toLowerCase() === clean);
  }, [options, value]);

  const isCustomActive = customMode || (value.trim().length > 0 && !matchedOption);

  const selectValue = isCustomActive
    ? NEW_SUPPLIER_SENTINEL
    : matchedOption
      ? matchedOption.name
      : '';

  return (
    <div className="space-y-2">
      <select
        required={required && !isCustomActive}
        value={selectValue}
        onChange={(e) => {
          const next = e.target.value;
          if (next === NEW_SUPPLIER_SENTINEL) {
            setCustomMode(true);
            if (matchedOption) onChange('');
          } else {
            setCustomMode(false);
            onChange(next);
          }
        }}
        className={selectClass}
      >
        <option value="">
          {required ? 'Select most-used supplier...' : 'None / Select supplier...'}
        </option>
        {options.map((opt) => (
          <option key={opt.name.toLowerCase()} value={opt.name}>
            {opt.name}
            {opt.count > 0 ? ` (${opt.count}× used)` : opt.inDirectory ? ' (directory)' : ''}
          </option>
        ))}
        <option value={NEW_SUPPLIER_SENTINEL}>+ Type new supplier (auto-adds to Suppliers)...</option>
      </select>

      {isCustomActive && (
        <input
          type="text"
          required={required}
          maxLength={LIMITS.name}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={inputClass}
          autoFocus={customMode && !value}
        />
      )}
    </div>
  );
};
