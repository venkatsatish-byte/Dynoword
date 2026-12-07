# Templara

**Document automation for small businesses.** Turn the quotes, invoices, agreements and letters you write again
and again into templates. Fill in a short form, and Templara produces the finished document — totals worked out,
optional clauses in or out, one table row per line item — ready to download as .docx or PDF.

Templara is built on the Dynoword word processor, so templates are ordinary documents you design and edit
yourself. It runs in any modern browser, installs like an app on Windows, macOS, iPhone, iPad and Android, and
works offline.

> **Before launch:** "Templara" was picked as an invented name to lower the risk of trademark conflicts, but it has
> not been cleared. Search EUIPO/TMview, the USPTO and India's IP office (classes 9 and 42) and check domains before
> you use it publicly.

## Document automation

### How it works

1. Start from a ready-made template (**File → New → Automation templates**) or any document.
2. Add fields with the **Automate** tab, or type tags in double braces, e.g. `{{client_name}}`.
3. Open **Automate → Fill & generate**. Templara builds a form from the tags.
4. Fill it in and choose **Create document** (a new, finished document saved in Recent), **.docx** or
   **Print / PDF**. The template itself never changes, and the form remembers the last values.

### Ready-made templates

| Template | Market | Shows off |
| --- | --- | --- |
| Service quote | US | line items, sales tax, deposit and balance, optional warranty, "valid until" date |
| GST tax invoice | India | HSN/SAC, CGST + SGST or IGST by type of supply, amount in words (lakh/crore) |
| Rent agreement | India | 11-month term end date, rent and deposit in words, lock-in, maintenance clause |
| Mutual NDA | US | term end date, optional non-solicitation clause, governing law |
| Offer letter | India | CTC breakdown (basic, HRA, PF, special allowance), probation, joining bonus |

Each comes with sample values so you can try **Create document** straight away. The legal-style templates are
starting points, not legal advice.

### Template syntax

| Tag | What it does |
| --- | --- |
| `{{client_name}}` | A text field. The form label is made from the name ("Client name"). |
| `{{rent:money}}` | A typed field: `text`, `longtext`, `number`, `money`, `date`, `email`, `phone`, `yesno`, `choice(A\|B\|C)` |
| `{{= hours * rate :money}}` | A calculation, with an optional format |
| `{{subtotal = sum(items.amount) :money}}` | A named calculation: shown here, and usable anywhere else as `subtotal` |
| `{{items.description}}` | A field of a repeating group. A **table row** that holds one repeats once per item. |
| `{{items.amount = items.qty * items.rate :money}}` | A calculation for each item |
| `{{index}}` | The item number (1, 2, 3 …) inside a repeat |
| `{{#if deposit > 0}} … {{else}} … {{/if}}` | Conditional text: inline, or with each tag on its own line to cover whole paragraphs |
| `{{#each parties}} … {{/each}}` | Repeat whole paragraphs once per item |

**Formats:** `text`, `number`, `money`, `date`, `yesno`, `percent`, `words` (number in words), `moneywords`
("Rupees Twelve Thousand Only" / "Twelve Dollars"), `upper`, `lower`. Money uses the template's currency
(USD, INR, EUR or GBP), with Indian digit grouping (₹12,50,000.00) for rupees.

**Calculations** support `+ - * / %`, comparisons (`== != < <= > >=`), `and`, `or`, `not`, text in quotes, and the
functions `sum`, `count`, `avg`, `min`, `max`, `round(x, digits)`, `ceil`, `floor`, `abs`,
`if(condition, a, b)`, `today()`, `addDays(date, n)`, `addMonths(date, n)`, `addYears(date, n)`, `upper`,
`lower`, `concat`. Formulas are parsed by Templara's own evaluator; nothing is passed to `eval`.

A name that a calculation or condition uses but no tag defines becomes a form field automatically: a number for
calculations, a yes/no question for conditions. Tags are colour-coded while you edit (fields teal, calculations
blue, conditions amber, repeats pink) and print without the highlighting.

### Code

- `src/automation.js` — the engine: tag parser, safe expression evaluator, formatting (currencies, dates,
  numbers in words), scanning a template for its form, and filling Tiptap/ProseMirror JSON. No DOM, so it runs in
  Node; tests are in `test/automation.test.mjs`.
- `src/automation-ui.js` — the Automate ribbon commands and the Fill & generate pane.
- `src/automation-templates.js` — the ready-made templates and their sample values.
- `TemplateTags` in `src/extensions.js` — highlights tags in the editor.

### Ideas for next steps

- Shareable intake links: send a client a form, and the filled document lands in your account.
- E-signature, bulk generation from a spreadsheet (CSV → one document per row), a client/product address book.
- Hindi and regional-language templates for India; HIPAA-sensitive templates only after a compliance review.
- Pricing: the billing code charges the price set in Stripe (`STRIPE_PRICE_ID`) and shows `PRICE` from
  `src/billing.js`; a business plan (for example $15–29 per user per month) fits this product better than $5.

## Word processor features

