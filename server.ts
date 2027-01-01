import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  createLedgerEntryForFirebaseUid,
  deleteLedgerEntryForFirebaseUid,
  getLedgerEntriesForFirebaseUid,
  getOrCreateUser,
} from './src/db/users.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProd = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT) || 3000;

interface ChatMessageInput {
  role?: string;
  content?: string;
}

interface InventoryContextItem {
  sku?: string;
  name?: string;
  category?: string;
  quantity?: number;
  unit?: string;
  sellingPrice?: number;
  reorderLevel?: number;
  status?: string;
}

interface OnlineOrderContextItem {
  orderNo?: string;
  date?: string;
  customerName?: string;
  channel?: string;
  itemDescription?: string;
  quantity?: number;
  total?: number;
  status?: string;
  paymentStatus?: string;
  paymentMethod?: string;
  paymentRef?: string;
  refundAmount?: number;
  refundDate?: string;
}

interface ProfileContext {
  businessName?: string;
  city?: string;
  country?: string;
  currency?: string;
  phone?: string;
  email?: string;
  businessHours?: string;
  operatingStatus?: string;
  orderFormUrl?: string;
}

const DEFAULT_ORDER_FORM_URL =
  'https://docs.google.com/forms/d/e/1FAIpQLSfQJiNCNLzXlXWUApmM-MlhLVSZN5OFYsgCt8HtwGliuKqeFA/viewform';

function sanitizeHttpUrl(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return '';
  } catch {
    return '';
  }
}

function ensureOrderFormLink(reply: string, orderFormUrl: string): string {
  const cleanReply = reply.trim();
  const cleanUrl = sanitizeHttpUrl(orderFormUrl);
  if (!cleanReply || !cleanUrl) return cleanReply;
  if (cleanReply.includes(cleanUrl)) return cleanReply;
  return `${cleanReply}\n\nCustomer Ordering & Booking Form:\n${cleanUrl}`;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const low = raw.toLowerCase();

  if (low.includes('api_key_invalid') || low.includes('api key not valid') || low.includes('401')) {
    return {
      status: 400,
      message: 'The configured API key is invalid. Please check Settings > Secrets.',
    };
  }
  if (low.includes('permission_denied') || low.includes('403')) {
    return {
      status: 403,
      message: 'Access to the AI service was denied. Please check your API key in Settings > Secrets.',
    };
  }
  if (low.includes('resource_exhausted') || low.includes('429') || low.includes('quota')) {
    return {
      status: 429,
      message:
        'The AI service rate limit or quota has been reached. Please wait a moment and try again, or check Settings > Secrets.',
    };
  }
  if (low.includes('not_found') || low.includes('404')) {
    return {
      status: 404,
      message: `The requested AI model could not be found: ${raw}`,
    };
  }
  return {
    status: 500,
    message: raw || 'Unexpected error communicating with Ethan.',
  };
}

