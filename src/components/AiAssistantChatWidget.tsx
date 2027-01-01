import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Send,
  Sparkles,
  X,
  Bot,
  User,
  RefreshCw,
  Copy,
  Check,
  Mail,
  Zap,
  Link2,
  ExternalLink,
} from 'lucide-react';
import { WhatsAppIcon } from './WhatsAppIcon';
import {
  buildOfflineEthanReply,
  isDesktopOrAndroidRuntime,
  resolveAiApiUrl,
  type EthanContextSnapshot,
} from '../lib/aiApiClient';
import { buildStockLeftByIdMap, formatMoney } from '../lib/formatters';
import type { OnlineOrderRecord, WorkbookData } from '../types/workbook';

export interface AutoOrderTrigger {
  token: string;
  order: OnlineOrderRecord;
  kind: 'new' | 'refund';
}

interface AiAssistantChatWidgetProps {
  workbookData: WorkbookData;
  isOpen: boolean;
  onClose: () => void;
  onRequestOpen?: () => void;
  autoTriggerOrder?: AutoOrderTrigger | null;
  orderFormUrl?: string;
  onOrderFormUrlChange?: (url: string) => void;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  isStreaming?: boolean;
  dispatchOrder?: {
    orderNo: string;
    customerName: string;
    customerPhone?: string;
    customerEmail?: string;
  };
}

const AUTO_RESPOND_STORAGE_KEY = 'ethan_auto_respond_enabled';

