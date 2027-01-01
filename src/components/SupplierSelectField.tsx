import React, { useMemo } from 'react';
import type { SupplierOption } from '../lib/formatters';
import { LIMITS } from '../lib/validation';
import { AddableSelect } from './AddableSelect';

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
  const selectOptions = useMemo(
    () =>
      options.map((opt) => ({
        value: opt.name,
        label: `${opt.name}${opt.count > 0 ? ` (${opt.count}× used)` : opt.inDirectory ? ' (directory)' : ''}`,
      })),
    [options]
  );

  return (
    <AddableSelect
      value={value}
      onChange={onChange}
      options={selectOptions}
      listKey="suppliers"
      placeholderOption={
        required ? 'Select most-used supplier...' : 'None / Select supplier...'
      }
      addPlaceholder={placeholder}
      addTitle="Add new supplier"
      maxLength={LIMITS.name}
      required={required}
    />
  );
};
