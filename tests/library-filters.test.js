'use strict';

// Запуск: node tests/library-filters.test.js. Только искусственные данные и встроенные модули.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, extended } = require('./model-data.test.js').helpers;

function fixture() {
  return [
    extended(),
    { ...extended(), id: 'paper-B', title: 'CRISPR-Cas9', doi: '10.1126/science.1225829',
      authors: 'Martin Jinek', year: 2012, journal: 'Science', keywords: ['геном'], category: 'Биология',
      status: 'done', conclusions: 'Нужно больше данных', quotes: [], addedAt: 1795500000001 },
    { ...extended(), id: 'paper-C', title: 'Quantum supremacy', doi: '10.1038/s41586-019-1666-5',
      authors: 'Frank Arute', year: 2019, journal: 'Nature', keywords: ['квантовые вычисления'], category: 'Физика',
      status: 'toread', conclusions: '', quotes: [], addedAt: 1795500000002 },
    { id: 'paper-D', title: 'Обзор методов', doi: '', status: 'toread', addedAt: 1795500000003 },
  ];
}
function library(rows = fixture(), faults = {}) { return open(JSON.stringify(rows), faults); }
function filter(app, type, value) {
  const input = app.elements['filter-' + type];
  assert.ok(input.children.some((option) => option.value === value), `Missing ${type} option: ${value}`);
  input.value = value; input.fire('change');
}
function search(app, value, name = 'library-search') { app.elements[name].value = value; app.elements[name].fire('input'); }
function visible(app) { return app.elements.list.children.filter((item) => !item.hidden).map((item) => item.dataset.id); }
function options(app, type) { return app.elements['filter-' + type].children.map((item) => [item.value, item.textContent]); }
function card(app, id = 'paper-A') { return app.elements.list.children.find((item) => item.dataset.id === id); }
function editButton(item) { return item.querySelector('.paper-actions').children.find((child) => child.textContent === 'Редактировать'); }
function edit(app, id = 'paper-A') { app.elements['nav-library'].fire('click'); editButton(card(app, id)).fire('click'); return app.eval('editor'); }
function submit(ed) { ed.host.querySelector('form').fire('submit'); }
function reset(app) { app.elements['reset-library-filters'].fire('click'); }
function add(app, values) {
  for (const name of ['title', 'doi', 'authors', 'year', 'journal', 'keywords', 'category']) app.elements[name].value = values[name] ?? '';
  app.elements['paper-form'].fire('submit');
}
// Представление по умолчанию сортируется по дате; массив fixture остаётся A,B,C,D.
const allIds = ['paper-D', 'paper-C', 'paper-B', 'paper-A'];

