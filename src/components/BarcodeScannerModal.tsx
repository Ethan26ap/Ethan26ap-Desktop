import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Flashlight,
  ImageUp,
  Link2,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { BrowserCodeReader, BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  categoryEmoji,
  findInventoryItemByBarcode,
  formatAmountUG,
  playScanBeep,
} from '../lib/ugandaPos';
import type { CurrencyCode, InventoryItem } from '../types/workbook';
import type { CartLineInput } from '../lib/posService';
import { inputClass } from './FormPrimitives';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  inventory: InventoryItem[];
  stockLeftById: Map<string, number>;
  cart: CartLineInput[];
  currency: CurrencyCode;
  canManageStock?: boolean;
  onAddToCart: (item: InventoryItem) => void;
  onUpdateCartQty: (itemId: string, nextQty: number) => void;
  onGoToRestock?: (itemId: string) => void;
  onSearchCatalog?: (query: string) => void;
  onLinkBarcodeToItem?: (item: InventoryItem, barcode: string) => Promise<InventoryItem | void>;
}

interface ScanLookupState {
  code: string;
  format?: string;
  matchedItemId: string | null;
  status: 'added' | 'ready' | 'out_of_stock' | 'not_found';
  scannedAt: string;
}

interface NativeBarcodeResult {
  rawValue?: string;
  format?: string;
}

interface NativeBarcodeDetector {
  detect: (source: HTMLVideoElement | HTMLImageElement | ImageBitmap) => Promise<NativeBarcodeResult[]>;
}

interface WindowWithBarcodeDetector extends Window {
  BarcodeDetector?: {
    new (options?: { formats?: string[] }): NativeBarcodeDetector;
    getSupportedFormats?: () => Promise<string[]>;
  };
}

const SUPPORTED_ZXING_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.ITF,
  BarcodeFormat.CODABAR,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.DATA_MATRIX,
];

const NATIVE_BARCODE_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'code_93',
  'itf',
  'codabar',
  'qr_code',
  'data_matrix',
];

function createReader(): BrowserMultiFormatReader {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_ZXING_FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints, {
    delayBetweenScanAttempts: 180,
    delayBetweenScanSuccess: 900,
  });
}

