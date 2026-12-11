/**
 * Barcode scanner. Uses the phone/laptop camera with the browser's built-in BarcodeDetector (Chrome on
 * Android and desktop). Where that is not available, or the camera is refused, the owner can type the code
 * or use a USB barcode gun (it types into the box and presses Enter).
 */
import React, { useEffect, useRef, useState } from 'react';
import { ScanBarcode, X } from 'lucide-react';
import { useL } from '../../lib/i18n';

type Detector = { detect: (src: CanvasImageSource) => Promise<Array<{ rawValue: string }>> };

function makeDetector(): Detector | null {
  const BD = (globalThis as unknown as { BarcodeDetector?: new (o?: { formats: string[] }) => Detector }).BarcodeDetector;
  if (!BD) return null;
  try {
    return new BD({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'] });
  } catch {
    return null;
  }
}

export const BarcodeScanner: React.FC<{ onCode: (code: string) => void; onClose: () => void; title?: string }> = ({ onCode, onClose, title }) => {
  const L = useL();
  const video = useRef<HTMLVideoElement>(null);
  const [typed, setTyped] = useState('');
  const [camState, setCamState] = useState<'starting' | 'on' | 'none'>('starting');
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;

  useEffect(() => {
    const detector = makeDetector();
    if (!detector || !navigator.mediaDevices?.getUserMedia) {
      setCamState('none');
      return;
    }
    let stream: MediaStream | null = null;
    let stop = false;
    let timer: number | undefined;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stop || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        setCamState('on');
        const tick = async () => {
          if (stop || !video.current) return;
          try {
            const found = await detector.detect(video.current);
            const code = found.find((f) => f.rawValue)?.rawValue;
            if (code) {
              navigator.vibrate?.(60);
              onCodeRef.current(code.trim());
              return;
            }
          } catch {
            // frame not ready yet
          }
          timer = window.setTimeout(tick, 250);
        };
        tick();
      } catch {
        setCamState('none');
      }
    })();
    return () => {
      stop = true;
      if (timer) window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-white w-full max-w-sm rounded-3xl shadow-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-sm text-brand-900 flex items-center gap-2">
            <ScanBarcode className="w-4 h-4" /> {title ?? L('Barcode scan', 'Scan barcode', 'बारकोड स्कैन')}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600" aria-label={L('Band karein', 'Close', 'बंद करें')}>
            <X className="w-4 h-4" />
          </button>
        </div>
        {camState !== 'none' && (
          <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3]">
            <video ref={video} className="w-full h-full object-cover" playsInline muted />
            <div className="absolute inset-x-6 top-1/2 h-0.5 bg-rose-500/80 shadow-[0_0_8px_rgba(244,63,94,0.9)]" />
            {camState === 'starting' && <p className="absolute inset-0 flex items-center justify-center text-white text-xs">{L('Camera khul raha hai...', 'Opening camera...', 'कैमरा खुल रहा है...')}</p>}
          </div>
        )}
        <p className="text-[11px] text-muted">
          {camState === 'none'
            ? L('Is browser mein camera se scan nahi hota. Code likhein ya USB scanner chalayein.', 'Camera scanning is not available in this browser. Type the code or use a USB scanner.', 'इस ब्राउज़र में कैमरा से स्कैन नहीं होता। कोड लिखें या USB स्कैनर चलाएँ।')
            : L('Barcode laal line par rakhein. USB scanner bhi chalega.', 'Hold the barcode on the red line. A USB scanner works too.', 'बारकोड लाल लाइन पर रखें। USB स्कैनर भी चलेगा।')}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim()) onCode(typed.trim());
          }}
          className="flex gap-2"
        >
          <input
            autoFocus={camState === 'none'}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            inputMode="numeric"
            placeholder={L('Barcode number', 'Barcode number', 'बारकोड नंबर')}
            className="flex-1 p-2.5 rounded-xl border border-line-strong text-sm"
          />
          <button type="submit" className="px-4 rounded-xl bg-brand-900 text-white text-xs font-bold">
            {L('Dhoondho', 'Find', 'खोजें')}
          </button>
        </form>
      </div>
    </div>
  );
};
