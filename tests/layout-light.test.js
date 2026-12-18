'use strict';

// Дополнительные проверки требований оформления. Не заменяют геометрию реального Chrome.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, extended } = require('./model-data.test.js').helpers;
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
const colors = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[\da-f]{6})/gi)].map((match) => [match[1], match[2].toUpperCase()]));
const themeColors = Object.fromEntries([...html.matchAll(/--color-([\w-]+):\s*(#[\da-f]{6})/gi)].map((match) => [match[1], match[2].toUpperCase()]));
function contrast(a, b) {
  const luminance = (hex) => {
    const rgb = hex.match(/[\da-f]{2}/gi).map((part) => parseInt(part, 16) / 255)
      .map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  };
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}
function run() {
  const results = [];
  const test = (name, action) => {
    try { action(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.stack }); }
  };
  test('requested academic palette uses exact semantic tokens, native controls use light scheme', () => {
    for (const [name, value] of Object.entries({ bg: '#F4F6FA', card: '#FFFFFF',
      text: '#1E293B', muted: '#64748B', accent: '#2563EB', line: '#E2E8F0' })) assert.equal(colors[name], value);
    assert.equal(themeColors.primary, '#1E40AF');
    assert.match(css, /color-scheme:\s*light/); assert.doesNotMatch(html, /id="theme-toggle"/);
  });
  test('dark sidebar has separate readable text, active navigation and focus colors', () => {
    assert.ok(contrast(themeColors['on-primary'], themeColors.primary) >= 4.5);
    assert.ok(contrast(themeColors['primary-container'], themeColors.primary) >= 4.5);
    assert.ok(contrast(themeColors['on-primary-container'], themeColors['primary-container']) >= 4.5);
    assert.ok(contrast(themeColors['on-surface'], themeColors.surface) >= 4.5);
    assert.ok(contrast(themeColors['on-surface-variant'], themeColors.surface) >= 4.5);
    assert.ok(contrast(themeColors.primary, themeColors.surface) >= 3);
    const sidebar = html.match(/class="app-sidebar ([^"]+)"/)[1].split(' ');
    assert.ok(sidebar.includes('bg-primary') && sidebar.includes('text-on-primary'));
    for (const [, attributes] of html.matchAll(/class="nav-item ([^"]+)"/g)) {
      const classes = attributes.split(' ');
      for (const value of ['aria-[current=page]:bg-primary-container', 'aria-[current=page]:text-on-primary-container',
        'hover:bg-primary-container', 'hover:text-on-primary-container', 'focus-visible:outline-primary-container!']) {
        assert.ok(classes.includes(value), value);
      }
    }
  });
  test('secondary text outside white cards maintains 4.5:1 contrast on main background', () => {
    assert.ok(contrast(colors['muted-on-bg'] || colors.muted, colors.bg) >= 4.5,
      'Secondary text on #F4F6FA must have at least 4.5:1 contrast');
    assert.ok(contrast(themeColors['on-surface-variant'], colors.bg) >= 4.5);
    assert.match(css, /#reading-view \.header \.eyebrow, #reading-view \.header \.lead\s*\{[^}]*color:\s*var\(--muted-on-bg\)/);
    for (const id of ['empty', 'no-results']) {
      assert.ok(open().elements[id].className.split(' ').includes('text-on-surface-variant'));
    }
  });
  test('workspace has no capped center column or fixed narrow form column', () => {
    assert.match(html, /class="page [^"]*\bw-full\b/);
    assert.ok(html.match(/class="app-shell ([^"]+)"/)[1].split(' ').includes('lg:grid-cols-[248px_minmax(0,1fr)]'));
    assert.doesNotMatch(css, /max-width:\s*1480px|grid-template-columns:\s*312px/);
    assert.match(html, /class="library-workspace [^"]*\bgrid-cols-1\b/);
  });
  test('modal has one column below 600px and two from 600px, with full-width title and keywords', () => {
    const { elements } = open();
    const fields = elements['paper-modal-fields'];
    assert.match(css, /\.paper-modal-fields\s*\{[^}]*display:\s*grid\b/);
    const columnClasses = fields.className.split(/\s+/).filter((name) => name.includes('grid-cols-'));
    assert.deepEqual(columnClasses.sort(), ['grid-cols-1', 'min-[600px]:grid-cols-2']);

    const titleField = elements.title.closest('.field-title');
    assert.ok(titleField);
    assert.equal(titleField.parentElement, fields);
    assert.equal(titleField.querySelector('label').attributes.for, 'title');
    const keywordsField = elements.keywords.closest('label');
    assert.ok(keywordsField.className.split(/\s+/).includes('field-keywords'));
    assert.equal(keywordsField.parentElement, fields);
    assert.match(css, /\.paper-modal \.field-title,\s*\.paper-modal \.field-keywords\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  });
  test('two searches share a grid and all four selects share the same filter grid', () => {
    const app = open(); const grid = app.elements['library-search'].closest('.search-grid');
    assert.ok(grid); assert.equal(app.elements['record-search'].closest('.search-grid'), grid);
    assert.ok(grid.className.split(' ').includes('xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]'));
    assert.equal(app.elements['clear-library-search'].closest('.library-search-field'), app.elements['library-search'].closest('.library-search-field'));
    const filters = app.elements['filter-status'].closest('.filter-grid'); assert.ok(filters);
    for (const id of ['filter-year', 'filter-category', 'library-sort']) assert.equal(app.elements[id].closest('.filter-grid'), filters);
    for (const utility of ['grid-cols-1', 'items-end', 'sm:grid-cols-2', 'xl:grid-cols-[auto_auto_minmax(0,1fr)_minmax(0,1.25fr)]']) {
      assert.ok(filters.className.split(' ').includes(utility));
    }
  });
  test('form hint/submit and export action stay in their correct semantic groups', () => {
    const app = open(); const form = app.elements['paper-form'];
    assert.equal(app.elements.hint.closest('form'), form); assert.ok(app.elements.hint.closest('.form-footer'));
    assert.ok(app.elements['download-records'].closest('.export-toolbar'));
    assert.equal(app.elements['download-help'].closest('.export-toolbar'), app.elements['download-records'].closest('.export-toolbar'));
    assert.equal(app.elements['download-message'].attributes.role, 'alert');
    assert.equal(app.elements['download-records'].attributes.type, 'button');
  });
  test('compact clear button retains explicit accessible purpose and preserves second search', () => {
    const app = open(JSON.stringify([extended()]));
    assert.equal(app.elements['clear-library-search'].textContent.trim(), 'Очистить');
    assert.equal(app.elements['clear-library-search'].attributes['aria-label'], 'Очистить поиск по библиотеке');
    app.elements['library-search'].value = 'deep'; app.elements['library-search'].fire('input');
    app.elements['record-search'].value = 'примерах'; app.elements['record-search'].fire('input');
    app.elements['clear-library-search'].fire('click');
    assert.equal(app.elements['library-search'].value, ''); assert.equal(app.elements['record-search'].value, 'примерах');
    assert.equal(app.writes.length, 0);
  });
  test('responsive cards and controls have width limits without hiding page overflow', () => {
    assert.ok(open().elements.list.className.split(' ').includes('md:grid-cols-2'));
    assert.match(css, /\.form-footer\s*\{[^}]*flex-wrap:\s*wrap/);
    assert.match(css, /\.export-toolbar\s*\{[^}]*flex-wrap:\s*wrap/);
    assert.match(html, /class="library-search-field [^"]*sm:grid-cols-\[minmax\(0,1fr\)_auto\]/);
    assert.doesNotMatch(css, /overflow-x:\s*hidden/);
  });
  test('new grouping keeps drafts and saved records unchanged through shell navigation', () => {
    const raw = JSON.stringify([extended()]); const app = open(raw);
    app.elements['add-paper-shortcut'].fire('click');
    app.elements.title.value = 'Новая статья — черновик'; app.elements.year.value = '2020';
    const card = app.elements.list.children[0]; const note = card.querySelector('.notes-form').querySelector('textarea');
    note.value = 'Несохранённый вывод'; card.querySelector('.paper-notes').open = true;
    app.elements['nav-library'].fire('click'); app.elements['add-paper-shortcut'].fire('click');
    assert.equal(app.elements.title.value, 'Новая статья — черновик'); assert.equal(app.elements.year.value, '2020');
    assert.equal(note.value, 'Несохранённый вывод'); assert.equal(card.querySelector('.paper-notes').open, true);
    assert.equal(app.raw(), raw); assert.equal(app.writes.length, 0);
  });
  return { passed: results.filter((r) => r.passed).length, total: results.length, results };
}
module.exports = run;
if (require.main === module) {
  const report = run(); console.log(JSON.stringify(report, null, 2));
  if (report.passed !== report.total) process.exitCode = 1;
}
