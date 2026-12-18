# Dukaan Saathi

> **Dukaan Saathi is a digital assistant for small Indian shops.** It replaces the paper khata and the guesswork
> about stock with one simple phone app that speaks Hinglish, Hindi or English.

## About

Most kirana stores, medical shops and small businesses in India still run on a paper notebook: who owes how much,
what was sold and what needs ordering. Dukaan Saathi puts all of that on the owner's phone:

- **Khata (udhaar book):** credit and payments by voice or text, with the products each customer took.
  Customers can open their own account by scanning the shop's QR code.
- **Payment collection:** WhatsApp reminders with a UPI link and QR code, plus a trust score for each customer.
- **Stock that keeps itself up to date:** every bill and khata entry takes items off the shelf. The owner gets an
  alert at 5 units and at every lower count, and shelf photos and barcodes help add products.
- **GST bills, expenses and a daily dashboard** with the numbers that matter to a small shop.
- **A personal space** for the owner's own household money, kept separate from the shop's books.

It is a paid app: every new shop gets a 2-day free trial, then pays by UPI to unlock premium. An admin panel
approves shops and payments, and it never shows customers' personal data.

**Status:** a working prototype following *Dukaan Saathi: App Build Spec* (10 Nov 2026). Phase 1 is done in
code; from Phase 2 there is now email login, per-shop data on the server and an admin dashboard (built on
Express + Postgres instead of the FastAPI the spec suggests, so the existing TypeScript code is reused).
The WhatsApp chat inside the app is a simulation; reminders open real WhatsApp and the owner taps send.

## Logins

| Who | Where | How |
| --- | --- | --- |
| Shop owner (vendor) | `/` | Email + password. Sign up on the login screen, or the admin creates the account. Each shop's khata is saved on the server and only that shop can read it. |
| Platform admin | `/admin` | `ADMIN_EMAIL` / `ADMIN_PASSWORD` environment variables (never stored in code). Creates, edits, suspends and deletes vendors, resets passwords, approves / disables shops, unlocks or locks premium, sets the free trial, approves UPI payments (UTR), sees each shop's business numbers, platform totals and AI usage. |
| Demo | `/` → "Bina login demo dekhein" | Sample data in this browser only; AI features are off. |

The admin sees shop-level totals only — never a shop's customer names, phone numbers or per-customer
balances (spec, DPDP section). There is a test for this.

## Run it

```bash
npm install
cp .env.example .env      # optional: add GEMINI_API_KEY for voice notes and shelf photos
npm run dev               # http://localhost:3000
```

Without a Gemini key the app still works: typed entries go through the rule-based parser, and shelf photos
return a clearly marked demo result. Voice notes need the key; without it the browser's own speech
recognition transcript is used when the browser has one.

| Command | What it does |
| --- | --- |
| `npm run dev` | Express server + Vite dev server |
| `npm run build` then `npm start` | Production build served by the same server |
| `npm test` | 81 tests (incl. GST maths, pay links, templates, campaigns, Self book, Excel, bill links); (parser, matching, ledger maths, reminders, receipts, credit limit, reminder day, statement links, shelf rules, migration, login, admin privacy, vendor isolation) |
| `npm run eval` | Parser accuracy on the 50 utterances in `eval/utterances.json` |
| `npm run eval:voice -- <folder>` | Accuracy on real recordings (see `eval/README.md`) |
| `npm run lint` | TypeScript check |

## How the spec maps to the code

### Core flows

