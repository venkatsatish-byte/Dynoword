/*
 * Templara document automation engine.
 *
 * A template is an ordinary document whose text contains tags in double braces:
 *
 *   {{client_name}}                    a text field
 *   {{price:money}}                    a typed field: text, longtext, number, money, date, email, phone, yesno,
 *   {{state:choice(Delhi|Mumbai)}}     or choice(option|option|…)
 *   {{= hours * rate :money}}          a calculation shown in place, with an optional format
 *   {{total = subtotal + tax :money}}  a named calculation (shown here, usable elsewhere)
 *   {{items.description}}              a field of a repeating group: a table row that holds one repeats per item
 *   {{items.amount = items.qty * items.rate :money}}   a per-item calculation
 *   {{= sum(items.amount) :money}}     aggregate a group with sum, count, avg, min, max
 *   {{#if deposit > 0}} … {{else}} … {{/if}}   conditional text, inline or as whole paragraphs
 *   {{#each items}} … {{/each}}        repeat whole paragraphs once per item
 *
 * Formats: text, number, money, date, yesno, percent, words (number in words), moneywords
 * ("Rupees Twelve Thousand Only"), upper, lower.
 *
 * Nothing here touches the DOM, so it runs (and is tested) in Node too. Documents are Tiptap/ProseMirror JSON.
 */

export const FIELD_TYPES = ['text', 'longtext', 'number', 'money', 'date', 'email', 'phone', 'yesno', 'choice'];
export const FORMATS = ['text', 'number', 'money', 'date', 'yesno', 'percent', 'words', 'moneywords', 'upper', 'lower'];
export const CURRENCIES = {
  USD: { locale: 'en-US', label: 'US dollar ($)', major: ['Dollar', 'Dollars'], minor: ['Cent', 'Cents'] },
  INR: { locale: 'en-IN', label: 'Indian rupee (₹)', major: ['Rupee', 'Rupees'], minor: ['Paisa', 'Paise'] },
  EUR: { locale: 'en-IE', label: 'Euro (€)', major: ['Euro', 'Euros'], minor: ['Cent', 'Cents'] },
  GBP: { locale: 'en-GB', label: 'Pound sterling (£)', major: ['Pound', 'Pounds'], minor: ['Penny', 'Pence'] },
};
export const DEFAULT_AUTOMATION = { currency: 'USD', locale: 'en-US' };

const TAG = /\{\{([\s\S]*?)\}\}/g;
const NAME = /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?$/;
const AGGREGATES = new Set(['sum', 'count', 'avg', 'min', 'max']);
const OBJ = '￼'; // stands in for a non-text inline node (image, tab, line break) while text is processed

// ---------- Tags ----------

/** Parses the text between {{ and }} into a tag description. */
export function parseTag(raw) {
  const s = raw.trim();
  let m;
  if ((m = /^#if\s+([\s\S]+)$/.exec(s))) return { kind: 'if', expr: compile(m[1]) };
  if (/^else$/i.test(s)) return { kind: 'else' };
  if (/^\/if$/i.test(s)) return { kind: 'endif' };
  if ((m = /^#each\s+([A-Za-z_]\w*)$/.exec(s))) return { kind: 'each', group: m[1] };
  if (/^\/each$/i.test(s)) return { kind: 'endeach' };
  if ((m = /^(?:([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?)\s*)?=(?!=)([\s\S]+)$/.exec(s))) {
    let body = m[2];
    let fmt = null;
    const f = /:\s*([a-z]+)\s*$/i.exec(body);
    if (f && FORMATS.includes(f[1].toLowerCase())) { fmt = f[1].toLowerCase(); body = body.slice(0, f.index); }
    return { kind: 'calc', name: m[1] || null, expr: compile(body), fmt };
  }
  if ((m = /^([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?)\s*(?::\s*([a-z]+)\s*(?:\(([^)]*)\))?)?$/i.exec(s))) {
    const type = (m[2] || 'text').toLowerCase();
    if (!FIELD_TYPES.includes(type)) throw new Error(`Unknown field type "${m[2]}" in {{${s}}}`);
    const options = type === 'choice' ? (m[3] || '').split('|').map((o) => o.trim()).filter(Boolean) : undefined;
    return { kind: 'field', name: m[1], type, typed: !!m[2], options };
  }
  throw new Error(`Can't read the tag {{${s}}}`);
}

const safeParse = (raw) => { try { return parseTag(raw); } catch (e) { return { kind: 'error', message: e.message }; } };

// ---------- Expressions ----------

function tokenize(src) {
  const out = [];
  const re = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?)|(==|!=|<=|>=|&&|\|\||[-+*/%()<>!,=]))/y;
  let i = 0;
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) break;
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) throw new Error(`Unexpected "${src.slice(i).trim()[0]}" in "${src.trim()}"`);
    i = re.lastIndex;
    if (m[1] !== undefined) out.push({ t: 'num', v: parseFloat(m[1]) });
    else if (m[2] !== undefined) out.push({ t: 'str', v: m[2].slice(1, -1).replace(/\\(.)/g, '$1') });
    else if (m[3] !== undefined) {
      const w = m[3].toLowerCase();
      if (w === 'and') out.push({ t: 'op', v: '&&' });
      else if (w === 'or') out.push({ t: 'op', v: '||' });
      else if (w === 'not') out.push({ t: 'op', v: '!' });
      else if (w === 'true' || w === 'false') out.push({ t: 'bool', v: w === 'true' });
      else out.push({ t: 'id', v: m[3] });
    } else out.push({ t: 'op', v: m[4] === '=' ? '==' : m[4] });
  }
  return out;
}

