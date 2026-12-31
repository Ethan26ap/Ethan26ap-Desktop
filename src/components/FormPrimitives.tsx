import React from 'react';

interface FieldProps {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}

export const FormField: React.FC<FieldProps> = ({ label, required, hint, children, className = '' }) => (
  <label className={`block space-y-1.5 ${className}`}>
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-medium text-[#4A2511]">
        {label}
        {required && <span className="text-red-600 ml-0.5">*</span>}
      </span>
      {hint && <span className="text-[11px] text-[#633A1E]">{hint}</span>}
    </div>
    {children}
  </label>
);

export const inputClass =
  'w-full h-10 px-3 rounded-lg bg-white border border-orange-200/80 text-sm text-[#23140A] placeholder:text-[#734729] focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600 transition-colors';

export const selectClass =
  'w-full h-10 px-3 rounded-lg bg-white border border-orange-200/80 text-sm text-[#23140A] focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600 transition-colors';

export const textareaClass =
  'w-full px-3 py-2 rounded-lg bg-white border border-orange-200/80 text-sm text-[#23140A] placeholder:text-[#734729] focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600 transition-colors resize-none';

export const StatusText: React.FC<{ status: string }> = ({ status }) => {
  const positive = ['Paid', 'In Stock', 'Active', 'Open', 'Received'];
  const warn = ['Pending', 'Low Stock', 'Scheduled', 'On Leave', 'Lead', 'By Appointment', 'Seasonal', 'Ordered'];
  const tone = positive.includes(status)
    ? 'text-emerald-700'
    : warn.includes(status)
      ? 'text-amber-700'
      : 'text-red-700';
  return <span className={`text-xs font-semibold whitespace-nowrap ${tone}`}>{status}</span>;
};

interface SheetHeaderProps {
  title: string;
  description: string;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  secondaryAction?: React.ReactNode;
}

export const SheetHeader: React.FC<SheetHeaderProps> = ({
  title,
  description,
  primaryActionLabel,
  onPrimaryAction,
  secondaryAction,
}) => (
  <div className="v22-glass-bar flex flex-col sm:flex-row sm:items-end justify-between gap-4 px-6 py-5 rounded-2xl">
    <div>
      <h1 className="font-display text-2xl font-bold text-[#23140A] tracking-tight">{title}</h1>
      <p className="text-sm text-[#432210] mt-1">{description}</p>
    </div>
    <div className="flex items-center gap-2.5 shrink-0">
      {secondaryAction}
      {primaryActionLabel && onPrimaryAction && (
        <button
          type="button"
          onClick={onPrimaryAction}
          className="v32-btn-primary px-4 py-2.5 rounded-xl text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          {primaryActionLabel}
        </button>
      )}
    </div>
  </div>
);
