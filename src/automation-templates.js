/*
 * Templara's ready-made automation templates. Each one is an ordinary document with {{tags}},
 * plus the currency to use and sample values so "Create document" works straight away.
 * The legal-style templates are starting points, not legal advice.
 */

const iso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

const cell = (c, th, w) => `<${th ? 'th' : 'td'}${w ? ` colwidth="${w}"` : ''}><p>${c}</p></${th ? 'th' : 'td'}>`;
const row = (cells, th = false, widths = []) => `<tr>${cells.map((c, i) => cell(c, th, widths[i])).join('')}</tr>`;
// A table with a header row; optional column widths in pixels (the page text area is about 600px wide).
const table = (head, ...rows) => {
  const widths = Array.isArray(rows[rows.length - 1]) && typeof rows[rows.length - 1][0] === 'number' ? rows.pop() : [];
  return `<table><tbody>${row(head, true, widths)}${rows.map((r) => row(r, false, widths)).join('')}</tbody></table>`;
};
const right = (html) => `<p style="text-align:right">${html}</p>`;
const note = (text) => `<p><em>${text}</em></p>`;

export const AUTOMATION_TEMPLATES = {
  serviceQuote: {
    title: 'Service quote (template)',
    label: 'Service quote',
    group: 'automation',
    blurb: 'US · line items, sales tax, deposit, warranty',
    settings: { pageSize: 'letter' },
    automation: () => ({
      currency: 'USD',
      locale: 'en-US',
      values: {
        company_name: 'Summit Roofing & Repair LLC',
        company_address: '418 Elm Street\nDenver, CO 80203',
        company_phone: '(303) 555-0187',
        company_email: 'office@summitroofing.example',
        quote_number: 'Q-1042',
        quote_date: iso(),
        valid_days: '30',
        client_name: 'Jordan Ellis',
        client_address: '92 Maple Avenue\nLakewood, CO 80226',
        scope_of_work: 'Remove the existing asphalt shingles, inspect and replace damaged decking, and install new architectural shingles with ice-and-water shield along the eaves.',
        items: [
          { description: 'Tear-off and disposal', qty: '24', unit_price: '65' },
          { description: 'Architectural shingles (per square)', qty: '24', unit_price: '185' },
          { description: 'Decking replacement (per sheet)', qty: '6', unit_price: '72.5' },
        ],
        tax_rate: '2.9',
        deposit_percent: '30',
        include_warranty: true,
        warranty_years: '10',
      },
    }),
    html: () => `
      <h1 class="doc-title">{{company_name}}</h1>
      <p>{{company_address:longtext}}<br>{{company_phone:phone}} · {{company_email:email}}</p>
      <h2 data-border="bottom">Estimate {{quote_number}}</h2>
      <p><strong>Date:</strong> {{quote_date:date}}<br><strong>Valid until:</strong> {{= addDays(quote_date, valid_days) :date}}</p>
      <p><strong>Prepared for</strong><br>{{client_name}}<br>{{client_address:longtext}}</p>
      <h3>Scope of work</h3>
      <p>{{scope_of_work:longtext}}</p>
      ${table(['Description', 'Qty', 'Unit price', 'Amount'],
    ['{{items.description}}', '{{items.qty:number}}', '{{items.unit_price:money}}', '{{items.amount = items.qty * items.unit_price :money}}'],
    [300, 70, 110, 120])}
      ${right('Subtotal: <strong>{{subtotal = sum(items.amount) :money}}</strong>')}
      ${right('{{#if tax_rate > 0}}Sales tax ({{tax_rate:number}}%): {{tax = round(subtotal * tax_rate / 100, 2) :money}}{{/if}}')}
      ${right('<strong>Total: {{total = subtotal + tax :money}}</strong>')}
      <p>{{#if deposit_percent > 0}}</p>
      <p>A deposit of {{deposit_percent:number}}% (<strong>{{= round(total * deposit_percent / 100, 2) :money}}</strong>) is due to schedule the work. The balance of {{= total - round(total * deposit_percent / 100, 2) :money}} is due on completion.</p>
      <p>{{else}}</p>
      <p>Payment in full is due on completion.</p>
      <p>{{/if}}</p>
      <p>{{#if include_warranty}}</p>
      <p><strong>Warranty:</strong> workmanship is guaranteed for {{warranty_years:number}} years from completion. Manufacturer warranties on materials apply separately.</p>
      <p>{{/if}}</p>
      <h3>Acceptance</h3>
      <p>To accept this estimate, sign below and return it before {{= addDays(quote_date, valid_days) :date}}.</p>
      <p><br>______________________________<br>{{client_name}} · Date</p>`,
  },

  gstInvoice: {
    title: 'GST tax invoice (template)',
    label: 'GST tax invoice',
    group: 'automation',
    blurb: 'India · HSN/SAC, CGST + SGST or IGST, amount in words',
    settings: { pageSize: 'a4' },
    automation: () => ({
      currency: 'INR',
      locale: 'en-IN',
      values: {
        seller_name: 'Shree Ganesh Traders',
        seller_address: '14, MG Road, Shivajinagar\nPune, Maharashtra 411005',
        seller_gstin: '27ABCDE1234F1Z5',
        invoice_no: 'SGT/2026-27/0142',
        invoice_date: iso(),
        due_days: '15',
        buyer_name: 'Om Sai Hardware',
        buyer_address: 'Plot 7, MIDC Bhosari\nPune, Maharashtra 411026',
        buyer_gstin: '27PQRSX5678K1Z2',
        supply_type: 'Intra-state: CGST + SGST',
        items: [
          { description: 'PVC pipe 1 inch (3 m)', hsn: '3917', qty: '120', rate: '185', gst_rate: '18' },
          { description: 'Brass ball valve 1 inch', hsn: '8481', qty: '40', rate: '420', gst_rate: '18' },
          { description: 'Installation service', hsn: '9954', qty: '1', rate: '6500', gst_rate: '18' },
        ],
        bank_details: 'HDFC Bank, FC Road branch\nA/c 50200012345678 · IFSC HDFC0000123',
      },
    }),
    html: () => `
      <h1 class="doc-title" style="text-align:center">Tax Invoice</h1>
      <p><strong>{{seller_name}}</strong><br>{{seller_address:longtext}}<br>GSTIN: {{seller_gstin}}</p>
      <p><strong>Invoice no.:</strong> {{invoice_no}}<br><strong>Invoice date:</strong> {{invoice_date:date}}<br><strong>Due date:</strong> {{= addDays(invoice_date, due_days) :date}}</p>
      <p><strong>Bill to</strong><br>{{buyer_name}}<br>{{buyer_address:longtext}}<br>GSTIN: {{buyer_gstin}}</p>
      <p><strong>Supply:</strong> {{supply_type:choice(Intra-state: CGST + SGST|Inter-state: IGST)}}</p>
      ${table(['#', 'Description', 'HSN/SAC', 'Qty × Rate', 'Taxable value', 'GST'],
    ['{{index}}', '{{items.description}}', '{{items.hsn}}', '{{items.qty:number}} × {{items.rate:money}}',
      '{{items.taxable = items.qty * items.rate :money}}', '{{items.gst = round(items.taxable * items.gst_rate / 100, 2) :money}} ({{items.gst_rate:number}}%)'],
    [34, 186, 76, 110, 96, 104])}
      ${right('Taxable value: {{taxable_total = sum(items.taxable) :money}}')}
      <p>{{#if supply_type == "Inter-state: IGST"}}</p>
      ${right('IGST: {{gst_total = sum(items.gst) :money}}')}
      <p>{{else}}</p>
      ${right('CGST: {{= gst_total / 2 :money}}')}
      ${right('SGST: {{= gst_total / 2 :money}}')}
      <p>{{/if}}</p>
      ${right('<strong>Invoice total: {{grand_total = round(taxable_total + gst_total, 0) :money}}</strong>')}
      <p><strong>Amount in words:</strong> {{= grand_total :moneywords}}</p>
      <p><strong>Bank details</strong><br>{{bank_details:longtext}}</p>
      <p style="text-align:right">For {{seller_name}}<br><br><br>Authorised signatory</p>
      ${note('Check invoice requirements for your business (e.g. e-invoicing thresholds) with your CA.')}`,
  },

  rentAgreement: {
    title: 'Rent agreement (template)',
    label: 'Rent agreement',
    group: 'automation',
    blurb: 'India · 11-month residential, rent & deposit in words',
    settings: { pageSize: 'a4' },
    automation: () => ({
      currency: 'INR',
      locale: 'en-IN',
      values: {
        city: 'Bengaluru',
        agreement_date: iso(),
        landlord_name: 'Ramesh Kumar Rao',
        landlord_address: '21, 4th Cross, Jayanagar 4th Block\nBengaluru 560011',
        tenant_name: 'Priya Sharma',
        tenant_address: 'Flat 3B, Lake View Apartments, Indiranagar\nBengaluru 560038',
        property_address: 'Flat 12A, Green Meadows, HSR Layout Sector 2, Bengaluru 560102',
        furnishing: 'Semi-furnished',
        start_date: plusDays(7),
        monthly_rent: '32000',
        rent_due_day: '5',
        deposit: '150000',
        maintenance_included: true,
        notice_months: '1',
        lock_in_months: '6',
      },
    }),
    html: () => `
      <h1 class="doc-title" style="text-align:center">Rental Agreement</h1>
      <p>This Rental Agreement is made at {{city}} on {{agreement_date:date}} between:</p>
      <p><strong>{{landlord_name}}</strong>, residing at {{landlord_address:longtext}} (the “Owner”), and</p>
      <p><strong>{{tenant_name}}</strong>, residing at {{tenant_address:longtext}} (the “Tenant”).</p>
      <p>The Owner agrees to let, and the Tenant agrees to take, the {{furnishing:choice(Unfurnished|Semi-furnished|Fully furnished)}} premises at <strong>{{property_address}}</strong> (the “Premises”) on the following terms:</p>
      <ol>
        <li><p><strong>Term.</strong> 11 months, from {{start_date:date}} to {{= addDays(addMonths(start_date, 11), -1) :date}}, renewable by mutual written consent.</p></li>
        <li><p><strong>Rent.</strong> {{monthly_rent:money}} ({{= monthly_rent :moneywords}}) per month, payable on or before the {{rent_due_day:number}}th of each month.</p></li>
        <li><p><strong>Security deposit.</strong> {{deposit:money}} ({{= deposit :moneywords}}), refundable without interest when the Tenant hands back the Premises, less any dues or the cost of damage beyond normal wear and tear.</p></li>
        <li><p><strong>Maintenance.</strong> {{#if maintenance_included}}Society maintenance charges are included in the rent.{{else}}Society maintenance charges are payable by the Tenant in addition to the rent.{{/if}} Electricity and water bills are payable by the Tenant as per actual use.</p></li>
        <li><p><strong>Lock-in and notice.</strong> {{#if lock_in_months > 0}}Neither party may end this agreement during the first {{lock_in_months:number}} months. {{/if}}After that, either party may end it by giving {{notice_months:number}} month(s) written notice.</p></li>
        <li><p><strong>Use.</strong> The Premises shall be used for residential purposes only and shall not be sub-let.</p></li>
        <li><p><strong>Repairs.</strong> Minor day-to-day repairs are the Tenant's responsibility; structural repairs are the Owner's.</p></li>
        <li><p><strong>Inspection.</strong> The Owner may inspect the Premises at a reasonable time with prior notice.</p></li>
      </ol>
      <p>In witness whereof, the parties have signed this agreement on the date above.</p>
      ${table(['Owner', 'Tenant'], ['<br><br>{{landlord_name}}', '<br><br>{{tenant_name}}'])}
      <p><strong>Witnesses:</strong> 1. ____________________ 2. ____________________</p>
      ${note('Sample only, not legal advice. Stamp duty and registration rules differ by state; check them before signing.')}`,
  },

  mutualNda: {
    title: 'Mutual NDA (template)',
    label: 'Mutual NDA',
    group: 'automation',
    blurb: 'US · two-way confidentiality agreement',
    settings: { pageSize: 'letter' },
    automation: () => ({
      currency: 'USD',
      locale: 'en-US',
      values: {
        effective_date: iso(),
        party_a: 'Brightline Analytics, Inc.',
        party_a_address: '200 Market Street, Suite 400, San Francisco, CA 94105',
        party_b: 'Harbor Logistics LLC',
        party_b_address: '55 Water Street, Boston, MA 02109',
        purpose: 'evaluating a possible data-analytics partnership',
        term_years: '2',
        governing_state: 'California',
        include_non_solicit: false,
      },
    }),
    html: () => `
      <h1 class="doc-title" style="text-align:center">Mutual Non-Disclosure Agreement</h1>
      <p>This Mutual Non-Disclosure Agreement (the “Agreement”) is entered into as of {{effective_date:date}} by and between <strong>{{party_a}}</strong>, {{party_a_address}}, and <strong>{{party_b}}</strong>, {{party_b_address}} (each a “Party”).</p>
      <ol>
        <li><p><strong>Purpose.</strong> The Parties wish to share confidential information for the purpose of {{purpose}} (the “Purpose”).</p></li>
        <li><p><strong>Confidential Information.</strong> Any non-public business, technical or financial information disclosed by one Party to the other, in any form, that is marked confidential or would reasonably be understood to be confidential.</p></li>
        <li><p><strong>Obligations.</strong> The receiving Party will use Confidential Information only for the Purpose, protect it with at least reasonable care, and disclose it only to employees and advisers who need to know it and are bound by similar obligations.</p></li>
        <li><p><strong>Exclusions.</strong> These obligations do not apply to information that is or becomes public through no fault of the receiving Party, was already known to it, is independently developed, or is rightfully received from a third party.</p></li>
        <li><p><strong>Term.</strong> This Agreement lasts {{term_years:number}} years from the date above, ending on {{= addYears(effective_date, term_years) :date}}. Obligations for information disclosed during the term survive for the same period after it ends.</p></li>
        <li><p><strong>Return of information.</strong> On request, each Party will return or destroy the other's Confidential Information.</p></li>
        <li><p>{{#if include_non_solicit}}<strong>Non-solicitation.</strong> During the term, neither Party will knowingly solicit for employment any employee of the other Party it first met through the Purpose.{{else}}<strong>No other obligations.</strong> Nothing in this Agreement obliges either Party to enter into any further transaction.{{/if}}</p></li>
        <li><p><strong>Governing law.</strong> This Agreement is governed by the laws of the State of {{governing_state}}.</p></li>
      </ol>
      ${table(['{{party_a}}', '{{party_b}}'], ['Signature:<br><br>Name:<br>Title:<br>Date:', 'Signature:<br><br>Name:<br>Title:<br>Date:'])}
      ${note('Sample only, not legal advice. Have a lawyer review it for your situation.')}`,
  },

  offerLetter: {
    title: 'Offer letter (template)',
    label: 'Offer letter',
    group: 'automation',
    blurb: 'India · CTC breakdown, probation, joining bonus',
    settings: { pageSize: 'a4' },
    automation: () => ({
      currency: 'INR',
      locale: 'en-IN',
      values: {
        company_name: 'Nimbus Software Pvt. Ltd.',
        company_address: '5th Floor, Cyber Towers, HITEC City, Hyderabad 500081',
        letter_date: iso(),
        candidate_name: 'Arjun Mehta',
        candidate_address: '8-2-293, Road No. 12, Banjara Hills\nHyderabad 500034',
        position: 'Senior Software Engineer',
        department: 'Platform Engineering',
        location: 'Hyderabad',
        joining_date: plusDays(30),
        annual_ctc: '2400000',
        joining_bonus: '100000',
        probation_months: '6',
        reporting_manager: 'Kavya Reddy',
        accept_by_days: '7',
        signatory_name: 'Sanjay Iyer',
        signatory_title: 'Head of People',
      },
    }),
    html: () => `
      <h1 class="doc-title">{{company_name}}</h1>
      <p>{{company_address}}</p>
      <p>{{letter_date:date}}</p>
      <p>{{candidate_name}}<br>{{candidate_address:longtext}}</p>
      <p><strong>Subject: Offer of employment — {{position}}</strong></p>
      <p>Dear {{candidate_name}},</p>
      <p>We are pleased to offer you the position of <strong>{{position}}</strong> in our {{department}} team at {{location}}, reporting to {{reporting_manager}}. We look forward to you joining us on <strong>{{joining_date:date}}</strong>.</p>
      <h3>Compensation</h3>
      ${table(['Component', 'Annual', 'Monthly'],
    ['Basic salary (40%)', '{{basic = round(annual_ctc * 0.4) :money}}', '{{= round(basic / 12) :money}}'],
    ['House rent allowance (20%)', '{{hra = round(annual_ctc * 0.2) :money}}', '{{= round(hra / 12) :money}}'],
    ['Employer PF contribution', '{{pf = round(min(basic, 180000) * 0.12) :money}}', '{{= round(pf / 12) :money}}'],
    ['Special allowance', '{{special = annual_ctc - basic - hra - pf :money}}', '{{= round(special / 12) :money}}'],
    ['<strong>Total cost to company</strong>', '<strong>{{annual_ctc:money}}</strong>', '<strong>{{= round(annual_ctc / 12) :money}}</strong>'])}
      <p>Your annual cost to company is {{= annual_ctc :moneywords}}.</p>
      <p>{{#if joining_bonus > 0}}You will also receive a one-time joining bonus of {{joining_bonus:money}}, paid with your first salary and repayable if you leave within 12 months of joining.{{/if}}</p>
      <h3>Terms</h3>
      <ul>
        <li><p>{{#if probation_months > 0}}You will be on probation for {{probation_months:number}} months, during which either party may end employment with 15 days' notice.{{else}}There is no probation period.{{/if}}</p></li>
        <li><p>This offer depends on satisfactory background and reference checks and on the documents you submit at joining.</p></li>
        <li><p>Detailed terms will be in your appointment letter, issued on joining.</p></li>
      </ul>
      <p>Please confirm your acceptance by signing and returning a copy of this letter by {{= addDays(letter_date, accept_by_days) :date}}.</p>
      <p>Warm regards,</p>
      <p><br>{{signatory_name}}<br>{{signatory_title}}, {{company_name}}</p>
      <p><strong>Accepted:</strong><br><br>______________________ {{candidate_name}} · Date</p>`,
  },
};