/** Compiles an expression into a small syntax tree (never uses eval). */
export function compile(src) {
  const toks = tokenize(src);
  let p = 0;
  const peek = (v) => toks[p] && toks[p].t === 'op' && toks[p].v === v;
  const take = (v) => { if (peek(v)) { p++; return true; } return false; };
  const binary = (next, ops) => () => {
    let left = next();
    for (;;) {
      const op = ops.find((o) => peek(o));
      if (!op) return left;
      p++;
      left = { k: 'bin', op, a: left, b: next() };
    }
  };
  const primary = () => {
    const t = toks[p++];
    if (!t) throw new Error(`"${src.trim()}" ends too early`);
    if (t.t === 'num' || t.t === 'str' || t.t === 'bool') return { k: 'lit', v: t.v };
    if (t.t === 'op' && t.v === '(') {
      const e = or();
      if (!take(')')) throw new Error(`Missing ")" in "${src.trim()}"`);
      return e;
    }
    if (t.t === 'id') {
      if (take('(')) {
        const args = [];
        if (!take(')')) {
          do args.push(or()); while (take(','));
          if (!take(')')) throw new Error(`Missing ")" in "${src.trim()}"`);
        }
        const fn = t.v.toLowerCase();
        if (!FUNCTIONS[fn]) throw new Error(`Unknown function ${t.v}()`);
        return { k: 'call', fn, args };
      }
      return { k: 'id', name: t.v };
    }
    throw new Error(`Unexpected "${t.v}" in "${src.trim()}"`);
  };
  const unary = () => {
    if (take('-')) return { k: 'neg', a: unary() };
    if (take('+')) return unary();
    return primary();
  };
  const mul = binary(unary, ['*', '/', '%']);
  const add = binary(mul, ['+', '-']);
  const cmp = () => {
    const a = add();
    const op = ['==', '!=', '<=', '>=', '<', '>'].find((o) => peek(o));
    if (!op) return a;
    p++;
    return { k: 'bin', op, a, b: add() };
  };
  const not = () => (take('!') ? { k: 'not', a: not() } : cmp());
  const and = binary(not, ['&&']);
  const or = binary(and, ['||']);
  if (!toks.length) throw new Error('Empty calculation');
  const tree = or();
  if (p < toks.length) throw new Error(`Unexpected "${toks[p].v}" in "${src.trim()}"`);
  tree.src = src.trim();
  return tree;
}

/** Every name an expression reads, with whether it is read inside an aggregate such as sum(). */
export function identifiers(tree, inAgg = false, out = []) {
  if (!tree) return out;
  if (tree.k === 'id') out.push({ name: tree.name, inAgg });
  else if (tree.k === 'call') tree.args.forEach((a) => identifiers(a, inAgg || AGGREGATES.has(tree.fn), out));
  else ['a', 'b'].forEach((x) => tree[x] && identifiers(tree[x], inAgg, out));
  return out;
}