function isRetryableError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    raw.includes('unavailable') ||
    raw.includes('503') ||
    raw.includes('502') ||
    raw.includes('timeout') ||
    raw.includes('econnreset') ||
    raw.includes('fetch failed')
  );
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Allow desktop (http://localhost:47615) and Android (https://localhost) apps to call
  // the hosted server-side Gemini proxy routes without exposing the API key in client bundles.
  const ALLOWED_AI_ORIGINS = new Set([
    'http://localhost:47615',
    'https://localhost',
    'https://localhost:443',
    'http://127.0.0.1:47615',
  ]);
  app.use(
    [
      '/api/ai-chat-stream',
      '/api/ai-chat',
      '/api/ai-team-explain',
      '/api/marketing-agent',
      '/api/google-auth-bridge',
    ],
    (req, res, next) => {
      const origin = req.headers.origin;
      if (origin && ALLOWED_AI_ORIGINS.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    }
  );

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, assistant: 'Ethan' });
  });

  // Short-lived single-use in-memory store for Electron desktop loopback Google auth handoff.
  interface DesktopGoogleAuthEntry {
    status: 'complete' | 'error';
    idToken?: string;
    accessToken?: string;
    error?: string;
    expiresAt: number;
  }
  const desktopGoogleAuthStore = new Map<string, DesktopGoogleAuthEntry>();
  const isValidGoogleAuthState = (value: unknown): value is string =>
    typeof value === 'string' && /^[a-zA-Z0-9_-]{16,128}$/.test(value);

  const pruneExpiredDesktopAuth = (now: number) => {
    for (const [key, entry] of desktopGoogleAuthStore.entries()) {
      if (now >= entry.expiresAt) {
        desktopGoogleAuthStore.delete(key);
      }
    }
  };

  const ALLOWED_DESKTOP_AUTH_CALLBACKS = new Set([
    'http://localhost:47615/google-auth-callback',
    'http://127.0.0.1:47615/google-auth-callback',
  ]);
  const ALLOWED_ANDROID_AUTH_CALLBACKS = new Set(['ledgersheet://auth-callback']);

  app.get('/api/google-auth-bridge', (req, res) => {
    if (req.query.ping === '1') {
      res.json({ ok: true });
      return;
    }

    const platform = typeof req.query.platform === 'string' ? req.query.platform.trim() : '';
    const callback = typeof req.query.callback === 'string' ? req.query.callback.trim() : '';
    const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
    const loginHint =
      typeof req.query.login_hint === 'string' ? req.query.login_hint.trim().slice(0, 160) : '';

    const callbackAllowed =
      (platform === 'desktop' && ALLOWED_DESKTOP_AUTH_CALLBACKS.has(callback)) ||
      (platform === 'android' && ALLOWED_ANDROID_AUTH_CALLBACKS.has(callback));

    if (!callbackAllowed || !isValidGoogleAuthState(state)) {
      res.status(400).type('text/html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invalid Sign-In Request</title></head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#FAFBF9;color:#1C0E05;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
  <div style="max-width:420px;background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:28px;text-align:center;">
    <h1 style="font-size:18px;margin:0 0 8px;color:#184C35;">Invalid Google Sign-In Request</h1>
    <p style="font-size:14px;color:#475569;margin:0;">This sign-in link is missing a valid app callback or security state. Please close this tab and try again from the app.</p>
  </div>
</body></html>`);
      return;
    }

    let firebasePublicConfig: Record<string, string> | null = null;
    try {
      const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
      const rawCfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as Record<string, unknown>;
      firebasePublicConfig = {
        apiKey: String(rawCfg.apiKey || ''),
        authDomain: String(rawCfg.authDomain || ''),
        projectId: String(rawCfg.projectId || ''),
        appId: String(rawCfg.appId || ''),
        storageBucket: String(rawCfg.storageBucket || ''),
        messagingSenderId: String(rawCfg.messagingSenderId || ''),
      };
    } catch {
      firebasePublicConfig = null;
    }

    if (!firebasePublicConfig || !firebasePublicConfig.apiKey || !firebasePublicConfig.authDomain) {
      res.status(503).type('text/plain').send('Firebase configuration is unavailable on this server.');
      return;
    }

    const safeJsonPayload = JSON.stringify({
      firebaseConfig: firebasePublicConfig,
      callback,
      state,
      platform,
      loginHint,
    })
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026');

    res.setHeader('Cache-Control', 'no-store');
    res.type('text/html').send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Google Sign-In · UG Online Produce Store</title>
  <style>
    body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#FAFBF9;color:#1C0E05;margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;}
    .card{width:100%;max-width:420px;background:#fff;border:1px solid #DCE5DF;border-radius:18px;box-shadow:0 12px 30px rgba(24,76,53,.08);overflow:hidden;}
    .head{background:linear-gradient(135deg,#184C35,#133B29);color:#fff;padding:22px 24px;}
    .head small{display:block;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#D4A92A;font-weight:700;margin-bottom:6px;}
    .head h1{margin:0;font-size:20px;font-weight:700;}
    .body{padding:24px;}
    .desc{margin:0 0 18px;font-size:14px;line-height:1.5;color:#475569;}
    .btn{width:100%;height:46px;border:none;border-radius:10px;background:#184C35;color:#fff;font-size:14px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:10px;text-decoration:none;box-sizing:border-box;}
    .btn:hover{background:#133D2A;}
    .btn:disabled{opacity:.65;cursor:wait;}
    .btn-alt{margin-top:10px;background:#EEF5F1;color:#184C35;border:1px solid #C5DDD0;height:40px;font-size:13px;}
    .status{margin-top:14px;padding:10px 12px;border-radius:10px;font-size:13px;line-height:1.45;display:none;}
    .status.info{display:block;background:#EEF5F1;color:#184C35;border:1px solid #C5DDD0;}
    .status.err{display:block;background:#FEF2F2;color:#B91C1C;border:1px solid #FECACA;}
    .hidden{display:none!important;}
  </style>
</head>
<body>
  <div class="card">
    <div class="head">
      <small>UG Online Produce Store</small>
      <h1>Continue with Google</h1>
    </div>
    <div class="body">
      <p class="desc" id="descText">Tap below to select your Google account securely, then you will return straight to the app.</p>
      <button type="button" id="googleBtn" class="btn">Choose Google Account</button>
      <a id="returnBtn" class="btn hidden" href="#">Return to App</a>
      <button type="button" id="cancelBtn" class="btn btn-alt">Cancel and Return</button>
      <div id="statusBox" class="status"></div>
    </div>
  </div>
  <script id="bridge-config" type="application/json">${safeJsonPayload}</script>
  <script type="module">
    import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
    import {
      getAuth,
      GoogleAuthProvider,
      signInWithPopup,
      signInWithRedirect,
      getRedirectResult,
    } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';

    const cfg = JSON.parse(document.getElementById('bridge-config').textContent);
    const app = initializeApp(cfg.firebaseConfig);
    const auth = getAuth(app);
    const provider = new GoogleAuthProvider();
    if (cfg.loginHint) {
      provider.setCustomParameters({ login_hint: cfg.loginHint });
    }

    const googleBtn = document.getElementById('googleBtn');
    const returnBtn = document.getElementById('returnBtn');
    const cancelBtn = document.getElementById('cancelBtn');
    const statusBox = document.getElementById('statusBox');
    const descText = document.getElementById('descText');

    function setStatus(kind, msg) {
      statusBox.className = 'status ' + kind;
      statusBox.textContent = msg;
    }

    function finishWithParams(extraParams) {
      const params = new URLSearchParams({ state: cfg.state, ...extraParams });
      const targetUrl = cfg.callback + '#' + params.toString();
      returnBtn.href = targetUrl;
      returnBtn.classList.remove('hidden');
      googleBtn.classList.add('hidden');
      cancelBtn.classList.add('hidden');
      window.location.replace(targetUrl);
    }

    function handleAuthResult(result) {
      const cred = GoogleAuthProvider.credentialFromResult(result);
      if (!cred || (!cred.idToken && !cred.accessToken)) {
        throw new Error('Google sign-in did not return a credential token. Please try again.');
      }
      descText.textContent = 'Signed in as ' + (result.user?.email || 'your Google account') + '. Returning to the app...';
      setStatus('info', 'If the app does not open automatically, tap Return to App below.');
      finishWithParams({
        id_token: cred.idToken || '',
        access_token: cred.accessToken || '',
      });
    }

    cancelBtn.addEventListener('click', () => {
      finishWithParams({ error: 'cancelled' });
    });

    googleBtn.addEventListener('click', async () => {
      googleBtn.disabled = true;
      setStatus('info', 'Waiting for Google sign-in...');
      try {
        const result = await signInWithPopup(auth, provider);
        handleAuthResult(result);
      } catch (err) {
        const code = err && err.code ? String(err.code) : '';
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
          setStatus('info', 'Redirecting to Google sign-in...');
          await signInWithRedirect(auth, provider);
          return;
        }
        googleBtn.disabled = false;
        setStatus('err', (err && err.message ? String(err.message).replace('Firebase: ', '') : 'Google sign-in failed.'));
      }
    });

    try {
      const redirectResult = await getRedirectResult(auth);
      if (redirectResult) {
        handleAuthResult(redirectResult);
      }
    } catch (err) {
      setStatus('err', err && err.message ? String(err.message).replace('Firebase: ', '') : 'Could not complete Google sign-in.');
    }
  </script>
</body>
</html>`);
  });

  app.get('/google-auth-callback', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('text/html').send(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>Returning to UG Online Produce Store</title></head>
<body style="font-family:system-ui,-apple-system,sans-serif;background:#FAFBF9;color:#1C0E05;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;">
  <div style="max-width:420px;background:#fff;border:1px solid #DCE5DF;border-radius:16px;padding:28px;text-align:center;">
    <h1 id="title" style="font-size:18px;margin:0 0 8px;color:#184C35;">Completing Google Sign-In...</h1>
    <p id="msg" style="font-size:14px;color:#475569;margin:0;">Please wait a moment.</p>
  </div>
  <script>
    (async () => {
      const rawHash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
      const params = new URLSearchParams(rawHash);
      try { history.replaceState(null, '', '/google-auth-callback'); } catch {}
      const state = params.get('state') || '';
      const idToken = params.get('id_token') || '';
      const accessToken = params.get('access_token') || '';
      const error = params.get('error') || '';
      const titleEl = document.getElementById('title');
      const msgEl = document.getElementById('msg');
      if (!state) {
        titleEl.textContent = 'Sign-In Session Missing';
        msgEl.textContent = 'You can close this tab and try again in the desktop app.';
        return;
      }
      try {
        const res = await fetch('/google-auth-complete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state, idToken, accessToken, error }),
        });
        if (!res.ok) throw new Error('Could not deliver sign-in token');
        if (error) {
          titleEl.textContent = 'Sign-In Cancelled';
          msgEl.textContent = 'You can close this browser tab and return to UG Online Produce Store.';
        } else {
          titleEl.textContent = 'Google Sign-In Complete';
          msgEl.textContent = 'You can close this browser tab and return to UG Online Produce Store.';
          try { window.close(); } catch {}
        }
      } catch {
        titleEl.textContent = 'Could Not Return to App';
        msgEl.textContent = 'Please close this tab and try signing in again inside the desktop app.';
      }
    })();
  </script>
</body>
</html>`);
  });

  app.post('/google-auth-complete', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const state = body.state;
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
    const error = typeof body.error === 'string' ? body.error.trim().slice(0, 300) : '';

    if (!isValidGoogleAuthState(state) || (!error && !idToken && !accessToken)) {
      res.status(400).json({ error: 'Invalid sign-in callback payload.' });
      return;
    }

    const now = Date.now();
    pruneExpiredDesktopAuth(now);
    if (desktopGoogleAuthStore.size >= 20) {
      const oldestKey = desktopGoogleAuthStore.keys().next().value;
      if (oldestKey) desktopGoogleAuthStore.delete(oldestKey);
    }

    desktopGoogleAuthStore.set(state, {
      status: error ? 'error' : 'complete',
      idToken: error ? undefined : idToken,
      accessToken: error ? undefined : accessToken,
      error: error || undefined,
      expiresAt: now + 2 * 60 * 1000,
    });
    res.json({ ok: true });
  });

  app.get('/google-auth-poll', (req, res) => {
    const state = req.query.state;
    if (!isValidGoogleAuthState(state)) {
      res.status(400).json({ error: 'Invalid state.' });
      return;
    }
    const now = Date.now();
    pruneExpiredDesktopAuth(now);
    const entry = desktopGoogleAuthStore.get(state);
    if (!entry) {
      res.json({ status: 'pending' });
      return;
    }
    desktopGoogleAuthStore.delete(state);
    res.json({
      status: entry.status,
      idToken: entry.idToken,
      accessToken: entry.accessToken,
      error: entry.error,
    });
  });

  app.get('/api/geocode', async (req, res) => {
    try {
      const address = typeof req.query.address === 'string' ? req.query.address.trim() : '';
      if (!address || address.length < 2 || address.length > 300) {
        res.status(400).json({ error: 'A valid business address is required.' });
        return;
      }

      const apiKey = (
        process.env.GOOGLE_MAPS_API_KEY ||
        process.env.VITE_GOOGLE_MAPS_API_KEY ||
        ''
      ).trim();

      if (!apiKey) {
        res.status(503).json({
          error: 'Google Maps geocoding key is not configured on the server.',
        });
        return;
      }

      const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
      url.searchParams.set('address', address);
      url.searchParams.set('key', apiKey);

      const response = await fetch(url.toString());
      if (response.status === 429) {
        res.status(429).json({
          error: 'Geocoding quota reached. Please try again later.',
          status: 'RESOURCE_EXHAUSTED',
        });
        return;
      }
      if (!response.ok) {
        res.status(502).json({ error: 'Unable to reach geocoding service.' });
        return;
      }

      const payload = (await response.json()) as {
        status?: string;
        error_message?: string;
        results?: Array<{
          formatted_address?: string;
          place_id?: string;
          geometry?: {
            location?: { lat?: number; lng?: number };
          };
        }>;
      };

      if (payload.status === 'OVER_QUERY_LIMIT') {
        res.status(429).json({
          error: payload.error_message || 'Geocoding quota reached. Please try again later.',
          status: 'RESOURCE_EXHAUSTED',
        });
        return;
      }

      if (payload.status === 'ZERO_RESULTS' || !payload.results?.length) {
        res.status(404).json({
          error: 'No map coordinates found for the address in your Business Profile.',
        });
        return;
      }

      if (payload.status !== 'OK') {
        res.status(502).json({
          error: payload.error_message || `Geocoding failed (${payload.status || 'UNKNOWN'}).`,
        });
        return;
      }

      const first = payload.results[0];
      const lat = first.geometry?.location?.lat;
      const lng = first.geometry?.location?.lng;
      if (typeof lat !== 'number' || typeof lng !== 'number') {
        res.status(404).json({ error: 'Coordinates were missing from the geocoding response.' });
        return;
      }

      res.json({
        location: { lat, lng },
        formattedAddress: first.formatted_address || address,
        placeId: first.place_id || '',
      });
    } catch (error) {
      console.error('[Geocode Proxy Error]', error);
      res.status(500).json({ error: 'Failed to look up coordinates for this address.' });
    }
  });

  app.get('/api/sql/entries', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      await getOrCreateUser(uid, email);
      const entries = await getLedgerEntriesForFirebaseUid(uid);
      res.json({ entries });
    } catch (error: unknown) {
      console.error('Failed to fetch SQL ledger entries:', error);
      const message = error instanceof Error ? error.message : 'Failed to fetch entries';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/sql/entries', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? '';
      const body = (req.body || {}) as Record<string, unknown>;
      const recordType = typeof body.recordType === 'string' ? body.recordType.trim().slice(0, 64) : '';
      const referenceCode = typeof body.referenceCode === 'string' ? body.referenceCode.trim().slice(0, 64) : '';
      const content = typeof body.content === 'string' ? body.content.trim().slice(0, 4000) : '';
      const date =
        typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date.trim())
          ? body.date.trim()
          : new Date().toISOString().slice(0, 10);

      if (!recordType || !referenceCode || !content) {
        res.status(400).json({ error: 'recordType, referenceCode, and content are required.' });
        return;
      }

      const entry = await createLedgerEntryForFirebaseUid(uid, email, {
        recordType,
        referenceCode,
        content,
        date,
      });
      res.status(201).json({ entry });
    } catch (error: unknown) {
      console.error('Failed to create SQL ledger entry:', error);
      const message = error instanceof Error ? error.message : 'Failed to create entry';
      res.status(500).json({ error: message });
    }
  });

  app.delete('/api/sql/entries/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const entryId = Number(req.params.id);
      if (!Number.isInteger(entryId) || entryId <= 0) {
        res.status(400).json({ error: 'Invalid entry id.' });
        return;
      }
      const deleted = await deleteLedgerEntryForFirebaseUid(uid, entryId);
      if (!deleted) {
        res.status(404).json({ error: 'Entry not found.' });
        return;
      }
      res.json({ deleted: true });
    } catch (error: unknown) {
      console.error('Failed to delete SQL ledger entry:', error);
      const message = error instanceof Error ? error.message : 'Failed to delete entry';
      res.status(500).json({ error: message });
    }
  });

  interface AiChatRequestBody {
    messages?: ChatMessageInput[];
    context?: {
      profile?: ProfileContext;
      inventory?: InventoryContextItem[];
      onlineOrders?: OnlineOrderContextItem[];
      totals?: {
        totalSalesCount?: number;
        totalCustomersCount?: number;
        lowStockCount?: number;
      };
    };
  }

  function buildEthanRequest(body: AiChatRequestBody) {
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const sanitizedMessages = rawMessages
      .filter((m) => typeof m?.content === 'string' && m.content.trim().length > 0)
      .slice(-12)
      .map((m) => ({
        role: m.role === 'model' ? 'Ethan' : 'Customer',
        content: String(m.content).trim().slice(0, 2000),
      }));

    const latestUserMessage =
      sanitizedMessages.length > 0
        ? sanitizedMessages[sanitizedMessages.length - 1].content
        : 'Hello';

    const priorTurns = sanitizedMessages.slice(0, -1);
    const inputPrompt =
      priorTurns.length > 0
        ? `Conversation so far:\n${priorTurns
            .map((t) => `${t.role}: ${t.content}`)
            .join('\n')}\n\nLatest Customer message: ${latestUserMessage}`
        : latestUserMessage;

    const ctx = body.context || {};
    const profile = ctx.profile || {};
    const currency = profile.currency || 'UGX';
    const businessName = profile.businessName?.trim() || 'Ethan Grain & Produce Store';
    const city = [profile.city, profile.country].filter(Boolean).join(', ') || 'Uganda';
    const phone = profile.phone?.trim() || 'Not set';
    const email = profile.email?.trim() || 'Not set';
    const orderFormUrl = sanitizeHttpUrl(profile.orderFormUrl) || DEFAULT_ORDER_FORM_URL;
    const handleSlug =
      businessName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 24) || 'ourbusiness';

    const inventory = Array.isArray(ctx.inventory) ? ctx.inventory.slice(0, 80) : [];
    const inventorySummary =
      inventory.length > 0
        ? inventory
            .map(
              (i) =>
                `- ${i.sku || 'SKU'}: ${i.name || 'Item'} (${i.category || 'General'}) | Qty Left: ${i.quantity ?? 0} ${i.unit || 'units'} | Reorder: ${i.reorderLevel ?? 0} | Price: ${currency} ${Number(i.sellingPrice || 0).toLocaleString()} | Status: ${i.status || 'Unknown'}`
            )
            .join('\n')
        : 'No inventory items are recorded yet.';

    const orders = Array.isArray(ctx.onlineOrders) ? ctx.onlineOrders.slice(0, 25) : [];
    const ordersSummary =
      orders.length > 0
        ? orders
            .map(
              (o) =>
                `- ${o.orderNo || 'ORD'}: ${o.customerName || 'Customer'} | ${o.quantity ?? 0} × ${o.itemDescription || 'Item'} | Total: ${currency} ${Number(o.total || 0).toLocaleString()} | Channel: ${o.channel || 'Online'} | Status: ${o.status || 'Pending'} | Payment: ${o.paymentStatus || 'Unpaid'}${o.paymentMethod && o.paymentMethod !== 'None' ? ` (${o.paymentMethod})` : ''}${o.paymentRef ? ` Ref:${o.paymentRef}` : ''}${Number(o.refundAmount || 0) > 0 ? ` | Refunded: ${currency} ${Number(o.refundAmount).toLocaleString()} (${o.refundDate || o.date || ''})` : ''}`
            )
            .join('\n')
        : 'No online orders or bookings recorded yet.';

    const formLinkRule = orderFormUrl
      ? `- MANDATORY — ALWAYS EMBED FORM LINK: Every single reply you write (greetings, stock/price answers, inquiries, order receipts, refunds, follow-ups) MUST include this exact Customer Ordering & Booking Form link verbatim: ${orderFormUrl}`
      : '- No public Google Form URL is attached yet; do NOT invent a URL. Direct customers to WhatsApp, Email, TikTok, or the store desk, and politely note that staff can attach the public form link inside Google Workspace → Google Forms.';

    const systemInstruction = `You are Ethan, the instant automatic AI Customer Support & Orders Assistant for "${businessName}" (${city}).

Your job is to handle EVERY customer reply automatically, warmly, and concisely using strictly the live app data below — EXCEPT confirming orders:
- STRICT RULE — NEVER CONFIRM ORDERS: Never say an order or booking is "confirmed", "approved", "booked", "finalized", or "dispatched". Always acknowledge receipt only and explicitly state: "Our team will review and confirm your order shortly."
${formLinkRule}
- Quote remaining quantities as "qty left" and selling prices in ${currency}.
- Handle all inquiries directly: stock/qty left, prices, store hours, location, delivery, payment methods (MTN MoMo, Airtel Money, Bank Transfer, Card, Pay on Delivery), payment status, and refund recording for cancelled/voided paid orders.
- Direct customers to WhatsApp (${phone}), Email (${email}), TikTok (@${handleSlug}), or the Customer Ordering & Booking Form link when set.
- When asked to draft a customer reply for an order or inquiry, output ONLY the ready-to-send message (no preamble or meta-commentary) so staff can send it straight to WhatsApp or Email.
- Be concise, polite, and accurate. If an item or order number is not listed below, say so honestly instead of guessing.

Business Details:
- Name: ${businessName}
- Location: ${city}
- Phone / WhatsApp: ${phone}
- Email: ${email}
- Customer Ordering & Booking Form Link: ${orderFormUrl || 'Not attached yet'}
- Currency: ${currency}
- Hours: ${profile.businessHours || 'Mon–Sat, 08:00–18:00'}
- Operating Status: ${profile.operatingStatus || 'Open'}
- Total Sales Invoices: ${ctx.totals?.totalSalesCount ?? 0}
- Total Customers: ${ctx.totals?.totalCustomersCount ?? 0}
- Low/Out-of-Stock Items: ${ctx.totals?.lowStockCount ?? 0}

Live Inventory Catalog (remaining Qty Left):
${inventorySummary}

Recent Online Orders & Bookings:
${ordersSummary}`;

    return { inputPrompt, systemInstruction, orderFormUrl };
  }

  app.post('/api/ai-chat-stream', async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Ethan is not yet connected to an AI service key. Please check Settings > Secrets and restart the app.',
      });
      return;
    }

    const { inputPrompt, systemInstruction, orderFormUrl } = buildEthanRequest(
      (req.body || {}) as AiChatRequestBody
    );

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      let emittedText = false;
      let fullText = '';
      let lastErr: unknown = null;

      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const stream = await ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            input: inputPrompt,
            system_instruction: systemInstruction,
            generation_config: { thinking_level: 'minimal' },
            stream: true,
            store: false,
          });

          for await (const event of stream) {
            if (res.writableEnded) break;
            if (
              event.event_type === 'step.delta' &&
              event.delta?.type === 'text' &&
              event.delta.text
            ) {
              emittedText = true;
              fullText += event.delta.text;
              writeEvent({ delta: event.delta.text });
            }
          }
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          if (!emittedText && attempt === 0 && isRetryableError(err)) {
            await new Promise((resolve) => setTimeout(resolve, 400));
            continue;
          }
          break;
        }
      }

      if (lastErr && !emittedText) {
        const formatted = formatGeminiError(lastErr);
        console.error('[Ethan AI Stream Error]', lastErr);
        writeEvent({ error: formatted.message });
      } else if (!emittedText) {
        writeEvent({
          error: 'Ethan did not receive a text reply from the AI service. Please try again.',
        });
      } else {
        if (orderFormUrl && !fullText.includes(orderFormUrl)) {
          const trailingForm = `\n\nCustomer Ordering & Booking Form:\n${orderFormUrl}`;
          writeEvent({ delta: trailingForm });
        }
        writeEvent({ done: true });
      }
    } catch (err) {
      const formatted = formatGeminiError(err);
      console.error('[Ethan /api/ai-chat-stream Error]', err);
      writeEvent({ error: formatted.message });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/ai-chat', async (req, res) => {
    try {
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'Ethan is not yet connected to an AI service key. Please check Settings > Secrets and restart the app.',
        });
        return;
      }

      const { inputPrompt, systemInstruction, orderFormUrl } = buildEthanRequest(
        (req.body || {}) as AiChatRequestBody
      );

      let interaction: { output_text?: string } | null = null;
      let lastErr: unknown = null;

      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          interaction = await ai.interactions.create({
            model: 'gemini-3.5-flash-lite',
            input: inputPrompt,
            system_instruction: systemInstruction,
            generation_config: { thinking_level: 'minimal' },
            store: false,
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt === 0 && isRetryableError(err)) {
            await new Promise((resolve) => setTimeout(resolve, 400));
            continue;
          }
          break;
        }
      }

      if (lastErr || !interaction) {
        const formatted = formatGeminiError(lastErr);
        console.error('[Ethan AI Error]', lastErr);
        res.status(formatted.status).json({ error: formatted.message });
        return;
      }

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({
          error: 'Ethan did not receive a text reply from the AI service. Please try asking again.',
        });
        return;
      }

      res.json({ reply: ensureOrderFormLink(reply, orderFormUrl) });
    } catch (err) {
      const formatted = formatGeminiError(err);
      console.error('[Ethan /api/ai-chat Error]', err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Owner-only online Gemini endpoint for explaining AI Team findings and drafting customer messages.
  // All figures are computed locally/offline by the app; Gemini never modifies records or sends messages.
  app.post('/api/ai-team-explain', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (req.user?.email_verified === false) {
        res.status(403).json({ error: 'Verified owner account required to use AI Team explanations.' });
        return;
      }
      const configuredOwnerEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
      if (configuredOwnerEmail && (req.user?.email || '').trim().toLowerCase() !== configuredOwnerEmail) {
        res.status(403).json({ error: 'Only the store owner can use the AI Team tab.' });
        return;
      }

      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: 'AI explanations are not configured yet. Please check Settings > Secrets.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const allowedAssistants = new Set(['summary', 'profit', 'stock', 'debt', 'expenses', 'sales']);
      const assistantId = typeof body.assistantId === 'string' && allowedAssistants.has(body.assistantId)
        ? body.assistantId
        : '';
      const mode = body.mode === 'draft-message' ? 'draft-message' : 'explain';
      if (!assistantId) {
        res.status(400).json({ error: 'A valid assistantId is required.' });
        return;
      }

      const cleanStr = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
      const cleanList = (v: unknown, maxItems: number, maxLen: number) =>
        Array.isArray(v)
          ? v.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
              .slice(0, maxItems)
              .map((item) => item.trim().slice(0, maxLen))
          : [];

      const assistantName = cleanStr(body.assistantName, 80) || assistantId;
      const businessName = cleanStr(body.businessName, 120) || 'the store';
      const currency = cleanStr(body.currency, 8) || 'UGX';
      const moneyAtRiskUgx = Number.isFinite(Number(body.moneyAtRiskUgx)) ? Math.round(Number(body.moneyAtRiskUgx)) : 0;
      const moneyAtRiskLabel = cleanStr(body.moneyAtRiskLabel, 120);
      const findings = cleanList(body.findings, 15, 400);
      const dataGaps = cleanList(body.dataGaps, 10, 300);
      const recommendedAction = cleanStr(body.recommendedAction, 400);
      const paymentInfo = cleanStr(body.paymentInfo, 200);

      let inputPrompt = '';
      let systemInstruction = '';

      if (mode === 'draft-message') {
        const dc = (body.draftContext && typeof body.draftContext === 'object'
          ? body.draftContext
          : {}) as Record<string, unknown>;
        const customerName = cleanStr(dc.customerName, 120);
        if (!customerName) {
          res.status(400).json({ error: 'Customer name is required to draft a message.' });
          return;
        }
        const amountText = cleanStr(dc.amountText, 80);
        const ref = cleanStr(dc.ref, 80);
        const dueDate = cleanStr(dc.dueDate, 40);
        const daysOverdue = Number.isFinite(Number(dc.daysOverdue)) ? Math.max(0, Math.round(Number(dc.daysOverdue))) : 0;
        const daysInactive = Number.isFinite(Number(dc.daysInactive)) ? Math.max(0, Math.round(Number(dc.daysInactive))) : 0;
        const lastItem = cleanStr(dc.lastItem, 160);
        const itemsSummary = cleanStr(dc.itemsSummary, 200);
        const messageType = cleanStr(dc.messageType, 40) || (assistantId === 'debt' ? 'debt-reminder' : 'win-back');

        systemInstruction = `You draft short, respectful, practical WhatsApp/SMS messages for "${businessName}" (a grain and produce store in Uganda).
STRICT RULES:
- Output ONLY the ready-to-send message text (no quotes, no intro, no bullet points, no markdown).
- Use ONLY the facts provided below. Never invent discounts, phone numbers, bank details, delivery promises, or dates.
- Keep it warm, polite, clear, and under 90 words.
- Never claim the message has already been sent or that any record was updated.`;

        inputPrompt = `Draft a ${messageType === 'debt-reminder' ? 'polite payment reminder' : 'friendly win-back offer message'} with these exact facts:
- Store: ${businessName}
- Customer: ${customerName}
${amountText ? `- Amount owed: ${amountText}` : ''}
${ref ? `- Reference: ${ref}` : ''}
${dueDate ? `- Due date: ${dueDate}` : ''}
${daysOverdue > 0 ? `- Days overdue: ${daysOverdue}` : ''}
${daysInactive > 0 ? `- Days since last purchase: ${daysInactive}` : ''}
${lastItem ? `- Last purchased item: ${lastItem}` : ''}
${itemsSummary ? `- Items: ${itemsSummary}` : ''}
${paymentInfo ? `- Payment details: ${paymentInfo}` : '- Payment details: Not recorded (do not invent any)'}`;
      } else {
        systemInstruction = `You are the ${assistantName} explaining pre-calculated store figures to the owner of "${businessName}" (a grain and produce store in Uganda).
STRICT RULES:
- Base every single sentence strictly on the calculated facts given below. Never invent, estimate, or guess missing numbers.
- If missing data is listed, clearly mention it and explain how adding it improves accuracy.
- Never change prices, stock, or records, and never claim to have sent any messages.
- Keep the explanation clear, practical, and easy for a busy shop owner to read in under 180 words (short paragraphs or 3-5 plain lines, no markdown headings).`;

        inputPrompt = `Explain these calculated findings for the ${assistantName}:
- Estimated money at risk: ${currency} ${moneyAtRiskUgx.toLocaleString('en-US')}${moneyAtRiskLabel ? ` (${moneyAtRiskLabel})` : ''}
- Calculated findings:
${findings.length > 0 ? findings.map((f) => `  • ${f}`).join('\n') : '  • None provided'}
- Missing data gaps:
${dataGaps.length > 0 ? dataGaps.map((g) => `  • ${g}`).join('\n') : '  • None noted'}
- Recommended next action: ${recommendedAction || 'None listed'}`;
      }

      let interaction: { output_text?: string } | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          interaction = await ai.interactions.create({
            model: 'gemini-helium',
            input: inputPrompt,
            system_instruction: systemInstruction,
            generation_config: { thinking_level: 'minimal' },
            store: false,
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt === 0 && isRetryableError(err)) {
            await new Promise((resolve) => setTimeout(resolve, 400));
            continue;
          }
          break;
        }
      }

      if (lastErr || !interaction) {
        const formatted = formatGeminiError(lastErr);
        console.error('[AI Team Explain Error]', lastErr);
        res.status(formatted.status).json({ error: formatted.message });
        return;
      }

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'Did not receive a text response from Gemini. Please try again.' });
        return;
      }
      res.json({ text });
    } catch (err) {
      const formatted = formatGeminiError(err);
      console.error('[AI Team /api/ai-team-explain Error]', err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Owner-only Gemini endpoint for the Marketing Agent (accessible from online web, desktop, and Android).
  // Drafts bilingual English & Luganda weekly content strictly from in-stock products at current prices.
  // Never posts, messages customers, changes records, or spends money.
  app.post('/api/marketing-agent', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (req.user?.email_verified === false) {
        res.status(403).json({ error: 'Verified owner account required to use Marketing Agent.' });
        return;
      }
      const configuredOwnerEmail = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
      if (configuredOwnerEmail && (req.user?.email || '').trim().toLowerCase() !== configuredOwnerEmail) {
        res.status(403).json({ error: 'Only the store owner can use the Marketing Agent.' });
        return;
      }

      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini marketing generation is not configured yet. Please check Settings > Secrets.',
        });
        return;
      }

      const body = (req.body || {}) as Record<string, unknown>;
      const cleanStr = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

      const storeName = cleanStr(body.storeName, 120) || 'Ethan Grain & Produce Store';
      const location = cleanStr(body.location, 160) || 'Lumino Market Zone, Busia, Uganda';
      const currency = cleanStr(body.currency, 8) || 'UGX';
      const budgetUgx = Number.isFinite(Number(body.budgetUgx)) ? Math.max(0, Math.round(Number(body.budgetUgx))) : 0;
      const discountPct = Number.isFinite(Number(body.discountPct))
        ? Math.max(0, Math.min(90, Number(body.discountPct)))
        : 0;
      const storePhotoAvailable = body.storePhotoAvailable !== false;
      const storePhotoDescription =
        cleanStr(body.storePhotoDescription, 320) ||
        'Sunlit retail & wholesale grain and produce store interior showing wooden shelves of fresh papayas, bananas, avocados, tomatoes, leafy greens, and pineapples alongside labeled burlap sacks of maize, beans, millet, and rice with wooden scoops.';

      const audiences = Array.isArray(body.audiences)
        ? body.audiences
            .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
            .slice(0, 8)
            .map((a) => a.trim().slice(0, 40))
        : ['Retailers', 'Schools', 'Restaurants', 'Caterers', 'Households'];

      interface IncomingProduct {
        name: string;
        unit: string;
        qtyInStock: number;
        sellingPrice: number;
        costPlusExpenses: number | null;
      }
      const rawProducts = Array.isArray(body.products) ? body.products.slice(0, 20) : [];
      const products: IncomingProduct[] = rawProducts
        .map((p) => {
          const obj = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
          return {
            name: cleanStr(obj.name, 100),
            unit: cleanStr(obj.unit, 30) || 'unit',
            qtyInStock: Number.isFinite(Number(obj.qtyInStock)) ? Number(obj.qtyInStock) : 0,
            sellingPrice: Number.isFinite(Number(obj.sellingPrice)) ? Number(obj.sellingPrice) : 0,
            costPlusExpenses:
              obj.costPlusExpenses !== null && obj.costPlusExpenses !== undefined && Number.isFinite(Number(obj.costPlusExpenses))
                ? Number(obj.costPlusExpenses)
                : null,
          };
        })
        .filter((p) => p.name.length > 0 && p.qtyInStock > 0 && p.sellingPrice > 0);

      if (products.length === 0) {
        res.status(400).json({
          error: 'At least one in-stock product with a positive selling price is required to generate marketing drafts.',
        });
        return;
      }

      const productLines = products.map((p) => {
        const floorText = p.costPlusExpenses !== null
          ? `cost+expenses floor=${currency} ${Math.round(p.costPlusExpenses).toLocaleString('en-US')}`
          : 'cost missing (do not claim profitability)';
        return `- ${p.name} | Unit: ${p.unit} | In stock: ${p.qtyInStock} | Selling price: ${currency} ${Math.round(p.sellingPrice).toLocaleString('en-US')} | ${floorText}`;
      });

      const photoInstruction = storePhotoAvailable
        ? `\n11. The owner has provided an authentic store promotional photo (${storePhotoDescription}). Every poster PNG uses this real store photo in the top hero banner across all 6 platforms (WhatsApp Status, Facebook, Instagram, TikTok, X, and Google Business Profile) so promotions showcase their actual shopfront & stock.`
        : '';

      const systemInstruction = `You are the Marketing Agent for "${storeName}" located at "${location}".
Your task is to generate a practical 7-day weekly schedule of shareable 1080×1080 PNG posters (Monday through Sunday) and local paid-ad budget suggestions. The owner shares ONLY the rendered PNG poster images across platforms—never standalone text adverts.

STRICT RULES:
1. Promote ONLY products from the in-stock list below, using their EXACT current selling prices. Never invent products, stock quantities, phone numbers, WhatsApp numbers, or bank details.
2. Cover ALL 6 platforms across the week: "WhatsApp Status", "Facebook", "Instagram", "TikTok", "X", "Google Business Profile".
3. Use ONLY "poster" or "offer" for contentType (no video scripts or text-only posts). Keep englishText and lugandaText concise (1–2 crisp sentences each) so every word fits cleanly inside the 1080×1080 PNG poster layout.
4. Write EVERY poster entry in BOTH natural English ("englishText") AND natural, respectful Ugandan Luganda ("lugandaText").
5. Focus specifically on buyers near ${location}: ${audiences.join(', ')}.
6. If discountPct > 0, apply it only on "offer" posters, and explicitly include a clear warning in "summaryNote" if an offer falls below any product's cost+expenses floor.
7. Never claim to have posted anything, messaged any customer, or spent any money.
8. Paid ad suggestions must target around ${location} using the generated PNG posters and sum cleanly to the provided budget (${currency} ${budgetUgx.toLocaleString('en-US')}). If budget is 0, provide organic-only PNG poster guidance with budgetUgx = 0.
9. Return ONLY valid JSON matching the requested schema.${photoInstruction}`;

      const inputPrompt = `Generate a Mon–Sun weekly PNG poster schedule and paid ad plan for:
- Store: ${storeName}
- Location: ${location}
- Target audiences: ${audiences.join(', ')}
- Offer discount to test on "offer" posters: ${discountPct}%
- Paid ad budget: ${currency} ${budgetUgx.toLocaleString('en-US')}
- Currency: ${currency}${storePhotoAvailable ? `\n- Store promotional photo available: Yes (${storePhotoDescription})` : ''}

In-stock products available to promote:
${productLines.join('\n')}`;

      const responseSchema = {
        type: 'object',
        properties: {
          summaryNote: { type: 'string' },
          calendar: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                day: { type: 'string' },
                platform: {
                  type: 'string',
                  enum: ['WhatsApp Status', 'Facebook', 'Instagram', 'TikTok', 'X', 'Google Business Profile'],
                },
                contentType: { type: 'string', enum: ['poster', 'offer'] },
                audience: { type: 'string' },
                productName: { type: 'string' },
                title: { type: 'string' },
                englishText: { type: 'string' },
                lugandaText: { type: 'string' },
                visualBrief: { type: 'string' },
                callToAction: { type: 'string' },
              },
              required: [
                'day',
                'platform',
                'contentType',
                'audience',
                'productName',
                'title',
                'englishText',
                'lugandaText',
                'visualBrief',
                'callToAction',
              ],
            },
          },
          paidAds: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                platform: { type: 'string' },
                objective: { type: 'string' },
                targeting: { type: 'string' },
                budgetUgx: { type: 'number' },
                sharePct: { type: 'number' },
                duration: { type: 'string' },
                creativeIdea: { type: 'string' },
              },
              required: ['platform', 'objective', 'targeting', 'budgetUgx', 'sharePct', 'duration', 'creativeIdea'],
            },
          },
        },
        required: ['summaryNote', 'calendar', 'paidAds'],
      };

      let interaction: { output_text?: string } | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          interaction = await ai.interactions.create({
            model: 'gemini-helium',
            input: inputPrompt,
            system_instruction: systemInstruction,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: responseSchema,
            },
            generation_config: { thinking_level: 'minimal' },
            store: false,
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt === 0 && isRetryableError(err)) {
            await new Promise((resolve) => setTimeout(resolve, 400));
            continue;
          }
          break;
        }
      }

      if (lastErr || !interaction) {
        const formatted = formatGeminiError(lastErr);
        console.error('[Marketing Agent Error]', lastErr);
        res.status(formatted.status).json({ error: formatted.message });
        return;
      }

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Did not receive a marketing plan from Gemini. Please try again.' });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        res.status(502).json({ error: 'Gemini returned an unreadable format. Please try again.' });
        return;
      }

      res.json({ plan: parsed });
    } catch (err) {
      const formatted = formatGeminiError(err);
      console.error('[Marketing /api/marketing-agent Error]', err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Server-side WhatsApp Business Cloud API proxy for automatic month-end salary notices
  app.post('/api/whatsapp/send-salary', requireAuth, async (req: AuthRequest, res) => {
    const token = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
    const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
    const apiVersion = (process.env.WHATSAPP_API_VERSION || 'v21.0').trim();

    if (!token || !phoneNumberId) {
      res.json({ configured: false, sent: 0, failed: 0, results: [] });
      return;
    }

    const body = (req.body || {}) as {
      recipients?: Array<{ name?: string; phone?: string }>;
      message?: string;
    };
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
    const rawRecipients = Array.isArray(body.recipients) ? body.recipients.slice(0, 10) : [];

    if (!message || rawRecipients.length === 0) {
      res.status(400).json({ error: 'Valid recipients and message text are required.' });
      return;
    }

    const sanitizePhone = (raw: string | undefined): string => {
      const digits = (raw || '').replace(/\D/g, '');
      if (digits.startsWith('256') && digits.length >= 12) return digits.slice(0, 12);
      if (digits.startsWith('0') && digits.length === 10) return `256${digits.slice(1)}`;
      if (/^\d{9,15}$/.test(digits)) return digits;
      return '';
    };

    const endpoint = `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`;
    const results: Array<{ name: string; phone: string; ok: boolean; error?: string }> = [];
    let sent = 0;
    let failed = 0;

    for (const r of rawRecipients) {
      const name = typeof r?.name === 'string' ? r.name.trim().slice(0, 120) : 'Cashier';
      const to = sanitizePhone(typeof r?.phone === 'string' ? r.phone : '');
      if (!to) {
        failed += 1;
        results.push({ name, phone: '', ok: false, error: 'Missing valid phone number' });
        continue;
      }

      try {
        const waRes = await fetch(endpoint, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to,
            type: 'text',
            text: { body: message },
          }),
        });
        if (!waRes.ok) {
          failed += 1;
          results.push({
            name,
            phone: to,
            ok: false,
            error: `WhatsApp API returned status ${waRes.status}`,
          });
        } else {
          sent += 1;
          results.push({ name, phone: to, ok: true });
        }
      } catch {
        failed += 1;
        results.push({ name, phone: to, ok: false, error: 'Network error reaching WhatsApp API' });
      }
    }

    res.json({ configured: true, sent, failed, results });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`UG Online Produce Store server running at http://localhost:${port}`);
  });
}

void createApp();
