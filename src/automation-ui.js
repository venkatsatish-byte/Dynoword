/*
 * Templara's automation UI: the Automate ribbon commands (insert field, calculation, condition,
 * repeating row), and the "Fill & generate" pane that turns a template into a finished document.
 */
import {
  scanTemplate, fillTemplate, missingFields, suggestTitle, FIELD_TYPES, FORMATS, CURRENCIES, DEFAULT_AUTOMATION,
} from './automation.js';

const TYPE_LABELS = {
  text: 'Text', longtext: 'Long text (several lines)', number: 'Number', money: 'Money', date: 'Date',
  email: 'Email', phone: 'Phone', yesno: 'Yes / no', choice: 'Choice (pick from a list)',
};
const FORMAT_LABELS = {
  text: 'As is', number: 'Number (1,234.5)', money: 'Money ($1,234.50)', date: 'Date (December 7, 2026)', yesno: 'Yes / No',
  percent: 'Percent (18%)', words: 'In words (One Thousand…)', moneywords: 'Money in words (Rupees … Only)', upper: 'UPPER CASE', lower: 'lower case',
};

/** "Unit price (₹)" → "unit_price" */
export function slug(label) {
  let s = String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (/^\d/.test(s)) s = `f_${s}`;
  return s.slice(0, 40);
}

/** A sensible field type for a column or field label. */
export function guessType(label) {
  const l = String(label).toLowerCase();
  if (/(price|rate|amount|cost|total|fee|rent|deposit|salary|ctc|tax|gst|value)/.test(l)) return 'money';
  if (/(qty|quantity|hours|units|count|no\.? of|days|months|sq\.? ?ft|area|percent|%)/.test(l)) return 'number';
  if (/date|from|until|due|start|end/.test(l)) return 'date';
  if (/e-?mail/.test(l)) return 'email';
  if (/phone|mobile|tel/.test(l)) return 'phone';
  if (/address|description|details|notes|scope/.test(l)) return 'longtext';
  return 'text';
}

