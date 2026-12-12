/** Paise wale tools: Udhaar kisht, Tyohaar bachat yojana, Galla milao, Scheme / claim tracker. */
import React, { useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Coins, Gift, PiggyBank, Send, Trash2, Wallet } from 'lucide-react';
import type { Bill } from '../../types';
import {
  addDays,
  claimTotals,
  emiSchedule,
  emiStatus,
  gallaDiff,
  gallaExpected,
  memberStatus,
  savingsKishtsTotal,
  schemeTotals,
  type Claim,
  type ClaimKind,
  type EmiPlan,
  type SavingsScheme,
} from '../../lib/tools';
import {
  AddButton,
  customerIdFor,
  Empty,
  Field,
  fmtDay,
  NameInput,
  phoneFor,
  Pill,
  Row,
  rs,
  sendWa,
  Sheet,
  Shell,
  Stats,
  toPaise,
  today,
  useT,
  type ToolProps,
} from './kit';

type Back = { onBack: () => void };

function balances(transactions: ToolProps['transactions']) {
  const m = new Map<string, number>();
  for (const t of transactions) {
    if (t.book === 'self' || !t.customer_id) continue;
    const d = t.type === 'credit' ? t.amount_paise : t.type === 'payment' ? -t.amount_paise : 0;
    m.set(t.customer_id, (m.get(t.customer_id) ?? 0) + d);
  }
  return m;
}

/* ================================ Udhaar kisht ================================ */

export const KishtTool: React.FC<ToolProps & Back> = (p) => {
  const L = useT(p.lang);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const plans = p.api.tools.emis;
  const t = today();
  const rows = plans.map((pl) => ({ pl, st: emiStatus(pl, t) }));
  const active = rows.filter((r) => !r.st.done);
  const overdue = active.filter((r) => r.st.overdue_paise > 0);
  const sel = rows.find((r) => r.pl.id === open);

  return (
    <Shell
      title={L('Udhaar ki kisht', 'Credit instalments', 'उधार की किश्त')}
      sub={L('Bada udhaar chhoti kishton mein — har kisht ka reminder', 'Split a big due into small instalments, with reminders', 'बड़ा उधार छोटी किश्तों में')}
      onBack={p.onBack}
      backLabel={L('Wapas', 'Back', 'वापस')}
      action={<AddButton onClick={() => setAdding(true)} label={L('Nayi kisht', 'New plan', 'नई किश्त')} />}
    >
      <Stats
        items={[
          { label: L('Chalu plan', 'Active plans', 'चालू प्लान'), value: String(active.length) },
          { label: L('Baaki raqam', 'Left to collect', 'बाकी रकम'), value: rs(active.reduce((s, r) => s + r.st.left_paise, 0)), tone: 'brand' },
          { label: L('Kisht chhooti', 'Overdue', 'किश्त छूटी'), value: rs(overdue.reduce((s, r) => s + r.st.overdue_paise, 0)), tone: overdue.length ? 'rose' : 'ink' },
        ]}
      />
      {rows.length === 0 ? (
        <Empty icon={<CalendarClock className="w-6 h-6" />} title={L('Abhi koi kisht nahi', 'No instalment plans yet', 'अभी कोई किश्त नहीं')} text={L('₹6,000 ka udhaar hafte ki ₹500 ki kishton mein baantiye. Grahak ke liye aasaan, aapka paisa surakshit.', 'Split ₹6,000 into weekly ₹500 instalments. Easier for the customer, safer for you.', '₹6,000 का उधार हफ़्ते की ₹500 की किश्तों में बाँटिए।')} />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {rows.map(({ pl, st }) => (
            <Row key={pl.id} onClick={() => setOpen(pl.id)}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-ink truncate">{pl.customer_name}</p>
                  <p className="text-xs text-muted mt-0.5">
                    {rs(pl.kisht_paise)} × {st.kishts_total} · {pl.every_days === 7 ? L('har hafte', 'weekly', 'हर हफ़्ते') : pl.every_days === 30 ? L('har mahine', 'monthly', 'हर महीने') : L(`har ${pl.every_days} din`, `every ${pl.every_days} days`, `हर ${pl.every_days} दिन`)}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-extrabold text-ink tabular-nums">{rs(st.left_paise)}</p>
                  <p className="text-[11px] text-muted">{L('baaki', 'left', 'बाकी')}</p>
                </div>
              </div>
              <div className="mt-2.5 h-1.5 rounded-full bg-surface-2 overflow-hidden">
                <div className="h-full bg-brand rounded-full" style={{ width: `${Math.round((st.paid_paise / Math.max(1, pl.total_paise)) * 100)}%` }} />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Pill tone="muted">
                  {st.kishts_paid}/{st.kishts_total} {L('kisht', 'paid', 'किश्त')}
                </Pill>
                {st.done ? (
                  <Pill tone="brand">✓ {L('Poora hua', 'Completed', 'पूरा हुआ')}</Pill>
                ) : st.overdue_paise > 0 ? (
                  <Pill tone="rose">{rs(st.overdue_paise)} {L('chhooti', 'overdue', 'छूटी')}</Pill>
                ) : (
                  st.next_due && <Pill tone="sky">{L('Agli', 'Next', 'अगली')}: {fmtDay(st.next_due, p.lang)}</Pill>
                )}
              </div>
            </Row>
          ))}
        </div>
      )}

      {adding && <KishtForm {...p} onClose={() => setAdding(false)} />}
      {sel && <KishtDetail {...p} plan={sel.pl} onClose={() => setOpen(null)} />}
    </Shell>
  );
};

