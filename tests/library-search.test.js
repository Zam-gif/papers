'use strict';

// Запуск: node tests/library-search.test.js. Искусственные данные, без браузерного хранилища.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, extended } = require('./model-data.test.js').helpers;

function fixture() {
  return [
    { ...extended(), authors: 'Yann LeCun; Yoshua Bengio; Geoffrey Hinton' },
    {
      id: 'paper-B', title: 'CRISPR-Cas9', doi: '10.1126/science.1225829', addedAt: 1795500000001,
      status: 'done', authors: 'Martin Jinek', year: 2012, journal: 'Science',
      keywords: ['геном', 'редактирование'], category: 'Биология', conclusions: 'Нужно больше данных', quotes: [],
    },
    {
      id: 'paper-C', title: 'Quantum supremacy', doi: '10.1038/s41586-019-1666-5', addedAt: 1795500000002,
      status: 'toread', authors: 'Frank Arute', year: 2019, journal: 'Nature',
      keywords: ['квантовые вычисления'], category: 'Физика', conclusions: '', quotes: [],
    },
    // Старая статья: отсутствуют все пять новых полей и заметки.
    { id: 'paper-D', title: 'Обзор методов', doi: '', addedAt: 1795500000003, status: 'toread' },
  ];
}
function appWithLibrary(faults = {}) { return open(JSON.stringify(fixture()), faults); }
function search(app, query, field = 'library-search') {
  app.elements[field].value = query; app.elements[field].fire('input');
}
function visible(app) { return app.elements.list.children.filter((item) => !item.hidden).map((item) => item.dataset.id); }
function card(app, id = 'paper-A') { return app.elements.list.children.find((item) => item.dataset.id === id); }
function buttonWithText(element, text) {
  for (const child of element.children) {
    if (child.tagName === 'button' && child.textContent === text) return child;
    const found = buttonWithText(child, text); if (found) return found;
  }
  return null;
}
function edit(app, id = 'paper-A') {
  app.elements['nav-library'].fire('click');
  buttonWithText(card(app, id), 'Редактировать').fire('click'); return app.eval('editor');
}
function submit(ed) { ed.host.querySelector('form').fire('submit'); }

