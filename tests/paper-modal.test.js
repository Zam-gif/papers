'use strict';
// Изолированные данные и модель DOM. Нативные Tab/inert и геометрия требуют Chrome.
// Запуск: node tests/paper-modal.test.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, extended } = require('./model-data.test.js').helpers;
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
function fixture() { return [extended(), { ...extended(), id: 'B', title: 'CRISPR', doi: '10.1234/crispr', status: 'done', year: 2012, quotes: [], conclusions: 'Данные B', addedAt: 1795500000001 }]; }
function app(faults = {}, records = fixture()) { return open(JSON.stringify(records), faults); }
function modal(a) { return a.elements['paper-modal']; }
function add(a) { a.elements['add-paper-shortcut'].focus(); a.elements['add-paper-shortcut'].fire('click'); }
function card(a, id = 'paper-A') { return a.eval(`paperCard(${JSON.stringify(id)})`); }
function edit(a, view = 'cards', mobile = false, id = 'paper-A') {
  a.elements['nav-library'].fire('click'); a.elements[`view-${view}`].fire('click');
  const button = view === 'cards' ? card(a, id).querySelector('.paper-actions').children.find(n => n.textContent === 'Редактировать')
    : a.eval(`${mobile ? 'mobileRows' : 'tableRows'}.get(${JSON.stringify(id)}).actions.edit`);
  button.focus(); button.fire('click'); return { ed: a.eval('editor'), button };
}
function save(a) { return a.elements['paper-form'].fire('submit'); }
function field(a, name, value) { a.elements[name].value = value; a.elements[name].fire(name === 'paper-status' ? 'change' : 'input'); }
function outside(a) {
  const d = modal(a); d.fire('pointerdown', d, { clientX: 900, clientY: 50 }); d.fire('click', d, { clientX: 900, clientY: 50 });
}
function close(a, method) {
  if (method === 'escape') return modal(a).fire('cancel');
  if (method === 'outside') return outside(a);
  a.elements[`paper-modal-${method}`].fire('click');
}
function all(node) { return [node, ...node.children.flatMap(all)]; }
function condition(a, id, value) { a.elements[id].value = value; a.elements[id].fire(id.includes('search') ? 'input' : 'change'); }
function unload(a) { return a.eval("(() => { const e = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } }; window.listeners.beforeunload.forEach(fn => fn(e)); return e; })()"); }
function run() {
  const results = []; const test = (name, fn) => { try { fn(); results.push({ name, passed: true }); } catch (e) { results.push({ name, passed: false, error: e.stack }); } };
  test('one native dialog and one bibliography form live outside Library, initially closed', () => {
    const a = app(); const nodes = all(a.eval('document.body'));
    assert.equal(nodes.filter(n => n.tagName === 'dialog').length, 1);
    assert.equal(a.elements['paper-form'].closest('dialog'), modal(a)); assert.equal(a.elements['paper-form'].closest('.app-view'), undefined);
    assert.equal(Boolean(modal(a).open), false); assert.equal(a.writes.length, 0);
    assert.equal(modal(a).attributes['aria-labelledby'], 'paper-modal-heading'); assert.equal(modal(a).attributes['aria-describedby'], 'paper-modal-description');
    assert.equal(a.elements['paper-modal-close'].attributes['aria-label'], 'Закрыть окно');
  });
  for (const section of ['dashboard', 'library']) test(`Add opens from ${section} without changing section or conditions`, () => {
    const a = app(); a.elements[`nav-${section}`].fire('click'); condition(a, 'library-search', 'Deep'); condition(a, 'library-sort', 'year-asc');
    add(a); assert.equal(modal(a).open, true); assert.equal(a.eval('activeSection'), section);
    assert.equal(a.elements['paper-modal-heading'].textContent, 'Добавить статью'); assert.equal(a.eval('document.activeElement'), a.elements.title);
    assert.equal(a.elements['library-search'].value, 'Deep'); assert.equal(a.elements['library-sort'].value, 'year-asc');
    assert.equal(a.elements['paper-status'].value, 'toread'); assert.equal(a.writes.length, 0);
  });
  test('only title required; eight fields use one form and only one submit button', () => {
    const a = app(); add(a); assert.equal(a.elements.title.required, true);
    for (const name of ['doi', 'authors', 'year', 'journal', 'keywords', 'category', 'paper-status']) assert.notEqual(a.elements[name].required, true);
    assert.equal(all(a.elements['paper-form']).filter(n => n.tagName === 'button' && n.attributes.type === 'submit').length, 1);
    assert.equal(a.elements['paper-modal-cancel'].attributes.type, 'button'); assert.equal(a.elements['paper-modal-close'].attributes.type, 'button');
  });
  for (const status of ['toread', 'reading', 'done']) test(`add complete paper with status ${status}, normalized DOI and keywords`, () => {
    const a = app(); add(a);
    for (const [key, value] of Object.entries({ title: ' Новая статья ', doi: 'https://doi.org/10.1234/new', authors: ' Автор ', year: '2020', journal: ' Журнал ', keywords: 'анализ, АНАЛИЗ, модели', category: ' Физика ', 'paper-status': status })) field(a, key, value);
    save(a); const saved = a.state()[0];
    assert.equal(saved.title, 'Новая статья'); assert.equal(saved.doi, '10.1234/new'); assert.equal(saved.authors, 'Автор'); assert.equal(saved.year, 2020);
    assert.equal(saved.journal, 'Журнал'); assert.deepEqual(saved.keywords, ['анализ', 'модели']); assert.equal(saved.category, 'Физика'); assert.equal(saved.status, status);
    assert.equal(modal(a).open, false); assert.equal(a.eval('document.activeElement'), a.elements['add-paper-shortcut']); assert.equal(a.writes.length, 1);
    assert.equal(a.eval('dashboardSummary(papers).total'), 3); assert.equal(a.elements.title.value, '');
  });
  test('add title only creates same compatible record and reopens clean with default status', () => {
    const a = app(); add(a); field(a, 'title', 'Минимальная'); save(a); const p = a.state()[0];
    assert.equal(p.year, null); assert.equal(p.doi, ''); assert.deepEqual(p.keywords, []); assert.deepEqual(p.quotes, []); assert.equal(p.status, 'toread');
    add(a); assert.equal(a.elements.title.value, ''); assert.equal(a.elements['paper-status'].value, 'toread'); assert.equal(a.eval('modalIsDirty()'), false);
  });
  for (const [view, mobile] of [['cards', false], ['table', false], ['table', true]]) test(`edit ${view}/${mobile} reuses exact fields and preserves IDs/records/unknown properties`, () => {
    const a = app(); const before = a.state()[0]; const { ed, button } = edit(a, view, mobile);
    assert.equal(ed.fields.title, a.elements.title); assert.equal(ed.host, a.elements['paper-modal-body']); assert.equal(a.elements['paper-status'].value, 'reading');
    assert.equal(a.elements['paper-modal-heading'].textContent, 'Редактировать статью');
    assert.equal(ed.fields.keywords.value, 'нейросети, обучение'); assert.equal(ed.fields.authors.value, before.authors);
    field(a, 'journal', 'Новый журнал'); field(a, 'paper-status', 'done'); save(a);
    assert.deepEqual(a.state()[0], { ...before, journal: 'Новый журнал', status: 'done' }); assert.equal(a.eval('libraryMode'), view);
    assert.equal(modal(a).open, false); assert.equal(a.eval('document.activeElement'), button); assert.equal(a.writes.length, 1);
  });
  test('save uses fresh note/quote/status data if unchanged status field was opened earlier', () => {
    const a = app(); edit(a); const note = card(a).querySelector('.notes-form'); note.querySelector('textarea').value = 'Свежий вывод'; note.fire('submit');
    a.eval("updatePaper('paper-A', { status: 'done', quotes: [...papers[0].quotes, { id: 'new-quote', text: 'Свежая цитата', page: 17 }] })");
    field(a, 'journal', 'Новый журнал'); save(a);
    const p = a.state()[0]; assert.equal(p.status, 'done'); assert.equal(p.conclusions, 'Свежий вывод'); assert.equal(p.quotes[1].text, 'Свежая цитата'); assert.equal(p.quotes[1].page, 17);
  });
  for (const method of ['close', 'cancel', 'escape', 'outside']) test(`clean add closes via ${method}, restores focus, no prompt/write`, () => {
    const a = app(); add(a); const event = close(a, method);
    assert.equal(modal(a).open, false); assert.equal(a.confirmations.length, 0); assert.equal(a.writes.length, 0); assert.equal(a.eval('document.activeElement'), a.elements['add-paper-shortcut']);
    if (event) assert.equal(event.defaultPrevented, true);
  });
  for (const mode of ['add', 'edit']) for (const method of ['close', 'cancel', 'escape', 'outside']) test(`${mode}: refuse dirty ${method}, then agree without saving`, () => {
    const a = app({ cancel: true }); if (mode === 'add') add(a); else edit(a);
    field(a, 'title', 'Нужно сохранить'); field(a, 'authors', 'Введённый автор'); field(a, 'paper-status', 'done'); const before = a.raw(); const session = a.eval('modalSession');
    close(a, method); assert.equal(modal(a).open, true); assert.equal(a.eval('modalSession'), session);
    assert.equal(a.elements.title.value, 'Нужно сохранить'); assert.equal(a.elements.authors.value, 'Введённый автор'); assert.equal(a.elements['paper-status'].value, 'done');
    assert.equal(a.confirmations[0], 'Отменить несохранённые изменения?'); assert.equal(a.writes.length, 0);
    a.faults.cancel = false; close(a, method); assert.equal(modal(a).open, false); assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
  });
  test('backdrop only closes on complete outside gesture, not surface/scrollbar or drag from inside', () => {
    const a = app(); add(a); const d = modal(a);
    d.fire('pointerdown', a.elements.title, { clientX: 50, clientY: 50 }); d.fire('click', d, { clientX: 900, clientY: 50 }); assert.equal(d.open, true);
    d.fire('pointerdown', d, { clientX: 810, clientY: 40 }); d.fire('click', d, { clientX: 810, clientY: 40 }); assert.equal(d.open, true);
    d.fire('pointerdown', d, { clientX: 900, clientY: 50 }); d.fire('click', a.elements.title, { clientX: 40, clientY: 50 }); assert.equal(d.open, true);
    outside(a); assert.equal(d.open, false);
  });
  for (const [name, value] of [['title', ''], ['doi', '12345'], ['doi', '10.1234/crispr'], ['year', '999'], ['year', '2015.5'], ['year', 'abc']]) test(`invalid ${name} ${value} keeps modal/input, focuses field, no writes`, () => {
    const a = app(); edit(a); field(a, name, value); const before = a.raw(); save(a);
    assert.equal(modal(a).open, true); assert.equal(a.elements[name].value, value); assert.equal(a.elements[name].attributes['aria-invalid'], 'true');
    assert.equal(a.eval('document.activeElement'), a.elements[name]); assert.ok(a.elements[name + '-error'].textContent); assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
  });
  test('own DOI allowed; duplicate DOI rejected even if other paper filtered out', () => {
    const a = app(); condition(a, 'library-search', 'Deep'); edit(a); field(a, 'doi', 'doi:10.1234/crispr'); save(a);
    assert.equal(modal(a).open, true); assert.match(a.elements['doi-error'].textContent, /уже есть/);
    field(a, 'doi', 'https://doi.org/10.1038/nature14539'); save(a); assert.equal(modal(a).open, false); assert.equal(a.writes.length, 1);
  });
  test('bad status is rejected and its validation state clears after correction/reopen', () => {
    const a = app(); add(a); field(a, 'title', 'Проверка'); field(a, 'paper-status', 'unknown'); save(a);
    assert.equal(modal(a).open, true); assert.equal(a.elements['paper-status'].attributes['aria-invalid'], 'true');
    field(a, 'paper-status', 'reading'); assert.equal(a.elements['paper-status'].hasAttribute('aria-invalid'), false); save(a); add(a);
    assert.equal(a.elements['paper-status'].hasAttribute('aria-invalid'), false);
  });
  for (const mode of ['add', 'edit']) test(`${mode} write failure preserves all eight fields and permits retry`, () => {
    const a = app({ write: true }); if (mode === 'add') add(a); else edit(a);
    for (const [name, value] of Object.entries({ title: 'Ввод', doi: '10.1234/modal', authors: 'Автор', year: '2024', journal: 'Журнал', keywords: 'слово', category: 'Химия', 'paper-status': 'done' })) field(a, name, value);
    const before = a.raw(); const inputs = a.eval('JSON.stringify(modalValues())'); save(a);
    assert.equal(modal(a).open, true); assert.match(a.elements.hint.textContent, /Не удалось сохранить/); assert.equal(a.eval('JSON.stringify(modalValues())'), inputs);
    assert.equal(a.raw(), before); assert.equal(a.writes.length, 0); a.faults.write = false; save(a);
    assert.equal(modal(a).open, false); assert.equal(a.writes.length, 1); assert.equal(a.state().find(p => p.title === 'Ввод').status, 'done');
  });
  test('read error cannot overwrite raw data from modal', () => {
    const a = open('{broken'); add(a); field(a, 'title', 'Не потерять'); save(a);
    assert.equal(modal(a).open, true); assert.equal(a.elements.title.value, 'Не потерять'); assert.match(a.elements.hint.textContent, /Запись заблокирована/); assert.equal(a.raw(), '{broken'); assert.equal(a.writes.length, 0);
  });
  test('saved hidden new article leaves search/filter/sort/table intact and focuses search', () => {
    const a = app(); a.elements['nav-library'].fire('click'); a.elements['view-table'].fire('click');
    condition(a, 'library-search', 'Deep'); condition(a, 'filter-status', 'reading'); condition(a, 'library-sort', 'year-asc');
    add(a); field(a, 'title', 'Невидимая'); save(a);
    assert.equal(a.elements['library-search'].value, 'Deep'); assert.equal(a.elements['filter-status'].value, 'reading'); assert.equal(a.elements['library-sort'].value, 'year-asc'); assert.equal(a.eval('libraryMode'), 'table');
    assert.equal(a.eval('document.activeElement'), a.elements['library-search']); assert.match(a.elements['app-message'].textContent, /скрыта/); assert.equal(a.state().length, 3);
  });
  test('editing to hidden state returns focus to search, not inert/hidden opener', () => {
    const a = app(); condition(a, 'library-search', 'Deep'); edit(a, 'table'); field(a, 'title', 'Переименовано'); save(a);
    assert.equal(card(a).hidden, true); assert.equal(modal(a).open, false); assert.equal(a.eval('document.activeElement'), a.elements['library-search']);
  });
  test('unavailable or detached opener falls back to section heading/search', () => {
    const a = app(); add(a); a.elements['add-paper-shortcut'].getClientRects = () => []; close(a, 'cancel'); assert.equal(a.eval('document.activeElement'), a.elements['dashboard-heading']);
    const { button } = edit(a); button.remove(); close(a, 'cancel'); assert.equal(a.eval('document.activeElement'), a.elements['library-search']);
  });
  test('same add/editor reopening retains input; changing mode needs explicit discard', () => {
    const a = app({ cancel: true }); add(a); field(a, 'title', 'Добавление'); const session = a.eval('modalSession'); add(a);
    assert.equal(a.eval('modalSession'), session); assert.equal(a.elements.title.value, 'Добавление'); assert.equal(a.confirmations.length, 0);
    edit(a); assert.equal(a.eval('modalSession'), session); assert.equal(a.elements.title.value, 'Добавление');
    a.faults.cancel = false; edit(a); assert.equal(a.eval('modalSession.mode'), 'edit'); assert.equal(a.elements.title.value, 'Deep learning');
  });
  for (const outcome of ['save', 'discard']) test(`own/other note and quote drafts survive modal ${outcome}`, () => {
    const a = app(); const item = card(a); const other = card(a, 'B');
    const note = item.querySelector('.notes-form').querySelector('textarea'); const noteB = other.querySelector('.notes-form').querySelector('textarea');
    const quote = item.querySelector('.quote-form'); note.value = 'Черновик A'; noteB.value = 'Черновик B'; quote.querySelector('textarea').value = 'Черновик цитаты'; quote.querySelector('input').value = '99'; item.querySelector('.paper-notes').open = true;
    edit(a); field(a, 'journal', 'Проверка'); if (outcome === 'save') save(a); else close(a, 'escape');
    assert.equal(note.value, 'Черновик A'); assert.equal(noteB.value, 'Черновик B'); assert.equal(quote.querySelector('textarea').value, 'Черновик цитаты'); assert.equal(quote.querySelector('input').value, '99');
    assert.equal(item.querySelector('.paper-notes').open, true); assert.equal(a.state()[0].conclusions, extended().conclusions);
  });
  test('beforeunload warns for dirty modal, note or quote only', () => {
    const a = app(); assert.equal(unload(a).defaultPrevented, false); add(a); assert.equal(unload(a).defaultPrevented, false);
    field(a, 'title', 'Черновик'); assert.equal(unload(a).defaultPrevented, true); close(a, 'cancel'); assert.equal(unload(a).defaultPrevented, false);
    const note = card(a).querySelector('.notes-form').querySelector('textarea'); const saved = note.value; note.value = 'Вывод'; assert.equal(unload(a).defaultPrevented, true); note.value = saved;
    card(a).querySelector('.quote-form').querySelector('input').value = '12'; assert.equal(unload(a).defaultPrevented, true);
  });
  test('status-only edit is dirty and refusal preserves both selected and saved statuses', () => {
    const a = app({ cancel: true }); edit(a); field(a, 'paper-status', 'done');
    assert.equal(a.eval('modalIsDirty()'), true); close(a, 'escape');
    assert.equal(modal(a).open, true); assert.equal(a.elements['paper-status'].value, 'done'); assert.equal(a.state()[0].status, 'reading'); assert.equal(a.writes.length, 0);
  });
  test('clean table edit closes without prompt and restores the invoking row button', () => {
    const a = app(); const { button } = edit(a, 'table', true); close(a, 'cancel');
    assert.equal(modal(a).open, false); assert.equal(a.eval('document.activeElement'), button); assert.equal(a.confirmations.length, 0); assert.equal(a.writes.length, 0);
    assert.equal(button.attributes['aria-controls'], 'paper-modal'); assert.equal(button.attributes['aria-haspopup'], 'dialog');
    assert.equal(a.elements['library-detail-panel'].hidden, true);
  });
  test('notes export after modal editing still includes all saved records, not drafts', () => {
    const a = app(); card(a).querySelector('.notes-form').querySelector('textarea').value = 'НЕСОХРАНЁННЫЙ';
    edit(a); field(a, 'journal', 'Проверка'); save(a); condition(a, 'library-search', 'Deep'); a.elements['download-records'].fire('click');
    assert.match(a.blobs[0], /Deep learning/); assert.match(a.blobs[0], /CRISPR/); assert.match(a.blobs[0], /Страница 12/); assert.doesNotMatch(a.blobs[0], /НЕСОХРАНЁННЫЙ/);
  });
  test('CSS defines white native dialog, responsive columns, scroll, backdrop and 44px controls', () => {
    assert.match(css, /\.paper-modal\s*\{[^}]*820px[^}]*max-height: calc\(100dvh - 24px\)[^}]*background: var\(--card\)[^}]*overflow: hidden/);
    assert.match(css, /\.paper-modal::backdrop\s*\{[^}]*background:/);
    assert.match(css, /\.paper-modal-fields\s*\{[^}]*overflow-y: auto/);
    const fields = app().elements['paper-modal-fields'].className.split(' ');
    assert.ok(fields.includes('grid-cols-1') && fields.includes('min-[600px]:grid-cols-2'));
    assert.match(css, /\.paper-modal input, \.paper-modal select, \.paper-modal button\s*\{[^}]*min-width: 44px; min-height: 44px/);
  });
  return { passed: results.filter(r => r.passed).length, total: results.length, results };
}
module.exports = run;
if (require.main === module) { const r = run(); console.log(JSON.stringify(r, null, 2)); if (r.passed !== r.total) process.exitCode = 1; }
