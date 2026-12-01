'use strict';

// Запуск: node tests/library-sorting.test.js. Без зависимостей и реального localStorage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, extended } = require('./model-data.test.js').helpers;
const modes = ['added-desc', 'added-asc', 'title-asc', 'title-desc', 'year-desc', 'year-asc'];
function fixture() {
  return [
    { ...extended(), addedAt: 1000 },
    { ...extended(), id: 'paper-B', title: 'CRISPR-Cas9', doi: '10.1126/science.1225829', addedAt: 2000,
      authors: 'Martin Jinek', year: 2012, journal: 'Science', keywords: ['геном'], category: 'Биология',
      status: 'done', conclusions: 'Нужно больше данных', quotes: [] },
    { ...extended(), id: 'paper-C', title: 'Quantum supremacy', doi: '10.1038/s41586-019-1666-5', addedAt: 3000,
      year: 2019, journal: 'Nature', category: 'Физика', status: 'toread', conclusions: '', quotes: [] },
    { id: 'paper-D', title: 'Обзор методов', doi: '', addedAt: 4000, status: 'toread' },
  ];
}
function library(rows = fixture(), faults = {}) { return open(JSON.stringify(rows), faults); }
function sort(app, mode) { app.elements['library-sort'].value = mode; app.elements['library-sort'].fire('change'); }
function visible(app) { return app.elements.list.children.filter((item) => !item.hidden).map((item) => item.dataset.id); }
function card(app, id = 'paper-A') { return app.elements.list.children.find((item) => item.dataset.id === id); }
function search(app, value, field = 'library-search') { app.elements[field].value = value; app.elements[field].fire('input'); }
function filter(app, field, value) { app.elements['filter-' + field].value = value; app.elements['filter-' + field].fire('change'); }
function reset(app) { app.elements['reset-library-filters'].fire('click'); }
function edit(app, id = 'paper-A') {
  app.elements['nav-library'].fire('click');
  card(app, id).querySelector('.paper-actions').children.find((item) => item.textContent === 'Редактировать').fire('click');
  return app.eval('editor');
}
function submit(ed) { ed.host.querySelector('form').fire('submit'); }
function simple(id, title, addedAt, year = null) { return { id, title, addedAt, year }; }

