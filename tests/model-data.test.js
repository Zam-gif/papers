'use strict';

// Изолированные тесты: только искусственный localStorage и упрощённая модель DOM.
// Запуск: node tests/model-data.test.js (npm и зависимости не нужны).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8');

class Element {
  constructor(tag = 'div') {
    this.tagName = tag;
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.listeners = {};
    this.value = '';
    this.textContent = '';
    this.className = '';
    this.hidden = false;
  }
  append(...items) {
    for (const item of items) {
      if (typeof item === 'string') { this.textContent += item; continue; }
      item.remove();
      item.parentElement = this;
      this.children.push(item);
    }
  }
  prepend(item) { item.remove(); item.parentElement = this; this.children.unshift(item); }
  insertBefore(item, reference) {
    if (item === reference) return;
    // Обычное перемещение DOM-узла может сбросить фокус: приложение должно восстановить его.
    if (item.ownerDocument?.activeElement?.closest('.paper') === item) item.ownerDocument.activeElement = item.ownerDocument.body;
    item.remove();
    const index = reference === null ? this.children.length : this.children.indexOf(reference);
    assert.ok(index >= 0, 'insertBefore reference must belong to parent');
    item.parentElement = this;
    this.children.splice(index, 0, item);
  }
  replaceChildren(...items) {
    for (const child of this.children) child.parentElement = null;
    this.children = []; this.append(...items);
  }
  add(option) { this.append(option); if (option.selected) this.value = option.value; }
  addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
  fire(type, target = this, extra = {}) {
    const event = { target, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra };
    for (const listener of this.listeners[type] || []) listener(event);
    return event;
  }
  setAttribute(key, value) { this.attributes[key] = String(value); }
  removeAttribute(key) { delete this.attributes[key]; }
  hasAttribute(key) { return Object.hasOwn(this.attributes, key); }
  focus() { this.focused = true; if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  get isConnected() { return this.tagName === 'body' || Boolean(this.parentElement?.isConnected); }
  getClientRects() {
    for (let node = this; node; node = node.parentElement) if (node.hidden || (node.tagName === 'dialog' && !node.open)) return [];
    return this.isConnected ? [{ width: 100, height: 44 }] : [];
  }
  getBoundingClientRect() { return { left: 0, top: 0, right: 820, bottom: 600, width: 820, height: 600 }; }
  showModal() { assert.equal(this.tagName, 'dialog'); assert.notEqual(this.open, true); this.open = true; }
  close() { assert.equal(this.tagName, 'dialog'); this.open = false; this.fire('close'); }
  scrollIntoView(options) { (this.scrollCalls ||= []).push(options); }
  setSelectionRange(start, end, direction = 'none') { this.selectionStart = start; this.selectionEnd = end; this.selectionDirection = direction; }
  click() { this.fire('click'); }
  matches(selector) {
    const tag = selector.match(/^[a-z][a-z0-9-]*/);
    const className = selector.match(/\.([\w-]+)/);
    return (!tag || this.tagName === tag[0])
      && (!className || this.className.split(' ').includes(className[1]))
      && (!selector.includes('[data-id]') || Object.hasOwn(this.dataset, 'id'));
  }
  closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector); }
  querySelector(selector) {
    for (const child of this.children) {
      if (child.matches(selector)) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
  reset() { for (const child of this.children) { child.value = ''; child.reset(); } }
  remove() {
    if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((item) => item !== this);
    this.parentElement = null;
  }
  get nextElementSibling() { return this.parentElement?.children[this.parentElement.children.indexOf(this) + 1]; }
  get previousElementSibling() { return this.parentElement?.children[this.parentElement.children.indexOf(this) - 1]; }
}

function open(raw = null, faults = {}) {
  const elements = {};
  const writes = [];
  const blobs = [];
  const confirmations = [];
  let stored = raw;
  const document = {
    getElementById: (id) => {
      if (!elements[id]) {
        elements[id] = new Element();
        elements[id].ownerDocument = document;
        elements[id].value = faults.initialValues?.[id] ?? '';
      }
      return elements[id];
    },
    createElement: (tag) => { const element = new Element(tag); element.ownerDocument = document; return element; },
    body: new Element('body'),
  };
  document.activeElement = document.body;
  document.createElementNS = (namespace, tag) => {
    assert.equal(namespace, 'http://www.w3.org/2000/svg');
    return document.createElement(tag);
  };
  // Структура берётся из реального HTML: проверяем и оболочку, и вложенность форм.
  // Это упрощённая модель узлов, а не браузерная проверка CSS/геометрии.
  const markup = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const bodyMarkup = markup.match(/<body[^>]*>([\s\S]*?)<\/body>/)[1];
  const stack = [document.body];
  const voidTags = new Set(['input', 'br', 'hr', 'img', 'meta', 'link']);
  for (const token of bodyMarkup.match(/<!--[\s\S]*?-->|<[^>]+>|[^<]+/g)) {
    if (token.startsWith('<!--')) continue;
    if (token.startsWith('</')) {
      const tag = token.match(/^<\/([\w-]+)/)[1];
      assert.equal(stack.at(-1).tagName, tag, `Unbalanced HTML close: ${tag}`);
      stack.pop();
    } else if (token.startsWith('<')) {
      const tag = token.match(/^<([\w-]+)/)[1];
      const element = document.createElement(tag);
      const attributes = token.slice(tag.length + 1).replace(/\/?\s*>$/, '');
      for (const attribute of attributes.matchAll(/([^\s=/>]+)(?:="([^"]*)")?/g)) {
        const [, name, value = ''] = attribute;
        element.setAttribute(name, value);
        if (name === 'id') {
          assert.ok(!elements[value], `Duplicate static ID: ${value}`);
          elements[value] = element; element.id = value;
          element.value = faults.initialValues?.[value] ?? '';
        }
        if (name === 'class') element.className = value;
        if (name === 'value') element.value = value;
        if (name === 'hidden' || name === 'disabled' || name === 'required') element[name] = true;
      }
      stack.at(-1).append(element);
      if (!voidTags.has(tag) && !token.endsWith('/>')) stack.push(element);
    } else {
      stack.at(-1).textContent += token;
    }
  }
  assert.equal(stack.length, 1, 'Unclosed HTML elements');
  const context = vm.createContext({
    document,
    window: { listeners: {}, addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); } },
    localStorage: {
      getItem(key) { assert.equal(key, 'papers'); if (faults.read) throw Error('read denied'); return stored; },
      setItem(key, value) {
        assert.equal(key, 'papers');
        if (faults.write) throw Error('write denied');
        writes.push({ key, value }); stored = value;
      },
    },
    Option: class extends Element {
      constructor(text, value, defaultSelected, selected) {
        super('option'); this.textContent = text; this.value = value; this.selected = selected;
      }
    },
    confirm: (question) => {
      confirmations.push(question);
      return faults.confirm ? faults.confirm(question) : !faults.cancel;
    },
    Blob: class { constructor(parts) { blobs.push(parts.join('')); } },
    URL: { createObjectURL: () => 'blob:test-only', revokeObjectURL() {} },
    setTimeout: (fn) => fn(),
  });
  vm.runInContext(source, context, { filename: 'script.js' });
  return {
    elements, writes, blobs, faults, confirmations,
    eval: (code) => vm.runInContext(code, context),
    state: () => JSON.parse(vm.runInContext('JSON.stringify(papers)', context)),
    raw: () => stored,
    add(title, doi = '') {
      elements.title.value = title; elements.doi.value = doi;
      elements['paper-form'].fire('submit');
    },
  };
}