**Home** – cut/copy/paste, format painter, 15 fonts, font sizes, grow/shrink, bold, italic, underline,
strikethrough, sub/superscript, text colour, highlight colour, change case, clear formatting, bullets,
numbering, checklists, multi-level indent/outdent, alignment (left/center/right/justify), line spacing,
style gallery (Normal, Title, Heading 1–3, Quote, Code), find & replace (match case, replace all).

**Insert** – page breaks, tables (grid picker), pictures (file, paste or drag-and-drop, resizable), horizontal
lines, links, comments, header, footer, page numbers, date & time, symbols, code blocks.

**Layout** – margins (normal / narrow / moderate / wide), portrait / landscape, Letter / Legal / A4 / A5,
1–3 columns, page colour, left/right indent and spacing before/after spinners, and a Paragraph dialog
(alignment, indents, first-line or hanging indent, spacing, line spacing, tab stops).

**Ruler** – drag the first-line, hanging, left and right indent markers; click to add left, center or
right tab stops, drag them to move, or drag them off the ruler to remove. Tab characters line up to
custom stops or the default ½-inch stops. Shows inches or centimetres depending on your region.

**Paragraph borders & shading** – bottom, top, top-and-bottom, left bar or box borders, and background
shading colours.

**Review** – spelling check toggle, word count, read aloud, dictation (where the browser supports it),
comments pane with resolve.

**View** – print layout with page markers, web layout, focus mode, navigation pane (heading outline),
zoom (50–200 %, pinch-to-zoom on touch screens, fit page width), dark mode.

**Résumés & ATS** – an ATS résumé template and an **ATS check** pane (Review tab) that scores how
easily applicant tracking systems can read your résumé and flags contact details hidden in headers,
multi-column layouts, tables, images, unstyled section titles, missing standard sections, missing
dates, uncommon fonts, tiny text, emoji and length, with one-click fixes for most. Paste a job
description to see which of its keywords you already use and which are missing. **Download
ATS-ready .docx** saves a clean single-column copy without tables, images or comments, leaving your
document unchanged.

**Table tools** – insert/delete rows and columns, merge/split cells, header row, resizable columns.

**Files** – autosave, recent documents, a **Recycle Bin** (deleted documents can be restored for 30 days), and a template gallery with live previews: letter, report,
meeting notes, and ten résumé templates (Classic, ATS standard, Modern, Student / entry-level, Software
engineer, Career change, Executive, Academic CV, Designer / creative, Cover letter) — all single-column
layouts that pass the ATS check.
Open **.docx**, .html, .md, .txt. Save a copy as **.docx** (with styles, lists, tables, images,
comments, header/footer and page numbers), **PDF** (print), .html, .md, .txt. Share via the
iOS/Android/Windows share sheet. When installed on Windows/ChromeOS, Templara can be the app that
opens .docx files.

**Keeping documents safe** – documents are stored in the browser on the device, so Templara asks the
browser to keep that storage (browsers can otherwise clear it when space runs low, and Safari after a
week or more without a visit) and shows whether it agreed. **Download backup** (Save a copy) saves one
.zip with every document as .docx plus a backup file; **Restore from backup** adds them back on any
device without overwriting newer copies. A reminder appears on the start screen when storage isn't
protected and the last backup is more than 14 days old.

