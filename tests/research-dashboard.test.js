'use strict';

// Запуск: node tests/research-dashboard.test.js. Только искусственные данные и DOM.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, legacy, extended } = require('./model-data.test.js').helpers;
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function fixture() {
  return [
    { ...extended(), id: 'A', title: 'Альфа', status: 'done', year: 2020, category: 'ИИ', addedAt: 500, conclusions: 'Вывод A' },
    { ...extended(), id: 'B', title: 'Бета', doi: '', status: 'reading', year: 2021, category: 'ии', addedAt: 400, conclusions: '   ', quotes: [] },
    { ...extended(), id: 'C', title: 'Гамма', doi: '', status: 'toread', year: null, category: '', addedAt: 300, conclusions: 'Вывод C', quotes: [{ id: 'quote-C', text: 'Цитата C', page: 12 }] },
    { ...extended(), id: 'D', title: 'Дельта', doi: '', status: 'done', year: 2021, category: 'Биология', addedAt: 200, conclusions: '', quotes: [] },
    { ...extended(), id: 'E', title: 'Эпсилон', doi: '', status: 'toread', year: null, category: 'Без категории', addedAt: 100, conclusions: '', quotes: [] },
  ];
}
function library(faults = {}, data = fixture()) { return open(JSON.stringify(data), faults); }
function summary(app) { return JSON.parse(app.eval('JSON.stringify(dashboardSummary(papers))')); }
function metric(app, name) {
  return app.elements['dashboard-metrics'].children.find((item) => item.dataset.metric === name).querySelector('dd').textContent;
}
function nodes(element) { return element.children.flatMap((child) => [child, ...nodes(child)]); }
function text(element) { return [element.textContent, ...element.children.map(text)].join(' '); }
function card(app, id = 'A') { return app.elements.list.children.find((item) => item.dataset.id === id); }
function edit(app, id = 'A') {
  app.elements['nav-library'].fire('click');
  card(app, id).querySelector('.paper-actions').children.find((item) => item.textContent === 'Редактировать').fire('click');
  return app.eval('editor');
}
function condition(app, id, value) {
  app.elements[id].value = value;
  app.elements[id].fire(id.includes('search') ? 'input' : 'change');
}
function remove(app, id) { app.elements.list.fire('click', card(app, id).querySelector('.btn-delete[data-id]')); }
function status(app, id, value) {
  const select = card(app, id).querySelector('select'); select.value = value;
  app.elements.list.fire('change', select);
}
function specificationFixture() {
  return [
    { ...extended(), id: 'A', addedAt: 100, status: 'reading' },
    { ...extended(), id: 'B', title: 'CRISPR-Cas9', doi: '10.1126/science.1225829', authors: 'Martin Jinek', year: 2012, journal: 'Science', category: 'Биология', status: 'done', conclusions: 'Нужно больше данных', quotes: [], addedAt: 200 },
    { ...extended(), id: 'C', title: 'Quantum supremacy', doi: '10.1038/s41586-019-1666-5', authors: 'Frank Arute', year: 2019, category: 'Физика', status: 'toread', conclusions: '', quotes: [], addedAt: 300 },
    { id: 'D', title: 'Обзор методов', doi: '', status: 'toread', addedAt: 400 },
    { ...extended(), id: 'E', title: 'Адаптивные методы', doi: '10.1234/adaptive', category: 'ии', status: 'done', conclusions: '', quotes: [{ id: 'quote-E', text: 'Сравнение методов', page: 25 }], addedAt: 500 },
  ];
}

