/** Rozana ke tools: Bottle/crate/cylinder deposit, Chhutta khata, Rozana delivery khata. */
import React, { useMemo, useState } from 'react';
import { CalendarDays, Coins, Milk, Minus, Package2, Plus, Send, Trash2 } from 'lucide-react';
import {
  addDays,
  chhuttaBalances,
  dayKey,
  depositBalances,
  itemsOut,
  subBalance,
  subMonth,
  subQtyOn,
  type ChhuttaEntry,
  type DepositEntry,
  type Subscription,
} from '../../lib/tools';
import { AddButton, Empty, Field, fmtDay, NameInput, phoneFor, Pill, rs, sendWa, Sheet, Shell, Stats, toPaise, today, useT, type ToolProps } from './kit';

type Back = { onBack: () => void };

/* ========================= Bottle / crate / cylinder ========================= */

const COMMON_ITEMS = ['Cold drink bottle', 'Doodh crate', 'Gas cylinder', 'Paani jar (20L)', 'Dahi dabba', 'Beer crate'];

export const DepositTool: React.FC<ToolProps & Back> = (p) => {
  const L = useT(p.lang);
  const [form, setForm] = useState<null | { dir: 1 | -1; name?: string; item?: string }>(null);
  const entries = p.api.tools.deposits;
  const bals = depositBalances(entries);
  const out = itemsOut(entries);
  const held = bals.reduce((s, b) => s + b.deposit_held_paise, 0);
  return (
    <Shell
      title={L('Bottle, crate, cylinder', 'Bottles, crates, cylinders', 'बोतल, क्रेट, सिलेंडर')}
      sub={L('Kisne kitne liye, kitne lautaye, deposit kitni', 'Who took how many, returned, deposit held', 'किसने कितने लिए, कितने लौटाए')}
      onBack={p.onBack}
      backLabel={L('Wapas', 'Back', 'वापस')}
      action={<AddButton onClick={() => setForm({ dir: 1 })} label={L('Diya', 'Given', 'दिया')} />}
    >
      <Stats
        items={[
          { label: L('Bahar gaye', 'Out with customers', 'बाहर गए'), value: String(out.reduce((s, x) => s + Math.max(0, x.qty), 0)), tone: 'amber' },
          { label: L('Grahak', 'Customers', 'ग्राहक'), value: String(new Set(bals.filter((b) => b.qty_out > 0).map((b) => b.customer_name.toLowerCase())).size) },
          { label: L('Deposit paas mein', 'Deposit held', 'डिपॉज़िट पास में'), value: rs(held), tone: 'brand' },
        ]}
      />
      {out.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {out.map((x) => (
            <span key={x.item} className="px-3 py-1.5 rounded-xl bg-white border border-line text-sm font-bold text-ink">
              {x.item}: <span className="text-amber-700">{x.qty}</span>
            </span>
          ))}
        </div>
      )}
      {bals.length === 0 ? (
        <Empty icon={<Package2 className="w-6 h-6" />} title={L('Sab wapas aa gaye', 'Nothing out', 'सब वापस आ गए')} text={L('Jab grahak bottle, crate ya cylinder le jaaye, "Diya" dabayein. Lautane par "Wapas" dabayein.', 'Tap "Given" when a customer takes a bottle or crate, "Returned" when it comes back.', 'जब ग्राहक बोतल ले जाए, "दिया" दबाएँ।')} />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {bals.map((b) => (
            <div key={`${b.customer_name}|${b.item}`} className="ds-card p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-ink truncate">{b.customer_name}</p>
                  <p className="text-xs text-muted">{b.item} · {fmtDay(b.last_date, p.lang)}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className={`text-xl font-extrabold tabular-nums ${b.qty_out > 0 ? 'text-amber-700' : 'text-ink'}`}>{b.qty_out}</p>
                  {b.deposit_held_paise !== 0 && <p className="text-[11px] text-muted">{L('deposit', 'deposit', 'डिपॉज़िट')} {rs(b.deposit_held_paise)}</p>}
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-1.5">
                <button className="ds-btn ds-btn-secondary px-2 text-xs" onClick={() => setForm({ dir: -1, name: b.customer_name, item: b.item })}>
                  <Minus className="w-3.5 h-3.5" /> {L('Wapas', 'Returned', 'वापस')}
                </button>
                <button className="ds-btn ds-btn-secondary px-2 text-xs" onClick={() => setForm({ dir: 1, name: b.customer_name, item: b.item })}>
                  <Plus className="w-3.5 h-3.5" /> {L('Aur diye', 'More', 'और दिए')}
                </button>
                <button
                  className="ds-btn ds-btn-secondary px-2 text-xs"
                  onClick={() =>
                    sendWa(
                      phoneFor(p.customers, b.customer_name),
                      L(
                        `Namaste ${b.customer_name} ji 🙏 ${p.profile.name} se. Aapke paas hamare ${b.qty_out} ${b.item} hain. Agli baar aate waqt le aaiye. Dhanyavaad!`,
                        `Hello ${b.customer_name} 🙏 from ${p.profile.name}. You have ${b.qty_out} of our ${b.item}. Please bring them on your next visit. Thanks!`,
                        `नमस्ते ${b.customer_name} जी 🙏 आपके पास हमारे ${b.qty_out} ${b.item} हैं। अगली बार लेते आइए।`,
                      ),
                    )
                  }
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {form && <DepositForm {...p} dir={form.dir} name={form.name} item={form.item} onClose={() => setForm(null)} />}
    </Shell>
  );
};

const DepositForm: React.FC<ToolProps & { dir: 1 | -1; name?: string; item?: string; onClose: () => void }> = (p) => {
  const L = useT(p.lang);
  const [name, setName] = useState(p.name ?? '');
  const [item, setItem] = useState(p.item ?? COMMON_ITEMS[0]);
  const [qty, setQty] = useState('1');
  const [dep, setDep] = useState('');
  const known = useMemo(() => [...new Set([...COMMON_ITEMS, ...p.api.tools.deposits.map((d) => d.item)])], [p.api.tools.deposits]);
  const q = Math.max(0, Math.round(Number(qty) || 0));
  return (
    <Sheet title={p.dir === 1 ? L('Grahak ko diya', 'Given to customer', 'ग्राहक को दिया') : L('Grahak ne lautaya', 'Returned by customer', 'ग्राहक ने लौटाया')} onClose={p.onClose} closeLabel={L('Band karein', 'Close', 'बंद करें')}>
      <Field label={L('Grahak', 'Customer', 'ग्राहक')}>
        <NameInput value={name} onChange={setName} customers={p.customers} placeholder={L('Naam', 'Name', 'नाम')} autoFocus={!p.name} />
      </Field>
      <Field label={L('Kya', 'Item', 'क्या')}>
        <input className="ds-input" list="ds-dep-items" value={item} onChange={(e) => setItem(e.target.value)} />
        <datalist id="ds-dep-items">
          {known.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={L('Kitne', 'How many', 'कितने')}>
          <input className="ds-input" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Field label={p.dir === 1 ? L('Deposit liya ₹', 'Deposit taken ₹', 'डिपॉज़िट लिया ₹') : L('Deposit lautaya ₹', 'Deposit refunded ₹', 'डिपॉज़िट लौटाया ₹')}>
          <input className="ds-input" inputMode="decimal" value={dep} onChange={(e) => setDep(e.target.value)} placeholder="0" />
        </Field>
      </div>
      <button
        disabled={!name.trim() || !item.trim() || q <= 0}
        className="ds-btn ds-btn-primary w-full py-3"
        onClick={() => {
          p.api.add('deposits', { customer_name: name.trim(), phone: phoneFor(p.customers, name), item: item.trim(), qty: q * p.dir, deposit_paise: (toPaise(dep) ?? 0) * p.dir, date: today() } as Omit<DepositEntry, 'id' | 'created_at'>);
          p.onClose();
        }}
      >
        {L('Save karein', 'Save', 'सेव करें')}
      </button>
    </Sheet>
  );
};

/* ================================ Chhutta khata ================================ */

export const ChhuttaTool: React.FC<ToolProps & Back> = (p) => {
  const L = useT(p.lang);
  const [name, setName] = useState('');
  const [amt, setAmt] = useState('');
  const [note, setNote] = useState('');
  const bals = chhuttaBalances(p.api.tools.chhutta);
  const owe = bals.filter((b) => b.paise > 0).reduce((s, b) => s + b.paise, 0);
  const get = -bals.filter((b) => b.paise < 0).reduce((s, b) => s + b.paise, 0);
  const save = (sign: 1 | -1) => {
    const paise = toPaise(amt);
    if (!name.trim() || !paise) return;
    p.api.add('chhutta', { customer_name: name.trim(), paise: paise * sign, note: note.trim(), date: today() } as Omit<ChhuttaEntry, 'id' | 'created_at'>);
    setAmt('');
    setNote('');
    setName('');
  };
  const settle = (customer: string) =>
    p.api.tools.chhutta.forEach((e) => {
      if (!e.settled && e.customer_name.trim().toLowerCase() === customer.toLowerCase()) p.api.update('chhutta', e.id, { settled: true });
    });
  return (
    <Shell title={L('Chhutta khata', 'Small change', 'छुट्टा खाता')} sub={L('₹2-₹10 ke chhutte ka hisaab, agli baar adjust', 'Track small change and adjust next time', '₹2-₹10 के छुट्टे का हिसाब')} onBack={p.onBack} backLabel={L('Wapas', 'Back', 'वापस')}>
      <Stats
        items={[
          { label: L('Grahakon ko dena', 'You owe customers', 'ग्राहकों को देना'), value: rs(owe), tone: 'amber' },
          { label: L('Grahakon se lena', 'Customers owe you', 'ग्राहकों से लेना'), value: rs(get), tone: 'brand' },
        ]}
      />
      <div className="ds-card p-4 space-y-3">
        <div className="grid grid-cols-[1fr_6rem] gap-2">
          <NameInput value={name} onChange={setName} customers={p.customers} placeholder={L('Grahak ka naam', 'Customer name', 'ग्राहक का नाम')} />
          <input className="ds-input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="₹5" aria-label="₹" />
        </div>
        <input className="ds-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('Note: toffee di, chhutta nahi tha', 'Note: gave toffee, no change', 'नोट')} />
        <div className="grid grid-cols-2 gap-2">
          <button className="ds-btn ds-btn-secondary" onClick={() => save(1)} disabled={!name.trim() || !toPaise(amt)}>
            {L('Grahak ko dena hai', 'I owe them', 'ग्राहक को देना है')}
          </button>
          <button className="ds-btn ds-btn-primary" onClick={() => save(-1)} disabled={!name.trim() || !toPaise(amt)}>
            {L('Grahak se lena hai', 'They owe me', 'ग्राहक से लेना है')}
          </button>
        </div>
      </div>
      {bals.length === 0 ? (
        <Empty icon={<Coins className="w-6 h-6" />} title={L('Koi chhutta baaki nahi', 'All settled', 'कोई छुट्टा बाकी नहीं')} text={L('"₹3 baad mein le lena" — aise chhote hisaab yahan likhiye, bhoolenge nahi.', 'Note small change you owe or are owed — nothing gets forgotten.', 'छोटे हिसाब यहाँ लिखिए।')} />
      ) : (
        <div className="ds-card divide-y divide-line">
          {bals.map((b) => (
            <div key={b.customer_name} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-bold text-ink truncate">{b.customer_name}</p>
                <p className={`text-xs font-bold ${b.paise > 0 ? 'text-amber-700' : 'text-brand-800'}`}>{b.paise > 0 ? L(`${rs(b.paise)} dena hai`, `You owe ${rs(b.paise)}`, `${rs(b.paise)} देना है`) : L(`${rs(-b.paise)} lena hai`, `Owes you ${rs(-b.paise)}`, `${rs(-b.paise)} लेना है`)}</p>
              </div>
              <button className="ds-btn ds-btn-secondary text-xs px-3" onClick={() => settle(b.customer_name)}>
                {L('Hisaab barabar', 'Settled', 'हिसाब बराबर')}
              </button>
            </div>
          ))}
        </div>
      )}
    </Shell>
  );
};

/* ============================== Rozana delivery ============================== */

const PRESETS: Array<{ item: string; unit: string; rate: number }> = [
  { item: 'Doodh', unit: 'litre', rate: 60 },
  { item: 'Akhbaar', unit: 'copy', rate: 6 },
  { item: 'Tiffin', unit: 'dabba', rate: 90 },
  { item: 'Paani jar', unit: 'jar', rate: 40 },
];

export const DeliveryTool: React.FC<ToolProps & Back> = (p) => {
  const L = useT(p.lang);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const subs = p.api.tools.subs;
  const t = today();
  const active = subs.filter((s) => !s.stopped_at || s.stopped_at > t);
  const sel = subs.find((s) => s.id === openId);
  const due = subs.reduce((s, x) => s + Math.max(0, subBalance(x, t)), 0);
  return (
    <Shell
      title={L('Rozana delivery khata', 'Daily delivery', 'रोज़ाना डिलीवरी खाता')}
      sub={L('Doodh, akhbaar, tiffin, paani — mahine ka bill apne aap', 'Milk, paper, tiffin, water — monthly bill made for you', 'दूध, अख़बार, टिफ़िन, पानी')}
      onBack={p.onBack}
      backLabel={L('Wapas', 'Back', 'वापस')}
      action={<AddButton onClick={() => setAdding(true)} label={L('Naya grahak', 'New customer', 'नया ग्राहक')} />}
    >
      <Stats
        items={[
          { label: L('Chalu grahak', 'Active', 'चालू ग्राहक'), value: String(active.length) },
          { label: L('Aaj ki delivery', "Today's delivery", 'आज की डिलीवरी'), value: String(active.reduce((s, x) => s + subQtyOn(x, t), 0)) },
          { label: L('Lena baaki', 'Due', 'लेना बाकी'), value: rs(due), tone: 'amber' },
        ]}
      />
      {subs.length === 0 ? (
        <Empty icon={<Milk className="w-6 h-6" />} title={L('Pehla grahak jodein', 'Add the first customer', 'पहला ग्राहक जोड़ें')} text={L('Roz ki delivery apne aap gin li jaayegi. "Aaj nahi chahiye" ek tap mein. Mahine ke ant mein bill WhatsApp par.', 'Daily deliveries count themselves. Skip a day with one tap. Monthly bill on WhatsApp.', 'रोज़ की डिलीवरी अपने आप गिनी जाएगी।')} />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {subs.map((s) => {
            const q = subQtyOn(s, t);
            const bal = subBalance(s, t);
            const stopped = s.stopped_at && s.stopped_at <= t;
            return (
              <div key={s.id} className="ds-card p-3.5">
                <button className="w-full text-left" onClick={() => setOpenId(s.id)}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-ink truncate">{s.customer_name}</p>
                      <p className="text-xs text-muted">
                        {s.item} · {s.qty} {s.unit} · {rs(s.rate_paise)}/{s.unit}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-extrabold tabular-nums text-ink">{rs(Math.max(0, bal))}</p>
                      <p className="text-[11px] text-muted">{L('baaki', 'due', 'बाकी')}</p>
                    </div>
                  </div>
                </button>
                {stopped ? (
                  <div className="mt-2"><Pill tone="muted">{L('Band', 'Stopped', 'बंद')}</Pill></div>
                ) : (
                  <div className="mt-3 flex items-center gap-1.5">
                    <span className="text-xs font-bold text-muted mr-auto">{L('Aaj', 'Today', 'आज')}:</span>
                    <button className="ds-icon-btn bg-surface-2" aria-label="−" onClick={() => p.api.update('subs', s.id, (x) => ({ ...x, changes: { ...x.changes, [t]: Math.max(0, q - (x.unit === 'litre' ? 0.5 : 1)) } }))}>
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className={`w-12 text-center font-extrabold tabular-nums ${q === 0 ? 'text-rose-600' : 'text-ink'}`}>{q}</span>
                    <button className="ds-icon-btn bg-surface-2" aria-label="+" onClick={() => p.api.update('subs', s.id, (x) => ({ ...x, changes: { ...x.changes, [t]: q + (x.unit === 'litre' ? 0.5 : 1) } }))}>
                      <Plus className="w-4 h-4" />
                    </button>
                    <button className={`ds-btn text-xs px-2.5 py-1.5 ${q === 0 ? 'ds-btn-secondary' : 'bg-rose-50 text-rose-700'}`} onClick={() => p.api.update('subs', s.id, (x) => ({ ...x, changes: { ...x.changes, [t]: q === 0 ? x.qty : 0 } }))}>
                      {q === 0 ? L('Wapas chalu', 'Resume', 'चालू') : L('Aaj nahi', 'Skip today', 'आज नहीं')}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {adding && <SubForm {...p} onClose={() => setAdding(false)} />}
      {sel && <SubDetail {...p} sub={sel} onClose={() => setOpenId(null)} />}
    </Shell>
  );
};

const SubForm: React.FC<ToolProps & { onClose: () => void }> = (p) => {
  const L = useT(p.lang);
  const [name, setName] = useState('');
  const [preset, setPreset] = useState(0);
  const [item, setItem] = useState(PRESETS[0].item);
  const [unit, setUnit] = useState(PRESETS[0].unit);
  const [qty, setQty] = useState('1');
  const [rate, setRate] = useState(String(PRESETS[0].rate));
  const [start, setStart] = useState(today());
  const [off, setOff] = useState<number[]>([]);
  const days = [L('Ra', 'Su', 'र'), L('So', 'Mo', 'सो'), L('Ma', 'Tu', 'मं'), L('Bu', 'We', 'बु'), L('Gu', 'Th', 'गु'), L('Shu', 'Fr', 'शु'), L('Sha', 'Sa', 'श')];
  const r = toPaise(rate);
  const q = Number(qty);
  return (
    <Sheet title={L('Naya delivery grahak', 'New delivery customer', 'नया डिलीवरी ग्राहक')} onClose={p.onClose} closeLabel={L('Band karein', 'Close', 'बंद करें')}>
      <Field label={L('Grahak', 'Customer', 'ग्राहक')}>
        <NameInput value={name} onChange={setName} customers={p.customers} placeholder={L('Naam / ghar no.', 'Name / house no.', 'नाम / घर नं.')} autoFocus />
      </Field>
      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((x, i) => (
          <button
            key={x.item}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${preset === i ? 'bg-brand-900 text-white border-brand-900' : 'bg-white border-line text-muted'}`}
            onClick={() => {
              setPreset(i);
              setItem(x.item);
              setUnit(x.unit);
              setRate(String(x.rate));
            }}
          >
            {x.item}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label={L('Cheez', 'Item', 'चीज़')}>
          <input className="ds-input" value={item} onChange={(e) => setItem(e.target.value)} />
        </Field>
        <Field label={L('Roz kitna', 'Daily qty', 'रोज़ कितना')}>
          <input className="ds-input" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
        </Field>
        <Field label={`₹/${unit}`}>
          <input className="ds-input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
        </Field>
      </div>
      <Field label={L('Shuru', 'Start', 'शुरू')}>
        <input type="date" className="ds-input" value={start} onChange={(e) => setStart(e.target.value)} />
      </Field>
      <Field label={L('Har hafte chhutti', 'Weekly off', 'हर हफ़्ते छुट्टी')}>
        <div className="flex gap-1">
          {days.map((d, i) => (
            <button key={i} type="button" onClick={() => setOff((o) => (o.includes(i) ? o.filter((x) => x !== i) : [...o, i]))} className={`flex-1 py-2 rounded-lg text-xs font-bold border ${off.includes(i) ? 'bg-rose-50 border-rose-200 text-rose-700' : 'bg-white border-line text-muted'}`}>
              {d}
            </button>
          ))}
        </div>
      </Field>
      <button
        disabled={!name.trim() || !item.trim() || !r || !(q > 0)}
        className="ds-btn ds-btn-primary w-full py-3"
        onClick={() => {
          p.api.add('subs', { customer_name: name.trim(), phone: phoneFor(p.customers, name), item: item.trim(), unit, qty: q, rate_paise: r!, start, changes: {}, off_days: off, paid: [] } as Omit<Subscription, 'id' | 'created_at'>);
          p.onClose();
        }}
      >
        {L('Save karein', 'Save', 'सेव करें')}
      </button>
    </Sheet>
  );
};

const SubDetail: React.FC<ToolProps & { sub: Subscription; onClose: () => void }> = (p) => {
  const L = useT(p.lang);
  const s = p.sub;
  const [month, setMonth] = useState(today().slice(0, 7));
  const m = subMonth(s, month);
  const bal = subBalance(s);
  const [pay, setPay] = useState(String(Math.max(0, bal) / 100));
  const first = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).getDay();
  const monthName = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString(p.lang === 'hindi' ? 'hi-IN' : 'en-IN', { month: 'long', year: 'numeric' });
  const shift = (n: number) => {
    const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1);
    setMonth(dayKey(d).slice(0, 7));
  };
  const bill = L(
    `🧾 ${p.profile.name}\n${s.customer_name} ji — ${monthName}\n${s.item}: ${m.qty} ${s.unit} × ${rs(s.rate_paise)} = ${rs(m.amount_paise)}\nKul baaki: ${rs(Math.max(0, bal))}${p.profile.upi_id ? `\nUPI: ${p.profile.upi_id}` : ''}\nDhanyavaad 🙏`,
    `🧾 ${p.profile.name}\n${s.customer_name} — ${monthName}\n${s.item}: ${m.qty} ${s.unit} × ${rs(s.rate_paise)} = ${rs(m.amount_paise)}\nTotal due: ${rs(Math.max(0, bal))}${p.profile.upi_id ? `\nUPI: ${p.profile.upi_id}` : ''}\nThank you 🙏`,
    `🧾 ${p.profile.name}\n${s.customer_name} जी — ${monthName}\n${s.item}: ${m.qty} ${s.unit} × ${rs(s.rate_paise)} = ${rs(m.amount_paise)}\nकुल बाकी: ${rs(Math.max(0, bal))}\nधन्यवाद 🙏`,
  );
  return (
    <Sheet title={s.customer_name} onClose={p.onClose} closeLabel={L('Band karein', 'Close', 'बंद करें')}>
      <div className="flex items-center justify-between">
        <button className="ds-btn ds-btn-ghost px-2" onClick={() => shift(-1)}>‹</button>
        <p className="font-bold text-ink flex items-center gap-1.5"><CalendarDays className="w-4 h-4 text-brand" /> {monthName}</p>
        <button className="ds-btn ds-btn-ghost px-2" onClick={() => shift(1)} disabled={month >= today().slice(0, 7)}>›</button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {Array.from({ length: first }).map((_, i) => (
          <span key={`b${i}`} />
        ))}
        {m.days.map((d) => {
          const future = d.day > today();
          return (
            <button
              key={d.day}
              disabled={future || d.day < s.start}
              onClick={() => p.api.update('subs', s.id, (x) => ({ ...x, changes: { ...x.changes, [d.day]: subQtyOn(x, d.day) === 0 ? x.qty : 0 } }))}
              className={`aspect-square rounded-lg text-[11px] leading-tight flex flex-col items-center justify-center border ${future || d.day < s.start ? 'border-transparent text-line-strong' : d.qty === 0 ? 'bg-rose-50 border-rose-100 text-rose-700' : 'bg-brand-50 border-brand-100 text-brand-900'}`}
            >
              <span className="font-bold">{Number(d.day.slice(8))}</span>
              {!future && d.day >= s.start && <span>{d.qty || '×'}</span>}
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-muted">{L('Din par tap karein: delivery hui / nahi hui', 'Tap a day to mark delivered / skipped', 'दिन पर टैप करें')}</p>
      <Stats
        items={[
          { label: L('Is mahine', 'This month', 'इस महीने'), value: `${m.qty} ${s.unit}` },
          { label: L('Bill', 'Bill', 'बिल'), value: rs(m.amount_paise), tone: 'brand' },
          { label: L('Kul baaki', 'Total due', 'कुल बाकी'), value: rs(Math.max(0, bal)), tone: bal > 0 ? 'amber' : 'ink' },
        ]}
      />
      <button className="ds-btn ds-btn-wa w-full" onClick={() => sendWa(s.phone || phoneFor(p.customers, s.customer_name), bill)}>
        <Send className="w-4 h-4" /> {L('Bill WhatsApp par bhejein', 'Send bill on WhatsApp', 'बिल व्हाट्सऐप पर भेजें')}
      </button>
      <div className="flex gap-2">
        <input className="ds-input" inputMode="decimal" value={pay} onChange={(e) => setPay(e.target.value)} aria-label="₹" />
        <button
          className="ds-btn ds-btn-primary shrink-0"
          onClick={() => {
            const paise = toPaise(pay);
            if (paise) p.api.update('subs', s.id, (x) => ({ ...x, paid: [...x.paid, { date: today(), paise }] }));
            setPay('');
          }}
        >
          {L('Paisa mila', 'Got paid', 'पैसा मिला')}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {s.stopped_at ? (
          <button className="ds-btn ds-btn-secondary" onClick={() => p.api.update('subs', s.id, { stopped_at: undefined })}>
            {L('Phir chalu karein', 'Restart', 'फिर चालू करें')}
          </button>
        ) : (
          <button className="ds-btn ds-btn-secondary" onClick={() => p.api.update('subs', s.id, { stopped_at: addDays(today(), 1) })}>
            {L('Kal se band', 'Stop from tomorrow', 'कल से बंद')}
          </button>
        )}
        <button
          className="ds-btn ds-btn-ghost text-rose-600"
          onClick={() => {
            if (window.confirm(L('Yeh grahak hata dein?', 'Delete this customer?', 'यह ग्राहक हटा दें?'))) {
              p.api.remove('subs', s.id);
              p.onClose();
            }
          }}
        >
          <Trash2 className="w-4 h-4" /> {L('Hatayein', 'Delete', 'हटाएँ')}
        </button>
      </div>
    </Sheet>
  );
};