function sanitizeHttpUrl(raw: string): string {
  const trimmed = raw.trim();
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

function ensureOrderFormLink(text: string, formUrl: string): string {
  const cleanText = text.trim();
  const safeUrl = sanitizeHttpUrl(formUrl);
  if (!cleanText || !safeUrl) return cleanText;
  if (cleanText.includes(safeUrl)) return cleanText;
  return `${cleanText}\n\nCustomer Ordering & Booking Form:\n${safeUrl}`;
}

function renderMessageWithLinks(text: string): React.ReactNode {
  const urlRegex = /(https?:\/\/[^\s<>()]+[^\s<>().,;!?])/g;
  const parts = text.split(urlRegex);
  return parts.map((part, idx) => {
    if (idx % 2 === 1) {
      const safeHref = sanitizeHttpUrl(part);
      if (safeHref) {
        return (
          <a
            key={idx}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-semibold text-emerald-800 hover:text-emerald-950 break-all"
          >
            {part}
          </a>
        );
      }
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const AiAssistantChatWidget: React.FC<AiAssistantChatWidgetProps> = ({
  workbookData,
  isOpen,
  onClose,
  onRequestOpen,
  autoTriggerOrder,
  orderFormUrl = '',
  onOrderFormUrlChange,
}) => {
  const [autoRespond, setAutoRespond] = useState<boolean>(() => {
    try {
      const stored = window.localStorage.getItem(AUTO_RESPOND_STORAGE_KEY);
      return stored === null ? true : stored === 'true';
    } catch {
      return true;
    }
  });
  const [linkBarOpen, setLinkBarOpen] = useState(false);
  const [draftFormUrl, setDraftFormUrl] = useState(orderFormUrl);
  const [linkError, setLinkError] = useState('');
  const safeOrderFormUrl = sanitizeHttpUrl(orderFormUrl);

  useEffect(() => {
    setDraftFormUrl(orderFormUrl);
    setLinkError('');
  }, [orderFormUrl]);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: `Hello! I am Ethan, your instant AI Assistant. I handle all customer replies—sharing remaining qty left, prices, store info, refund updates, and your ordering & booking form link—while leaving final order confirmations to your team.`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const lastHandledTriggerRef = useRef<string | null>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;

  const toggleAutoRespond = () => {
    setAutoRespond((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(AUTO_RESPOND_STORAGE_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [isOpen, messages]);

  const buildContext = useCallback(() => {
    const stockLeftById = buildStockLeftByIdMap(workbookData.inventory, workbookData.sales);
    const profile = {
      businessName: workbookData.profile?.businessName,
      city: workbookData.profile?.city,
      country: workbookData.profile?.country,
      currency: workbookData.profile?.currency,
      phone: workbookData.profile?.phone,
      email: workbookData.profile?.email,
      businessHours: workbookData.profile?.businessHours,
      operatingStatus: workbookData.profile?.operatingStatus,
      orderFormUrl: orderFormUrl.trim(),
    };

    const inventory = workbookData.inventory.slice(0, 80).map((i) => {
      const qtyLeft = stockLeftById.get(i.id) ?? (Number(i.quantity) || 0);
      return {
        sku: i.sku,
        name: i.name,
        category: i.category,
        quantity: qtyLeft,
        unit: i.unit,
        sellingPrice: i.sellingPrice,
        reorderLevel: i.reorderLevel,
        status: qtyLeft <= 0 ? 'Out of Stock' : qtyLeft <= i.reorderLevel ? 'Low Stock' : 'In Stock',
      };
    });

    const lowStockCount = workbookData.inventory.filter((i) => {
      const qtyLeft = stockLeftById.get(i.id) ?? (Number(i.quantity) || 0);
      return qtyLeft <= i.reorderLevel;
    }).length;

    return {
      profile,
      inventory,
      onlineOrders: (workbookData.onlineOrders || []).slice(0, 25).map((o) => ({
        orderNo: o.orderNo,
        date: o.date,
        customerName: o.customerName,
        channel: o.channel,
        itemDescription: o.itemDescription,
        quantity: o.quantity,
        total: o.total,
        status: o.status,
        paymentStatus: o.paymentStatus,
        paymentMethod: o.paymentMethod,
        paymentRef: o.paymentRef,
        refundAmount: o.refundAmount,
        refundDate: o.refundDate,
      })),
      totals: {
        totalSalesCount: workbookData.sales.length,
        totalCustomersCount: workbookData.customers.length,
        lowStockCount,
      },
    };
  }, [workbookData, orderFormUrl]);

  const sendQuestion = useCallback(
    async (
      rawText: string,
      options?: {
        dispatchOrder?: ChatMessage['dispatchOrder'];
        displayPrompt?: string;
      }
    ) => {
      const q = rawText.trim();
      if (!q) return;

      const userTimestamp = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      const userMsgId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const aiMsgId = `a-${Date.now() + 1}-${Math.random().toString(36).slice(2, 6)}`;

      const userMsg: ChatMessage = {
        id: userMsgId,
        sender: 'user',
        text: options?.displayPrompt || q,
        timestamp: userTimestamp,
      };
      const aiPlaceholder: ChatMessage = {
        id: aiMsgId,
        sender: 'assistant',
        text: '',
        timestamp: userTimestamp,
        isStreaming: true,
        dispatchOrder: options?.dispatchOrder,
      };

      const historyForApi = [
        ...messagesRef.current.filter((m) => !m.isStreaming && m.text.trim().length > 0),
        { ...userMsg, text: q },
      ].slice(-12);

      setMessages((prev) => [...prev, userMsg, aiPlaceholder]);
      setInput('');
      setLoading(true);

      const context: EthanContextSnapshot = buildContext();
      const requestPayload = {
        messages: historyForApi.map((m) => ({
          role: m.sender === 'user' ? 'user' : 'model',
          content: m.text,
        })),
        context,
      };

      const fetchJsonFallback = async (url: string): Promise<string> => {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestPayload),
        });
        const json = (await res.json().catch(() => ({}))) as { reply?: string; error?: string };
        if (!res.ok || !json.reply?.trim()) {
          throw new Error(json.error || `Request failed (${res.status}).`);
        }
        return json.reply;
      };

      try {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          const offlineText = ensureOrderFormLink(
            buildOfflineEthanReply(q, context, orderFormUrl),
            orderFormUrl
          );
          setMessages((prev) =>
            prev.map((m) =>
              m.id === aiMsgId
                ? {
                    ...m,
                    text: offlineText,
                    isStreaming: false,
                    timestamp: new Date().toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    }),
                  }
                : m
            )
          );
          return;
        }

        let accumulated = '';
        let serverErrorMessage = '';

        try {
          const res = await fetch(resolveAiApiUrl('/api/ai-chat-stream'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestPayload),
          });

          const contentType = res.headers.get('content-type') || '';
          if (!res.ok) {
            let message = `Request failed (${res.status}).`;
            if (contentType.includes('application/json')) {
              const errBody = (await res.json().catch(() => ({}))) as { error?: string };
              if (errBody.error) message = errBody.error;
            }
            serverErrorMessage = message;
            throw new Error(message);
          }

          if (!contentType.includes('text/event-stream') || !res.body) {
            throw new Error('Streaming unavailable');
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let streamError = '';

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split('\n\n');
            buffer = frames.pop() || '';

            for (const frame of frames) {
              const line = frame.trim();
              if (!line.startsWith('data:')) continue;
              const jsonText = line.slice(5).trim();
              if (!jsonText) continue;
              try {
                const payload = JSON.parse(jsonText) as {
                  delta?: string;
                  done?: boolean;
                  error?: string;
                };
                if (payload.error) {
                  streamError = payload.error;
                } else if (payload.delta) {
                  accumulated += payload.delta;
                  const snapshot = accumulated;
                  setMessages((prev) =>
                    prev.map((m) => (m.id === aiMsgId ? { ...m, text: snapshot } : m))
                  );
                }
              } catch {
                // ignore malformed SSE chunk
              }
            }
          }

          if (streamError && !accumulated.trim()) {
            serverErrorMessage = streamError;
            throw new Error(streamError);
          }
        } catch (streamErr) {
          if (!accumulated.trim()) {
            // If server already gave an explicit API/config error, keep it unless fallback succeeds
            try {
              accumulated = await fetchJsonFallback(resolveAiApiUrl('/api/ai-chat'));
            } catch (jsonErr) {
              // If running Electron desktop on port 47615 with a local key, try local /api/ai-chat
              if (
                isDesktopOrAndroidRuntime() &&
                typeof window !== 'undefined' &&
                window.location.port === '47615'
              ) {
                try {
                  accumulated = await fetchJsonFallback('/api/ai-chat');
                } catch {
                  // Ignore lite-desktop 503 stub and handle original error below
                }
              }
              if (!accumulated.trim()) {
                const msg =
                  serverErrorMessage ||
                  (jsonErr instanceof Error ? jsonErr.message : '') ||
                  (streamErr instanceof Error ? streamErr.message : 'Unable to reach Ethan.');
                const isNetworkFailure =
                  jsonErr instanceof TypeError ||
                  streamErr instanceof TypeError ||
                  /failed to fetch|networkerror|load failed|network request failed/i.test(msg);
                if (isNetworkFailure) {
                  accumulated = buildOfflineEthanReply(q, context, orderFormUrl);
                } else {
                  throw new Error(msg);
                }
              }
            }
          }
        }

        if (!accumulated.trim()) {
          throw new Error('Ethan did not receive a reply. Please try again.');
        }

        const finalText = ensureOrderFormLink(accumulated, orderFormUrl);

        setMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? {
                  ...m,
                  text: finalText,
                  isStreaming: false,
                  timestamp: new Date().toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                }
              : m
          )
        );
      } catch (err) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === aiMsgId
              ? {
                  ...m,
                  text: `Sorry, I couldn't complete that request: ${
                    err instanceof Error ? err.message : String(err)
                  }`,
                  isStreaming: false,
                  dispatchOrder: undefined,
                }
              : m
          )
        );
      } finally {
        setLoading(false);
      }
    },
    [buildContext, orderFormUrl]
  );

  useEffect(() => {
    if (!autoRespond || !autoTriggerOrder) return;
    if (lastHandledTriggerRef.current === autoTriggerOrder.token) return;
    lastHandledTriggerRef.current = autoTriggerOrder.token;

    const { order, kind } = autoTriggerOrder;
    const currency = workbookData.profile?.currency || 'UGX';
    const totalLabel = formatMoney(order.total, currency);

    onRequestOpen?.();

    const formNote = safeOrderFormUrl
      ? ` MANDATORY: Always embed this exact Customer Ordering & Booking Google Form link in the reply: ${safeOrderFormUrl}`
      : '';

    const prompt =
      kind === 'refund'
        ? `Draft a short, reassuring customer message acknowledging that order ${order.orderNo} for ${order.customerName} (${order.quantity} × ${order.itemDescription}) has been cancelled/voided and a refund of ${formatMoney(order.refundAmount || order.total, currency)} (${order.paymentMethod || 'original payment method'}) has been recorded on ${order.refundDate || order.date}. Include our contact details.${formNote}`
        : `Draft a warm, concise customer reply acknowledging RECEIPT (do NOT confirm or approve the order!) of new ${order.channel} order request ${order.orderNo} from ${order.customerName}: ${order.quantity} × ${order.itemDescription}, estimated total ${totalLabel}, payment status "${order.paymentStatus || 'Unpaid'}"${order.paymentMethod && order.paymentMethod !== 'None' ? ` via ${order.paymentMethod}` : ''}${order.paymentRef ? ` (Ref: ${order.paymentRef})` : ''}${order.deliveryLocation ? `, delivery location: ${order.deliveryLocation}` : ''}${order.notes ? `, note/query: "${order.notes}"` : ''}. Share current remaining qty left for this item if it is in the catalog, answer any inquiry note, remind them cancelled paid orders qualify for automatic refunds, and clearly state: "Our team will review and confirm your order shortly."${formNote}`;

    const displayPrompt =
      kind === 'refund'
        ? `Auto-reply triggered for voided/refunded order ${order.orderNo} (${order.customerName})`
        : `Auto-reply (awaiting team confirmation) for ${order.channel} order ${order.orderNo} (${order.customerName})`;

    void sendQuestion(prompt, {
      displayPrompt,
      dispatchOrder: {
        orderNo: order.orderNo,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        customerEmail: order.customerEmail,
      },
    });
  }, [
    autoRespond,
    autoTriggerOrder,
    onRequestOpen,
    safeOrderFormUrl,
    sendQuestion,
    workbookData.profile?.currency,
  ]);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || !input.trim()) return;
    await sendQuestion(input);
  };

  if (!isOpen) return null;

  const quickPrompts = [
    'What grain items are currently in stock?',
    'Check low stock items',
    'Show recent online orders and payment status',
    'How can customers order via WhatsApp or Google Form?',
  ];

  return (
    <div className="fixed bottom-6 right-6 z-50 w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col h-[540px]">
      {/* Header */}
      <div className="px-4 py-3.5 bg-gradient-to-r from-[#184C35] to-teal-800 text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-emerald-300" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display font-bold text-sm leading-tight">Ethan</h3>
            <p className="text-[11px] text-emerald-200 truncate">
              Handles all replies · Team confirms orders
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setLinkBarOpen((v) => !v)}
            title={
              orderFormUrl
                ? 'Customer ordering form link attached (click to edit)'
                : 'Attach your customer ordering & booking form link'
            }
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              orderFormUrl
                ? 'bg-teal-400/25 text-teal-100 border border-teal-300/40'
                : 'bg-white/10 text-white/80 border border-white/20 hover:bg-white/20'
            }`}
          >
            <Link2 className="w-3 h-3" />
            <span>{orderFormUrl ? 'Form Linked' : 'Add Form'}</span>
          </button>
          <button
            type="button"
            onClick={toggleAutoRespond}
            title="Automatically generate instant replies when new online orders, queries, or refunds arrive (never confirms orders)"
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              autoRespond
                ? 'bg-emerald-400/25 text-emerald-100 border border-emerald-300/40'
                : 'bg-white/10 text-white/75 border border-white/20 hover:bg-white/20'
            }`}
          >
            <Zap className="w-3 h-3" />
            <span>{autoRespond ? 'Auto: ON' : 'Auto: OFF'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ethan"
            className="p-1 rounded-lg hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {linkBarOpen && (
        <div className="px-3.5 py-2.5 bg-emerald-50 border-b border-emerald-200/80 space-y-1.5">
          <div className="text-[10px] font-semibold text-emerald-950">
            Customer Ordering &amp; Booking Form Link (attached automatically by Ethan)
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="url"
              value={draftFormUrl}
              onChange={(e) => setDraftFormUrl(e.target.value)}
              placeholder="Paste your Google Form responder link (https://docs.google.com/forms/...)"
              className="flex-1 h-8 px-2.5 rounded-md bg-white border border-emerald-200 text-[11px] text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
            <button
              type="button"
              onClick={() => {
                const raw = draftFormUrl.trim();
                if (!raw) {
                  setLinkError('');
                  onOrderFormUrlChange?.('');
                  setLinkBarOpen(false);
                  return;
                }
                const validated = sanitizeHttpUrl(raw);
                if (!validated) {
                  setLinkError('Please enter a valid https:// Google Form link.');
                  return;
                }
                setLinkError('');
                onOrderFormUrlChange?.(validated);
                setLinkBarOpen(false);
              }}
              className="h-8 px-2.5 rounded-md bg-[#184C35] hover:bg-[#123828] text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
            >
              Save
            </button>
            {orderFormUrl && (
              <button
                type="button"
                onClick={() => {
                  setDraftFormUrl('');
                  setLinkError('');
                  onOrderFormUrlChange?.('');
                }}
                className="h-8 px-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-[#4E2B16] whitespace-nowrap cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          {linkError && <p className="text-[10px] font-semibold text-red-700">{linkError}</p>}
          <p className="text-[10px] text-emerald-900/80">
            Always embedded in every automatic reply from Ethan. Auto-filled when you create or open
            a form in Google Workspace → Google Forms.
          </p>
        </div>
      )}

      {/* Messages Feed */}
      <div className="flex-1 p-4 overflow-y-auto space-y-3.5 bg-slate-50/50">
        {messages.map((m) => {
          const cleanDigits = m.dispatchOrder?.customerPhone?.replace(/[^\d]/g, '') || '';
          const waHref =
            cleanDigits.length >= 7
              ? `https://wa.me/${cleanDigits}?text=${encodeURIComponent(m.text)}`
              : '';
          const mailHref = m.dispatchOrder?.customerEmail?.trim()
            ? `mailto:${encodeURIComponent(
                m.dispatchOrder.customerEmail.trim()
              )}?subject=${encodeURIComponent(
                `Order ${m.dispatchOrder.orderNo} — ${workbookData.profile?.businessName || 'Ethan Grain & Produce Store'}`
              )}&body=${encodeURIComponent(m.text)}`
            : '';

          return (
            <div
              key={m.id}
              className={`flex items-start gap-2.5 ${m.sender === 'user' ? 'flex-row-reverse' : ''}`}
            >
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs shrink-0 ${
                  m.sender === 'user' ? 'bg-teal-700 text-white' : 'bg-emerald-700 text-white'
                }`}
              >
                {m.sender === 'user' ? (
                  <User className="w-3.5 h-3.5" />
                ) : (
                  <Bot className="w-3.5 h-3.5" />
                )}
              </div>
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                  m.sender === 'user'
                    ? 'bg-teal-700 text-white rounded-tr-xs'
                    : 'bg-white border border-slate-200 text-[#1C0E05] shadow-xs rounded-tl-xs'
                }`}
              >
                {m.isStreaming && !m.text ? (
                  <div className="flex items-center gap-2 text-[#633A1E]">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-teal-700" />
                    <span>Responding instantly...</span>
                  </div>
                ) : (
                  <div className="whitespace-pre-wrap">
                    {m.sender === 'assistant' ? renderMessageWithLinks(m.text) : m.text}
                  </div>
                )}

                {m.sender === 'assistant' && !m.isStreaming && m.id !== 'welcome' && m.text && (
                  safeOrderFormUrl ? (
                    <a
                      href={safeOrderFormUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50/90 hover:bg-emerald-100 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold text-emerald-950 truncate">
                          Customer Ordering &amp; Booking Form
                        </div>
                        <div className="text-[9px] text-emerald-800 truncate">
                          {safeOrderFormUrl}
                        </div>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    </a>
                  ) : m.dispatchOrder ? (
                    <button
                      type="button"
                      onClick={() => setLinkBarOpen(true)}
                      className="mt-2.5 w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-dashed border-amber-300 bg-amber-50 hover:bg-amber-100 text-[10px] font-semibold text-amber-950 text-left cursor-pointer"
                    >
                      <span>Link your Google Form to embed it in replies</span>
                      <Link2 className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    </button>
                  ) : null
                )}

                {m.sender === 'assistant' && !m.isStreaming && m.dispatchOrder && m.text && (
                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopy(m.id, m.text)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-[#2E170A] cursor-pointer"
                    >
                      {copiedId === m.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-700" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Reply</span>
                        </>
                      )}
                    </button>
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-[10px] font-semibold text-emerald-900"
                      >
                        <WhatsAppIcon branded className="w-3.5 h-3.5 shrink-0" />
                        <span>Send WhatsApp</span>
                      </a>
                    )}
                    {mailHref && (
                      <a
                        href={mailHref}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[10px] font-semibold text-blue-900"
                      >
                        <Mail className="w-3 h-3 text-blue-700" />
                        <span>Send Email</span>
                      </a>
                    )}
                  </div>
                )}

                <div
                  className={`text-[9px] mt-1 text-right ${
                    m.sender === 'user' ? 'text-teal-200' : 'text-[#633A1E]'
                  }`}
                >
                  {m.timestamp}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Quick Prompt Chips (Instant Auto-Send) */}
      <div className="px-3 py-2 bg-white border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto">
        {quickPrompts.map((p) => (
          <button
            key={p}
            type="button"
            disabled={loading}
            onClick={() => void sendQuestion(p)}
            className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-emerald-50 disabled:opacity-50 text-[11px] font-medium text-[#3E200F] hover:text-emerald-900 whitespace-nowrap transition-colors cursor-pointer border border-slate-200 shrink-0"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Input Form */}
      <form onSubmit={handleSend} className="p-3 bg-white border-t border-slate-200 flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about qty left, prices, orders..."
          className="flex-1 h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="h-9 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          Send
        </button>
      </form>
    </div>
  );
};
