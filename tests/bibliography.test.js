'use strict';

// Запуск: node tests/bibliography.test.js. Только искусственные данные и встроенные модули.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, legacy, extended } = require('./model-data.test.js').helpers;
const names = ['title', 'doi', 'authors', 'year', 'journal', 'keywords', 'category'];
const full = {
  title: ' Deep learning ', doi: 'https://doi.org/10.1038/nature14539',
  authors: ' Yann LeCun; Yoshua Bengio; Geoffrey Hinton ', year: '2015', journal: ' Nature ',
  keywords: ' нейросети, ,НЕЙРОСЕТИ, обучение, ', category: ' ИИ ',
};

function add(app, values) {
  for (const name of names) app.elements[name].value = values[name] ?? '';
  app.elements['paper-form'].fire('submit');
}
function card(app, id = 'paper-A') { return app.elements.list.children.find((item) => item.dataset.id === id); }
function findText(element, text) {
  for (const child of element.children) {
    if (child.textContent === text) return child;
    const found = findText(child, text); if (found) return found;
  }
  return null;
}
function edit(app, id = 'paper-A') {
  app.elements['nav-library'].fire('click');
  const item = card(app, id);
  findText(item, 'Редактировать').fire('click');
  return app.eval('editor');
}
function submit(ed) { ed.host.querySelector('form').fire('submit'); }
function cancel(ed) { findText(ed.host, 'Отмена').fire('click'); }
function change(ed, name, value) { ed.fields[name].value = value; ed.fields[name].fire('input'); }
function pair() { return [extended(), { ...legacy(), id: 'paper-B', title: 'CRISPR-Cas9', doi: '10.1126/science.1225829', conclusions: 'Нужно больше данных', quotes: [] }]; }

