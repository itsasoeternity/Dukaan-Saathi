/**
 * Privacy policy (/privacy) and terms (/terms).
 * DRAFT written from what the app actually does. It is not legal advice: have a lawyer review it
 * (DPDP Act 2023) before launch, and set VITE_SUPPORT_EMAIL so users can reach you.
 */
import React from 'react';
import { Store } from 'lucide-react';

const SUPPORT = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined) || '';
const UPDATED = '4 December 2026';

const H: React.FC<{ children: React.ReactNode }> = ({ children }) => <h2 className="text-base font-extrabold text-[#0B3D2E] mt-6 mb-2">{children}</h2>;

function Contact() {
  return SUPPORT ? (
    <a href={`mailto:${SUPPORT}`} className="font-bold text-[#1F7A5C] underline">{SUPPORT}</a>
  ) : (
    <span>app ke Settings page par diye gaye support contact par</span>
  );
}

const Privacy = () => (
  <>
    <p>
      Dukaan Saathi kirana dukaanon ke liye udhaar khata, bill, reminder aur stock app hai. Yeh policy batati hai ki hum kaunsa data
      rakhte hain, kyun, aur aap use kaise control karte hain.
    </p>
    <H>1. Hum kaunsa data rakhte hain</H>
    <ul className="list-disc pl-5 space-y-1">
      <li><b>Dukaan ka account:</b> email, password (sirf encrypted hash), dukaan ka naam, owner ka naam, phone, UPI ID, pata, GSTIN.</li>
      <li><b>Grahakon ka khata</b> (dukaandar jo likhta hai): naam, note, udhaar/jama entries, bills. Phone number sirf grahak ki sehmati se, sehmati ki tareekh ke saath.</li>
      <li><b>Stock:</b> product list, shelf photo ke chhote thumbnail aur unke results, supplier ke naam/number.</li>
      <li><b>Owner ka apna hisaab ("Apna" space)</b>: kharcha, aamdani, lena-dena ke naam, bills/EMI, budget aur bachat goals. Yeh sirf owner ke login se dikhta hai — dukaan ke reports, grahakon aur admin ko kabhi nahi.</li>
      <li><b>Chat history</b> sirf aapke phone/browser mein rehti hai, server par nahi jaati.</li>
    </ul>
    <H>2. Data ka upyog</H>
    <p>Sirf: udhaar ka hisaab, bill, payment reminder, receipt, stock/reorder, aur dukaandar ke liye reports. Hum data bechte nahi, aur ads ke liye use nahi karte.</p>
    <H>3. AI (Google Gemini)</H>
    <p>
      Voice note, shelf photo aur (unclear voice entry ke liye) grahakon ke naam Google Gemini ko bheje jaate hain taaki app samajh sake.
      Phone number, balance aur bills AI ko nahi bheje jaate. Saaf likhi entries phone par hi samjhi jaati hain, AI tak nahi jaati.
    </p>
    <H>4. WhatsApp</H>
    <p>App apne aap koi message nahi bhejta. Reminder, receipt, bill aur offers WhatsApp mein khulte hain; "send" dukaandar dabata hai.
      Offers (campaign) sirf un grahakon ko jinhone haan kahi ho, aur har message mein "STOP" ka option hota hai.</p>
    <H>5. Kaun dekh sakta hai</H>
    <ul className="list-disc pl-5 space-y-1">
      <li>Har dukaan ka khata sirf usi dukaan ke login se dikhta hai.</li>
      <li>Platform admin ko sirf dukaan-level totals dikhte hain, grahakon ke naam, number ya alag-alag balance nahi.</li>
      <li>Grahak ka "khata link" ya "bill link" sirf usi grahak/bill ka data dikhata hai; dukaandar ise kabhi bhi band kar sakta hai.</li>
    </ul>
    <H>6. Aapke adhikaar</H>
    <ul className="list-disc pl-5 space-y-1">
      <li>Dukaandar kisi bhi grahak ka data export ya delete kar sakta hai (Khata → grahak).</li>
      <li>Grahak apna data dekhne, sudharne ya hatane ke liye dukaan se ya humse sampark kar sakte hain.</li>
      <li>Account band karne ke liye sampark karein: <Contact />.</li>
    </ul>
    <H>7. Suraksha aur storage</H>
    <p>Data HTTPS par bheja jata hai aur database mein rakha jata hai; passwords hash karke. Offline entries pehle phone mein save hoti hain aur net aane par server par jaati hain.</p>
    <H>8. Kab tak</H>
    <p>Jab tak account chalu hai. Account delete hone par data hata diya jata hai (backup se 30 din ke andar).</p>
    <H>9. Sampark</H>
    <p>Privacy ke sawaal ya shikayat: <Contact />.</p>
  </>
);

const Terms = () => (
  <>
    <p>Dukaan Saathi use karke aap in sharton se sehmat hain.</p>
    <H>1. Service</H>
    <p>Dukaan Saathi khata, bill, reminder aur stock ke liye ek madadgar tool hai. Entries aur bills ki zimmedari dukaandar ki hai; har entry save hone se pehle aap confirm karte hain.</p>
    <H>2. GST bill</H>
    <p>App aapki di hui GSTIN, rate aur HSN se bill banata hai. Sahi tax rate, format aur filing ki zimmedari dukaandar ki hai — apne CA se confirm karein. Abhi sirf rajya ke andar ki bikri (CGST + SGST) support hai.</p>
    <H>3. AI ki seemayein</H>
    <p>Voice aur shelf photo AI se samjhe jaate hain aur galti ho sakti hai. Shelf scanner sahi ginti nahi batata. Udhaar seema aur reminder din sirf sujhaav hain.</p>
    <H>4. WhatsApp</H>
    <p>Grahakon ko message bhejne se pehle unki sehmati lena aur WhatsApp ke niyam maanna dukaandar ki zimmedari hai. Spam ya bina sehmati promotion mana hai.</p>
    <H>5. Account</H>
    <p>Apna password surakshit rakhein. Galat istemaal par account suspend ho sakta hai.</p>
    <H>6. Payment</H>
    <p>App khud paisa nahi leta ya bhejta; UPI payment grahak ke UPI app mein hota hai. Jama entry dukaandar khud likhta hai.</p>
    <H>7. Zimmedari ki seema</H>
    <p>Service "jaisi hai" di jati hai. Data ka regular backup (Excel/JSON) lete rahein.</p>
    <H>8. Sampark</H>
    <p><Contact /></p>
  </>
);

export const LegalPage: React.FC<{ kind: 'privacy' | 'terms' }> = ({ kind }) => (
  <div className="min-h-screen bg-[#F2F8F5] text-[#123D31] p-4">
    <div className="max-w-2xl mx-auto bg-white rounded-3xl border border-emerald-100 shadow-xs p-6 text-sm leading-relaxed">
      <a href="/" className="inline-flex items-center gap-2 text-[#0B3D2E] font-extrabold mb-4">
        <Store className="w-5 h-5 text-[#1F7A5C]" /> Dukaan Saathi
      </a>
      <h1 className="text-2xl font-black text-[#0B3D2E]">{kind === 'privacy' ? 'Privacy Policy' : 'Terms of Use'}</h1>
      <p className="text-xs text-gray-500 mb-4">Last updated: {UPDATED}</p>
      {kind === 'privacy' ? <Privacy /> : <Terms />}
      <p className="text-xs text-gray-500 mt-8 border-t border-gray-100 pt-3">
        <a href="/privacy" className="underline">Privacy</a> • <a href="/terms" className="underline">Terms</a> • <a href="/" className="underline">App kholein</a>
      </p>
    </div>
  </div>
);