function run() {
  const results = [];
  const test = (name, action) => {
    try { action(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.stack }); }
  };
  const cases = [
    ['full title', 'Deep learning', ['paper-A']],
    ['partial title', 'learn', ['paper-A']],
    ['partial author', 'beng', ['paper-A']],
    ['surname', 'Jinek', ['paper-B']],
    ['journal', 'Nature', ['paper-C', 'paper-A']],
    ['partial journal', 'scien', ['paper-B']],
    ['keyword', 'обучение', ['paper-A']],
    ['partial keyword', 'вычисл', ['paper-C']],
    ['raw DOI', '10.1038/nature14539', ['paper-A']],
    ['DOI URL', 'https://doi.org/10.1038/nature14539', ['paper-A']],
    ['DOI prefix', 'doi:10.1038/nature14539', ['paper-A']],
    ['DOI upper case with spaces', '  DOI: 10.1038/NATURE14539  ', ['paper-A']],
    ['dx DOI URL', 'http://dx.doi.org/10.1038/nature14539', ['paper-A']],
    ['partial DOI', '10.1038/', ['paper-C', 'paper-A']],
    ['partial DOI URL', 'https://doi.org/10.1038/', ['paper-C', 'paper-A']],
    ['case and outer spaces', '  LEcUn  ', ['paper-A']],
    ['cyrillic case', 'НЕЙРОСЕТИ', ['paper-A']],
    ['missing word', 'несуществующее слово', []],
    ['literal metacharacters', '.*', []],
    ['empty', '', ['paper-D', 'paper-C', 'paper-B', 'paper-A']],
    ['spaces only', '   ', ['paper-D', 'paper-C', 'paper-B', 'paper-A']],
    ['legacy title without metadata', 'обзор', ['paper-D']],
    ['single phrase with inner spaces', 'Deep  learning', []],
    ['no cross-field phrase', 'LeCun Nature', []],
    ['year excluded', '2015', []],
    ['category excluded', 'Биология', []],
  ];
  for (const [name, query, expected] of cases) test(`live search ${name}`, () => {
    const app = appWithLibrary(); const before = app.raw(); const counter = app.elements.counter.textContent;
    search(app, query);
    assert.deepEqual(visible(app), expected);
    assert.equal(app.elements['search-result'].textContent, `Найдено статей: ${expected.length} из 4`);
    assert.equal(app.elements.counter.textContent, counter);
    assert.equal(app.elements['no-results'].hidden, expected.length > 0);
    assert.equal(app.elements.empty.hidden, true);
    assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
  });
  test('initial counts and distinct empty library / no match states', () => {
    const app = appWithLibrary();
    assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 4 из 4');
    assert.equal(app.elements.counter.textContent, 'Всего: 4 · Прочитать: 2 · Читаю: 1 · Прочитано: 1');
    const empty = open(); search(empty, 'deep');
    assert.equal(empty.elements.empty.hidden, false); assert.equal(empty.elements['no-results'].hidden, true);
    assert.equal(empty.elements['search-result'].textContent, 'Найдено статей: 0 из 0');
  });
  test('both searches use AND; clearing only library query preserves notes query', () => {
    const app = appWithLibrary(); search(app, 'ПРИМЕРАХ', 'record-search');
    assert.deepEqual(visible(app), ['paper-A']);
    search(app, 'Nature'); assert.deepEqual(visible(app), ['paper-A']);
    assert.equal(card(app).querySelector('.paper-notes').open, true);
    search(app, 'Science'); assert.deepEqual(visible(app), []);
    app.elements['clear-library-search'].fire('click');
    assert.equal(app.elements['library-search'].value, ''); assert.equal(app.elements['record-search'].value, 'ПРИМЕРАХ');
    assert.deepEqual(visible(app), ['paper-A']); assert.ok(app.elements['library-search'].focused);
    search(app, '', 'record-search'); assert.equal(visible(app).length, 4);
  });
  test('notes search remains text-only and uses stored notes, not metadata or unsaved drafts', () => {
    const app = appWithLibrary(); search(app, 'Nature', 'record-search'); assert.deepEqual(visible(app), []);
    search(app, '', 'record-search');
    card(app).querySelector('.notes-form').querySelector('textarea').value = 'Черновик';
    search(app, 'Черновик', 'record-search'); assert.deepEqual(visible(app), []);
    search(app, '  БОЛЬШЕ ДАННЫХ ', 'record-search'); assert.deepEqual(visible(app), ['paper-B']);
  });
  test('library search excludes conclusion/quote text and page numbers', () => {
    const app = appWithLibrary();
    for (const query of ['автоматически', 'примерах', 'Страница 12']) { search(app, query); assert.deepEqual(visible(app), []); }
  });
  test('clear button restores default date order while storage keeps original order, without writes', () => {
    const app = appWithLibrary(); const before = app.raw(); const order = app.elements.list.children.map((item) => item.dataset.id);
    search(app, 'Science'); app.elements['clear-library-search'].fire('click');
    assert.deepEqual(visible(app), order); search(app, 'Deep'); search(app, '');
    assert.deepEqual(visible(app), order); assert.deepEqual(app.state().map((p) => p.id), fixture().map((p) => p.id));
    assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
  });
  test('both-search export includes all saved notes in storage order and excludes drafts', () => {
    const app = appWithLibrary();
    card(app).querySelector('.notes-form').querySelector('textarea').value = 'ЧЕРНОВИК НЕ ЭКСПОРТИРОВАТЬ';
    search(app, 'deep'); search(app, 'примерах', 'record-search');
    assert.deepEqual(visible(app), ['paper-A']); app.elements['download-records'].fire('click');
    const file = app.blobs[0];
    assert.match(file, /Deep learning/); assert.match(file, /CRISPR-Cas9/);
    assert.match(file, /10.1126\/science.1225829/); assert.match(file, /Страница 12/);
    assert.match(file, /Нужно больше данных/); assert.doesNotMatch(file, /ЧЕРНОВИК НЕ ЭКСПОРТИРОВАТЬ/);
    assert.ok(file.indexOf('Deep learning') < file.indexOf('CRISPR-Cas9')); assert.equal(app.writes.length, 0);
  });
  test('export works even with zero search results', () => {
    const app = appWithLibrary(); search(app, 'ничего'); assert.deepEqual(visible(app), []);
    assert.equal(app.elements['download-records'].disabled, false); app.elements['download-records'].fire('click');
    assert.match(app.blobs[0], /Deep learning/); assert.match(app.blobs[0], /CRISPR-Cas9/);
  });
  test('own and other note / quote drafts survive both searches and clearing, without saving', () => {
    const app = appWithLibrary(); const before = app.raw();
    const a = card(app); const b = card(app, 'paper-B');
    const noteA = a.querySelector('.notes-form').querySelector('textarea');
    const noteB = b.querySelector('.notes-form').querySelector('textarea');
    const quote = a.querySelector('.quote-form').querySelector('textarea');
    const page = a.querySelector('.quote-form').querySelector('input');
    noteA.value = 'Черновик A'; noteB.value = 'Черновик B'; quote.value = 'Черновик цитаты'; page.value = '99';
    search(app, 'Science'); search(app, 'несовпадение', 'record-search');
    app.elements['clear-library-search'].fire('click'); search(app, '', 'record-search');
    assert.equal(a.querySelector('.notes-form').querySelector('textarea'), noteA);
    assert.equal(noteA.value, 'Черновик A'); assert.equal(noteB.value, 'Черновик B');
    assert.equal(quote.value, 'Черновик цитаты'); assert.equal(page.value, '99');
    assert.equal(app.raw(), before); assert.equal(app.writes.length, 0); assert.equal(app.confirmations.length, 0);
  });
  for (const field of ['library-search', 'record-search']) test(`dirty editor protects ${field}: refusal then acceptance`, () => {
    const app = appWithLibrary(); const ed = edit(app); ed.fields.title.value = 'Библиографический черновик';
    app.faults.cancel = true; search(app, 'Science', field);
    assert.equal(app.elements[field].value, ''); assert.equal(app.eval('editor'), ed);
    assert.equal(ed.fields.title.value, 'Библиографический черновик'); assert.equal(visible(app).length, 4);
    app.faults.cancel = false; search(app, 'Science', field);
    assert.equal(app.eval('editor'), null); assert.equal(app.elements[field].value, 'Science');
    assert.deepEqual(visible(app), field === 'library-search' ? ['paper-B'] : []);
    assert.equal(app.confirmations.length, 2); assert.equal(app.writes.length, 0);
  });
  test('clear button obeys discard confirmation and preserves other search', () => {
    const app = appWithLibrary(); search(app, 'Nature'); search(app, 'нейросети', 'record-search');
    const ed = edit(app); ed.fields.authors.value = 'Черновик автора';
    app.faults.cancel = true; app.elements['clear-library-search'].fire('click');
    assert.equal(app.elements['library-search'].value, 'Nature'); assert.equal(app.elements['record-search'].value, 'нейросети');
    assert.equal(app.eval('editor'), ed); assert.deepEqual(visible(app), ['paper-A']);
    app.faults.cancel = false; app.elements['clear-library-search'].fire('click');
    assert.equal(app.elements['library-search'].value, ''); assert.equal(app.elements['record-search'].value, 'нейросети');
    assert.equal(app.eval('editor'), null); assert.deepEqual(visible(app), ['paper-A']);
    assert.equal(app.writes.length, 0);
  });
  test('refused notes query restores previous value while keeping library query', () => {
    const app = appWithLibrary(); search(app, 'Nature'); search(app, 'примерах', 'record-search');
    const ed = edit(app); ed.fields.title.value = 'Черновик'; app.faults.cancel = true;
    search(app, 'данных', 'record-search');
    assert.equal(app.elements['library-search'].value, 'Nature'); assert.equal(app.elements['record-search'].value, 'примерах');
    assert.deepEqual(visible(app), ['paper-A']); assert.equal(app.eval('editor'), ed);
  });
  test('clearing already-empty library query does not discard dirty editor', () => {
    const app = appWithLibrary(); const ed = edit(app); ed.fields.title.value = 'Черновик';
    app.elements['clear-library-search'].fire('click');
    assert.equal(app.eval('editor'), ed); assert.equal(app.confirmations.length, 0); assert.equal(app.writes.length, 0);
  });
  test('clean editor closes on changed query without confirmation', () => {
    const app = appWithLibrary(); edit(app); search(app, 'science');
    assert.equal(app.eval('editor'), null); assert.equal(app.confirmations.length, 0);
    assert.deepEqual(visible(app), ['paper-B']);
  });
  test('edit updates active search; hidden edited card returns focus to library search, notes draft intact', () => {
    const app = appWithLibrary(); search(app, 'Deep'); const item = card(app);
    const note = item.querySelector('.notes-form').querySelector('textarea'); note.value = 'Черновик';
    const ed = edit(app); ed.fields.title.value = 'Новое название'; submit(ed);
    assert.equal(item.hidden, true); assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 0 из 4');
    assert.ok(app.elements['library-search'].focused); assert.equal(note.value, 'Черновик');
    app.elements['clear-library-search'].fire('click'); assert.equal(item.hidden, false); assert.equal(note.value, 'Черновик');
  });
  test('editing unsaved bibliography is not itself searchable', () => {
    const app = appWithLibrary(); const ed = edit(app); ed.fields.title.value = 'НовыйЧерновик';
    assert.equal(app.eval("matchesSearch(papers[0], {library:'новыйчерновик', records:''})"), false);
    assert.equal(app.writes.length, 0);
  });
  test('adding under active searches refreshes found count but preserves queries and old drafts', () => {
    const app = appWithLibrary(); search(app, 'Deep'); const note = card(app).querySelector('.notes-form').querySelector('textarea');
    note.value = 'Черновик'; app.add('Deep new');
    assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 2 из 5');
    assert.equal(app.elements['library-search'].value, 'Deep'); assert.equal(note.value, 'Черновик');
    assert.equal(app.elements.list.children[0].hidden, false);
    search(app, 'примерах', 'record-search'); app.add('Deep without notes');
    assert.equal(card(app, app.state()[0].id).hidden, true);
    assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 1 из 6');
    assert.match(app.elements.counter.textContent, /Всего: 6/);
  });
  test('saving conclusion and adding/removing quotes refresh AND results immediately', () => {
    const app = appWithLibrary(); search(app, 'deep'); search(app, 'новая запись', 'record-search');
    const item = card(app); const notes = item.querySelector('.notes-form');
    notes.querySelector('textarea').value = 'Новая запись'; notes.fire('submit'); assert.deepEqual(visible(app), ['paper-A']);
    notes.querySelector('textarea').value = ''; notes.fire('submit'); assert.deepEqual(visible(app), []);
    const quotes = item.querySelector('.quote-form'); quotes.querySelector('textarea').value = 'Новая запись';
    quotes.querySelector('input').value = '25'; quotes.fire('submit'); assert.deepEqual(visible(app), ['paper-A']);
    item.querySelector('.quote-list').children[1].querySelector('button').fire('click'); assert.deepEqual(visible(app), []);
  });
  test('deletion with active query updates global/found counts and focuses library query', () => {
    const app = appWithLibrary(); search(app, 'deep');
    app.elements.list.fire('click', card(app).querySelector('.btn-delete[data-id]'));
    assert.equal(app.state().length, 3); assert.deepEqual(visible(app), []);
    assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 0 из 3');
    assert.equal(app.elements.counter.textContent, 'Всего: 3 · Прочитать: 2 · Читаю: 0 · Прочитано: 1');
    assert.ok(app.elements['library-search'].focused);
  });
  test('status counts always cover hidden articles', () => {
    const app = appWithLibrary(); search(app, 'deep'); const item = card(app); const select = item.querySelector('select');
    select.value = 'done'; app.elements.list.fire('change', select);
    assert.equal(app.elements.counter.textContent, 'Всего: 4 · Прочитать: 2 · Читаю: 0 · Прочитано: 2');
    assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 1 из 4'); assert.deepEqual(visible(app), ['paper-A']);
  });
  test('search remains read-only when storage writes are denied', () => {
    const app = appWithLibrary({ write: true }); const before = app.raw();
    search(app, 'Nature'); search(app, 'примерах', 'record-search'); app.elements['clear-library-search'].fire('click');
    assert.deepEqual(visible(app), ['paper-A']); assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
  });
  test('read failure is not replaced with misleading no-results state', () => {
    const app = open('{broken-json'); search(app, 'deep');
    assert.match(app.elements.empty.textContent, /недоступна/); assert.equal(app.elements['no-results'].hidden, true);
    assert.match(app.elements.hint.textContent, /Запись заблокирована/); assert.equal(app.raw(), '{broken-json'); assert.equal(app.writes.length, 0);
  });
  test('repeat model startup resets searches while preserving library byte for byte', () => {
    const app = appWithLibrary(); const before = app.raw(); search(app, 'deep'); search(app, 'примерах', 'record-search');
    const reloaded = open(app.raw()); assert.equal(reloaded.elements['library-search'].value, '');
    assert.equal(reloaded.elements['record-search'].value, ''); assert.equal(visible(reloaded).length, 4);
    assert.equal(reloaded.raw(), before); assert.equal(reloaded.writes.length, 0);
  });
  test('HTML contains labelled separate search, explicit clear control and no-results message', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    assert.match(html, /for="library-search"/); assert.match(html, /id="library-search"[^>]*type="search"/);
    assert.match(html, /id="record-search"[^>]*type="search"/);
    assert.match(html, /id="clear-library-search"[^>]*type="button"/);
    assert.match(html, /id="no-results"[^>]*>Статьи не найдены/);
  });
  return { passed: results.filter((r) => r.passed).length, total: results.length, results };
}

module.exports = run;
if (require.main === module) {
  const report = run(); console.log(JSON.stringify(report, null, 2));
  if (report.passed !== report.total) process.exitCode = 1;
}