export function setupAutomation(app) {
  const { editor, state, $, $$, dialog, toast, togglePane, showPane, scheduleSave, guard, escapeHtml } = app;
  const chain = () => editor.chain().focus();
  let lastSig = '';
  let timer = 0;

  const auto = () => {
    if (!state.doc.automation) state.doc.automation = { ...DEFAULT_AUTOMATION, values: {} };
    state.doc.automation.values ||= {};
    return state.doc.automation;
  };
  const scanNow = () => scanTemplate(editor.getJSON(), state.doc?.settings || {});
  const optsOf = (a) => ({ currency: a.currency || 'USD', locale: a.locale || CURRENCIES[a.currency]?.locale || 'en-US' });

  // ---------- Inserting tags ----------

  const insertTag = (tag) => chain().insertContent({ type: 'text', text: `{{${tag}}}` }).run();

  const knownNames = (scan) => [
    ...scan.fields.map((f) => f.name),
    ...scan.groups.flatMap((g) => g.fields.map((f) => `${g.name}.${f.name}`)),
    ...Object.keys(scan.calcs),
  ];

  async function fieldDialog() {
    if (!guard()) return;
    const scan = scanNow();
    const existing = knownNames(scan);
    const body = await dialog('Insert field', `
      <p class="muted tiny">A field is a blank that gets filled in from the form, e.g. the client's name or the rent.</p>
      ${existing.length ? `<div class="field"><span>Use an existing field again</span><div class="chips">${existing.map((n) =>
    `<button type="button" class="chip hit" data-reuse="${escapeHtml(n)}">${escapeHtml(n)}</button>`).join('')}</div></div>` : ''}
      <label class="field"><span>Label</span><input name="label" placeholder="Client name" autocomplete="off"></label>
      <label class="field"><span>Field name (used in calculations)</span><input name="name" placeholder="client_name" autocomplete="off"></label>
      <label class="field"><span>Type</span><select name="type">${FIELD_TYPES.map((t) => `<option value="${t}">${TYPE_LABELS[t]}</option>`).join('')}</select></label>
      <label class="field hidden" data-opts><span>Options, separated by |</span><input name="options" placeholder="Monthly | Quarterly | Yearly"></label>
      <label class="field"><span>Repeating group (optional — for line items in a table)</span><input name="group" placeholder="items" autocomplete="off"></label>`, {
      okText: 'Insert',
      onOpen: (b) => {
        const name = $('[name=name]', b);
        const type = $('[name=type]', b);
        let touched = false;
        name.addEventListener('input', () => { touched = true; });
        $('[name=label]', b).addEventListener('input', (e) => {
          if (!touched) name.value = slug(e.target.value);
          type.value = guessType(e.target.value);
          $('[data-opts]', b).classList.toggle('hidden', type.value !== 'choice');
        });
        type.addEventListener('change', () => $('[data-opts]', b).classList.toggle('hidden', type.value !== 'choice'));
        b.addEventListener('click', (e) => {
          const r = e.target.closest('[data-reuse]');
          if (!r) return;
          app.closeDialog();
          insertTag(r.dataset.reuse);
        });
        setTimeout(() => $('[name=label]', b).focus(), 0);
      },
    });
    if (!body) return;
    const name = slug($('[name=name]', body).value || $('[name=label]', body).value);
    if (!name) { toast('Give the field a label or name'); return; }
    const type = $('[name=type]', body).value;
    const group = slug($('[name=group]', body).value);
    const opts = type === 'choice' ? `(${$('[name=options]', body).value.split('|').map((o) => o.trim()).filter(Boolean).join('|')})` : '';
    insertTag(`${group ? `${group}.` : ''}${name}${type !== 'text' ? `:${type}${opts}` : ''}`);
  }

  async function calcDialog() {
    if (!guard()) return;
    const scan = scanNow();
    const names = knownNames(scan);
    const body = await dialog('Insert calculation', `
      <p class="muted tiny">Works out a value from other fields, e.g. <code>hours * rate</code>, <code>sum(items.amount)</code> or <code>subtotal * 18 / 100</code>.</p>
      <label class="field"><span>Formula</span><input name="expr" placeholder="quantity * unit_price" autocomplete="off"></label>
      ${names.length ? `<div class="field"><span>Fields you can use</span><div class="chips">${names.map((n) =>
    `<button type="button" class="chip" data-add="${escapeHtml(n)}">${escapeHtml(n)}</button>`).join('')}</div></div>` : ''}
      <label class="field"><span>Show as</span><select name="fmt">${FORMATS.map((f) => `<option value="${f}"${f === 'money' ? ' selected' : ''}>${FORMAT_LABELS[f]}</option>`).join('')}</select></label>
      <label class="field"><span>Name (optional — to reuse the result, e.g. subtotal)</span><input name="name" placeholder="subtotal" autocomplete="off"></label>
      <p class="muted tiny">Functions: sum, count, avg, min, max, round(x, 2), if(condition, a, b), today(), addDays(date, n), addMonths(date, n).</p>`, {
      okText: 'Insert',
      onOpen: (b) => {
        b.addEventListener('click', (e) => {
          const c = e.target.closest('[data-add]');
          if (!c) return;
          const input = $('[name=expr]', b);
          input.value = `${input.value}${input.value && !/[\s(]$/.test(input.value) ? ' ' : ''}${c.dataset.add}`;
          input.focus();
        });
        setTimeout(() => $('[name=expr]', b).focus(), 0);
      },
    });
    if (!body) return;
    const expr = $('[name=expr]', body).value.trim();
    if (!expr) return;
    const name = $('[name=name]', body).value.trim().replace(/[^\w.]/g, '_');
    const fmt = $('[name=fmt]', body).value;
    insertTag(`${name ? `${name} ` : ''}= ${expr}${fmt !== 'text' ? ` :${fmt}` : ''}`);
  }

  async function conditionDialog() {
    if (!guard()) return;
    const scan = scanNow();
    const choices = scan.fields.filter((f) => f.type === 'yesno' || f.type === 'choice');
    const body = await dialog('Show only if…', `
      <p class="muted tiny">Select the text or paragraphs to make conditional first. They appear in the finished document only when the condition is true.</p>
      <label class="field"><span>Condition</span><input name="expr" placeholder="include_warranty   or   deposit > 0   or   city == &quot;Delhi&quot;" autocomplete="off"></label>
      ${choices.length ? `<div class="field"><span>Fields</span><div class="chips">${choices.map((f) =>
    `<button type="button" class="chip" data-add="${escapeHtml(f.name)}">${escapeHtml(f.name)}</button>`).join('')}</div></div>` : ''}
      <label class="chk"><input type="checkbox" name="else"> Add an “otherwise” part</label>
      <p class="muted tiny">A new name here becomes a yes/no question in the form.</p>`, {
      okText: 'Insert',
      onOpen: (b) => {
        b.addEventListener('click', (e) => {
          const c = e.target.closest('[data-add]');
          if (c) { $('[name=expr]', b).value = c.dataset.add; $('[name=expr]', b).focus(); }
        });
        setTimeout(() => $('[name=expr]', b).focus(), 0);
      },
    });
    if (!body) return;
    const expr = slugExpr($('[name=expr]', body).value);
    if (!expr) return;
    const withElse = $('[name=else]', body).checked;
    const { from, to, $from, $to } = editor.state.selection;
    if (from !== to && $from.parent === $to.parent) {
      // Inline: wrap the selected words.
      chain()
        .insertContentAt(to, { type: 'text', text: `${withElse ? '{{else}}otherwise text' : ''}{{/if}}` })
        .insertContentAt(from, { type: 'text', text: `{{#if ${expr}}}` }).run();
      return;
    }
    // Whole paragraphs: put the tags on their own lines around them.
    const start = $from.before($from.depth);
    const end = $to.after($to.depth);
    const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
    chain()
      .insertContentAt(end, withElse ? [p('{{else}}'), p('Text to show otherwise.'), p('{{/if}}')] : [p('{{/if}}')])
      .insertContentAt(start, [p(`{{#if ${expr}}}`)]).run();
  }
  const slugExpr = (s) => s.trim().replace(/\s+/g, ' ');

  async function repeatRowDialog() {
    if (!guard()) return;
    const { $from } = editor.state.selection;
    let depth = $from.depth;
    while (depth > 0 && $from.node(depth).type.name !== 'tableRow') depth--;
    if (!depth) { toast('Put the cursor in a table row first (Insert → Table)'); return; }
    const table = $from.node(depth - 1);
    const tablePos = $from.before(depth - 1);
    const rowIndex = $from.index(depth - 1);
    const header = table.child(0);
    const cols = [];
    header.forEach((c) => cols.push(c.textContent.trim()));
    const body = await dialog('Repeating row', `
      <p class="muted tiny">Adds a row that repeats once per item — e.g. one line per product on a quote. The form gets an “Add row” button.</p>
      <label class="field"><span>Group name</span><input name="group" value="items" autocomplete="off"></label>
      <div class="rep-cols">${cols.map((c, i) => `
        <div class="rep-col">
          <input name="f${i}" value="${escapeHtml(slug(c) || `column_${i + 1}`)}" aria-label="Field for column ${i + 1}">
          <select name="t${i}">${FIELD_TYPES.filter((t) => t !== 'choice').map((t) => `<option value="${t}"${guessType(c) === t ? ' selected' : ''}>${TYPE_LABELS[t]}</option>`).join('')}</select>
        </div>`).join('')}</div>
      <label class="chk"><input type="checkbox" name="amount" ${cols.some((c) => /amount|total/i.test(c)) ? 'checked' : ''}> Last column is quantity × price, worked out automatically</label>`, { okText: 'Add row' });
    if (!body) return;
    const g = slug($('[name=group]', body).value) || 'items';
    const names = cols.map((_, i) => slug($(`[name=f${i}]`, body).value) || `column_${i + 1}`);
    const types = cols.map((_, i) => $(`[name=t${i}]`, body).value);
    const calcLast = $('[name=amount]', body).checked && cols.length >= 3;
    const qty = names.find((n, i) => types[i] === 'number');
    const price = names.find((n, i) => types[i] === 'money' && i < names.length - 1);
    const cellJson = (i) => {
      let tag = `${g}.${names[i]}${types[i] !== 'text' ? `:${types[i]}` : ''}`;
      if (calcLast && i === names.length - 1 && qty && price) tag = `${g}.${names[i]} = ${g}.${qty} * ${g}.${price} :money`;
      return { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: `{{${tag}}}` }] }] };
    };
    const tableJson = table.toJSON();
    const newRow = { type: 'tableRow', content: cols.map((_, i) => cellJson(i)) };
    // Reuse an empty row (the cursor's, or the one below it) instead of leaving it behind.
    const empty = (i) => i > 0 && i < table.childCount && table.child(i).textContent.trim() === '';
    if (empty(rowIndex)) tableJson.content.splice(rowIndex, 1, newRow);
    else if (empty(rowIndex + 1)) tableJson.content.splice(rowIndex + 1, 1, newRow);
    else tableJson.content.splice(rowIndex + 1, 0, newRow);
    const tr = editor.state.tr.replaceWith(tablePos, tablePos + table.nodeSize, editor.schema.nodeFromJSON(tableJson));
    editor.view.dispatch(tr);
    toast('Added a repeating row');
  }

  function tagHelp() {
    dialog('How templates work', `
      <div class="tpl-help">
        <p>Type tags in double braces anywhere in the document, or use the <b>Automate</b> buttons. Then open <b>Fill &amp; generate</b>.</p>
        <table>
          <tr><td><code>{{client_name}}</code></td><td>a blank to fill in</td></tr>
          <tr><td><code>{{rent:money}}</code></td><td>typed field: text, longtext, number, money, date, email, phone, yesno, choice(A|B)</td></tr>
          <tr><td><code>{{= hours * rate :money}}</code></td><td>a calculation, shown as money</td></tr>
          <tr><td><code>{{subtotal = sum(items.amount) :money}}</code></td><td>a named calculation you can reuse</td></tr>
          <tr><td><code>{{items.description}}</code></td><td>in a table row, the row repeats once per item</td></tr>
          <tr><td><code>{{#if deposit &gt; 0}}…{{else}}…{{/if}}</code></td><td>text shown only when true</td></tr>
          <tr><td><code>{{#each parties}}…{{/each}}</code></td><td>repeat whole paragraphs</td></tr>
          <tr><td><code>{{= total :moneywords}}</code></td><td>“Rupees Twelve Thousand Only”</td></tr>
        </table>
        <p class="muted tiny">The template stays as it is. Each time you generate, Templara makes a new, finished document.</p>
      </div>`, { okText: 'Got it', cancel: false });
  }

  // ---------- The Fill & generate pane ----------

  const inputFor = (f, value, path) => {
    const v = value ?? '';
    const attrs = `data-path="${escapeHtml(path)}" aria-label="${escapeHtml(f.label)}"`;
    switch (f.type) {
      case 'longtext': return `<textarea rows="3" ${attrs}>${escapeHtml(v)}</textarea>`;
      case 'number': return `<input type="number" inputmode="decimal" step="any" value="${escapeHtml(v)}" ${attrs}>`;
      case 'money': return `<input type="number" inputmode="decimal" step="0.01" value="${escapeHtml(v)}" ${attrs}>`;
      case 'date': return `<input type="date" value="${escapeHtml(v)}" ${attrs}>`;
      case 'email': return `<input type="email" value="${escapeHtml(v)}" ${attrs}>`;
      case 'phone': return `<input type="tel" value="${escapeHtml(v)}" ${attrs}>`;
      case 'yesno': return `<input type="checkbox" ${v === true || v === 'yes' ? 'checked' : ''} ${attrs}>`;
      case 'choice': return `<select ${attrs}><option value=""></option>${(f.options || []).map((o) =>
        `<option${o === v ? ' selected' : ''}>${escapeHtml(o)}</option>`).join('')}</select>`;
      default: return `<input type="text" value="${escapeHtml(v)}" ${attrs}>`;
    }
  };

  function renderPane(scan) {
    const a = auto();
    const values = a.values;
    const el = $('#fillBody');
    if (!scan.isTemplate && state.lastTemplate && state.lastGenerated === state.doc.id) {
      el.innerHTML = `
        <div class="fill-empty">
          <div class="fill-done"><i data-lucide="file-check" class="big"></i><p><b>Document created</b></p>
          <p class="muted">“${escapeHtml(state.doc.title)}” is saved in Recent. Edit it freely or send it now.</p></div>
          <button class="primary-btn full" data-cmd="export:docx"><i data-lucide="download"></i> Download .docx</button>
          <button class="txt-btn full" data-cmd="print"><i data-lucide="printer"></i> Print / save as PDF</button>
          <button class="txt-btn full" data-cmd="share"><i data-lucide="share-2"></i> Share</button>
          <button class="txt-btn full" data-back-template="${escapeHtml(state.lastTemplate.id)}">← Back to the template</button>
        </div>`;
      app.icons(el);
      return;
    }
    if (!scan.isTemplate) {
      el.innerHTML = `
        <div class="fill-empty">
          <p><b>This document has no fields yet.</b></p>
          <p class="muted">Add fields like <code>{{client_name}}</code> with <b>Automate → Field</b>, or start from a ready-made template.</p>
          <button class="primary-btn full" data-cmd="insertField"><i data-lucide="braces"></i> Insert a field</button>
          <button class="txt-btn full" data-cmd="openHub"><i data-lucide="file-plus"></i> Browse templates</button>
          ${state.lastTemplate ? `<button class="txt-btn full" data-back-template="${escapeHtml(state.lastTemplate.id)}">← Back to “${escapeHtml(state.lastTemplate.title)}”</button>` : ''}
        </div>`;
      app.icons(el);
      return;
    }
    const fieldsById = new Map(scan.fields.map((f) => [f.name, f]));
    const groupsById = new Map(scan.groups.map((g) => [g.name, g]));
    const blocks = scan.order.map((o) => {
      if (o.field) {
        const f = fieldsById.get(o.field);
        if (!f) return '';
        return f.type === 'yesno'
          ? `<label class="fill-field chk">${inputFor(f, values[f.name], f.name)} ${escapeHtml(f.label)}</label>`
          : `<label class="fill-field"><span>${escapeHtml(f.label)}</span>${inputFor(f, values[f.name], f.name)}</label>`;
      }
      const g = groupsById.get(o.group);
      if (!g || !g.fields.length) return '';
      const rows = Array.isArray(values[g.name]) ? values[g.name] : [];
      return `
        <fieldset class="fill-group" data-group="${escapeHtml(g.name)}">
          <legend>${escapeHtml(g.label)} <span class="muted">(${rows.length})</span></legend>
          ${rows.map((r, i) => `
            <div class="fill-row">
              <div class="fill-row-head"><b>${i + 1}</b><button class="icon-btn sm" data-remove-row="${escapeHtml(g.name)}:${i}" title="Remove row"><i data-lucide="trash-2"></i></button></div>
              ${g.fields.map((f) => (f.type === 'yesno'
    ? `<label class="fill-field chk">${inputFor(f, r[f.name], `${g.name}.${i}.${f.name}`)} ${escapeHtml(f.label)}</label>`
    : `<label class="fill-field"><span>${escapeHtml(f.label)}</span>${inputFor(f, r[f.name], `${g.name}.${i}.${f.name}`)}</label>`)).join('')}
            </div>`).join('')}
          <button class="txt-btn sm" data-add-row="${escapeHtml(g.name)}"><i data-lucide="plus"></i> Add ${escapeHtml(g.label.toLowerCase().replace(/s$/, ''))}</button>
        </fieldset>`;
    }).join('');
    el.innerHTML = `
      ${scan.errors.length ? `<div class="fill-errors"><b>Check these tags</b><ul>${scan.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul></div>` : ''}
      <label class="fill-field"><span>Currency</span><select data-currency>${Object.entries(CURRENCIES).map(([k, c]) =>
    `<option value="${k}"${a.currency === k ? ' selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}</select></label>
      <div class="fill-form">${blocks}</div>
      <div class="fill-actions">
        <button class="primary-btn full" data-cmd="generate"><i data-lucide="wand-sparkles"></i> Create document</button>
        <div class="fill-actions-row">
          <button class="txt-btn" data-cmd="generateDocx"><i data-lucide="download"></i> .docx</button>
          <button class="txt-btn" data-cmd="generatePrint"><i data-lucide="printer"></i> Print / PDF</button>
          <button class="txt-btn" data-cmd="clearValues" title="Clear the form"><i data-lucide="eraser"></i></button>
        </div>
        <p class="muted tiny">Your template stays as it is; each document you create is saved separately in Recent.</p>
      </div>`;
    app.icons(el);
  }

  function refresh(force = false) {
    if (!state.doc || $('#fillPane').classList.contains('hidden')) return;
    const scan = scanNow();
    const sig = JSON.stringify([scan.fields, scan.groups, scan.errors, scan.order, scan.isTemplate, state.doc.id, state.lastTemplate?.id, state.lastGenerated]);
    if (!force && sig === lastSig) return;
    lastSig = sig;
    renderPane(scan);
  }
  const scheduleRefresh = () => { clearTimeout(timer); timer = setTimeout(() => refresh(), 350); };

  // Form edits update the stored values (saved with the template so the form remembers them).
  const fillBody = $('#fillBody');
  const onInput = (e) => {
    const t = e.target;
    if (t.matches('[data-currency]')) {
      const a = auto();
      a.currency = t.value;
      a.locale = CURRENCIES[t.value]?.locale || 'en-US';
      scheduleSave();
      return;
    }
    const path = t.dataset.path;
    if (!path) return;
    const value = t.type === 'checkbox' ? t.checked : t.value;
    const values = auto().values;
    const parts = path.split('.');
    if (parts.length === 3) {
      const [g, i, f] = parts;
      values[g] ||= [];
      values[g][+i] ||= {};
      values[g][+i][f] = value;
    } else values[path] = value;
    scheduleSave();
  };
  fillBody.addEventListener('input', onInput);
  fillBody.addEventListener('change', onInput);
  fillBody.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add-row]');
    const rem = e.target.closest('[data-remove-row]');
    const back = e.target.closest('[data-back-template]');
    if (back) { app.openDoc(back.dataset.backTemplate); return; }
    if (!add && !rem) return;
    e.preventDefault();
    const values = auto().values;
    if (add) {
      const g = add.dataset.addRow;
      values[g] = [...(Array.isArray(values[g]) ? values[g] : []), {}];
    } else {
      const [g, i] = rem.dataset.removeRow.split(':');
      values[g].splice(+i, 1);
    }
    scheduleSave();
    refresh(true);
    if (add) {
      const rows = $$(`[data-group="${add.dataset.addRow}"] .fill-row`, fillBody);
      const input = rows[rows.length - 1]?.querySelector('input, textarea, select');
      input?.focus();
      input?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  });

  async function prepare() {
    const scan = scanNow();
    if (!scan.isTemplate) { toast('Add some fields first (Automate → Field)'); return null; }
    const a = auto();
    const missing = missingFields(scan, a.values);
    if (missing.length) {
      const ok = await dialog('Some fields are empty', `
        <p>These will be left blank in the document:</p>
        <ul class="missing-list">${missing.slice(0, 12).map((m) => `<li>${escapeHtml(m)}</li>`).join('')}${missing.length > 12 ? `<li>…and ${missing.length - 12} more</li>` : ''}</ul>`, { okText: 'Create anyway' });
      if (!ok) return null;
    }
    const title = suggestTitle($('#docTitle').value, scan, a.values);
    const { json, settings } = fillTemplate(editor.getJSON(), a.values, optsOf(a), state.doc.settings);
    return { json, settings, title };
  }

  async function generate(then) {
    if (!guard()) return;
    const out = await prepare();
    if (!out) return;
    state.lastTemplate = { id: state.doc.id, title: $('#docTitle').value };
    await app.createDocument(out.json, out.title, out.settings);
    state.lastGenerated = state.doc.id;
    refresh(true);
    toast(`Created “${out.title}”`);
    then?.();
  }

  async function generateDocx() {
    if (!guard()) return;
    const out = await prepare();
    if (!out) return;
    await app.downloadDocx(out.json, out.settings, out.title);
  }

  async function clearValues() {
    const ok = await dialog('Clear the form?', '<p>This empties every field in the form. Your template is not changed.</p>', { okText: 'Clear' });
    if (!ok) return;
    auto().values = {};
    scheduleSave();
    refresh(true);
  }

  return {
    refresh,
    scheduleRefresh,
    isTemplate: () => scanNow().isTemplate,
    commands: {
      insertField: fieldDialog,
      insertCalc: calcDialog,
      insertCondition: conditionDialog,
      repeatRow: repeatRowDialog,
      tagHelp,
      fillPane: () => { togglePane('fillPane'); refresh(true); },
      showFill: () => { showPane('fillPane'); refresh(true); },
      generate: () => generate(),
      generateDocx,
      generatePrint: () => generate(() => setTimeout(() => window.print(), 300)),
      clearValues,
    },
  };
}