const legacy = () => ({
  id: 'paper-A', title: 'Deep learning', doi: '10.1038/nature14539', addedAt: 1795500000000,
  status: 'reading', conclusions: 'Нейросети выделяют признаки автоматически',
  quotes: [{ id: 'quote-A', text: 'Метод обучается на примерах', page: 12, extraQuote: { kept: true } }],
  extraPaper: { preserved: ['значение'] },
});
const extended = () => ({
  ...legacy(), authors: 'Yann LeCun; Yoshua Bengio', year: 2015, journal: 'Nature',
  keywords: ['нейросети', 'обучение'], category: 'ИИ',
});

function run() {
  const results = [];
  const test = (name, action) => {
    try { action(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.stack }); }
  };
  const blocked = (raw, faults = {}) => {
    const app = open(raw, faults);
    assert.equal(app.eval('storageReadFailed'), true);
    assert.match(app.elements.hint.textContent, /Запись заблокирована/);
    assert.match(app.elements.empty.textContent, /недоступна/);
    app.add('Не должна сохраниться', '10.1234/test');
    app.eval('clearHint()');
    assert.match(app.elements.hint.textContent, /Запись заблокирована/);
    assert.equal(app.eval('savePapers([])'), false);
    assert.equal(app.raw(), raw);
    assert.equal(app.writes.length, 0);
  };

  test('T01: legacy defaults in memory, no writes, existing fields and quote IDs unchanged', () => {
    const old = legacy(); const raw = JSON.stringify([old]); const app = open(raw);
    const article = app.state()[0];
    for (const key of Object.keys(old)) assert.deepEqual(article[key], old[key]);
    assert.deepEqual([article.authors, article.year, article.journal, article.keywords, article.category], ['', null, '', [], '']);
    assert.equal(app.raw(), raw); assert.equal(app.writes.length, 0);
  });
  test('extended metadata survives load, status save and simulated reload', () => {
    const article = extended(); const app = open(JSON.stringify([article]));
    assert.deepEqual(app.state(), [article]); assert.equal(app.writes.length, 0);
    assert.equal(app.eval("updatePaper('paper-A', { status: 'done' })"), true);
    assert.deepEqual(open(app.raw()).state(), [{ ...article, status: 'done' }]);
    assert.equal(app.writes[0].key, 'papers');
  });
  test('zero timestamp, empty fields and literal HTML are preserved without interpretation', () => {
    const article = { ...extended(), addedAt: 0, doi: '', authors: '', journal: '<b>Журнал</b>', keywords: [], category: '' };
    const app = open(JSON.stringify([article]));
    assert.deepEqual(app.state(), [article]);
    assert.equal(app.eval('savePapers(papers)'), true);
    assert.deepEqual(open(app.raw()).state(), [article]);
  });
  test('saving another article preserves all original fields, unknown fields and ordering', () => {
    const a = extended(); const b = { ...legacy(), id: 'paper-B', quotes: [], title: 'B' };
    const app = open(JSON.stringify([a, b]));
    assert.equal(app.eval("updatePaper('paper-B', { conclusions: 'Другой вывод' })"), true);
    assert.deepEqual(JSON.parse(app.raw())[0], a);
    assert.deepEqual(app.state().map((p) => p.id), ['paper-A', 'paper-B']);
  });
  test('pre-status / pre-notes article is readable, minimal legacy gets safe defaults', () => {
    const app = open(JSON.stringify([{ title: 'Старая статья' }])); const p = app.state()[0];
    assert.equal(p.status, 'toread'); assert.equal(p.doi, ''); assert.equal(p.conclusions, '');
    assert.deepEqual(p.quotes, []); assert.equal(typeof p.id, 'string'); assert.ok(Number.isFinite(p.addedAt));
    assert.equal(app.writes.length, 0);
    assert.equal(app.eval('savePapers(papers)'), true);
    assert.deepEqual(open(app.raw()).state(), app.state());
  });
  test('missing quote ID assigned once in memory and retained after explicit save/reload', () => {
    const p = legacy(); delete p.quotes[0].id; const app = open(JSON.stringify([p]));
    const id = app.state()[0].quotes[0].id; assert.ok(id);
    assert.equal(app.writes.length, 0); app.eval('savePapers(papers)');
    assert.equal(open(app.raw()).state()[0].quotes[0].id, id);
  });
  test('generated IDs avoid existing IDs and collisions even with fixed generator', () => {
    const app = open();
    const result = app.eval("newId = () => 'reserved'; JSON.stringify(preparePapers([{id:'reserved', title:'A'}, {title:'B', quotes:[{text:'Q',page:1}]}]))");
    const rows = JSON.parse(result);
    assert.equal(rows[1].id, 'reserved-1'); assert.equal(rows[1].quotes[0].id, 'reserved-2');
  });
  for (const raw of [null, '[]']) test(`empty storage ${raw}: no startup write, first article has all fields`, () => {
    const app = open(raw); assert.equal(app.writes.length, 0); app.add('Новая');
    assert.equal(app.state().length, 1); assert.equal(app.state()[0].year, null);
    assert.deepEqual(app.state()[0].keywords, []); assert.equal(app.state()[0].doi, '');
    assert.deepEqual(open(app.raw()).state(), app.state());
  });
  for (const year of [null, 1000, 2015, 9999]) test(`stored year ${year} accepted without current-clock dependency`, () => {
    const app = open(JSON.stringify([{ ...extended(), year }]));
    assert.equal(app.eval('storageReadFailed'), false); assert.equal(app.state()[0].year, year);
  });
  for (const raw of ['{broken-json', '{}', 'null', '42', '"text"']) {
    test(`T18: invalid top level ${raw} blocks all writes`, () => blocked(raw));
  }
  test('read exception with writable storage blocks replacement', () => blocked(JSON.stringify([legacy()]), { read: true }));

  const invalid = [
    ['null article', null], ['array article', []], ['missing title', {}], ['blank title', { title: ' ' }],
    ...['authors', 'journal', 'category', 'doi', 'conclusions'].map((field) => [field, { ...legacy(), [field]: null }]),
    ...['2015', 999, 10000, 2015.5, {}].map((year) => [`year ${JSON.stringify(year)}`, { ...legacy(), year }]),
    ...['word', null, [12], [{}]].map((keywords) => [`keywords ${JSON.stringify(keywords)}`, { ...legacy(), keywords }]),
    ['null quotes', { ...legacy(), quotes: null }], ['bad quote', { ...legacy(), quotes: [null] }],
    ['blank quote', { ...legacy(), quotes: [{ id: 'q', text: ' ', page: 1 }] }],
    ['zero page', { ...legacy(), quotes: [{ id: 'q', text: 'Q', page: 0 }] }],
    ['fractional page', { ...legacy(), quotes: [{ id: 'q', text: 'Q', page: 1.5 }] }],
    ['string page', { ...legacy(), quotes: [{ id: 'q', text: 'Q', page: '12' }] }],
    ['empty ID', { ...legacy(), id: '' }], ['numeric ID', { ...legacy(), id: 42 }],
    ['null date', { ...legacy(), addedAt: null }], ['unusable date', { ...legacy(), addedAt: 1e20 }],
    ['unknown status', { ...legacy(), status: 'other' }], ['prototype status', { ...legacy(), status: 'toString' }],
    ['array status', { ...legacy(), status: ['reading'] }],
  ];
  for (const [name, entry] of invalid) test(`invalid ${name}: entire source retained`, () => {
    blocked(JSON.stringify([{ ...legacy(), id: 'valid', quotes: [] }, entry]));
  });
  for (const [name, rows] of [
    ['paper', [legacy(), { ...legacy(), quotes: [] }]],
    ['quote', [{ ...legacy(), quotes: [{ id: 'q', text: 'A', page: 1 }, { id: 'q', text: 'B', page: 2 }] }]],
    ['quote across articles', [legacy(), { ...legacy(), id: 'B' }]],
    ['paper/quote', [{ ...legacy(), quotes: [{ id: 'paper-A', text: 'A', page: 1 }] }]],
  ]) test(`T18: duplicate ${name} identifiers block writes`, () => blocked(JSON.stringify(rows)));

  test('write denial: state, raw storage and form input retained; retry succeeds', () => {
    const raw = JSON.stringify([extended()]); const faults = { write: true }; const app = open(raw, faults);
    const previous = app.state(); app.add('Черновик', '10.1234/draft');
    assert.equal(app.raw(), raw); assert.deepEqual(app.state(), previous); assert.equal(app.writes.length, 0);
    assert.equal(app.elements.title.value, 'Черновик'); assert.match(app.elements.hint.textContent, /Не удалось сохранить/);
    faults.write = false; app.elements['paper-form'].fire('submit');
    assert.equal(app.state().length, 2); assert.equal(app.elements.title.value, '');
    assert.deepEqual(app.state()[1], previous[0]);
  });
  test('invalid save candidate cannot overwrite valid data or change its state', () => {
    const app = open(JSON.stringify([extended()])); const raw = app.raw(); const before = app.state();
    assert.equal(app.eval("updatePaper('paper-A', { keywords: 42 })"), false);
    assert.equal(app.raw(), raw); assert.deepEqual(app.state(), before); assert.equal(app.writes.length, 0);
  });
  test('non-JSON numeric values rejected before writing', () => {
    const app = open(JSON.stringify([extended()])); const before = app.raw();
    for (const changes of ['{year: NaN}', '{year: Infinity}', '{addedAt: NaN}', '{addedAt: Infinity}', '{authors: undefined}']) {
      assert.equal(app.eval(`updatePaper('paper-A', ${changes})`), false);
      assert.equal(app.raw(), before); assert.deepEqual(app.state(), [extended()]);
    }
    assert.equal(app.writes.length, 0);
  });
  test('serialization failure leaves data untouched', () => {
    const app = open(JSON.stringify([extended()])); const before = app.raw();
    assert.equal(app.eval("const cycle = {}; cycle.self = cycle; updatePaper('paper-A', { extra: cycle })"), false);
    assert.equal(app.raw(), before); assert.deepEqual(app.state(), [extended()]);
  });
  test('legacy UI regression: DOI, counters, statuses, delete cancellation and confirmation', () => {
    const app = open(); app.add('A', 'https://doi.org/10.1038/nature14539');
    app.add('B', 'doi:10.1126/science.1225829'); app.add('C');
    app.add('Duplicate', '10.1038/NATURE14539'); assert.equal(app.state().length, 3);
    app.add('Bad', '12345'); assert.equal(app.state().length, 3);
    app.add(' ', ''); assert.equal(app.state().length, 3);
    assert.match(app.elements.counter.textContent, /Всего: 3/);
    const card = app.elements.list.children[2]; const select = card.querySelector('select');
    select.value = 'done'; app.elements.list.fire('change', select);
    assert.equal(app.state()[2].status, 'done'); assert.equal(card.dataset.status, 'done');
    const button = card.querySelector('.btn-delete[data-id]');
    app.faults.cancel = true; app.elements.list.fire('click', button); assert.equal(app.state().length, 3);
    app.faults.cancel = false; app.elements.list.fire('click', button); assert.equal(app.state().length, 2);
    assert.equal(open(app.raw()).state().length, 2);
  });
  test('notes UI regression: save, failed save, add/remove quote, search and TXT', () => {
    const app = open(JSON.stringify([extended()])); const card = app.elements.list.children[0];
    const notes = card.querySelector('.notes-form'); const text = notes.querySelector('textarea');
    text.value = 'Обновлённый вывод'; notes.fire('submit');
    assert.equal(app.state()[0].conclusions, text.value);
    app.faults.write = true; text.value = 'Несохранённый вывод'; notes.fire('submit');
    assert.equal(text.value, 'Несохранённый вывод'); assert.equal(app.state()[0].conclusions, 'Обновлённый вывод');
    app.faults.write = false;
    const quoteForm = card.querySelector('.quote-form'); const quoteText = quoteForm.querySelector('textarea');
    const page = quoteForm.querySelector('input'); quoteText.value = 'Вторая цитата'; page.value = '0'; quoteForm.fire('submit');
    assert.equal(app.state()[0].quotes.length, 1);
    page.value = '25'; quoteForm.fire('submit'); assert.equal(app.state()[0].quotes.length, 2);
    assert.equal(app.state()[0].quotes[0].id, 'quote-A');
    app.elements['record-search'].value = 'ПРИМЕРАХ'; app.elements['record-search'].fire('input');
    assert.equal(card.hidden, false); assert.match(app.elements['search-result'].textContent, /1 из 1/);
    app.elements['download-records'].fire('click');
    assert.match(app.blobs[0], /Страница 12/); assert.match(app.blobs[0], /Обновлённый вывод/);
    assert.doesNotMatch(app.blobs[0], /Несохранённый вывод/);
    card.querySelector('.quote-list').children[1].querySelector('button').fire('click');
    assert.equal(app.state()[0].quotes.length, 1);
    assert.deepEqual(open(app.raw()).state(), app.state());
  });

  return { passed: results.filter((r) => r.passed).length, total: results.length, results };
}

module.exports = run;
module.exports.helpers = { open, legacy, extended };
if (require.main === module) {
  const report = run(); console.log(JSON.stringify(report, null, 2));
  if (report.passed !== report.total) process.exitCode = 1;
}
