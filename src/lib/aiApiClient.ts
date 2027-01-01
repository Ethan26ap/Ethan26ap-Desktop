// Helper for calling server-side AI endpoints from the online web app,
// desktop app (http://localhost:47615), and Android app (https://localhost).
// No API keys are ever stored in the client; requests carry the user's
// Firebase ID token to the hosted server proxy.

const DEFAULT_REMOTE_API_BASE =
  'https://ais-pre-67li7qocnlvex7uwwaqrda-788093872286.europe-west1.run.app';

export function isDesktopOrAndroidRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname || '';
  const hasBridge = Boolean((window as unknown as { ledgerDesktop?: unknown }).ledgerDesktop);
  // Desktop runs on http://localhost:47615 and Android runs on https://localhost
  const isLocalPackagedOrigin =
    (host === 'localhost' && window.location.port === '47615') ||
    (host === 'localhost' && window.location.protocol === 'https:' && !window.location.port);
  return hasBridge || isLocalPackagedOrigin;
}

export function resolveAiApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (!isDesktopOrAndroidRuntime()) {
    return normalizedPath;
  }
  const envBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  const base = (envBase || DEFAULT_REMOTE_API_BASE).replace(/\/+$/, '');
  return `${base}${normalizedPath}`;
}
