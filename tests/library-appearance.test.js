'use strict';
// Проверки DOM и CSS-контракта; не заменяют визуальную приёмку в Chrome.
// Запуск без зависимостей: node tests/library-appearance.test.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, extended } = require('./model-data.test.js').helpers;
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
function app(changes = {}) {
  const a = open(JSON.stringify([{ ...extended(), ...changes }]));
  a.elements['nav-library'].fire('click'); a.elements['view-table'].fire('click'); return a;
}
function entry(a, mobile = false) { return a.eval(`${mobile ? 'mobileRows' : 'tableRows'}.get('paper-A')`); }
function run() {
  const results = [];
  const test = (name, fn) => { try { fn(); results.push({ name, passed: true }); } catch (e) { results.push({ name, passed: false, error: e.stack }); } };
  const labels = { details: 'Подробности', edit: 'Редактировать', notes: 'Заметки и цитаты', delete: 'Удалить' };
  for (const mobile of [false, true]) for (const [action, label] of Object.entries(labels)) {
    test(`${mobile ? 'mobile' : 'desktop'} ${action} icon is local, decorative and accessibly named`, () => {
      const a = app(); const button = entry(a, mobile).actions[action]; const svg = button.querySelector('svg');
      assert.equal(button.textContent, ''); assert.equal(button.attributes.title, label);
      assert.equal(button.attributes['aria-label'], `${label}: Deep learning`);
      assert.equal(svg.attributes['aria-hidden'], 'true'); assert.equal(svg.attributes.focusable, 'false');
      assert.equal(svg.attributes.viewBox, '0 0 24 24'); assert.ok(svg.querySelector('path').attributes.d);
      assert.equal(a.writes.length, 0);
    });
  }
  for (const [authors, expected] of [['', '—'], ['Yann LeCun', 'Yann LeCun'], ['Yann LeCun; Yoshua Bengio', 'Yann LeCun; Yoshua Bengio'],
    ['Yann LeCun; Yoshua Bengio; Geoffrey Hinton', 'Yann LeCun; Yoshua Bengio et al.'],
    [' A, B, C, D ', 'A; B et al.'], ['А. Иванов\nБ. Петров\nВ. Сидоров', 'А. Иванов; Б. Петров et al.']]) {
    test(`compact authors for ${JSON.stringify(authors)}`, () => {
      const a = app({ authors });
      for (const mobile of [false, true]) { assert.equal(entry(a, mobile).cells.authors.textContent, expected); assert.equal(entry(a, mobile).cells.authors.attributes.title, authors.trim() || '—'); }
      assert.equal(a.state()[0].authors, authors); assert.equal(a.writes.length, 0);
    });
  }
  test('full author list is preserved in details and edit form without changing records', () => {
    const authors = 'Yann LeCun; Yoshua Bengio; Geoffrey Hinton'; const a = app({ authors }); const before = a.raw();
    entry(a).actions.details.fire('click');
    const card = a.eval("paperCard('paper-A')");
    assert.ok(card.querySelector('.paper-metadata').children.some(n => n.textContent.includes(authors)));
    entry(a).actions.edit.fire('click'); assert.equal(a.eval('editor.fields.authors.value'), authors);
    a.elements['view-cards'].fire('click'); a.elements['view-table'].fire('click');
    assert.equal(a.eval('editor.fields.authors.value'), authors); assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
  });
  test('long title remains complete as text/tooltip and in details', () => {
    const title = 'Исследование нейросетевых методов анализа научных публикаций '.repeat(10); const a = app({ title });
    for (const mobile of [false, true]) {
      assert.equal(entry(a, mobile).cells.title.textContent, title.trim()); assert.equal(entry(a, mobile).cells.title.attributes.title, title.trim());
    }
    entry(a).actions.details.fire('click'); assert.equal(a.eval("paperCard('paper-A')").querySelector('.paper-title').textContent, title);
    assert.equal(a.state()[0].title, title); assert.equal(a.writes.length, 0);
  });
  test('missing bibliography uses an em dash in each row projection', () => {
    const a = app({ authors: '', year: null, journal: '', category: '' });
    for (const mobile of [false, true]) for (const key of ['authors', 'year', 'journal', 'category']) assert.equal(entry(a, mobile).cells[key].textContent, '—');
    assert.equal(a.state()[0].year, null); assert.equal(a.state()[0].category, '');
  });
  for (const status of ['toread', 'reading', 'done']) test(`status ${status} has a readable full label and visual hook in both rows`, () => {
    const a = app({ status });
    for (const mobile of [false, true]) {
      const e = entry(a, mobile); assert.equal(e.row.dataset.status, status); assert.equal(e.select.dataset.status, status); assert.equal(e.select.value, status);
      assert.equal(e.select.children.length, 3); assert.ok(e.select.children.every(n => n.textContent.length));
      assert.equal(e.select.attributes['aria-label'], 'Статус: Deep learning');
    }
  });
  test('changing status updates visual hooks without extra storage writes', () => {
    const a = app(); const select = entry(a).select; select.value = 'done'; select.fire('change');
    assert.equal(entry(a).select.dataset.status, 'done'); assert.equal(entry(a, true).select.dataset.status, 'done');
    assert.equal(a.eval("paperCard('paper-A').dataset.status"), 'done'); assert.equal(a.writes.length, 1);
  });
  test('four actions have different icon paths and preserve details/edit/notes/delete handlers', () => {
    const a = app(); assert.equal(new Set(Object.values(entry(a).actions).map(b => b.querySelector('svg').querySelector('path').attributes.d)).size, 4);
    entry(a).actions.details.fire('click'); assert.equal(a.elements['library-detail-panel'].hidden, false);
    entry(a).actions.edit.fire('click'); assert.ok(a.eval('editor'));
    a.eval('editor').host.querySelector('.edit-actions').children[1].fire('click');
    entry(a).actions.notes.fire('click'); assert.equal(a.eval("paperCard('paper-A')").querySelector('.paper-notes').open, true);
    a.faults.cancel = true; entry(a).actions.delete.fire('click'); assert.equal(a.state().length, 1); assert.equal(a.writes.length, 0);
  });
  test('view switch has decorative SVGs, text labels and correct pressed state', () => {
    const a = app();
    for (const mode of ['cards', 'table']) {
      const button = a.elements[`view-${mode}`]; assert.ok(button.querySelector('span').textContent);
      assert.ok(button.attributes['aria-label'].includes(button.querySelector('span').textContent));
      const svg = button.querySelector('svg'); assert.equal(svg.attributes['aria-hidden'], 'true'); assert.equal(svg.attributes.focusable, 'false');
      button.fire('click'); assert.equal(button.attributes['aria-pressed'], 'true');
    }
    assert.equal(a.writes.length, 0);
  });
  test('icon target declares both width and height at least 44px, visible focus is retained', () => {
    const result = entry(app());
    const button = result.actions.details.className.split(' ');
    for (const utility of ['size-11', 'min-w-[44px]', 'min-h-[44px]', 'focus-visible:outline-primary!']) {
      assert.ok(button.includes(utility), utility);
    }
    assert.match(css, /:focus-visible\s*\{[^}]*outline:/);
    assert.ok(result.actions.details.querySelector('svg').attributes.class.split(' ').includes('pointer-events-none'));
  });
  test('title clamp is three lines; authors are two; no stored content is truncated', () => {
    const a = app();
    assert.ok(entry(a).cells.title.className.split(' ').includes('line-clamp-3'));
    assert.ok(entry(a).cells.authors.className.split(' ').includes('line-clamp-2'));
    assert.equal(a.raw(), JSON.stringify([extended()]));
  });
  test('table has horizontal separators, hover/focus highlighting and title gets remaining width', () => {
    const row = entry(app()).row;
    const cell = row.querySelector('.cell-title').className.split(' ');
    for (const utility of ['p-1.5', 'border-0', 'border-b', 'border-outline-variant', 'wrap-break-word']) assert.ok(cell.includes(utility), utility);
    assert.match(row.className, /hover:bg-surface-container-high focus-within:bg-surface-container-high/);
    assert.match(html, /<th class="[^"]* w-auto" scope="col">Название/);
    assert.match(html, /<th class="[^"]* w-\[196px\]" scope="col">Действия/);
  });
  test('status colors use theme roles and do not ellipsize status text', () => {
    const classes = entry(app()).select.className.split(' ');
    for (const utility of ['bg-secondary-container!', 'text-on-secondary-container!', 'whitespace-nowrap', 'text-clip',
      'data-[status=reading]:bg-reading-container!', 'data-[status=reading]:text-on-reading-container!',
      'data-[status=done]:bg-tertiary-container!', 'data-[status=done]:text-on-tertiary-container!']) {
      assert.ok(classes.includes(utility), utility);
    }
    assert.match(html, /<th class="[^"]* w-\[140px\]" scope="col">Статус/);
  });
  test('mobile rows and cards have compact styles without affecting Dashboard selectors', () => {
    const a = app();
    const row = entry(a, true).row;
    assert.ok(row.className.split(' ').includes('grid-cols-2'));
    assert.ok(row.querySelector('.cell-title').className.split(' ').includes('[&.cell-title]:col-span-full'));
    assert.match(a.elements.list.querySelector('.paper').className, /\bpx-4 py-3\.5\b/);
    assert.doesNotMatch(html, /id="theme-toggle"/); assert.equal((html.match(/<dialog\b/g) || []).length, 1); assert.doesNotMatch(css, /overflow-x:\s*hidden/);
  });
  return { passed: results.filter(r => r.passed).length, total: results.length, results };
}
module.exports = run;
if (require.main === module) { const r = run(); console.log(JSON.stringify(r, null, 2)); if (r.passed !== r.total) process.exitCode = 1; }
