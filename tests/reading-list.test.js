'use strict';

// Изолированные данные и DOM, без доступа к реальному профилю/хранилищу.
// Запуск: node tests/reading-list.test.js. Геометрия и нативный фокус требуют Chrome.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, extended } = require('./model-data.test.js').helpers;
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const fixture = () => [extended(), {
  ...extended(), id: 'B', title: 'CRISPR', doi: '10.1234/b', authors: 'Martin Jinek', year: 2012,
  journal: 'Science', category: 'Биология', status: 'done', conclusions: 'Вывод B', quotes: [{ id: 'quote-B', text: 'Цитата B', page: 25 }],
}, {
  ...extended(), id: 'C', title: 'Quantum', doi: '', authors: 'Frank Arute', year: 2019, journal: 'Nature',
  category: 'Физика', status: 'toread', conclusions: '', quotes: [],
}, { id: 'old', title: 'Старая статья', addedAt: 1 }];
function app(faults = {}, data = fixture()) { const a = open(JSON.stringify(data), faults); a.elements['nav-reading'].fire('click'); return a; }
function entry(a, id = 'paper-A') { return a.eval(`readingEntries.get(${JSON.stringify(id)})`); }
function card(a, id = 'paper-A') { return a.eval(`paperCard(${JSON.stringify(id)})`); }
function records(a, id = 'paper-A') { return a.eval(`getNotesComponent(${JSON.stringify(id)})`); }
function ids(a, status) { return a.elements[`reading-list-${status}`].children.map(n => n.dataset.id); }
function input(field, value) { field.value = value; field.fire('input'); }
function status(a, value, id = 'paper-A') { const field = entry(a, id).select; field.focus(); field.value = value; field.fire('change'); }
function condition(a, id, value) { a.elements[id].value = value; a.elements[id].fire(id.includes('search') ? 'input' : 'change'); }
function enter(a, id = 'paper-A') { entry(a, id).open.focus(); entry(a, id).open.fire('click'); }
function back(a) { a.elements['workspace-back'].fire('click'); }
function all(node) { return [node, ...node.children.flatMap(all)]; }
function unload(a) { return a.eval("(() => { const e = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } }; window.listeners.beforeunload.forEach(fn => fn(e)); return e; })()"); }
function run() {
  const results = [];
  const test = (name, fn) => { try { fn(); results.push({ name, passed: true }); } catch (e) { results.push({ name, passed: false, error: e.stack }); } };
  test('Reading List is implemented in existing registry and navigation without future stubs', () => {
    const a = app(); assert.equal(a.eval('activeSection'), 'reading'); assert.equal(a.elements['reading-view'].hidden, false);
    assert.equal(a.elements['library-view'].hidden, true); assert.equal(a.elements['dashboard-view'].hidden, true);
    assert.equal(a.elements['nav-reading'].attributes['aria-current'], 'page'); assert.equal(a.elements['nav-library'].hasAttribute('aria-current'), false);
    assert.equal(a.elements['nav-reading'].attributes['aria-controls'], 'reading-view');
    assert.equal(a.elements['main-content'].attributes['aria-labelledby'], 'reading-heading'); assert.equal(a.eval('document.title'), 'Список чтения — Research Paper Tracker');
    assert.equal(a.eval('document.activeElement') === a.elements['reading-heading'], true); assert.equal(a.eval('APP_SECTIONS.reading.available'), true);
    assert.equal(a.eval('APP_SECTIONS.notes.available'), false); assert.equal(a.writes.length, 0);
  });
  test('startup preserves raw legacy/extended storage, IDs and unknown fields without writing', () => {
    const data = fixture(); const raw = JSON.stringify(data); const a = open(raw); a.elements['nav-reading'].fire('click');
    assert.equal(a.raw(), raw); assert.equal(a.state()[0].id, data[0].id); assert.deepEqual(a.state()[0].quotes, data[0].quotes);
    assert.deepEqual(a.state()[0].extraPaper, data[0].extraPaper); assert.equal(a.writes.length, 0);
    assert.equal(a.eval('recordDrafts.size'), 4); assert.equal(a.eval('readingEntries.size'), 4);
  });
  test('board partitions all articles exactly once and uses raw storage order within columns', () => {
    const a = app(); assert.deepEqual(ids(a, 'toread'), ['C', 'old']); assert.deepEqual(ids(a, 'reading'), ['paper-A']); assert.deepEqual(ids(a, 'done'), ['B']);
    const boardIds = ['toread', 'reading', 'done'].flatMap(s => ids(a, s)); assert.equal(boardIds.length, 4); assert.equal(new Set(boardIds).size, 4);
    assert.equal(a.writes.length, 0);
  });
  test('counts and progress use Dashboard formulas for the entire saved library', () => {
    const a = app(); for (const [key, expected] of [['toread', '2'], ['reading', '1'], ['done', '1']]) assert.equal(a.elements[`reading-count-${key}`].textContent, expected);
    assert.equal(a.elements['reading-total'].textContent, 'Всего статей: 4'); assert.equal(a.elements['reading-board-summary'].textContent, 'Прочитано 1 из 4 статей');
    assert.equal(a.elements['reading-board-percent'].textContent, '25%'); assert.equal(a.elements['reading-board-progress'].value, a.elements['reading-progress'].value);
    assert.equal(a.eval('dashboardSummary(papers).progress'), 25);
  });
  test('board has full metadata when supplied and no empty optional rows on old article', () => {
    const a = app(); const e = entry(a); assert.equal(e.title.textContent, 'Deep learning');
    for (const value of ['Yann LeCun', '2015', 'Nature', 'ИИ']) assert.ok(e.metadata.children.some(n => n.textContent.includes(value)));
    assert.equal(entry(a, 'old').metadata.children.length, 0); assert.equal(entry(a, 'old').metadata.querySelector('p'), null);
    assert.equal(entry(a, 'old').select.value, 'toread'); assert.equal(a.writes.length, 0);
  });
  test('long names remain complete in DOM/tooltips and full Workspace source, literal markup stays text', () => {
    const data = fixture(); data[0].title = '<img src=x> ' + 'Длинный научный источник '.repeat(20); data[0].authors = 'Первый; Второй; Третий; Четвёртый';
    const a = app({}, data); assert.equal(entry(a).title.textContent, data[0].title); assert.equal(entry(a).title.attributes.title, data[0].title);
    assert.equal(entry(a).metadata.children[0].attributes.title, data[0].authors); enter(a);
    assert.equal(card(a).querySelector('.paper-title').textContent, data[0].title); assert.equal(all(a.elements['reading-view']).some(n => n.tagName === 'img'), false);
  });
  test('library searches, all filters, sort and mode do not restrict board or change its statistics', () => {
    const a = app(); a.elements['nav-library'].fire('click');
    for (const [id, value] of [['library-search', 'НЕСУЩЕСТВУЮЩЕЕ'], ['record-search', 'не найдено'], ['filter-status', 'reading'], ['filter-year', '2015'], ['filter-category', 'category:ии'], ['library-sort', 'title-desc']]) condition(a, id, value);
    a.elements['view-table'].fire('click'); a.elements['nav-reading'].fire('click');
    assert.equal(a.elements['search-result'].textContent, 'Найдено статей: 0 из 4'); assert.deepEqual(ids(a, 'toread'), ['C', 'old']); assert.deepEqual(ids(a, 'reading'), ['paper-A']); assert.deepEqual(ids(a, 'done'), ['B']);
    assert.equal(a.elements['reading-board-percent'].textContent, '25%'); assert.equal(a.elements['reading-total'].textContent, 'Всего статей: 4'); assert.equal(a.writes.length, 0);
  });
  for (const initial of ['toread', 'reading', 'done']) for (const next of ['toread', 'reading', 'done'].filter(s => s !== initial)) {
    test(`${initial} to ${next}: one protected write updates group, every projection and preserves records`, () => {
      const data = fixture(); data[0].status = initial; const a = app({}, data); const before = a.state()[0]; const e = entry(a); status(a, next);
      assert.deepEqual(a.state()[0], { ...before, status: next }); assert.equal(a.writes.length, 1);
      assert.equal(e.root.parentElement === a.elements[`reading-list-${next}`], true); assert.ok(!ids(a, initial).includes('paper-A'));
      assert.equal(card(a).querySelector('select').value, next); assert.equal(card(a).dataset.status, next);
      assert.equal(a.eval("tableRows.get('paper-A').select.value"), next); assert.equal(a.eval("mobileRows.get('paper-A').select.value"), next);
      const summary = JSON.parse(a.eval('JSON.stringify(dashboardSummary(papers))'));
      for (const key of ['toread', 'reading', 'done']) assert.equal(a.elements[`reading-count-${key}`].textContent, String(summary.statuses[key]));
      assert.equal(a.elements['reading-board-progress'].value, summary.progress); assert.equal(a.elements['reading-progress'].value, summary.progress);
      assert.equal(a.eval('document.activeElement') === e.select, true); assert.equal(a.eval('activeSection'), 'reading');
    });
  }
  test('card remains in old group at the moment setItem is called, moves only after success', () => {
    const faults = {}; const a = app(faults); let observed;
    Object.defineProperty(faults, 'write', { get() { observed = entry(a).root.parentElement.id; return false; } });
    status(a, 'done'); assert.equal(observed, 'reading-list-reading'); assert.equal(entry(a).root.parentElement.id, 'reading-list-done'); assert.equal(a.writes.length, 1);
  });
  test('write failure rolls select back, leaves groups/model/counts intact and gives visible error', () => {
    const a = app(); const before = a.raw(); const e = entry(a); a.faults.write = true; status(a, 'done');
    assert.equal(a.raw(), before); assert.equal(a.writes.length, 0); assert.equal(e.select.value, 'reading'); assert.equal(e.root.parentElement.id, 'reading-list-reading');
    assert.equal(a.elements['reading-count-reading'].textContent, '1'); assert.equal(a.elements['reading-count-done'].textContent, '1'); assert.equal(a.elements['reading-board-progress'].value, 25);
    assert.equal(e.message.dataset.error, 'true'); assert.match(e.message.textContent, /Не удалось сохранить/); assert.ok(e.message.getClientRects().length);
    assert.equal(a.eval('document.activeElement') === e.select, true);
  });
  test('retry after write error saves once, clears error and preserves all independent drafts', () => {
    const a = app(); input(records(a).note, 'Черновик A'); input(records(a).quoteText, 'Цитата черновик'); input(records(a).page, '99'); input(records(a, 'B').note, 'Черновик B');
    a.faults.write = true; status(a, 'done'); a.faults.write = false; status(a, 'done');
    assert.equal(a.writes.length, 1); assert.equal(a.state()[0].status, 'done'); assert.equal(entry(a).message.dataset.error, 'false');
    assert.equal(records(a).note.value, 'Черновик A'); assert.equal(records(a).quoteText.value, 'Цитата черновик'); assert.equal(records(a).page.value, '99'); assert.equal(records(a, 'B').note.value, 'Черновик B');
    assert.equal(a.state()[0].quotes[0].id, 'quote-A'); assert.equal(a.state()[1].quotes[0].id, 'quote-B');
  });
  test('status change with hidden canonical card never focuses hidden library search', () => {
    const a = app(); condition(a, 'filter-status', 'reading'); const e = entry(a); status(a, 'done');
    assert.equal(card(a).hidden, true); assert.equal(a.eval('document.activeElement') === e.select, true); assert.equal(a.elements['library-search'].focused, undefined);
    assert.equal(a.elements['search-result'].textContent, 'Найдено статей: 0 из 4'); assert.equal(a.eval('activeSection'), 'reading');
  });
  test('Workspace open and back keep board nodes, focus, scroll and all library state', () => {
    const a = app(); a.elements['view-table'].fire('click');
    for (const [id, value] of [['library-search', 'CRISPR'], ['record-search', 'Вывод B'], ['filter-status', 'done'], ['filter-year', '2012'], ['filter-category', 'category:биология'], ['library-sort', 'year-asc']]) condition(a, id, value);
    const before = a.raw(); const values = a.eval('JSON.stringify(conditionInputs.map(i => i.value))'); const e = entry(a); const c = records(a);
    a.eval('window.scrollX = 0; window.scrollY = 870; window.scrollTo = value => { window.lastScroll = value; }'); enter(a);
    assert.equal(a.eval('detailPaperId'), 'paper-A'); assert.equal(a.eval('workspaceReturn.section'), 'reading'); assert.equal(a.elements['workspace-back'].textContent, '← Назад к списку чтения');
    assert.equal(a.elements['workspace-back'].attributes['aria-controls'], 'reading-view'); assert.equal(a.confirmations.length, 0); assert.equal(records(a) === c, true);
    back(a); assert.equal(a.eval('activeSection'), 'reading'); assert.equal(a.elements['reading-view'].hidden, false);
    assert.equal(a.elements['nav-reading'].attributes['aria-current'], 'page'); assert.equal(entry(a) === e, true); assert.equal(a.eval('document.activeElement') === e.open, true);
    assert.equal(a.eval('window.lastScroll.top'), 870); assert.equal(a.eval('JSON.stringify(conditionInputs.map(i => i.value))'), values); assert.equal(a.eval('libraryMode'), 'table');
    assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
  });
  test('changing status in Workspace moves source on hidden board and return focuses new group without old scroll', () => {
    const a = app(); a.eval('window.scrollY = 1800; window.scrollTo = value => { window.lastScroll = value; }'); enter(a);
    const select = card(a).querySelector('select'); select.value = 'done'; a.elements['library-detail-content'].fire('change', select);
    assert.equal(entry(a).select.value, 'done'); assert.equal(entry(a).root.parentElement.id, 'reading-list-done'); back(a);
    assert.equal(a.eval('activeSection'), 'reading'); assert.equal(a.eval('document.activeElement') === entry(a).open, true); assert.equal(a.eval('window.lastScroll'), undefined);
    assert.equal(a.elements['reading-board-progress'].value, 50); assert.equal(a.writes.length, 1);
  });
  test('A to B to A through board uses one component per article and never mixes drafts', () => {
    const a = app(); const c = records(a); const b = records(a, 'B'); enter(a); input(c.note, 'A черновик'); input(c.quoteText, 'A цитата'); input(c.page, '0012'); back(a);
    enter(a, 'B'); input(b.note, 'B черновик'); input(b.quoteText, 'B цитата'); input(b.page, '25'); back(a); enter(a);
    assert.equal(records(a) === c, true); assert.equal(c.note.value, 'A черновик'); assert.equal(c.quoteText.value, 'A цитата'); assert.equal(c.page.value, '0012');
    assert.equal(b.note.value, 'B черновик'); assert.equal(b.quoteText.value, 'B цитата'); assert.equal(b.page.value, '25');
    assert.equal(all(a.elements['reading-view']).filter(n => n.tagName === 'form').length, 0);
    assert.equal(all(a.eval('document.body')).filter(n => n.className === 'notes-form').length, 4); assert.equal(all(a.eval('document.body')).filter(n => n.className === 'quote-form').length, 4); assert.equal(a.writes.length, 0);
  });
  test('saving records through Workspace updates Dashboard without rebuilding Reading List forms', () => {
    const a = app(); const e = entry(a, 'C'); enter(a, 'C'); const c = records(a, 'C'); input(c.note, 'Вывод C'); c.noteForm.fire('submit'); input(c.quoteText, 'Цитата C'); input(c.page, '17'); c.quoteForm.fire('submit'); back(a);
    assert.equal(entry(a, 'C') === e, true); assert.equal(a.eval('activeSection'), 'reading'); assert.equal(a.eval('dashboardSummary(papers).notes'), 3); assert.equal(a.eval('dashboardSummary(papers).quotes'), 3);
    assert.equal(a.elements['reading-board-progress'].value, 25); assert.equal(a.state()[2].conclusions, 'Вывод C'); assert.equal(a.state()[2].quotes[0].page, 17);
  });
  test('modal bibliography/status edit updates Reading List metadata and preserves record IDs/drafts', () => {
    const a = app(); enter(a); const before = a.state()[0]; input(records(a).note, 'Не терять');
    card(a).querySelector('.paper-actions').children.find(n => n.textContent === 'Редактировать').fire('click');
    a.elements.title.value = 'Новое название'; a.elements.authors.value = 'Новый автор'; a.elements.category.value = 'Физика'; a.elements['paper-status'].value = 'done'; a.elements['paper-form'].fire('submit');
    back(a); assert.equal(entry(a).title.textContent, 'Новое название'); assert.ok(entry(a).metadata.children.some(n => n.textContent === 'Категория: Физика'));
    assert.equal(entry(a).select.value, 'done'); assert.equal(a.state()[0].id, before.id); assert.equal(a.state()[0].addedAt, before.addedAt); assert.deepEqual(a.state()[0].quotes, before.quotes); assert.equal(records(a).note.value, 'Не терять');
  });
  test('adding from Reading List updates board without changing current section or old drafts', () => {
    const a = app(); input(records(a).note, 'Оставить'); a.elements['add-paper-shortcut'].fire('click'); a.elements.title.value = 'Новая статья'; a.elements['paper-form'].fire('submit');
    assert.equal(a.eval('activeSection'), 'reading'); assert.equal(a.elements['reading-total'].textContent, 'Всего статей: 5'); assert.equal(a.elements['reading-count-toread'].textContent, '3');
    assert.equal(a.elements['reading-board-percent'].textContent, '20%'); assert.equal(entry(a, a.state()[0].id).title.textContent, 'Новая статья'); assert.equal(records(a).note.value, 'Оставить'); assert.equal(a.writes.length, 1);
  });
  test('delete source from Workspace returns to Reading List and clears only its projections/draft', () => {
    const a = app(); input(records(a, 'B').note, 'Оставить B'); enter(a); const button = card(a).querySelector('.btn-delete[data-id]'); a.elements['library-detail-content'].fire('click', button);
    assert.equal(a.eval('activeSection'), 'reading'); assert.equal(a.eval("readingEntries.has('paper-A')"), false); assert.equal(a.eval("getNotesComponent('paper-A')"), null);
    assert.equal(a.elements['reading-total'].textContent, 'Всего статей: 3'); assert.equal(records(a, 'B').note.value, 'Оставить B'); assert.equal(a.eval('document.activeElement') === a.elements['reading-heading'], true);
  });
  for (const faults of [{ write: true }, { cancel: true }]) test(`source deletion ${faults.write ? 'failure' : 'refusal'} leaves board projection and Workspace intact`, () => {
    const a = app(faults); const before = a.raw(); const e = entry(a); enter(a); input(records(a).note, 'Черновик');
    a.elements['library-detail-content'].fire('click', card(a).querySelector('.btn-delete[data-id]'));
    assert.equal(a.eval('workspaceOpen'), true); assert.equal(entry(a) === e, true); assert.equal(a.raw(), before); assert.equal(a.writes.length, 0); assert.equal(records(a).note.value, 'Черновик');
  });
  test('deleting last source returns to empty board, no phantom counts or draft warning', () => {
    const a = app({}, [fixture()[0]]); enter(a); a.elements['library-detail-content'].fire('click', card(a).querySelector('.btn-delete[data-id]'));
    assert.equal(a.eval('activeSection'), 'reading'); assert.equal(a.elements['reading-empty'].hidden, false); assert.equal(a.elements['reading-board'].hidden, true);
    assert.equal(a.eval('readingEntries.size'), 0); assert.equal(a.elements['reading-board-percent'].textContent, '0%'); assert.equal(unload(a).defaultPrevented, false);
  });
  for (const raw of [null, '[]']) test(`${raw === null ? 'new' : 'empty saved'} library has true zero metrics and clear empty state without writes`, () => {
    const a = open(raw); a.elements['nav-reading'].fire('click'); assert.equal(a.elements['reading-error'].hidden, true); assert.equal(a.elements['reading-empty'].hidden, false);
    assert.equal(a.elements['reading-board'].hidden, true); assert.equal(a.elements['reading-board-progress'].value, 0); assert.equal(a.elements['reading-board-summary'].textContent, 'Прочитано 0 из 0 статей');
    assert.equal(a.elements['reading-total'].textContent, 'Всего статей: 0'); for (const key of ['toread', 'reading', 'done']) assert.equal(a.elements[`reading-count-${key}`].textContent, '0');
    assert.equal(a.raw(), raw); assert.equal(a.writes.length, 0);
  });
  for (const value of ['toread', 'reading', 'done']) test(`single ${value} group shows other empty columns and proper percentage`, () => {
    const data = fixture().slice(0, 1); data[0].status = value; const a = app({}, data);
    for (const key of ['toread', 'reading', 'done']) assert.equal(a.elements[`reading-empty-${key}`].hidden, key === value);
    assert.equal(a.elements['reading-board-progress'].value, value === 'done' ? 100 : 0); assert.equal(a.elements['reading-board'].hidden, false);
  });
  for (const [raw, faults] of [['{broken', {}], ['{}', {}], [JSON.stringify(fixture()), { read: true }]]) test(`unreadable library ${raw.slice(0, 10)} read=${Boolean(faults.read)} shows error instead of false empty board`, () => {
    const a = open(raw, faults); a.elements['nav-reading'].fire('click'); assert.equal(a.elements['reading-error'].hidden, false); assert.match(a.elements['reading-error'].textContent, /Не удалось прочитать/);
    assert.equal(a.elements['reading-content'].hidden, true); assert.equal(a.eval('readingEntries.size'), 0); assert.equal(a.raw(), raw); assert.equal(a.writes.length, 0);
  });
  test('repeated navigation reuses card/action/select nodes with single event handlers and unique DOM IDs', () => {
    const a = app(); const e = entry(a); for (let i = 0; i < 5; i++) { a.elements['nav-dashboard'].fire('click'); a.elements['nav-library'].fire('click'); a.elements['nav-reading'].fire('click'); }
    assert.equal(entry(a) === e, true); assert.equal(e.open.listeners.click.length, 1); assert.equal(e.select.listeners.change.length, 1);
    const ids = all(a.eval('document.body')).map(n => n.id).filter(Boolean); assert.equal(ids.length, new Set(ids).size); assert.equal(a.writes.length, 0);
  });
  test('Reading List navigation and mutations retain beforeunload protection for every hidden draft', () => {
    const a = app(); assert.equal(unload(a).defaultPrevented, false); input(records(a).note, 'Черновик'); input(records(a, 'B').page, '20'); status(a, 'done');
    assert.equal(unload(a).defaultPrevented, true); enter(a); back(a); assert.equal(unload(a).defaultPrevented, true);
    input(records(a).note, a.state()[0].conclusions); input(records(a, 'B').page, ''); assert.equal(unload(a).defaultPrevented, false);
  });
  test('TXT and records search still use all saved records, never Reading List or workspace drafts', () => {
    const a = app(); input(records(a).note, 'НЕЭКСПОРТИРУЕМЫЙ'); input(records(a, 'B').quoteText, 'ЦИТАТАЧЕРНОВИК'); status(a, 'done');
    condition(a, 'library-search', 'неттакойстатьи'); a.elements['download-records'].fire('click');
    assert.match(a.blobs[0], /Нейросети/); assert.match(a.blobs[0], /CRISPR/); assert.match(a.blobs[0], /Страница 12/); assert.match(a.blobs[0], /Страница 25/);
    assert.doesNotMatch(a.blobs[0], /НЕЭКСПОРТИРУЕМЫЙ|ЦИТАТАЧЕРНОВИК/); assert.equal(a.elements['reading-total'].textContent, 'Всего статей: 4'); assert.equal(a.writes.length, 1);
  });
  test('F5-equivalent reload retains statuses and record IDs but not in-memory UI/drafts', () => {
    const a = app(); status(a, 'done'); input(records(a).note, 'Черновик'); const b = open(a.raw()); b.elements['nav-reading'].fire('click');
    assert.equal(b.state()[0].status, 'done'); assert.equal(entry(b).root.parentElement.id, 'reading-list-done'); assert.equal(b.state()[0].quotes[0].id, 'quote-A');
    assert.notEqual(records(b).note.value, 'Черновик'); assert.equal(b.writes.length, 0);
  });
  test('reading view is labelled and controls have native keyboard semantics and live error descriptions', () => {
    const a = app(); const e = entry(a); assert.equal(a.elements['reading-view'].attributes['aria-labelledby'], 'reading-heading');
    for (const value of ['toread', 'reading', 'done']) { const list = a.elements[`reading-list-${value}`]; assert.equal(list.tagName, 'ul'); assert.ok(list.attributes['aria-label']); }
    assert.equal(e.root.tagName, 'li'); assert.equal(e.title.tagName, 'h3'); assert.equal(e.open.tagName, 'button'); assert.equal(e.open.type, 'button');
    assert.equal(e.open.attributes['aria-label'], 'Открыть статью: Deep learning'); assert.equal(e.select.attributes['aria-label'], 'Статус чтения: Deep learning');
    assert.equal(e.select.attributes['aria-describedby'], e.message.id); assert.equal(e.message.attributes.role, 'status');
    assert.equal(a.elements['reading-board-progress'].attributes['aria-describedby'], 'reading-board-summary');
  });
  test('responsive board defines three/two/one columns, wrapped mobile nav and 44px controls', () => {
    assert.match(css, /\.reading-board\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
    assert.match(css, /@media \(min-width: 1024px\)\s*\{\s*\.reading-board\s*\{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
    assert.match(css, /@media \(min-width: 1280px\)\s*\{\s*\.reading-board\s*\{[^}]*repeat\(3, minmax\(0, 1fr\)\)/);
    const navigation = html.match(/class="app-navigation ([^"]+)"/)[1].split(' ');
    assert.ok(navigation.includes('[@media(max-width:767px)]:flex'));
    assert.ok(navigation.includes('[@media(max-width:767px)]:flex-wrap'));
    assert.match(css, /\.reading-item button, \.reading-item select\s*\{[^}]*min-width: 44px; min-height: 44px/);
    for (const key of ['toread', 'reading', 'done']) assert.match(css, new RegExp('var\\(--status-'+key+'\\)'));
    assert.match(css, /:focus-visible\s*\{[^}]*outline:/); assert.doesNotMatch(css, /overflow-x:\s*hidden/);
  });
  test('conditional search/drag-and-drop are absent; board has only real status/open actions', () => {
    const a = app(); assert.equal(all(a.elements['reading-view']).some(n => n.tagName === 'input' || n.attributes.draggable === 'true'), false);
    assert.equal(all(entry(a).root).filter(n => n.tagName === 'button').length, 1); assert.equal(all(entry(a).root).filter(n => n.tagName === 'select').length, 1);
  });
  return { passed: results.filter(r => r.passed).length, total: results.length, results };
}
module.exports = run;
if (require.main === module) { const r = run(); console.log(JSON.stringify(r, null, 2)); if (r.passed !== r.total) process.exitCode = 1; }
