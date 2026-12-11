/**
 * Admin only: the shop's "khata kholo" QR. Customers scan it, fill name and number, and the request
 * reaches the shop (the owner taps Accept). Shops cannot make or change this QR themselves.
 */
import React, { useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, QrCode, RefreshCw, Copy } from 'lucide-react';
import { adminApi } from '../services/account';

export const AdminJoinQr: React.FC<{ shopId: string; shopName: string }> = ({ shopId, shopName }) => {
  const [url, setUrl] = useState('');
  const [img, setImg] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const make = async (renew = false) => {
    if (renew && !window.confirm('Naya QR banayein? Admin ka pichhla QR kaam karna band kar dega.')) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await adminApi.joinQr(shopId, renew);
      setUrl(r.url);
      setImg(await QRCode.toDataURL(r.url, { width: 640, margin: 2, color: { dark: '#064E3B', light: '#FFFFFF' } }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'QR nahi bana');
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    const a = document.createElement('a');
    a.href = img;
    a.download = `${shopName.replace(/[^\w-]+/g, '-')}-khata-qr.png`;
    a.click();
  };

  const print = () => {
    const w = window.open('', '_blank');
    if (!w) return;
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(shopName)} QR</title>
<style>body{font-family:system-ui,sans-serif;text-align:center;padding:32px;color:#064E3B}h1{font-size:34px;margin:0 0 6px}p{font-size:20px;margin:4px 0}img{width:70%;max-width:420px;margin:18px auto;display:block}</style></head>
<body><h1>${esc(shopName)}</h1><p><b>📒 Apna khata kholein</b></p><p>QR scan karein, naam aur number bharein</p><img src="${img}" alt="QR"/><p style="font-size:14px;color:#5F7A6E">Dukaan Saathi</p>
<script>window.onload=()=>{window.print()}</script></body></html>`);
    w.document.close();
  };

  return (
    <div className="p-4 rounded-2xl border border-line bg-white space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-extrabold text-sm flex items-center gap-1.5">
            <QrCode className="w-4 h-4" /> Khata QR (grahak khud judte hain)
          </p>
          <p className="text-muted mt-0.5">Sirf admin bana sakta hai. Print karke dukaan par lagwaiye. Request dukaan ke app mein aati hai.</p>
        </div>
        {!img && (
          <button onClick={() => make(false)} disabled={busy} className="px-3 py-2 rounded-xl bg-brand-900 text-white font-bold shrink-0 disabled:opacity-50">
            {busy ? 'Ban raha hai...' : 'QR dikhayein'}
          </button>
        )}
      </div>
      {err && <p className="font-bold text-rose-600">{err}</p>}
      {img && (
        <div className="flex flex-col sm:flex-row gap-4 items-center">
          <img src={img} alt={`${shopName} khata QR`} className="w-44 h-44 rounded-xl border border-line" />
          <div className="space-y-2 w-full min-w-0">
            <p className="break-all text-muted">{url}</p>
            <div className="flex flex-wrap gap-2">
              <button onClick={print} className="px-3 py-2 rounded-xl bg-brand-900 text-white font-bold flex items-center gap-1">
                <Printer className="w-3.5 h-3.5" /> Poster print
              </button>
              <button onClick={download} className="px-3 py-2 rounded-xl border border-line-strong font-bold flex items-center gap-1">
                <Download className="w-3.5 h-3.5" /> Download
              </button>
              <button onClick={() => navigator.clipboard?.writeText(url)} className="px-3 py-2 rounded-xl border border-line-strong font-bold flex items-center gap-1">
                <Copy className="w-3.5 h-3.5" /> Link copy
              </button>
              <button onClick={() => make(true)} disabled={busy} className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 font-bold flex items-center gap-1">
                <RefreshCw className="w-3.5 h-3.5" /> Naya QR
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
