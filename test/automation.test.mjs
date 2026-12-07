import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTag, compile, evaluate, scanTemplate, fillTemplate, formatValue, numberToWords, missingFields, suggestTitle,
} from '../src/automation.js';

const p = (...content) => ({ type: 'paragraph', content: content.map((c) => (typeof c === 'string' ? { type: 'text', text: c } : c)) });
const doc = (...content) => ({ type: 'doc', content });
const cell = (text) => ({ type: 'tableCell', content: [p(text)] });
const row = (...cells) => ({ type: 'tableRow', content: cells.map(cell) });
const text = (json) => {
  const out = [];
  const walk = (n) => {
    if (n.type === 'text') out.push(n.text);
    else if (n.type === 'hardBreak') out.push('\n');
    (n.content || []).forEach(walk);
    if (['paragraph', 'heading'].includes(n.type)) out.push('|');
  };
  walk(json);
  return out.join('');
};

test('parses field, calculation and block tags', () => {
  assert.deepEqual(parseTag('client_name'), { kind: 'field', name: 'client_name', type: 'text', typed: false, options: undefined });
  assert.equal(parseTag(' price : money ').type, 'money');
  assert.deepEqual(parseTag('city:choice(Delhi| Mumbai |Pune)').options, ['Delhi', 'Mumbai', 'Pune']);
  const c = parseTag('total = subtotal * 1.18 :money');
  assert.equal(c.kind, 'calc');
  assert.equal(c.name, 'total');
  assert.equal(c.fmt, 'money');
  assert.equal(parseTag('= a + b').name, null);
  assert.equal(parseTag('#if deposit > 0').kind, 'if');
  assert.equal(parseTag('#each items').group, 'items');
  assert.throws(() => parseTag('x:colour'), /Unknown field type/);
  assert.throws(() => parseTag('= 1 +'), /ends too early/);
});

test('evaluates expressions safely, without eval', () => {
  const r = { a: 10, b: '4', s: 'Delhi', yes: true, list: [1, 2, 3] };
  const ev = (src) => evaluate(compile(src), (n) => r[n] ?? '');
  assert.equal(ev('a + b * 2'), 18);
  assert.equal(ev('(a + b) * 2'), 28);
  assert.equal(ev('a / 0'), 0);
  assert.equal(ev('-a + 1'), -9);
  assert.equal(ev('s == "delhi"'), true);
  assert.equal(ev('s = "Mumbai" or a >= 10'), true);
  assert.equal(ev('not yes'), false);
  assert.equal(ev('sum(list) + count(list)'), 9);
  assert.equal(ev('round(10 / 3, 2)'), 3.33);
  assert.equal(ev('if(a > 5, "big", "small")'), 'big');
  assert.equal(ev('addMonths("2026-01-31", 1)'), '2026-02-28');
  assert.equal(ev('addDays("2026-12-30", 3)'), '2027-01-02');
  assert.throws(() => compile('constructor.constructor("x")()'), /Unexpected|Unknown/);
  assert.throws(() => compile('alert(1)'), /Unknown function/);
});

test('formats money, dates and words for US and India', () => {
  assert.equal(formatValue(1234.5, 'money', { currency: 'USD', locale: 'en-US' }), '$1,234.50');
  assert.equal(formatValue(1250000, 'money', { currency: 'INR', locale: 'en-IN' }), '₹12,50,000.00');
  assert.equal(formatValue('2026-12-07', 'date', { locale: 'en-US' }), 'December 7, 2026');
  assert.equal(numberToWords(1250000, true), 'Twelve Lakh Fifty Thousand');
  assert.equal(numberToWords(1250000), 'One Million Two Hundred Fifty Thousand');
  assert.equal(numberToWords(21), 'Twenty-One');
  assert.equal(formatValue(15000.5, 'moneywords', { currency: 'INR', locale: 'en-IN' }), 'Rupees Fifteen Thousand and Fifty Paise Only');
  assert.equal(numberToWords(53690, true), 'Fifty Three Thousand Six Hundred Ninety');
  assert.equal(formatValue(1, 'moneywords', { currency: 'USD', locale: 'en-US' }), 'One Dollar');
});

test('scans fields, groups and calculations in document order', () => {
  const tpl = doc(
    p('Dear {{client_name}}, quote date {{quote_date:date}}'),
    { type: 'table', content: [row('Item', 'Qty', 'Rate', 'Amount'), row('{{items.description}}', '{{items.qty:number}}', '{{items.rate:money}}', '{{items.amount = items.qty * items.rate :money}}')] },
    p('Subtotal {{subtotal = sum(items.amount) :money}} Tax {{= subtotal * tax_rate / 100 :money}}'),
    p('{{#if include_warranty}}'), p('Warranty applies.'), p('{{/if}}'),
    p('Total {{subtotal}}'),
  );
  const s = scanTemplate(tpl);
  assert.deepEqual(s.fields.map((f) => [f.name, f.type]), [['client_name', 'text'], ['quote_date', 'date'], ['tax_rate', 'number'], ['include_warranty', 'yesno']]);
  assert.deepEqual(s.groups.map((g) => [g.name, g.fields.map((f) => f.name)]), [['items', ['description', 'qty', 'rate']]]);
  assert.deepEqual(Object.keys(s.calcs), ['items.amount', 'subtotal']);
  assert.deepEqual(s.errors, []);
  assert.equal(s.isTemplate, true);
});

