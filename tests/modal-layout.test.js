'use strict';
// DOM/CSS-проверки компоновки; фактическая геометрия проверяется в Chrome.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { open, extended } = require('./model-data.test.js').helpers;
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
function app() { const a = open(JSON.stringify([extended()])); a.elements['add-paper-shortcut'].fire('click'); return a; }
function run() {
  const results = []; const test = (name, fn) => { try { fn(); results.push({ name, passed: true }); } catch (e) { results.push({ name, passed: false, error: e.stack }); } };
  test('all eight fields belong to central scroll area of the same form', () => {
    const a = app();
    for (const id of ['title', 'doi', 'authors', 'year', 'journal', 'keywords', 'category', 'paper-status']) {
      assert.equal(a.elements[id].closest('.paper-modal-fields'), a.elements['paper-modal-fields']);
      assert.equal(a.elements[id].closest('form'), a.elements['paper-form']);
    }
  });
  test('heading, close, footer actions and errors are outside central scroll area', () => {
    const a = app();
    for (const id of ['paper-modal-heading', 'paper-modal-close', 'paper-modal-save', 'paper-modal-cancel', 'hint']) {
      assert.equal(a.elements[id].closest('.paper-modal-fields'), undefined);
      assert.equal(a.elements[id].closest('dialog'), a.elements['paper-modal']);
    }
    assert.equal(a.elements['paper-modal-save'].closest('form'), a.elements['paper-form']);
    assert.equal(a.elements['paper-modal-cancel'].closest('form'), a.elements['paper-form']);
  });
  test('outer frame is bounded; header does not shrink; form reserves footer row', () => {
    assert.match(css, /\.paper-modal\s*\{[^}]*max-height: calc\(100dvh - 24px\)[^}]*overflow: hidden/);
    assert.match(css, /\.paper-modal-surface\s*\{[^}]*display: flex; flex-direction: column;[^}]*max-height: calc\(100dvh - 26px\)/);
    assert.match(css, /\.paper-modal-header\s*\{[^}]*flex: 0 0 auto/);
    assert.match(css, /\.paper-modal \.paper-modal-form\s*\{[^}]*min-height: 0;[^}]*grid-template-rows: minmax\(0, 1fr\) auto/);
    assert.match(css, /\.paper-modal-fields\s*\{[^}]*min-height: 0;[^}]*overflow-y: auto/);
  });
  test('desktop fields are two columns; phone 375px uses one, without negative width rules', () => {
    assert.match(css, /\.paper-modal-fields\s*\{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
    assert.match(css, /@media \(max-width: 599px\)[\s\S]*\.paper-modal-fields\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
    assert.match(css, /\.paper-modal\s*\{[^}]*width: min\(820px, calc\(100% - 24px\)\)/);
    assert.doesNotMatch(css, /overflow-x:\s*hidden/);
  });
  test('interactive minimums remain 44 by 44 and focus rules still present', () => {
    assert.match(css, /\.paper-modal input, \.paper-modal select, \.paper-modal button\s*\{[^}]*min-width: 44px; min-height: 44px/);
    assert.match(css, /\.paper-modal \.modal-close\s*\{[^}]*width: 44px; height: 44px/);
    assert.match(css, /:focus-visible\s*\{[^}]*outline:/);
  });
  test('validation focuses offscreen field without losing input and keeps footer error', () => {
    const a = app(); a.elements.title.value = 'Черновик'; a.elements.year.value = '999'; a.elements['paper-form'].fire('submit');
    assert.equal(a.elements['paper-modal'].open, true); assert.equal(a.elements.title.value, 'Черновик');
    assert.equal(a.eval('document.activeElement'), a.elements.year); assert.ok(a.elements.hint.textContent);
    assert.equal(a.elements.hint.closest('.form-footer'), a.elements['paper-modal-save'].closest('.form-footer')); assert.equal(a.writes.length, 0);
  });
  test('cancel refusal retains form values and original localStorage', () => {
    const a = app(); const before = a.raw(); a.elements.title.value = 'Не терять'; a.elements['paper-status'].value = 'done'; a.faults.cancel = true;
    a.elements['paper-modal-cancel'].fire('click'); assert.equal(a.elements['paper-modal'].open, true);
    assert.equal(a.elements.title.value, 'Не терять'); assert.equal(a.elements['paper-status'].value, 'done'); assert.equal(a.raw(), before); assert.equal(a.writes.length, 0);
  });
  test('new wrapper does not change shared submission, reset or return focus', () => {
    const a = app(); a.elements.title.value = 'Сохранить из новой компоновки'; a.elements['paper-modal-save'].closest('form').fire('submit');
    assert.equal(a.elements['paper-modal'].open, false); assert.equal(a.state()[0].title, 'Сохранить из новой компоновки'); assert.equal(a.writes.length, 1);
    assert.equal(a.eval('document.activeElement'), a.elements['add-paper-shortcut']);
    a.elements['add-paper-shortcut'].fire('click'); assert.equal(a.elements.title.value, ''); assert.equal(a.elements['paper-status'].value, 'toread');
  });
  return { passed: results.filter(r => r.passed).length, total: results.length, results };
}
module.exports = run;
if (require.main === module) { const r = run(); console.log(JSON.stringify(r, null, 2)); if (r.passed !== r.total) process.exitCode = 1; }