| Spec | Where | Notes |
| --- | --- | --- |
| Voice udhaar entry, "Sahi hai?" before saving | `src/components/assistant/AssistantChat.tsx` | Every credit, payment or sale shows a card. Only "Haan, sahi hai" saves. "Badlo" lets the owner change customer (fuzzy suggestions first, or a new customer), amount, type and note. Unsure parses open in edit mode, and the save button stays disabled until a customer and amount are set. |
| Hindi number words ("paanch sau" → 500) | `src/lib/hindiNumbers.ts` | sau / hazaar / lakh, dedh, dhai, saade, sawa, paune, Devanagari words and digits, ₹ and "rupaye", "1.5k". Quantities ("2 kilo") and phone numbers are never read as money. Ambiguous words ("do", "saath", "ek") only count before a multiplier. |
| Customer name matching ("Sharma ji" → right record) | `src/lib/customerMatch.ts` | Jaro-Winkler on phonetic keys, Devanagari transliteration, honorifics ignored, relation words ("chachi") weighted. Unknown names are never forced onto a customer; two close matches are flagged as ambiguous. |
| Payment reminder, nothing sent automatically | `src/components/reminders/RemindersScreen.tsx`, `src/lib/reminders.ts` | Message in Hinglish, Hindi or English, three tones, saved as per-shop settings. Opens a prefilled `wa.me` link; the owner taps send in WhatsApp. The log records `link_opened_at`, not "sent". |
| Shelf photo: gaps and low stock, no unit counts | `src/lib/shelf.ts`, `src/components/stock/StockScreen.tsx` | The prompt forbids counts and `sanitizeDetections` strips any count that comes back ("sirf 2 packet bache" → "thoda hi stock"). The catalog stores a status (ok / low / out / unknown), never a number. Scan history, comparison with the previous scan, reorder list, CSV export and WhatsApp order to the supplier. |
| Daily dashboard | `src/components/home/HomeDashboard.tsx`, `src/lib/ledger.ts` | Sales, money pending, money recovered, new udhaar, low-stock items, overdue customers, top products and top customers (7 days), 7-day chart. All numbers come from the same functions over the transaction log. |
| Saathi chat with language toggle | `AssistantChat.tsx`, `Header.tsx` | Also answers balance questions, "kis kis ka baaki hai" and "aaj ka hisaab". |

### Data model (`src/types/index.ts`)

Matches the spec table. Amounts are integer **paise** everywhere (`amount_paise`, `mrp_paise`); rupees only
appear at the edges (input boxes, display, UPI links). Every record has `shop_id`. Customer has
`consent_given_at`; Transaction has `confirmed_at` and `type` credit / payment / sale; Product has `aliases`
and `low_stock_threshold`; ShelfScan has `image_ref` and `detected_items`; Reminder has `link_opened_at`.
Customer balance is derived from the transaction log rather than stored, so it cannot drift.
Data saved by the older prototype (rupee amounts) is migrated once on load (`src/lib/storage.ts`).

### Privacy and consent (DPDP)

| Spec rule | How it is handled |
| --- | --- |
| Consent before storing a phone number, with the date | Add-customer and "+ Number jodein" forms require a consent tick; `consent_given_at` is saved. A phone number without consent is dropped. Consent can be withdrawn (the number is deleted, the khata stays). |
| Tell the shop what the data is for | Onboarding notice and Settings: udhaar tracking and payment reminders only. |
| Export or delete a customer's data | Khata → customer → "Grahak ka data export" (JSON) / "Data delete karein" (customer, transactions and reminders). |
| Balances visible only to the owning shop | Each shop logs in; the API only returns a shop's own data (tested). |
| Admin panel shows aggregates only | `/admin` stores and shows per-shop totals computed on sync; customer lists are never returned to the admin. |
| No names or phone numbers in server logs | The server logs JSON events with sizes, timings and token counts only. Request bodies are never logged. |
| Reminders contain only amount, shop name and UPI link | Templates are fixed code (no AI), with no customer name; a test checks every language and tone. |

Also: phone numbers are never sent to Gemini (only customer ids and names), and the privacy notice says so.
This is a product requirement, not legal advice; get a lawyer to review it before a real pilot.

### AI cost

`server.ts` calls Gemini only for voice notes, shelf photos, the festival planner, and typed text that the
rule-based parser is unsure about. Daily summaries and reminders no longer use AI. Gemini output is
cross-checked: the amount and customer id are re-derived by our own code. `GET /api/usage` shows token use
per voice entry and per shelf photo, and a cost estimate if you set the price env vars (see `.env.example`).

## Trust and collection features

| Feature | Where | How it works |
| --- | --- | --- |
| Customer statement link | Khata → customer → "Grahak ka khata link" | A read-only page (`/s/<token>`) where the customer sees their own entries and balance, with a UPI pay button. Only that customer's data is returned, never phone numbers. The owner can turn the link off or make a new one; old links then stop working. Needs a login (the khata must be on the server). |
| Receipt after each entry | Khata → customer → tick "Har entry ke baad WhatsApp receipt"; then a "Receipt bhejein" button after every saved entry (Khata and chat) | Short WhatsApp message with the entry, the new balance, the shop name and the statement link if there is one. Only for customers with a phone saved with consent who agreed to receipts; the owner taps send. |
| Credit-limit suggestion | Khata → customer → "Udhaar ki seema" | Suggests a limit from the biggest balance the customer built up and fully repaid, scaled by the Bharosa score. The owner sets the real limit; above it the app warns but still lets the owner save. |
| Best reminder day | Reminders | The weekday each customer usually pays on (at least 3 payments and a clear favourite), plus the shop-wide pattern. Customers whose day is today or tomorrow are marked. |
| Offline queue | Everywhere (logged-in shops) | Entries are saved on the phone first. Without signal the header shows "Offline • phone par saved"; changes upload when the network returns (also retried every 30 s and on the next app start). A service worker lets the app open with no signal. Logging out with unsent changes asks for confirmation. |

