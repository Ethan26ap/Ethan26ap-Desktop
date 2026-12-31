import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Building2,
  Clock,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  MapPinned,
  Navigation,
  Pencil,
  Phone,
  RefreshCw,
  User,
} from 'lucide-react';
import type { BusinessProfile, CurrencyCode, WorkbookData } from '../types/workbook';

interface StoreLocatorSheetProps {
  data: WorkbookData;
  currency: CurrencyCode;
  onOpenBusinessProfile?: () => void;
}

interface GeocodedLocation {
  query: string;
  lat: number;
  lng: number;
  formattedAddress: string;
  placeId: string;
}

interface DerivedStoreInfo {
  businessName: string;
  tradingName: string;
  tagline: string;
  industry: string;
  businessType: string;
  operatingStatus: string;
  fullAddress: string;
  cityCountry: string;
  phone: string;
  email: string;
  website: string;
  websiteHref: string;
  hours: string;
  ownerName: string;
  hasAddress: boolean;
  missingFields: string[];
}

const MAP_ID = 'DEMO_MAP_ID';

function safeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return '';
  } catch {
    return '';
  }
}

function buildStoreInfoFromProfile(profile: BusinessProfile | null): DerivedStoreInfo {
  const businessName = profile?.businessName?.trim() || 'Your Business Store';
  const tradingName = profile?.tradingName?.trim() || '';
  const tagline = profile?.tagline?.trim() || '';
  const industry = profile?.industry?.trim() || '';
  const businessType = profile?.businessType?.trim() || '';
  const operatingStatus = profile?.operatingStatus || 'Open';

  const streetAddress = profile?.streetAddress?.trim() || '';
  const city = profile?.city?.trim() || '';
  const stateRegion = profile?.stateRegion?.trim() || '';
  const postalCode = profile?.postalCode?.trim() || '';
  const country = profile?.country?.trim() || '';

  const addressParts = [streetAddress, city, stateRegion, postalCode, country].filter(Boolean);
  const fullAddress = addressParts.join(', ');
  const cityCountry = [city, country].filter(Boolean).join(', ');

  const phone = profile?.phone?.trim() || '';
  const email = profile?.email?.trim() || '';
  const website = profile?.website?.trim() || '';
  const hours = profile?.businessHours?.trim() || '';
  const ownerName = profile?.ownerName?.trim() || '';

  const missingFields: string[] = [];
  if (!streetAddress) missingFields.push('Street Address');
  if (!city) missingFields.push('City');
  if (!country) missingFields.push('Country');
  if (!phone) missingFields.push('Phone');
  if (!hours) missingFields.push('Business Hours');

  return {
    businessName,
    tradingName,
    tagline,
    industry,
    businessType,
    operatingStatus,
    fullAddress,
    cityCountry,
    phone,
    email,
    website,
    websiteHref: safeExternalUrl(website),
    hours,
    ownerName,
    hasAddress: addressParts.length > 0,
    missingFields,
  };
}

function MapController({
  center,
  zoom,
}: {
  center: { lat: number; lng: number };
  zoom: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    map.panTo(center);
    map.setZoom(zoom);
  }, [map, center, zoom]);
  return null;
}