function run() {
  const results = [];
  const test = (name, action) => {
    try { action(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.stack }); }
  };
  const cases = [
    ['status', '', allIds], ['status', 'toread', ['paper-D', 'paper-C']],
    ['status', 'reading', ['paper-A']], ['status', 'done', ['paper-B']],
    ['year', '', allIds], ['year', '2015', ['paper-A']], ['year', '2012', ['paper-B']],
    ['year', '2019', ['paper-C']], ['year', 'missing', ['paper-D']],
    ['category', '', allIds], ['category', 'category:ии', ['paper-A']],
    ['category', 'category:биология', ['paper-B']], ['category', 'category:физика', ['paper-C']],
    ['category', 'missing', ['paper-D']],
  ];
  for (const [type, value, expected] of cases) test(`individual ${type}=${value || 'all'} is read-only`, () => {
    const app = library(); const before = app.raw(); const state = app.state();
    const counters = app.elements.counter.textContent; filter(app, type, value);
    assert.deepEqual(visible(app), expected);
    assert.equal(app.elements['search-result'].textContent, `Найдено статей: ${expected.length} из 4`);
    assert.equal(app.elements.counter.textContent, counters); assert.equal(app.raw(), before);
    assert.deepEqual(app.state(), state); assert.equal(app.writes.length, 0);
  });
  test('all five conditions use AND; one incompatible condition produces empty result', () => {
    const app = library(); search(app, 'Nature'); search(app, 'ПРИМЕРАХ', 'record-search');
    filter(app, 'status', 'reading'); filter(app, 'year', '2015'); filter(app, 'category', 'category:ии');
    assert.deepEqual(visible(app), ['paper-A']); assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 1 из 4');
    filter(app, 'year', '2019'); assert.deepEqual(visible(app), []); assert.equal(app.elements['no-results'].hidden, false);
    assert.equal(app.elements.empty.hidden, true); assert.equal(app.writes.length, 0);
  });
  test('filter options always cover full library, years descending and categories alphabetically', () => {
    const app = library(); const yearOptions = options(app, 'year'); const categoryOptions = options(app, 'category');
    assert.deepEqual(yearOptions, [['', 'Все годы'], ['missing', 'Год не указан'], ['2019', '2019'], ['2015', '2015'], ['2012', '2012']]);
    assert.deepEqual(categoryOptions, [['', 'Все категории'], ['missing', 'Без категории'],
      ['category:биология', 'Категория: Биология'], ['category:ии', 'Категория: ИИ'], ['category:физика', 'Категория: Физика']]);
    search(app, 'невозможно'); filter(app, 'status', 'done');
    assert.deepEqual(options(app, 'year'), yearOptions); assert.deepEqual(options(app, 'category'), categoryOptions);
  });
  test('case variants of category merge using first stored spelling without changing data', () => {
    const rows = fixture(); rows[0].category = 'Ии'; rows[1].category = 'ии';
    const app = library(rows); const before = app.raw();
    assert.equal(options(app, 'category').filter(([value]) => value === 'category:ии').length, 1);
    assert.ok(options(app, 'category').some(([value, label]) => value === 'category:ии' && label === 'Категория: Ии'));
    filter(app, 'category', 'category:ии'); assert.deepEqual(visible(app), ['paper-B', 'paper-A']); assert.equal(app.raw(), before);
  });
  test('special category labels do not collide with user categories or prototype names', () => {
    const rows = fixture(); rows[0].category = 'Все категории'; rows[1].category = 'Без категории'; rows[2].category = '__proto__';
    const app = library(rows);
    filter(app, 'category', 'missing'); assert.deepEqual(visible(app), ['paper-D']);
    filter(app, 'category', 'category:без категории'); assert.deepEqual(visible(app), ['paper-B']);
    filter(app, 'category', 'category:все категории'); assert.deepEqual(visible(app), ['paper-A']);
    filter(app, 'category', 'category:__proto__'); assert.deepEqual(visible(app), ['paper-C']);
  });
  test('adding under active filters updates options from whole library and preserves selected conditions', () => {
    const app = library(); filter(app, 'status', 'done');
    add(app, { title: 'Новая статья', year: '2020', category: 'Медицина' });
    assert.ok(options(app, 'year').some(([value]) => value === '2020'));
    assert.ok(options(app, 'category').some(([value]) => value === 'category:медицина'));
    assert.equal(app.elements['filter-status'].value, 'done'); assert.deepEqual(visible(app), ['paper-B']);
    assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 1 из 5');
  });
  test('editing selected year and category retains disappeared choices and yields zero', () => {
    const app = library(); filter(app, 'year', '2015'); filter(app, 'category', 'category:ии');
    const ed = edit(app); ed.fields.year.value = '2020'; ed.fields.category.value = 'Медицина'; submit(ed);
    assert.equal(app.elements['filter-year'].value, '2015'); assert.equal(app.elements['filter-category'].value, 'category:ии');
    assert.ok(options(app, 'year').some(([value]) => value === '2015'));
    assert.ok(options(app, 'category').some(([value, text]) => value === 'category:ии' && text === 'Категория: ИИ'));
    assert.deepEqual(visible(app), []); assert.equal(app.elements['no-results'].hidden, false);
    assert.ok(app.elements['library-search'].focused);
    filter(app, 'year', '2020'); filter(app, 'category', 'category:медицина');
    assert.deepEqual(visible(app), ['paper-A']);
    assert.ok(!options(app, 'year').some(([value]) => value === '2015'));
    assert.ok(!options(app, 'category').some(([value]) => value === 'category:ии'));
  });
  test('deleting selected year/category retains stale options until reset', () => {
    const app = library(); filter(app, 'year', '2012'); filter(app, 'category', 'category:биология');
    app.elements.list.fire('click', card(app, 'paper-B').querySelector('.btn-delete[data-id]'));
    assert.equal(app.elements['filter-year'].value, '2012'); assert.equal(app.elements['filter-category'].value, 'category:биология');
    assert.deepEqual(visible(app), []); assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 0 из 3');
    assert.ok(options(app, 'year').some(([value]) => value === '2012'));
    reset(app); assert.equal(visible(app).length, 3);
    assert.ok(!options(app, 'year').some(([value]) => value === '2012'));
    assert.ok(!options(app, 'category').some(([value]) => value === 'category:биология'));
  });
  test('readding selected disappeared year/category makes them match again', () => {
    const app = library(); filter(app, 'year', '2012'); filter(app, 'category', 'category:биология');
    app.elements.list.fire('click', card(app, 'paper-B').querySelector('.btn-delete[data-id]'));
    add(app, { title: 'Возвращённая тема', year: '2012', category: 'БИОЛОГИЯ' });
    assert.equal(visible(app).length, 1); assert.equal(app.elements['filter-year'].value, '2012');
    assert.equal(app.elements['filter-category'].value, 'category:биология');
    assert.equal(options(app, 'category').filter(([value]) => value === 'category:биология').length, 1);
  });
  test('unselected old options disappear immediately after editing', () => {
    const app = library(); const ed = edit(app); ed.fields.year.value = '2020'; ed.fields.category.value = 'Медицина'; submit(ed);
    assert.ok(!options(app, 'year').some(([value]) => value === '2015'));
    assert.ok(!options(app, 'category').some(([value]) => value === 'category:ии'));
  });
  test('shared category spelling follows first remaining article after deletion', () => {
    const rows = fixture(); rows[1].category = 'ии'; const app = library(rows); filter(app, 'category', 'category:ии');
    app.elements.list.fire('click', card(app).querySelector('.btn-delete[data-id]'));
    assert.deepEqual(visible(app), ['paper-B']);
    assert.ok(options(app, 'category').some(([value, label]) => value === 'category:ии' && label === 'Категория: ии'));
  });
  test('changing status hides card under active filter and updates all-library counters', () => {
    const app = library(); filter(app, 'status', 'reading'); const item = card(app); const select = item.querySelector('select');
    select.value = 'done'; app.elements.list.fire('change', select);
    assert.deepEqual(visible(app), []); assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 0 из 4');
    assert.equal(app.elements.counter.textContent, 'Всего: 4 · Прочитать: 2 · Читаю: 0 · Прочитано: 2');
    assert.equal(app.elements['filter-status'].value, 'reading'); assert.ok(app.elements['library-search'].focused);
  });
  test('reset clears all five conditions without writes, reordering or discarding note drafts', () => {
    const app = library(); const before = app.raw(); const beforeState = app.state();
    const a = card(app); const b = card(app, 'paper-B');
    const noteA = a.querySelector('.notes-form').querySelector('textarea'); const noteB = b.querySelector('.notes-form').querySelector('textarea');
    const quote = a.querySelector('.quote-form').querySelector('textarea'); const page = a.querySelector('.quote-form').querySelector('input');
    noteA.value = 'Черновик A'; noteB.value = 'Черновик B'; quote.value = 'Черновик цитаты'; page.value = '99';
    search(app, 'Nature'); search(app, 'ПРИМЕРАХ', 'record-search');
    filter(app, 'status', 'done'); filter(app, 'year', '2019'); filter(app, 'category', 'category:физика');
    assert.deepEqual(visible(app), []); reset(app);
    for (const id of ['library-search', 'record-search', 'filter-status', 'filter-year', 'filter-category']) assert.equal(app.elements[id].value, '');
    assert.deepEqual(visible(app), allIds); assert.deepEqual(app.state(), beforeState); assert.equal(app.raw(), before);
    assert.equal(app.writes.length, 0); assert.equal(app.confirmations.length, 0); assert.ok(app.elements['library-search'].focused);
    assert.equal(a.querySelector('.notes-form').querySelector('textarea'), noteA);
    assert.equal(noteA.value, 'Черновик A'); assert.equal(noteB.value, 'Черновик B'); assert.equal(quote.value, 'Черновик цитаты'); assert.equal(page.value, '99');
  });
  for (const [type, value] of [['status', 'done'], ['year', '2019'], ['category', 'category:физика']]) {
    test(`dirty editor protects ${type} change on refusal, accepts once confirmed`, () => {
      const app = library(); const ed = edit(app); ed.fields.journal.value = 'Черновик'; app.faults.cancel = true;
      filter(app, type, value); assert.equal(app.elements['filter-' + type].value, '');
      assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.journal.value, 'Черновик'); assert.deepEqual(visible(app), allIds);
      app.faults.cancel = false; filter(app, type, value); assert.equal(app.eval('editor'), null);
      assert.equal(app.elements['filter-' + type].value, value); assert.equal(app.confirmations.length, 2); assert.equal(app.writes.length, 0);
    });
  }
  test('refused filter change restores nondefault selection and keeps both queries', () => {
    const app = library(); filter(app, 'year', '2015'); search(app, 'Deep'); search(app, 'нейросети', 'record-search');
    const ed = edit(app); ed.fields.title.value = 'Черновик'; app.faults.cancel = true; filter(app, 'year', '2012');
    assert.equal(app.elements['filter-year'].value, '2015'); assert.equal(app.elements['library-search'].value, 'Deep');
    assert.equal(app.elements['record-search'].value, 'нейросети'); assert.equal(app.eval('editor'), ed); assert.deepEqual(visible(app), ['paper-A']);
  });
  test('reset confirmation is atomic for five conditions; refusal keeps editor and all values', () => {
    const app = library(); search(app, 'Deep'); search(app, 'нейросети', 'record-search');
    filter(app, 'status', 'reading'); filter(app, 'year', '2015'); filter(app, 'category', 'category:ии');
    const ids = ['library-search', 'record-search', 'filter-status', 'filter-year', 'filter-category'];
    const previous = ids.map((id) => app.elements[id].value); const ed = edit(app); ed.fields.title.value = 'Черновик';
    app.faults.cancel = true; reset(app); assert.deepEqual(ids.map((id) => app.elements[id].value), previous);
    assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.title.value, 'Черновик'); assert.deepEqual(visible(app), ['paper-A']);
    app.faults.cancel = false; reset(app); assert.deepEqual(ids.map((id) => app.elements[id].value), ['', '', '', '', '']);
    assert.equal(app.eval('editor'), null); assert.deepEqual(visible(app), allIds); assert.equal(app.confirmations.length, 2);
    // Сброс обновил и значения для последующего отказа.
    const next = edit(app); next.fields.title.value = 'Ещё черновик'; app.faults.cancel = true; filter(app, 'year', '2015');
    assert.equal(app.elements['filter-year'].value, ''); assert.equal(app.writes.length, 0);
  });
  test('reset with no active conditions leaves dirty editor and does not ask confirmation', () => {
    const app = library(); const ed = edit(app); ed.fields.title.value = 'Черновик'; reset(app);
    assert.equal(app.eval('editor'), ed); assert.equal(app.confirmations.length, 0); assert.equal(app.writes.length, 0);
  });
  test('clean editor closes on filter change without confirmation', () => {
    const app = library(); edit(app); filter(app, 'status', 'done');
    assert.equal(app.eval('editor'), null); assert.equal(app.confirmations.length, 0); assert.deepEqual(visible(app), ['paper-B']);
  });
  test('clearing only library search preserves all filters and notes query', () => {
    const app = library(); filter(app, 'status', 'reading'); filter(app, 'year', '2015'); filter(app, 'category', 'category:ии');
    search(app, 'Science'); search(app, 'нейросети', 'record-search'); app.elements['clear-library-search'].fire('click');
    assert.deepEqual(visible(app), ['paper-A']); assert.equal(app.elements['filter-status'].value, 'reading');
    assert.equal(app.elements['filter-year'].value, '2015'); assert.equal(app.elements['filter-category'].value, 'category:ии');
    assert.equal(app.elements['record-search'].value, 'нейросети');
  });
  test('TXT ignores all filters and searches even with zero results', () => {
    const app = library(); filter(app, 'status', 'done'); filter(app, 'year', '2019'); filter(app, 'category', 'category:ии');
    search(app, 'Science'); search(app, 'ПРИМЕРАХ', 'record-search'); assert.deepEqual(visible(app), []);
    card(app).querySelector('.notes-form').querySelector('textarea').value = 'Не экспортировать';
    app.elements['download-records'].fire('click'); const file = app.blobs[0];
    assert.match(file, /Deep learning/); assert.match(file, /CRISPR-Cas9/); assert.match(file, /Страница 12/);
    assert.match(file, /Нужно больше данных/); assert.doesNotMatch(file, /Не экспортировать/);
    assert.ok(file.indexOf('Deep learning') < file.indexOf('CRISPR-Cas9')); assert.equal(app.writes.length, 0);
  });
  test('old articles get missing year/category filters and default status without storage write', () => {
    const rows = [{ id: 'old', title: 'Старая статья', doi: '', addedAt: 0 }]; const app = library(rows);
    filter(app, 'status', 'toread'); filter(app, 'year', 'missing'); filter(app, 'category', 'missing');
    assert.deepEqual(visible(app), ['old']); assert.equal(app.raw(), JSON.stringify(rows)); assert.equal(app.writes.length, 0);
  });
  test('empty library and last deletion retain distinct empty state and usable reset', () => {
    const app = open(); reset(app); assert.equal(app.elements.empty.hidden, false); assert.equal(app.elements['no-results'].hidden, true);
    assert.deepEqual(options(app, 'year'), [['', 'Все годы'], ['missing', 'Год не указан']]);
    const one = library([extended()]); filter(one, 'year', '2015'); filter(one, 'category', 'category:ии');
    one.elements.list.fire('click', card(one).querySelector('.btn-delete[data-id]'));
    assert.equal(one.elements.empty.hidden, false); assert.equal(one.elements['no-results'].hidden, true);
    assert.equal(one.elements['filter-year'].value, '2015'); reset(one);
    assert.deepEqual(options(one, 'year'), [['', 'Все годы'], ['missing', 'Год не указан']]);
  });
  test('read error remains visible; filtering/reset never replaces damaged source', () => {
    const app = open('{broken-json'); filter(app, 'status', 'done'); filter(app, 'year', 'missing'); reset(app);
    assert.match(app.elements.hint.textContent, /Запись заблокирована/); assert.match(app.elements.empty.textContent, /недоступна/);
    assert.equal(app.raw(), '{broken-json'); assert.equal(app.writes.length, 0);
  });
  test('denied storage writes do not prevent filtering or reset', () => {
    const app = library(fixture(), { write: true }); const before = app.raw();
    filter(app, 'year', '2015'); filter(app, 'category', 'category:ии'); assert.deepEqual(visible(app), ['paper-A']);
    reset(app); assert.deepEqual(visible(app), allIds); assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
  });
  test('failed edit leaves filter options and saved article unchanged, keeps input for retry', () => {
    const app = library(); filter(app, 'year', '2015'); const before = app.raw(); const ed = edit(app);
    ed.fields.year.value = '2020'; ed.fields.category.value = 'Медицина'; app.faults.write = true; submit(ed);
    assert.equal(app.raw(), before); assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.year.value, '2020');
    assert.ok(!options(app, 'year').some(([value]) => value === '2020')); assert.deepEqual(visible(app), ['paper-A']);
    app.faults.write = false; submit(ed); assert.deepEqual(visible(app), []);
    assert.ok(options(app, 'year').some(([value]) => value === '2020'));
  });
  test('failed deletion leaves selected options and article unchanged', () => {
    const app = library(); filter(app, 'category', 'category:ии'); const before = app.raw(); app.faults.write = true;
    app.elements.list.fire('click', card(app).querySelector('.btn-delete[data-id]'));
    assert.equal(app.raw(), before); assert.deepEqual(visible(app), ['paper-A']); assert.equal(app.elements['filter-category'].value, 'category:ии');
  });
  test('same filter options are not rebuilt on every search input', () => {
    const app = library(); const option = app.elements['filter-category'].children[2];
    search(app, 'Deep'); search(app, 'нейросети', 'record-search');
    assert.equal(app.elements['filter-category'].children[2], option); assert.equal(app.writes.length, 0);
  });
  test('HTML-like and long category labels are plain text and selectable', () => {
    const rows = fixture(); const name = '<b>Категория</b>' + 'ДлиннаяСтрока'.repeat(30); rows[0].category = name;
    const app = library(rows); const value = 'category:' + name.toLocaleLowerCase('ru'); filter(app, 'category', value);
    assert.deepEqual(visible(app), ['paper-A']);
    const option = app.elements['filter-category'].children.find((item) => item.value === value);
    assert.equal(option.textContent, 'Категория: ' + name); assert.equal(option.children.length, 0);
  });
  test('model restart resets conditions and keeps original library byte for byte', () => {
    const app = library(); const before = app.raw(); filter(app, 'year', '2015'); filter(app, 'category', 'category:ии');
    search(app, 'Nature'); const reloaded = open(app.raw());
    for (const id of ['library-search', 'record-search', 'filter-status', 'filter-year', 'filter-category']) assert.equal(reloaded.elements[id].value, '');
    assert.deepEqual(visible(reloaded), allIds); assert.equal(reloaded.raw(), before); assert.equal(reloaded.writes.length, 0);
  });
  test('prepopulated search/filter controls reset on startup, without clearing add form or writing', () => {
    const initialValues = { 'library-search': 'Science', 'record-search': 'данных', 'filter-status': 'done',
      'filter-year': '2012', 'filter-category': 'category:биология', title: 'Черновик новой статьи' };
    const app = library(fixture(), { initialValues });
    for (const id of Object.keys(initialValues).filter((id) => id !== 'title')) assert.equal(app.elements[id].value, '');
    assert.equal(app.elements.title.value, 'Черновик новой статьи'); assert.deepEqual(visible(app), allIds);
    assert.equal(app.writes.length, 0); assert.equal(app.raw(), JSON.stringify(fixture()));
  });
  test('status change while dirty editor open preserves editor and note draft if card becomes hidden', () => {
    const app = library(); filter(app, 'status', 'reading'); const ed = edit(app); ed.fields.journal.value = 'Черновик журнала';
    const item = card(app); const note = item.querySelector('.notes-form').querySelector('textarea'); note.value = 'Черновик вывода';
    const select = item.querySelector('select'); select.value = 'done'; app.elements.list.fire('change', select);
    assert.equal(item.hidden, true); assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.journal.value, 'Черновик журнала');
    assert.equal(note.value, 'Черновик вывода'); app.faults.cancel = true; reset(app);
    assert.equal(app.eval('editor'), ed); assert.equal(app.elements['filter-status'].value, 'reading');
    app.faults.cancel = false; reset(app); assert.equal(item.hidden, false); assert.equal(note.value, 'Черновик вывода');
    assert.equal(app.state()[0].journal, 'Nature'); assert.equal(app.state()[0].status, 'done');
  });
  test('HTML contains separate labelled filters and reset; CSS uses mobile column and desktop grid', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
    assert.match(html, /<fieldset class="library-filters">/);
    for (const type of ['status', 'year', 'category']) {
      assert.match(html, new RegExp(`for="filter-${type}"`)); assert.match(html, new RegExp(`<select id="filter-${type}"`));
    }
    assert.match(html, /id="reset-library-filters"[^>]*type="button">Сбросить фильтры и поиск/);
    const filterGrid = html.match(/class="filter-grid ([^"]+)"/)[1].split(' ');
    for (const value of ['grid-cols-1', 'items-end', 'sm:grid-cols-2']) assert.ok(filterGrid.includes(value), value);
    assert.doesNotMatch(css, /\.filter-grid\s*\{[^}]*grid-template-columns/);
    assert.match(css, /input,\s*select,\s*textarea\s*\{[^}]*min-height:\s*44px/);
  });
  return { passed: results.filter((r) => r.passed).length, total: results.length, results };
}

module.exports = run;
if (require.main === module) {
  const report = run(); console.log(JSON.stringify(report, null, 2));
  if (report.passed !== report.total) process.exitCode = 1;
}