Logic lives in `src/lib/customerInsights.ts`, `src/lib/statement.ts` and `src/lib/reminders.ts`, with tests in `tests/features.test.ts` and `tests/server.test.ts`.

Limits: offline sync is "last save wins" for the whole khata. If two phones edit the same shop offline at the same time, the later upload replaces the earlier one. One phone per shop is fine.

## Billing, books, campaigns and reports

| Feature | Where | How it works |
| --- | --- | --- |
| GST bills + WhatsApp PDF | **Bill** tab; settings in Settings → "Bill aur GST" | GST-registered shops get a **Tax Invoice** (CGST + SGST per rate, HSN, place of supply, amount in words); composition shops a **Bill of Supply**; others a plain **Bill**. Rates can include GST (MRP style) or exclude it. Items come from the catalog (rate, GST %, HSN) or are typed. Payment cash/UPI adds a sale; udhaar adds a credit to the customer's khata. **WhatsApp PDF**: on phones the share sheet attaches the PDF; on desktop WhatsApp opens with a bill link and the PDF downloads. Customers can open `/b/<token>` to view or download the bill. Bills can be cancelled (entry removed, bill kept marked). Intra-state only; confirm rates with a CA. |
| Business / Self books | **Khata** → Business \| Self | **Self** = the owner's own daily expenses with categories, monthly total, change vs last month and category bars. Never counted in shop numbers, reports or admin totals. **Business → Dukaan kharcha** records shop expenses (rent, bijli, staff...), shown on the dashboard. Voice/text works too: "aaj 200 ka petrol kharcha", "dukaan ka kiraya 8000 kharcha". |
| Better reminder messages | Reminders | Short lines, bold amount, link on its own line. WhatsApp does not make `upi://` links clickable, so messages now carry an https **pay link** (`/p/<token>`) that opens a page with a UPI button and QR. The token holds only UPI id, shop name and amount. |
| Own template | Reminders → "Template likhein / badlein" | Placeholders `{rashi}`, `{dukaan}`, `{pay_link}` (no customer name or phone, by design). |
| Promotion campaigns | Reminders → "Offer / Campaign" | Ready-made offers (tyohar, naya stock, home delivery, weekend sale) or your own. Sent one by one to customers who opted in to offers (Khata → customer → "Offers ke message"), or shared to WhatsApp Status / Broadcast. Every message ends with a "STOP" opt-out line. |
| Excel report | Khata → "Excel report", Settings | `.xlsx` with Summary, Mahine-war (12 months), Grahak (status colours), Entries, Bills, Dukaan kharcha and optionally Self kharcha. Data bars on amounts give a chart-like view inside Excel; filters and frozen headers. |
| Reorder and shelf | Stock | Photos are tagged by rack/section and compared with the last photo of the same rack. "Sab khatam/kam items reorder mein" in one tap. Per supplier: "WhatsApp order" marks it ordered; "Saman aa gaya" marks items in stock and moves the order to history; "Dobara order" repeats it. Catalog items can be edited (bill rate, MRP, GST, HSN, reorder size, supplier). |
| Publish basics | `/privacy`, `/terms`, robots.txt, error screen | Draft privacy policy and terms written from what the app does (get a lawyer to review). Set `VITE_SUPPORT_EMAIL`. Mobile bottom bar: Home, Khata, mic, Bill, Aur (Stock, Reminders, Insights, Chat, Settings). |

## Before making claims (pitch checklist)

- **Voice accuracy is not measured yet.** The 100% figure is on 50 typed utterances written by the developer. Record 50 real voice notes in noisy shops and run `npm run eval:voice` before saying how well voice works.
- **Reminders are not automatic.** Every reminder and receipt opens WhatsApp and the owner taps send. Some competitors send automatically. Automatic sending needs the WhatsApp Cloud API and Meta approval, so say "one-tap reminders", not "automatic reminders".
- **Languages:** Hindi, English and Hinglish only.
- **Competitor features have not been checked first-hand.** Don't claim to be better than Khatabook or OkCredit on a feature without checking it.
- **Not built yet (later):** more Indian languages, inter-state (IGST) bills, e-invoicing / e-way bills, automatic WhatsApp sending.