function statusBadgeClass(status: string): string {
  const low = status.toLowerCase();
  if (low.includes('open') || low.includes('active')) {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (low.includes('temporar') || low.includes('limited') || low.includes('busy')) {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export const StoreLocatorSheet: React.FC<StoreLocatorSheetProps> = ({
  data,
  onOpenBusinessProfile,
}) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  const profile = data.profile;

  const storeInfo = useMemo(() => buildStoreInfoFromProfile(profile), [profile]);

  const [geocoded, setGeocoded] = useState<GeocodedLocation | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [geocodeError, setGeocodeError] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(true);
  const [mapZoom, setMapZoom] = useState(15);

  const geocodeAddress = useCallback(async (addressQuery: string) => {
    const clean = addressQuery.trim();
    if (!clean) {
      setGeocoded(null);
      setGeocodeError(null);
      return;
    }

    setGeocoding(true);
    setGeocodeError(null);
    try {
      const res = await fetch(`/api/geocode?address=${encodeURIComponent(clean)}`);
      const payload = (await res.json().catch(() => ({}))) as {
        location?: { lat: number; lng: number };
        formattedAddress?: string;
        placeId?: string;
        error?: string;
      };

      if (!res.ok || !payload.location) {
        setGeocoded(null);
        setGeocodeError(
          payload.error || 'Unable to locate this address on the map. Check your Business Profile.'
        );
        return;
      }

      setGeocoded({
        query: clean,
        lat: payload.location.lat,
        lng: payload.location.lng,
        formattedAddress: payload.formattedAddress || clean,
        placeId: payload.placeId || '',
      });
      setInfoOpen(true);
      setMapZoom(16);
    } catch {
      setGeocoded(null);
      setGeocodeError('Unable to reach the geocoding service right now.');
    } finally {
      setGeocoding(false);
    }
  }, []);

  useEffect(() => {
    if (!apiKey || !storeInfo.hasAddress) {
      setGeocoded(null);
      setGeocodeError(null);
      return;
    }
    if (geocoded?.query === storeInfo.fullAddress) {
      return;
    }
    void geocodeAddress(storeInfo.fullAddress);
  }, [apiKey, storeInfo.hasAddress, storeInfo.fullAddress, geocoded?.query, geocodeAddress]);

  const activePlaceId = geocoded?.query === storeInfo.fullAddress ? geocoded.placeId : '';
  const activePosition =
    geocoded?.query === storeInfo.fullAddress
      ? { lat: geocoded.lat, lng: geocoded.lng }
      : null;

  const destinationLabel = [storeInfo.businessName, storeInfo.fullAddress]
    .filter(Boolean)
    .join(', ');

  const directionsUrl = storeInfo.hasAddress
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
        destinationLabel
      )}${activePlaceId ? `&destination_place_id=${encodeURIComponent(activePlaceId)}` : ''}`
    : '';

  const openInMapsUrl = storeInfo.hasAddress
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        destinationLabel
      )}${activePlaceId ? `&query_place_id=${encodeURIComponent(activePlaceId)}` : ''}`
    : '';

  return (
    <div className="space-y-6">
      <header className="v22-glass-bar px-6 py-4 rounded-2xl flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-[#23140A] flex items-center gap-2">
            <MapPinned className="w-5 h-5 text-emerald-700 shrink-0" />
            Store Locations &amp; Map
          </h2>
          <p className="text-xs text-[#633A1E] mt-0.5 truncate">
            Synced automatically from Business Profile — {storeInfo.businessName}
            {storeInfo.cityCountry ? ` · ${storeInfo.cityCountry}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {apiKey && storeInfo.hasAddress && (
            <button
              type="button"
              onClick={() => void geocodeAddress(storeInfo.fullAddress)}
              disabled={geocoding}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#23140A] cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${geocoding ? 'animate-spin' : ''}`} />
              Refresh Pin
            </button>
          )}
          {onOpenBusinessProfile && (
            <button
              type="button"
              onClick={onOpenBusinessProfile}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#184C35] hover:bg-[#123927] text-white text-xs font-semibold cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit Business Profile
            </button>
          )}
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Live Business Profile Store Card */}
        <section className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-display text-base font-bold text-[#1C0E05] leading-tight">
                    {storeInfo.businessName}
                  </h3>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadgeClass(
                      storeInfo.operatingStatus
                    )}`}
                  >
                    {storeInfo.operatingStatus}
                  </span>
                </div>
                {storeInfo.tradingName && storeInfo.tradingName !== storeInfo.businessName && (
                  <p className="text-xs text-[#633A1E] mt-0.5">
                    Trading as: {storeInfo.tradingName}
                  </p>
                )}
              </div>
              <span className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </span>
            </div>

            {storeInfo.tagline && (
              <p className="text-xs text-[#4E2B16] leading-relaxed bg-emerald-50/50 border border-emerald-100 rounded-xl px-3 py-2">
                {storeInfo.tagline}
              </p>
            )}

            <dl className="space-y-2.5 text-xs">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Address
                  </dt>
                  <dd className="text-[#1C0E05] leading-relaxed">
                    {storeInfo.fullAddress || 'Not set yet in Business Profile'}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Opening Hours
                  </dt>
                  <dd className="text-[#1C0E05]">
                    {storeInfo.hours || 'Not set yet in Business Profile'}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Phone className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Phone / WhatsApp
                  </dt>
                  <dd className="font-mono text-[#1C0E05]">
                    {storeInfo.phone ? (
                      <a
                        href={`tel:${storeInfo.phone.replace(/[^\d+]/g, '')}`}
                        className="hover:underline text-teal-800"
                      >
                        {storeInfo.phone}
                      </a>
                    ) : (
                      'Not set yet in Business Profile'
                    )}
                  </dd>
                </div>
              </div>

              {storeInfo.email && (
                <div className="flex items-start gap-2.5">
                  <Mail className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Email
                    </dt>
                    <dd className="text-[#1C0E05] break-all">
                      <a
                        href={`mailto:${storeInfo.email}`}
                        className="hover:underline text-teal-800"
                      >
                        {storeInfo.email}
                      </a>
                    </dd>
                  </div>
                </div>
              )}

              {storeInfo.website && (
                <div className="flex items-start gap-2.5">
                  <Globe className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Website
                    </dt>
                    <dd className="text-[#1C0E05] break-all">
                      {storeInfo.websiteHref ? (
                        <a
                          href={storeInfo.websiteHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline text-teal-800 inline-flex items-center gap-1"
                        >
                          {storeInfo.website}
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ) : (
                        storeInfo.website
                      )}
                    </dd>
                  </div>
                </div>
              )}

              {storeInfo.ownerName && (
                <div className="flex items-start gap-2.5">
                  <User className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Contact Person
                    </dt>
                    <dd className="text-[#1C0E05]">{storeInfo.ownerName}</dd>
                  </div>
                </div>
              )}
            </dl>

            {(storeInfo.industry || storeInfo.businessType) && (
              <div className="pt-3 border-t border-slate-100 text-[11px] text-[#633A1E]">
                {[storeInfo.industry, storeInfo.businessType].filter(Boolean).join(' · ')}
              </div>
            )}

            {storeInfo.hasAddress && (
              <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Get Directions
                </a>
                <a
                  href={openInMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#1C0E05] text-xs font-semibold"
                >
                  Open in Maps
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>

          {storeInfo.missingFields.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 space-y-2 text-xs text-amber-950">
              <div className="font-semibold">Complete your Business Profile for full map details</div>
              <p className="text-amber-900 leading-relaxed">
                Missing: <span className="font-medium">{storeInfo.missingFields.join(', ')}</span>.
                Any updates you save in Business Profile appear here automatically.
              </p>
              {onOpenBusinessProfile && (
                <button
                  type="button"
                  onClick={onOpenBusinessProfile}
                  className="inline-flex items-center gap-1 font-semibold text-amber-900 underline cursor-pointer"
                >
                  Update Business Profile
                </button>
              )}
            </div>
          )}
        </section>

        {/* Interactive Google Map Panel */}
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm h-[540px] relative flex flex-col">
          {!apiKey ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4 bg-gradient-to-br from-amber-50/70 via-white to-emerald-50/50">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center">
                <MapPin className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-md">
                <h3 className="font-display font-bold text-[#1C0E05] text-base">
                  Google Maps API Key Required for Live Map View
                </h3>
                <p className="text-xs text-[#4E2B16] leading-relaxed">
                  Your Business Profile details are already synced on the left. Configure{' '}
                  <code className="font-mono bg-amber-100/80 px-1.5 py-0.5 rounded">
                    VITE_GOOGLE_MAPS_API_KEY
                  </code>{' '}
                  to display the interactive map pin for{' '}
                  <span className="font-semibold">
                    {storeInfo.fullAddress || storeInfo.businessName}
                  </span>
                  .
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {storeInfo.hasAddress && (
                  <a
                    href={openInMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#184C35] hover:bg-[#123927] text-white text-xs font-semibold"
                  >
                    Open Address in Google Maps <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <a
                  href="https://developers.google.com/maps/documentation/javascript/get-api-key?utm_campaign=gmp_mcp_codeassist_v1_aistudio"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-white hover:bg-amber-50 text-amber-950 text-xs font-semibold"
                >
                  Get Google Maps API Key <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ) : !storeInfo.hasAddress ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 bg-slate-50/70">
              <MapPin className="w-10 h-10 text-slate-400" />
              <h3 className="font-display font-bold text-[#1C0E05] text-base">
                Add Your Business Address
              </h3>
              <p className="text-xs text-[#633A1E] max-w-md leading-relaxed">
                Enter your street address, city, and country in Business Profile so the map can
                automatically pin your store location.
              </p>
              {onOpenBusinessProfile && (
                <button
                  type="button"
                  onClick={onOpenBusinessProfile}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#184C35] hover:bg-[#123927] text-white text-xs font-semibold cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Go to Business Profile
                </button>
              )}
            </div>
          ) : geocoding && !activePosition ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 bg-slate-50/70">
              <RefreshCw className="w-7 h-7 text-emerald-700 animate-spin" />
              <div className="text-sm font-semibold text-[#1C0E05]">
                Locating your Business Profile address...
              </div>
              <div className="text-xs text-[#633A1E] max-w-md">{storeInfo.fullAddress}</div>
            </div>
          ) : geocodeError && !activePosition ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3 bg-amber-50/50">
              <MapPin className="w-9 h-9 text-amber-700" />
              <h3 className="font-display font-bold text-amber-950 text-base">
                Could Not Pin Address on Map
              </h3>
              <p className="text-xs text-amber-900 max-w-md leading-relaxed">{geocodeError}</p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void geocodeAddress(storeInfo.fullAddress)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry
                </button>
                <a
                  href={openInMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-white hover:bg-amber-50 text-amber-950 text-xs font-semibold"
                >
                  Open in Google Maps <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ) : activePosition ? (
            <APIProvider apiKey={apiKey}>
              <Map
                mapId={MAP_ID}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                defaultCenter={activePosition}
                defaultZoom={mapZoom}
                gestureHandling="greedy"
                className="w-full h-full"
              >
                <MapController center={activePosition} zoom={mapZoom} />

                <AdvancedMarker
                  position={activePosition}
                  onClick={() => setInfoOpen(true)}
                  title={storeInfo.businessName}
                >
                  <div className="w-9 h-9 rounded-full bg-[#184C35] text-white flex items-center justify-center shadow-lg border-2 border-white">
                    <MapPin className="w-4 h-4" />
                  </div>
                </AdvancedMarker>

                {infoOpen && (
                  <InfoWindow
                    position={activePosition}
                    onCloseClick={() => setInfoOpen(false)}
                  >
                    <div className="p-1.5 max-w-xs space-y-1.5 text-xs">
                      <div className="font-display font-bold text-[#1C0E05]">
                        {storeInfo.businessName}
                      </div>
                      <div className="text-[#3E200F]">{storeInfo.fullAddress}</div>
                      {storeInfo.tagline && (
                        <div className="text-emerald-800 font-medium">{storeInfo.tagline}</div>
                      )}
                      {storeInfo.hours && (
                        <div className="font-mono text-[#4E2B16]">{storeInfo.hours}</div>
                      )}
                      {storeInfo.phone && (
                        <div className="font-mono text-[#4E2B16]">{storeInfo.phone}</div>
                      )}
                      <div className="pt-1">
                        <a
                          href={directionsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline"
                        >
                          Get Directions <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </InfoWindow>
                )}
              </Map>
            </APIProvider>
          ) : null}
        </section>
      </div>
    </div>
  );
};
