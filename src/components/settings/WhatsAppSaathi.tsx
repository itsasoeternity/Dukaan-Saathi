/**
 * Settings card: link the owner's WhatsApp to the shop bot, and turn the 9 pm report on or off.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { MessageCircle, Link2, Moon, Unlink, Loader2, Crown, Mic } from 'lucide-react';
import { waApi, type WaStatus } from '../../services/account';
import { useL } from '../../lib/i18n';

export const WhatsAppSaathi: React.FC<{ mode: 'shop' | 'demo'; onStatus?: (s: WaStatus | null) => void; onNeedPremium?: () => void }> = ({ mode, onStatus, onNeedPremium }) => {
  const L = useL();
  const [st, setSt] = useState<WaStatus | null>(null);
  const [code, setCode] = useState<{ code: string; url: string; bot_number: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (mode !== 'shop') return;
    try {
      const s = await waApi.status();
      setSt(s);
      onStatus?.(s);
      if (s.link) setCode(null);
    } catch {
      // offline
    }
  }, [mode, onStatus]);
  useEffect(() => {
    load();
  }, [load]);
  // While a code is shown, check every few seconds whether the owner has sent it.
  useEffect(() => {
    if (!code) return;
    const t = window.setInterval(load, 4000);
    return () => window.clearInterval(t);
  }, [code, load]);

  const getCode = async () => {
    setBusy(true);
    setErr(null);
    try {
      setCode(await waApi.code());
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 402) onNeedPremium?.();
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const examples = ['Sharma ji 500 udhaar', 'Gupta ji 2 kilo cheeni, 3 Maggi udhaar', 'Sunita ne 300 diye', 'report', 'stock'];

  return (
    <section id="wa-saathi" className="rounded-3xl border border-emerald-200 ds-soft p-5 space-y-4 scroll-mt-24">
      <div className="flex items-start gap-3">
        <span className="w-11 h-11 rounded-2xl bg-wa text-brand-900 flex items-center justify-center shrink-0">
          <MessageCircle className="w-6 h-6" />
        </span>
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-extrabold text-brand-900 flex items-center gap-2 flex-wrap">
            WhatsApp Saathi
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 flex items-center gap-1">
              <Crown className="w-3 h-3" /> Premium
            </span>
          </h3>
          <p className="text-xs text-muted">
            {L(
              'App khole bina, apne WhatsApp se khata chalaiye. Likhiye ya voice note bhejiye — entry ho jayegi, stock kam hoga aur naya baaki turant reply mein aayega. Roz raat 9 baje din ki report bhi.',
              'Run your khata from WhatsApp without opening the app. Type or send a voice note — the entry is saved, stock goes down and the new balance comes back instantly. Plus a report every night at 9.',
              'ऐप खोले बिना, अपने व्हाट्सऐप से खाता चलाइए। लिखिए या वॉइस नोट भेजिए — एंट्री हो जाएगी, स्टॉक कम होगा और नया बाकी तुरंत जवाब में आएगा। रोज़ रात 9 बजे दिन की रिपोर्ट भी।',
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {examples.map((x) => (
          <span key={x} className="px-2.5 py-1 rounded-full bg-white border border-line text-[11px] font-semibold text-ink flex items-center gap-1">
            {x === examples[0] && <Mic className="w-3 h-3 text-brand" />}“{x}”
          </span>
        ))}
      </div>

      {mode === 'demo' ? (
        <p className="text-xs text-muted">{L('Demo mein yeh band hai. Login karke chalu karein.', 'Not available in the demo. Log in to turn it on.', 'डेमो में यह बंद है। लॉगिन करके चालू करें।')}</p>
      ) : !st ? (
        <p className="text-xs text-muted flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> {L('Dekh rahe hain...', 'Checking...', 'देख रहे हैं...')}
        </p>
      ) : !st.enabled ? (
        <p className="text-xs p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
          {L(
            'WhatsApp bot abhi chalu nahi hua hai (admin ko WhatsApp Business API jodna hai). Tab tak Home par "Aaj ki report" ko WhatsApp button se bhej sakte hain.',
            'The WhatsApp bot is not switched on yet (the admin needs to connect the WhatsApp Business API). Meanwhile, send "Today\'s report" from Home with the WhatsApp button.',
            'व्हाट्सऐप बॉट अभी चालू नहीं हुआ है (एडमिन को व्हाट्सऐप बिज़नेस API जोड़ना है)। तब तक होम पर "आज की रिपोर्ट" को व्हाट्सऐप बटन से भेज सकते हैं।',
          )}
        </p>
      ) : st.link ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-line">
            <div>
              <p className="text-xs text-muted">{L('Juda hua number', 'Linked number', 'जुड़ा हुआ नंबर')}</p>
              <p className="text-sm font-black text-ink">+{st.link.phone}</p>
            </div>
            <a href={`https://wa.me/${st.bot_number}?text=help`} target="_blank" rel="noreferrer" className="ds-btn ds-btn-primary text-xs">
              <MessageCircle className="w-4 h-4" /> {L('Chat kholein', 'Open chat', 'चैट खोलें')}
            </a>
          </div>
          <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-white border border-line cursor-pointer">
            <span className="flex items-center gap-2 text-sm font-bold text-ink">
              <Moon className="w-4 h-4 text-indigo-600" /> {L('Roz raat 9 baje report', 'Report every night at 9', 'रोज़ रात 9 बजे रिपोर्ट')}
            </span>
            <input
              type="checkbox"
              className="w-5 h-5 accent-emerald-600"
              checked={st.link.report}
              onChange={async (e) => {
                const on = e.target.checked;
                setSt({ ...st, link: { ...st.link!, report: on } });
                await waApi.setReport(on).catch(() => load());
                onStatus?.({ ...st, link: { ...st.link!, report: on } });
              }}
            />
          </label>
          {!st.report_template && (
            <p className="text-[11px] text-muted">
              {L('Report tabhi aati hai jab aapne pichhle 24 ghante mein bot ko koi message bheja ho (WhatsApp ka niyam).', 'The report arrives when you have messaged the bot in the last 24 hours (a WhatsApp rule).', 'रिपोर्ट तभी आती है जब आपने पिछले 24 घंटे में बॉट को कोई मैसेज भेजा हो (व्हाट्सऐप का नियम)।')}
            </p>
          )}
          <button
            onClick={async () => {
              if (!confirm(L('WhatsApp number hatayein? Phir WhatsApp se entry nahi hogi.', 'Unlink this WhatsApp number? Entries from WhatsApp will stop.', 'व्हाट्सऐप नंबर हटाएँ? फिर व्हाट्सऐप से एंट्री नहीं होगी।'))) return;
              await waApi.unlink().catch(() => undefined);
              load();
            }}
            className="text-xs font-bold text-rose-600 flex items-center gap-1"
          >
            <Unlink className="w-3.5 h-3.5" /> {L('Number hatayein', 'Unlink number', 'नंबर हटाएँ')}
          </button>
        </div>
      ) : code ? (
        <div className="space-y-3 p-4 rounded-2xl bg-white border border-line text-center">
          <p className="text-xs text-muted">{L('Apne WhatsApp se yeh bhejiye (15 minute ke andar):', 'Send this from your WhatsApp (within 15 minutes):', 'अपने व्हाट्सऐप से यह भेजिए (15 मिनट के अंदर):')}</p>
          <p className="text-2xl font-black tracking-widest text-brand-900">JODO {code.code}</p>
          <p className="text-xs text-muted">{L('Number', 'To', 'नंबर')}: +{code.bot_number}</p>
          <a href={code.url} target="_blank" rel="noreferrer" className="ds-btn ds-btn-primary w-full justify-center">
            <MessageCircle className="w-4 h-4" /> {L('WhatsApp kholkar bhejein', 'Open WhatsApp and send', 'व्हाट्सऐप खोलकर भेजें')}
          </a>
          <p className="text-[11px] text-muted flex items-center justify-center gap-1">
            <Loader2 className="w-3 h-3 animate-spin" /> {L('Bhejte hi yahan "jud gaya" dikhega', 'This updates as soon as you send it', 'भेजते ही यहाँ "जुड़ गया" दिखेगा')}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <button onClick={getCode} disabled={busy} className="ds-btn ds-btn-primary">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />} {L('Mera WhatsApp jodein', 'Link my WhatsApp', 'मेरा व्हाट्सऐप जोड़ें')}
          </button>
          {err && <p className="text-xs font-bold text-rose-600">{err}</p>}
        </div>
      )}
    </section>
  );
};
