import React, { useEffect, useState } from 'react';
import { Check, Download, Eye, KeyRound, Save } from 'lucide-react';
import { buildDefaultProfile } from '../lib/sampleData';
import { CURRENCIES, LIMITS, OPERATING_STATUSES } from '../lib/validation';
import type { BusinessProfile, CurrencyCode, OperatingStatus } from '../types/workbook';
import { AddableSelect } from './AddableSelect';
import { FormField, inputClass, SheetHeader, textareaClass } from './FormPrimitives';

interface BusinessProfileSheetProps {
  ownerId: string;
  profile: BusinessProfile | null;
  welcomeMessage: string;
  onChangeWelcomeMessage: (msg: string) => void;
  onOpenChangePassword: () => void;
  onPreviewFormImage?: () => void;
  onDownloadFormBuilder?: () => void;
  onSave: (input: Partial<BusinessProfile>) => Promise<void>;
}

export const BusinessProfileSheet: React.FC<BusinessProfileSheetProps> = ({
  ownerId,
  profile,
  welcomeMessage,
  onChangeWelcomeMessage,
  onOpenChangePassword,
  onPreviewFormImage,
  onDownloadFormBuilder,
  onSave,
}) => {
  const [form, setForm] = useState<BusinessProfile>(() => profile || buildDefaultProfile(ownerId));
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (profile) {
      setForm(profile);
    }
  }, [profile]);

  const set = <K extends keyof BusinessProfile>(key: K, value: BusinessProfile[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (savedNotice) setSavedNotice(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.businessName.trim()) return;
    setSaving(true);
    try {
      await onSave(form);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <SheetHeader
        title="Business Profile & Details"
        description="Update your legal name, location, registration numbers, contact details, and invoice terms. Changes update the Dashboard and sidebar immediately."
      />

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Identity & Registration */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-bold text-[#1C0E05] mb-4">
            01. Identity &amp; Registration
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <FormField label="Business Legal Name" required className="lg:col-span-2">
              <input
                type="text"
                required
                maxLength={LIMITS.businessName}
                value={form.businessName}
                onChange={(e) => set('businessName', e.target.value)}
                placeholder="e.g. Meridian Supply & Trading Co."
                className={inputClass}
              />
            </FormField>
            <FormField label="Trading / Short Name">
              <input
                type="text"
                maxLength={LIMITS.tradingName}
                value={form.tradingName}
                onChange={(e) => set('tradingName', e.target.value)}
                placeholder="e.g. Meridian Supply"
                className={inputClass}
              />
            </FormField>
            <FormField label="Tagline or Core Offering" className="md:col-span-2 lg:col-span-3">
              <input
                type="text"
                maxLength={LIMITS.tagline}
                value={form.tagline}
                onChange={(e) => set('tagline', e.target.value)}
                placeholder="e.g. Commercial Equipment, Parts & Managed Distribution"
                className={inputClass}
              />
            </FormField>
            <FormField label="Industry / Sector">
              <input
                type="text"
                maxLength={LIMITS.industry}
                value={form.industry}
                onChange={(e) => set('industry', e.target.value)}
                placeholder="e.g. Wholesale & Distribution"
                className={inputClass}
              />
            </FormField>
            <FormField label="Entity Type">
              <input
                type="text"
                maxLength={LIMITS.businessType}
                value={form.businessType}
                onChange={(e) => set('businessType', e.target.value)}
                placeholder="e.g. Private Limited Company"
                className={inputClass}
              />
            </FormField>
            <FormField label="Operating Status">
              <AddableSelect
                value={form.operatingStatus}
                onChange={(val) => set('operatingStatus', val as OperatingStatus)}
                options={OPERATING_STATUSES}
                listKey="operating_statuses"
                addPlaceholder="New operating status..."
                addTitle="Add new operating status"
                maxLength={40}
              />
            </FormField>
            <FormField label="Registration / License No.">
              <input
                type="text"
                maxLength={LIMITS.registrationNumber}
                value={form.registrationNumber}
                onChange={(e) => set('registrationNumber', e.target.value)}
                placeholder="e.g. REG-2021-88412"
                className={`${inputClass} font-mono`}
              />
            </FormField>
            <FormField label="Tax / VAT / EIN ID">
              <input
                type="text"
                maxLength={LIMITS.taxId}
                value={form.taxId}
                onChange={(e) => set('taxId', e.target.value)}
                placeholder="e.g. TAX-94-3829104"
                className={`${inputClass} font-mono`}
              />
            </FormField>
            <FormField label="Founded Year">
              <input
                type="text"
                maxLength={LIMITS.foundedYear}
                value={form.foundedYear}
                onChange={(e) => set('foundedYear', e.target.value)}
                placeholder="e.g. 2021"
                className={`${inputClass} font-mono`}
              />
            </FormField>
          </div>
        </section>

        {/* Location & Address */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-bold text-[#1C0E05] mb-4">
            02. Location &amp; Address
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <FormField label="Street Address & Suite" className="md:col-span-2 lg:col-span-4">
              <input
                type="text"
                maxLength={LIMITS.streetAddress}
                value={form.streetAddress}
                onChange={(e) => set('streetAddress', e.target.value)}
                placeholder="e.g. 480 Harborview Boulevard, Suite 210"
                className={inputClass}
              />
            </FormField>
            <FormField label="City / Town">
              <input
                type="text"
                maxLength={LIMITS.city}
                value={form.city}
                onChange={(e) => set('city', e.target.value)}
                placeholder="e.g. Seattle"
                className={inputClass}
              />
            </FormField>
            <FormField label="State / County / Region">
              <input
                type="text"
                maxLength={LIMITS.stateRegion}
                value={form.stateRegion}
                onChange={(e) => set('stateRegion', e.target.value)}
                placeholder="e.g. WA"
                className={inputClass}
              />
            </FormField>
            <FormField label="Postal / ZIP Code">
              <input
                type="text"
                maxLength={LIMITS.postalCode}
                value={form.postalCode}
                onChange={(e) => set('postalCode', e.target.value)}
                placeholder="e.g. 98109"
                className={`${inputClass} font-mono`}
              />
            </FormField>
            <FormField label="Country">
              <input
                type="text"
                maxLength={LIMITS.country}
                value={form.country}
                onChange={(e) => set('country', e.target.value)}
                placeholder="e.g. United States"
                className={inputClass}
              />
            </FormField>
          </div>
        </section>

        {/* Contact & Financial Settings */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="font-display text-base font-bold text-[#1C0E05] mb-4">
            03. Contact, Operations &amp; Currency
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <FormField label="Owner / Managing Contact">
              <input
                type="text"
                maxLength={LIMITS.ownerName}
                value={form.ownerName}
                onChange={(e) => set('ownerName', e.target.value)}
                placeholder="e.g. Elena Brooks"
                className={inputClass}
              />
            </FormField>
            <FormField label="Business Phone">
              <input
                type="text"
                maxLength={LIMITS.phone}
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                placeholder="e.g. +1 (206) 555-0194"
                className={`${inputClass} font-mono`}
              />
            </FormField>
            <FormField label="Business Email">
              <input
                type="email"
                maxLength={LIMITS.email}
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
                placeholder="e.g. operations@yourbusiness.com"
                className={inputClass}
              />
            </FormField>
            <FormField label="Website">
              <input
                type="text"
                maxLength={LIMITS.website}
                value={form.website}
                onChange={(e) => set('website', e.target.value)}
                placeholder="e.g. www.yourbusiness.com"
                className={inputClass}
              />
            </FormField>
            <FormField label="Business Hours">
              <input
                type="text"
                maxLength={LIMITS.businessHours}
                value={form.businessHours}
                onChange={(e) => set('businessHours', e.target.value)}
                placeholder="e.g. Mon – Fri, 8:00 AM – 6:00 PM"
                className={inputClass}
              />
            </FormField>
            <FormField label="Reporting Currency" required>
              <AddableSelect
                value={form.currency}
                onChange={(val) => set('currency', val as CurrencyCode)}
                options={CURRENCIES}
                listKey="currencies"
                addPlaceholder="e.g. TZS, RWF, SSP"
                addTitle="Add new currency code"
                maxLength={12}
                transformValue={(raw) => raw.toUpperCase()}
                required
              />
            </FormField>
            <FormField
              label={`Initial Opening Cash (${form.currency})`}
              hint="Cash at start of business. Each day's closing Cash at Hand automatically carries forward as the next day's opening cash."
            >
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={form.openingCashBalance ?? 0}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  set('openingCashBalance', Number.isFinite(val) && val >= 0 ? val : 0);
                }}
                placeholder="0"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </FormField>
            <FormField
              label="Opening Cash Start Date"
              hint="Optional. If set, only cash activity on or after this date adds to the initial opening cash."
            >
              <input
                type="date"
                value={form.openingCashDate || ''}
                onChange={(e) => set('openingCashDate', e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </FormField>
            <FormField label="Bank / Payment Details" className="md:col-span-2 lg:col-span-3">
              <input
                type="text"
                maxLength={LIMITS.bankInfo}
                value={form.bankInfo}
                onChange={(e) => set('bankInfo', e.target.value)}
                placeholder="e.g. Pacific Commercial Bank · Acct ****4821 · Routing 125008547"
                className={inputClass}
              />
            </FormField>
            <FormField label="Standard Invoice Terms" className="md:col-span-2 lg:col-span-3">
              <textarea
                rows={2}
                maxLength={LIMITS.invoiceTerms}
                value={form.invoiceTerms}
                onChange={(e) => set('invoiceTerms', e.target.value)}
                placeholder="Payment due within 15 days of invoice date."
                className={textareaClass}
              />
            </FormField>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-100 flex items-center justify-between gap-4">
            <div className="text-sm">
              {savedNotice && (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                  <Check className="w-4 h-4" />
                  Business details saved and synced to dashboard.
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Business Details'}
            </button>
          </div>
        </section>
      </form>

      {/* Sign-In Screen & Account Security */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#1C0E05]">
              Sign-In Window &amp; Account Security
            </h2>
            <p className="text-xs text-[#4E2B16] mt-0.5">
              Your business name and location above automatically populate the branded sign-in and password windows.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenChangePassword}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            Change Password
          </button>
        </div>

        <FormField label="Sign-In Welcome Message">
          <textarea
            rows={2}
            maxLength={240}
            value={welcomeMessage}
            onChange={(e) => onChangeWelcomeMessage(e.target.value)}
            placeholder="Please enter your username and password to access the shop workbook and Excel sheets."
            className={textareaClass}
          />
        </FormField>

        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={onPreviewFormImage}
              title="Click to view full size in browser"
              className="shrink-0 rounded-lg overflow-hidden border border-slate-200 hover:border-[#166534] transition-colors cursor-pointer"
            >
              <img
                src="/assets/branded-login-userform.jpg"
                alt="Branded Login UserForm design reference"
                className="w-16 h-20 object-cover block"
              />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-[#1C0E05]">
                Branded Login UserForm Design Reference
              </div>
              <p className="text-xs text-[#4E2B16] mt-0.5 leading-relaxed">
                View directly in your browser or download this JPG reference to lay out{' '}
                <span className="font-mono">frmSignIn</span> with exact header, gold stripe, fields, and buttons.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onPreviewFormImage && (
              <button
                type="button"
                onClick={onPreviewFormImage}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#2E170A] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                View Image
              </button>
            )}
            <a
              href="/assets/branded-login-userform.jpg"
              download="branded-login-userform-design.jpg"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#166534]/30 bg-emerald-50 hover:bg-emerald-100 text-[#14532D] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download (.jpg)
            </a>
            {onDownloadFormBuilder && (
              <button
                type="button"
                onClick={onDownloadFormBuilder}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Form Builder (.bas)
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