function describeCameraError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = `${name} ${msg}`.toLowerCase();

  if (lower.includes('notallowed') || lower.includes('permission')) {
    return 'Camera access was blocked. Allow camera permission in your browser bar, or use Scan Image / Manual Entry below.';
  }
  if (lower.includes('notfound') || lower.includes('devicesnotfound') || lower.includes('overconstrained')) {
    return 'No working camera was detected on this device. You can still upload a barcode photo or enter a SKU manually below.';
  }
  if (lower.includes('notreadable') || lower.includes('trackstarterror')) {
    return 'Camera is currently in use by another app or tab. Close the other camera stream and click Retry Camera.';
  }
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Live camera requires HTTPS or localhost. Use Scan Image or Manual Entry below.';
  }
  return msg || 'Unable to start the camera. You can still scan from an image or enter a barcode below.';
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  onClose,
  inventory,
  stockLeftById,
  cart,
  currency,
  canManageStock = true,
  onAddToCart,
  onUpdateCartQty,
  onGoToRestock,
  onSearchCatalog,
  onLinkBarcodeToItem,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const nativeTimerRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const readerRef = useRef<BrowserMultiFormatReader | null>(null);

  const [cameraStatus, setCameraStatus] = useState<'idle' | 'starting' | 'active' | 'paused' | 'error'>('idle');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [autoAdd, setAutoAdd] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const [lookup, setLookup] = useState<ScanLookupState | null>(null);
  const [recentScans, setRecentScans] = useState<ScanLookupState[]>([]);
  const [linkItemId, setLinkItemId] = useState('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkMessage, setLinkMessage] = useState<string | null>(null);

  const getQtyLeft = useCallback(
    (item: InventoryItem): number => stockLeftById.get(item.id) ?? (Number(item.quantity) || 0),
    [stockLeftById]
  );

  const stopCamera = useCallback(() => {
    if (nativeTimerRef.current !== null) {
      window.clearInterval(nativeTimerRef.current);
      nativeTimerRef.current = null;
    }
    try {
      controlsRef.current?.stop();
    } catch {
      // Ignore cleanup errors
    }
    controlsRef.current = null;

    const video = videoRef.current;
    if (video && video.srcObject) {
      const stream = video.srcObject as MediaStream;
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      video.srcObject = null;
    }
    try {
      BrowserCodeReader.releaseAllStreams();
    } catch {
      // Ignore release errors
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const processDetectedCode = useCallback(
    (rawCode: string, formatLabel?: string, bypassCooldown = false) => {
      const code = rawCode.trim();
      if (!code) return;

      const now = Date.now();
      if (
        !bypassCooldown &&
        lastScanRef.current.code.toLowerCase() === code.toLowerCase() &&
        now - lastScanRef.current.at < 1500
      ) {
        return;
      }
      lastScanRef.current = { code, at: now };

      setLinkMessage(null);
      const matched = findInventoryItemByBarcode(inventory, code);
      const scannedAt = new Date().toLocaleTimeString('en-UG', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });

      let nextState: ScanLookupState;
      if (!matched) {
        nextState = {
          code,
          format: formatLabel,
          matchedItemId: null,
          status: 'not_found',
          scannedAt,
        };
      } else {
        const left = getQtyLeft(matched);
        if (left <= 0) {
          nextState = {
            code,
            format: formatLabel,
            matchedItemId: matched.id,
            status: 'out_of_stock',
            scannedAt,
          };
        } else if (autoAdd) {
          onAddToCart(matched);
          nextState = {
            code,
            format: formatLabel,
            matchedItemId: matched.id,
            status: 'added',
            scannedAt,
          };
        } else {
          nextState = {
            code,
            format: formatLabel,
            matchedItemId: matched.id,
            status: 'ready',
            scannedAt,
          };
        }
      }

      if (soundEnabled) {
        playScanBeep();
      }
      setLookup(nextState);
      setRecentScans((prev) => {
        const filtered = prev.filter((entry) => entry.code.toLowerCase() !== code.toLowerCase());
        return [nextState, ...filtered].slice(0, 5);
      });

      if (!matched && inventory.length > 0 && !linkItemId) {
        setLinkItemId(inventory[0].id);
      }
    },
    [inventory, getQtyLeft, autoAdd, onAddToCart, soundEnabled, linkItemId]
  );

  const processDetectedRef = useRef(processDetectedCode);
  useEffect(() => {
    processDetectedRef.current = processDetectedCode;
  }, [processDetectedCode]);

  const isPausedRef = useRef(isPaused);
  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  const startCamera = useCallback(
    async (explicitDeviceId?: string) => {
      stopCamera();
      if (!open) return;

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraStatus('error');
        setCameraError(
          'Live camera API is unavailable in this browser. Use Scan Image or Manual Entry below.'
        );
        return;
      }

      setCameraStatus('starting');
      setCameraError(null);

      try {
        const reader = readerRef.current || createReader();
        readerRef.current = reader;

        const targetDeviceId = explicitDeviceId !== undefined ? explicitDeviceId : selectedDeviceId;
        const videoConstraints: MediaTrackConstraints = targetDeviceId
          ? {
              deviceId: { exact: targetDeviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            }
          : {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            };

        const videoEl = videoRef.current;
        if (!videoEl) {
          setCameraStatus('error');
          setCameraError('Camera preview element is not ready.');
          return;
        }

        const controls = await reader.decodeFromConstraints(
          { video: videoConstraints, audio: false },
          videoEl,
          (result) => {
            if (isPausedRef.current || !result) return;
            const raw = result.getText();
            const fmt = BarcodeFormat[result.getBarcodeFormat()];
            if (raw) {
              processDetectedRef.current(raw, fmt);
            }
          }
        );

        controlsRef.current = controls;
        setCameraStatus(isPausedRef.current ? 'paused' : 'active');

        try {
          const allDevices = await BrowserCodeReader.listVideoInputDevices();
          setDevices(allDevices);
          const stream = videoEl.srcObject as MediaStream | null;
          const activeTrack = stream?.getVideoTracks()?.[0];
          const activeSettings = activeTrack?.getSettings?.();
          if (activeSettings?.deviceId && !selectedDeviceId) {
            setSelectedDeviceId(activeSettings.deviceId);
          }
          const caps = activeTrack?.getCapabilities?.() as
            | (MediaTrackCapabilities & { torch?: boolean })
            | undefined;
          setTorchSupported(Boolean(caps?.torch || controls.switchTorch));
        } catch {
          // Device enumeration/capabilities are optional enhancements
        }

        // Parallel native BarcodeDetector loop for faster 1D barcode recognition on Chrome/Android/Edge
        const w = window as WindowWithBarcodeDetector;
        if (w.BarcodeDetector) {
          try {
            const supported = w.BarcodeDetector.getSupportedFormats
              ? await w.BarcodeDetector.getSupportedFormats()
              : NATIVE_BARCODE_FORMATS;
            const activeFormats = NATIVE_BARCODE_FORMATS.filter((f) => supported.includes(f));
            if (activeFormats.length > 0) {
              const detector = new w.BarcodeDetector({ formats: activeFormats });
              let detecting = false;
              nativeTimerRef.current = window.setInterval(() => {
                if (detecting || isPausedRef.current) return;
                const el = videoRef.current;
                if (!el || el.readyState < 2 || el.videoWidth === 0) return;
                detecting = true;
                detector
                  .detect(el)
                  .then((codes) => {
                    if (isPausedRef.current || !codes || codes.length === 0) return;
                    const first = codes.find((c) => c.rawValue && c.rawValue.trim().length > 0);
                    if (first?.rawValue) {
                      processDetectedRef.current(
                        first.rawValue,
                        first.format ? first.format.toUpperCase() : undefined
                      );
                    }
                  })
                  .catch(() => {
                    // Ignore transient detection failures
                  })
                  .finally(() => {
                    detecting = false;
                  });
              }, 160);
            }
          } catch {
            // Native BarcodeDetector unavailable; ZXing continues seamlessly
          }
        }
      } catch (err) {
        stopCamera();
        setCameraStatus('error');
        setCameraError(describeCameraError(err));
      }
    },
    [open, selectedDeviceId, stopCamera]
  );

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCameraStatus('idle');
      setCameraError(null);
      setIsPaused(false);
      setLinkMessage(null);
      return;
    }

    void startCamera();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stopCamera();
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCameraChange = (deviceId: string) => {
    setSelectedDeviceId(deviceId);
    setIsPaused(false);
    void startCamera(deviceId);
  };

  const handleSwitchNextCamera = () => {
    if (devices.length <= 1) return;
    const currentIndex = devices.findIndex((d) => d.deviceId === selectedDeviceId);
    const nextDevice = devices[(currentIndex + 1) % devices.length];
    if (nextDevice) {
      handleCameraChange(nextDevice.deviceId);
    }
  };

  const handleToggleTorch = async () => {
    const nextTorch = !torchOn;
    try {
      const videoEl = videoRef.current;
      const track = (videoEl?.srcObject as MediaStream | null)?.getVideoTracks()?.[0];
      if (track && typeof track.applyConstraints === 'function') {
        await track.applyConstraints({
          advanced: [{ torch: nextTorch } as MediaTrackConstraintSet],
        });
        setTorchOn(nextTorch);
        return;
      }
      if (controlsRef.current?.switchTorch) {
        await controlsRef.current.switchTorch(nextTorch);
        setTorchOn(nextTorch);
      }
    } catch {
      setTorchSupported(false);
      setTorchOn(false);
    }
  };

  const handleTogglePause = () => {
    setIsPaused((prev) => {
      const next = !prev;
      if (cameraStatus === 'active' || cameraStatus === 'paused') {
        setCameraStatus(next ? 'paused' : 'active');
      }
      return next;
    });
  };

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    processDetectedCode(manualCode, 'MANUAL', true);
    setManualCode('');
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageBusy(true);
    setCameraError(null);
    const url = URL.createObjectURL(file);
    try {
      const reader = readerRef.current || createReader();
      readerRef.current = reader;
      const result = await reader.decodeFromImageUrl(url);
      const raw = result.getText();
      const fmt = BarcodeFormat[result.getBarcodeFormat()];
      if (raw) {
        processDetectedCode(raw, fmt, true);
      } else {
        setCameraError('Could not read a barcode from that image. Try a sharper, well-lit photo.');
      }
    } catch {
      setCameraError('No barcode was detected in the selected image. Try cropping closer to the barcode.');
    } finally {
      URL.revokeObjectURL(url);
      setImageBusy(false);
    }
  };

  const matchedItem = useMemo(
    () => (lookup?.matchedItemId ? inventory.find((i) => i.id === lookup.matchedItemId) || null : null),
    [inventory, lookup]
  );

  const matchedQtyLeft = matchedItem ? getQtyLeft(matchedItem) : 0;
  const matchedCartLine = matchedItem ? cart.find((c) => c.item.id === matchedItem.id) || null : null;
  const totalCartLines = cart.length;
  const totalCartUnits = cart.reduce((sum, l) => sum + l.quantity, 0);

  const handleLinkBarcode = async () => {
    if (!lookup || !linkItemId || !onLinkBarcodeToItem) return;
    const targetItem = inventory.find((i) => i.id === linkItemId);
    if (!targetItem) return;
    setLinkBusy(true);
    setLinkMessage(null);
    try {
      const updated = await onLinkBarcodeToItem(targetItem, lookup.code);
      const resolvedItem = updated || targetItem;
      const left = getQtyLeft(resolvedItem);
      if (left > 0 && autoAdd) {
        onAddToCart(resolvedItem);
      }
      setLookup({
        ...lookup,
        matchedItemId: resolvedItem.id,
        status: left <= 0 ? 'out_of_stock' : autoAdd ? 'added' : 'ready',
      });
      setLinkMessage(`Linked barcode ${lookup.code} to ${resolvedItem.name} (${resolvedItem.sku}).`);
    } catch (err) {
      setLinkMessage(err instanceof Error ? err.message : 'Unable to link barcode right now.');
    } finally {
      setLinkBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="barcode-scanner-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="bg-[#14532D] border-b-2 border-[#D49B1A] px-5 py-3.5 flex items-center justify-between gap-3 text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <ScanBarcode className="w-5 h-5 shrink-0 text-emerald-100" />
            <div className="min-w-0">
              <h2
                id="barcode-scanner-modal-title"
                className="font-display text-base font-bold tracking-tight truncate"
              >
                Camera Barcode Scanner
              </h2>
              <p className="text-[11px] text-emerald-100/90 truncate">
                Instant product lookup by SKU, EAN/UPC barcode, or QR tag
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline font-mono text-xs text-emerald-100 tabular-nums whitespace-nowrap">
              Order: {totalCartLines} {totalCartLines === 1 ? 'line' : 'lines'} ({totalCartUnits}{' '}
              {totalCartUnits === 1 ? 'unit' : 'units'})
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close barcode scanner"
              className="p-2 rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Scanner Controls Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              {devices.length > 1 && (
                <>
                  <select
                    value={selectedDeviceId}
                    onChange={(e) => handleCameraChange(e.target.value)}
                    aria-label="Select camera device"
                    className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-[#1C0E05] focus:outline-none focus:ring-2 focus:ring-[#166534]/30 max-w-[200px]"
                  >
                    {devices.map((d, idx) => (
                      <option key={d.deviceId || idx} value={d.deviceId}>
                        {d.label || `Camera ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleSwitchNextCamera}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1C0E05] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#166534]" />
                    <span>Flip Camera</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleTogglePause}
                disabled={cameraStatus !== 'active' && cameraStatus !== 'paused'}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-[#1C0E05] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isPaused ? (
                  <>
                    <Play className="w-3.5 h-3.5 text-[#166534]" />
                    <span>Resume Scan</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5 text-[#4E2B16]" />
                    <span>Pause Scan</span>
                  </>
                )}
              </button>

              {torchSupported && (
                <button
                  type="button"
                  onClick={() => void handleToggleTorch()}
                  aria-pressed={torchOn}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    torchOn
                      ? 'bg-amber-600 border-amber-600 text-white'
                      : 'bg-white border-slate-200 text-[#1C0E05] hover:bg-slate-50'
                  }`}
                >
                  <Flashlight className="w-3.5 h-3.5" />
                  <span>{torchOn ? 'Flash On' : 'Flash'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={imageBusy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-[#1C0E05] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ImageUp className="w-3.5 h-3.5 text-[#166534]" />
                <span>{imageBusy ? 'Reading Image...' : 'Scan Image'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleImageUpload(e)}
                className="hidden"
              />
            </div>

            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#2E170A] cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={autoAdd}
                  onChange={(e) => setAutoAdd(e.target.checked)}
                  className="w-4 h-4 accent-[#166534]"
                />
                <span>Auto-add to order</span>
              </label>

              <button
                type="button"
                onClick={() => setSoundEnabled((prev) => !prev)}
                aria-label={soundEnabled ? 'Mute scan beep' : 'Enable scan beep'}
                title={soundEnabled ? 'Scan beep on' : 'Scan beep muted'}
                className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#4E2B16] cursor-pointer"
              >
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-[#166534]" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                )}
              </button>
            </div>
          </div>

          {/* Two-Column Body: Camera Viewfinder + Instant Lookup Result */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: Camera Viewport & Manual Fallback */}
            <div className="lg:col-span-7 space-y-3">
              <div className="relative rounded-xl overflow-hidden bg-slate-950 border border-slate-200 aspect-[4/3] flex items-center justify-center">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  autoPlay
                  className="w-full h-full object-cover"
                />

                {/* Scanning Frame Guide */}
                {(cameraStatus === 'active' || cameraStatus === 'paused') && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                    <div className="relative w-full max-w-[290px] aspect-[16/10] border border-white/25 rounded-lg bg-slate-950/10">
                      <span className="absolute -top-0.5 -left-0.5 w-5 h-5 border-t-2 border-l-2 border-emerald-400 rounded-tl-md" />
                      <span className="absolute -top-0.5 -right-0.5 w-5 h-5 border-t-2 border-r-2 border-emerald-400 rounded-tr-md" />
                      <span className="absolute -bottom-0.5 -left-0.5 w-5 h-5 border-b-2 border-l-2 border-emerald-400 rounded-bl-md" />
                      <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 border-b-2 border-r-2 border-emerald-400 rounded-br-md" />
                      {!isPaused && (
                        <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 h-px bg-emerald-400/80" />
                      )}
                    </div>
                  </div>
                )}

                {cameraStatus === 'starting' && (
                  <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-2 text-white px-6 text-center">
                    <Camera className="w-8 h-8 text-emerald-300" />
                    <div className="text-sm font-semibold">Starting camera...</div>
                    <p className="text-xs text-slate-300 max-w-xs">
                      Accept the camera permission prompt if asked by your browser.
                    </p>
                  </div>
                )}

                {cameraStatus === 'paused' && (
                  <div className="absolute inset-0 bg-slate-950/55 flex flex-col items-center justify-center gap-2 text-white px-6 text-center">
                    <Pause className="w-7 h-7 text-amber-300" />
                    <div className="text-sm font-semibold">Scanner Paused</div>
                    <button
                      type="button"
                      onClick={handleTogglePause}
                      className="mt-1 px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                    >
                      Resume Camera Scan
                    </button>
                  </div>
                )}

                {cameraStatus === 'error' && (
                  <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center gap-3 text-white px-6 text-center">
                    <AlertTriangle className="w-8 h-8 text-amber-400" />
                    <div className="text-sm font-semibold">Camera Unavailable</div>
                    <p className="text-xs text-slate-300 max-w-sm leading-relaxed">
                      {cameraError}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => void startCamera()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry Camera</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                      >
                        <ImageUp className="w-3.5 h-3.5" />
                        <span>Scan Image</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {cameraError && cameraStatus !== 'error' && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  {cameraError}
                </div>
              )}

              {/* Manual Fallback Entry */}
              <form onSubmit={handleManualLookup} className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <ScanBarcode className="w-4 h-4 text-[#166534] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="Or type / paste barcode or SKU (e.g. GRN-101)"
                    aria-label="Manual barcode or SKU lookup"
                    className={`${inputClass} pl-9 font-mono`}
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Lookup
                </button>
              </form>
            </div>

            {/* Right: Instant Product Lookup Panel */}
            <div className="lg:col-span-5 space-y-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3 min-h-[260px] flex flex-col justify-between">
                {!lookup ? (
                  <div className="my-auto text-center space-y-2 py-6">
                    <ScanBarcode className="w-8 h-8 text-[#166534] mx-auto" />
                    <div className="text-sm font-bold text-[#1C0E05]">
                      Ready for Instant Lookup
                    </div>
                    <p className="text-xs text-[#4E2B16] leading-relaxed">
                      Align any EAN-13, UPC, Code 128, or QR barcode inside the frame. Products match against your Inventory SKU and barcode notes automatically.
                    </p>
                  </div>
                ) : matchedItem ? (
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] text-[#633A1E] flex flex-wrap items-center gap-1.5">
                          <span aria-hidden="true">{categoryEmoji(matchedItem.category)}</span>
                          <span>{matchedItem.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-semibold text-[#1C0E05]">
                            {matchedItem.sku}
                          </span>
                          {lookup.format && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{lookup.format}</span>
                            </>
                          )}
                        </div>
                        <h3 className="font-display text-base font-bold text-[#1C0E05] leading-snug mt-1">
                          {matchedItem.name}
                        </h3>
                      </div>
                    </div>

                    <div className="text-[11px] font-mono text-[#4E2B16] break-all">
                      Scanned: {lookup.code} · {lookup.scannedAt}
                    </div>

                    <div className="pt-2.5 border-t border-slate-200 grid grid-cols-2 gap-3">
                      <div>
                        <div className="text-[11px] text-[#633A1E]">Selling Price</div>
                        <div className="font-mono text-lg font-bold text-[#14532D] tabular-nums">
                          {formatAmountUG(matchedItem.sellingPrice, currency)}
                        </div>
                        <div className="text-[11px] text-[#633A1E]">per {matchedItem.unit}</div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#633A1E]">Stock Left</div>
                        <div
                          className={`font-mono text-lg font-bold tabular-nums ${
                            matchedQtyLeft <= 0
                              ? 'text-rose-700'
                              : matchedQtyLeft <= matchedItem.reorderLevel
                              ? 'text-amber-700'
                              : 'text-[#1C0E05]'
                          }`}
                        >
                          {matchedQtyLeft}
                        </div>
                        <div className="text-[11px] text-[#633A1E]">{matchedItem.unit} available</div>
                      </div>
                    </div>

                    {lookup.status === 'added' && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>
                          Added to order · {matchedCartLine?.quantity ?? 1} {matchedItem.unit} in cart
                        </span>
                      </div>
                    )}

                    {linkMessage && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                        {linkMessage}
                      </div>
                    )}

                    {matchedQtyLeft <= 0 ? (
                      <div className="space-y-2 pt-1">
                        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                          <span>Out of stock. Restock via Stock Purchases before selling.</span>
                        </div>
                        {onGoToRestock && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onGoToRestock(matchedItem.id);
                            }}
                            className="w-full py-2.5 px-4 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold cursor-pointer"
                          >
                            Restock {matchedItem.name}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2 pt-1">
                        {matchedCartLine ? (
                          <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
                            <span className="text-xs font-semibold text-[#1C0E05]">
                              In Current Order
                            </span>
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateCartQty(matchedItem.id, matchedCartLine.quantity - 1)
                                }
                                aria-label="Decrease quantity in order"
                                className="w-8 h-8 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 inline-flex items-center justify-center text-[#1C0E05] cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-10 text-center font-mono text-sm font-bold tabular-nums text-[#14532D]">
                                {matchedCartLine.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={matchedCartLine.quantity >= matchedQtyLeft}
                                onClick={() =>
                                  onUpdateCartQty(matchedItem.id, matchedCartLine.quantity + 1)
                                }
                                aria-label="Increase quantity in order"
                                className="w-8 h-8 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 inline-flex items-center justify-center text-[#1C0E05] cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              onAddToCart(matchedItem);
                              setLookup((prev) => (prev ? { ...prev, status: 'added' } : prev));
                            }}
                            className="w-full py-2.5 px-4 rounded-lg bg-[#14532D] hover:bg-[#166534] text-white text-xs font-bold transition-colors cursor-pointer"
                          >
                            + Add {matchedItem.name} to Order
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={onClose}
                          className="w-full py-2.5 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#1C0E05] text-xs font-semibold transition-colors cursor-pointer"
                        >
                          Done &amp; Return to Checkout
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-1">
                      <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>Barcode Not Linked Yet</span>
                      </div>
                      <div className="font-mono text-xs text-amber-950 break-all">
                        {lookup.code}
                        {lookup.format ? ` · ${lookup.format}` : ''}
                      </div>
                      <p className="text-[11px] text-amber-800 leading-relaxed">
                        No inventory item has this SKU or barcode yet. Link it to an existing item below so future scans add it instantly.
                      </p>
                    </div>

                    {onLinkBarcodeToItem && canManageStock && inventory.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <label className="block text-[11px] font-semibold text-[#3E200F]">
                          Link Barcode to Existing Product
                        </label>
                        <select
                          value={linkItemId}
                          onChange={(e) => setLinkItemId(e.target.value)}
                          className={inputClass}
                        >
                          {inventory.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name} ({item.sku}) — {formatAmountUG(item.sellingPrice, currency)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={linkBusy || !linkItemId}
                          onClick={() => void handleLinkBarcode()}
                          className="w-full py-2.5 px-4 rounded-lg bg-[#14532D] hover:bg-[#166534] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>
                            {linkBusy
                              ? 'Saving Barcode...'
                              : autoAdd
                              ? 'Link Barcode & Add to Order'
                              : 'Save Barcode to Product'}
                          </span>
                        </button>
                      </div>
                    )}

                    {linkMessage && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                        {linkMessage}
                      </div>
                    )}

                    {onSearchCatalog && (
                      <button
                        type="button"
                        onClick={() => {
                          onSearchCatalog(lookup.code);
                          onClose();
                        }}
                        className="w-full py-2 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1C0E05] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Search className="w-3.5 h-3.5 text-[#166534]" />
                        <span>Search Catalog with This Code</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Recent Scans in Session */}
              {recentScans.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                  <div className="text-[11px] font-semibold text-[#3E200F]">Recent Scans</div>
                  <div className="divide-y divide-slate-100">
                    {recentScans.map((entry) => {
                      const item = entry.matchedItemId
                        ? inventory.find((i) => i.id === entry.matchedItemId)
                        : null;
                      return (
                        <button
                          key={`${entry.code}-${entry.scannedAt}`}
                          type="button"
                          onClick={() => {
                            setLookup(entry);
                            setLinkMessage(null);
                          }}
                          className="w-full py-1.5 text-left flex items-center justify-between gap-2 text-xs hover:bg-slate-50 rounded px-1.5 cursor-pointer"
                        >
                          <span className="min-w-0 truncate font-medium text-[#1C0E05]">
                            {item ? item.name : entry.code}
                          </span>
                          <span className="font-mono text-[11px] text-[#633A1E] shrink-0 tabular-nums">
                            {item ? item.sku : 'Unmatched'} · {entry.scannedAt}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