function run() {
  const results = [];
  const test = (name, action) => {
    try { action(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.stack }); }
  };
  const expected = {
    'added-desc': ['paper-D', 'paper-C', 'paper-B', 'paper-A'],
    'added-asc': ['paper-A', 'paper-B', 'paper-C', 'paper-D'],
    'title-asc': ['paper-D', 'paper-B', 'paper-A', 'paper-C'],
    'title-desc': ['paper-C', 'paper-A', 'paper-B', 'paper-D'],
    'year-desc': ['paper-C', 'paper-A', 'paper-B', 'paper-D'],
    'year-asc': ['paper-B', 'paper-A', 'paper-C', 'paper-D'],
  };
  for (const mode of modes) test(`T11: ${mode} sorts view only, keeps records and counters`, () => {
    const app = library(); const before = app.raw(); const beforeState = app.state(); const counters = app.elements.counter.textContent;
    sort(app, mode); assert.deepEqual(visible(app), expected[mode]);
    assert.equal(app.raw(), before); assert.deepEqual(app.state(), beforeState); assert.equal(app.writes.length, 0);
    assert.equal(app.elements.counter.textContent, counters); assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 4 из 4');
  });
  test('default date order applies on initial load even for storage in different order', () => {
    const app = library(); assert.equal(app.elements['library-sort'].value, 'added-desc');
    assert.deepEqual(visible(app), expected['added-desc']); assert.equal(app.writes.length, 0);
    assert.deepEqual(app.state().map((p) => p.id), ['paper-A', 'paper-B', 'paper-C', 'paper-D']);
  });
  for (const mode of ['title-asc', 'title-desc']) test(`T12: same Latin title ignores case and ties by date/storage in ${mode}`, () => {
    const app = library([simple('old', 'Alpha', 1000), simple('new', 'ALPHA', 2000), simple('same', 'alpha', 2000)]);
    sort(app, mode); assert.deepEqual(visible(app), ['new', 'same', 'old']);
  });
  for (const mode of ['title-asc', 'title-desc']) test(`T12: same Cyrillic title ignores case in ${mode}`, () => {
    const app = library([simple('old', 'Статья', 1000), simple('new', 'СТАТЬЯ', 2000), simple('same', 'статья', 2000)]);
    sort(app, mode); assert.deepEqual(visible(app), ['new', 'same', 'old']);
  });
  for (const mode of ['year-desc', 'year-asc']) test(`T12: equal numeric years and missing years tie by date/storage in ${mode}`, () => {
    const rows = [simple('old', 'A', 1000, 2015), simple('new', 'B', 2000, 2015), simple('same', 'C', 2000, 2015),
      simple('missing-old', 'D', 3000), simple('missing-new', 'E', 4000), simple('missing-same', 'F', 4000)];
    const app = library(rows); sort(app, mode);
    assert.deepEqual(visible(app), ['new', 'same', 'old', 'missing-new', 'missing-same', 'missing-old']);
  });
  for (const mode of ['added-desc', 'added-asc']) test(`T12: equal dates keep storage order in ${mode}`, () => {
    const app = library([simple('z', 'Z', 1000), simple('a', 'A', 1000), simple('b', 'B', 1000)]);
    sort(app, mode); assert.deepEqual(visible(app), ['z', 'a', 'b']);
  });
  test('numeric year boundaries and missing year stay correct in both directions', () => {
    const app = library([simple('early', 'A', 1, 1000), simple('late', 'B', 2, 9999), simple('empty', 'C', 3)]);
    sort(app, 'year-desc'); assert.deepEqual(visible(app), ['late', 'early', 'empty']);
    sort(app, 'year-asc'); assert.deepEqual(visible(app), ['early', 'late', 'empty']);
  });
  test('empty library accepts all modes and reset without storage writes', () => {
    const app = open(); for (const mode of modes) { sort(app, mode); assert.deepEqual(visible(app), []); }
    reset(app); assert.equal(app.elements['library-sort'].value, 'added-desc');
    assert.equal(app.elements.empty.hidden, false); assert.equal(app.elements['no-results'].hidden, true); assert.equal(app.writes.length, 0);
  });
  test('all-missing legacy years sort by date with stable ties', () => {
    const app = library([simple('a', 'A', 1000), simple('b', 'B', 2000), simple('c', 'C', 2000)]);
    for (const mode of ['year-desc', 'year-asc']) { sort(app, mode); assert.deepEqual(visible(app), ['b', 'c', 'a']); }
  });
  test('T10: searches + all filters applied before sorting, zero results and reset', () => {
    const rows = fixture(); rows[2].status = 'reading'; rows[2].year = 2015; rows[2].category = 'ИИ'; rows[2].conclusions = 'Нейросети';
    const app = library(rows); search(app, 'Nature'); search(app, 'нейросети', 'record-search');
    filter(app, 'status', 'reading'); filter(app, 'year', '2015'); filter(app, 'category', 'category:ии');
    sort(app, 'title-desc'); assert.deepEqual(visible(app), ['paper-C', 'paper-A']);
    sort(app, 'title-asc'); assert.deepEqual(visible(app), ['paper-A', 'paper-C']);
    filter(app, 'status', 'done'); assert.deepEqual(visible(app), []); assert.equal(app.elements['no-results'].hidden, false);
    reset(app); assert.deepEqual(visible(app), expected['added-desc']); assert.equal(app.elements['library-sort'].value, 'added-desc');
    assert.equal(app.writes.length, 0);
  });
  test('T10 exact specification example: Nature/toread/2019/physics then year 2015', () => {
    const app = library(); search(app, 'Nature'); filter(app, 'status', 'toread');
    filter(app, 'year', '2019'); filter(app, 'category', 'category:физика'); sort(app, 'year-desc');
    assert.deepEqual(visible(app), ['paper-C']); assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 1 из 4');
    const counters = app.elements.counter.textContent; filter(app, 'year', '2015'); assert.deepEqual(visible(app), []);
    assert.equal(app.elements.counter.textContent, counters); assert.equal(app.writes.length, 0);
  });
  test('T15: own/other conclusions and quote/page drafts stay in same nodes through all modes', () => {
    const app = library(); const a = card(app); const b = card(app, 'paper-B');
    const noteA = a.querySelector('.notes-form').querySelector('textarea'); const noteB = b.querySelector('.notes-form').querySelector('textarea');
    const quote = a.querySelector('.quote-form').querySelector('textarea'); const page = a.querySelector('.quote-form').querySelector('input');
    a.querySelector('.paper-notes').open = true; noteA.value = 'Черновик A'; noteB.value = 'Черновик B';
    quote.value = 'Черновик цитаты'; page.value = '99';
    for (const mode of modes) sort(app, mode);
    search(app, 'Science'); filter(app, 'year', '2012'); reset(app);
    assert.equal(card(app), a); assert.equal(a.querySelector('.notes-form').querySelector('textarea'), noteA);
    assert.equal(noteA.value, 'Черновик A'); assert.equal(noteB.value, 'Черновик B'); assert.equal(quote.value, 'Черновик цитаты'); assert.equal(page.value, '99');
    assert.equal(a.querySelector('.paper-notes').open, true); assert.equal(app.writes.length, 0);
  });
  test('focus and selection restored when a focused card is moved', () => {
    const app = library(); const note = card(app).querySelector('.notes-form').querySelector('textarea');
    note.value = 'Несохранённый вывод'; note.focus(); note.setSelectionRange(2, 9, 'backward');
    sort(app, 'added-asc');
    assert.equal(app.eval('document.activeElement'), note); assert.equal(note.selectionStart, 2); assert.equal(note.selectionEnd, 9);
    assert.equal(note.selectionDirection, 'backward'); assert.equal(note.value, 'Несохранённый вывод'); assert.equal(app.writes.length, 0);
  });
  test('dirty editor sorting change: refusal preserves editor/mode/order, approval discards only bibliography', () => {
    const app = library(); const ed = edit(app); ed.fields.title.value = 'Библиографический черновик';
    const note = card(app).querySelector('.notes-form').querySelector('textarea'); note.value = 'Черновик вывода';
    app.faults.cancel = true; sort(app, 'title-asc');
    assert.equal(app.elements['library-sort'].value, 'added-desc'); assert.equal(app.eval('editor'), ed);
    assert.equal(ed.fields.title.value, 'Библиографический черновик'); assert.deepEqual(visible(app), expected['added-desc']);
    app.faults.cancel = false; sort(app, 'title-asc');
    assert.equal(app.eval('editor'), null); assert.deepEqual(visible(app), expected['title-asc']); assert.equal(note.value, 'Черновик вывода');
    assert.equal(app.confirmations.length, 2); assert.equal(app.writes.length, 0);
  });
  test('nondefault sort only is reset, with refusal/confirmation and correct accepted default', () => {
    const app = library(); sort(app, 'title-asc'); const ed = edit(app); ed.fields.journal.value = 'Черновик';
    app.faults.cancel = true; reset(app); assert.equal(app.elements['library-sort'].value, 'title-asc'); assert.equal(app.eval('editor'), ed);
    app.faults.cancel = false; reset(app); assert.equal(app.elements['library-sort'].value, 'added-desc'); assert.equal(app.eval('editor'), null);
    assert.deepEqual(visible(app), expected['added-desc']);
    const next = edit(app); next.fields.title.value = 'Другой черновик'; app.faults.cancel = true; sort(app, 'year-asc');
    assert.equal(app.elements['library-sort'].value, 'added-desc'); assert.equal(app.eval('editor'), next); assert.equal(app.writes.length, 0);
  });
  test('reset clears five conditions and sort atomically; refusal keeps all six', () => {
    const app = library(); search(app, 'Nature'); search(app, 'нейросети', 'record-search');
    filter(app, 'status', 'reading'); filter(app, 'year', '2015'); filter(app, 'category', 'category:ии'); sort(app, 'year-asc');
    const ids = ['library-search', 'record-search', 'filter-status', 'filter-year', 'filter-category', 'library-sort'];
    const before = ids.map((id) => app.elements[id].value); const ed = edit(app); ed.fields.title.value = 'Черновик';
    app.faults.cancel = true; reset(app); assert.deepEqual(ids.map((id) => app.elements[id].value), before);
    app.faults.cancel = false; reset(app); assert.deepEqual(ids.map((id) => app.elements[id].value), ['', '', '', '', '', 'added-desc']);
    assert.deepEqual(visible(app), expected['added-desc']); assert.equal(app.confirmations.length, 2);
  });
  test('clean editor closes on sorting without a discard prompt', () => {
    const app = library(); edit(app); sort(app, 'year-asc'); assert.equal(app.eval('editor'), null); assert.equal(app.confirmations.length, 0);
  });
  test('refused sort change restores previous nondefault mode and all other conditions', () => {
    const app = library(); sort(app, 'title-asc'); search(app, 'Nature'); filter(app, 'year', '2015');
    const ed = edit(app); ed.fields.title.value = 'Черновик'; app.faults.cancel = true; sort(app, 'year-desc');
    assert.equal(app.elements['library-sort'].value, 'title-asc'); assert.equal(app.elements['library-search'].value, 'Nature');
    assert.equal(app.elements['filter-year'].value, '2015'); assert.equal(app.eval('editor'), ed); assert.equal(app.writes.length, 0);
  });
  test('selecting same sorting mode does not discard dirty bibliography', () => {
    const app = library(); const ed = edit(app); ed.fields.title.value = 'Черновик'; sort(app, 'added-desc');
    assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.title.value, 'Черновик'); assert.equal(app.confirmations.length, 0);
  });
  test('T16: TXT always storage order, all notes and no drafts despite filters and reverse display', () => {
    const app = library(); const before = app.raw(); sort(app, 'added-desc');
    card(app).querySelector('.notes-form').querySelector('textarea').value = 'Не экспортировать';
    search(app, 'Deep'); search(app, 'нейросети', 'record-search'); filter(app, 'status', 'reading');
    filter(app, 'year', '2015'); filter(app, 'category', 'category:ии'); sort(app, 'title-desc');
    app.elements['download-records'].fire('click'); const txt = app.blobs[0];
    assert.match(txt, /Deep learning/); assert.match(txt, /CRISPR-Cas9/); assert.match(txt, /Страница 12/);
    assert.ok(txt.indexOf('Deep learning') < txt.indexOf('CRISPR-Cas9')); assert.doesNotMatch(txt, /Не экспортировать/);
    assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
  });
  test('edit name/year resorts card but retains IDs/date/status/notes/unknown fields and drafts', () => {
    const app = library(); sort(app, 'title-asc'); const original = app.state()[0]; const item = card(app);
    const note = item.querySelector('.notes-form').querySelector('textarea'); note.value = 'Черновик';
    const ed = edit(app); ed.fields.title.value = 'Zebra'; ed.fields.year.value = '2020'; submit(ed);
    assert.equal(visible(app).at(-1), 'paper-A'); assert.equal(card(app), item); assert.equal(note.value, 'Черновик');
    assert.deepEqual(app.state()[0], { ...original, title: 'Zebra', year: 2020 });
    sort(app, 'year-desc'); assert.equal(visible(app)[0], 'paper-A');
    assert.deepEqual(JSON.parse(app.raw()).map((p) => p.id), ['paper-A', 'paper-B', 'paper-C', 'paper-D']);
  });
  test('cancel editing under sorting leaves persisted values and visual position unchanged', () => {
    const app = library(); sort(app, 'title-asc'); const before = app.raw(); const ed = edit(app); ed.fields.title.value = 'Zebra';
    ed.host.querySelector('.edit-actions').children[1].fire('click');
    assert.equal(app.raw(), before); assert.deepEqual(visible(app), expected['title-asc']); assert.equal(app.writes.length, 0);
  });
  test('add under alphabetical sorting goes to correct position and keeps old drafts', () => {
    const app = library(); sort(app, 'title-asc'); const note = card(app).querySelector('.notes-form').querySelector('textarea'); note.value = 'Черновик';
    app.add('Beta'); const id = app.state()[0].id;
    assert.deepEqual(visible(app), ['paper-D', id, 'paper-B', 'paper-A', 'paper-C']); assert.equal(note.value, 'Черновик');
    assert.equal(app.elements['library-sort'].value, 'title-asc');
    assert.equal(JSON.parse(app.raw())[0].id, id);
  });
  test('deleting in sorted view focuses next visible row, not storage index', () => {
    const app = library(); sort(app, 'title-asc'); const button = card(app, 'paper-B').querySelector('.btn-delete[data-id]');
    app.elements.list.fire('click', button); assert.deepEqual(visible(app), ['paper-D', 'paper-A', 'paper-C']);
    assert.equal(app.eval('document.activeElement'), card(app).querySelector('.btn-delete[data-id]'));
    assert.equal(app.elements['library-sort'].value, 'title-asc');
  });
  test('denied write: sort/reset are read-only; failed edit retains current view and input', () => {
    const app = library(fixture(), { write: true }); const before = app.raw(); sort(app, 'title-asc');
    const ed = edit(app); ed.fields.title.value = 'Zebra'; submit(ed);
    assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.title.value, 'Zebra'); assert.equal(app.raw(), before);
    assert.deepEqual(visible(app), expected['title-asc']); reset(app); assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
  });
  test('read failure remains protected under sorting/reset', () => {
    const app = open('{broken-json'); for (const mode of modes) sort(app, mode); reset(app);
    assert.match(app.elements.hint.textContent, /Запись заблокирована/); assert.equal(app.raw(), '{broken-json'); assert.equal(app.writes.length, 0);
  });
  test('T21: model reload resets all conditions and keeps stored values and IDs', () => {
    const app = library(); const before = app.raw(); sort(app, 'year-asc'); search(app, 'Nature'); filter(app, 'year', '2015');
    const reloaded = open(app.raw(), { initialValues: { 'library-sort': 'title-asc', 'library-search': 'Deep', 'filter-year': '2015' } });
    assert.equal(reloaded.elements['library-sort'].value, 'added-desc'); assert.equal(reloaded.elements['library-search'].value, '');
    assert.equal(reloaded.elements['filter-year'].value, ''); assert.deepEqual(visible(reloaded), expected['added-desc']);
    assert.equal(reloaded.raw(), before); assert.equal(reloaded.writes.length, 0);
  });
  test('HTML offers exactly six labelled sorting modes and keyboard-accessible native select', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    assert.match(html, /for="library-sort"/); const select = html.match(/<select id="library-sort"[\s\S]*?<\/select>/)[0];
    assert.deepEqual([...select.matchAll(/<option value="([^"]+)"/g)].map((match) => match[1]), modes);
    assert.match(select, /aria-describedby="search-result"/);
  });
  return { passed: results.filter((r) => r.passed).length, total: results.length, results };
}

module.exports = run;
if (require.main === module) {
  const report = run(); console.log(JSON.stringify(report, null, 2));
  if (report.passed !== report.total) process.exitCode = 1;
}