## Acceptance criteria

| Criterion | Status |
| --- | --- |
| "Sharma ji ko 500 udhaar" creates a 500 credit only after the owner confirms | ✅ Done; unit test plus browser check |
| Wrong customer name or amount can be corrected before saving | ✅ Done; browser check (₹150 edited to ₹175, ₹175 saved) |
| Reminder opens WhatsApp with amount and UPI link; nothing sent until the owner taps send | ✅ Done; prefilled `wa.me` link, tested |
| Shelf photo flags low or missing items, never exact counts | ✅ Done; prompt rule plus sanitiser plus tests |
| Dashboard totals match the transaction log for the same date range | ✅ Done; property test over 20 random logs |
| Admin panel shows no names, phones or individual balances | ✅ Done; `/admin` shows shop-level totals only, checked by an end-to-end test |
| Voice accuracy measured on 50 real noisy recordings, as a percentage | ⏳ Harness ready (`npm run eval:voice`); needs real recordings |

Parser accuracy on the 50-utterance set is 100%. Those utterances were written while building the parser, so
treat the figure as a regression baseline, not field accuracy (see `eval/README.md`).

## Build phases

1. **Harden the prototype** — done in code: number parsing, fuzzy matching, 50-utterance eval, paise data
   model, consent, deterministic reminders, count-free shelf results. Still to do: test with real shopkeepers
   and run the real-recording voice eval.
2. **Backend** — done in a first version: Express API (`src/server/`), Postgres or JSON-file storage,
   email login, per-shop data, AI calls on the server behind login. Not done: Google login, a Hindi
   speech-to-text provider (still Gemini), choosing final hosting.
3. **WhatsApp Cloud API** — not started (needs a backend and Meta approval).
4. **Reminders** — templates, per-shop settings and manual send are done; automatic sending waits for
   Phase 3 and the owner's approval.
5. **Shelf scanner and reorder** — history, comparison and reorder export exist in the prototype.
6. **Dashboard and admin** — dashboard with Aaj / 7 / 30 din / Sab filter, top products and customers,
   repayment speed; admin dashboard with vendor management and platform totals. Not built: trends, slow
   products, supplier spend.

Not in scope (spec): in-app payments, GST invoicing, multi-shop chains, exact inventory counts, automatic
WhatsApp sending before Cloud API approval. Open questions: pricing, speech-to-text provider, database and
hosting, data retention, competitor features (not checked).

## Deploy on Vercel

The API runs as one Vercel function (`api/index.ts`, routed by `vercel.json`); the React app is the static build.

1. **Database:** Vercel → your project → Storage → create a **Neon** (Postgres) database and connect it.
   This sets `DATABASE_URL`. The table is created automatically on first use.
2. **Environment variables** (Project → Settings → Environment Variables), then redeploy:
   - `ADMIN_EMAIL`, `ADMIN_PASSWORD` — your admin login for `/admin`
   - `SESSION_SECRET` — a long random string
   - `GEMINI_API_KEY` — needed for voice notes and shelf photos
   - `PREMIUM_UPI_ID` — UPI ID that receives premium payments; `SUPPORT_WHATSAPP` — 10-digit help number
   - optional: `TRIAL_DAYS` (default 2), `PREMIUM_PRICE_MONTHLY` (299), `PREMIUM_PRICE_YEARLY` (2499)
   - WhatsApp Saathi: `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`,
     `WHATSAPP_BOT_NUMBER`, `CRON_SECRET`; optional `WHATSAPP_REPORT_TEMPLATE`, `WHATSAPP_REPORT_LANG`
     (see `.env.example`). In the Meta app set the webhook to `https://<your-site>/api/whatsapp/webhook`.
     The 9 pm report runs from Vercel Cron (`vercel.json`, 15:30 UTC).
3. Open `https://<your-site>/admin`, log in, and create vendors (or let shops sign up).

Without `DATABASE_URL` the API still runs but stores data in `/tmp`, which Vercel wipes; the admin dashboard
shows a warning. Without `GEMINI_API_KEY` shelf photos show a clear error instead of fake results.

Locally: `cp .env.example .env`, fill in the values, `npm run dev`. Data goes to `./data/` (git-ignored)
unless `DATABASE_URL` is set.