const KishtForm: React.FC<ToolProps & { onClose: () => void }> = (p) => {
  const L = useT(p.lang);
  const bal = useMemo(() => balances(p.transactions), [p.transactions]);
  const [name, setName] = useState('');
  const [total, setTotal] = useState('');
  const [kisht, setKisht] = useState('');
  const [every, setEvery] = useState(7);
  const [start, setStart] = useState(addDays(today(), 7));
  const cid = customerIdFor(p.customers, name);
  const due = cid ? bal.get(cid) ?? 0 : 0;
  const totalP = toPaise(total);
  const kishtP = toPaise(kisht);
  const ok = name.trim() && totalP && kishtP && kishtP <= totalP;
  const count = ok ? emiSchedule({ total_paise: totalP!, kisht_paise: kishtP!, every_days: every, start }).length : 0;
  return (
    <Sheet title={L('Nayi kisht banayein', 'New instalment plan', 'नई किश्त बनाएँ')} onClose={p.onClose} closeLabel={L('Band karein', 'Close', 'बंद करें')}>
      <Field label={L('Grahak', 'Customer', 'ग्राहक')}>
        <NameInput
          value={name}
          onChange={(v) => {
            setName(v);
            const id = customerIdFor(p.customers, v);
            const b = id ? bal.get(id) ?? 0 : 0;
            if (b > 0 && !total) setTotal(String(b / 100));
          }}
          customers={p.customers}
          placeholder={L('Naam likhein', 'Type a name', 'नाम लिखें')}
          autoFocus
        />
      </Field>
      {due > 0 && <p className="text-xs text-brand-800 -mt-1">{L(`Khate mein baaki: ${rs(due)}`, `Due in khata: ${rs(due)}`, `खाते में बाकी: ${rs(due)}`)}</p>}
      <div className="grid grid-cols-2 gap-3">
        <Field label={L('Kul raqam ₹', 'Total ₹', 'कुल रकम ₹')}>
          <input className="ds-input" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="6000" />
        </Field>
        <Field label={L('Har kisht ₹', 'Each instalment ₹', 'हर किश्त ₹')}>
          <input className="ds-input" inputMode="decimal" value={kisht} onChange={(e) => setKisht(e.target.value)} placeholder="500" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={L('Kitne din mein', 'How often', 'कितने दिन में')}>
          <select className="ds-input" value={every} onChange={(e) => setEvery(Number(e.target.value))}>
            <option value={7}>{L('Har hafte', 'Weekly', 'हर हफ़्ते')}</option>
            <option value={15}>{L('15 din', 'Every 15 days', '15 दिन')}</option>
            <option value={30}>{L('Har mahine', 'Monthly', 'हर महीने')}</option>
          </select>
        </Field>
        <Field label={L('Pehli kisht', 'First instalment', 'पहली किश्त')}>
          <input type="date" className="ds-input" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
      </div>
      {ok && (
        <p className="text-sm text-ink bg-brand-50 rounded-xl p-3">
          {L(`${count} kisht · aakhri kisht ${fmtDay(addDays(start, (count - 1) * every), p.lang)} ko`, `${count} instalments · last on ${fmtDay(addDays(start, (count - 1) * every), p.lang)}`, `${count} किश्त · आख़िरी ${fmtDay(addDays(start, (count - 1) * every), p.lang)} को`)}
        </p>
      )}
      <button
        disabled={!ok}
        className="ds-btn ds-btn-primary w-full py-3"
        onClick={() => {
          p.api.add('emis', {
            customer_id: cid,
            customer_name: name.trim(),
            phone: phoneFor(p.customers, name),
            total_paise: totalP!,
            kisht_paise: kishtP!,
            every_days: every,
            start,
            paid: [],
          } as Omit<EmiPlan, 'id' | 'created_at'>);
          p.onClose();
        }}
      >
        {L('Kisht plan save karein', 'Save plan', 'प्लान सेव करें')}
      </button>
    </Sheet>
  );
};