Standard keyboard shortcuts (Ctrl on Windows/Linux, ⌘ on Mac/iPad): B/I/U, Z/Y, F/H, K, S, O, P,
L/E/R/J, Ctrl+Enter for page break, Ctrl+Alt+1–3 for headings, Ctrl+]/[ for font size.

## Install on a device

Open your deployed site (for example **https://templara.netlify.app/** once you create it — see Deploy), then:

| Device | How |
| --- | --- |
| Windows / Mac (Edge or Chrome) | Open the site → click **Install** in the address bar |
| iPhone / iPad (Safari) | Share → **Add to Home Screen** |
| Android (Chrome) | ⋮ menu → **Install app** |

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/
npm run preview
```

Built with [Tiptap](https://tiptap.dev) (ProseMirror), [docx](https://docx.js.org) for Word export,
[mammoth](https://github.com/mwilliamson/mammoth.js) for Word import, and [Lucide](https://lucide.dev) icons.

## Deploy

Templara is deployed as its own [Netlify](https://www.netlify.com) site, separate from Dynoword, configured by
`netlify.toml` (build command `npm run build`, publish directory `dist`).

To set it up: sign in to Netlify with GitHub → **Add new site → Import an existing project** → pick this
repository → set **Branch to deploy** to `templara` (or `main`, once Templara moves to its own repository) →
name the site, e.g. `templara`, so it is served at https://templara.netlify.app/. Every push to that branch
redeploys automatically, and installed copies of the app update the next time they open online.

## Free trial and subscription ($5/month)

Templara can require sign-in, give a **7-day free trial**, and then charge **$5/month** through Stripe.
After the trial, documents become **read-only** until the person subscribes: they can still open, read,
print, export and share everything, so nobody loses their work.

- Sign-in uses one-time **email links** (Firebase Authentication) — no passwords.
- The trial starts at first sign-in and is recorded on the server (Netlify Blobs), so it follows the
  person across devices and can't be reset by clearing the browser.
- Payment, card updates and cancellation use **Stripe Checkout** and the **Stripe customer portal**.
- Three Netlify Functions in `netlify/functions` check the sign-in token and ask Stripe for the plan:
  `GET /api/account`, `POST /api/checkout`, `POST /api/portal`.
- Subscribers can keep editing offline using their last known plan.
- **Cloud sync (subscribers):** documents, including the Recycle Bin, sync between every device where the person
  signs in. `GET/PUT/DELETE /api/sync` (`netlify/functions/sync.mjs`) store each document in Netlify Blobs with
  its own revision; an upload based on an older revision is refused, and the app then keeps both versions (the
  cloud one, plus a "conflict copy" of this device's), so no edit is lost. Uploads need an active subscription
  (checked with Stripe at most every 10 minutes); lapsed subscribers can still download. Sync runs a few seconds
  after typing stops, every minute while the app is open, when it comes back online, and from *Account → Sync now*.
  Documents over about 4.4 MB (usually large pictures) don't sync and are listed in the Account panel. A device
  that synced with one account pauses sync if another account signs in, until the person chooses otherwise.

**Billing is off until it is configured** — without the settings below the app stays free for everyone.

### Setting it up

1. **Firebase** (free) — at [console.firebase.google.com](https://console.firebase.google.com):
   1. Create a project.
   2. *Build → Authentication → Get started → Sign-in method → Email/Password*: turn on **Email/Password**
      and **Email link (passwordless sign-in)**.
   3. *Authentication → Settings → Authorized domains*: add `templara.netlify.app` (and any custom domain).
   4. *Project settings → General → Your apps → Web app (</>)*: register an app and note its `apiKey`,
      `authDomain`, `projectId` and `appId`.
2. **Stripe** — at [dashboard.stripe.com](https://dashboard.stripe.com) (start in **Test mode**):
   1. *Product catalog → Add product*: “Templara”, **recurring, $5.00 USD, monthly**. Copy the **price ID** (`price_…`).
   2. *Developers → API keys*: copy the **secret key** (`sk_test_…`, later `sk_live_…`).
   3. *Settings → Billing → Customer portal*: activate it and allow cancelling and updating payment methods.
3. **Netlify** — *Site configuration → Environment variables*, add (see `.env.example`):

   | Variable | Value |
   | --- | --- |
   | `VITE_FIREBASE_API_KEY` | Firebase `apiKey` |
   | `VITE_FIREBASE_AUTH_DOMAIN` | Firebase `authDomain` |
   | `VITE_FIREBASE_PROJECT_ID` | Firebase `projectId` |
   | `VITE_FIREBASE_APP_ID` | Firebase `appId` |
   | `STRIPE_SECRET_KEY` | Stripe secret key (keep private) |
   | `STRIPE_PRICE_ID` | the $5/month price ID |

   Then *Deploys → Trigger deploy*. Netlify Blobs needs no setup.
4. Test with Stripe's test card `4242 4242 4242 4242` (any future date and CVC). When it works, switch
   Stripe to live mode and replace the two Stripe variables with the live values.

Before taking real payments, Stripe asks for business details and a website with terms of service, a
privacy policy and a refund/cancellation policy. Draft pages are included at `/terms`, `/privacy` and
`/refunds` (files in `public/legal/`):

1. Replace every highlighted placeholder — your name or business name, postal address, contact email,
   site address and governing law — and review the wording. They are drafts, not legal advice.
2. In Stripe, open *Settings → Business → Public details* and enter
   `https://templara.netlify.app/terms`, `/privacy` and `/refunds`.
   Optionally, under *Settings → Checkout*, require customers to accept your terms.

You are responsible for any sales tax or VAT (Stripe Tax can calculate it).

Run the server-logic tests with `npm test`.

## Licence and notices

Templara is released under the [MIT licence](LICENSE). Its name, logo, colour scheme and interface are
original to this project.

Templara is an independent project. It is not affiliated with, endorsed by or sponsored by Microsoft,
Apple, Google or any other software vendor. It reads and writes the open, standardised Office Open XML
(.docx, ECMA-376 / ISO/IEC 29500) format for interoperability only. All trademarks belong to their owners.

Templara does not bundle any proprietary fonts. Font choices are generic families or common names that use
whatever matching font is already installed on the device.

### Third-party open-source components

| Package | Licence |
| --- | --- |
| [Tiptap](https://github.com/ueberdosis/tiptap) / [ProseMirror](https://prosemirror.net) | MIT |
| [docx](https://github.com/dolanmiu/docx) | MIT |
| [mammoth](https://github.com/mwilliamson/mammoth.js) | BSD-2-Clause |
| [Lucide icons](https://lucide.dev) | ISC |
| [Vite](https://vitejs.dev) (build only) | MIT |