function run() {
  const results = [];
  const test = (name, action) => {
    try { action(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.stack }); }
  };
  test('Dashboard is default, Library hidden, navigation order and active state correct', () => {
    const app = library();
    assert.equal(app.eval('activeSection'), 'dashboard');
    assert.equal(app.elements['dashboard-view'].hidden, false); assert.equal(app.elements['library-view'].hidden, true);
    assert.deepEqual(app.elements['nav-dashboard'].parentElement.children.map((item) => item.id), ['nav-dashboard', 'nav-library', 'nav-reading']);
    assert.equal(app.elements['nav-dashboard'].attributes['aria-current'], 'page');
    assert.equal(app.elements['nav-library'].hasAttribute('aria-current'), false);
    assert.equal(app.elements['main-content'].attributes['aria-labelledby'], 'dashboard-heading');
  });
  test('navigation focuses section heading, updates title, and only one section is visible', () => {
    const app = library();
    for (const section of ['library', 'dashboard', 'library']) {
      app.elements[`nav-${section}`].fire('click');
      assert.equal(app.eval('document.activeElement'), app.elements[`${section}-heading`]);
      assert.equal(app.elements[`${section}-view`].hidden, false);
      assert.equal(app.elements[`${section === 'library' ? 'dashboard' : 'library'}-view`].hidden, true);
      assert.equal(app.eval('document.title'), `${section === 'library' ? 'Библиотека' : 'Обзор'} — Research Paper Tracker`);
    }
    assert.equal(app.writes.length, 0);
  });
  test('Add Paper from Dashboard opens shared modal in same section and preserves reopening input', () => {
    const app = library(); app.elements['add-paper-shortcut'].fire('click'); app.elements.title.value = 'Ввод';
    app.elements['add-paper-shortcut'].fire('click');
    assert.equal(app.eval('activeSection'), 'dashboard'); assert.equal(app.eval('document.activeElement'), app.elements.title);
    assert.equal(app.elements.title.value, 'Ввод'); assert.equal(app.writes.length, 0);
  });
  for (const [key, expected] of [['total', '5'], ['toread', '2'], ['reading', '1'], ['done', '2'],
    ['categories', '3'], ['notes', '2'], ['quotes', '2'], ['progress', '40%']]) {
    test(`metric ${key} is ${expected} for control fixture`, () => assert.equal(metric(library(), key), expected));
  }
  test('reading progress has native value, exact percentage and done/total text', () => {
    const app = library(); assert.equal(app.elements['reading-progress'].value, 40);
    assert.equal(app.elements['reading-percent'].textContent, '40%');
    assert.equal(app.elements['reading-progress-text'].textContent, 'Прочитано 2 из 5 статей');
    assert.equal(app.elements['reading-progress'].attributes['aria-describedby'], 'reading-progress-text');
  });
  test('Q02 approved five-paper fixture yields exact metrics, groups and recent chronology', () => {
    const app = library({}, specificationFixture()); const s = summary(app);
    assert.deepEqual([s.total, s.statuses.toread, s.statuses.reading, s.statuses.done, s.progress, s.notes, s.quotes, s.categoryCount], [5, 2, 1, 2, 40, 2, 2, 3]);
    assert.deepEqual(s.years, [{ label: '2012', count: 1 }, { label: '2015', count: 2 }, { label: '2019', count: 1 }]);
    assert.equal(s.missingYear, 1); assert.deepEqual(s.categories.map((row) => [row.key, row.count]), [
      ['category:ии', 2], ['missing', 1], ['category:биология', 1], ['category:физика', 1],
    ]);
    assert.deepEqual(s.recent.map((p) => p.id), ['E', 'D', 'C', 'B', 'A']);
    assert.equal(app.writes.length, 0);
  });
  test('Q03/Q04 Dashboard portions: status C then deletion B produce exact expected metrics', () => {
    const app = library({}, specificationFixture()); status(app, 'C', 'done');
    let s = summary(app); assert.deepEqual([s.total, s.statuses.done, s.statuses.toread, s.statuses.reading, s.progress], [5, 3, 1, 1, 60]);
    remove(app, 'B'); s = summary(app);
    assert.deepEqual([s.total, s.statuses.done, s.statuses.toread, s.statuses.reading, s.progress, s.notes, s.quotes], [4, 2, 1, 1, 50, 1, 2]);
  });
  test('empty library shows eight real zero metrics, progress 0 and empty states, no writes', () => {
    const app = open();
    assert.equal(app.elements['dashboard-metrics'].children.length, 8);
    for (const key of ['total', 'toread', 'reading', 'done', 'categories', 'notes', 'quotes']) assert.equal(metric(app, key), '0');
    assert.equal(metric(app, 'progress'), '0%'); assert.equal(app.elements['reading-progress'].value, 0);
    for (const id of ['status-chart', 'year-chart', 'category-chart']) assert.match(text(app.elements[id]), /Пока нет публикаций/);
    assert.equal(app.elements['recent-empty'].hidden, false); assert.equal(app.elements['recent-publications'].children.length, 0);
    assert.equal(app.raw(), null); assert.equal(app.writes.length, 0);
  });
  test('empty status donut is neutral with no invented segments and finite values', () => {
    const app = open(); const circles = nodes(app.elements['status-chart']).filter((item) => item.tagName === 'circle');
    assert.equal(circles.length, 1); assert.ok(circles[0].attributes.class.split(' ').includes('donut-track'));
    assert.doesNotMatch(text(app.elements['dashboard-content']), /NaN|Infinity|undefined/);
  });
  for (const [state, percent] of [['toread', 0], ['reading', 0], ['done', 100]]) {
    test(`single ${state} publication yields ${percent}% and one category, note and quote`, () => {
      const app = library({}, [{ ...fixture()[0], status: state }]);
      assert.equal(metric(app, 'total'), '1'); assert.equal(metric(app, state), '1');
      assert.equal(metric(app, 'progress'), `${percent}%`); assert.equal(metric(app, 'notes'), '1');
      assert.equal(metric(app, 'quotes'), '1'); assert.equal(metric(app, 'categories'), '1');
    });
  }
  test('intermediate progress is rounded, not truncated', () => {
    const app = library({}, fixture().slice(0, 3)); assert.equal(metric(app, 'progress'), '33%');
    status(app, 'B', 'done'); assert.equal(metric(app, 'progress'), '67%');
  });
  test('all read gives 100 percent, all unread zero', () => {
    assert.equal(metric(library({}, fixture().map((paper) => ({ ...paper, status: 'done' }))), 'progress'), '100%');
    assert.equal(metric(library({}, fixture().map((paper) => ({ ...paper, status: 'toread' }))), 'progress'), '0%');
  });
  test('groups by numerical ascending year and counts missing separately', () => {
    const s = summary(library()); assert.deepEqual(s.years, [{ label: '2020', count: 1 }, { label: '2021', count: 2 }]);
    assert.equal(s.missingYear, 2); assert.equal(s.years.reduce((sum, row) => sum + row.count, s.missingYear), s.total);
  });
  test('categories merge case, exclude missing from metric and distinguish real Без категории', () => {
    const s = summary(library()); assert.equal(s.categoryCount, 3);
    assert.equal(s.categories.find((row) => row.key === 'category:ии').count, 2);
    assert.equal(s.categories.find((row) => row.key === 'missing').label, 'Без категории (не указана)');
    assert.equal(s.categories.find((row) => row.key === 'category:без категории').label, 'Без категории');
    assert.equal(s.categories.reduce((sum, row) => sum + row.count, 0), 5);
  });
  test('categories with equal counts use Russian alphabetical order', () => {
    const data = fixture().slice(0, 3).map((p, i) => ({ ...p, category: ['Язык', 'Анализ', 'Биология'][i] }));
    assert.deepEqual(summary(library({}, data)).categories.map((row) => row.label), ['Анализ', 'Биология', 'Язык']);
  });
  test('notes count only nonblank saved conclusion fields, independently of quotes', () => {
    const data = fixture().map((p) => ({ ...p, conclusions: '\n \t', quotes: [] }));
    data[0].quotes = fixture()[0].quotes; const app = library({}, data);
    assert.equal(metric(app, 'notes'), '0'); assert.equal(metric(app, 'quotes'), '1');
  });
  test('legacy records without new fields contribute real metrics and missing groups', () => {
    const app = open(JSON.stringify([legacy()]));
    assert.equal(metric(app, 'total'), '1'); assert.equal(metric(app, 'categories'), '0');
    assert.equal(metric(app, 'notes'), '1'); assert.equal(metric(app, 'quotes'), '1');
    assert.equal(summary(app).missingYear, 1); assert.equal(summary(app).categories[0].key, 'missing');
    assert.equal(app.writes.length, 0);
  });
  test('pure calculation leaves frozen records, fields and storage order untouched', () => {
    const app = library(); const before = app.raw();
    app.eval('papers.forEach((p) => { Object.freeze(p.quotes); Object.freeze(p.keywords); Object.freeze(p); }); Object.freeze(papers); dashboardSummary(papers)');
    assert.equal(app.raw(), before); assert.deepEqual(app.state(), fixture()); assert.equal(app.writes.length, 0);
  });
  test('year and category full tables expose exact groups and totals', () => {
    const app = library();
    for (const id of ['year-chart', 'category-chart']) {
      const table = app.elements[id].querySelector('table'); assert.ok(table.querySelector('caption').textContent);
      const body = table.querySelector('tbody');
      assert.equal(body.children.reduce((sum, row) => sum + Number(row.querySelector('td').textContent), 0), 5);
      assert.equal(table.querySelector('th').attributes.scope, 'col');
    }
    assert.match(text(app.elements['year-chart']), /Год не указан/);
  });
  test('status legend contains exact counts, percentages and named statuses', () => {
    const app = library(); const rows = app.elements['status-chart'].querySelector('ul').children;
    assert.deepEqual(rows.map((row) => row.querySelector('strong').textContent), ['2 · 40%', '1 · 20%', '2 · 40%']);
    assert.deepEqual(rows.map((row) => row.querySelector('span').textContent), ['Прочитать', 'Читаю', 'Прочитано']);
  });
  test('donut segments use exact fractions rather than rounded percentages', () => {
    const app = library({}, fixture().slice(0, 3));
    const segments = nodes(app.elements['status-chart']).filter((node) => node.attributes.class?.includes('donut-segment'));
    const circumference = 2 * Math.PI * 56; assert.equal(segments.length, 3);
    segments.forEach((segment, index) => {
      assert.ok(Math.abs(Number(segment.attributes['stroke-dasharray'].split(' ')[0]) - circumference / 3) < 1e-9);
      assert.ok(Math.abs(Number(segment.attributes['stroke-dashoffset']) + index * circumference / 3) < 1e-9);
    });
  });
  test('over 12 years are limited only visually and complete table retains all plus missing', () => {
    const data = Array.from({ length: 15 }, (_, i) => ({ ...fixture()[0], id: String(i), doi: '', quotes: [], year: i < 14 ? 2000 + i : null }));
    const app = library({}, data); const host = app.elements['year-chart'];
    assert.match(text(host), /последние 12 годов/);
    assert.equal(host.querySelector('.year-bars').children.length, 13);
    assert.equal(host.querySelector('tbody').children.length, 15);
  });
  test('over eight categories use labelled aggregate and complete table', () => {
    const data = Array.from({ length: 11 }, (_, i) => ({ ...fixture()[0], id: String(i), doi: '', quotes: [], category: `Категория ${i}` }));
    const app = library({}, data); const host = app.elements['category-chart'];
    assert.equal(host.querySelector('ul').children.length, 9); assert.equal(host.querySelector('tbody').children.length, 11);
    assert.match(text(host.querySelector('ul').children[8]), /Другие \(остальные категории\).*3/);
  });
  test('all dynamic SVGs are decorative, unfocusable, and have adjacent numeric alternatives', () => {
    const app = library();
    for (const id of ['status-chart', 'year-chart', 'category-chart']) {
      const svgs = nodes(app.elements[id]).filter((node) => node.tagName === 'svg'); assert.ok(svgs.length);
      for (const svg of svgs) { assert.equal(svg.attributes['aria-hidden'], 'true'); assert.equal(svg.attributes.focusable, 'false'); }
      assert.ok(app.elements[id].querySelector('ul') || app.elements[id].querySelector('table'));
    }
  });
  test('successful add updates total, statuses, recent block and progress immediately', () => {
    const app = library(); app.add('Новая');
    assert.equal(metric(app, 'total'), '6'); assert.equal(metric(app, 'toread'), '3'); assert.equal(metric(app, 'progress'), '33%');
    assert.equal(app.elements['recent-publications'].children[0].querySelector('h3').textContent, 'Новая'); assert.equal(app.writes.length, 1);
  });
  test('successful bibliography edit updates category/year groups and recent metadata', () => {
    const app = library(); const ed = edit(app); ed.fields.category.value = 'Химия'; ed.fields.year.value = '2024';
    ed.fields.title.value = 'Новый заголовок'; ed.fields.journal.value = 'Журнал'; ed.host.querySelector('form').fire('submit');
    assert.equal(metric(app, 'categories'), '4'); assert.ok(summary(app).years.some((row) => row.label === '2024'));
    assert.match(text(app.elements['recent-publications'].children[0]), /Новый заголовок.*2024 · Журнал/);
    assert.equal(metric(app, 'notes'), '2'); assert.equal(metric(app, 'quotes'), '2'); assert.equal(app.state()[0].addedAt, 500);
  });
  test('status change immediately updates distribution and progress', () => {
    const app = library(); status(app, 'B', 'done');
    assert.equal(metric(app, 'done'), '3'); assert.equal(metric(app, 'reading'), '0'); assert.equal(metric(app, 'progress'), '60%');
    assert.match(text(app.elements['recent-publications'].children[1]), /Прочитано/);
  });
  test('delete updates metrics, groups and recent list without removing unrelated notes', () => {
    const app = library(); remove(app, 'A');
    assert.equal(metric(app, 'total'), '4'); assert.equal(metric(app, 'progress'), '25%');
    assert.equal(metric(app, 'notes'), '1'); assert.equal(metric(app, 'quotes'), '1');
    assert.equal(app.elements['recent-publications'].children.some((item) => item.dataset.id === 'A'), false);
    assert.equal(app.state().find((p) => p.id === 'C').conclusions, 'Вывод C');
  });
  test('last deletion returns all chart and recent empty states', () => {
    const app = library({}, [fixture()[0]]); remove(app, 'A');
    assert.equal(metric(app, 'total'), '0'); assert.equal(metric(app, 'progress'), '0%');
    assert.equal(app.elements['recent-empty'].hidden, false); assert.match(text(app.elements['year-chart']), /Пока нет публикаций/);
  });
  test('cancelled deletion leaves Dashboard and storage unchanged', () => {
    const app = library({ cancel: true }); remove(app, 'A');
    assert.equal(metric(app, 'total'), '5'); assert.equal(app.writes.length, 0);
  });
  test('saving and clearing conclusions recalculates saved note count', () => {
    const app = library(); const form = card(app, 'B').querySelector('.notes-form'); const input = form.querySelector('textarea');
    input.value = 'Новый вывод'; form.fire('submit'); assert.equal(metric(app, 'notes'), '3');
    input.value = ' '; form.fire('submit'); assert.equal(metric(app, 'notes'), '2'); assert.equal(metric(app, 'quotes'), '2');
  });
  test('adding and deleting saved quote recalculates quote count independently of note count', () => {
    const app = library(); const form = card(app, 'B').querySelector('.quote-form');
    form.querySelector('textarea').value = 'Новая цитата'; form.querySelector('input').value = '17'; form.fire('submit');
    assert.equal(metric(app, 'quotes'), '3'); assert.equal(metric(app, 'notes'), '2');
    card(app, 'B').querySelector('.quote-list').querySelector('button').fire('click');
    assert.equal(metric(app, 'quotes'), '2');
  });
  for (const kind of ['add', 'edit', 'status', 'delete', 'note', 'quote']) {
    test(`failed ${kind} write does not change Dashboard or stored data`, () => {
      const app = library({ write: true }); const before = app.raw(); const metrics = text(app.elements['dashboard-metrics']);
      if (kind === 'add') { app.add('Не записано'); assert.equal(app.elements.title.value, 'Не записано'); }
      if (kind === 'edit') { const ed = edit(app); ed.fields.year.value = '2024'; ed.host.querySelector('form').fire('submit'); assert.equal(ed.fields.year.value, '2024'); }
      if (kind === 'status') status(app, 'B', 'done');
      if (kind === 'delete') remove(app, 'A');
      if (kind === 'note') { const form = card(app, 'B').querySelector('.notes-form'); form.querySelector('textarea').value = 'Черновик'; form.fire('submit'); assert.equal(form.querySelector('textarea').value, 'Черновик'); }
      if (kind === 'quote') { const form = card(app, 'B').querySelector('.quote-form'); form.querySelector('textarea').value = 'Цитата'; form.querySelector('input').value = '17'; form.fire('submit'); assert.equal(form.querySelector('textarea').value, 'Цитата'); }
      app.elements['nav-dashboard'].fire('click'); assert.equal(text(app.elements['dashboard-metrics']), metrics);
      assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
    });
  }
  for (const raw of ['{invalid', '{}', JSON.stringify([{ id: 'bad' }])]) {
    test(`read/validation error ${raw} shows unavailable state, not zero statistics`, () => {
      const app = open(raw); assert.equal(app.elements['dashboard-error'].hidden, false);
      assert.equal(app.elements['dashboard-content'].hidden, true); assert.match(app.elements['dashboard-error'].textContent, /Запись заблокирована/);
      app.elements['nav-library'].fire('click'); app.elements['nav-dashboard'].fire('click'); app.add('Не добавлять');
      assert.equal(app.raw(), raw); assert.equal(app.writes.length, 0);
    });
  }
  test('storage read exception is distinguished from empty library', () => {
    const app = library({ read: true }); assert.equal(app.elements['dashboard-error'].hidden, false);
    assert.equal(app.elements['dashboard-content'].hidden, true); assert.equal(app.writes.length, 0);
  });
  test('all six conditions and zero results do not affect Dashboard or recent chronology', () => {
    const app = library(); const before = summary(app); const metrics = text(app.elements['dashboard-metrics']);
    for (const [id, value] of [['library-search', 'Ничего'], ['record-search', 'Пропуск'], ['filter-status', 'reading'],
      ['filter-year', '2021'], ['filter-category', 'category:ии'], ['library-sort', 'added-asc']]) condition(app, id, value);
    assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 0 из 5');
    app.elements['nav-dashboard'].fire('click'); assert.deepEqual(summary(app), before);
    assert.equal(text(app.elements['dashboard-metrics']), metrics); assert.equal(app.writes.length, 0);
  });
  test('navigation preserves six conditions, global counters, current order and DOM identity', () => {
    const app = library(); condition(app, 'library-search', 'а'); condition(app, 'library-sort', 'title-desc');
    const ids = app.elements.list.children.map((item) => item.dataset.id); const first = card(app); const counter = app.elements.counter.textContent;
    app.elements['nav-library'].fire('click'); app.elements['nav-dashboard'].fire('click'); app.elements['nav-library'].fire('click');
    assert.equal(app.elements['library-search'].value, 'а'); assert.equal(app.elements['library-sort'].value, 'title-desc');
    assert.deepEqual(app.elements.list.children.map((item) => item.dataset.id), ids); assert.equal(card(app), first);
    assert.equal(app.elements.counter.textContent, counter); assert.equal(app.writes.length, 0);
  });
  test('navigation retains add, dirty bibliography, own/other notes and quote/page drafts', () => {
    const app = library(); const ed = edit(app); ed.fields.journal.value = 'Несохранённый журнал';
    app.elements.title.value = 'Несохранённая статья';
    const a = card(app); const b = card(app, 'B');
    const noteA = a.querySelector('.notes-form').querySelector('textarea'); const noteB = b.querySelector('.notes-form').querySelector('textarea');
    const quote = a.querySelector('.quote-form').querySelector('textarea'); const page = a.querySelector('.quote-form').querySelector('input');
    noteA.value = 'Черновик A'; noteB.value = 'Черновик B'; quote.value = 'Черновик цитаты'; page.value = '19'; a.querySelector('.paper-notes').open = true;
    const before = app.raw();
    for (let i = 0; i < 3; i++) { app.elements['nav-dashboard'].fire('click'); app.elements['nav-library'].fire('click'); }
    assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.journal.value, 'Несохранённый журнал');
    assert.equal(app.elements.title.value, 'Несохранённая статья'); assert.equal(noteA.value, 'Черновик A'); assert.equal(noteB.value, 'Черновик B');
    assert.equal(quote.value, 'Черновик цитаты'); assert.equal(page.value, '19'); assert.equal(a.querySelector('.paper-notes').open, true);
    assert.equal(a.querySelector('.notes-form').querySelector('textarea'), noteA); assert.equal(metric(app, 'notes'), '2');
    assert.equal(app.confirmations.length, 0); assert.equal(app.writes.length, 0); assert.equal(app.raw(), before);
  });
  test('existing discard guard remains after returning from Dashboard', () => {
    const app = library({ cancel: true }); const ed = edit(app); ed.fields.title.value = 'Черновик';
    app.elements['nav-dashboard'].fire('click'); app.elements['nav-library'].fire('click'); condition(app, 'library-sort', 'year-asc');
    assert.equal(app.eval('editor'), ed); assert.equal(app.elements['library-sort'].value, 'added-desc'); assert.equal(app.confirmations.length, 1);
  });
  test('recent publications limited to five, newest first, equal dates keep storage index', () => {
    const data = [...fixture(), { ...fixture()[0], id: 'F', doi: '', quotes: [], addedAt: 600 }, { ...fixture()[0], id: 'G', doi: '', quotes: [], addedAt: 600 }];
    const app = library({}, data);
    assert.deepEqual(app.elements['recent-publications'].children.map((item) => item.dataset.id), ['F', 'G', 'A', 'B', 'C']);
    assert.deepEqual(app.state().map((p) => p.id), data.map((p) => p.id)); assert.equal(app.writes.length, 0);
  });
  test('recent item displays title, authors, year, journal, status and local formatted date', () => {
    const app = library(); const item = app.elements['recent-publications'].children[0];
    for (const value of ['Альфа', 'Yann LeCun', '2020', 'Nature', 'Прочитано', app.eval('formatDate(500)')]) assert.ok(text(item).includes(value), value);
    assert.match(item.querySelector('button').attributes['aria-label'], /Альфа/);
  });
  test('recent metadata handles absent authors, year and journal', () => {
    const app = library({}, [{ ...fixture()[0], authors: '', journal: '', year: null }]); const item = app.elements['recent-publications'].children[0];
    assert.match(text(item), /Год не указан · Журнал не указан/); assert.doesNotMatch(text(item), /undefined|null/);
  });
  test('recent link to visible paper focuses original heading, preserves drafts and selection', () => {
    const app = library(); condition(app, 'library-search', 'Альфа'); condition(app, 'library-sort', 'year-asc');
    const ed = edit(app); ed.fields.journal.value = 'Черновик';
    app.elements['nav-dashboard'].fire('click'); app.elements['recent-publications'].children[0].querySelector('button').fire('click');
    assert.equal(app.eval('activeSection'), 'library'); assert.equal(app.eval('document.activeElement'), card(app).querySelector('.paper-title'));
    assert.equal(app.elements['library-search'].value, 'Альфа'); assert.equal(app.elements['library-sort'].value, 'year-asc');
    assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.journal.value, 'Черновик'); assert.equal(app.writes.length, 0);
  });
  test('link to deleted/nonexistent paper cannot change view or write', () => {
    const app = library(); assert.equal(app.eval("showPaperInLibrary('missing')"), false);
    assert.equal(app.eval('activeSection'), 'dashboard'); assert.equal(app.writes.length, 0);
  });
  test('refusing hidden paper reset preserves selection and drafts', () => {
    const app = library({ cancel: true }); condition(app, 'library-search', 'Бета'); condition(app, 'library-sort', 'added-asc');
    const ed = edit(app, 'B'); ed.fields.title.value = 'Черновик B';
    app.elements['nav-dashboard'].fire('click');
    app.elements['recent-publications'].children[0].querySelector('button').fire('click');
    assert.equal(app.eval('activeSection'), 'dashboard');
    assert.equal(app.elements['library-search'].value, 'Бета'); assert.equal(app.elements['library-sort'].value, 'added-asc');
    assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.title.value, 'Черновик B');
    assert.equal(app.confirmations.length, 1); assert.equal(app.writes.length, 0);
  });
  test('saved record search may also hide recent paper without changing data', () => {
    const app = library({ cancel: true }); condition(app, 'record-search', 'несуществующий вывод');
    assert.equal(app.eval("showPaperInLibrary('A')"), false);
    assert.equal(app.confirmations[0], 'Сбросить поиск, фильтры и сортировку, чтобы показать статью?');
    assert.equal(app.elements['record-search'].value, 'несуществующий вывод'); assert.equal(app.writes.length, 0);
  });
  test('TXT export after navigation and active filters includes all saved records and no drafts', () => {
    const app = library(); card(app).querySelector('.notes-form').querySelector('textarea').value = 'НЕСОХРАНЁННЫЙ';
    condition(app, 'library-search', 'Бета'); condition(app, 'filter-status', 'reading'); condition(app, 'library-sort', 'title-desc');
    app.elements['nav-dashboard'].fire('click'); app.elements['nav-library'].fire('click'); app.elements['download-records'].fire('click');
    assert.match(app.blobs[0], /Альфа/); assert.match(app.blobs[0], /Гамма/); assert.match(app.blobs[0], /Страница 12/);
    assert.doesNotMatch(app.blobs[0], /НЕСОХРАНЁННЫЙ/); assert.equal(app.writes.length, 0);
  });
  test('successful save followed by re-open preserves stored bibliography, statuses and notes', () => {
    const app = library(); status(app, 'B', 'done'); const raw = app.raw(); const restarted = open(raw);
    assert.deepEqual(restarted.state(), app.state()); assert.equal(metric(restarted, 'progress'), '60%');
    assert.equal(restarted.writes.length, 0); assert.equal(restarted.eval('activeSection'), 'dashboard');
  });
  test('unsafe-looking titles and categories are rendered as text, without creating markup', () => {
    const app = library({}, [{ ...fixture()[0], title: '<img src=x onerror=alert(1)>', category: '<script>bad()</script>' }]);
    assert.equal(app.elements['recent-publications'].querySelector('h3').textContent, '<img src=x onerror=alert(1)>');
    assert.equal(nodes(app.elements['dashboard-content']).some((item) => item.tagName === 'img' || item.tagName === 'script'), false);
    assert.ok(text(app.elements['category-chart']).includes('<script>bad()</script>'));
  });
  test('dashboard utilities define responsive grids, fixed tables and 44px disclosure controls', () => {
    const app = open(JSON.stringify(fixture()));
    const metrics = app.elements['dashboard-metrics'].className.split(' ');
    for (const utility of ['grid-cols-2', 'lg:grid-cols-4']) {
      assert.ok(metrics.includes(utility), utility);
    }
    const metricTitle = app.elements['dashboard-metrics'].querySelector('dt').className.split(' ');
    assert.ok(metricTitle.includes('flex-col-reverse'));
    assert.ok(metricTitle.includes('sm:flex-row'));
    assert.match(html, /class="dashboard-charts [^"]*xl:grid-cols-3/);
    const chart = app.elements['year-chart'];
    assert.ok(chart.querySelector('summary').className.split(' ').includes('min-h-[44px]'));
    assert.ok(chart.querySelector('table').className.split(' ').includes('table-fixed'));
    assert.doesNotMatch(css, /overflow-x:\s*hidden/);
  });
  test('implemented library table and single modal with only the allowed Tailwind CDN', () => {
    const tailwind = '<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>';
    assert.ok(html.match(/<head>[\s\S]*?<\/head>/)[0].includes(tailwind));
    const faviconNamespace = /(<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,%3Csvg xmlns=')http:\/\/www\.w3\.org\/2000\/svg(?=')/;
    assert.doesNotMatch(html.replace(tailwind, '').replace(faviconNamespace, '$1'), /<canvas\b|id="theme-toggle"|https?:\/\/|(?:src|href)\s*=\s*["']?\/\//i);
    assert.equal((html.match(/<dialog\b/g) || []).length, 1);
    assert.match(html, /id="library-table"/);
    assert.equal((html.match(/<script\b/gi) || []).length, 2);
    assert.match(html, /<script src="script.js"><\/script>/);
  });
  test('accept hidden target resets all six conditions and accepted values without writing', () => {
    const app = library(); const before = app.raw();
    for (const [id, value] of [['library-search', 'Гамма'], ['record-search', 'Вывод C'], ['filter-status', 'toread'],
      ['filter-year', 'missing'], ['filter-category', 'missing'], ['library-sort', 'year-asc']]) condition(app, id, value);
    assert.equal(card(app).hidden, true);
    app.elements['recent-publications'].children[0].querySelector('button').fire('click');
    assert.equal(app.eval('activeSection'), 'library'); assert.equal(card(app).hidden, false);
    assert.deepEqual(JSON.parse(app.eval('JSON.stringify(conditionInputs.map(input => input.value))')), ['', '', '', '', '', 'added-desc']);
    assert.deepEqual(JSON.parse(app.eval('JSON.stringify([...acceptedConditions.values()])')), ['', '', '', '', '', 'added-desc']);
    assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 5 из 5');
    assert.equal(app.elements['library-navigation-message'].textContent, 'Отбор сброшен, чтобы показать статью.');
    assert.equal(app.confirmations.length, 1); assert.equal(app.writes.length, 0); assert.equal(app.raw(), before);
  });
  for (const [id, value] of [['library-search', 'Бета'], ['record-search', 'Вывод C'], ['filter-status', 'reading'],
    ['filter-year', '2021'], ['filter-category', 'category:биология']]) {
    test(`hidden target due to ${id} requires consent and becomes visible`, () => {
      const app = library(); condition(app, id, value);
      assert.equal(card(app).hidden, true); assert.equal(app.eval("showPaperInLibrary('A')"), true);
      assert.equal(card(app).hidden, false); assert.equal(app.elements[id].value, '');
      assert.equal(app.confirmations.length, 1); assert.equal(app.writes.length, 0);
    });
  }
  test('refusal preserves current focus, section, all conditions, nodes, storage and displayed statistics', () => {
    const app = library({ cancel: true }); condition(app, 'library-search', 'Бета'); condition(app, 'library-sort', 'title-desc');
    const before = app.raw(); const original = card(app); const metrics = text(app.elements['dashboard-metrics']);
    const button = app.elements['recent-publications'].children[0].querySelector('button'); button.focus();
    const conditions = app.eval('JSON.stringify(conditionInputs.map(input => input.value))');
    button.fire('click');
    assert.equal(app.eval('document.activeElement'), button); assert.equal(app.eval('activeSection'), 'dashboard');
    assert.equal(app.eval('JSON.stringify(conditionInputs.map(input => input.value))'), conditions);
    assert.equal(card(app), original); assert.equal(card(app).dataset.navigationTarget, undefined);
    assert.equal(text(app.elements['dashboard-metrics']), metrics); assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
  });
  test('accept reset then refuse discarding bibliography changes is fully atomic', () => {
    const app = library({ confirm: (question) => question.startsWith('Сбросить поиск,') });
    condition(app, 'library-search', 'Бета'); condition(app, 'library-sort', 'added-asc');
    const ed = edit(app, 'B'); ed.fields.title.value = 'Нужно сохранить';
    const note = card(app, 'B').querySelector('.notes-form').querySelector('textarea'); note.value = 'Черновик заметки';
    app.elements['nav-dashboard'].fire('click'); const before = app.raw();
    const values = app.eval('JSON.stringify([...acceptedConditions.values()])');
    assert.equal(app.eval("showPaperInLibrary('A')"), false);
    assert.deepEqual(app.confirmations, ['Сбросить поиск, фильтры и сортировку, чтобы показать статью?', 'Отменить несохранённые изменения?']);
    assert.equal(app.eval('activeSection'), 'dashboard'); assert.equal(app.eval('editor'), ed); assert.equal(ed.host.hidden, false);
    assert.equal(ed.fields.title.value, 'Нужно сохранить'); assert.equal(note.value, 'Черновик заметки');
    assert.equal(app.elements['library-search'].value, 'Бета'); assert.equal(app.elements['library-sort'].value, 'added-asc');
    assert.equal(app.eval('JSON.stringify([...acceptedConditions.values()])'), values);
    assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
  });
  test('separate agreement to discard closes only bibliography editor and retains other drafts', () => {
    const app = library(); condition(app, 'library-search', 'Бета');
    const ed = edit(app, 'B'); ed.fields.journal.value = 'Правка для сброса';
    app.elements.authors.value = 'Правка автора для сброса';
    const noteA = card(app).querySelector('.notes-form').querySelector('textarea'); noteA.value = 'Черновик A';
    const noteB = card(app, 'B').querySelector('.notes-form').querySelector('textarea'); noteB.value = 'Черновик B';
    const quote = card(app).querySelector('.quote-form'); quote.querySelector('textarea').value = 'Несохранённая цитата'; quote.querySelector('input').value = '99';
    card(app).querySelector('.paper-notes').open = true;
    app.elements['nav-dashboard'].fire('click'); const before = app.raw();
    assert.equal(app.eval("showPaperInLibrary('A')"), true);
    assert.equal(app.confirmations.length, 2); assert.equal(app.eval('editor'), null); assert.equal(ed.host.hidden, true);
    assert.equal(app.elements.title.value, ''); assert.equal(app.elements.authors.value, ''); assert.equal(app.elements['paper-modal'].open, false);
    assert.equal(noteA.value, 'Черновик A'); assert.equal(noteB.value, 'Черновик B');
    assert.equal(quote.querySelector('textarea').value, 'Несохранённая цитата'); assert.equal(quote.querySelector('input').value, '99');
    assert.equal(card(app).querySelector('.paper-notes').open, true); assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
  });
  test('visible target never asks confirmation and preserves dirty bibliography and sort', () => {
    const app = library({ cancel: true }); condition(app, 'library-search', 'Альфа'); condition(app, 'library-sort', 'year-asc');
    const ed = edit(app); ed.fields.title.value = 'Черновик'; app.elements['nav-dashboard'].fire('click');
    assert.equal(app.eval("showPaperInLibrary('A')"), true);
    assert.equal(app.confirmations.length, 0); assert.equal(app.eval('editor'), ed);
    assert.equal(app.elements['library-sort'].value, 'year-asc'); assert.equal(app.elements['library-search'].value, 'Альфа');
    assert.equal(card(app).dataset.navigationTarget, 'true'); assert.equal(app.writes.length, 0);
  });
  test('target focus/scroll uses original heading and highlighting moves to only the latest card', () => {
    const app = library(); const a = card(app); const b = card(app, 'B');
    app.eval("showPaperInLibrary('A')"); assert.equal(a.dataset.navigationTarget, 'true');
    app.eval("showPaperInLibrary('B')"); assert.equal(a.dataset.navigationTarget, undefined); assert.equal(b.dataset.navigationTarget, 'true');
    const heading = b.querySelector('.paper-title');
    assert.equal(app.eval('document.activeElement'), heading); assert.equal(heading.attributes.tabindex, '-1');
    assert.equal(heading.scrollCalls[0].block, 'start'); assert.equal(heading.scrollCalls[0].behavior, 'auto');
    assert.equal(app.elements.list.children.find(item => item.dataset.id === 'B'), b); assert.equal(app.writes.length, 0);
  });
  test('clean editor needs only selection agreement and remains saved unchanged', () => {
    const app = library(); condition(app, 'library-search', 'Бета'); edit(app, 'B'); app.elements['nav-dashboard'].fire('click');
    const before = app.raw(); app.eval("showPaperInLibrary('A')");
    assert.equal(app.confirmations.length, 1); assert.equal(app.eval('editor'), null); assert.equal(app.raw(), before);
  });
  test('each metric has a distinct local decorative SVG and its accessible label and number', () => {
    const app = library(); const paths = [];
    for (const tile of app.elements['dashboard-metrics'].children) {
      const svg = tile.querySelector('svg'); assert.equal(svg.attributes['aria-hidden'], 'true'); assert.equal(svg.attributes.focusable, 'false');
      assert.ok(tile.querySelector('dt').querySelector('span').textContent); assert.ok(tile.querySelector('dd').textContent);
      paths.push(svg.querySelector('path').attributes.d);
    }
    assert.equal(new Set(paths).size, 8);
  });
  test('year labels stay outside the scalable bars and the full table preserves counts', () => {
    const chart = library().elements['year-chart'];
    for (const row of chart.querySelector('.year-bars').children) {
      const label = row.querySelector('.year-bar-label');
      assert.ok(label.querySelector('span').textContent);
      assert.ok(Number(label.querySelector('strong').textContent) > 0);
      assert.ok(label.className.split(' ').includes('text-[.85rem]'));
      assert.equal(row.querySelector('svg').querySelector('text'), null);
    }
    assert.equal(chart.querySelector('tbody').children.reduce((sum, row) => sum + Number(row.querySelector('td').textContent), 0), 5);
  });
  test('compact grids stretch chart cards by row, stack on phone and preserve long category wrapping', () => {
    const app = open(JSON.stringify(fixture()));
    assert.match(html, /class="dashboard-charts [^"]*items-stretch[^"]*md:grid-cols-2/);
    assert.match(html, /class="dashboard-chart [^"]*flex min-w-0 flex-col/);
    const label = app.elements['category-chart'].querySelector('.category-bar-label').querySelector('span');
    assert.ok(label.className.split(' ').includes('[overflow-wrap:anywhere]'));
    assert.ok(app.elements.list.querySelector('.paper').className.split(' ').includes('data-[navigation-target=true]:outline-2'));
    assert.ok(app.elements['reading-progress'].className.split(' ').includes('h-2'));
  });
  return { passed: results.filter((r) => r.passed).length, total: results.length, results };
}
module.exports = run;
if (require.main === module) {
  const report = run(); console.log(JSON.stringify(report, null, 2));
  if (report.passed !== report.total) process.exitCode = 1;
}