export const toNumber = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (Array.isArray(v)) return v.reduce((s, x) => s + toNumber(x), 0);
  const n = parseFloat(String(v ?? '').replace(/[^\d.eE+-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const isNumeric = (v) => typeof v === 'number' || (typeof v === 'string' && /^\s*[-+]?[\d,]*\.?\d+\s*$/.test(v));
export const truthy = (v) => {
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'string') return !/^\s*(|0|no|false|n)\s*$/i.test(v);
  return !!v;
};
const flat = (args) => args.flatMap((a) => (Array.isArray(a) ? a : [a]));

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const toDate = (v) => {
  const m = ISO.exec(String(v ?? '').trim());
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
};
const fromDate = (d) => d.toISOString().slice(0, 10);
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const FUNCTIONS = {
  sum: (...a) => flat(a).reduce((s, x) => s + toNumber(x), 0),
  count: (...a) => flat(a).filter((x) => x !== '' && x != null).length,
  avg: (...a) => { const v = flat(a); return v.length ? FUNCTIONS.sum(v) / v.length : 0; },
  min: (...a) => { const v = flat(a).map(toNumber); return v.length ? Math.min(...v) : 0; },
  max: (...a) => { const v = flat(a).map(toNumber); return v.length ? Math.max(...v) : 0; },
  round: (x, d = 0) => { const f = 10 ** toNumber(d); return Math.round((toNumber(x) + Number.EPSILON) * f) / f; },
  ceil: (x) => Math.ceil(toNumber(x)),
  floor: (x) => Math.floor(toNumber(x)),
  abs: (x) => Math.abs(toNumber(x)),
  if: (c, a = '', b = '') => (truthy(c) ? a : b),
  today: () => todayIso(),
  adddays: (d, n) => { const x = toDate(d); if (!x) return ''; x.setUTCDate(x.getUTCDate() + toNumber(n)); return fromDate(x); },
  addmonths: (d, n) => {
    const x = toDate(d);
    if (!x) return '';
    const day = x.getUTCDate();
    x.setUTCDate(1);
    x.setUTCMonth(x.getUTCMonth() + toNumber(n));
    const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
    x.setUTCDate(Math.min(day, last));
    return fromDate(x);
  },
  addyears: (d, n) => FUNCTIONS.addmonths(d, toNumber(n) * 12),
  upper: (s) => String(s ?? '').toUpperCase(),
  lower: (s) => String(s ?? '').toLowerCase(),
  concat: (...a) => a.map((x) => String(x ?? '')).join(''),
};

function compare(op, a, b) {
  let x = a;
  let y = b;
  if (isNumeric(a) && isNumeric(b)) { x = toNumber(a); y = toNumber(b); } else if (typeof a === 'boolean' || typeof b === 'boolean') {
    x = truthy(a); y = truthy(b);
  } else { x = String(a ?? '').trim().toLowerCase(); y = String(b ?? '').trim().toLowerCase(); }
  switch (op) {
    case '==': return x === y;
    case '!=': return x !== y;
    case '<': return x < y;
    case '<=': return x <= y;
    case '>': return x > y;
    default: return x >= y;
  }
}

export function evaluate(tree, resolve) {
  switch (tree.k) {
    case 'lit': return tree.v;
    case 'id': return resolve(tree.name);
    case 'neg': return -toNumber(evaluate(tree.a, resolve));
    case 'not': return !truthy(evaluate(tree.a, resolve));
    case 'call': return FUNCTIONS[tree.fn](...tree.args.map((a) => evaluate(a, resolve)));
    case 'bin': {
      if (tree.op === '&&') return truthy(evaluate(tree.a, resolve)) && truthy(evaluate(tree.b, resolve));
      if (tree.op === '||') return truthy(evaluate(tree.a, resolve)) || truthy(evaluate(tree.b, resolve));
      const a = evaluate(tree.a, resolve);
      const b = evaluate(tree.b, resolve);
      switch (tree.op) {
        case '+': return (typeof a === 'string' && !isNumeric(a)) || (typeof b === 'string' && !isNumeric(b))
          ? `${a ?? ''}${b ?? ''}` : toNumber(a) + toNumber(b);
        case '-': return toNumber(a) - toNumber(b);
        case '*': return toNumber(a) * toNumber(b);
        case '/': return toNumber(b) === 0 ? 0 : toNumber(a) / toNumber(b);
        case '%': return toNumber(b) === 0 ? 0 : toNumber(a) % toNumber(b);
        default: return compare(tree.op, a, b);
      }
    }
    default: return '';
  }
}

// ---------- Formatting ----------

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const under1000 = (n, sep = '-') => {
  const parts = [];
  if (n >= 100) { parts.push(`${ONES[Math.floor(n / 100)]} Hundred`); n %= 100; }
  if (n >= 20) { parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? `${sep}${ONES[n % 10]}` : '')); } else if (n) parts.push(ONES[n]);
  return parts.join(' ');
};

