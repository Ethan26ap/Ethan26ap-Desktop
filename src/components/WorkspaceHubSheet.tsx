import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import {
  auth,
  connectGoogleWorkspace,
  getLastWorkspaceEmail,
  setWorkspaceAccessToken,
  subscribeWorkspaceToken,
  WORKSPACE_PROJECT_ID,
} from '../firebase';
import {
  buildDatasetRows,
  CHAT_CONSOLE_URL,
  createCalendarEvent,
  createCustomerOrderForm,
  createLedgerSpreadsheet,
  getGoogleForm,
  getSpreadsheetMetadata,
  listCalendarEvents,
  listChatMessages,
  listChatSpaces,
  listDriveForms,
  listDriveSpreadsheets,
  listGmailMessages,
  listGoogleFormResponses,
  mapFormResponseToOrderDraft,
  readSheetValues,
  sendChatMessage,
  sendGmailMessage,
  WorkspaceApiError,
  writeSheetValues,
  type CalendarEventSummary,
  type DriveFileSummary,
  type GmailMessageSummary,
  type GoogleChatMessage,
  type GoogleChatSpace,
  type GoogleFormMeta,
  type GoogleFormResponseItem,
  type SpreadsheetMeta,
  type WorkbookExportDataset,
} from '../lib/googleWorkspace';
import { formatMoney, nextUniqueCode } from '../lib/formatters';
import type { OnlineOrderRecord, WorkbookData } from '../types/workbook';
import { inputClass, selectClass, SheetHeader, textareaClass } from './FormPrimitives';

type WorkspaceTab = 'sheets' | 'forms' | 'chat' | 'gmail' | 'calendar';

interface WorkspaceHubSheetProps {
  data: WorkbookData;
  onImportOnlineOrder: (
    draft: Omit<OnlineOrderRecord, 'id' | 'ownerId' | 'total' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onNavigateOrders: () => void;
  onOrderFormUrlChange?: (url: string) => void;
}

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  onConfirm: () => Promise<void>;
}

const DATASET_LABELS: Record<WorkbookExportDataset, string> = {
  onlineOrders: 'Online Orders & Bookings',
  inventory: 'Inventory & Stock',
  sales: 'Sales & Invoices',
  expenses: 'Expenses & Bills',
  customers: 'Customers Directory',
};

const GoogleIcon: React.FC = () => (
  <svg
    version="1.1"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 48 48"
    className="w-4 h-4 shrink-0"
    aria-hidden="true"
  >
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

const WS_PREF_TAB_KEY = 'workspace_last_tab';
const WS_PREF_SHEET_KEY = 'workspace_last_sheet_id';
const WS_PREF_FORM_KEY = 'workspace_last_form_id';

export const WorkspaceHubSheet: React.FC<WorkspaceHubSheetProps> = ({
  data,
  onImportOnlineOrder,
  onNavigateOrders,
  onOrderFormUrlChange,
}) => {
  const [token, setToken] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(() => {
    try {
      const saved = window.localStorage.getItem(WS_PREF_TAB_KEY);
      if (saved === 'sheets' || saved === 'forms' || saved === 'chat') return saved;
    } catch {
      // ignore storage errors
    }
    return 'sheets';
  });
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const rememberedEmail = auth.currentUser?.email || getLastWorkspaceEmail();

  useEffect(() => {
    try {
      window.localStorage.setItem(WS_PREF_TAB_KEY, activeTab);
    } catch {
      // ignore storage errors
    }
  }, [activeTab]);

  // Sheets state
  const [spreadsheets, setSpreadsheets] = useState<DriveFileSummary[]>([]);
  const [loadingSheets, setLoadingSheets] = useState(false);
  const [selectedSpreadsheetId, setSelectedSpreadsheetId] = useState('');
  const [sheetMeta, setSheetMeta] = useState<SpreadsheetMeta | null>(null);
  const [selectedTabTitle, setSelectedTabTitle] = useState('');
  const [sheetValues, setSheetValues] = useState<string[][]>([]);
  const [loadingTabValues, setLoadingTabValues] = useState(false);
  const [newSheetTitle, setNewSheetTitle] = useState('');
  const [creatingSheet, setCreatingSheet] = useState(false);
  const [exportDataset, setExportDataset] = useState<WorkbookExportDataset>('onlineOrders');

  // Forms state
  const [forms, setForms] = useState<DriveFileSummary[]>([]);
  const [loadingForms, setLoadingForms] = useState(false);
  const [selectedFormId, setSelectedFormId] = useState('');
  const [formMeta, setFormMeta] = useState<GoogleFormMeta | null>(null);
  const [formResponses, setFormResponses] = useState<GoogleFormResponseItem[]>([]);
  const [loadingResponses, setLoadingResponses] = useState(false);
  const [creatingForm, setCreatingForm] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importedResponseIds, setImportedResponseIds] = useState<Set<string>>(() => new Set());

  // Chat state
  const [chatSpaces, setChatSpaces] = useState<GoogleChatSpace[]>([]);
  const [loadingSpaces, setLoadingSpaces] = useState(false);
  const [chatError, setChatError] = useState<{ message: string; isConfigError: boolean } | null>(
    null
  );
  const [selectedSpaceName, setSelectedSpaceName] = useState('');
  const [chatMessages, setChatMessages] = useState<GoogleChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draftMessage, setDraftMessage] = useState('');

  // Gmail state
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [loadingGmail, setLoadingGmail] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);

  // Calendar state
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventSummary[]>([]);
  const [loadingCalendar, setLoadingCalendar] = useState(false);
  const [eventSummary, setEventSummary] = useState('');
  const [eventDescription, setEventDescription] = useState('');
  const [eventStart, setEventStart] = useState('');
  const [eventEnd, setEventEnd] = useState('');
  const [creatingEvent, setCreatingEvent] = useState(false);

  const currency = data.profile?.currency || 'UGX';
  const businessName = data.profile?.businessName?.trim() || 'Ethan Grain & Produce Store';



  useEffect(() => {
    return subscribeWorkspaceToken((nextToken) => {
      setToken(nextToken);
      if (nextToken) {
        setNeedsReconnect(false);
      }
    });
  }, []);

  const flashNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 5500);
  };

  const handleApiError = useCallback((err: unknown, context: 'general' | 'chat' = 'general') => {
    if (err instanceof WorkspaceApiError) {
      if (err.isAuthError) {
        setNeedsReconnect(true);
        setGlobalError('Your Google session expired. Please reconnect with Google to continue.');
        return;
      }
      if (context === 'chat') {
        setChatError({ message: err.message, isConfigError: err.isChatConfigError });
        return;
      }
      setGlobalError(err.message);
      return;
    }
    const msg = err instanceof Error ? err.message : 'Google Workspace request failed.';
    if (context === 'chat') {
      setChatError({ message: msg, isConfigError: false });
    } else {
      setGlobalError(msg);
    }
  }, []);

  const fetchGmail = useCallback(async () => {
    if (!token) return;
    setLoadingGmail(true);
    setGlobalError(null);
    try {
      const msgs = await listGmailMessages(token);
      setGmailMessages(msgs);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingGmail(false);
    }
  }, [token, handleApiError]);

  const handleSendEmail = async () => {
    if (!token || !composeTo.trim() || !composeSubject.trim()) return;
    setSendingEmail(true);
    setGlobalError(null);
    try {
      await sendGmailMessage(token, composeTo.trim(), composeSubject.trim(), composeBody);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      flashNotice('Email sent successfully via Gmail.');
      await fetchGmail();
    } catch (err) {
      handleApiError(err);
    } finally {
      setSendingEmail(false);
    }
  };

  const fetchCalendar = useCallback(async () => {
    if (!token) return;
    setLoadingCalendar(true);
    setGlobalError(null);
    try {
      const events = await listCalendarEvents(token);
      setCalendarEvents(events);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingCalendar(false);
    }
  }, [token, handleApiError]);

  const handleCreateEvent = async () => {
    if (!token || !eventSummary.trim() || !eventStart || !eventEnd) return;
    setCreatingEvent(true);
    setGlobalError(null);
    try {
      const startDT = new Date(eventStart).toISOString();
      const endDT = new Date(eventEnd).toISOString();
      await createCalendarEvent(token, eventSummary.trim(), eventDescription, startDT, endDT);
      setEventSummary('');
      setEventDescription('');
      setEventStart('');
      setEventEnd('');
      flashNotice('Google Calendar event created successfully.');
      await fetchCalendar();
    } catch (err) {
      handleApiError(err);
    } finally {
      setCreatingEvent(false);
    }
  };

