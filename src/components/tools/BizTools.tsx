/** Dhandha chalane ke tools: Repair job card, Staff haaziri + salary, Grahak notes, GST (GSTR-1) report. */
import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Mic, NotebookPen, Send, Trash2, UserRound, Users, Wrench } from 'lucide-react';
import type { Bill } from '../../types';
import { addDays, dayKey, jobBalance, nextJobNumber, salarySlip, type JobStatus, type Presence, type RepairJob, type Staff } from '../../lib/tools';
import { gstr1, gstr1Csv } from '../../lib/toolsReports';
import { AddButton, customerIdFor, Empty, Field, fmtDay, NameInput, phoneFor, Pill, rs, sendWa, Sheet, Shell, Stats, toPaise, today, useT, type ToolProps } from './kit';

type Back = { onBack: () => void };

/* ================================ Repair job card ================================ */

const STATUS: JobStatus[] = ['received', 'working', 'ready', 'delivered'];

export const RepairTool: React.FC<ToolProps & Back> = (p) => {
  const L = useT(p.lang);
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<'open' | 'delivered'>('open');
  const jobs = p.api.tools.jobs;
  const label = (s: JobStatus) =>
    s === 'received' ? L('Aaya', 'Received', 'आया') : s === 'working' ? L('Kaam chalu', 'In repair', 'काम चालू') : s === 'ready' ? L('Tayyar', 'Ready', 'तैयार') : L('De diya', 'Delivered', 'दे दिया');
  const list = jobs.filter((j) => (tab === 'open' ? j.status !== 'delivered' : j.status === 'delivered'));
  const late = jobs.filter((j) => j.status !== 'delivered' && j.status !== 'ready' && j.promised < today()).length;
  const readyMsg = (j: RepairJob) =>
    L(
      `🙏 Namaste ${j.customer_name} ji, ${p.profile.name} se.\nAapka ${j.item} (Job #${j.number}) tayyar hai ✅\nBaaki: ${rs(jobBalance(j))}\nKripya le jaaiye. Dhanyavaad!`,
      `🙏 Hello ${j.customer_name}, from ${p.profile.name}.\nYour ${j.item} (Job #${j.number}) is ready ✅\nBalance: ${rs(jobBalance(j))}\nPlease collect it. Thank you!`,
      `🙏 नमस्ते ${j.customer_name} जी, ${p.profile.name} से।\nआपका ${j.item} (जॉब #${j.number}) तैयार है ✅\nबाकी: ${rs(jobBalance(j))}\nधन्यवाद!`,
    );
  return (
    <Shell
      title={L('Repair job card', 'Repair job cards', 'रिपेयर जॉब कार्ड')}
      sub={L('Mobile, TV, cycle, silai machine — kya aaya, kab dena hai', 'What came in, when it is due, what is owed', 'क्या आया, कब देना है')}
      onBack={p.onBack}
      backLabel={L('Wapas', 'Back', 'वापस')}
      action={<AddButton onClick={() => setAdding(true)} label={L('Naya job', 'New job', 'नया जॉब')} />}
    >
      <Stats
        items={[
          { label: L('Chalu job', 'Open jobs', 'चालू जॉब'), value: String(jobs.filter((j) => j.status !== 'delivered').length) },
          { label: L('Tayyar', 'Ready', 'तैयार'), value: String(jobs.filter((j) => j.status === 'ready').length), tone: 'brand' },
          { label: L('Der ho gayi', 'Late', 'देर हो गई'), value: String(late), tone: late ? 'rose' : 'ink' },
        ]}
      />
      <div className="flex gap-2">
        {(['open', 'delivered'] as const).map((f) => (
          <button key={f} onClick={() => setTab(f)} className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${tab === f ? 'bg-brand-900 text-white border-brand-900' : 'bg-white border-line text-muted'}`}>
            {f === 'open' ? L('Chalu', 'Open', 'चालू') : L('De diye', 'Delivered', 'दे दिए')}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <Empty icon={<Wrench className="w-6 h-6" />} title={L('Koi job nahi', 'No jobs', 'कोई जॉब नहीं')} text={L('Saaman aate hi job card banayein. Tayyar hone par grahak ko ek tap mein WhatsApp.', 'Make a job card when an item comes in. One tap tells the customer when it is ready.', 'सामान आते ही जॉब कार्ड बनाएँ।')} />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {list.map((j) => {
            const isLate = j.status !== 'delivered' && j.status !== 'ready' && j.promised < today();
            const idx = STATUS.indexOf(j.status);
            return (
              <div key={j.id} className="ds-card p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-muted">#{j.number}</p>
                    <p className="font-bold text-ink truncate">{j.item} · {j.customer_name}</p>
                    <p className="text-xs text-muted line-clamp-2">{j.problem}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-extrabold tabular-nums">{rs(jobBalance(j))}</p>
                    <p className="text-[11px] text-muted">{L('baaki', 'due', 'बाकी')}</p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Pill tone={j.status === 'ready' ? 'brand' : j.status === 'delivered' ? 'muted' : 'sky'}>{label(j.status)}</Pill>
                  <Pill tone={isLate ? 'rose' : 'muted'}>{L('Dena', 'Due', 'देना')}: {fmtDay(j.promised, p.lang)}</Pill>
                  {j.advance_paise > 0 && <Pill tone="muted">{L('Advance', 'Advance', 'एडवांस')} {rs(j.advance_paise)}</Pill>}
                </div>
                {j.status !== 'delivered' && (
                  <div className="mt-3 grid grid-cols-2 gap-1.5">
                    <button
                      className="ds-btn ds-btn-primary text-xs px-2"
                      onClick={() => {
                        const next = STATUS[Math.min(STATUS.length - 1, idx + 1)];
                        p.api.update('jobs', j.id, next === 'delivered' ? { status: next, delivered_at: today() } : { status: next });
                        if (next === 'ready') sendWa(j.phone, readyMsg(j));
                      }}
                    >
                      → {label(STATUS[Math.min(STATUS.length - 1, idx + 1)])}
                    </button>
                    <button className="ds-btn ds-btn-secondary text-xs px-2" onClick={() => sendWa(j.phone, readyMsg(j))}>
                      <Send className="w-3.5 h-3.5" /> WhatsApp
                    </button>
                  </div>
                )}
                {j.status === 'delivered' && (
                  <button className="mt-2 text-xs text-muted underline" onClick={() => p.api.remove('jobs', j.id)}>
                    {L('Hatayein', 'Delete', 'हटाएँ')}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
      {adding && <JobForm {...p} onClose={() => setAdding(false)} />}
    </Shell>
  );
};

const JobForm: React.FC<ToolProps & { onClose: () => void }> = (p) => {
  const L = useT(p.lang);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [item, setItem] = useState('');
  const [problem, setProblem] = useState('');
  const [est, setEst] = useState('');
  const [adv, setAdv] = useState('');
  const [promised, setPromised] = useState(addDays(today(), 2));
  return (
    <Sheet title={L('Naya job card', 'New job card', 'नया जॉब कार्ड')} onClose={p.onClose} closeLabel={L('Band karein', 'Close', 'बंद करें')}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={L('Grahak', 'Customer', 'ग्राहक')}>
          <NameInput
            value={name}
            onChange={(v) => {
              setName(v);
              const ph = phoneFor(p.customers, v);
              if (ph) setPhone(ph);
            }}
            customers={p.customers}
            placeholder={L('Naam', 'Name', 'नाम')}
            autoFocus
          />
        </Field>
        <Field label={L('Mobile', 'Mobile', 'मोबाइल')}>
          <input className="ds-input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98xxxxxxxx" />
        </Field>
      </div>
      <Field label={L('Kya aaya', 'Item', 'क्या आया')}>
        <input className="ds-input" value={item} onChange={(e) => setItem(e.target.value)} placeholder={L('Redmi Note 12 / Atlas cycle', 'Redmi Note 12 / Atlas cycle', 'रेडमी नोट 12')} />
      </Field>
      <Field label={L('Kharabi', 'Problem', 'ख़राबी')}>
        <input className="ds-input" value={problem} onChange={(e) => setProblem(e.target.value)} placeholder={L('Screen tooti, charging nahi', 'Broken screen, not charging', 'स्क्रीन टूटी')} />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label={L('Andaaza ₹', 'Estimate ₹', 'अंदाज़ा ₹')}>
          <input className="ds-input" inputMode="decimal" value={est} onChange={(e) => setEst(e.target.value)} />
        </Field>
        <Field label={L('Advance ₹', 'Advance ₹', 'एडवांस ₹')}>
          <input className="ds-input" inputMode="decimal" value={adv} onChange={(e) => setAdv(e.target.value)} placeholder="0" />
        </Field>
        <Field label={L('Kab dena', 'Due', 'कब देना')}>
          <input type="date" className="ds-input" value={promised} onChange={(e) => setPromised(e.target.value)} />
        </Field>
      </div>
      <button
        disabled={!name.trim() || !item.trim()}
        className="ds-btn ds-btn-primary w-full py-3"
        onClick={() => {
          const job = p.api.add('jobs', {
            number: nextJobNumber(p.api.tools.jobs),
            customer_name: name.trim(),
            phone: phone.replace(/\D/g, '').slice(-10),
            item: item.trim(),
            problem: problem.trim(),
            estimate_paise: toPaise(est) ?? 0,
            advance_paise: toPaise(adv) ?? 0,
            promised,
            status: 'received',
          } as Omit<RepairJob, 'id' | 'created_at'>);
          sendWa(
            job.phone,
            L(
              `🧾 ${p.profile.name} — Job #${job.number}\n${job.item}: ${job.problem}\nAndaaza: ${rs(job.estimate_paise)} · Advance: ${rs(job.advance_paise)}\nTayyar hoga: ${fmtDay(job.promised, p.lang)}`,
              `🧾 ${p.profile.name} — Job #${job.number}\n${job.item}: ${job.problem}\nEstimate: ${rs(job.estimate_paise)} · Advance: ${rs(job.advance_paise)}\nReady by: ${fmtDay(job.promised, p.lang)}`,
              `🧾 ${p.profile.name} — जॉब #${job.number}\n${job.item}: ${job.problem}\nअंदाज़ा: ${rs(job.estimate_paise)}\nतैयार होगा: ${fmtDay(job.promised, p.lang)}`,
            ),
          );
          p.onClose();
        }}
      >
        {L('Save + grahak ko parchi bhejein', 'Save + send slip to customer', 'सेव + ग्राहक को पर्ची भेजें')}
      </button>
    </Sheet>
  );
};

