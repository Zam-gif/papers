'use strict';

// Запуск: node tests/app-layout.test.js. Искусственные данные, без доступа к Chrome/localStorage пользователя.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, extended } = require('./model-data.test.js').helpers;
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

function fixture() {
  return [extended(), { ...extended(), id: 'paper-B', title: 'CRISPR-Cas9', doi: '10.1126/science.1225829',
    year: 2012, journal: 'Science', category: 'Биология', quotes: [], conclusions: 'Нужно больше данных', status: 'done' }];
}
function library(faults = {}) {
  const app = open(JSON.stringify(fixture()), faults);
  app.eval("navigateToSection('library', false)");
  return app;
}
function card(app, id = 'paper-A') { return app.elements.list.children.find((item) => item.dataset.id === id); }
function edit(app) {
  card(app).querySelector('.paper-actions').children.find((item) => item.textContent === 'Редактировать').fire('click');
  return app.eval('editor');
}
function descendants(element) { return element.children.flatMap((child) => [child, ...descendants(child)]); }
function contrast(first, second) {
  const luminance = (hex) => {
    const rgb = hex.match(/[a-f\d]{2}/gi).map((value) => parseInt(value, 16) / 255)
      .map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  };
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (values[0] + .05) / (values[1] + .05);
}

function run() {
  const results = [];
  const test = (name, action) => {
    try { action(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.stack }); }
  };
  test('semantic shell has one main, one visible h1, labelled aside/nav and native skip link', () => {
    const app = library(); const nodes = descendants(app.eval('document.body'));
    assert.equal(nodes.filter((item) => item.tagName === 'main').length, 1);
    assert.equal(nodes.filter((item) => item.tagName === 'h1' && !item.closest('.app-view').hidden).length, 1);
    assert.equal(app.elements['library-heading'].textContent.trim(), 'Библиотека');
    assert.equal(app.elements['main-content'].attributes.tabindex, '-1');
    assert.equal(app.elements['main-content'].attributes['aria-labelledby'], 'library-heading');
    assert.ok(nodes.find((item) => item.tagName === 'aside').attributes['aria-label']);
    assert.ok(nodes.find((item) => item.tagName === 'nav').attributes['aria-label']);
    assert.ok(nodes.some((item) => item.tagName === 'a' && item.attributes.href === '#main-content' && item.className === 'skip-link'));
  });
  test('shared form belongs to modal, toolbar/cards/notes stay in Library', () => {
    const app = library();
    for (const id of ['counter', 'library-search', 'record-search', 'filter-status', 'filter-year',
      'filter-category', 'library-sort', 'download-records', 'list']) {
      assert.equal(app.elements[id].closest('.app-view'), app.elements['library-view']);
      assert.equal(app.elements[id].closest('main'), app.elements['main-content']);
    }
    assert.equal(card(app).closest('main'), app.elements['main-content']);
    assert.equal(card(app).querySelector('.notes-form').closest('main'), app.elements['main-content']);
    assert.equal(app.elements['paper-form'].closest('dialog'), app.elements['paper-modal']);
    assert.equal(app.elements['paper-form'].closest('main'), undefined);
  });
  test('only implemented Dashboard, Library and Reading List navigation is present', () => {
    const app = library(); const nav = app.elements['nav-library'].parentElement;
    assert.equal(nav.tagName, 'nav'); assert.equal(nav.children.length, 3);
    assert.equal(nav.children[0], app.elements['nav-dashboard']);
    assert.equal(nav.children[1], app.elements['nav-library']);
    assert.equal(nav.children[2], app.elements['nav-reading']);
    assert.equal(app.elements['nav-library'].attributes.type, 'button');
    assert.equal(app.elements['nav-library'].attributes['aria-current'], 'page');
    assert.equal(app.elements['nav-library'].attributes['aria-controls'], 'library-view');
    assert.doesNotMatch(html, /id="(?:nav-notes|nav-categories|nav-export|nav-settings|theme-toggle)"/);
  });
  test('registry anticipates seven sections, enables three real sections and starts in Dashboard', () => {
    const app = open(); const sections = JSON.parse(app.eval('JSON.stringify(APP_SECTIONS)'));
    assert.deepEqual(Object.keys(sections), ['dashboard', 'library', 'reading', 'notes', 'categories', 'export', 'settings']);
    assert.deepEqual(Object.keys(sections).filter((id) => sections[id].available), ['dashboard', 'library', 'reading']);
    assert.equal(app.eval('activeSection'), 'dashboard'); assert.equal(sections.library.navId, 'nav-library');
  });
  test('startup reads old/extended records without writing, mutating IDs, notes or unknown fields', () => {
    const raw = JSON.stringify(fixture()); const app = open(raw);
    assert.equal(app.raw(), raw); assert.equal(app.writes.length, 0); assert.deepEqual(app.state(), fixture());
  });
  test('Library click focuses its heading and scrolls there without rebuilding cards or changing data', () => {
    const app = library(); const item = card(app); const notes = item.querySelector('.notes-form'); const before = app.raw();
    app.elements['nav-library'].fire('click');
    assert.equal(app.eval('document.activeElement'), app.elements['library-heading']);
    assert.equal(app.elements['library-heading'].scrollCalls.length, 1);
    assert.equal(app.elements['library-heading'].scrollCalls[0].block, 'start');
    assert.equal(card(app), item); assert.equal(item.querySelector('.notes-form'), notes);
    assert.equal(app.elements['library-view'].hidden, false); assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
  });
  test('header Add Paper opens shared dialog and focuses same title input without saving', () => {
    const app = library(); const form = app.elements['paper-form']; const before = app.raw();
    app.elements['add-paper-shortcut'].fire('click');
    app.elements.title.value = 'Черновик новой статьи'; app.elements.authors.value = 'Автор';
    app.elements['add-paper-shortcut'].fire('click');
    assert.equal(app.eval('document.activeElement'), app.elements.title); assert.equal(app.elements['paper-modal'].open, true);
    assert.equal(app.elements.title.value, 'Черновик новой статьи'); assert.equal(app.elements.authors.value, 'Автор');
    assert.equal(app.elements['paper-form'], form); assert.equal(app.state().length, 2); assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
  });
  test('both shell actions retain own/other notes, quote/page drafts, open state and nodes', () => {
    const app = library(); const a = card(app); const b = card(app, 'paper-B');
    const noteA = a.querySelector('.notes-form').querySelector('textarea'); const noteB = b.querySelector('.notes-form').querySelector('textarea');
    const quote = a.querySelector('.quote-form').querySelector('textarea'); const page = a.querySelector('.quote-form').querySelector('input');
    noteA.value = 'Черновик A'; noteB.value = 'Черновик B'; quote.value = 'Черновик цитаты'; page.value = '99';
    a.querySelector('.paper-notes').open = true; const before = app.raw();
    for (let index = 0; index < 3; index++) { app.elements['nav-library'].fire('click'); app.elements['add-paper-shortcut'].fire('click'); }
    assert.equal(card(app), a); assert.equal(a.querySelector('.notes-form').querySelector('textarea'), noteA);
    assert.equal(noteA.value, 'Черновик A'); assert.equal(noteB.value, 'Черновик B');
    assert.equal(quote.value, 'Черновик цитаты'); assert.equal(page.value, '99'); assert.equal(a.querySelector('.paper-notes').open, true);
    assert.equal(app.raw(), before); assert.equal(app.writes.length, 0); assert.equal(app.confirmations.length, 0);
  });
  test('Library reselect keeps editor; refusing switch to Add retains dirty modal', () => {
    const app = library(); const ed = edit(app); ed.fields.journal.value = 'Черновик журнала';
    app.faults.cancel = true; app.elements['nav-library'].fire('click'); app.elements['add-paper-shortcut'].fire('click');
    assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.journal.value, 'Черновик журнала');
    assert.equal(ed.host.hidden, false); assert.equal(app.confirmations.length, 1); assert.equal(app.writes.length, 0);
  });
  test('Dashboard navigation preserves dirty bibliography in the hidden Library without discarding', () => {
    const app = library(); const ed = edit(app); ed.fields.title.value = 'Черновик';
    app.elements['nav-dashboard'].fire('click');
    assert.equal(app.eval('activeSection'), 'dashboard'); assert.equal(app.eval('editor'), ed);
    assert.equal(ed.fields.title.value, 'Черновик'); assert.equal(app.elements['library-view'].hidden, true);
    assert.equal(app.confirmations.length, 0); assert.equal(app.writes.length, 0);
  });
  for (const section of ['reading', 'notes', 'categories', 'export', 'settings', 'missing', '__proto__', 'toString']) {
    test(`${section === 'reading' ? 'implemented' : 'unimplemented/unknown'} section ${section} preserves drafts`, () => {
      const app = library(); const ed = edit(app); ed.fields.title.value = 'Черновик'; const before = app.raw();
      assert.equal(app.eval(`navigateToSection(${JSON.stringify(section)})`), section === 'reading');
      assert.equal(app.eval('activeSection'), section === 'reading' ? 'reading' : 'library'); assert.equal(app.eval('editor'), ed);
      assert.equal(ed.fields.title.value, 'Черновик'); assert.equal(app.elements['library-view'].hidden, section === 'reading');
      assert.equal(app.confirmations.length, 0); assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
    });
  }
  test('shell actions preserve six library conditions, counters and sorted view', () => {
    const app = library();
    for (const [id, value, event] of [['library-search', 'Deep', 'input'], ['record-search', 'ПРИМЕРАХ', 'input'],
      ['filter-status', 'reading', 'change'], ['filter-year', '2015', 'change'], ['filter-category', 'category:ии', 'change'], ['library-sort', 'year-asc', 'change']]) {
      app.elements[id].value = value; app.elements[id].fire(event);
    }
    const ids = ['library-search', 'record-search', 'filter-status', 'filter-year', 'filter-category', 'library-sort'];
    const values = ids.map((id) => app.elements[id].value); const counters = app.elements.counter.textContent;
    app.elements['nav-library'].fire('click'); app.elements['add-paper-shortcut'].fire('click');
    assert.deepEqual(ids.map((id) => app.elements[id].value), values); assert.equal(app.elements.counter.textContent, counters);
    assert.equal(app.elements['search-result'].textContent, 'Найдено статей: 1 из 2'); assert.equal(card(app).hidden, false); assert.equal(card(app, 'paper-B').hidden, true);
    assert.equal(app.writes.length, 0);
  });
  test('existing discard guard remains active for filter/sort after shell navigation', () => {
    const app = library(); const ed = edit(app); ed.fields.title.value = 'Черновик'; app.elements['nav-library'].fire('click');
    app.faults.cancel = true; app.elements['library-sort'].value = 'year-asc'; app.elements['library-sort'].fire('change');
    assert.equal(app.elements['library-sort'].value, 'added-desc'); assert.equal(app.eval('editor'), ed);
    app.faults.cancel = false; app.elements['library-sort'].value = 'year-asc'; app.elements['library-sort'].fire('change');
    assert.equal(app.eval('editor'), null); assert.equal(app.elements['library-sort'].value, 'year-asc'); assert.equal(app.writes.length, 0);
  });
  test('edited bibliography and note save still work after header/navigation actions', () => {
    const app = library(); app.elements['add-paper-shortcut'].fire('click'); app.elements['nav-library'].fire('click');
    const original = app.state()[0]; const ed = edit(app); ed.fields.category.value = 'Новая категория'; ed.host.querySelector('form').fire('submit');
    assert.deepEqual(app.state()[0], { ...original, category: 'Новая категория' });
    const notes = card(app).querySelector('.notes-form'); notes.querySelector('textarea').value = 'Сохранённый вывод'; notes.fire('submit');
    assert.equal(app.state()[0].conclusions, 'Сохранённый вывод'); assert.equal(app.state()[0].quotes[0].id, original.quotes[0].id);
    assert.equal(open(app.raw()).state()[0].conclusions, 'Сохранённый вывод');
  });
  test('export remains whole-library with search/filter/sort active and shell focus changes', () => {
    const app = library(); app.elements['library-search'].value = 'Deep'; app.elements['library-search'].fire('input');
    app.elements['filter-status'].value = 'reading'; app.elements['filter-status'].fire('change');
    app.elements['library-sort'].value = 'title-desc'; app.elements['library-sort'].fire('change');
    app.elements['nav-library'].fire('click'); app.elements['download-records'].fire('click');
    assert.match(app.blobs[0], /Deep learning/); assert.match(app.blobs[0], /CRISPR-Cas9/); assert.match(app.blobs[0], /Страница 12/);
    assert.equal(app.writes.length, 0);
  });
  test('storage read protection remains visible and unchanged after navigation and Add Paper', () => {
    const app = open('{broken-json'); app.elements['nav-library'].fire('click'); app.elements['add-paper-shortcut'].fire('click');
    app.add('Не должна сохраниться'); assert.match(app.elements.hint.textContent, /Запись заблокирована/);
    assert.match(app.elements.empty.textContent, /недоступна/); assert.equal(app.raw(), '{broken-json'); assert.equal(app.writes.length, 0);
  });
  test('storage write failure retains add/edit inputs while shell stays usable', () => {
    const app = library({ write: true }); const before = app.raw(); app.elements['add-paper-shortcut'].fire('click');
    app.add('Введённая статья', '10.1234/draft'); app.elements['nav-library'].fire('click');
    assert.equal(app.elements.title.value, 'Введённая статья'); assert.match(app.elements.hint.textContent, /Не удалось сохранить/);
    const ed = edit(app); ed.fields.title.value = 'Не записано'; ed.host.querySelector('form').fire('submit');
    app.faults.cancel = true;
    app.elements['add-paper-shortcut'].fire('click'); assert.equal(app.eval('editor'), ed); assert.equal(ed.fields.title.value, 'Не записано');
    assert.equal(app.raw(), before); assert.equal(app.writes.length, 0);
  });
  test('empty library contains no demo publications and shell actions do not add any', () => {
    const app = open(); app.elements['nav-library'].fire('click'); app.elements['add-paper-shortcut'].fire('click');
    assert.deepEqual(app.state(), []); assert.equal(app.elements.list.children.length, 0); assert.equal(app.raw(), null); assert.equal(app.writes.length, 0);
  });
  test('shell has one modal and library table, with Tailwind as the only external script', () => {
    const tailwind = '<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>';
    assert.ok(html.match(/<head>[\s\S]*?<\/head>/)[0].includes(tailwind));
    const faviconNamespace = /(<link rel="icon" type="image\/svg\+xml" href="data:image\/svg\+xml,%3Csvg xmlns=')http:\/\/www\.w3\.org\/2000\/svg(?=')/;
    assert.doesNotMatch(html.replace(tailwind, '').replace(faviconNamespace, '$1'), /<canvas\b|id="theme-toggle"|type="module"|https?:\/\/|(?:src|href)\s*=\s*["']?\/\//i);
    assert.equal((html.match(/<dialog\b/g) || []).length, 1);
    assert.match(html, /id="library-table"/);
    assert.equal((html.match(/<script\b/gi) || []).length, 2);
    assert.match(html, /<script src="script.js"><\/script>/); assert.match(html, /href="styles.css"/);
    assert.match(css, /color-scheme:\s*light/); assert.doesNotMatch(css, /prefers-color-scheme/);
  });
  test('static layout styles specify narrow-screen stacking and wide-screen space, without overflow masking', () => {
    const shell = html.match(/class="app-shell ([^"]+)"/)[1].split(' ');
    assert.ok(shell.includes('lg:grid-cols-[248px_minmax(0,1fr)]'));
    assert.ok(shell.includes('grid-cols-[minmax(0,1fr)]'));
    assert.match(html, /class="page [^"]*\bw-full\b/);
    assert.doesNotMatch(css, /overflow-x:\s*hidden/);
  });
  test('controls keep their 44px minimum, visible focus, skip-link and scroll offset for topbar', () => {
    const navItems = [...html.matchAll(/class="nav-item ([^"]+)"/g)];
    assert.equal(navItems.length, 3);
    for (const [, classes] of navItems) assert.ok(classes.split(' ').includes('min-h-[44px]'));
    assert.ok(html.match(/class="add-paper-shortcut ([^"]+)"/)[1].split(' ').includes('min-h-[44px]'));
    assert.match(css, /\.btn\s*\{[^}]*min-height:\s*44px/);
    assert.match(css, /input,\s*select,\s*textarea\s*\{[^}]*min-height:\s*44px/);
    assert.match(css, /\.skip-link\s*\{[^}]*min-height:\s*44px/);
    assert.match(css, /:focus-visible\s*\{[^}]*outline:/); assert.match(css, /\.skip-link:focus/);
    assert.match(html, /class="page [^"]*sm:scroll-mt-\[116px\]/);
  });
  test('declared light palette provides text and focus contrast; not a rendered/browser measurement', () => {
    const colors = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[\da-f]{6})/gi)].map((match) => [match[1], match[2]]));
    for (const name of ['text', 'muted', 'accent', 'danger']) assert.ok(contrast(colors[name], colors.card) >= 4.5, name);
    assert.ok(contrast(colors['accent-text'], colors.accent) >= 4.5);
    assert.ok(contrast(colors['input-line'], colors.card) >= 3);
    assert.ok(contrast(colors.accent, colors.raised) >= 3);
  });
  return { passed: results.filter((r) => r.passed).length, total: results.length, results };
}

module.exports = run;
if (require.main === module) {
  const report = run(); console.log(JSON.stringify(report, null, 2));
  if (report.passed !== report.total) process.exitCode = 1;
}