const WORKSPACE_FEATURE_SCOPES: Record<WorkspaceTab, string[]> = {
  sheets: [
    'https://www.googleapis.com/auth/spreadsheets',
    'https://www.googleapis.com/auth/drive.readonly',
    'https://www.googleapis.com/auth/drive.file',
  ],
  forms: [
    'https://www.googleapis.com/auth/forms.body',
    'https://www.googleapis.com/auth/forms.responses.readonly',
    'https://www.googleapis.com/auth/drive.readonly',
    'https://www.googleapis.com/auth/drive.file',
  ],
  chat: [
    'https://www.googleapis.com/auth/chat.spaces.readonly',
    'https://www.googleapis.com/auth/chat.messages',
    'https://www.googleapis.com/auth/chat.memberships.readonly',
  ],
  gmail: [
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.compose',
  ],
  calendar: [
    'https://www.googleapis.com/auth/calendar.events',
    'https://www.googleapis.com/auth/calendar.readonly',
  ],
};

  const handleConnect = async (featureTab?: WorkspaceTab) => {
    setConnecting(true);
    setGlobalError(null);
    setChatError(null);
    try {
      // 1. Android Native Google Identity Services AuthorizationClient (play-services-auth)
      if (
        typeof window !== 'undefined' &&
        window.ledgerAndroidAuth &&
        typeof window.ledgerAndroidAuth.requestWorkspaceToken === 'function'
      ) {
        const targetTab = featureTab || activeTab;
        const requestedScopes = WORKSPACE_FEATURE_SCOPES[targetTab] || WORKSPACE_FEATURE_SCOPES.sheets;
        const res = await window.ledgerAndroidAuth.requestWorkspaceToken(requestedScopes, {
          hint: rememberedEmail || auth.currentUser?.email || undefined,
        });
        if (!res?.accessToken) {
          throw new Error('No access token was granted. Please try again.');
        }
        setWorkspaceAccessToken(res.accessToken);
        setNeedsReconnect(false);
        flashNotice('Connected with Google Workspace.');
        return;
      }

      // 2. Desktop runtime (external browser loopback)
      const isDesktopRuntime = Boolean(
        typeof window !== 'undefined' &&
          window.location.hostname === 'localhost' &&
          window.location.port === '47615'
      );
      if (isDesktopRuntime) {
        const hint = (rememberedEmail || auth.currentUser?.email || '').trim();
        const state = Array.from(
          window.crypto?.getRandomValues ? window.crypto.getRandomValues(new Uint8Array(24)) : new Uint8Array(24),
          (b) => b.toString(16).padStart(2, '0')
        ).join('');
        const params = new URLSearchParams({
          platform: 'desktop',
          state,
          callback: 'http://localhost:47615/google-auth-callback',
        });
        if (hint) params.set('login_hint', hint);
        const bridgeUrl = `${(import.meta.env?.VITE_API_BASE_URL as string | undefined)?.trim() || 'https://ais-pre-67li7qocnlvex7uwwaqrda-788093872286.europe-west1.run.app'}/api/google-auth-bridge?${params.toString()}`;

        flashNotice('Complete Google sign-in in your browser to return to your workspace session.');
        if (window.ledgerDesktop?.openExternal) {
          window.ledgerDesktop.openExternal(bridgeUrl);
        } else {
          window.open(bridgeUrl, '_blank', 'noopener,noreferrer');
        }
        return;
      }

      // 3. Web runtime: signInWithPopup
      const result = await connectGoogleWorkspace(rememberedEmail);
      setNeedsReconnect(false);
      flashNotice(`Connected as ${result.user.email || 'your Google account'} for this session.`);
    } catch (err: unknown) {
      const errObj = err && typeof err === 'object' ? (err as { code?: string; message?: string }) : null;
      const code = errObj?.code || '';
      const rawMsg = errObj?.message || (err instanceof Error ? err.message : String(err));
      if (code === 'cancelled' || rawMsg.toLowerCase().includes('cancelled') || rawMsg.toLowerCase().includes('cancel')) {
        flashNotice('Google Workspace authorization was cancelled.');
        return;
      }
      if (code === 'network_error' || rawMsg.toLowerCase().includes('network') || !navigator.onLine) {
        setGlobalError('Network error connecting to Google. Please check your internet connection.');
        return;
      }
      if (code === 'forbidden' || code === 'permission_denied' || rawMsg.toLowerCase().includes('denied')) {
        setGlobalError('Permission was denied for Google Workspace. Please grant the requested permissions to continue.');
        return;
      }
      setGlobalError(rawMsg.replace(/^Firebase:\s*/i, ''));
    } finally {
      setConnecting(false);
    }
  };

  const fetchSpreadsheets = useCallback(async () => {
    if (!token) return;
    setLoadingSheets(true);
    setGlobalError(null);
    try {
      const files = await listDriveSpreadsheets(token);
      setSpreadsheets(files);
      if (!selectedSpreadsheetId) {
        const savedSheetId = (() => {
          try {
            return window.localStorage.getItem(WS_PREF_SHEET_KEY) || '';
          } catch {
            return '';
          }
        })();
        if (savedSheetId && files.some((f) => f.id === savedSheetId)) {
          setSelectedSpreadsheetId(savedSheetId);
          const meta = await getSpreadsheetMetadata(token, savedSheetId);
          setSheetMeta(meta);
          const firstTab = meta.sheets[0]?.title || '';
          setSelectedTabTitle(firstTab);
          if (firstTab) {
            const vals = await readSheetValues(token, meta.spreadsheetId, firstTab);
            setSheetValues(vals);
          }
        }
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingSheets(false);
    }
  }, [token, handleApiError, selectedSpreadsheetId]);

  const fetchForms = useCallback(async () => {
    if (!token) return;
    setLoadingForms(true);
    setGlobalError(null);
    try {
      const files = await listDriveForms(token);
      setForms(files);
      if (!selectedFormId) {
        const savedFormId = (() => {
          try {
            return window.localStorage.getItem(WS_PREF_FORM_KEY) || '';
          } catch {
            return '';
          }
        })();
        if (savedFormId && files.some((f) => f.id === savedFormId)) {
          setSelectedFormId(savedFormId);
          const meta = await getGoogleForm(token, savedFormId);
          setFormMeta(meta);
          if (meta.responderUri) {
            onOrderFormUrlChange?.(meta.responderUri);
          }
          const responses = await listGoogleFormResponses(token, meta);
          setFormResponses(responses);
        }
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingForms(false);
    }
  }, [token, handleApiError, selectedFormId, onOrderFormUrlChange]);

  const fetchSpaces = useCallback(async () => {
    if (!token) return;
    setLoadingSpaces(true);
    setChatError(null);
    try {
      const spaces = await listChatSpaces(token);
      setChatSpaces(spaces);
    } catch (err) {
      handleApiError(err, 'chat');
    } finally {
      setLoadingSpaces(false);
    }
  }, [token, handleApiError]);

  useEffect(() => {
    if (!token) return;
    if (activeTab === 'sheets') void fetchSpreadsheets();
    if (activeTab === 'forms') void fetchForms();
    if (activeTab === 'chat') void fetchSpaces();
    if (activeTab === 'gmail') void fetchGmail();
    if (activeTab === 'calendar') void fetchCalendar();
  }, [token, activeTab, fetchSpreadsheets, fetchForms, fetchSpaces, fetchGmail, fetchCalendar]);

  const handleLoadSpreadsheet = async (id: string) => {
    if (!token || !id.trim()) return;
    setSelectedSpreadsheetId(id);
    try {
      window.localStorage.setItem(WS_PREF_SHEET_KEY, id);
    } catch {
      // ignore storage errors
    }
    setLoadingTabValues(true);
    setGlobalError(null);
    try {
      const meta = await getSpreadsheetMetadata(token, id);
      setSheetMeta(meta);
      const firstTab = meta.sheets[0]?.title || '';
      setSelectedTabTitle(firstTab);
      if (firstTab) {
        const vals = await readSheetValues(token, meta.spreadsheetId, firstTab);
        setSheetValues(vals);
      } else {
        setSheetValues([]);
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingTabValues(false);
    }
  };

  const handleSelectSheetTab = async (title: string) => {
    if (!token || !sheetMeta) return;
    setSelectedTabTitle(title);
    setLoadingTabValues(true);
    setGlobalError(null);
    try {
      const vals = await readSheetValues(token, sheetMeta.spreadsheetId, title);
      setSheetValues(vals);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingTabValues(false);
    }
  };

  const handleCreateSpreadsheet = async () => {
    if (!token) return;
    setCreatingSheet(true);
    setGlobalError(null);
    try {
      const meta = await createLedgerSpreadsheet(token, data, newSheetTitle);
      setNewSheetTitle('');
      setSheetMeta(meta);
      setSelectedSpreadsheetId(meta.spreadsheetId);
      setSelectedTabTitle(meta.sheets[0]?.title || '');
      await fetchSpreadsheets();
      if (meta.sheets[0]?.title) {
        const vals = await readSheetValues(token, meta.spreadsheetId, meta.sheets[0].title);
        setSheetValues(vals);
      }
      flashNotice(`Created Google Sheet "${meta.title}" with 5 synced tabs.`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setCreatingSheet(false);
    }
  };

  const requestSyncDatasetToSheet = () => {
    if (!token || !sheetMeta || !selectedTabTitle) return;
    const rows = buildDatasetRows(data, exportDataset);
    setConfirmState({
      title: `Overwrite tab "${selectedTabTitle}"?`,
      description: `This will clear the existing contents of "${selectedTabTitle}" in "${sheetMeta.title}" and write ${rows.length} row(s) of ${DATASET_LABELS[exportDataset]} data.`,
      confirmLabel: 'Confirm & Sync to Sheet',
      tone: 'danger',
      onConfirm: async () => {
        const result = await writeSheetValues(
          token,
          sheetMeta.spreadsheetId,
          selectedTabTitle,
          rows
        );
        const vals = await readSheetValues(token, sheetMeta.spreadsheetId, selectedTabTitle);
        setSheetValues(vals);
        flashNotice(`Synced ${result.updatedCells} cells to "${selectedTabTitle}".`);
      },
    });
  };

  const handleLoadForm = async (id: string) => {
    if (!token || !id.trim()) return;
    setSelectedFormId(id);
    try {
      window.localStorage.setItem(WS_PREF_FORM_KEY, id);
    } catch {
      // ignore storage errors
    }
    setLoadingResponses(true);
    setGlobalError(null);
    try {
      const meta = await getGoogleForm(token, id);
      setFormMeta(meta);
      if (meta.responderUri) {
        onOrderFormUrlChange?.(meta.responderUri);
      }
      const responses = await listGoogleFormResponses(token, meta);
      setFormResponses(responses);
    } catch (err) {
      handleApiError(err);
    } finally {
      setLoadingResponses(false);
    }
  };

  const handleCreateOrderForm = async () => {
    if (!token) return;
    setCreatingForm(true);
    setGlobalError(null);
    try {
      const meta = await createCustomerOrderForm(
        token,
        businessName,
        currency,
        data.inventory,
        {
          sales: data.sales,
          phone: data.profile?.phone,
          email: data.profile?.email,
        }
      );
      setFormMeta(meta);
      if (meta.responderUri) {
        onOrderFormUrlChange?.(meta.responderUri);
      }
      setSelectedFormId(meta.formId);
      setFormResponses([]);
      await fetchForms();
      flashNotice(`Created Google Form "${meta.title}" and linked it to Ethan for automatic customer replies!`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setCreatingForm(false);
    }
  };

  const handleImportFormResponse = async (resp: GoogleFormResponseItem) => {
    setImportingId(resp.responseId);
    setGlobalError(null);
    try {
      const existingOrderNos = (data.onlineOrders || []).map((o) => o.orderNo);
      const nextNo = nextUniqueCode(existingOrderNos, 'ORD-', 1001, 4);
      const draft = mapFormResponseToOrderDraft(resp, data.inventory, nextNo);
      await onImportOnlineOrder(draft);
      setImportedResponseIds((prev) => new Set(prev).add(resp.responseId));
      flashNotice(`Imported response from ${draft.customerName} as Online Order ${nextNo}.`);
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to import response.');
    } finally {
      setImportingId(null);
    }
  };

  const handleLoadMessages = async (spaceName: string) => {
    if (!token || !spaceName) return;
    setSelectedSpaceName(spaceName);
    setLoadingMessages(true);
    setChatError(null);
    try {
      const msgs = await listChatMessages(token, spaceName);
      setChatMessages(msgs);
    } catch (err) {
      handleApiError(err, 'chat');
    } finally {
      setLoadingMessages(false);
    }
  };

  const requestSendChatMessage = () => {
    if (!token || !selectedSpaceName || !draftMessage.trim()) return;
    const space = chatSpaces.find((s) => s.name === selectedSpaceName);
    const spaceLabel = space?.displayName || selectedSpaceName;
    const textToSend = draftMessage.trim();
    setConfirmState({
      title: `Send message to "${spaceLabel}"?`,
      description: `This will post the following message on your behalf to Google Chat:\n\n"${textToSend.slice(0, 280)}${textToSend.length > 280 ? '…' : ''}"`,
      confirmLabel: 'Confirm & Send Message',
      tone: 'primary',
      onConfirm: async () => {
        await sendChatMessage(token, selectedSpaceName, textToSend);
        setDraftMessage('');
        const msgs = await listChatMessages(token, selectedSpaceName);
        setChatMessages(msgs);
        flashNotice(`Message sent to "${spaceLabel}".`);
      },
    });
  };

  const handleCopyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl(null), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const applyChatTemplate = (kind: 'latestOrder' | 'refund' | 'lowStock') => {
    const orders = data.onlineOrders || [];
    if (kind === 'latestOrder') {
      const latest = orders[0];
      if (!latest) {
        setDraftMessage(`Online orders update for ${businessName}: No online orders recorded yet.`);
        return;
      }
      setDraftMessage(
        `New Online Order ${latest.orderNo} — ${latest.customerName} ordered ${latest.quantity} × ${latest.itemDescription} (${formatMoney(latest.total, currency)}) via ${latest.channel}. Payment: ${latest.paymentStatus || 'Unpaid'}${latest.paymentMethod && latest.paymentMethod !== 'None' ? ` (${latest.paymentMethod})` : ''}.`
      );
      return;
    }
    if (kind === 'refund') {
      const refunded = orders.find((o) => o.paymentStatus === 'Refunded' || o.refundAmount > 0);
      if (!refunded) {
        setDraftMessage(`Refund update for ${businessName}: No refunded online orders pending.`);
        return;
      }
      setDraftMessage(
        `Refund Notice — Order ${refunded.orderNo} for ${refunded.customerName} was voided/cancelled. Refund amount: ${formatMoney(refunded.refundAmount || refunded.total, currency)} (${refunded.paymentMethod || 'Original method'}). Date: ${refunded.refundDate || refunded.date}.`
      );
      return;
    }
    const low = data.inventory.filter((i) => i.quantity <= i.reorderLevel);
    if (low.length === 0) {
      setDraftMessage(`Stock Status for ${businessName}: All ${data.inventory.length} SKUs are above reorder level.`);
      return;
    }
    setDraftMessage(
      `Low Stock Alert (${businessName}): ${low
        .slice(0, 6)
        .map((i) => `${i.name} (${i.quantity} ${i.unit})`)
        .join(', ')}${low.length > 6 ? ` +${low.length - 6} more` : ''}.`
    );
  };

  return (
    <div className="space-y-6">
      <SheetHeader
        title="Google Workspace Hub"
        description="Sync UG Online Produce Store tables with Google Sheets, publish live Google Forms for online orders & bookings, and send order or refund alerts via Google Chat."
        secondaryAction={
          token ? (
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={connecting}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-900 transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4 text-emerald-700" />
              Workspace Connected · Refresh
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={connecting}
              className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-[#1f1f1f] shadow-sm transition-colors cursor-pointer"
            >
              <GoogleIcon />
              <span>
                {connecting
                  ? 'Connecting...'
                  : rememberedEmail
                    ? `Continue as ${rememberedEmail}`
                    : 'Sign in with Google'}
              </span>
            </button>
          )
        }
      />

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-1 rounded hover:bg-emerald-100 text-emerald-800 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {globalError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
            <span>{globalError}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {needsReconnect && (
              <button
                type="button"
                onClick={() => void handleConnect()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-red-200 text-xs font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
              >
                <GoogleIcon />
                Reconnect
              </button>
            )}
            <button
              type="button"
              onClick={() => setGlobalError(null)}
              className="p-1 rounded hover:bg-red-100 text-red-800 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Signed-Out / No Token Connect Gate */}
      {!token ? (
        <section className="bg-white border border-orange-200/80 rounded-2xl p-8 md:p-10 text-center shadow-sm space-y-6">
          <div className="max-w-xl mx-auto space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-50 border border-orange-200 text-xs font-semibold text-[#7C2D12]">
              Google Sheets · Google Forms · Google Chat
            </div>
            <h2 className="font-display text-2xl font-bold text-[#23140A]">
              Connect Your Google Workspace Account
            </h2>
            <p className="text-sm text-[#4E2B16] leading-relaxed">
              Your main app account stays signed in automatically. For browser security, Google
              Workspace access requires a quick one-click reconnect after reloading the page or
              after about 1 hour—your last tab, spreadsheet, and form link are remembered and
              restored immediately.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl mx-auto text-left">
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
              <FileSpreadsheet className="w-5 h-5 text-emerald-700 mb-2" />
              <div className="text-xs font-bold text-emerald-950">Google Sheets</div>
              <p className="text-xs text-emerald-900/80 mt-1">
                Create multi-tab workbooks and sync Online Orders, Inventory, Sales, Expenses, and
                Customers.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-purple-50/70 border border-purple-200/80">
              <FileText className="w-5 h-5 text-purple-700 mb-2" />
              <div className="text-xs font-bold text-purple-950">Google Forms</div>
              <p className="text-xs text-purple-900/80 mt-1">
                Publish a customer ordering &amp; booking form synced to your live catalog and
                import responses as orders.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-sky-50/70 border border-sky-200/80">
              <MessageSquare className="w-5 h-5 text-sky-700 mb-2" />
              <div className="text-xs font-bold text-sky-950">Google Chat</div>
              <p className="text-xs text-sky-900/80 mt-1">
                Review spaces and post order alerts, low stock updates, and refund notices (requires
                a Workspace account).
              </p>
            </div>
          </div>

          <div className="pt-2 flex justify-center">
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={connecting}
              className="inline-flex items-center gap-3 px-6 py-3 rounded-lg border border-[#747775]/40 bg-white hover:bg-[#f8f9fa] text-[#1f1f1f] text-sm font-medium shadow-sm hover:shadow transition-all cursor-pointer disabled:opacity-60"
            >
              <GoogleIcon />
              <span>
                {connecting
                  ? 'Connecting to Google...'
                  : rememberedEmail
                    ? `Continue as ${rememberedEmail}`
                    : 'Sign in with Google'}
              </span>
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* Service Switcher Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-orange-200/70 pb-3">
            {(
              [
                { id: 'sheets', label: 'Google Sheets', icon: FileSpreadsheet },
                { id: 'forms', label: 'Google Forms', icon: FileText },
                { id: 'chat', label: 'Google Chat', icon: MessageSquare },
                { id: 'gmail', label: 'Gmail', icon: Mail },
                { id: 'calendar', label: 'Calendar', icon: Calendar },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#7C2D12] text-white shadow-sm'
                      : 'bg-white border border-orange-200/80 text-[#3E200F] hover:bg-orange-50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          {/* ---------------- GOOGLE SHEETS TAB ---------------- */}
          {activeTab === 'sheets' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Left Column: Create & Pick Spreadsheet */}
              <div className="space-y-4">
                <section className="bg-white border border-orange-200/80 rounded-2xl p-5 shadow-sm space-y-3">
                  <h3 className="font-display text-sm font-bold text-[#23140A]">
                    Create New UG Online Produce Store Workbook
                  </h3>
                  <input
                    type="text"
                    value={newSheetTitle}
                    onChange={(e) => setNewSheetTitle(e.target.value)}
                    placeholder={`${businessName} — Workbook`}
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreateSpreadsheet()}
                    disabled={creatingSheet}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    {creatingSheet ? 'Creating & Syncing...' : 'Create & Sync All 5 Tabs'}
                  </button>
                </section>

                <section className="bg-white border border-orange-200/80 rounded-2xl p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-[#23140A]">
                      Your Google Sheets
                    </h3>
                    <button
                      type="button"
                      onClick={() => void fetchSpreadsheets()}
                      disabled={loadingSheets}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#7C2D12] hover:underline cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingSheets ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  </div>

                  {loadingSheets ? (
                    <div className="space-y-2 py-2">
                      <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
                      <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
                      <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
                    </div>
                  ) : spreadsheets.length === 0 ? (
                    <p className="text-xs text-[#633A1E] py-4">
                      No spreadsheets found in your Google Drive yet. Create one above to get
                      started.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                      {spreadsheets.map((file) => {
                        const active = file.id === selectedSpreadsheetId;
                        return (
                          <button
                            key={file.id}
                            type="button"
                            onClick={() => void handleLoadSpreadsheet(file.id)}
                            className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                              active
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                                : 'bg-white border-slate-200 hover:bg-slate-50 text-[#23140A]'
                            }`}
                          >
                            <div className="text-xs font-semibold truncate">{file.name}</div>
                            {file.modifiedTime && (
                              <div className="text-[10px] text-[#633A1E] mt-0.5 font-mono">
                                Updated {file.modifiedTime.slice(0, 10)}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>

              {/* Right Column: Live Tab Viewer & Sync Controls */}
              <div className="lg:col-span-2 bg-white border border-orange-200/80 rounded-2xl overflow-hidden shadow-sm flex flex-col">
                {!sheetMeta ? (
                  <div className="p-12 text-center text-sm text-[#4E2B16]">
                    Select a spreadsheet on the left or create a new synced workbook to preview and
                    update tabs.
                  </div>
                ) : (
                  <>
                    <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-bold text-[#23140A] truncate">
                          {sheetMeta.title}
                        </h3>
                        <div className="text-[11px] text-[#633A1E]">
                          {sheetMeta.sheets.length} tab(s) discovered from spreadsheet metadata
                        </div>
                      </div>
                      {sheetMeta.spreadsheetUrl && (
                        <a
                          href={sheetMeta.spreadsheetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#23140A]"
                        >
                          Open in Sheets <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {sheetMeta.sheets.map((tab) => (
                          <button
                            key={tab.sheetId}
                            type="button"
                            onClick={() => void handleSelectSheetTab(tab.title)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              selectedTabTitle === tab.title
                                ? 'bg-emerald-700 text-white'
                                : 'bg-slate-100 text-[#3E200F] hover:bg-slate-200'
                            }`}
                          >
                            {tab.title}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={exportDataset}
                          onChange={(e) =>
                            setExportDataset(e.target.value as WorkbookExportDataset)
                          }
                          className={`${selectClass} !h-8 !text-xs !w-auto`}
                        >
                          {(Object.keys(DATASET_LABELS) as WorkbookExportDataset[]).map((k) => (
                            <option key={k} value={k}>
                              {DATASET_LABELS[k]}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={requestSyncDatasetToSheet}
                          disabled={!selectedTabTitle}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#7C2D12] hover:bg-[#5E220D] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          Sync Tab
                        </button>
                      </div>
                    </div>

                    <div className="overflow-auto max-h-[420px] flex-1">
                      {loadingTabValues ? (
                        <div className="p-8 text-center text-xs text-[#633A1E]">
                          Loading live sheet values...
                        </div>
                      ) : sheetValues.length === 0 ? (
                        <div className="p-8 text-center text-xs text-[#633A1E]">
                          This tab is currently empty. Choose a dataset above and click Sync Tab to
                          populate it.
                        </div>
                      ) : (
                        <table className="w-full text-left text-xs border-collapse">
                          <thead className="bg-slate-100 sticky top-0 text-[#4E2B16]">
                            <tr>
                              {sheetValues[0].map((cell, idx) => (
                                <th
                                  key={idx}
                                  className="px-3 py-2 border-b border-r border-slate-200 font-semibold whitespace-nowrap"
                                >
                                  {cell}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {sheetValues.slice(1).map((row, rIdx) => (
                              <tr key={rIdx} className="hover:bg-slate-50">
                                {sheetValues[0].map((_, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="px-3 py-1.5 border-b border-r border-slate-100 text-[#23140A] whitespace-nowrap"
                                  >
                                    {row[cIdx] ?? ''}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ---------------- GOOGLE FORMS TAB ---------------- */}
          {activeTab === 'forms' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="space-y-4">
                <section className="bg-white border border-orange-200/80 rounded-2xl p-5 shadow-sm space-y-3">
                  <h3 className="font-display text-sm font-bold text-[#23140A]">
                    Client Online Order &amp; Inquiry Portal Form
                  </h3>
                  <p className="text-xs text-[#633A1E] leading-relaxed">
                    Generates a Google Form matching your in-app web form field-for-field, with
                    live remaining qty left per item and your WhatsApp, Email, and TikTok contacts.
                  </p>
                  <ul className="text-[11px] text-[#4E2B16] space-y-1 border-t border-slate-100 pt-2.5">
                    <li>Your Full Name, Phone &amp; Email</li>
                    <li>Delivery Location &amp; Produce Item (qty left)</li>
                    <li>Quantity, Payment Method &amp; Payment Status</li>
                    <li>Transaction Reference &amp; Inquiry Notes</li>
                  </ul>
                  <button
                    type="button"
                    onClick={() => void handleCreateOrderForm()}
                    disabled={creatingForm}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    {creatingForm
                      ? 'Building Google Form...'
                      : 'Create Client Order & Inquiry Form'}
                  </button>
                </section>

                <section className="bg-white border border-orange-200/80 rounded-2xl p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-[#23140A]">
                      Your Google Forms
                    </h3>
                    <button
                      type="button"
                      onClick={() => void fetchForms()}
                      disabled={loadingForms}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#7C2D12] hover:underline cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingForms ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  </div>

                  {loadingForms ? (
                    <div className="space-y-2 py-2">
                      <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
                      <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
                    </div>
                  ) : forms.length === 0 ? (
                    <p className="text-xs text-[#633A1E] py-4">
                      No Google Forms found yet. Click Create Customer Order Form above to publish
                      one.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                      {forms.map((file) => {
                        const active = file.id === selectedFormId;
                        return (
                          <button
                            key={file.id}
                            type="button"
                            onClick={() => void handleLoadForm(file.id)}
                            className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                              active
                                ? 'bg-purple-50 border-purple-300 text-purple-950'
                                : 'bg-white border-slate-200 hover:bg-slate-50 text-[#23140A]'
                            }`}
                          >
                            <div className="text-xs font-semibold truncate">{file.name}</div>
                            {file.modifiedTime && (
                              <div className="text-[10px] text-[#633A1E] mt-0.5 font-mono">
                                Updated {file.modifiedTime.slice(0, 10)}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>

              <div className="lg:col-span-2 bg-white border border-orange-200/80 rounded-2xl overflow-hidden shadow-sm">
                {!formMeta ? (
                  <div className="p-12 text-center text-sm text-[#4E2B16]">
                    Select a Google Form on the left or create a Customer Order Form to view live
                    responses and import orders.
                  </div>
                ) : (
                  <>
                    <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-bold text-[#23140A] truncate">
                          {formMeta.title}
                        </h3>
                        <div className="text-[11px] text-[#633A1E]">
                          {formMeta.questions.length} question(s) · {formResponses.length}{' '}
                          response(s)
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {formMeta.responderUri && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleCopyLink(formMeta.responderUri!)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-purple-200 bg-purple-50 hover:bg-purple-100 text-xs font-semibold text-purple-900 cursor-pointer"
                            >
                              {copiedUrl === formMeta.responderUri ? (
                                <>
                                  <Check className="w-3.5 h-3.5" /> Copied Link
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" /> Copy Customer Link
                                </>
                              )}
                            </button>
                            <a
                              href={formMeta.responderUri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-semibold"
                            >
                              Open Form <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleLoadForm(formMeta.formId)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#3E200F] cursor-pointer"
                          title="Refresh responses"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${loadingResponses ? 'animate-spin' : ''}`}
                          />
                        </button>
                      </div>
                    </div>

                    <div className="p-5 space-y-3 max-h-[460px] overflow-y-auto">
                      {loadingResponses ? (
                        <div className="py-8 text-center text-xs text-[#633A1E]">
                          Fetching live responses from Google Forms...
                        </div>
                      ) : formResponses.length === 0 ? (
                        <div className="py-10 text-center space-y-2">
                          <p className="text-sm font-medium text-[#23140A]">
                            No responses submitted yet
                          </p>
                          <p className="text-xs text-[#633A1E]">
                            Copy the customer link above and share it via WhatsApp, Email, or
                            TikTok to collect online orders and bookings.
                          </p>
                        </div>
                      ) : (
                        formResponses.map((resp) => {
                          const alreadyImported = importedResponseIds.has(resp.responseId);
                          return (
                            <div
                              key={resp.responseId}
                              className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="text-xs font-mono text-[#633A1E]">
                                  Submitted {resp.createTime.slice(0, 16).replace('T', ' ')}
                                  {resp.respondentEmail ? ` · ${resp.respondentEmail}` : ''}
                                </div>
                                {alreadyImported ? (
                                  <button
                                    type="button"
                                    onClick={onNavigateOrders}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" /> Imported · View Orders
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void handleImportFormResponse(resp)}
                                    disabled={importingId === resp.responseId}
                                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                                  >
                                    {importingId === resp.responseId
                                      ? 'Importing...'
                                      : 'Import to Online Orders'}
                                  </button>
                                )}
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                {Object.entries(resp.answersByTitle).map(([q, a]) => (
                                  <div
                                    key={q}
                                    className="bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5"
                                  >
                                    <div className="text-[10px] font-semibold text-[#633A1E]">
                                      {q}
                                    </div>
                                    <div className="text-[#23140A] break-words">{a}</div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ---------------- GOOGLE CHAT TAB ---------------- */}
          {activeTab === 'chat' && (
            <div className="space-y-4">
              {/* Required Google Chat Prerequisites Banner */}
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 max-w-3xl">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Google Chat Prerequisites:</span> Using Google Chat
                    requires (1) a <strong>Business or Enterprise Google Workspace account</strong>{' '}
                    (personal <code className="font-mono">@gmail.com</code> accounts are not
                    supported by the Chat API), and (2) configuring the Chat app name, avatar, and
                    description in Google Cloud Console for project{' '}
                    <code className="font-mono">{WORKSPACE_PROJECT_ID}</code>.
                  </div>
                </div>
                <a
                  href={CHAT_CONSOLE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold whitespace-nowrap"
                >
                  Configure Chat App <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {chatError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-xs text-red-900 space-y-2">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                    {chatError.isConfigError
                      ? 'Google Chat App Configuration Required'
                      : 'Google Chat API Error'}
                  </div>
                  <p className="font-mono leading-relaxed break-words">{chatError.message}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={CHAT_CONSOLE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-semibold"
                    >
                      Open Google Chat API Configuration <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void fetchSpaces()}
                      className="px-3 py-1.5 rounded-lg border border-red-300 bg-white hover:bg-red-100 text-red-900 font-semibold cursor-pointer"
                    >
                      Retry Connection
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <section className="bg-white border border-orange-200/80 rounded-2xl p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-[#23140A]">Chat Spaces</h3>
                    <button
                      type="button"
                      onClick={() => void fetchSpaces()}
                      disabled={loadingSpaces}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#7C2D12] hover:underline cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingSpaces ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  </div>

                  {loadingSpaces ? (
                    <div className="space-y-2">
                      <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
                      <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
                    </div>
                  ) : chatSpaces.length === 0 ? (
                    <p className="text-xs text-[#633A1E] py-4">
                      No Chat spaces available. Once connected with a Google Workspace account and
                      configured Chat app, your spaces will appear here.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
                      {chatSpaces.map((sp) => {
                        const active = sp.name === selectedSpaceName;
                        return (
                          <button
                            key={sp.name}
                            type="button"
                            onClick={() => void handleLoadMessages(sp.name)}
                            className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                              active
                                ? 'bg-sky-50 border-sky-300 text-sky-950'
                                : 'bg-white border-slate-200 hover:bg-slate-50 text-[#23140A]'
                            }`}
                          >
                            <div className="text-xs font-semibold truncate">
                              {sp.displayName || sp.name}
                            </div>
                            <div className="text-[10px] text-[#633A1E] font-mono">
                              {sp.spaceType || sp.type || 'SPACE'}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="lg:col-span-2 bg-white border border-orange-200/80 rounded-2xl overflow-hidden shadow-sm flex flex-col min-h-[420px]">
                  {!selectedSpaceName ? (
                    <div className="p-12 text-center text-sm text-[#4E2B16] my-auto">
                      Select a Google Chat space on the left to read messages and send order,
                      refund, or stock alerts.
                    </div>
                  ) : (
                    <>
                      <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                        <div className="font-display text-sm font-bold text-[#23140A] truncate">
                          {chatSpaces.find((s) => s.name === selectedSpaceName)?.displayName ||
                            selectedSpaceName}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleLoadMessages(selectedSpaceName)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#7C2D12] hover:underline cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${loadingMessages ? 'animate-spin' : ''}`}
                          />
                          Refresh
                        </button>
                      </div>

                      <div className="flex-1 p-4 space-y-2.5 overflow-y-auto max-h-[280px] bg-slate-50/40">
                        {loadingMessages ? (
                          <div className="py-6 text-center text-xs text-[#633A1E]">
                            Loading messages...
                          </div>
                        ) : chatMessages.length === 0 ? (
                          <div className="py-8 text-center text-xs text-[#633A1E]">
                            No messages found in this space yet.
                          </div>
                        ) : (
                          chatMessages.map((msg) => (
                            <div
                              key={msg.name}
                              className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 text-[10px] text-[#633A1E]">
                                <span className="font-semibold text-[#23140A]">
                                  {msg.sender?.displayName || msg.sender?.type || 'Member'}
                                </span>
                                <span className="font-mono">
                                  {(msg.createTime || '').slice(0, 16).replace('T', ' ')}
                                </span>
                              </div>
                              <div className="text-[#23140A] whitespace-pre-wrap">
                                {msg.text || '(No text content)'}
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="p-4 border-t border-slate-200 bg-white space-y-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-medium text-[#633A1E] mr-1">
                            Quick templates:
                          </span>
                          <button
                            type="button"
                            onClick={() => applyChatTemplate('latestOrder')}
                            className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-emerald-50 text-[11px] font-medium text-[#3E200F] cursor-pointer"
                          >
                            Latest Online Order
                          </button>
                          <button
                            type="button"
                            onClick={() => applyChatTemplate('refund')}
                            className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-red-50 text-[11px] font-medium text-[#3E200F] cursor-pointer"
                          >
                            Refund Notice
                          </button>
                          <button
                            type="button"
                            onClick={() => applyChatTemplate('lowStock')}
                            className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-amber-50 text-[11px] font-medium text-[#3E200F] cursor-pointer"
                          >
                            Low Stock Alert
                          </button>
                        </div>

                        <div className="flex items-end gap-2">
                          <textarea
                            rows={2}
                            value={draftMessage}
                            onChange={(e) => setDraftMessage(e.target.value)}
                            placeholder="Write an order update, refund confirmation, or team notice..."
                            className={`${textareaClass} flex-1`}
                          />
                          <button
                            type="button"
                            onClick={requestSendChatMessage}
                            disabled={!draftMessage.trim()}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Send
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* ---------------- GMAIL TAB ---------------- */}
          {activeTab === 'gmail' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Inbox Messages */}
              <div className="space-y-4">
                <section className="bg-white border border-orange-200/80 rounded-2xl p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-[#23140A]">
                      Gmail Inbox Messages
                    </h3>
                    <button
                      type="button"
                      onClick={() => void fetchGmail()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#7C2D12] hover:underline cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingGmail ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  </div>
                  <p className="text-xs text-[#4E2B16] leading-relaxed">
                    View recent messages from customers and suppliers synced via your connected Gmail account.
                  </p>

                  <div className="space-y-2 max-h-[440px] overflow-y-auto">
                    {loadingGmail ? (
                      <div className="py-8 text-center text-xs text-[#633A1E]">Loading messages...</div>
                    ) : gmailMessages.length === 0 ? (
                      <div className="py-8 text-center text-xs text-[#633A1E]">
                        No Gmail messages found in your inbox.
                      </div>
                    ) : (
                      gmailMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 text-xs space-y-1"
                        >
                          <div className="font-semibold text-[#23140A] truncate">{msg.subject || '(No Subject)'}</div>
                          <div className="text-[11px] text-[#633A1E] truncate">From: {msg.from || 'Unknown'}</div>
                          <div className="text-[10px] text-slate-500 font-mono">{msg.date}</div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>

              {/* Compose & Send Email */}
              <div className="lg:col-span-2">
                <section className="bg-white border border-orange-200/80 rounded-2xl p-6 shadow-sm space-y-4">
                  <div className="flex items-center gap-2">
                    <Mail className="w-5 h-5 text-red-600" />
                    <h3 className="font-display text-base font-bold text-[#23140A]">
                      Compose &amp; Send Customer / Supplier Email
                    </h3>
                  </div>
                  <p className="text-xs text-[#4E2B16] leading-relaxed">
                    Send order confirmations, delivery updates, receipts, or booking inquiries directly through your connected Gmail account.
                  </p>

                  <div className="space-y-3 pt-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#3E200F] mb-1">To Email Address</label>
                      <input
                        type="email"
                        value={composeTo}
                        onChange={(e) => setComposeTo(e.target.value)}
                        placeholder="customer@example.com"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#3E200F] mb-1">Subject</label>
                      <input
                        type="text"
                        value={composeSubject}
                        onChange={(e) => setComposeSubject(e.target.value)}
                        placeholder="Order Confirmation — Ethan Grain & Produce Store"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#3E200F] mb-1">Message Body</label>
                      <textarea
                        rows={6}
                        value={composeBody}
                        onChange={(e) => setComposeBody(e.target.value)}
                        placeholder="Hello, thank you for your order with Ethan Grain & Produce Store..."
                        className={textareaClass}
                      />
                    </div>

                    <div className="flex justify-end pt-2">
                      <button
                        type="button"
                        onClick={() => void handleSendEmail()}
                        disabled={sendingEmail || !composeTo.trim() || !composeSubject.trim()}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold shadow-sm cursor-pointer"
                      >
                        <Send className={`w-3.5 h-3.5 ${sendingEmail ? 'animate-spin' : ''}`} />
                        {sendingEmail ? 'Sending Email...' : 'Send via Gmail'}
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* ---------------- GOOGLE CALENDAR TAB ---------------- */}
          {activeTab === 'calendar' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Upcoming Events List */}
              <div className="space-y-4">
                <section className="bg-white border border-orange-200/80 rounded-2xl p-5 shadow-sm space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-[#23140A]">
                      Upcoming Calendar Events
                    </h3>
                    <button
                      type="button"
                      onClick={() => void fetchCalendar()}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#7C2D12] hover:underline cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingCalendar ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                  </div>
                  <p className="text-xs text-[#4E2B16] leading-relaxed">
                    View store deliveries, customer bookings, and schedules from your primary Google Calendar.
                  </p>

                  <div className="space-y-2 max-h-[440px] overflow-y-auto">
                    {loadingCalendar ? (
                      <div className="py-8 text-center text-xs text-[#633A1E]">Loading events...</div>
                    ) : calendarEvents.length === 0 ? (
                      <div className="py-8 text-center text-xs text-[#633A1E]">
                        No upcoming calendar events found.
                      </div>
                    ) : (
                      calendarEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-slate-50 text-xs space-y-1"
                        >
                          <div className="font-semibold text-[#23140A] truncate">{ev.summary || '(No Title)'}</div>
                          {ev.description && (
                            <div className="text-[11px] text-[#633A1E] truncate">{ev.description}</div>
                          )}
                          <div className="text-[10px] text-slate-500 font-mono">
                            {ev.start?.dateTime ? ev.start.dateTime.slice(0, 16).replace('T', ' ') : ev.start?.date || ''}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>

              {/* Schedule New Event */}
              <div className="lg:col-span-2">
                <section className="bg-white border border-orange-200/80 rounded-2xl p-6 shadow-sm space-y-4">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-5 h-5 text-emerald-600" />
                    <h3 className="font-display text-base font-bold text-[#23140A]">
                      Schedule Store Delivery or Booking Event
                    </h3>
                  </div>
                  <p className="text-xs text-[#4E2B16] leading-relaxed">
                    Create a scheduled calendar event for customer grain deliveries, supplier meetings, or pickup bookings directly in Google Calendar.
                  </p>

                  <div className="space-y-3 pt-2">
                    <div>
                      <label className="block text-xs font-semibold text-[#3E200F] mb-1">Event Title / Summary</label>
                      <input
                        type="text"
                        value={eventSummary}
                        onChange={(e) => setEventSummary(e.target.value)}
                        placeholder="Grain Delivery — Bulk Maize (Kisenyi Branch)"
                        className={inputClass}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#3E200F] mb-1">Start Date &amp; Time</label>
                        <input
                          type="datetime-local"
                          value={eventStart}
                          onChange={(e) => setEventStart(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#3E200F] mb-1">End Date &amp; Time</label>
                        <input
                          type="datetime-local"
                          value={eventEnd}
                          onChange={(e) => setEventEnd(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-[#3E200F] mb-1">Description / Notes</label>
                      <textarea
                        rows={4}
                        value={eventDescription}
                        onChange={(e) => setEventDescription(e.target.value)}
                        placeholder="Customer contact phone, order reference, or meeting notes..."
                        className={textareaClass}
                      />
                    </div>

                    <div className="flex justify-end pt-2">
                      <button
                        type="button"
                        onClick={() => void handleCreateEvent()}
                        disabled={creatingEvent || !eventSummary.trim() || !eventStart || !eventEnd}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold shadow-sm cursor-pointer"
                      >
                        <Plus className={`w-3.5 h-3.5 ${creatingEvent ? 'animate-spin' : ''}`} />
                        {creatingEvent ? 'Scheduling Event...' : 'Add to Google Calendar'}
                      </button>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}
        </>
      )}

      {/* Explicit Confirmation Modal for Mutating Workspace Actions */}
      {confirmState && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#23140A] text-white flex items-center justify-between">
              <h3 className="font-display text-sm font-bold">{confirmState.title}</h3>
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                disabled={confirmBusy}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
                aria-label="Close confirmation dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-[#3E200F] leading-relaxed whitespace-pre-wrap">
                {confirmState.description}
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmState(null)}
                  disabled={confirmBusy}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-[#3E200F] hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={confirmBusy}
                  onClick={async () => {
                    setConfirmBusy(true);
                    try {
                      await confirmState.onConfirm();
                      setConfirmState(null);
                    } catch (err) {
                      setConfirmState(null);
                      handleApiError(err, activeTab === 'chat' ? 'chat' : 'general');
                    } finally {
                      setConfirmBusy(false);
                    }
                  }}
                  className={`px-4 py-2 rounded-lg text-white text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                    confirmState.tone === 'danger'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-[#7C2D12] hover:bg-[#5E220D]'
                  }`}
                >
                  {confirmBusy ? 'Processing...' : confirmState.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