test('fills fields, repeats table rows, totals and conditions', () => {
  const tpl = doc(
    p('Dear ', { type: 'text', text: '{{client_name}}', marks: [{ type: 'bold' }] }, ','),
    { type: 'table', content: [row('Item', 'Amount'), row('{{items.description}}', '{{items.amount = items.qty * items.rate :money}}')] },
    p('Total: {{= sum(items.amount) :money}} ({{= sum(items.amount) :moneywords}})'),
    p('{{#if include_warranty}}'), p('Warranty: 12 months.'), p('{{else}}'), p('No warranty.'), p('{{/if}}'),
    p('Deposit {{#if deposit > 0}}of {{deposit:money}} due{{else}}not required{{/if}}.'),
  );
  const values = {
    client_name: 'Acme Roofing',
    items: [{ description: 'Shingles', qty: '10', rate: '45' }, { description: 'Labour', qty: '8', rate: '60.5' }],
    include_warranty: 'yes',
    deposit: '0',
  };
  const { json } = fillTemplate(tpl, values, { currency: 'USD', locale: 'en-US' });
  const t = text(json);
  assert.match(t, /Dear Acme Roofing,\|/);
  assert.match(t, /Shingles\|\$450\.00\|Labour\|\$484\.00\|/);
  assert.match(t, /Total: \$934\.00 \(Nine Hundred Thirty-Four Dollars\)/);
  assert.match(t, /Warranty: 12 months\./);
  assert.doesNotMatch(t, /No warranty|\{\{/);
  assert.match(t, /Deposit not required\./);
  // The bold mark on the field carries over to its value.
  assert.deepEqual(json.content[0].content[1], { type: 'text', text: 'Acme Roofing', marks: [{ type: 'bold' }] });
  // Two item rows plus the header row.
  assert.equal(json.content[1].content.length, 3);
});

test('#each repeats paragraphs, longtext keeps line breaks, the template is untouched', () => {
  const tpl = doc(p('{{#each parties}}'), p('{{index}}. {{parties.name}}, {{parties.address:longtext}}'), p('{{/each}}'));
  const before = JSON.stringify(tpl);
  const { json } = fillTemplate(tpl, { parties: [{ name: 'A', address: 'Line 1\nLine 2' }, { name: 'B', address: 'X' }] });
  assert.equal(text(json), '1. A, Line 1\nLine 2|2. B, X|');
  assert.equal(JSON.stringify(tpl), before);
});

test('keeps images and tabs, handles empty groups and broken tags', () => {
  const img = { type: 'image', attrs: { src: 'x' } };
  const tpl = doc(
    p(img, 'Hi {{name}} 🙂 {{ =oops( }}'),
    { type: 'table', content: [row('{{rows.a}}')] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [p('{{#if show}}'), p('shown'), p('{{/if}}')] }] },
  );
  const s = scanTemplate(tpl);
  assert.equal(s.errors.length, 1);
  const { json } = fillTemplate(tpl, { name: 'Zoë' });
  assert.deepEqual(json.content[0].content[0], img);
  assert.equal(json.content[0].content[1].text, 'Hi Zoë 🙂 {{ =oops( }}');
  assert.equal(json.content.length, 2); // the table had no rows left and was dropped
  assert.deepEqual(json.content[1].content[0].content, [{ type: 'paragraph' }]);
});

test('reports unbalanced blocks, missing values, preview labels and titles', () => {
  const tpl = doc(p('{{#if a}}'), p('x'), p('{{tenant_name}} pays {{rent:money}}'));
  const s = scanTemplate(tpl);
  assert.match(s.errors[0], /never closed/);
  assert.deepEqual(missingFields(s, { tenant_name: 'Ravi' }), ['Rent']);
  const { json } = fillTemplate(doc(p('{{tenant_name}} pays {{rent:money}}')), {}, { preview: true });
  assert.equal(text(json), '[Tenant name] pays [Rent]|');
  assert.equal(suggestTitle('Rent agreement (template)', s, { tenant_name: 'Ravi Kumar' }), 'Rent agreement — Ravi Kumar');
});

test('fills the header and footer, and guards against calculations that use themselves', () => {
  const tpl = doc(p('{{a = b + 1}} {{b = a + 1}}'));
  const { json, settings } = fillTemplate(tpl, {}, {}, { header: 'Invoice {{invoice_no}}', footer: '' });
  assert.equal(settings.header, 'Invoice ');
  assert.equal(text(json), '⚠ ⚠|');
  const s = scanTemplate(doc(p('x')), { header: '{{invoice_no}}' });
  assert.deepEqual(s.fields.map((f) => f.name), ['invoice_no']);
});