function run() {
  const results = [];
  const test = (name, action) => {
    try { action(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.stack }); }
  };
  test('add complete bibliography: trim, normalize DOI/keywords, render tags and reset all fields', () => {
    const app = open(); add(app, full); const p = app.state()[0];
    assert.equal(p.title, 'Deep learning'); assert.equal(p.doi, '10.1038/nature14539');
    assert.equal(p.authors, full.authors.trim()); assert.equal(p.year, 2015); assert.equal(p.journal, 'Nature');
    assert.deepEqual(p.keywords, ['нейросети', 'обучение']); assert.equal(p.category, 'ИИ');
    for (const name of names) assert.equal(app.elements[name].value, '');
    assert.equal(app.elements['paper-modal'].open || false, false);
    const item = card(app, p.id);
    assert.ok(findText(item, 'Авторы: ' + full.authors.trim()));
    assert.ok(findText(item, 'Год публикации: 2015')); assert.ok(findText(item, 'Журнал: Nature'));
    assert.ok(findText(item, 'Категория: ИИ'));
    assert.deepEqual(item.querySelector('.keyword-list').children.map((tag) => tag.textContent), ['нейросети', 'обучение']);
    assert.deepEqual(open(app.raw()).state(), app.state());
  });
  test('add title only, no empty metadata rows, defaults and no DOI', () => {
    const app = open(); add(app, { title: 'Только название' }); const p = app.state()[0];
    assert.equal(p.year, null); assert.deepEqual(p.keywords, []); assert.equal(p.authors, '');
    assert.equal(card(app, p.id).querySelector('.paper-metadata').children.length, 0);
    assert.ok(findText(card(app, p.id), 'DOI не указан'));
  });
  test('only title is required in HTML and editor', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const inputs = [...html.matchAll(/<input\b[^>]+>/g)];
    assert.equal(inputs.filter(([tag]) => /\brequired\b/.test(tag)).length, 1);
    assert.match(inputs.find(([tag]) => /\brequired\b/.test(tag))[0], /id="title"/);
    const app = open(JSON.stringify([legacy()])); const ed = edit(app);
    assert.deepEqual(names.filter((name) => ed.fields[name].required), ['title']);
  });
  test('editor prefills every existing value and only one editor opens', () => {
    const app = open(JSON.stringify(pair())); const ed = edit(app);
    assert.equal(ed.fields.title.value, 'Deep learning'); assert.equal(ed.fields.doi.value, '10.1038/nature14539');
    assert.equal(ed.fields.year.value, '2015'); assert.equal(ed.fields.keywords.value, 'нейросети, обучение');
    assert.equal(ed.fields.authors.value, extended().authors); assert.equal(ed.fields.journal.value, 'Nature');
    assert.equal(ed.fields.category.value, 'ИИ'); assert.ok(ed.fields.title.focused);
    const again = edit(app); assert.equal(again, ed); assert.equal(ed.host.children.length, 1);
    const next = edit(app, 'paper-B'); assert.equal(next.id, 'paper-B'); assert.equal(next.host, ed.host); assert.equal(next.fields.title.value, pair()[1].title);
  });
  test('legacy metadata prefills empty fields and can be saved without changing records', () => {
    const p = legacy(); const app = open(JSON.stringify([p])); const ed = edit(app);
    for (const name of ['authors', 'year', 'journal', 'keywords', 'category']) assert.equal(ed.fields[name].value, '');
    change(ed, 'journal', 'Nature'); submit(ed);
    for (const key of Object.keys(p)) assert.deepEqual(app.state()[0][key], p[key]);
    assert.equal(app.state()[0].journal, 'Nature');
  });
  test('save every bibliography field; keep IDs/date/status/notes/quote IDs/unknown properties', () => {
    const original = extended(); const app = open(JSON.stringify([original])); const item = card(app); const ed = edit(app);
    const changed = { title: 'Обновлённая статья', doi: 'doi:10.1234/new', authors: ' Новый автор ', year: '2020', journal: ' Новый журнал ', keywords: 'A, a, Б, ', category: ' Новая категория ' };
    for (const [name, value] of Object.entries(changed)) change(ed, name, value);
    submit(ed); const p = app.state()[0];
    assert.deepEqual(p, { ...original, title: 'Обновлённая статья', doi: '10.1234/new', authors: 'Новый автор', year: 2020, journal: 'Новый журнал', keywords: ['A', 'Б'], category: 'Новая категория' });
    assert.equal(app.eval('editor'), null); assert.ok(findText(item, 'Обновлённая статья'));
    assert.equal(item.querySelector('.paper-message').textContent, 'Изменения сохранены');
    assert.equal(item.querySelector('.btn-delete[data-id]').attributes['aria-label'], 'Удалить статью «Обновлённая статья»');
    assert.equal(item.querySelector('.quote-list').attributes['aria-label'], 'Цитаты статьи «Обновлённая статья»');
    assert.ok(ed.button.focused); assert.deepEqual(open(app.raw()).state(), app.state());
  });
  test('cancel has no writes, preserves fields and returns focus', () => {
    const raw = JSON.stringify([extended()]); const app = open(raw); const ed = edit(app);
    change(ed, 'title', 'Не сохранять'); cancel(ed);
    assert.equal(app.raw(), raw); assert.equal(app.writes.length, 0); assert.equal(app.eval('editor'), null);
    assert.ok(ed.button.focused); assert.equal(ed.host.hidden, true); assert.equal(ed.host.children.length, 1); assert.equal(app.confirmations.at(-1), 'Отменить несохранённые изменения?');
    assert.equal(edit(app).fields.title.value, 'Deep learning');
  });
  for (const doi of ['10.1038/nature14539', 'doi:10.1038/NATURE14539', 'https://doi.org/10.1038/nature14539']) {
    test(`save own DOI allowed: ${doi}`, () => {
      const app = open(JSON.stringify(pair())); const ed = edit(app); change(ed, 'doi', doi); submit(ed);
      assert.equal(app.eval('editor'), null); assert.equal(app.state()[0].doi, doi.replace(/^doi:/, '').replace(/^https:\/\/doi.org\//, ''));
    });
  }
  for (const doi of ['10.1126/science.1225829', 'doi:10.1126/SCIENCE.1225829', 'https://doi.org/10.1126/science.1225829']) {
    test(`other article DOI blocked on edit: ${doi}`, () => {
      const app = open(JSON.stringify(pair())); const before = app.raw(); const ed = edit(app);
      change(ed, 'doi', doi); change(ed, 'authors', 'Введённый автор'); submit(ed);
      assert.equal(app.raw(), before); assert.equal(app.writes.length, 0); assert.equal(app.eval('editor'), ed);
      assert.equal(ed.fields.doi.value, doi); assert.equal(ed.fields.authors.value, 'Введённый автор');
      assert.equal(ed.fields.doi.attributes['aria-invalid'], 'true'); assert.ok(ed.fields.doi.focused);
      assert.ok(ed.fields.doi.attributes['aria-describedby'].split(' ').includes('doi-error'));
      assert.match(app.elements['doi-error'].textContent, /уже есть/);
    });
  }
  test('duplicate DOI blocked even when other card hidden by notes search', () => {
    const app = open(JSON.stringify(pair())); app.elements['record-search'].value = 'нейросети';
    app.elements['record-search'].fire('input'); assert.equal(card(app, 'paper-B').hidden, true);
    const ed = edit(app); change(ed, 'doi', '10.1126/science.1225829'); submit(ed);
    assert.equal(app.writes.length, 0); assert.match(app.elements['doi-error'].textContent, /уже есть/);
  });
  for (const year of ['999', String(new Date().getFullYear() + 1), '2015.5', 'abc', '2e3', '+2015', '-2015', '02015']) {
    test(`invalid year retained in add and edit: ${year}`, () => {
      const app = open(JSON.stringify([extended()])); const before = app.raw();
      add(app, { title: 'Ввод', year, authors: 'Автор' });
      assert.equal(app.raw(), before); assert.equal(app.elements.year.value, year); assert.equal(app.elements.authors.value, 'Автор');
      assert.equal(app.elements.year.attributes['aria-invalid'], 'true'); assert.ok(app.elements.year.focused);
      const ed = edit(app); change(ed, 'year', year); submit(ed);
      assert.equal(app.raw(), before); assert.equal(ed.fields.year.value, year); assert.equal(app.eval('editor'), ed);
      assert.equal(ed.fields.year.attributes['aria-invalid'], 'true'); assert.ok(ed.fields.year.focused);
    });
  }
  for (const year of ['', '1000', String(new Date().getFullYear())]) test(`valid year boundary ${year || 'empty'}`, () => {
    const app = open(); add(app, { title: 'Граница', year });
    assert.equal(app.state().length, 1); assert.equal(app.state()[0].year, year ? Number(year) : null);
    const ed = edit(app, app.state()[0].id); submit(ed); assert.equal(app.eval('editor'), null);
  });
  test('blank title and invalid DOI retain all editor inputs; correction clears error', () => {
    const app = open(JSON.stringify([extended()])); const ed = edit(app); const before = app.raw();
    change(ed, 'title', '  '); change(ed, 'doi', '12345'); submit(ed);
    assert.equal(ed.fields.title.attributes['aria-invalid'], 'true'); assert.equal(app.raw(), before);
    change(ed, 'title', 'Исправлено'); assert.equal(ed.fields.title.hasAttribute('aria-invalid'), false);
    submit(ed); assert.equal(ed.fields.doi.attributes['aria-invalid'], 'true'); assert.equal(app.raw(), before);
    change(ed, 'doi', ''); submit(ed); assert.equal(app.state()[0].title, 'Исправлено'); assert.equal(app.state()[0].doi, '');
  });
  test('all optional fields can be cleared; comma-only keywords become empty', () => {
    const app = open(JSON.stringify([extended()])); const ed = edit(app);
    for (const name of names.filter((name) => name !== 'title')) change(ed, name, name === 'keywords' ? ' , , ' : ' ');
    submit(ed); const p = app.state()[0];
    assert.equal(p.doi, ''); assert.equal(p.year, null); assert.equal(p.authors, ''); assert.equal(p.category, '');
    assert.equal(p.journal, ''); assert.deepEqual(p.keywords, []);
    assert.equal(card(app).querySelector('.paper-metadata').children.length, 0);
  });
  test('status and saved notes changed while editor open are not reverted on save', () => {
    const app = open(JSON.stringify([extended()])); const item = card(app); const ed = edit(app);
    const select = item.querySelector('select'); select.value = 'done'; app.elements.list.fire('change', select);
    const noteForm = item.querySelector('.notes-form'); noteForm.querySelector('textarea').value = 'Новый сохранённый вывод'; noteForm.fire('submit');
    const quoteForm = item.querySelector('.quote-form'); quoteForm.querySelector('textarea').value = 'Новая цитата';
    quoteForm.querySelector('input').value = '25'; quoteForm.fire('submit');
    const current = app.state()[0]; change(ed, 'title', 'Новый заголовок'); submit(ed);
    assert.deepEqual(app.state()[0], { ...current, title: 'Новый заголовок' });
  });
  test('own and other unsaved conclusions and quote drafts survive edit/save/add/search', () => {
    const app = open(JSON.stringify(pair())); const a = card(app); const b = card(app, 'paper-B');
    const noteA = a.querySelector('.notes-form').querySelector('textarea');
    const noteB = b.querySelector('.notes-form').querySelector('textarea');
    const quote = a.querySelector('.quote-form').querySelector('textarea');
    noteA.value = 'Черновик A'; noteB.value = 'Черновик B'; quote.value = 'Черновик цитаты';
    const ed = edit(app); change(ed, 'title', 'Исправлено'); submit(ed);
    add(app, { title: 'Новая статья' });
    app.elements['record-search'].value = 'нет совпадений'; app.elements['record-search'].fire('input');
    app.elements['record-search'].value = ''; app.elements['record-search'].fire('input');
    assert.equal(a.querySelector('.notes-form').querySelector('textarea'), noteA);
    assert.equal(noteA.value, 'Черновик A'); assert.equal(noteB.value, 'Черновик B'); assert.equal(quote.value, 'Черновик цитаты');
    assert.equal(app.state().find((p) => p.id === 'paper-A').conclusions, extended().conclusions);
    assert.equal(app.state().find((p) => p.id === 'paper-B').conclusions, pair()[1].conclusions);
  });
  test('dirty editor switch: refusal retains input; agreement loads other paper into shared form', () => {
    const app = open(JSON.stringify(pair())); const ed = edit(app); change(ed, 'title', 'Черновик');
    app.faults.cancel = true; edit(app, 'paper-B'); assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.title.value, 'Черновик');
    app.faults.cancel = false; const next = edit(app, 'paper-B'); assert.equal(next.id, 'paper-B');
    assert.equal(next.host, ed.host); assert.equal(next.fields.title.value, pair()[1].title); assert.equal(app.writes.length, 0);
  });
  test('dirty editor search: refuse restores previous query and visibility; confirm discards', () => {
    const app = open(JSON.stringify(pair())); const ed = edit(app); change(ed, 'journal', 'Черновик');
    app.faults.cancel = true; app.elements['record-search'].value = 'нет'; app.elements['record-search'].fire('input');
    assert.equal(app.elements['record-search'].value, ''); assert.equal(card(app).hidden, false); assert.equal(app.eval('editor'), ed);
    app.faults.cancel = false; app.elements['record-search'].value = 'нет'; app.elements['record-search'].fire('input');
    assert.equal(app.eval('editor'), null); assert.equal(card(app).hidden, true); assert.equal(app.writes.length, 0);
  });
  test('deletion cancellation, write failure and success preserve editor appropriately', () => {
    const app = open(JSON.stringify([extended()])); const ed = edit(app); change(ed, 'title', 'Черновик');
    const button = card(app).querySelector('.btn-delete[data-id]'); const before = app.raw();
    app.faults.cancel = true; app.elements.list.fire('click', button); assert.equal(app.eval('editor'), ed);
    app.faults.cancel = false; app.faults.write = true; app.elements.list.fire('click', button);
    assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.title.value, 'Черновик'); assert.equal(app.raw(), before);
    app.faults.write = false; app.elements.list.fire('click', button);
    assert.equal(app.eval('editor'), null); assert.equal(app.state().length, 0);
  });
  test('refusing discard after approving deletion keeps edited article and draft', () => {
    const app = open(JSON.stringify([extended()])); const ed = edit(app); change(ed, 'year', '2016');
    const before = app.raw(); let calls = 0; app.faults.confirm = () => ++calls === 1;
    app.elements.list.fire('click', card(app).querySelector('.btn-delete[data-id]'));
    assert.equal(calls, 2); assert.equal(app.raw(), before); assert.equal(app.eval('editor'), ed);
    assert.equal(ed.fields.year.value, '2016'); assert.equal(app.writes.length, 0);
  });
  test('clean editor switch/search do not request discard confirmation', () => {
    const app = open(JSON.stringify(pair())); edit(app); edit(app, 'paper-B');
    app.elements['record-search'].value = 'нейросети'; app.elements['record-search'].fire('input');
    assert.equal(app.confirmations.length, 0); assert.equal(app.eval('editor'), null);
    assert.equal(app.elements['record-search'].value, 'нейросети'); assert.equal(card(app, 'paper-B').hidden, true);
  });
  test('duplicate DOI on add retains all seven inputs without writes', () => {
    const app = open(JSON.stringify([extended()])); add(app, full);
    for (const name of names) assert.equal(app.elements[name].value, full[name]);
    assert.equal(app.writes.length, 0); assert.match(app.elements['doi-error'].textContent, /уже есть/);
  });
  for (const prefix of ['doi:', 'https://doi.org/']) {
    test('add rejects a DOI prefix without an identifier and saves after correction: ' + prefix, () => {
      const app = open();
      const { elements } = app;
      elements['add-paper-shortcut'].fire('click');
      const values = { ...full, doi: prefix };
      add(app, values);

      assert.equal(elements['paper-modal'].open, true);
      assert.equal(app.writes.length, 0);
      assert.equal(app.state().length, 0);
      assert.equal(app.eval('document.activeElement'), elements.doi);
      for (const name of names) assert.equal(elements[name].value, values[name]);
      const error = elements['doi-error'];
      assert.equal(error.parentElement, elements.doi.parentElement);
      assert.equal(error.textContent, 'DOI начинается с 10. и содержит /, например 10.1038/nature14539');

      elements.doi.value = prefix + '10.1038/nature14539';
      elements.doi.fire('input');
      assert.equal(error.textContent, '');
      assert.equal(app.writes.length, 0);
      elements['paper-form'].fire('submit');
      assert.equal(elements['paper-modal'].open, false);
      assert.equal(app.state()[0].doi, '10.1038/nature14539');
      assert.equal(app.writes.length, 1);
    });
  }
  test('search refusal restores nonempty previous query', () => {
    const app = open(JSON.stringify(pair())); app.elements['record-search'].value = 'нейросети';
    app.elements['record-search'].fire('input'); const ed = edit(app); change(ed, 'title', 'Черновик');
    app.faults.cancel = true; app.elements['record-search'].value = ''; app.elements['record-search'].fire('input');
    assert.equal(app.elements['record-search'].value, 'нейросети'); assert.equal(card(app, 'paper-B').hidden, true);
    assert.equal(app.eval('editor'), ed); assert.equal(app.writes.length, 0);
  });
  test('edit write failure retains all values and persisted state; retry succeeds', () => {
    const app = open(JSON.stringify([extended()])); const before = app.raw(); const ed = edit(app);
    for (const [name, value] of Object.entries(full)) change(ed, name, value);
    app.faults.write = true; submit(ed); assert.equal(app.raw(), before); assert.equal(app.eval('editor'), ed);
    assert.deepEqual(app.state(), [extended()]); assert.match(app.elements.hint.textContent, /Не удалось сохранить/);
    for (const name of names) assert.equal(ed.fields[name].value, full[name]);
    app.faults.write = false; submit(ed); assert.equal(app.eval('editor'), null); assert.equal(app.writes.length, 1);
  });
  test('add write failure retains seven fields, then resets after retry', () => {
    const app = open(null, { write: true }); add(app, full);
    assert.equal(app.state().length, 0); assert.equal(app.raw(), null);
    for (const name of names) assert.equal(app.elements[name].value, full[name]);
    app.faults.write = false; app.elements['paper-form'].fire('submit'); assert.equal(app.state().length, 1);
    for (const name of names) assert.equal(app.elements[name].value, '');
  });
  test('read protection also blocks extended addition without clearing input', () => {
    const app = open('{broken-json'); add(app, full); assert.equal(app.writes.length, 0); assert.equal(app.raw(), '{broken-json');
    for (const name of names) assert.equal(app.elements[name].value, full[name]);
    assert.match(app.elements.hint.textContent, /Запись заблокирована/);
  });
  test('user HTML and long keyword stored/displayed as text', () => {
    const app = open(); const html = '<img src=x onerror=alert(1)>'; const long = 'ДлинноеСлово'.repeat(100);
    add(app, { title: html, authors: html, journal: html, category: html, keywords: html + ', ' + long });
    const item = app.elements.list.children[0]; assert.ok(findText(item, 'Авторы: ' + html));
    assert.equal(item.querySelector('.keyword-list').children[0].textContent, html);
    assert.equal(item.querySelector('.keyword-list').children[0].children.length, 0);
    assert.equal(item.querySelector('.keyword-list').children[1].textContent, long);
    const ed = edit(app, app.state()[0].id); assert.equal(ed.fields.title.value, html);
  });
  test('TXT reflects saved edited name/DOI and saved notes, excludes draft conclusions', () => {
    const app = open(JSON.stringify([extended()])); const ed = edit(app);
    change(ed, 'title', 'Новое название'); change(ed, 'doi', '10.1234/edited'); submit(ed);
    card(app).querySelector('.notes-form').querySelector('textarea').value = 'Не экспортировать';
    app.elements['download-records'].fire('click');
    assert.match(app.blobs[0], /Новое название/); assert.match(app.blobs[0], /10.1234\/edited/);
    assert.match(app.blobs[0], /Страница 12/); assert.doesNotMatch(app.blobs[0], /Не экспортировать/);
  });
  return { passed: results.filter((r) => r.passed).length, total: results.length, results };
}

module.exports = run;
if (require.main === module) {
  const report = run(); console.log(JSON.stringify(report, null, 2));
  if (report.passed !== report.total) process.exitCode = 1;
}
