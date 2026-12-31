import type { BusinessProfile } from '../types/workbook';

export interface LoginBusinessBranding {
  businessName: string;
  location: string;
  phone: string;
  tagline: string;
  welcomeMessage: string;
}

export const BRAND_LOGO_SRC = '/src/assets/images/ethan_maize_logo_1798469788027.jpg';

export const DEFAULT_BUSINESS_NAME = 'Ethan Grain & Produce Store';
export const DEFAULT_LOCATION = 'Kisenyi Market, Kampala, Uganda';
export const DEFAULT_PHONE = '0700 000 000';
export const DEFAULT_TAGLINE = 'Grain & Produce Retail Management System';
export const DEFAULT_WELCOME_MESSAGE =
  'Please enter your username and password to access the shop workbook and Excel sheets.';

export function getTimeGreeting(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function formatFullDate(date: Date = new Date()): string {
  return date.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatLocationFromProfile(profile: BusinessProfile | null): string {
  if (!profile) return DEFAULT_LOCATION;
  const parts = [profile.streetAddress, profile.city, profile.country]
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean);
  if (parts.length === 0) return DEFAULT_LOCATION;
  const cityCountry = [profile.city, profile.country]
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean)
    .join(', ');
  if (profile.streetAddress?.trim() && cityCountry) {
    return `${profile.streetAddress.trim()}, ${cityCountry}`;
  }
  return cityCountry || parts[0];
}
