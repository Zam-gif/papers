'use strict';

// Изолированные DOM/localStorage. CSS-контракт не заменяет измерения в Chrome.
// Запуск: node tests/research-workspace.test.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, extended } = require('./model-data.test.js').helpers;
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const fixture = () => [extended(), {
  ...extended(), id: 'B', title: 'CRISPR', doi: '', authors: 'Martin Jinek', year: 2012,
  journal: 'Science', category: 'Биология', status: 'done', conclusions: 'Вывод B',
  quotes: [{ id: 'quote-B', text: 'Цитата B', page: 25 }],
}, { id: 'old', title: 'Старый источник', addedAt: 100 }];
function app(faults = {}, data = fixture()) { const a = open(JSON.stringify(data), faults); a.elements['nav-library'].fire('click'); return a; }
function card(a, id = 'paper-A') { return a.eval(`paperCard(${JSON.stringify(id)})`); }
function component(a, id = 'paper-A') { return a.eval(`getNotesComponent(${JSON.stringify(id)})`); }
function row(a, id = 'paper-A', mobile = false) { return a.eval(`${mobile ? 'mobileRows' : 'tableRows'}.get(${JSON.stringify(id)})`); }
function enter(a, mode = 'cards', id = 'paper-A', action = 'details', mobile = false) {
  a.elements[`view-${mode}`].fire('click');
  const button = mode === 'cards' ? card(a, id).querySelector('.open-paper') : row(a, id, mobile).actions[action];
  button.focus(); button.fire('click'); return button;
}
function back(a) { a.elements['workspace-back'].fire('click'); }
function input(field, value) { field.value = value; field.fire('input'); }
function condition(a, id, value) { a.elements[id].value = value; a.elements[id].fire(id.includes('search') ? 'input' : 'change'); }
function edit(a) { card(a).querySelector('.paper-actions').children.find(n => n.textContent === 'Редактировать').fire('click'); }
function save(a) { a.elements['paper-form'].fire('submit'); }
function changeStatus(a, value) { const select = card(a).querySelector('select'); select.focus(); select.value = value; a.elements['library-detail-content'].fire('change', select); return select; }
function nodes(root) { return [root, ...root.children.flatMap(nodes)]; }
function unload(a) { return a.eval("(() => { const e = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } }; window.listeners.beforeunload.forEach(fn => fn(e)); return e; })()"); }
function run() {
  const results = [];
  const test = (name, fn) => { try { fn(); results.push({ name, passed: true }); } catch (e) { results.push({ name, passed: false, error: e.stack }); } };
  for (const [mode, mobile] of [['cards', false], ['table', false], ['table', true]]) {
    test(`${mode}/${mobile}: opening reuses card and editors, no storage or navigation entry`, () => {
      const a = app(); const before = a.raw(); const item = card(a); const c = component(a); enter(a, mode, 'paper-A', 'details', mobile);
      assert.equal(a.eval('workspaceOpen'), true); assert.equal(a.eval('activeSection'), 'library'); assert.equal(a.eval('detailPaperId'), 'paper-A');
      assert.equal(a.elements['library-browser'].hidden, true); assert.equal(a.elements['library-detail-panel'].hidden, false);
      assert.equal(item.parentElement === a.elements['library-detail-content'], true); assert.equal(component(a) === c, true);
      assert.equal(a.eval('document.activeElement') === item.querySelector('.paper-title'), true);
      assert.equal(a.elements['main-content'].attributes['aria-labelledby'], 'workspace-title');
      assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
      assert.equal(nodes(a.eval('document.body')).filter(n => n.className.split(' ').includes('nav-item')).length, 3);
      assert.equal(nodes(a.eval('document.body')).filter(n => n.tagName === 'h1' && n.getClientRects().length).length, 1);
    });
    test(`${mode}/${mobile}: back retains six conditions, mode, focus and scroll`, () => {
      const a = app(); const values = { 'library-search': 'Deep', 'record-search': 'Нейросети', 'filter-status': 'reading', 'filter-year': '2015', 'filter-category': 'category:ии', 'library-sort': 'year-asc' };
      for (const [key, value] of Object.entries(values)) condition(a, key, value);
      a.eval('window.scrollX = 0; window.scrollY = 940; window.scrollTo = value => { window.lastScroll = value; }');
      const button = enter(a, mode, 'paper-A', 'details', mobile); a.eval('window.scrollY = 2400'); back(a);
      assert.equal(a.eval('workspaceOpen'), false); assert.equal(a.elements['library-browser'].hidden, false);
      assert.equal(a.elements['library-detail-panel'].hidden, true); assert.equal(a.eval('libraryMode'), mode);
      for (const [key, value] of Object.entries(values)) assert.equal(a.elements[key].value, value);
      assert.equal(a.eval('document.activeElement') === button, true); assert.equal(a.eval('window.lastScroll.top'), 940);
      assert.equal(a.elements['search-result'].textContent, 'Найдено статей: 1 из 3'); assert.equal(a.writes.length, 0);
      assert.equal(a.elements['main-content'].attributes['aria-labelledby'], 'library-heading');
    });
  }
  test('full title, all authors, year, journal, category, tags, DOI and date are available', () => {
    const data = fixture(); data[0].title = 'Длинное название научной публикации '.repeat(12); data[0].authors = 'Первый; Второй; Третий; Четвёртый';
    const a = app({}, data); enter(a); const item = card(a); const title = item.querySelector('.paper-title');
    assert.equal(title.tagName, 'h1'); assert.equal(title.id, 'workspace-title'); assert.equal(title.textContent, data[0].title);
    assert.ok(item.querySelector('.paper-metadata').children.some(n => n.textContent.includes(data[0].authors)));
    for (const value of ['2015', 'Nature', 'ИИ']) assert.ok(item.querySelector('.paper-metadata').children.some(n => n.textContent.includes(value)));
    const doi = item.querySelector('.paper-doi').querySelector('a'); assert.equal(doi.href, 'https://doi.org/10.1038/nature14539'); assert.equal(doi.target, '_blank'); assert.equal(doi.rel, 'noopener');
    assert.equal(item.querySelector('.keyword-list').children.length, 2); assert.ok(item.querySelector('.paper-date').textContent.includes('Добавлена'));
    assert.equal(a.eval('document.title'), `${data[0].title} — Research Paper Tracker`);
  });
  test('legacy article with missing optional fields opens without invented metadata', () => {
    const a = app(); enter(a, 'cards', 'old'); const item = card(a, 'old');
    assert.equal(item.querySelector('.paper-doi').textContent, 'DOI не указан'); assert.equal(item.querySelector('.paper-doi').querySelector('a'), null);
    assert.equal(item.querySelector('.paper-metadata').children.length, 0); assert.equal(component(a, 'old').quoteEmpty.hidden, false); assert.equal(a.writes.length, 0);
  });
  test('title and bibliography remain literal text, including markup-like input', () => {
    const data = fixture(); data[0].title = '<img src=x onerror=alert(1)>'; data[0].authors = '<script>bad</script>';
    const a = app({}, data); enter(a); assert.equal(card(a).querySelector('.paper-title').textContent, data[0].title);
    assert.equal(nodes(a.elements['library-detail-content']).some(n => ['img', 'script'].includes(n.tagName)), false);
  });
  for (const mobile of [false, true]) test(`notes action ${mobile} opens workspace and focuses single editor`, () => {
    const a = app(); const c = component(a); enter(a, 'table', 'paper-A', 'notes', mobile);
    assert.equal(a.eval('document.activeElement') === c.note, true); assert.equal(c.root.open, true);
    assert.equal(c.root.closest('.workspace-screen') === a.elements['library-detail-panel'], true); assert.equal(a.writes.length, 0);
  });
  test('A to B to A preserves every raw draft, editor instance, selection and source', () => {
    const a = app(); const c = component(a); const b = component(a, 'B'); enter(a);
    input(c.note, 'Черновик A'); input(c.quoteText, 'Цитата A'); input(c.page, '0099'); c.note.setSelectionRange(2, 5);
    a.eval("openPaperWorkspace('B')"); input(b.note, 'Черновик B'); input(b.quoteText, 'Цитата B'); input(b.page, '17');
    a.eval("openPaperWorkspace('paper-A', 'notes')"); assert.equal(card(a).querySelector('.paper-title').textContent, 'Deep learning');
    assert.equal(component(a) === c, true); assert.equal(c.note.value, 'Черновик A'); assert.equal(c.quoteText.value, 'Цитата A'); assert.equal(c.page.value, '0099');
    assert.equal(c.note.selectionStart, 2); assert.equal(c.note.selectionEnd, 5); assert.equal(b.note.value, 'Черновик B'); assert.equal(b.page.value, '17');
    assert.equal(nodes(a.eval('document.body')).filter(n => n.className === 'notes-form').length, 3);
    assert.equal(nodes(a.eval('document.body')).filter(n => n.className === 'quote-form').length, 3);
    const ids = nodes(a.eval('document.body')).map(n => n.id).filter(Boolean); assert.equal(new Set(ids).size, ids.length);
    assert.equal(a.writes.length, 0);
  });
  test('reopening same article does not reset draft, selection or write', () => {
    const a = app(); enter(a); const c = component(a); input(c.note, 'Черновик'); c.note.setSelectionRange(1, 3);
    for (let i = 0; i < 5; i++) a.eval("openPaperWorkspace('paper-A', 'notes')");
    assert.equal(c.note.value, 'Черновик'); assert.equal(c.note.selectionStart, 1); assert.equal(c.note.selectionEnd, 3); assert.equal(a.writes.length, 0);
  });
  test('ordinary section navigation returns to library list and retains draft', () => {
    const a = app(); enter(a); input(component(a).note, 'Черновик раздела'); a.elements['nav-dashboard'].fire('click');
    assert.equal(a.eval('workspaceOpen'), false); assert.equal(a.eval('activeSection'), 'dashboard');
    a.elements['nav-library'].fire('click'); assert.equal(a.elements['library-browser'].hidden, false); enter(a);
    assert.equal(component(a).note.value, 'Черновик раздела'); assert.equal(unload(a).defaultPrevented, true); assert.equal(a.writes.length, 0);
  });
  test('return uses a visible control after library mode changed while workspace was open', () => {
    const a = app(); enter(a, 'table'); a.elements['view-cards'].fire('click'); back(a);
    assert.equal(a.eval('libraryMode'), 'cards'); assert.equal(a.eval('document.activeElement') === card(a).querySelector('.open-paper'), true);
    assert.equal(a.writes.length, 0);
  });
  test('refreshing conditions and saving do not reparent the active workspace card', () => {
    const a = app(); enter(a); const item = card(a); const c = component(a); const originalInsert = a.elements.list.insertBefore;
    a.elements.list.insertBefore = function(node, reference) { assert.notEqual(node === item, true, 'active card must stay in workspace'); return originalInsert.call(this, node, reference); };
    input(c.note, 'Новый вывод'); c.note.focus(); c.note.setSelectionRange(2, 5); condition(a, 'library-sort', 'title-asc'); c.noteForm.fire('submit');
    assert.equal(item.parentElement === a.elements['library-detail-content'], true); assert.equal(a.eval('document.activeElement') === c.note, true);
    assert.equal(c.note.selectionStart, 2); assert.equal(c.note.selectionEnd, 5); assert.equal(a.state()[0].conclusions, 'Новый вывод');
  });
  test('saved and unsaved indications track exact conclusion reversion and quote input', () => {
    const a = app(); enter(a); const c = component(a); const original = c.note.value;
    assert.match(c.noteStatus.textContent, /сохранены/); input(c.note, 'Правка'); assert.match(c.noteStatus.textContent, /несохранённые/);
    input(c.note, original); assert.match(c.noteStatus.textContent, /сохранены/); input(c.page, '12'); assert.match(c.quoteStatus.textContent, /несохранённая цитата/);
    assert.equal(a.writes.length, 0);
  });
  test('missing source returns false and does not alter current screen or drafts', () => {
    const a = app(); enter(a); input(component(a).note, 'Оставить'); assert.equal(a.eval("openPaperWorkspace('missing')"), false);
    assert.equal(a.eval('detailPaperId'), 'paper-A'); assert.equal(component(a).note.value, 'Оставить'); assert.equal(a.writes.length, 0);
  });
  test('opening hidden source leaves all library conditions intact and back focuses search', () => {
    const a = app(); a.eval('window.scrollTo = value => { window.lastScroll = value; }'); condition(a, 'library-search', 'CRISPR'); a.eval("openPaperWorkspace('paper-A')");
    assert.equal(card(a).hidden, false); assert.equal(a.elements['library-search'].value, 'CRISPR'); assert.equal(a.elements['search-result'].textContent, 'Найдено статей: 1 из 3');
    assert.equal(row(a).row.hidden, true); back(a); assert.equal(card(a).hidden, true); assert.equal(a.eval('document.activeElement') === a.elements['library-search'], true);
    assert.equal(a.eval('window.lastScroll'), undefined);
    assert.equal(a.confirmations.length, 0); assert.equal(a.writes.length, 0);
  });
  test('Dashboard source transition still explains consented reset in visible workspace', () => {
    const a = app(); a.elements['view-table'].fire('click'); condition(a, 'library-search', 'CRISPR'); a.elements['nav-dashboard'].fire('click');
    a.eval("showPaperInLibrary('paper-A')");
    assert.equal(a.eval('workspaceOpen'), true); assert.equal(a.confirmations.length, 1); assert.equal(a.elements['library-search'].value, '');
    assert.equal(a.elements['workspace-navigation-message'].textContent, 'Отбор сброшен, чтобы показать статью.');
    assert.ok(a.elements['workspace-navigation-message'].getClientRects().length); assert.equal(a.writes.length, 0);
  });
  test('saving conclusions trims saved text only and preserves all IDs and other drafts', () => {
    const a = app(); const before = a.state(); enter(a); const c = component(a); input(c.note, '  Новый вывод  '); input(c.quoteText, 'Несохранённая цитата'); input(c.page, '77'); input(component(a, 'B').note, 'Черновик B');
    c.noteForm.fire('submit'); assert.deepEqual(a.state()[0], { ...before[0], conclusions: 'Новый вывод' }); assert.deepEqual(a.state()[1], before[1]);
    assert.equal(c.note.value, 'Новый вывод'); assert.equal(c.quoteText.value, 'Несохранённая цитата'); assert.equal(c.page.value, '77'); assert.equal(component(a, 'B').note.value, 'Черновик B');
    assert.match(c.noteStatus.textContent, /сохранены/); assert.equal(a.writes.length, 1); assert.equal(a.eval('workspaceOpen'), true);
  });
  for (const cancel of [false, true]) test(`clear conclusions ${cancel ? 'refusal keeps raw text' : 'confirmation is draft until Save'}`, () => {
    const a = app({ cancel }); enter(a); const c = component(a); input(c.note, 'Текст до очистки'); const before = a.raw(); c.noteForm.querySelector('.note-clear').fire('click');
    assert.equal(a.raw(), before); assert.equal(a.writes.length, 0); assert.equal(c.note.value, cancel ? 'Текст до очистки' : '');
    assert.equal(a.confirmations.length, 1);
    if (!cancel) { assert.equal(unload(a).defaultPrevented, true); c.noteForm.fire('submit'); assert.equal(a.state()[0].conclusions, ''); assert.equal(a.state()[0].quotes[0].id, 'quote-A'); }
  });
  test('new quote and last quote removal update empty state without altering conclusion draft', () => {
    const a = app(); enter(a, 'cards', 'old'); const c = component(a, 'old'); input(c.note, 'Оставить вывод');
    assert.equal(c.quoteEmpty.hidden, false); input(c.quoteText, '  Цитата  '); input(c.page, '0012'); c.quoteForm.fire('submit');
    assert.equal(c.quoteEmpty.hidden, true); const saved = a.state().find(p => p.id === 'old').quotes[0]; assert.ok(saved.id); assert.equal(saved.text, 'Цитата'); assert.equal(saved.page, 12);
    assert.equal(c.quotes.children[0].dataset.quoteId, saved.id); assert.equal(c.note.value, 'Оставить вывод'); assert.equal(c.quoteText.value, ''); assert.equal(c.page.value, '');
    c.quotes.children[0].querySelector('button').fire('click'); assert.equal(c.quoteEmpty.hidden, false); assert.equal(c.note.value, 'Оставить вывод'); assert.equal(a.eval('document.activeElement') === c.quoteText, true);
  });
  for (const page of ['0', '-1', '1.5', 'abc']) test(`invalid quote page ${page} preserves workspace and text`, () => {
    const a = app(); enter(a); const c = component(a); input(c.quoteText, 'Не терять'); input(c.page, page); c.quoteForm.fire('submit');
    assert.equal(a.writes.length, 0); assert.equal(c.quoteText.value, 'Не терять'); assert.equal(c.page.value, page); assert.equal(c.quoteStatus.dataset.error, 'true'); assert.equal(a.eval('workspaceOpen'), true);
  });
  for (const kind of ['note', 'quote']) test(`${kind}: failed save keeps model and fields, retry updates current article`, () => {
    const a = app(); enter(a); const c = component(a); input(c.note, 'Новый вывод'); input(c.quoteText, 'Новая цитата'); input(c.page, '18'); const before = a.raw(); a.faults.write = true;
    const form = kind === 'note' ? c.noteForm : c.quoteForm; form.fire('submit'); assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
    assert.equal(c.note.value, 'Новый вывод'); assert.equal(c.quoteText.value, 'Новая цитата'); assert.equal(c.page.value, '18');
    assert.equal((kind === 'note' ? c.noteStatus : c.quoteStatus).dataset.error, 'true'); assert.equal(a.eval('workspaceOpen'), true);
    a.faults.write = false; form.fire('submit'); assert.equal(a.writes.length, 1);
    assert.equal(kind === 'note' ? a.state()[0].conclusions : a.state()[0].quotes[1].text, kind === 'note' ? 'Новый вывод' : 'Новая цитата');
    assert.equal(kind === 'note' ? c.quoteText.value : c.note.value, kind === 'note' ? 'Новая цитата' : 'Новый вывод');
  });
  test('status update keeps filtered source visible and synchronizes totals and projections', () => {
    const a = app(); condition(a, 'filter-status', 'reading'); enter(a, 'table'); input(component(a).note, 'Черновик'); const select = changeStatus(a, 'done');
    assert.equal(a.state()[0].status, 'done'); assert.equal(a.eval('workspaceOpen'), true); assert.equal(card(a).hidden, false); assert.equal(row(a).row.hidden, true);
    assert.equal(a.elements['search-result'].textContent, 'Найдено статей: 0 из 3'); assert.match(a.elements.counter.textContent, /Прочитано: 2/);
    assert.equal(a.eval('dashboardSummary(papers).progress'), 67); assert.equal(a.eval('document.activeElement') === select, true); assert.equal(component(a).note.value, 'Черновик');
    back(a); assert.equal(a.elements['filter-status'].value, 'reading'); assert.equal(card(a).hidden, true); assert.equal(a.eval('document.activeElement') === a.elements['library-search'], true);
  });
  test('status write failure rolls back control, shows visible error and allows retry', () => {
    const a = app(); enter(a); const before = a.raw(); a.faults.write = true; const select = changeStatus(a, 'done');
    assert.equal(select.value, 'reading'); assert.equal(a.raw(), before); assert.equal(card(a).querySelector('.paper-message').dataset.error, 'true');
    assert.match(card(a).querySelector('.paper-message').textContent, /Не удалось сохранить/);
    a.faults.write = false; changeStatus(a, 'done'); assert.equal(a.state()[0].status, 'done'); assert.equal(card(a).querySelector('.paper-message').dataset.error, 'false'); assert.equal(a.writes.length, 1);
  });
  test('editing source uses shared modal, refreshes full heading and retains hidden-by-filter workspace', () => {
    const a = app(); condition(a, 'filter-category', 'category:ии'); enter(a); const before = a.state()[0]; const c = component(a); input(c.note, 'Черновик вывода'); input(c.page, '33'); edit(a);
    const editButton = a.eval('editor.button'); a.elements.title.value = 'Обновлённое название'; a.elements.category.value = 'Физика'; save(a);
    assert.equal(a.elements['paper-modal'].open, false); assert.equal(a.eval('workspaceOpen'), true); assert.equal(card(a).querySelector('.paper-title').tagName, 'h1');
    assert.equal(card(a).querySelector('.paper-title').textContent, 'Обновлённое название'); assert.equal(a.eval('document.title'), 'Обновлённое название — Research Paper Tracker');
    assert.equal(a.eval('document.activeElement') === editButton, true); assert.equal(row(a).row.hidden, true); assert.equal(a.elements['filter-category'].value, 'category:ии');
    assert.equal(c.note.value, 'Черновик вывода'); assert.equal(c.page.value, '33'); assert.deepEqual(a.state()[0], { ...before, title: 'Обновлённое название', category: 'Физика' });
  });
  test('cancel editing preserves source and record drafts', () => {
    const a = app(); enter(a); const before = a.raw(); input(component(a).note, 'Черновик'); edit(a); a.elements.title.value = 'Не сохранять'; a.elements['paper-modal-cancel'].fire('click');
    assert.equal(a.raw(), before); assert.equal(card(a).querySelector('.paper-title').textContent, 'Deep learning'); assert.equal(component(a).note.value, 'Черновик'); assert.equal(a.eval('workspaceOpen'), true);
  });
  test('edit duplicate DOI validation and write failure keep modal input, retry preserves records', () => {
    const data = fixture(); data[1].doi = '10.1234/b'; const a = app({}, data); enter(a); edit(a); input(a.elements.doi, '10.1234/b'); save(a);
    assert.equal(a.writes.length, 0); assert.equal(a.elements['paper-modal'].open, true); assert.equal(a.elements.doi.value, '10.1234/b');
    input(a.elements.doi, data[0].doi); input(a.elements.journal, 'После ошибки'); a.faults.write = true; save(a); assert.equal(a.elements['paper-modal'].open, true); assert.equal(a.elements.journal.value, 'После ошибки');
    a.faults.write = false; save(a); assert.equal(a.state()[0].journal, 'После ошибки'); assert.equal(a.state()[0].quotes[0].id, 'quote-A'); assert.equal(a.writes.length, 1);
  });
  test('confirmed deletion leaves valid library heading and releases only selected registry', () => {
    const a = app({}, [fixture()[0]]); enter(a); const button = card(a).querySelector('.btn-delete[data-id]'); a.elements['library-detail-content'].fire('click', button);
    assert.equal(a.state().length, 0); assert.equal(a.eval('workspaceOpen'), false); assert.equal(a.elements['library-browser'].hidden, false);
    assert.equal(a.elements['main-content'].attributes['aria-labelledby'], 'library-heading'); assert.equal(a.eval('document.title'), 'Библиотека — Research Paper Tracker');
    assert.equal(a.eval('notesComponents.size'), 0); assert.equal(a.eval('document.activeElement') === a.elements['add-paper-shortcut'], true);
  });
  test('failed deletion keeps selected workspace, draft and visible error', () => {
    const a = app(); enter(a); const c = component(a); input(c.note, 'Оставить'); a.faults.write = true; const before = a.raw();
    a.elements['library-detail-content'].fire('click', card(a).querySelector('.btn-delete[data-id]'));
    assert.equal(a.raw(), before); assert.equal(a.eval('workspaceOpen'), true); assert.equal(c.note.value, 'Оставить');
    assert.equal(card(a).querySelector('.paper-message').dataset.error, 'true'); assert.equal(a.writes.length, 0);
  });
  test('failed quote removal leaves saved quote, note and quote drafts untouched', () => {
    const a = app(); enter(a); const c = component(a); input(c.note, 'Вывод'); input(c.quoteText, 'Цитата'); input(c.page, '99'); a.faults.write = true;
    const before = a.raw(); c.quotes.children[0].querySelector('button').fire('click');
    assert.equal(a.raw(), before); assert.equal(c.quotes.children.length, 1); assert.equal(c.note.value, 'Вывод'); assert.equal(c.quoteText.value, 'Цитата'); assert.equal(c.page.value, '99');
    assert.equal(c.quoteStatus.dataset.error, 'true'); assert.equal(a.eval('workspaceOpen'), true);
  });
  test('navigation warning covers workspace and background drafts but clean page does not warn', () => {
    const a = app(); enter(a); assert.equal(unload(a).defaultPrevented, false); input(component(a).quoteText, 'Незакончено');
    assert.equal(unload(a).defaultPrevented, true); back(a); a.elements['nav-dashboard'].fire('click'); assert.equal(unload(a).defaultPrevented, true);
    input(component(a).quoteText, ''); assert.equal(unload(a).defaultPrevented, false); assert.equal(a.writes.length, 0);
  });
  test('global TXT retains existing format and excludes workspace drafts under active search', () => {
    const a = app(); condition(a, 'library-search', 'Deep'); enter(a); input(component(a).note, 'НЕСОХРАНЁННЫЙ'); input(component(a).quoteText, 'ЧЕРНОВАЯЦИТАТА');
    a.elements['download-records'].fire('click'); assert.match(a.blobs[0], /Deep learning/); assert.match(a.blobs[0], /CRISPR/); assert.match(a.blobs[0], /Страница 12/); assert.match(a.blobs[0], /Страница 25/);
    assert.doesNotMatch(a.blobs[0], /НЕСОХРАНЁННЫЙ|ЧЕРНОВАЯЦИТАТА/); assert.equal(a.writes.length, 0);
  });
  test('reload retains saved workspace changes and IDs, no promise to restore drafts or active screen', () => {
    const a = app(); enter(a); const before = a.state()[0]; const c = component(a); input(c.note, 'Сохранено'); c.noteForm.fire('submit'); input(c.quoteText, 'Потенциальный черновик');
    const reopened = open(a.raw()); assert.equal(reopened.state()[0].id, before.id); assert.equal(reopened.state()[0].quotes[0].id, before.quotes[0].id);
    assert.equal(reopened.state()[0].conclusions, 'Сохранено'); assert.equal(component(reopened).quoteText.value, ''); assert.equal(reopened.eval('activeSection'), 'dashboard'); assert.equal(reopened.writes.length, 0);
  });
  test('desktop 60/40 grid and tablet/mobile single-column contract preserve full content', () => {
    assert.match(css, /\.workspace-screen \.notes-content\s*\{[^}]*minmax\(0, 3fr\) minmax\(0, 2fr\)/);
    assert.match(css, /@media \(max-width: 1099px\)\s*\{\s*\.workspace-screen \.notes-content\s*\{[^}]*minmax\(0, 1fr\)/);
    assert.match(css, /@media \(max-width: 599px\)\s*\{\s*\.workspace-screen \.paper-metadata\s*\{[^}]*minmax\(0, 1fr\)/);
    assert.match(css, /\.workspace-screen \.paper-title\s*\{[^}]*overflow: visible;[^}]*-webkit-line-clamp: unset/);
    assert.match(css, /\.workspace-screen button, \.workspace-screen a, \.workspace-screen select\s*\{[^}]*min-width: 44px; min-height: 44px/);
    assert.doesNotMatch(css, /overflow-x:\s*hidden/);
  });
  test('screen is labelled, real buttons and forms expose keyboard names and state messages', () => {
    const a = app(); enter(a); const c = component(a);
    assert.equal(a.elements['library-detail-panel'].attributes['aria-labelledby'], card(a).querySelector('.paper-title').id);
    assert.equal(a.elements['workspace-back'].tagName, 'button'); assert.equal(a.elements['workspace-back'].attributes.type, 'button'); assert.ok(a.elements['workspace-back'].textContent.includes('Назад'));
    assert.equal(c.noteStatus.attributes.role, 'status'); assert.equal(c.quoteStatus.attributes.role, 'status'); assert.equal(c.note.attributes['aria-describedby'], c.noteStatus.id);
    assert.equal(card(a).querySelector('.paper-title').attributes.tabindex, '-1'); assert.equal(card(a).querySelector('.paper-actions').children.find(n => n.textContent === 'Редактировать').attributes['aria-haspopup'], 'dialog');
    assert.match(css, /:focus-visible\s*\{[^}]*outline:/); assert.equal(c.note.closest('label').textContent, 'Выводы');
  });
  return { passed: results.filter(r => r.passed).length, total: results.length, results };
}
module.exports = run;
if (require.main === module) { const r = run(); console.log(JSON.stringify(r, null, 2)); if (r.passed !== r.total) process.exitCode = 1; }