/** A whole number in words; Indian numbering (lakh, crore) when indian is true. */
export function numberToWords(value, indian = false) {
  let n = Math.floor(Math.abs(toNumber(value)));
  const sep = indian ? ' ' : '-';
  if (n === 0) return 'Zero';
  const scales = indian
    ? [[1e7, 'Crore'], [1e5, 'Lakh'], [1e3, 'Thousand']]
    : [[1e12, 'Trillion'], [1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand']];
  const parts = [];
  for (const [size, name] of scales) {
    if (n >= size) {
      const q = Math.floor(n / size);
      parts.push(`${q >= 1000 ? numberToWords(q, indian) : under1000(q, sep)} ${name}`);
      n %= size;
    }
  }
  if (n) parts.push(under1000(n, sep));
  return (toNumber(value) < 0 ? 'Minus ' : '') + parts.join(' ');
}

function moneyWords(value, opts) {
  const cur = CURRENCIES[opts.currency] || CURRENCIES.USD;
  const n = Math.abs(toNumber(value));
  const major = Math.floor(n + 1e-9);
  const minor = Math.round((n - major) * 100);
  const indian = opts.currency === 'INR' || /-IN$/i.test(opts.locale || '');
  if (opts.currency === 'INR') {
    return `Rupees ${numberToWords(major, true)}${minor ? ` and ${numberToWords(minor, true)} Paise` : ''} Only`;
  }
  return `${numberToWords(major, indian)} ${cur.major[major === 1 ? 0 : 1]}${minor ? ` and ${numberToWords(minor)} ${cur.minor[minor === 1 ? 0 : 1]}` : ''}`;
}

/** Shows a value in a format, using the template's currency and locale. */
export function formatValue(value, fmt, opts = DEFAULT_AUTOMATION) {
  const locale = opts.locale || 'en-US';
  if (value === '' || value == null) return '';
  switch (fmt) {
    case 'money':
      try {
        return new Intl.NumberFormat(locale, { style: 'currency', currency: opts.currency || 'USD' }).format(toNumber(value));
      } catch { return toNumber(value).toFixed(2); }
    case 'number': return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(toNumber(value));
    case 'percent': return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(toNumber(value))}%`;
    case 'date': {
      const d = toDate(value);
      return d ? d.toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : String(value);
    }
    case 'yesno': return truthy(value) ? 'Yes' : 'No';
    case 'words': return numberToWords(value, opts.currency === 'INR' || /-IN$/i.test(locale));
    case 'moneywords': return moneyWords(value, opts);
    case 'upper': return String(value).toUpperCase();
    case 'lower': return String(value).toLowerCase();
    default:
      if (typeof value === 'boolean') return value ? 'Yes' : 'No';
      if (typeof value === 'number') return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
      if (Array.isArray(value)) return value.map((v) => formatValue(v, fmt, opts)).join(', ');
      return String(value);
  }
}

const FIELD_FORMAT = { number: 'number', money: 'money', date: 'date', yesno: 'yesno' };

// ---------- Walking documents ----------

const isTextblock = (node) => Array.isArray(node.content)
  ? node.content.length === 0 ? ['paragraph', 'heading', 'codeBlock'].includes(node.type) : node.content.every((c) => c.type === 'text' || isInline(c))
  : ['paragraph', 'heading', 'codeBlock'].includes(node.type);
const INLINE = new Set(['text', 'hardBreak', 'image', 'tab', 'pageBreakInline']);
const isInline = (n) => INLINE.has(n.type);
const textOf = (node) => (node.content || []).map((c) => (c.type === 'text' ? c.text : OBJ)).join('');

/** The block tag a paragraph holds on its own ({{#if …}}, {{/each}} …), or null. */
function blockTag(node) {
  if (!isTextblock(node)) return null;
  const m = /^\s*\{\{([\s\S]*?)\}\}\s*$/.exec(textOf(node));
  if (!m || m[1].includes('{{')) return null;
  const tag = safeParse(m[1]);
  return ['if', 'else', 'endif', 'each', 'endeach'].includes(tag.kind) ? tag : null;
}

/** Index of the tag closing the block that opens at i, and of its {{else}} if any. */
function findClose(nodes, i, open, close) {
  let depth = 0;
  let elseAt = -1;
  for (let j = i + 1; j < nodes.length; j++) {
    const t = blockTag(nodes[j]);
    if (!t) continue;
    if (t.kind === open) depth++;
    else if (t.kind === close) { if (depth === 0) return { end: j, elseAt }; depth--; } else if (t.kind === 'else' && depth === 0 && open === 'if') elseAt = j;
  }
  return null;
}

function collectTags(node, out) {
  if (node.type === 'text') { for (const m of node.text.matchAll(TAG)) out.push(m[1]); return; }
  if (isTextblock(node)) { for (const m of textOf(node).matchAll(TAG)) out.push(m[1]); return; }
  (node.content || []).forEach((c) => collectTags(c, out));
}

// ---------- Scanning ----------

const labelOf = (name) => {
  const s = name.split('.').pop().replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/**
 * Finds every field, group and calculation a template uses, in document order, plus any problems.
 * Names a calculation or condition reads but that no tag defines become fields too: a number for
 * calculations, a yes/no for conditions.
 */
export function scanTemplate(json, settings = {}) {
  const raws = [];
  collectTags(json, raws);
  for (const s of [settings.header, settings.footer]) if (s) for (const m of s.matchAll(TAG)) raws.push(m[1]);

  const fields = new Map();
  const groups = new Map();
  const calcs = new Map();
  const errors = [];
  const pending = [];
  const order = [];

  const group = (name) => {
    if (!groups.has(name)) { groups.set(name, { name, label: labelOf(name), fields: [] }); order.push({ group: name }); }
    return groups.get(name);
  };
  const addField = (name, type, typed, options) => {
    const [g, f] = name.includes('.') ? name.split('.') : [null, name];
    const list = g ? group(g).fields : null;
    const existing = g ? list.find((x) => x.name === f) : fields.get(f);
    if (existing) {
      if (typed && !existing.typed) Object.assign(existing, { type, typed, options });
      return;
    }
    if (calcs.has(name)) return;
    const field = { name: f, label: labelOf(f), type, typed, options, ...(g ? { group: g } : {}) };
    if (g) list.push(field);
    else { fields.set(f, field); order.push({ field: f }); }
  };

  for (const raw of raws) {
    const tag = safeParse(raw);
    if (tag.kind === 'error') { errors.push(tag.message); continue; }
    if (tag.kind === 'field' && tag.name === 'index') continue; // the item number inside a repeat
    if (tag.kind === 'field') addField(tag.name, tag.type, tag.typed, tag.options);
    else if (tag.kind === 'each') group(tag.group);
    else if (tag.kind === 'calc') {
      if (tag.name) calcs.set(tag.name, { expr: tag.expr, fmt: tag.fmt });
      pending.push({ expr: tag.expr, kind: 'number' });
    } else if (tag.kind === 'if') pending.push({ expr: tag.expr, kind: 'yesno' });
  }
  // Names that calculations and conditions read but no tag defines.
  for (const { expr, kind } of pending) {
    for (const { name } of identifiers(expr)) {
      if (calcs.has(name) || name === 'index') continue;
      const [g, f] = name.includes('.') ? name.split('.') : [null, name];
      if (g ? groups.get(g)?.fields.some((x) => x.name === f) : fields.has(f)) continue;
      addField(name, kind, false);
    }
  }
  // Remove fields that turned out to be calculation names.
  for (const name of calcs.keys()) {
    if (!name.includes('.')) fields.delete(name);
    else {
      const [g, f] = name.split('.');
      const grp = groups.get(g);
      if (grp) grp.fields = grp.fields.filter((x) => x.name !== f);
    }
  }
  errors.push(...checkBlocks(json));
  return {
    fields: [...fields.values()],
    groups: [...groups.values()],
    calcs: Object.fromEntries(calcs),
    order: order.filter((o) => (o.field ? fields.has(o.field) : true)),
    errors,
    isTemplate: raws.length > 0,
  };
}

function checkBlocks(node, errors = []) {
  if (!Array.isArray(node.content) || isTextblock(node)) return errors;
  const stack = [];
  for (const child of node.content) {
    const t = blockTag(child);
    if (t?.kind === 'if' || t?.kind === 'each') stack.push(t.kind);
    else if (t?.kind === 'endif' || t?.kind === 'endeach') {
      const want = t.kind === 'endif' ? 'if' : 'each';
      if (stack[stack.length - 1] === want) stack.pop();
      else errors.push(`{{/${want}}} has no matching {{#${want} …}}`);
    }
    checkBlocks(child, errors);
  }
  stack.forEach((k) => errors.push(`{{#${k} …}} is never closed with {{/${k}}}`));
  return errors;
}

// ---------- Filling ----------

/** Turns form values (strings) into typed values for calculations. */
function typed(value, type) {
  if (type === 'number' || type === 'money') return value === '' || value == null ? 0 : toNumber(value);
  if (type === 'yesno') return truthy(value);
  return value ?? '';
}

/** Builds the resolver that calculations and fields read through. */
export function makeContext(scan, values = {}, opts = {}) {
  const fieldTypes = new Map(scan.fields.map((f) => [f.name, f.type]));
  const groupFields = new Map(scan.groups.map((g) => [g.name, new Map(g.fields.map((f) => [f.name, f.type]))]));
  const rows = (g) => (Array.isArray(values[g]) ? values[g] : []);
  const evaluating = new Set();

  const calc = (name, scope) => {
    const c = scan.calcs[name];
    const key = `${name}#${scope?.index ?? ''}`;
    if (evaluating.has(key)) throw new Error(`The calculation ${name} uses itself`);
    evaluating.add(key);
    try { return evaluate(c.expr, (n) => resolve(n, scope)); } finally { evaluating.delete(key); }
  };
  const rowValue = (g, f, row, index) => {
    const t = groupFields.get(g)?.get(f);
    if (t) return typed(row?.[f], t);
    if (scan.calcs[`${g}.${f}`]) return calc(`${g}.${f}`, { group: g, row, index });
    return '';
  };
  function resolve(name, scope) {
    if (name.includes('.')) {
      const [g, f] = name.split('.');
      if (scope?.group === g) return rowValue(g, f, scope.row, scope.index);
      return rows(g).map((r, i) => rowValue(g, f, r, i));
    }
    if (name === 'index' && scope) return scope.index + 1;
    if (fieldTypes.has(name)) return typed(values[name], fieldTypes.get(name));
    if (scan.calcs[name]) return calc(name, scope?.group && name.includes('.') ? scope : null);
    if (groupFields.has(name)) return rows(name);
    return '';
  }

  return {
    resolve,
    rows,
    /** The text a tag shows. */
    render(tag, scope) {
      if (tag.kind === 'field' && tag.name === 'index') return scope ? String(scope.index + 1) : '';
      if (tag.kind === 'field' && scan.calcs[tag.name]) {
        const v = resolve(tag.name, scope);
        const fmt = scan.calcs[tag.name].fmt;
        return formatValue(v, fmt || (typeof v === 'number' ? 'number' : 'text'), opts);
      }
      if (tag.kind === 'field') {
        const [g, f] = tag.name.includes('.') ? tag.name.split('.') : [null, tag.name];
        const type = g ? groupFields.get(g)?.get(f) : fieldTypes.get(f);
        const raw = g ? (scope?.group === g ? scope.row?.[f] : rows(g).map((r) => r?.[f]).join(', ')) : values[f];
        if ((raw === '' || raw == null) && type !== 'yesno') return opts.preview ? `[${labelOf(f)}]` : (opts.blank ?? '');
        return formatValue(type === 'yesno' ? truthy(raw) : raw, FIELD_FORMAT[type] || 'text', opts);
      }
      if (tag.kind === 'calc') {
        const v = evaluate(tag.expr, (n) => resolve(n, scope));
        return formatValue(v, tag.fmt || (typeof v === 'number' ? 'number' : 'text'), opts);
      }
      return '';
    },
    test: (expr, scope) => truthy(evaluate(expr, (n) => resolve(n, scope))),
  };
}

/** Replaces tags in a plain string (used for the page header and footer). */
export function fillString(str, ctx, scope) {
  if (!str || !str.includes('{{')) return str;
  return applyInlineIfs(str.split('').map((ch) => ({ ch })), ctx, scope)
    .map((c) => c.ch).join('')
    .replace(TAG, (all, raw) => {
      const tag = safeParse(raw);
      if (tag.kind === 'field' || tag.kind === 'calc') { try { return ctx.render(tag, scope); } catch { return '⚠'; } }
      return tag.kind === 'error' ? all : '';
    });
}

const INLINE_IF = /\{\{\s*#if\s+([\s\S]*?)\}\}([\s\S]*?)(?:\{\{\s*else\s*\}\}([\s\S]*?))?\{\{\s*\/if\s*\}\}/g;

function applyInlineIfs(chars, ctx, scope) {
  for (let guard = 0; guard < 100; guard++) {
    const s = chars.map((c) => c.ch).join('');
    INLINE_IF.lastIndex = 0;
    const m = INLINE_IF.exec(s);
    if (!m) return chars;
    let yes;
    try { yes = ctx.test(compile(m[1]), scope); } catch { return chars; }
    const thenStart = m.index + m[0].indexOf('}}') + 2;
    const thenEnd = thenStart + m[2].length;
    let keep = [0, 0];
    if (yes) keep = [thenStart, thenEnd];
    else if (m[3] !== undefined) {
      const elseStart = thenEnd + /^\{\{\s*else\s*\}\}/.exec(s.slice(thenEnd))[0].length;
      keep = [elseStart, elseStart + m[3].length];
    }
    chars = [...chars.slice(0, m.index), ...chars.slice(keep[0], keep[1]), ...chars.slice(m.index + m[0].length)];
  }
  return chars;
}

function fillTextblock(node, ctx, scope) {
  if (!node.content?.length) return node;
  if (!textOf(node).includes('{{')) return node;
  // One entry per UTF-16 unit (so indexes match the joined string), remembering its marks or inline node.
  let chars = [];
  for (const c of node.content) {
    if (c.type === 'text') for (let k = 0; k < c.text.length; k++) chars.push({ ch: c.text[k], marks: c.marks });
    else chars.push({ ch: OBJ, node: c });
  }
  chars = applyInlineIfs(chars, ctx, scope);

  const s = chars.map((c) => c.ch).join('');
  const out = [];
  let last = 0;
  for (const m of s.matchAll(TAG)) {
    const tag = safeParse(m[1]);
    out.push(...chars.slice(last, m.index));
    last = m.index + m[0].length;
    if (tag.kind === 'error') { out.push(...chars.slice(m.index, last)); continue; }
    let value = '';
    if (tag.kind === 'field' || tag.kind === 'calc') { try { value = ctx.render(tag, scope); } catch { value = '⚠'; } }
    const marks = chars[m.index + 2]?.marks ?? chars[m.index]?.marks;
    for (const ch of String(value)) out.push({ ch, marks, fresh: true });
  }
  out.push(...chars.slice(last));

  // Rebuild inline nodes, joining runs that share the same marks.
  const content = [];
  let run = null;
  const flush = () => {
    if (run?.text) content.push(run.marks ? { type: 'text', text: run.text, marks: run.marks } : { type: 'text', text: run.text });
    run = null;
  };
  for (const c of out) {
    if (c.node) { flush(); content.push(c.node); continue; }
    if (c.fresh && c.ch === '\n') { flush(); content.push({ type: 'hardBreak' }); continue; }
    if (c.fresh && c.ch === '\r') continue;
    if (run && run.marks === c.marks) run.text += c.ch;
    else { flush(); run = { text: c.ch, marks: c.marks }; }
  }
  flush();
  return { ...node, content };
}

/** The repeating group a table row belongs to, if any of its tags reads one item at a time. */
function rowGroup(row, scan) {
  const raws = [];
  collectTags(row, raws);
  for (const raw of raws) {
    const tag = safeParse(raw);
    if (tag.kind === 'field' && tag.name.includes('.')) return tag.name.split('.')[0];
    if (tag.kind === 'calc' && tag.name?.includes('.')) return tag.name.split('.')[0];
    if (tag.kind === 'calc' || tag.kind === 'if') {
      const ids = identifiers(tag.expr).filter((i) => i.name.includes('.') && !i.inAgg);
      if (ids.length) return ids[0].name.split('.')[0];
    }
  }
  return null;
}

const NEEDS_BLOCK = new Set(['listItem', 'taskItem', 'tableCell', 'tableHeader', 'blockquote']);
const DROP_IF_EMPTY = new Set(['bulletList', 'orderedList', 'taskList', 'table', 'tableRow']);

function fillContent(nodes, ctx, scan, scope) {
  const out = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const tag = blockTag(node);
    if (tag?.kind === 'if') {
      const close = findClose(nodes, i, 'if', 'endif');
      if (close) {
        let yes = false;
        try { yes = ctx.test(tag.expr, scope); } catch { yes = false; }
        const thenPart = nodes.slice(i + 1, close.elseAt >= 0 ? close.elseAt : close.end);
        const elsePart = close.elseAt >= 0 ? nodes.slice(close.elseAt + 1, close.end) : [];
        out.push(...fillContent(yes ? thenPart : elsePart, ctx, scan, scope));
        i = close.end;
        continue;
      }
    } else if (tag?.kind === 'each') {
      const close = findClose(nodes, i, 'each', 'endeach');
      if (close) {
        const body = nodes.slice(i + 1, close.end);
        ctx.rows(tag.group).forEach((row, index) => out.push(...fillContent(body, ctx, scan, { group: tag.group, row, index })));
        i = close.end;
        continue;
      }
    } else if (tag && ['else', 'endif', 'endeach'].includes(tag.kind)) {
      continue; // a stray closing tag: drop it
    }
    if (node.type === 'tableRow' && !scope) {
      const g = rowGroup(node, scan);
      if (g) {
        ctx.rows(g).forEach((row, index) => out.push(fillNode(node, ctx, scan, { group: g, row, index })));
        continue;
      }
    }
    const filled = fillNode(node, ctx, scan, scope);
    if (filled) out.push(filled);
  }
  return out;
}

function fillNode(node, ctx, scan, scope) {
  if (node.type === 'text') return node;
  if (isTextblock(node)) return fillTextblock(node, ctx, scope);
  if (!Array.isArray(node.content)) return node;
  const content = fillContent(node.content, ctx, scan, scope);
  if (!content.length) {
    if (DROP_IF_EMPTY.has(node.type)) return null;
    if (NEEDS_BLOCK.has(node.type) || node.type === 'doc') return { ...node, content: [{ type: 'paragraph' }] };
  }
  return { ...node, content };
}

/**
 * Fills a template with values and returns the finished document JSON (and the filled header and
 * footer). The template itself is not changed.
 * values: { field: 'text', group: [{ field: 'text' }, …] }
 * opts: { currency, locale, preview } — preview shows [Label] for empty fields.
 */
export function fillTemplate(json, values = {}, opts = {}, settings = {}) {
  const o = { ...DEFAULT_AUTOMATION, ...opts };
  const scan = scanTemplate(json, settings);
  const ctx = makeContext(scan, values, o);
  const doc = fillNode(json, ctx, scan, null) || { type: 'doc', content: [{ type: 'paragraph' }] };
  return {
    json: doc,
    settings: { ...settings, header: fillString(settings.header || '', ctx), footer: fillString(settings.footer || '', ctx) },
  };
}

/** Which fields still have no value, for a gentle warning before generating. */
export function missingFields(scan, values = {}) {
  const missing = scan.fields.filter((f) => f.type !== 'yesno' && (values[f.name] === '' || values[f.name] == null)).map((f) => f.label);
  for (const g of scan.groups) {
    const rows = Array.isArray(values[g.name]) ? values[g.name] : [];
    if (!rows.length && g.fields.length) missing.push(`${g.label} (no rows)`);
  }
  return missing;
}

/** Fills a template's text into a file name, e.g. "Quote — Acme Corp". */
export function suggestTitle(templateTitle, scan, values) {
  const patterns = [/client|customer|buyer|tenant|candidate|employee|recipient/i, /party_b|counterparty/i, /name|company|party/i];
  let first = null;
  for (const re of patterns) { first = scan.fields.find((f) => re.test(f.name) && values[f.name]); if (first) break; }
  const base = String(templateTitle || 'Document').replace(/\s*\(template\)\s*$/i, '').replace(/\s+template$/i, '');
  return first ? `${base} — ${String(values[first.name]).split('\n')[0].slice(0, 60)}` : base;
}
