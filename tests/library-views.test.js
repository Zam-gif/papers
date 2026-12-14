'use strict';
// Изолированный DOM/localStorage; запуск: node tests/library-views.test.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, extended } = require('./model-data.test.js').helpers;
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const data = () => [
  { ...extended(), addedAt: 1000 },
  { ...extended(), id: 'B', title: 'CRISPR', doi: '10.1234/crispr', authors: 'Martin Jinek', year: 2012, journal: 'Science', category: 'Биология', status: 'done', quotes: [], conclusions: 'Нужно больше данных', addedAt: 2000 },
  { ...extended(), id: 'C', title: 'Quantum', doi: '', authors: 'Frank Arute', year: 2019, category: 'Физика', status: 'toread', quotes: [], conclusions: '', addedAt: 3000 },
  { id: 'D', title: 'Обзор', addedAt: 4000 },
];
function app(faults = {}, records = data()) { const a = open(JSON.stringify(records), faults); a.elements['nav-library'].fire('click'); return a; }
function mode(a, value) { a.elements[`view-${value}`].fire('click'); }
function card(a, id = 'paper-A') { return a.eval(`paperCard(${JSON.stringify(id)})`); }
function row(a, id = 'paper-A', mobile = false) { return a.eval(`${mobile ? 'mobileRows' : 'tableRows'}.get(${JSON.stringify(id)})`); }
function action(a, key, id = 'paper-A', mobile = false) { row(a, id, mobile).actions[key].fire('click'); }
function condition(a, id, value) { a.elements[id].value = value; a.elements[id].fire(id.includes('search') ? 'input' : 'change'); }
function ids(a, mobile = false) { return a.elements[mobile ? 'library-mobile-rows' : 'library-table-body'].children.filter(r => !r.hidden).map(r => r.dataset.id); }
function tree(node) { return [node, ...node.children.flatMap(tree)]; }
function run() {
  const results = []; const test = (name, fn) => { try { fn(); results.push({ name, passed: true }); } catch (e) { results.push({ name, passed: false, error: e.stack }); } };
  test('starts with cards and aria-pressed toggles without saving', () => {
    const a = app(); assert.equal(a.eval('libraryMode'), 'cards'); assert.equal(a.elements.list.hidden, false);
    mode(a, 'table'); assert.equal(a.elements.list.hidden, true); assert.equal(a.elements['library-table-view'].hidden, false);
    assert.equal(a.elements['view-table'].attributes['aria-pressed'], 'true'); assert.equal(a.elements['view-cards'].attributes['aria-pressed'], 'false');
    mode(a, 'cards'); assert.equal(a.elements.list.hidden, false); assert.equal(a.writes.length, 0);
  });
  test('mode is retained during navigation but resets to cards on new launch', () => {
    const a = app(); mode(a, 'table'); a.elements['nav-dashboard'].fire('click'); a.elements['nav-library'].fire('click');
    assert.equal(a.eval('libraryMode'), 'table'); assert.equal(open(a.raw()).eval('libraryMode'), 'cards'); assert.equal(a.writes.length, 0);
  });
  test('desktop table has caption and seven scoped column headings, mobile rows labelled', () => {
    const a = app(); const table = a.elements['library-table']; assert.ok(table.querySelector('caption').textContent);
    assert.equal(table.querySelector('thead').querySelector('tr').children.length, 7);
    for (const th of table.querySelector('thead').querySelector('tr').children) assert.equal(th.attributes.scope, 'col');
    assert.equal(row(a).row.querySelector('th').attributes.scope, 'row');
    assert.equal(row(a, 'paper-A', true).row.children.length, 7);
    assert.ok(row(a, 'paper-A', true).row.querySelector('.mobile-field-label').textContent);
  });
  const expected = {
    'added-desc': ['D', 'C', 'B', 'paper-A'], 'added-asc': ['paper-A', 'B', 'C', 'D'],
    'title-asc': ['D', 'B', 'paper-A', 'C'], 'title-desc': ['C', 'paper-A', 'B', 'D'],
    'year-desc': ['C', 'paper-A', 'B', 'D'], 'year-asc': ['B', 'paper-A', 'C', 'D'],
  };
  for (const view of ['cards', 'table']) for (const [sort, order] of Object.entries(expected)) test(`${view}: ${sort} identical desktop/mobile/card order`, () => {
    const a = app(); mode(a, view); const before = a.raw(); condition(a, 'library-sort', sort);
    assert.deepEqual(ids(a), order); assert.deepEqual(ids(a, true), order);
    assert.deepEqual(JSON.parse(a.eval('JSON.stringify(libraryOrder)')), order); assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
  });
  const searches = [['library-search', ' LEcUN ', ['paper-A']], ['library-search', 'doi:10.1038/nature14539', ['paper-A']],
    ['library-search', 'NEURAL-MISSING', []], ['library-search', 'Nature', ['C', 'paper-A']], ['library-search', 'обучение', ['C', 'B', 'paper-A']],
    ['record-search', 'ПРИМЕРАХ', ['paper-A']], ['record-search', 'больше данных', ['B']]];
  for (const view of ['cards', 'table']) for (const [field, query, expectedIds] of searches) test(`${view}: search ${field} ${query}`, () => {
    const a = app(); mode(a, view); condition(a, field, query); assert.deepEqual(ids(a), expectedIds); assert.deepEqual(ids(a, true), expectedIds);
    assert.equal(a.elements['search-result'].textContent, `Найдено статей: ${expectedIds.length} из 4`); assert.match(a.elements.counter.textContent, /Всего: 4/); assert.equal(a.writes.length, 0);
  });
  for (const view of ['cards', 'table']) test(`${view}: all conditions use AND, reset preserves mode`, () => {
    const a = app(); mode(a, view);
    for (const [field, value] of [['library-search', 'Deep'], ['record-search', 'нейросети'], ['filter-status', 'reading'], ['filter-year', '2015'], ['filter-category', 'category:ии'], ['library-sort', 'year-asc']]) condition(a, field, value);
    assert.deepEqual(ids(a), ['paper-A']); condition(a, 'library-search', 'CRISPR'); assert.deepEqual(ids(a), []); assert.equal(a.elements['no-results'].hidden, false);
    a.elements['reset-library-filters'].fire('click'); assert.deepEqual(ids(a), expected['added-desc']); assert.equal(a.eval('libraryMode'), view); assert.equal(a.writes.length, 0);
  });
  for (const [field, value, wanted] of [['filter-status', 'done', ['B']], ['filter-year', 'missing', ['D']], ['filter-category', 'missing', ['D']], ['filter-year', '2019', ['C']], ['filter-category', 'category:физика', ['C']]]) test(`table filter ${field} ${value}`, () => {
    const a = app(); mode(a, 'table'); condition(a, field, value); assert.deepEqual(ids(a), wanted); assert.deepEqual(ids(a, true), wanted);
  });
  test('details reuse original card and forms; no repeated dynamic IDs', () => {
    const a = app(); const item = card(a); const notes = item.querySelector('.notes-form'); mode(a, 'table'); action(a, 'details');
    assert.equal(card(a), item); assert.equal(item.parentElement, a.elements['library-detail-content']); assert.equal(item.querySelector('.notes-form'), notes);
    assert.equal(a.elements['library-detail-panel'].hidden, false);
    const allIds = tree(a.eval('document.body')).map(n => n.id).filter(Boolean); assert.equal(allIds.length, new Set(allIds).size);
    assert.equal(tree(a.eval('document.body')).filter(n => n.className === 'notes-form').length, 4);
  });
  test('opening details repeatedly does not change row ordering', () => {
    const a = app(); mode(a, 'table'); action(a, 'details'); action(a, 'details', 'B'); action(a, 'notes', 'C');
    assert.deepEqual(ids(a), expected['added-desc']); assert.deepEqual(ids(a, true), expected['added-desc']); assert.equal(a.writes.length, 0);
  });
  test('bibliographic draft persists through repeated modes, navigation and cancellation', () => {
    const a = app(); mode(a, 'table'); action(a, 'edit'); const ed = a.eval('editor'); ed.fields.journal.value = 'Черновик';
    for (let i = 0; i < 3; i++) { mode(a, 'cards'); mode(a, 'table'); a.elements['nav-dashboard'].fire('click'); a.elements['nav-library'].fire('click'); }
    assert.equal(a.eval('editor'), ed); assert.equal(ed.fields.journal.value, 'Черновик'); assert.equal(a.confirmations.length, 0);
    ed.host.querySelector('.edit-actions').children[1].fire('click'); assert.equal(a.eval('editor'), null); assert.equal(a.state()[0].journal, 'Nature'); assert.equal(a.writes.length, 0);
  });
  test('own/other note and quote/page drafts, open state and selection survive mode switches', () => {
    const a = app(); const item = card(a); const note = item.querySelector('.notes-form').querySelector('textarea'); const other = card(a, 'B').querySelector('.notes-form').querySelector('textarea');
    const quote = item.querySelector('.quote-form'); note.value = 'Черновик A'; other.value = 'Черновик B'; quote.querySelector('textarea').value = 'Цитата'; quote.querySelector('input').value = '99'; item.querySelector('.paper-notes').open = true;
    mode(a, 'table'); action(a, 'notes'); note.focus(); note.setSelectionRange(2, 4); condition(a, 'library-sort', 'title-desc');
    mode(a, 'cards'); mode(a, 'table');
    assert.equal(note.value, 'Черновик A'); assert.equal(other.value, 'Черновик B'); assert.equal(quote.querySelector('input').value, '99'); assert.equal(quote.querySelector('textarea').value, 'Цитата');
    assert.equal(item.querySelector('.paper-notes').open, true); assert.equal(note.selectionStart, 2); assert.equal(note.selectionEnd, 4); assert.equal(a.writes.length, 0);
  });
  for (const mobile of [false, true]) test(`edit from ${mobile ? 'mobile' : 'desktop'} row preserves metadata/records/date`, () => {
    const a = app(); const before = a.state()[0]; mode(a, 'table'); action(a, 'edit', 'paper-A', mobile); const ed = a.eval('editor');
    ed.fields.category.value = 'Химия'; ed.fields.title.value = 'Новый заголовок'; ed.host.querySelector('form').fire('submit');
    assert.deepEqual(a.state()[0], { ...before, category: 'Химия', title: 'Новый заголовок' });
    assert.equal(row(a).cells.title.textContent, 'Новый заголовок'); assert.equal(row(a, 'paper-A', true).cells.category.textContent, 'Химия'); assert.equal(a.writes.length, 1);
  });
  test('edit validation retains inputs and rejects duplicate DOI, invalid year and blank title', () => {
    const a = app(); mode(a, 'table'); action(a, 'edit'); const ed = a.eval('editor');
    for (const [field, value] of [['doi', '10.1234/crispr'], ['year', '999'], ['title', '']]) {
      ed.fields[field].value = value; ed.host.querySelector('form').fire('submit'); assert.equal(a.eval('editor'), ed); assert.equal(ed.fields[field].value, value); ed.fields[field].value = ed.initial[field];
    }
    assert.equal(a.writes.length, 0); ed.host.querySelector('form').fire('submit'); assert.equal(a.writes.length, 1);
  });
  test('dirty editor guard on condition change and opening another editor preserves refusal', () => {
    const a = app({ cancel: true }); mode(a, 'table'); action(a, 'edit'); const ed = a.eval('editor'); ed.fields.title.value = 'Черновик';
    condition(a, 'library-sort', 'year-asc'); assert.equal(a.elements['library-sort'].value, 'added-desc');
    action(a, 'edit', 'B'); assert.equal(a.eval('editor'), ed); assert.equal(a.eval('detailPaperId'), null); assert.equal(ed.fields.title.value, 'Черновик'); assert.equal(a.writes.length, 0);
  });
  test('save changing filtered category hides detail panel and focuses search', () => {
    const a = app(); mode(a, 'table'); condition(a, 'filter-category', 'category:ии'); action(a, 'edit'); const ed = a.eval('editor');
    ed.fields.category.value = 'Химия'; ed.host.querySelector('form').fire('submit');
    assert.equal(card(a).hidden, true); assert.equal(a.elements['library-detail-panel'].hidden, true); assert.equal(a.eval('document.activeElement'), a.elements['library-search']); assert.deepEqual(ids(a), []);
  });
  test('notes and quotes can be saved in shared panel from mobile row', () => {
    const a = app(); mode(a, 'table'); action(a, 'notes', 'B', true); const item = card(a, 'B');
    const notes = item.querySelector('.notes-form'); notes.querySelector('textarea').value = 'Сохранено из таблицы'; notes.fire('submit');
    const quote = item.querySelector('.quote-form'); quote.querySelector('textarea').value = 'Новая цитата'; quote.querySelector('input').value = '17'; quote.fire('submit');
    assert.equal(a.state()[1].conclusions, 'Сохранено из таблицы'); assert.equal(a.state()[1].quotes[0].page, 17); mode(a, 'cards'); assert.equal(card(a, 'B'), item);
  });
  for (const mobile of [false, true]) test(`row status ${mobile} synchronizes projections, counters and Dashboard`, () => {
    const a = app(); mode(a, 'table'); const select = row(a, 'B', mobile).select; select.value = 'reading'; select.fire('change');
    assert.equal(a.state()[1].status, 'reading'); assert.equal(card(a, 'B').dataset.status, 'reading'); assert.equal(row(a, 'B', !mobile).select.value, 'reading'); assert.match(a.elements.counter.textContent, /Читаю: 2/);
    assert.equal(a.eval('dashboardSummary(papers).statuses.reading'), 2);
  });
  test('status filtered out hides row, keeps workspace usable, and returns to search', () => {
    const a = app(); mode(a, 'table'); condition(a, 'filter-status', 'reading'); action(a, 'notes'); const select = row(a).select; select.value = 'done'; select.fire('change');
    assert.deepEqual(ids(a), []); assert.equal(a.elements['library-detail-panel'].hidden, false);
    assert.equal(a.eval('detailPaperId'), 'paper-A'); assert.equal(a.state()[0].status, 'done');
    a.elements['workspace-back'].fire('click');
    assert.equal(a.elements['library-detail-panel'].hidden, true); assert.equal(a.eval('document.activeElement'), a.elements['library-search']);
  });
  test('delete uses visible sorted order for next focus and removes projections/panel', () => {
    const a = app(); mode(a, 'table'); condition(a, 'library-sort', 'added-asc'); action(a, 'details', 'B'); action(a, 'delete', 'B');
    assert.equal(a.state().some(p => p.id === 'B'), false); assert.deepEqual(ids(a), ['paper-A', 'C', 'D']); assert.equal(a.eval('document.activeElement'), card(a, 'C').querySelector('.btn-delete[data-id]'));
  });
  test('cancelled deletion keeps drafts and row nodes', () => {
    const a = app({ cancel: true }); mode(a, 'table'); action(a, 'notes'); const item = card(a); item.querySelector('.notes-form').querySelector('textarea').value = 'Черновик'; const r = row(a).row;
    action(a, 'delete'); assert.equal(row(a).row, r); assert.equal(item.querySelector('.notes-form').querySelector('textarea').value, 'Черновик'); assert.equal(a.writes.length, 0);
  });
  for (const kind of ['edit', 'status', 'delete', 'notes']) test(`table ${kind} storage failure retains saved state and draft`, () => {
    const a = app({ write: true }); mode(a, 'table'); const before = a.raw();
    if (kind === 'edit') { action(a, 'edit'); const ed = a.eval('editor'); ed.fields.title.value = 'Черновик'; ed.host.querySelector('form').fire('submit'); assert.equal(ed.fields.title.value, 'Черновик'); }
    if (kind === 'status') { const select = row(a).select; select.value = 'done'; select.fire('change'); assert.equal(select.value, 'reading'); }
    if (kind === 'delete') action(a, 'delete');
    if (kind === 'notes') { action(a, 'notes'); const form = card(a).querySelector('.notes-form'); form.querySelector('textarea').value = 'Черновик'; form.fire('submit'); assert.equal(form.querySelector('textarea').value, 'Черновик'); }
    assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
  });
  test('export with both searches and filters in table mode includes whole saved library and no drafts', () => {
    const a = app(); mode(a, 'table'); action(a, 'notes'); card(a).querySelector('.notes-form').querySelector('textarea').value = 'НЕСОХРАНЁННЫЙ';
    condition(a, 'library-search', 'Deep'); condition(a, 'record-search', 'нейросети'); condition(a, 'filter-status', 'reading'); condition(a, 'library-sort', 'title-desc');
    a.elements['download-records'].fire('click'); assert.match(a.blobs[0], /Deep learning/); assert.match(a.blobs[0], /CRISPR/); assert.match(a.blobs[0], /Страница 12/); assert.doesNotMatch(a.blobs[0], /НЕСОХРАНЁННЫЙ/); assert.equal(a.writes.length, 0);
  });
  test('Dashboard link respects table mode and uses same detail card with focus/highlight', () => {
    const a = app(); mode(a, 'table'); condition(a, 'library-search', 'CRISPR'); a.elements['nav-dashboard'].fire('click'); a.eval("showPaperInLibrary('paper-A')");
    assert.equal(a.eval('libraryMode'), 'table'); assert.equal(card(a).parentElement, a.elements['library-detail-content']); assert.equal(card(a).dataset.navigationTarget, 'true'); assert.equal(a.eval('document.activeElement'), card(a).querySelector('.paper-title')); assert.equal(a.writes.length, 0);
  });
  test('empty and corrupt library switch safely without writing', () => {
    for (const raw of [null, '{bad']) { const a = open(raw); mode(a, 'table'); mode(a, 'cards'); assert.equal(a.raw(), raw); assert.equal(a.writes.length, 0); assert.equal(a.elements['library-table-body'].children.length, 0); }
  });
  test('adding in table mode updates rows, old drafts and category/year options', () => {
    const a = app(); mode(a, 'table'); action(a, 'notes'); const note = card(a).querySelector('.notes-form').querySelector('textarea'); note.value = 'Черновик'; a.elements.year.value = '2024'; a.elements.category.value = 'Химия'; a.add('Новое');
    assert.equal(ids(a).length, 5); assert.equal(note.value, 'Черновик'); assert.ok(a.elements['filter-year'].children.some(o => o.value === '2024')); assert.equal(a.elements['library-table-body'].children[0].querySelector('.cell-title').querySelector('.library-cell-content').textContent, 'Новое');
  });
  test('mobile has semantic labelled rows and only one projection displayed per media rule', () => {
    const a = app();
    const mobile = a.elements['library-mobile-rows'].className.split(' ');
    const table = a.elements['library-table'].className.split(' ');
    assert.ok(mobile.includes('grid') && mobile.includes('xl:hidden'));
    assert.ok(table.includes('table-fixed') && table.includes('hidden') && table.includes('xl:table'));
    for (const source of ['tableRows', 'mobileRows']) {
      const first = a.eval(`${source}.values().next().value`);
      assert.ok(first.select.className.split(' ').includes('min-h-[44px]'));
      for (const button of Object.values(first.actions)) assert.ok(button.className.split(' ').includes('min-h-[44px]'));
    }
    assert.doesNotMatch(css, /overflow-x:\s*hidden/);
  });
  for (const sort of Object.keys(expected)) test(`table ties remain stable for ${sort}, missing year always last`, () => {
    const records = ['x', 'y', 'z'].map((id, i) => ({ id, title: i === 1 ? 'ТЕСТ' : 'тест', year: 2020, addedAt: 100 }));
    const a = app({}, records); mode(a, 'table'); condition(a, 'library-sort', sort);
    assert.deepEqual(ids(a), ['x', 'y', 'z']); assert.deepEqual(ids(a, true), ['x', 'y', 'z']); assert.equal(a.writes.length, 0);
  });
  test('vanished chosen year and category remain selected after editing in table', () => {
    const a = app(); mode(a, 'table'); condition(a, 'filter-year', '2015'); condition(a, 'filter-category', 'category:ии'); action(a, 'edit');
    const ed = a.eval('editor'); ed.fields.year.value = '2024'; ed.fields.category.value = 'Химия'; ed.host.querySelector('form').fire('submit');
    assert.equal(a.elements['filter-year'].value, '2015'); assert.equal(a.elements['filter-category'].value, 'category:ии');
    assert.ok(a.elements['filter-year'].children.some(o => o.value === '2015')); assert.deepEqual(ids(a), []); a.elements['reset-library-filters'].fire('click'); assert.equal(ids(a).length, 4);
  });
  test('last deletion clears both projections and panel, with safe focus', () => {
    const a = app({}, [data()[0]]); mode(a, 'table'); action(a, 'details'); action(a, 'delete');
    assert.deepEqual(ids(a), []); assert.deepEqual(ids(a, true), []); assert.equal(a.elements['library-detail-panel'].hidden, true);
    assert.equal(a.elements.empty.hidden, false); assert.equal(a.eval('document.activeElement'), a.elements['add-paper-shortcut']);
  });
  test('table strings are rendered as text and never interpreted as markup', () => {
    const a = app({}, [{ ...data()[0], title: '<img src=x>', category: '<script>oops</script>' }]); mode(a, 'table');
    assert.equal(row(a).cells.title.textContent, '<img src=x>'); assert.equal(row(a, 'paper-A', true).cells.category.textContent, '<script>oops</script>');
    assert.equal(tree(a.elements['library-table-view']).some(n => n.tagName === 'img' || n.tagName === 'script'), false);
  });
  test('browser-like children collections need no Array.find method during editing or switching', () => {
    const a = app(); for (const item of JSON.parse(a.eval('JSON.stringify(papers.map(p => p.id))'))) card(a, item).querySelector('.paper-actions').children.find = undefined;
    mode(a, 'table'); action(a, 'edit'); const ed = a.eval('editor'); ed.fields.journal.value = 'Проверка'; mode(a, 'cards'); mode(a, 'table');
    ed.host.querySelector('form').fire('submit'); assert.equal(a.state()[0].journal, 'Проверка');
    action(a, 'edit'); a.eval('editor').host.querySelector('.edit-actions').children[1].fire('click'); assert.equal(a.eval('editor'), null);
  });
  return { passed: results.filter(r => r.passed).length, total: results.length, results };
}
module.exports = run;
if (require.main === module) { const r = run(); console.log(JSON.stringify(r, null, 2)); if (r.passed !== r.total) process.exitCode = 1; }