const KishtDetail: React.FC<ToolProps & { plan: EmiPlan; onClose: () => void }> = (p) => {
  const L = useT(p.lang);
  const st = emiStatus(p.plan);
  const sched = emiSchedule(p.plan);
  const [amt, setAmt] = useState(String((st.next_amount_paise || p.plan.kisht_paise) / 100));
  const msg = L(
    `🙏 Namaste ${p.plan.customer_name} ji,\n${p.profile.name} se yaad dila rahe hain: aapki kisht ${rs(st.overdue_paise || st.next_amount_paise)} ${st.next_due ? `(${fmtDay(st.next_due, p.lang)})` : ''} baaki hai.\nAb tak diye: ${rs(st.paid_paise)} · Baaki: ${rs(st.left_paise)}\nDhanyavaad!`,
    `🙏 Hello ${p.plan.customer_name},\nA reminder from ${p.profile.name}: your instalment of ${rs(st.overdue_paise || st.next_amount_paise)} ${st.next_due ? `(${fmtDay(st.next_due, p.lang)})` : ''} is due.\nPaid so far: ${rs(st.paid_paise)} · Left: ${rs(st.left_paise)}\nThank you!`,
    `🙏 नमस्ते ${p.plan.customer_name} जी,\n${p.profile.name} से याद दिला रहे हैं: आपकी किश्त ${rs(st.overdue_paise || st.next_amount_paise)} बाकी है।\nअब तक दिए: ${rs(st.paid_paise)} · बाकी: ${rs(st.left_paise)}\nधन्यवाद!`,
  );
  return (
    <Sheet title={p.plan.customer_name} onClose={p.onClose} closeLabel={L('Band karein', 'Close', 'बंद करें')}>
      <Stats
        items={[
          { label: L('Diye', 'Paid', 'दिए'), value: rs(st.paid_paise), tone: 'brand' },
          { label: L('Baaki', 'Left', 'बाकी'), value: rs(st.left_paise) },
          { label: L('Chhooti', 'Overdue', 'छूटी'), value: rs(st.overdue_paise), tone: st.overdue_paise ? 'rose' : 'ink' },
        ]}
      />
      {!st.done && (
        <div className="flex gap-2">
          <input className="ds-input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label={L('Raqam', 'Amount', 'रकम')} />
          <button
            className="ds-btn ds-btn-primary shrink-0"
            onClick={() => {
              const paise = toPaise(amt);
              if (!paise) return;
              p.api.update('emis', p.plan.id, (x) => ({ ...x, paid: [...x.paid, { date: today(), paise }] }));
              if (p.plan.customer_id) {
                try {
                  p.addTransaction({ customer_id: p.plan.customer_id, type: 'payment', amount_paise: paise, note: L('Kisht', 'Instalment', 'किश्त'), source: 'manual' });
                } catch {
                  // khata entry is optional
                }
              }
              p.onClose();
            }}
          >
            <CheckCircle2 className="w-4 h-4" /> {L('Kisht aayi', 'Got it', 'किश्त आई')}
          </button>
        </div>
      )}
      {p.plan.customer_id && <p className="text-[11px] text-muted -mt-1">{L('Kisht khate mein jama (payment) ki tarah bhi judegi.', 'The instalment is also added to the khata as a payment.', 'किश्त खाते में जमा की तरह भी जुड़ेगी।')}</p>}
      <button className="ds-btn ds-btn-wa w-full" onClick={() => sendWa(p.plan.phone || phoneFor(p.customers, p.plan.customer_name), msg)}>
        <Send className="w-4 h-4" /> {L('WhatsApp par yaad dilayein', 'Remind on WhatsApp', 'व्हाट्सऐप पर याद दिलाएँ')}
      </button>
      <div className="ds-card divide-y divide-line">
        {sched.map((s) => {
          const paidTill = sched.filter((x) => x.n <= s.n).reduce((a, x) => a + x.paise, 0) <= st.paid_paise;
          const late = !paidTill && s.due <= today();
          return (
            <div key={s.n} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
              <span className="text-muted tabular-nums">#{s.n} · {fmtDay(s.due, p.lang)}</span>
              <span className={`font-bold tabular-nums ${paidTill ? 'text-brand-800' : late ? 'text-rose-600' : 'text-ink'}`}>
                {paidTill ? '✓ ' : ''}
                {rs(s.paise)}
              </span>
            </div>
          );
        })}
      </div>
      <button
        className="ds-btn ds-btn-ghost w-full text-rose-600"
        onClick={() => {
          if (window.confirm(L('Yeh kisht plan hata dein? Khate ki entries nahi hatengi.', 'Delete this plan? Khata entries stay.', 'यह किश्त प्लान हटा दें?'))) {
            p.api.remove('emis', p.plan.id);
            p.onClose();
          }
        }}
      >
        <Trash2 className="w-4 h-4" /> {L('Plan hatayein', 'Delete plan', 'प्लान हटाएँ')}
      </button>
    </Sheet>
  );
};

/* ============================ Tyohaar bachat yojana ============================ */

export const BachatTool: React.FC<ToolProps & Back> = (p) => {
  const L = useT(p.lang);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const schemes = p.api.tools.savings;
  const scheme = schemes.find((s) => s.id === openId);
  if (scheme) return <SchemeView {...p} scheme={scheme} onBack={() => setOpenId(null)} />;
  const all = schemes.map((s) => schemeTotals(s));
  return (
    <Shell
      title={L('Tyohaar bachat yojana', 'Festival savings scheme', 'त्योहार बचत योजना')}
      sub={L('Grahak har hafte/mahine jama karein, tyohaar par saaman lein', 'Customers save weekly or monthly and buy at the festival', 'ग्राहक हर हफ़्ते/महीने जमा करें, त्योहार पर सामान लें')}
      onBack={p.onBack}
      backLabel={L('Wapas', 'Back', 'वापस')}
      action={<AddButton onClick={() => setAdding(true)} label={L('Nayi yojana', 'New scheme', 'नई योजना')} />}
    >
      <Stats
        items={[
          { label: L('Sadasya', 'Members', 'सदस्य'), value: String(all.reduce((s, x) => s + x.members, 0)) },
          { label: L('Kul jama', 'Total saved', 'कुल जमा'), value: rs(all.reduce((s, x) => s + x.deposited_paise, 0)), tone: 'brand' },
          { label: L('Kisht peeche', 'Behind', 'किश्त पीछे'), value: String(all.reduce((s, x) => s + x.behind_count, 0)), tone: 'amber' },
        ]}
      />
      {schemes.length === 0 ? (
        <Empty icon={<PiggyBank className="w-6 h-6" />} title={L('Pehli yojana banayein', 'Start your first scheme', 'पहली योजना बनाएँ')} text={L('Jaise "Diwali bachat": har hafte ₹100, 11 mahine, aakhri kisht dukaan ki taraf se. Diary ki zaroorat nahi.', 'E.g. "Diwali savings": ₹100 a week for 11 months, last instalment from the shop.', 'जैसे "दिवाली बचत": हर हफ़्ते ₹100, 11 महीने।')} />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {schemes.map((s, i) => (
            <Row key={s.id} onClick={() => setOpenId(s.id)}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-ink truncate">{s.name}</p>
                  <p className="text-xs text-muted mt-0.5">
                    {rs(s.kisht_paise)} / {s.every === 'week' ? L('hafta', 'week', 'हफ़्ता') : L('mahina', 'month', 'महीना')} · {L('poori', 'matures', 'पूरी')} {fmtDay(s.maturity, p.lang)}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-extrabold text-brand-800 tabular-nums">{rs(all[i].deposited_paise)}</p>
                  <p className="text-[11px] text-muted">{all[i].members} {L('sadasya', 'members', 'सदस्य')}</p>
                </div>
              </div>
              {all[i].matured && <div className="mt-2"><Pill tone="amber">{L('Poori ho gayi — saaman dein', 'Matured — hand over goods', 'पूरी हो गई')}</Pill></div>}
            </Row>
          ))}
        </div>
      )}
      {adding && <SchemeForm {...p} onClose={() => setAdding(false)} />}
    </Shell>
  );
};

