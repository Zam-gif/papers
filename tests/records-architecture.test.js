'use strict';

// Только искусственные данные: перемещение/отсоединение редакторов без новых экранов.
// Запуск: node tests/records-architecture.test.js.
const assert = require('node:assert/strict');
const { open, extended } = require('./model-data.test.js').helpers;
function app(faults = {}) {
  return open(JSON.stringify([extended(), {
    ...extended(), id: 'B', title: 'Другая статья', doi: '', conclusions: 'Вывод B',
    quotes: [{ id: 'quote-B', text: 'Цитата B', page: 25 }],
  }]), faults);
}
function component(a, id = 'paper-A') { return a.eval(`getNotesComponent(${JSON.stringify(id)})`); }
function draft(a, id = 'paper-A') { return JSON.parse(a.eval(`JSON.stringify(getRecordDraft(${JSON.stringify(id)}))`)); }
function input(field, value) { field.value = value; field.fire('input'); }
function move(a, c) { const host = a.eval("document.createElement('section')"); a.eval('document.body').append(host); host.append(c.root); return host; }
function unload(a) {
  return a.eval("(() => { const e = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } }; window.listeners.beforeunload.forEach(fn => fn(e)); return e; })()");
}
function removePaper(a, id = 'paper-A') {
  const card = a.eval(`paperCard(${JSON.stringify(id)})`);
  const button = card.querySelector('.btn-delete[data-id]');
  a.elements.list.fire('click', button);
}
function condition(a, id, value) { a.elements[id].value = value; a.elements[id].fire(id.includes('search') ? 'input' : 'change'); }
function run() {
  const results = [];
  const test = (name, fn) => { try { fn(); results.push({ name, passed: true }); } catch (e) { results.push({ name, passed: false, error: e.stack }); } };
  test('initial registration preserves full storage and clean state, without writes', () => {
    const a = app(); const before = a.raw();
    assert.equal(a.eval('notesComponents.size'), 2); assert.equal(a.eval('recordDrafts.size'), 2);
    assert.equal(component(a).note.value, a.state()[0].conclusions);
    assert.deepEqual(draft(a), { conclusions: a.state()[0].conclusions, quoteText: '', quotePage: '' });
    assert.equal(a.eval('hasUnsavedChanges()'), false); assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
  });
  test('repeated component request reuses forms and handlers, even after relocation', () => {
    const a = app(); const c = component(a); move(a, c); input(c.note, 'Один вывод');
    for (let i = 0; i < 4; i++) assert.equal(a.eval('renderNotes(papers[0])') === c.root, true);
    c.noteForm.fire('submit'); assert.equal(a.writes.length, 1); assert.equal(component(a) === c, true);
    assert.equal(a.eval('notesComponents.size'), 2);
  });
  test('unknown source has no component or draft and no write', () => {
    const a = app(); assert.equal(a.eval("getNotesComponent('missing')"), null);
    assert.equal(a.eval("getRecordDraft('missing')"), null); assert.equal(a.eval("hasRecordDraft('missing')"), false);
    assert.equal(a.writes.length, 0);
  });
  for (const [field, key, value] of [['note', 'conclusions', 'Черновик'], ['quoteText', 'quoteText', ' Цитата '], ['page', 'quotePage', '0012']]) {
    test(`${field}: input synchronizes raw draft without touching storage`, () => {
      const a = app(); const before = a.raw(); input(component(a)[field], value);
      assert.equal(a.eval(`recordDrafts.get('paper-A').${key}`), value);
      assert.equal(a.eval("hasRecordDraft('paper-A')"), true); assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
    });
    for (const detached of [false, true]) test(`${field}: unload protects ${detached ? 'detached' : 'relocated hidden'} editor`, () => {
      const a = app(); const c = component(a); const host = move(a, c); host.hidden = true;
      if (detached) c.root.remove();
      // Программный ввод без input тоже должен обнаруживаться при проверке ухода.
      c[field].value = value;
      const event = unload(a); assert.equal(event.defaultPrevented, true); assert.equal(event.returnValue, '');
      assert.equal(draft(a)[key], value); assert.equal(a.writes.length, 0);
    });
  }
  test('clearing a saved conclusion and whitespace-only quote remain dirty', () => {
    const a = app(); const c = component(a); input(c.note, ''); assert.equal(unload(a).defaultPrevented, true);
    input(c.note, a.state()[0].conclusions); assert.equal(unload(a).defaultPrevented, false);
    input(c.quoteText, '   '); assert.equal(unload(a).defaultPrevented, true);
    input(c.quoteText, ''); assert.equal(unload(a).defaultPrevented, false);
  });
  test('reverting conclusion clears unsaved indication without writing', () => {
    const a = app(); const c = component(a); const original = c.note.value;
    input(c.note, 'Изменение'); assert.match(c.noteStatus.textContent, /несохранённые/);
    input(c.note, original); assert.equal(c.noteStatus.textContent, ''); assert.equal(unload(a).defaultPrevented, false);
    assert.equal(a.writes.length, 0);
  });
  test('dirty comparison follows latest saved conclusion instead of initial render snapshot', () => {
    const a = app(); const c = component(a); input(c.note, 'Первая правка'); c.noteForm.fire('submit');
    assert.equal(unload(a).defaultPrevented, false); input(c.note, 'Вторая правка'); assert.equal(unload(a).defaultPrevented, true);
    input(c.note, 'Первая правка'); assert.equal(unload(a).defaultPrevented, false); assert.equal(a.writes.length, 1);
  });
  test('unload does not discover records by scanning paper cards', () => {
    const a = app(); const c = component(a); c.root.remove(); input(c.note, 'Черновик без карточки');
    a.eval("paperCards = () => { throw Error('DOM scan must not run'); }");
    assert.equal(unload(a).defaultPrevented, true); assert.equal(draft(a).conclusions, 'Черновик без карточки');
    assert.equal(a.writes.length, 0);
  });
  test('independent A/B drafts survive navigation, sorting, hiding and representation changes', () => {
    const a = app(); const c = component(a); const b = component(a, 'B'); move(a, c);
    input(c.note, 'Вывод A черновик'); input(c.quoteText, 'Цитата A черновик'); input(c.page, '99'); input(b.note, 'Вывод B черновик');
    a.elements['nav-library'].fire('click'); a.elements['view-table'].fire('click');
    condition(a, 'library-search', 'не найдено'); condition(a, 'library-sort', 'title-asc');
    a.elements['nav-dashboard'].fire('click'); a.elements['nav-library'].fire('click'); a.elements['reset-library-filters'].fire('click');
    a.elements['view-cards'].fire('click');
    assert.deepEqual(draft(a), { conclusions: 'Вывод A черновик', quoteText: 'Цитата A черновик', quotePage: '99' });
    assert.equal(draft(a, 'B').conclusions, 'Вывод B черновик'); assert.equal(component(a) === c, true);
    assert.equal(a.writes.length, 0); assert.equal(unload(a).defaultPrevented, true);
  });
  for (const detached of [false, true]) test(`save conclusion from ${detached ? 'detached' : 'relocated'} component preserves quote draft and identities`, () => {
    const a = app(); const before = a.state()[0]; const c = component(a); move(a, c); if (detached) c.root.remove();
    input(c.quoteText, 'Не сохранять цитату'); input(c.page, '09'); input(c.note, ' Новый вывод '); c.noteForm.fire('submit');
    assert.deepEqual(a.state()[0], { ...before, conclusions: 'Новый вывод' });
    assert.deepEqual(draft(a), { conclusions: 'Новый вывод', quoteText: 'Не сохранять цитату', quotePage: '09' });
    assert.equal(a.writes.length, 1); assert.equal(unload(a).defaultPrevented, true);
  });
  test('saving a cleared conclusion makes clean state and does not change quote IDs', () => {
    const a = app(); const c = component(a); input(c.note, ''); c.noteForm.fire('submit');
    assert.equal(a.state()[0].conclusions, ''); assert.equal(a.state()[0].quotes[0].id, 'quote-A');
    assert.equal(draft(a).conclusions, ''); assert.equal(unload(a).defaultPrevented, false);
  });
  test('quote save from detached component clears only quote draft and preserves original IDs', () => {
    const a = app(); const c = component(a); c.root.remove(); const before = a.state()[0];
    input(c.note, 'Несохранённый вывод'); input(c.quoteText, ' Новая цитата '); input(c.page, '0017'); c.quoteForm.fire('submit');
    const saved = a.state()[0]; assert.deepEqual(saved.quotes[0], before.quotes[0]);
    assert.equal(saved.id, before.id); assert.equal(saved.addedAt, before.addedAt); assert.equal(saved.conclusions, before.conclusions);
    assert.equal(saved.quotes[1].text, 'Новая цитата'); assert.equal(saved.quotes[1].page, 17); assert.ok(saved.quotes[1].id);
    assert.deepEqual(draft(a), { conclusions: 'Несохранённый вывод', quoteText: '', quotePage: '' });
    assert.equal(unload(a).defaultPrevented, true);
  });
  for (const page of ['0', '-1', '1.5', 'abc', '']) test(`invalid page ${JSON.stringify(page)} keeps detached draft`, () => {
    const a = app(); const c = component(a); c.root.remove(); input(c.quoteText, 'Текст'); input(c.page, page); c.quoteForm.fire('submit');
    assert.equal(draft(a).quoteText, 'Текст'); assert.equal(draft(a).quotePage, page); assert.equal(a.writes.length, 0);
    assert.equal(a.state()[0].quotes.length, 1); assert.equal(c.quoteStatus.dataset.error, 'true');
  });
  for (const kind of ['note', 'quote']) test(`${kind}: write error preserves detached draft and retry succeeds`, () => {
    const faults = { write: true }; const a = app(faults); const c = component(a); c.root.remove(); const before = a.raw();
    input(c.note, 'Новый вывод'); input(c.quoteText, 'Новая цитата'); input(c.page, '18');
    const form = kind === 'note' ? c.noteForm : c.quoteForm;
    form.fire('submit'); assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
    assert.deepEqual(draft(a), { conclusions: 'Новый вывод', quoteText: 'Новая цитата', quotePage: '18' });
    assert.equal((kind === 'note' ? c.noteStatus : c.quoteStatus).dataset.error, 'true');
    faults.write = false; form.fire('submit'); assert.equal(a.writes.length, 1);
    assert.equal((kind === 'note' ? c.noteStatus : c.quoteStatus).dataset.error, 'false');
    assert.equal(kind === 'note' ? a.state()[0].conclusions : a.state()[0].quotes[1].text, kind === 'note' ? 'Новый вывод' : 'Новая цитата');
    assert.equal(kind === 'note' ? draft(a).quoteText : draft(a).conclusions, kind === 'note' ? 'Новая цитата' : 'Новый вывод');
  });
  test('deleting last quote uses registered editor focus, not list parent structure', () => {
    const a = app(); const c = component(a); move(a, c); const separate = a.eval("document.createElement('div')"); separate.append(c.quotes);
    input(c.note, 'Черновик вывода'); input(c.quoteText, 'Черновик цитаты'); input(c.page, '33');
    c.quotes.children[0].querySelector('button').fire('click');
    assert.equal(a.state()[0].quotes.length, 0); assert.equal(a.eval('document.activeElement') === c.quoteText, true);
    assert.deepEqual(draft(a), { conclusions: 'Черновик вывода', quoteText: 'Черновик цитаты', quotePage: '33' });
    assert.equal(a.state()[1].quotes[0].id, 'quote-B');
  });
  test('quote deletion failure retains saved list, registry and both drafts', () => {
    const a = app({ write: true }); const c = component(a); c.root.remove(); input(c.note, 'Вывод'); input(c.page, '1');
    const before = a.raw(); c.quotes.children[0].querySelector('button').fire('click');
    assert.equal(c.quotes.children.length, 1); assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
    assert.equal(draft(a).conclusions, 'Вывод'); assert.equal(draft(a).quotePage, '1');
  });
  test('modal edit of source with relocated records preserves draft and updates quote label', () => {
    const a = app(); const c = component(a); move(a, c); input(c.note, 'Вывод черновик'); input(c.page, '77');
    a.elements['nav-library'].fire('click');
    a.eval("paperCard('paper-A')").querySelector('.paper-actions').children.find(n => n.textContent === 'Редактировать').fire('click');
    a.elements.title.value = 'Полное новое название'; a.elements['paper-form'].fire('submit');
    assert.equal(a.state()[0].title, 'Полное новое название'); assert.equal(a.state()[0].quotes[0].id, 'quote-A');
    assert.equal(draft(a).conclusions, 'Вывод черновик'); assert.equal(draft(a).quotePage, '77');
    assert.match(c.quotes.attributes['aria-label'], /Полное новое название/);
  });
  test('notes action and record search use registered relocated component', () => {
    const a = app(); const c = component(a); move(a, c); a.elements['nav-library'].fire('click'); a.elements['view-table'].fire('click');
    a.eval("openPaperDetails('paper-A', 'notes')"); assert.equal(a.eval('document.activeElement') === c.note, true); assert.equal(c.root.open, true);
    c.root.open = false; condition(a, 'record-search', 'ПРИМЕРАХ'); assert.equal(c.root.open, true); assert.equal(a.writes.length, 0);
  });
  test('successful article deletion releases only its component and draft after persistence', () => {
    const a = app(); const c = component(a); const b = component(a, 'B'); move(a, c); input(c.note, 'A'); input(b.note, 'B черновик'); removePaper(a);
    assert.equal(component(a), null); assert.equal(draft(a), null); assert.equal(c.root.parentElement, null);
    assert.equal(a.eval('notesComponents.size'), 1); assert.equal(component(a, 'B') === b, true); assert.equal(draft(a, 'B').conclusions, 'B черновик');
    assert.equal(a.state().length, 1); assert.equal(a.state()[0].id, 'B'); assert.equal(unload(a).defaultPrevented, true);
  });
  test('last confirmed deletion leaves no phantom draft warning; new article registers once', () => {
    const a = app(); input(component(a).note, 'Удаляемый черновик'); removePaper(a); removePaper(a, 'B');
    assert.equal(a.eval('notesComponents.size'), 0); assert.equal(a.eval('recordDrafts.size'), 0);
    assert.equal(unload(a).defaultPrevented, false); a.add('Новая статья');
    const id = a.state()[0].id; assert.ok(component(a, id)); assert.equal(a.eval('notesComponents.size'), 1);
    assert.deepEqual(draft(a, id), { conclusions: '', quoteText: '', quotePage: '' }); assert.equal(unload(a).defaultPrevented, false);
  });
  for (const faults of [{ cancel: true }, { write: true }]) test(`article deletion ${faults.cancel ? 'cancel' : 'failure'} preserves detached component/draft`, () => {
    const a = app(faults); const c = component(a); c.root.remove(); input(c.note, 'Оставить'); const before = a.raw(); removePaper(a);
    assert.equal(component(a) === c, true); assert.equal(draft(a).conclusions, 'Оставить'); assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
  });
  test('late events from deleted source cannot resurrect article or overwrite other data', () => {
    const a = app(); const c = component(a); removePaper(a); const before = a.raw();
    c.note.value = 'Поздний вывод'; c.noteForm.fire('submit');
    c.quoteText.value = 'Поздняя цитата'; c.page.value = '12'; c.quoteForm.fire('submit');
    c.quotes.children[0].querySelector('button').fire('click');
    assert.equal(a.raw(), before); assert.equal(a.writes.length, 1); assert.equal(component(a), null); assert.equal(draft(a), null);
    assert.equal(c.noteStatus.dataset.error, 'true'); assert.equal(c.quoteStatus.dataset.error, 'true');
  });
  test('clean relocated editors do not warn; bibliography modal still warns independently', () => {
    const a = app(); component(a).root.remove(); assert.equal(unload(a).defaultPrevented, false);
    a.elements['add-paper-shortcut'].fire('click'); input(a.elements.title, 'Модальный черновик');
    assert.equal(unload(a).defaultPrevented, true); a.elements['paper-modal-cancel'].fire('click');
    assert.equal(unload(a).defaultPrevented, false); assert.equal(a.writes.length, 0);
  });
  test('search, metrics and global TXT ignore relocated drafts', () => {
    const a = app(); const c = component(a); move(a, c); input(c.note, 'НЕЭКСПОРТИРУЕМЫЙ'); input(c.quoteText, 'НОВАЯЦИТАТА'); input(c.page, '123');
    condition(a, 'record-search', 'НЕЭКСПОРТИРУЕМЫЙ'); assert.equal(a.elements['search-result'].textContent, 'Найдено статей: 0 из 2');
    assert.equal(a.eval('dashboardSummary(papers).notes'), 2);
    a.elements['download-records'].fire('click'); assert.match(a.blobs[0], /Нейросети/); assert.match(a.blobs[0], /Вывод B/);
    assert.doesNotMatch(a.blobs[0], /НЕЭКСПОРТИРУЕМЫЙ|НОВАЯЦИТАТА/); assert.equal(a.writes.length, 0);
  });
  test('legacy article initializes empty quote draft and retains compatible persisted shape', () => {
    const raw = JSON.stringify([{ id: 'old', title: 'Старая статья', addedAt: 1 }]); const a = open(raw);
    assert.deepEqual(draft(a, 'old'), { conclusions: '', quoteText: '', quotePage: '' }); assert.equal(a.raw(), raw); assert.equal(a.writes.length, 0);
  });
  for (const raw of [null, '{broken']) test(`${raw === null ? 'empty' : 'unreadable'} library has no phantom editor or unload warning`, () => {
    const a = open(raw); assert.equal(a.eval('notesComponents.size'), 0); assert.equal(a.eval('recordDrafts.size'), 0);
    assert.equal(unload(a).defaultPrevented, false); assert.equal(a.raw(), raw); assert.equal(a.writes.length, 0);
  });
  return { passed: results.filter(r => r.passed).length, total: results.length, results };
}
module.exports = run;
if (require.main === module) { const r = run(); console.log(JSON.stringify(r, null, 2)); if (r.passed !== r.total) process.exitCode = 1; }