/* ============================== Staff haaziri + salary ============================== */

export const StaffTool: React.FC<ToolProps & Back> = (p) => {
  const L = useT(p.lang);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const t = today();
  const staff = p.api.tools.staff.filter((s) => s.active);
  const sel = p.api.tools.staff.find((s) => s.id === openId);
  const mark = (s: Staff, v: Presence) => p.api.update('staff', s.id, (x) => ({ ...x, attendance: { ...x.attendance, [t]: v } }));
  const month = t.slice(0, 7);
  const payable = staff.reduce((sum, s) => sum + Math.max(0, salarySlip(s, month, t).payable_paise - (s.salary_paid[month] ?? 0)), 0);
  return (
    <Shell
      title={L('Staff haaziri aur salary', 'Staff attendance & salary', 'स्टाफ़ हाज़िरी और सैलरी')}
      sub={L('Roz haaziri, advance, mahine ki salary — slip WhatsApp par', 'Daily attendance, advances, monthly salary with a WhatsApp slip', 'रोज़ हाज़िरी, एडवांस, सैलरी')}
      onBack={p.onBack}
      backLabel={L('Wapas', 'Back', 'वापस')}
      action={<AddButton onClick={() => setAdding(true)} label={L('Staff jodein', 'Add staff', 'स्टाफ़ जोड़ें')} />}
    >
      <Stats
        items={[
          { label: L('Staff', 'Staff', 'स्टाफ़'), value: String(staff.length) },
          { label: L('Aaj aaye', 'Present today', 'आज आए'), value: String(staff.filter((s) => (s.attendance[t] ?? 'P') !== 'A').length), tone: 'brand' },
          { label: L('Is mahine dena', 'Salary due', 'इस महीने देना'), value: rs(payable), tone: 'amber' },
        ]}
      />
      {staff.length === 0 ? (
        <Empty icon={<Users className="w-6 h-6" />} title={L('Staff jodein', 'Add your staff', 'स्टाफ़ जोड़ें')} text={L('Sirf chhutti mark karein — baaki din apne aap haazir maane jaayenge. Mahine ke ant mein salary taiyaar.', 'Mark only absences — other days count as present. Salary is ready at month end.', 'सिर्फ़ छुट्टी मार्क करें।')} />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {staff.map((s) => {
            const m = s.attendance[t] ?? 'P';
            const slip = salarySlip(s, month, t);
            return (
              <div key={s.id} className="ds-card p-3.5">
                <button className="w-full text-left flex items-start justify-between gap-2" onClick={() => setOpenId(s.id)}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-brand-50 text-brand flex items-center justify-center shrink-0"><UserRound className="w-5 h-5" /></span>
                    <div className="min-w-0">
                      <p className="font-bold text-ink truncate">{s.name}</p>
                      <p className="text-xs text-muted">{rs(s.monthly_salary_paise)}/{L('mahina', 'month', 'महीना')}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-extrabold tabular-nums">{rs(slip.payable_paise)}</p>
                    <p className="text-[11px] text-muted">{slip.absent} {L('chhutti', 'absent', 'छुट्टी')}</p>
                  </div>
                </button>
                <div className="mt-3 grid grid-cols-3 gap-1.5" role="group" aria-label={L('Aaj ki haaziri', "Today's attendance", 'आज की हाज़िरी')}>
                  {(['P', 'H', 'A'] as Presence[]).map((v) => (
                    <button
                      key={v}
                      onClick={() => mark(s, v)}
                      aria-pressed={m === v}
                      className={`py-2 rounded-xl text-xs font-bold border ${
                        m === v ? (v === 'P' ? 'bg-brand-900 text-white border-brand-900' : v === 'H' ? 'bg-amber-500 text-white border-amber-500' : 'bg-rose-600 text-white border-rose-600') : 'bg-white border-line text-muted'
                      }`}
                    >
                      {v === 'P' ? L('Haazir', 'Present', 'हाज़िर') : v === 'H' ? L('Aadha din', 'Half day', 'आधा दिन') : L('Chhutti', 'Absent', 'छुट्टी')}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {adding && <StaffForm {...p} onClose={() => setAdding(false)} />}
      {sel && <StaffDetail {...p} staff={sel} onClose={() => setOpenId(null)} />}
    </Shell>
  );
};

const StaffForm: React.FC<ToolProps & { onClose: () => void }> = (p) => {
  const L = useT(p.lang);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [sal, setSal] = useState('');
  const s = toPaise(sal);
  return (
    <Sheet title={L('Naya staff', 'New staff', 'नया स्टाफ़')} onClose={p.onClose} closeLabel={L('Band karein', 'Close', 'बंद करें')}>
      <Field label={L('Naam', 'Name', 'नाम')}>
        <input className="ds-input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={L('Mobile', 'Mobile', 'मोबाइल')}>
          <input className="ds-input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label={L('Mahine ki salary ₹', 'Monthly salary ₹', 'महीने की सैलरी ₹')}>
          <input className="ds-input" inputMode="decimal" value={sal} onChange={(e) => setSal(e.target.value)} placeholder="12000" />
        </Field>
      </div>
      <button
        disabled={!name.trim() || !s}
        className="ds-btn ds-btn-primary w-full py-3"
        onClick={() => {
          p.api.add('staff', { name: name.trim(), phone: phone.replace(/\D/g, '').slice(-10), monthly_salary_paise: s!, attendance: {}, advances: [], salary_paid: {}, active: true } as Omit<Staff, 'id' | 'created_at'>);
          p.onClose();
        }}
      >
        {L('Save karein', 'Save', 'सेव करें')}
      </button>
    </Sheet>
  );
};

const StaffDetail: React.FC<ToolProps & { staff: Staff; onClose: () => void }> = (p) => {
  const L = useT(p.lang);
  const s = p.staff;
  const [month, setMonth] = useState(today().slice(0, 7));
  const [adv, setAdv] = useState('');
  const slip = salarySlip(s, month);
  const monthName = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString(p.lang === 'hindi' ? 'hi-IN' : 'en-IN', { month: 'long', year: 'numeric' });
  const shift = (n: number) => setMonth(dayKey(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1)).slice(0, 7));
  const text = L(
    `🧾 Salary slip — ${p.profile.name}\n${s.name} · ${monthName}\nHaazir: ${slip.present} · Aadha din: ${slip.half} · Chhutti: ${slip.absent}\nKamai: ${rs(slip.earned_paise)}\nAdvance: −${rs(slip.advances_paise)}\nDena: ${rs(slip.payable_paise)}`,
    `🧾 Salary slip — ${p.profile.name}\n${s.name} · ${monthName}\nPresent: ${slip.present} · Half days: ${slip.half} · Absent: ${slip.absent}\nEarned: ${rs(slip.earned_paise)}\nAdvance: −${rs(slip.advances_paise)}\nPayable: ${rs(slip.payable_paise)}`,
    `🧾 सैलरी स्लिप — ${p.profile.name}\n${s.name} · ${monthName}\nहाज़िर: ${slip.present} · आधा दिन: ${slip.half} · छुट्टी: ${slip.absent}\nकमाई: ${rs(slip.earned_paise)}\nएडवांस: −${rs(slip.advances_paise)}\nदेना: ${rs(slip.payable_paise)}`,
  );
  return (
    <Sheet title={s.name} onClose={p.onClose} closeLabel={L('Band karein', 'Close', 'बंद करें')}>
      <div className="flex items-center justify-between">
        <button className="ds-btn ds-btn-ghost px-2" onClick={() => shift(-1)}>‹</button>
        <p className="font-bold text-ink">{monthName}</p>
        <button className="ds-btn ds-btn-ghost px-2" onClick={() => shift(1)} disabled={month >= today().slice(0, 7)}>›</button>
      </div>
      <Stats
        items={[
          { label: L('Haazir', 'Present', 'हाज़िर'), value: `${slip.paid_days}` },
          { label: L('Kamai', 'Earned', 'कमाई'), value: rs(slip.earned_paise) },
          { label: L('Advance', 'Advance', 'एडवांस'), value: rs(slip.advances_paise), tone: 'amber' },
          { label: L('Dena', 'Payable', 'देना'), value: rs(slip.payable_paise), tone: 'brand' },
        ]}
      />
      <div className="flex gap-2">
        <input className="ds-input" inputMode="decimal" value={adv} onChange={(e) => setAdv(e.target.value)} placeholder={L('Advance ₹', 'Advance ₹', 'एडवांस ₹')} />
        <button
          className="ds-btn ds-btn-secondary shrink-0"
          disabled={!toPaise(adv)}
          onClick={() => {
            p.api.update('staff', s.id, (x) => ({ ...x, advances: [...x.advances, { date: today(), paise: toPaise(adv)! }] }));
            setAdv('');
          }}
        >
          {L('Advance diya', 'Gave advance', 'एडवांस दिया')}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button className="ds-btn ds-btn-wa" onClick={() => sendWa(s.phone, text)}>
          <Send className="w-4 h-4" /> {L('Slip bhejein', 'Send slip', 'स्लिप भेजें')}
        </button>
        <button
          className="ds-btn ds-btn-primary"
          disabled={slip.paid_paise >= slip.payable_paise}
          onClick={() => p.api.update('staff', s.id, (x) => ({ ...x, salary_paid: { ...x.salary_paid, [month]: slip.payable_paise } }))}
        >
          {slip.paid_paise >= slip.payable_paise && slip.paid_paise > 0 ? `✓ ${L('Salary di', 'Paid', 'सैलरी दी')}` : L('Salary de di', 'Mark paid', 'सैलरी दे दी')}
        </button>
      </div>
      <button
        className="ds-btn ds-btn-ghost w-full text-rose-600"
        onClick={() => {
          if (window.confirm(L(`${s.name} ko staff list se hatayein?`, `Remove ${s.name} from staff?`, `${s.name} को हटाएँ?`))) {
            p.api.update('staff', s.id, { active: false });
            p.onClose();
          }
        }}
      >
        <Trash2 className="w-4 h-4" /> {L('Staff hatayein', 'Remove staff', 'स्टाफ़ हटाएँ')}
      </button>
    </Sheet>
  );
};

/* ================================== Grahak notes ================================== */

type SpeechCtor = new () => { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; start: () => void };

export const NotesTool: React.FC<ToolProps & Back> = (p) => {
  const L = useT(p.lang);
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [listening, setListening] = useState(false);
  const notes = p.api.tools.notes;
  const shown = notes.filter((n) => !q || `${n.customer_name} ${n.text}`.toLowerCase().includes(q.toLowerCase()));
  const Speech = (window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: SpeechCtor }).webkitSpeechRecognition;
  const listen = () => {
    if (!Speech) return;
    const r = new Speech();
    r.lang = p.lang === 'english' ? 'en-IN' : 'hi-IN';
    r.interimResults = false;
    r.onresult = (e) => setText((t) => `${t ? `${t} ` : ''}${e.results[0][0].transcript}`);
    r.onend = () => setListening(false);
    setListening(true);
    r.start();
  };
  return (
    <Shell title={L('Grahak ki baatein', 'Customer notes', 'ग्राहक की बातें')} sub={L('"Har mahine 5 tareekh ko deta hai" — yaad rakhne wali baatein', 'Things worth remembering about each customer', 'याद रखने वाली बातें')} onBack={p.onBack} backLabel={L('Wapas', 'Back', 'वापस')}>
      <div className="ds-card p-4 space-y-3">
        <NameInput value={name} onChange={setName} customers={p.customers} placeholder={L('Grahak ka naam', 'Customer name', 'ग्राहक का नाम')} />
        <div className="flex gap-2">
          <textarea className="ds-input min-h-[72px]" value={text} onChange={(e) => setText(e.target.value)} placeholder={L('Jaise: salary 5 tareekh ko aati hai, sirf Amul doodh', 'e.g. gets salary on the 5th, only buys Amul milk', 'जैसे: सैलरी 5 तारीख़ को आती है')} />
          {Speech && (
            <button className={`ds-icon-btn w-12 h-auto shrink-0 ${listening ? 'bg-rose-500 text-white animate-pulse' : 'bg-brand-50 text-brand'}`} onClick={listen} aria-label={L('Bolkar likhein', 'Dictate', 'बोलकर लिखें')}>
              <Mic className="w-5 h-5" />
            </button>
          )}
        </div>
        <button
          className="ds-btn ds-btn-primary w-full"
          disabled={!name.trim() || !text.trim()}
          onClick={() => {
            p.api.add('notes', { customer_id: customerIdFor(p.customers, name), customer_name: name.trim(), text: text.trim() });
            setText('');
          }}
        >
          <NotebookPen className="w-4 h-4" /> {L('Note save karein', 'Save note', 'नोट सेव करें')}
        </button>
      </div>
      {notes.length > 3 && <input className="ds-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Naam ya baat se dhoondhein', 'Search', 'खोजें')} />}
      {shown.length === 0 ? (
        <Empty icon={<NotebookPen className="w-6 h-6" />} title={L('Koi note nahi', 'No notes yet', 'कोई नोट नहीं')} text={L('Grahak ke baare mein jo baat yaad rakhni ho, bolkar ya likhkar save karein. Khata kholne par dikhegi.', 'Save anything worth remembering about a customer, by voice or text.', 'बोलकर या लिखकर सेव करें।')} />
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2">
          {shown.map((n) => (
            <div key={n.id} className="ds-card p-3.5">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-ink">{n.customer_name}</p>
                <button className="text-muted hover:text-rose-600" onClick={() => p.api.remove('notes', n.id)} aria-label={L('Hatayein', 'Delete', 'हटाएँ')}>
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-ink mt-1 whitespace-pre-wrap">{n.text}</p>
              <p className="text-[11px] text-muted mt-1.5">{fmtDay(n.created_at.slice(0, 10), p.lang)}</p>
            </div>
          ))}
        </div>
      )}
    </Shell>
  );
};

/* ================================== GST report ================================== */

export const GstTool: React.FC<ToolProps & Back & { bills: Bill[] }> = (p) => {
  const L = useT(p.lang);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    d.setDate(0); // last month by default (that's what gets filed)
    return dayKey(d).slice(0, 7);
  });
  const g = useMemo(() => gstr1(p.bills, month), [p.bills, month]);
  const months = useMemo(() => {
    const out: string[] = [];
    const d = new Date();
    for (let i = 0; i < 12; i++) {
      out.push(dayKey(new Date(d.getFullYear(), d.getMonth() - i, 1)).slice(0, 7));
    }
    return out;
  }, []);
  const download = () => {
    const blob = new Blob([`﻿${gstr1Csv(g)}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `GSTR1-${month}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const b2b = g.rows.filter((r) => r.section === 'B2B');
  return (
    <Shell title={L('GST report (GSTR-1)', 'GST report (GSTR-1)', 'GST रिपोर्ट (GSTR-1)')} sub={L('Mahine ke tax bill — CA / accountant ke liye Excel', "The month's tax invoices — Excel for your CA", 'महीने के टैक्स बिल — CA के लिए')} onBack={p.onBack} backLabel={L('Wapas', 'Back', 'वापस')}>
      <div className="flex flex-wrap items-center gap-2">
        <select className="ds-input w-auto" value={month} onChange={(e) => setMonth(e.target.value)}>
          {months.map((m) => (
            <option key={m} value={m}>
              {new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).toLocaleDateString(p.lang === 'hindi' ? 'hi-IN' : 'en-IN', { month: 'long', year: 'numeric' })}
            </option>
          ))}
        </select>
        <button className="ds-btn ds-btn-primary" onClick={download} disabled={g.totals.invoices === 0}>
          <Download className="w-4 h-4" /> {L('Excel (CSV) download', 'Download CSV', 'CSV डाउनलोड')}
        </button>
      </div>
      <Stats
        items={[
          { label: L('Tax bill', 'Invoices', 'टैक्स बिल'), value: String(g.totals.invoices) },
          { label: L('Taxable', 'Taxable', 'टैक्सेबल'), value: rs(g.totals.taxable_paise) },
          { label: 'CGST + SGST', value: rs(g.totals.cgst_paise + g.totals.sgst_paise), tone: 'brand' },
          { label: L('Kul', 'Total', 'कुल'), value: rs(g.totals.total_paise) },
        ]}
      />
      {g.totals.invoices === 0 ? (
        <Empty icon={<FileSpreadsheet className="w-6 h-6" />} title={L('Is mahine koi tax bill nahi', 'No tax invoices this month', 'इस महीने कोई टैक्स बिल नहीं')} text={L('Settings mein GST "Regular" chunein aur Bill se tax invoice banayein — yahan apne aap judega.', 'Set GST to "Regular" in Settings and make tax invoices from Bills — they show up here.', 'सेटिंग्स में GST "Regular" चुनें।')} />
      ) : (
        <>
          <div className="ds-card overflow-x-auto">
            <p className="px-4 pt-3.5 pb-2 font-bold text-ink">{L('B2C — rate ke hisaab se (Table 7)', 'B2C by rate (Table 7)', 'B2C — रेट के हिसाब से')}</p>
            <table className="w-full text-sm min-w-[420px]">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="text-left px-4 py-2">{L('Rate', 'Rate', 'रेट')}</th>
                  <th className="text-right px-4 py-2">{L('Taxable', 'Taxable', 'टैक्सेबल')}</th>
                  <th className="text-right px-4 py-2">CGST</th>
                  <th className="text-right px-4 py-2">SGST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {g.b2c_by_rate.map((r) => (
                  <tr key={r.rate}>
                    <td className="px-4 py-2 font-bold">{r.rate}%</td>
                    <td className="px-4 py-2 text-right tabular-nums">{rs(r.taxable_paise)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{rs(r.cgst_paise)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{rs(r.sgst_paise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {b2b.length > 0 && (
            <div className="ds-card overflow-x-auto">
              <p className="px-4 pt-3.5 pb-2 font-bold text-ink">{L('B2B — GSTIN wale grahak (Table 4)', 'B2B — customers with GSTIN (Table 4)', 'B2B — GSTIN वाले ग्राहक')}</p>
              <table className="w-full text-sm min-w-[520px]">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="text-left px-4 py-2">GSTIN</th>
                    <th className="text-left px-4 py-2">{L('Bill', 'Invoice', 'बिल')}</th>
                    <th className="text-right px-4 py-2">{L('Rate', 'Rate', 'रेट')}</th>
                    <th className="text-right px-4 py-2">{L('Taxable', 'Taxable', 'टैक्सेबल')}</th>
                    <th className="text-right px-4 py-2">{L('Tax', 'Tax', 'टैक्स')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {b2b.map((r, i) => (
                    <tr key={i}>
                      <td className="px-4 py-2 font-mono text-xs">{r.gstin}</td>
                      <td className="px-4 py-2">{r.invoice}</td>
                      <td className="px-4 py-2 text-right">{r.rate}%</td>
                      <td className="px-4 py-2 text-right tabular-nums">{rs(r.taxable_paise)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{rs(r.cgst_paise + r.sgst_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-muted">{L('Sirf ek hi state ke andar ki bikri (CGST + SGST) maani gayi hai. Filing se pehle CA se milaa lein.', 'Assumes intra-state sales (CGST + SGST). Check with your CA before filing.', 'फ़ाइलिंग से पहले CA से मिला लें।')}</p>
        </>
      )}
    </Shell>
  );
};