const SchemeForm: React.FC<ToolProps & { onClose: () => void }> = (p) => {
  const L = useT(p.lang);
  const year = new Date().getFullYear();
  const [name, setName] = useState(L(`Diwali bachat ${year + 1}`, `Diwali savings ${year + 1}`, `दिवाली बचत ${year + 1}`));
  const [kisht, setKisht] = useState('100');
  const [every, setEvery] = useState<'week' | 'month'>('week');
  const [start, setStart] = useState(today());
  const [maturity, setMaturity] = useState(addDays(today(), 330));
  const [bonus, setBonus] = useState('5');
  const k = toPaise(kisht);
  const ok = name.trim() && k && maturity > start;
  const n = ok ? savingsKishtsTotal({ start, every, maturity }) : 0;
  return (
    <Sheet title={L('Nayi bachat yojana', 'New savings scheme', 'नई बचत योजना')} onClose={p.onClose} closeLabel={L('Band karein', 'Close', 'बंद करें')}>
      <Field label={L('Yojana ka naam', 'Scheme name', 'योजना का नाम')}>
        <input className="ds-input" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={L('Har kisht ₹', 'Instalment ₹', 'हर किश्त ₹')}>
          <input className="ds-input" inputMode="decimal" value={kisht} onChange={(e) => setKisht(e.target.value)} />
        </Field>
        <Field label={L('Kab-kab', 'How often', 'कब-कब')}>
          <select className="ds-input" value={every} onChange={(e) => setEvery(e.target.value as 'week' | 'month')}>
            <option value="week">{L('Har hafte', 'Weekly', 'हर हफ़्ते')}</option>
            <option value="month">{L('Har mahine', 'Monthly', 'हर महीने')}</option>
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={L('Shuru', 'Starts', 'शुरू')}>
          <input type="date" className="ds-input" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label={L('Poori hogi', 'Matures', 'पूरी होगी')}>
          <input type="date" className="ds-input" value={maturity} onChange={(e) => setMaturity(e.target.value)} />
        </Field>
      </div>
      <Field label={L('Dukaan ka bonus %', 'Shop bonus %', 'दुकान का बोनस %')} hint={L('Jaise 1 kisht free ≈ 8%. Bonus saaman ke roop mein milega.', 'E.g. one free instalment ≈ 8%. Paid as goods.', 'जैसे 1 किश्त फ़्री ≈ 8%।')}>
        <input className="ds-input" inputMode="decimal" value={bonus} onChange={(e) => setBonus(e.target.value)} />
      </Field>
      {ok && (
        <p className="text-sm bg-brand-50 rounded-xl p-3 text-ink">
          {L(`${n} kisht × ${rs(k!)} = ${rs(n * k!)} · bonus ke saath ${rs(Math.round(n * k! * (1 + (Number(bonus) || 0) / 100)))}`, `${n} × ${rs(k!)} = ${rs(n * k!)} · with bonus ${rs(Math.round(n * k! * (1 + (Number(bonus) || 0) / 100)))}`, `${n} × ${rs(k!)} = ${rs(n * k!)}`)}
        </p>
      )}
      <button
        disabled={!ok}
        className="ds-btn ds-btn-primary w-full py-3"
        onClick={() => {
          p.api.add('savings', { name: name.trim(), kisht_paise: k!, every, start, maturity, bonus_pct: Math.max(0, Number(bonus) || 0), members: [] } as Omit<SavingsScheme, 'id' | 'created_at'>);
          p.onClose();
        }}
      >
        {L('Yojana banayein', 'Create scheme', 'योजना बनाएँ')}
      </button>
    </Sheet>
  );
};

const SchemeView: React.FC<ToolProps & { scheme: SavingsScheme; onBack: () => void }> = (p) => {
  const L = useT(p.lang);
  const s = p.scheme;
  const tot = schemeTotals(s);
  const [adding, setAdding] = useState(false);
  const [mName, setMName] = useState('');
  const setMembers = (fn: (m: SavingsScheme['members']) => SavingsScheme['members']) => p.api.update('savings', s.id, (x) => ({ ...x, members: fn(x.members) }));
  const passbook = (m: SavingsScheme['members'][number]) => {
    const st = memberStatus(s, m);
    const lines = m.deposits.slice(-12).map((d) => `• ${fmtDay(d.date, p.lang)}: ${rs(d.paise)}`).join('\n');
    return L(
      `🪔 ${s.name} — ${p.profile.name}\n${m.name} ji ki passbook:\n${lines || '—'}\nKul jama: ${rs(st.deposited_paise)}\nPoori hone par (${fmtDay(s.maturity, p.lang)}): ${rs(st.payout_paise)} ka saaman${st.behind_paise ? `\nBaaki kisht: ${rs(st.behind_paise)}` : ''}\nDhanyavaad 🙏`,
      `🪔 ${s.name} — ${p.profile.name}\nPassbook of ${m.name}:\n${lines || '—'}\nTotal saved: ${rs(st.deposited_paise)}\nAt maturity (${fmtDay(s.maturity, p.lang)}): goods worth ${rs(st.payout_paise)}${st.behind_paise ? `\nPending: ${rs(st.behind_paise)}` : ''}\nThank you 🙏`,
      `🪔 ${s.name} — ${p.profile.name}\n${m.name} जी की पासबुक:\n${lines || '—'}\nकुल जमा: ${rs(st.deposited_paise)}\nपूरी होने पर: ${rs(st.payout_paise)} का सामान\nधन्यवाद 🙏`,
    );
  };
  return (
    <Shell
      title={s.name}
      sub={`${rs(s.kisht_paise)} / ${s.every === 'week' ? L('hafta', 'week', 'हफ़्ता') : L('mahina', 'month', 'महीना')} · ${fmtDay(s.start, p.lang)} → ${fmtDay(s.maturity, p.lang)} · ${L('bonus', 'bonus', 'बोनस')} ${s.bonus_pct}%`}
      onBack={p.onBack}
      backLabel={L('Wapas', 'Back', 'वापस')}
      action={<AddButton onClick={() => setAdding(true)} label={L('Sadasya jodein', 'Add member', 'सदस्य जोड़ें')} />}
    >
      <Stats
        items={[
          { label: L('Sadasya', 'Members', 'सदस्य'), value: String(tot.members) },
          { label: L('Kul jama', 'Saved', 'कुल जमा'), value: rs(tot.deposited_paise), tone: 'brand' },
          { label: L('Dena hoga', 'To hand over', 'देना होगा'), value: rs(tot.payout_paise), tone: 'amber' },
          { label: L('Kisht peeche', 'Behind', 'किश्त पीछे'), value: rs(tot.behind_paise), tone: tot.behind_paise ? 'rose' : 'ink' },
        ]}
      />
      {adding && (
        <div className="ds-card p-3 flex gap-2">
          <NameInput value={mName} onChange={setMName} customers={p.customers} placeholder={L('Sadasya ka naam', 'Member name', 'सदस्य का नाम')} autoFocus />
          <button
            className="ds-btn ds-btn-primary shrink-0"
            disabled={!mName.trim()}
            onClick={() => {
              setMembers((m) => [...m, { id: `sm_${Date.now().toString(36)}`, name: mName.trim(), phone: phoneFor(p.customers, mName), deposits: [] }]);
              setMName('');
              setAdding(false);
            }}
          >
            {L('Jodein', 'Add', 'जोड़ें')}
          </button>
        </div>
      )}
      {s.members.length === 0 ? (
        <Empty icon={<Gift className="w-6 h-6" />} title={L('Sadasya jodein', 'Add members', 'सदस्य जोड़ें')} text={L('Jo grahak is yojana mein paisa jama karenge, unka naam jodiye.', 'Add the customers who will save in this scheme.', 'जो ग्राहक इस योजना में पैसा जमा करेंगे, उनका नाम जोड़िए।')} />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {s.members.map((m) => {
            const st = memberStatus(s, m);
            return (
              <div key={m.id} className="ds-card p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-ink truncate">{m.name}</p>
                    <p className="text-xs text-muted">
                      {m.deposits.length} {L('kisht', 'deposits', 'किश्त')} · {L('jama', 'saved', 'जमा')} {rs(st.deposited_paise)}
                    </p>
                  </div>
                  {m.redeemed_at ? <Pill tone="brand">✓ {L('Saaman diya', 'Redeemed', 'सामान दिया')}</Pill> : st.behind_paise > 0 ? <Pill tone="rose">{rs(st.behind_paise)} {L('peeche', 'behind', 'पीछे')}</Pill> : <Pill tone="brand">{L('Time par', 'On time', 'समय पर')}</Pill>}
                </div>
                {!m.redeemed_at && (
                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    <button className="ds-btn ds-btn-primary px-2 text-xs" onClick={() => setMembers((ms) => ms.map((x) => (x.id === m.id ? { ...x, deposits: [...x.deposits, { date: today(), paise: s.kisht_paise }] } : x)))}>
                      + {rs(s.kisht_paise)}
                    </button>
                    <button className="ds-btn ds-btn-secondary px-2 text-xs" onClick={() => sendWa(m.phone, passbook(m))}>
                      {L('Passbook', 'Passbook', 'पासबुक')}
                    </button>
                    <button
                      className="ds-btn ds-btn-secondary px-2 text-xs"
                      onClick={() => {
                        if (window.confirm(L(`${m.name} ko ${rs(st.payout_paise)} ka saaman de diya?`, `Handed ${m.name} goods worth ${rs(st.payout_paise)}?`, `${m.name} को सामान दे दिया?`)))
                          setMembers((ms) => ms.map((x) => (x.id === m.id ? { ...x, redeemed_at: today() } : x)));
                      }}
                    >
                      {L('Saaman diya', 'Redeem', 'सामान दिया')}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <button
        className="ds-btn ds-btn-ghost w-full text-rose-600"
        onClick={() => {
          if (window.confirm(L('Poori yojana hata dein?', 'Delete the whole scheme?', 'पूरी योजना हटा दें?'))) {
            p.api.remove('savings', s.id);
            p.onBack();
          }
        }}
      >
        <Trash2 className="w-4 h-4" /> {L('Yojana hatayein', 'Delete scheme', 'योजना हटाएँ')}
      </button>
    </Shell>
  );
};

/* ================================= Galla milao ================================= */

export const GallaTool: React.FC<ToolProps & Back & { bills: Bill[] }> = (p) => {
  const L = useT(p.lang);
  const day = today();
  const todayBills = p.bills.filter((b) => !b.cancelled && b.date.slice(0, 10) === day && b.payment_mode === 'cash');
  const todayTx = p.transactions.filter((t) => t.book !== 'self' && t.confirmed_at.slice(0, 10) === day);
  const collections = todayTx.filter((t) => t.type === 'payment').reduce((s, t) => s + t.amount_paise, 0);
  const expenses = todayTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount_paise, 0);
  const last = [...p.api.tools.galla].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const done = p.api.tools.galla.find((g) => g.date === day);

  const [opening, setOpening] = useState(String(((done?.opening_paise ?? (last && last.date !== day ? last.actual_paise : 0)) / 100) || ''));
  const [coll, setColl] = useState(String((done?.cash_collections_paise ?? collections) / 100));
  const [exp, setExp] = useState(String((done?.cash_expenses_paise ?? expenses) / 100));
  const [out, setOut] = useState(String((done?.taken_out_paise ?? 0) / 100 || ''));
  const [actual, setActual] = useState(done ? String(done.actual_paise / 100) : '');
  const [note, setNote] = useState(done?.note ?? '');

  const cashBills = todayBills.reduce((s, b) => s + b.total_paise, 0);
  const g = {
    opening_paise: toPaise(opening) ?? 0,
    cash_bills_paise: cashBills,
    cash_collections_paise: toPaise(coll) ?? 0,
    cash_expenses_paise: toPaise(exp) ?? 0,
    taken_out_paise: toPaise(out) ?? 0,
  };
  const expected = gallaExpected(g);
  const actualP = toPaise(actual);
  const diff = actualP === null || actual === '' ? null : actualP - expected;

  return (
    <Shell title={L('Galla milao', 'Cash close', 'गल्ला मिलाओ')} sub={L('Din ke ant mein galle ka cash milaiye', 'Match the cash drawer at day end', 'दिन के अंत में गल्ले का कैश मिलाइए')} onBack={p.onBack} backLabel={L('Wapas', 'Back', 'वापस')}>
      <div className="ds-card p-4 sm:p-5 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={L('Subah ka cash ₹', 'Opening cash ₹', 'सुबह का कैश ₹')}>
            <input className="ds-input" inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0" />
          </Field>
          <Field label={L('Cash bill (apne aap)', 'Cash bills (auto)', 'कैश बिल')}>
            <div className="ds-input bg-surface-2 tabular-nums font-bold">{rs(cashBills)} <span className="text-xs font-normal text-muted">· {todayBills.length}</span></div>
          </Field>
          <Field label={L('Khata vasooli (cash) ₹', 'Khata collected (cash) ₹', 'खाता वसूली (कैश) ₹')} hint={L('UPI mein aaya ho toh kam karein', 'Reduce if some came by UPI', 'UPI में आया हो तो कम करें')}>
            <input className="ds-input" inputMode="decimal" value={coll} onChange={(e) => setColl(e.target.value)} />
          </Field>
          <Field label={L('Cash kharcha ₹', 'Cash expenses ₹', 'कैश ख़र्चा ₹')}>
            <input className="ds-input" inputMode="decimal" value={exp} onChange={(e) => setExp(e.target.value)} />
          </Field>
          <Field label={L('Nikala (ghar/bank/supplier) ₹', 'Taken out ₹', 'निकाला ₹')}>
            <input className="ds-input" inputMode="decimal" value={out} onChange={(e) => setOut(e.target.value)} placeholder="0" />
          </Field>
          <Field label={L('Galle mein asli cash ₹', 'Cash counted ₹', 'गल्ले में असली कैश ₹')}>
            <input className="ds-input border-brand" inputMode="decimal" value={actual} onChange={(e) => setActual(e.target.value)} placeholder={L('Gin kar likhein', 'Count and type', 'गिनकर लिखें')} />
          </Field>
        </div>
        <div className={`rounded-2xl p-4 ${diff === null ? 'bg-surface-2' : diff === 0 ? 'bg-brand-50' : diff < 0 ? 'bg-rose-50' : 'bg-amber-50'}`}>
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-muted">{L('Hona chahiye', 'Should be', 'होना चाहिए')}</span>
            <span className="text-xl font-extrabold tabular-nums text-ink">{rs(expected)}</span>
          </div>
          {diff !== null && (
            <p className={`mt-1 text-sm font-bold ${diff === 0 ? 'text-brand-800' : diff < 0 ? 'text-rose-700' : 'text-amber-800'}`}>
              {diff === 0
                ? L('✓ Galla barabar hai', '✓ Cash matches', '✓ गल्ला बराबर है')
                : diff < 0
                  ? L(`${rs(-diff)} kam hai — neeche ke bill aur entries check karein`, `${rs(-diff)} short — check the bills and entries below`, `${rs(-diff)} कम है`)
                  : L(`${rs(diff)} zyada hai — koi entry chhooti toh nahi?`, `${rs(diff)} extra — was an entry missed?`, `${rs(diff)} ज़्यादा है`)}
            </p>
          )}
        </div>
        <input className="ds-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('Note (zaroori nahi)', 'Note (optional)', 'नोट')} />
        <button
          className="ds-btn ds-btn-primary w-full py-3"
          disabled={actualP === null || actual === ''}
          onClick={() => {
            const rec = { date: day, ...g, actual_paise: actualP!, note: note.trim() };
            if (done) p.api.update('galla', done.id, rec);
            else p.api.add('galla', rec);
          }}
        >
          <Wallet className="w-4 h-4" /> {done ? L('Update karein', 'Update', 'अपडेट करें') : L('Aaj ka galla band karein', 'Close today', 'आज का गल्ला बंद करें')}
        </button>
      </div>

      {(todayBills.length > 0 || todayTx.length > 0) && (
        <details className="ds-card p-4">
          <summary className="font-bold text-ink cursor-pointer">{L('Aaj ke cash bill aur entries', "Today's cash bills and entries", 'आज के कैश बिल और एंट्री')}</summary>
          <div className="mt-2 divide-y divide-line text-sm">
            {todayBills.map((b) => (
              <div key={b.id} className="flex justify-between py-2">
                <span className="text-muted truncate">{b.number} · {b.customer_name || L('Cash grahak', 'Walk-in', 'कैश ग्राहक')}</span>
                <span className="font-bold tabular-nums">{rs(b.total_paise)}</span>
              </div>
            ))}
            {todayTx
              .filter((t) => t.type === 'payment' || t.type === 'expense')
              .map((t) => (
                <div key={t.id} className="flex justify-between py-2">
                  <span className="text-muted truncate">{t.type === 'payment' ? L('Vasooli', 'Collected', 'वसूली') : L('Kharcha', 'Expense', 'ख़र्चा')} · {(p.customers.find((c) => c.id === t.customer_id)?.name ?? t.note) || '—'}</span>
                  <span className={`font-bold tabular-nums ${t.type === 'expense' ? 'text-rose-600' : 'text-brand-800'}`}>{t.type === 'expense' ? '−' : '+'}{rs(t.amount_paise)}</span>
                </div>
              ))}
          </div>
        </details>
      )}

      {p.api.tools.galla.length > 0 && (
        <div className="ds-card divide-y divide-line">
          <p className="px-4 pt-3.5 pb-2 font-bold text-ink">{L('Pichhle din', 'Past days', 'पिछले दिन')}</p>
          {[...p.api.tools.galla]
            .sort((a, b) => (a.date < b.date ? 1 : -1))
            .slice(0, 14)
            .map((x) => {
              const d = gallaDiff(x);
              return (
                <div key={x.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="text-muted">{fmtDay(x.date, p.lang)}</span>
                  <span className="tabular-nums">{rs(x.actual_paise)}</span>
                  <span className={`font-bold tabular-nums w-24 text-right ${d === 0 ? 'text-brand-800' : d < 0 ? 'text-rose-600' : 'text-amber-700'}`}>{d === 0 ? '✓' : `${d > 0 ? '+' : '−'}${rs(Math.abs(d))}`}</span>
                </div>
              );
            })}
        </div>
      )}
    </Shell>
  );
};

/* ============================ Scheme & claim tracker ============================ */

const KINDS: Array<[ClaimKind, string, string, string]> = [
  ['scheme', 'Scheme (free maal)', 'Scheme (free goods)', 'स्कीम'],
  ['display', 'Display ka paisa', 'Display money', 'डिस्प्ले का पैसा'],
  ['credit_note', 'Credit note', 'Credit note', 'क्रेडिट नोट'],
  ['damage', 'Toota / damage', 'Damage', 'टूटा / डैमेज'],
  ['expiry', 'Expiry wapas', 'Expiry return', 'एक्सपायरी वापस'],
  ['other', 'Aur', 'Other', 'और'],
];

export const ClaimsTool: React.FC<ToolProps & Back & { suppliers: string[] }> = (p) => {
  const L = useT(p.lang);
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const claims = p.api.tools.claims;
  const tot = claimTotals(claims);
  const list = claims.filter((c) => filter === 'all' || c.status === 'pending');
  const kindLabel = (k: ClaimKind) => {
    const x = KINDS.find((y) => y[0] === k)!;
    return L(x[1], x[2], x[3]);
  };
  return (
    <Shell
      title={L('Scheme aur claim', 'Schemes & claims', 'स्कीम और क्लेम')}
      sub={L('Company/distributor se lena baaki — koi paisa na chhoote', 'Money due from companies and distributors', 'कंपनी/डिस्ट्रीब्यूटर से लेना बाकी')}
      onBack={p.onBack}
      backLabel={L('Wapas', 'Back', 'वापस')}
      action={<AddButton onClick={() => setAdding(true)} label={L('Naya claim', 'New claim', 'नया क्लेम')} />}
    >
      <Stats
        items={[
          { label: L('Lena baaki', 'Pending', 'लेना बाकी'), value: rs(tot.pending_paise), tone: 'amber' },
          { label: L('Claim', 'Claims', 'क्लेम'), value: String(tot.pending_count) },
          { label: L('Mil gaya', 'Received', 'मिल गया'), value: rs(tot.received_paise), tone: 'brand' },
        ]}
      />
      {tot.by_party.length > 0 && (
        <div className="ds-card p-4">
          <p className="text-xs font-bold text-muted mb-2">{L('Kis se kitna lena hai', 'Due by party', 'किससे कितना लेना है')}</p>
          <div className="flex flex-wrap gap-2">
            {tot.by_party.map((x) => (
              <span key={x.party} className="px-3 py-1.5 rounded-xl bg-amber-50 text-amber-900 text-sm font-bold">
                {x.party}: {rs(x.paise)}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="flex gap-2">
        {(['pending', 'all'] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${filter === f ? 'bg-brand-900 text-white border-brand-900' : 'bg-white border-line text-muted'}`}>
            {f === 'pending' ? L('Baaki', 'Pending', 'बाकी') : L('Sab', 'All', 'सब')}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <Empty icon={<Coins className="w-6 h-6" />} title={L('Koi claim baaki nahi', 'No pending claims', 'कोई क्लेम बाकी नहीं')} text={L('"10 peti par 1 free", display ka paisa, toota maal, expiry wapas — sab yahan likhiye. Saathi yaad dilayega.', '"1 free on 10 cases", display money, damaged goods, expiry returns — note them here.', 'स्कीम, डिस्प्ले, टूटा माल, एक्सपायरी — सब यहाँ लिखिए।')} />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {list.map((c) => {
            const late = c.status === 'pending' && c.due && c.due <= today();
            return (
              <div key={c.id} className="ds-card p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-ink truncate">{c.party}</p>
                    <p className="text-xs text-muted mt-0.5 line-clamp-2">{kindLabel(c.kind)}{c.detail ? ` · ${c.detail}` : ''}</p>
                  </div>
                  <p className="font-extrabold tabular-nums text-ink shrink-0">{rs(c.amount_paise)}</p>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <Pill tone="muted">{fmtDay(c.date, p.lang)}</Pill>
                  {c.status === 'received' && <Pill tone="brand">✓ {L('Mil gaya', 'Received', 'मिल गया')}</Pill>}
                  {c.status === 'rejected' && <Pill tone="rose">{L('Mana hua', 'Rejected', 'मना हुआ')}</Pill>}
                  {late && <Pill tone="rose">{L('Yaad dilayein', 'Follow up', 'याद दिलाएँ')}</Pill>}
                </div>
                {c.status === 'pending' && (
                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    <button className="ds-btn ds-btn-primary px-2 text-xs" onClick={() => p.api.update('claims', c.id, { status: 'received', received_paise: c.amount_paise, received_at: today() })}>
                      {L('Mil gaya', 'Received', 'मिल गया')}
                    </button>
                    <button
                      className="ds-btn ds-btn-secondary px-2 text-xs"
                      onClick={() =>
                        sendWa(
                          undefined,
                          L(
                            `Namaste ${c.party} ji, ${p.profile.name} se. ${kindLabel(c.kind)}${c.detail ? ` (${c.detail})` : ''} ka ${rs(c.amount_paise)} abhi baaki hai (${fmtDay(c.date, p.lang)} se). Kripya agle order mein adjust kar dein. Dhanyavaad.`,
                            `Hello ${c.party}, this is ${p.profile.name}. ${kindLabel(c.kind)}${c.detail ? ` (${c.detail})` : ''} of ${rs(c.amount_paise)} is still pending since ${fmtDay(c.date, p.lang)}. Please adjust it in the next order. Thanks.`,
                            `नमस्ते ${c.party} जी, ${p.profile.name} से। ${rs(c.amount_paise)} का क्लेम अभी बाकी है। कृपया अगले ऑर्डर में एडजस्ट कर दें।`,
                          ),
                        )
                      }
                    >
                      WhatsApp
                    </button>
                    <button className="ds-btn ds-btn-ghost px-2 text-xs" onClick={() => p.api.update('claims', c.id, { status: 'rejected' })}>
                      {L('Mana', 'Rejected', 'मना')}
                    </button>
                  </div>
                )}
                {c.status !== 'pending' && (
                  <button className="mt-2 text-xs text-muted underline" onClick={() => p.api.remove('claims', c.id)}>
                    {L('Hatayein', 'Delete', 'हटाएँ')}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {adding && <ClaimForm {...p} kindLabel={kindLabel} onClose={() => setAdding(false)} />}
    </Shell>
  );
};

const ClaimForm: React.FC<ToolProps & { suppliers: string[]; kindLabel: (k: ClaimKind) => string; onClose: () => void }> = (p) => {
  const L = useT(p.lang);
  const [party, setParty] = useState('');
  const [kind, setKind] = useState<ClaimKind>('scheme');
  const [detail, setDetail] = useState('');
  const [amt, setAmt] = useState('');
  const [date, setDate] = useState(today());
  const [due, setDue] = useState(addDays(today(), 15));
  const paise = toPaise(amt);
  return (
    <Sheet title={L('Naya claim', 'New claim', 'नया क्लेम')} onClose={p.onClose} closeLabel={L('Band karein', 'Close', 'बंद करें')}>
      <Field label={L('Company / distributor', 'Company / distributor', 'कंपनी / डिस्ट्रीब्यूटर')}>
        <input className="ds-input" list="ds-suppliers" value={party} onChange={(e) => setParty(e.target.value)} placeholder={L('Jaise HUL, Sharma Traders', 'e.g. HUL, Sharma Traders', 'जैसे HUL')} autoFocus />
        <datalist id="ds-suppliers">
          {p.suppliers.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </Field>
      <Field label={L('Kis cheez ka', 'Type', 'किस चीज़ का')}>
        <select className="ds-input" value={kind} onChange={(e) => setKind(e.target.value as ClaimKind)}>
          {KINDS.map((k) => (
            <option key={k[0]} value={k[0]}>
              {p.kindLabel(k[0])}
            </option>
          ))}
        </select>
      </Field>
      <Field label={L('Detail', 'Details', 'विवरण')}>
        <input className="ds-input" value={detail} onChange={(e) => setDetail(e.target.value)} placeholder={L('10 peti Surf par 1 free', '1 free on 10 cases of Surf', '10 पेटी पर 1 फ़्री')} />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="₹">
          <input className="ds-input" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="850" />
        </Field>
        <Field label={L('Tareekh', 'Date', 'तारीख़')}>
          <input type="date" className="ds-input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={L('Yaad kab', 'Remind on', 'याद कब')}>
          <input type="date" className="ds-input" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
      </div>
      <button
        disabled={!party.trim() || !paise}
        className="ds-btn ds-btn-primary w-full py-3"
        onClick={() => {
          p.api.add('claims', { party: party.trim(), kind, detail: detail.trim(), amount_paise: paise!, date, due, status: 'pending' } as Omit<Claim, 'id' | 'created_at'>);
          p.onClose();
        }}
      >
        {L('Claim save karein', 'Save claim', 'क्लेम सेव करें')}
      </button>
    </Sheet>
  );
};
