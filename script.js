'use strict';

// Research Paper Tracker: список статей хранится в localStorage
const STORAGE_KEY = 'papers';
const STORAGE_READ_ERROR = 'Не удалось прочитать сохранённую библиотеку. Запись заблокирована, чтобы не потерять данные. Проверьте доступ к хранилищу и восстановите данные, затем обновите страницу.';

// Статусы чтения: ключ хранится в localStorage, подпись видна на странице
const STATUSES = {
  toread: 'Прочитать',
  reading: 'Читаю',
  done: 'Прочитано',
};
const DEFAULT_STATUS = 'toread';

// Реестр разделов оболочки. Будущие разделы не имеют DOM и пунктов-заглушек.
const APP_SECTIONS = Object.freeze({
  dashboard: Object.freeze({ label: 'Обзор', available: false }),
  library: Object.freeze({ label: 'Библиотека', available: true, viewId: 'library-view', headingId: 'library-heading', navId: 'nav-library' }),
  reading: Object.freeze({ label: 'Список чтения', available: false }),
  notes: Object.freeze({ label: 'Заметки и цитаты', available: false }),
  categories: Object.freeze({ label: 'Категории', available: false }),
  export: Object.freeze({ label: 'Экспорт', available: false }),
  settings: Object.freeze({ label: 'Настройки', available: false }),
});
let activeSection = 'library';
const libraryNav = document.getElementById('nav-library');
const addPaperShortcut = document.getElementById('add-paper-shortcut');

function navigateToSection(sectionId, focusHeading = true) {
  if (!Object.prototype.hasOwnProperty.call(APP_SECTIONS, sectionId)) return false;
  const section = APP_SECTIONS[sectionId];
  if (!section.available) return false;
  // Повторное открытие текущей библиотеки не сбрасывает редактор и условия.
  if (sectionId !== activeSection) {
    if (!mayDiscardEditor()) return false;
    closeEditor(false);
    document.getElementById(APP_SECTIONS[activeSection].viewId).hidden = true;
  }
  activeSection = sectionId;
  document.getElementById(section.viewId).hidden = false;
  for (const [id, entry] of Object.entries(APP_SECTIONS)) {
    if (!entry.available) continue;
    const navigationItem = document.getElementById(entry.navId);
    if (id === sectionId) navigationItem.setAttribute('aria-current', 'page');
    else navigationItem.removeAttribute('aria-current');
  }
  if (focusHeading) {
    const heading = document.getElementById(section.headingId);
    heading.scrollIntoView({ block: 'start', behavior: 'auto' });
    heading.focus({ preventScroll: true });
  }
  return true;
}

function focusAddPaperForm() {
  if (!navigateToSection('library', false)) return;
  // Сохраняем существующие DOM-узлы: оболочка не рендерит формы/черновики заново.
  form.scrollIntoView({ block: 'start', behavior: 'auto' });
  titleInput.focus({ preventScroll: true });
}

const form = document.getElementById('paper-form');
const titleInput = document.getElementById('title');
const doiInput = document.getElementById('doi');
const PAPER_FIELDS = {
  title: 'Название статьи', doi: 'DOI', authors: 'Авторы', year: 'Год публикации',
  journal: 'Журнал', keywords: 'Ключевые слова — через запятую', category: 'Категория исследования',
};
const addFields = Object.fromEntries(Object.keys(PAPER_FIELDS).map((name) => [name, document.getElementById(name)]));
const hint = document.getElementById('hint');
const list = document.getElementById('list');
const empty = document.getElementById('empty');
const counter = document.getElementById('counter');
const librarySearch = document.getElementById('library-search');
const clearLibrarySearch = document.getElementById('clear-library-search');
const recordSearch = document.getElementById('record-search');
const statusFilter = document.getElementById('filter-status');
const yearFilter = document.getElementById('filter-year');
const categoryFilter = document.getElementById('filter-category');
const sortSelect = document.getElementById('library-sort');
const DEFAULT_SORT = 'added-desc';
const resetFilters = document.getElementById('reset-library-filters');
const searchResult = document.getElementById('search-result');
const noResults = document.getElementById('no-results');
const downloadButton = document.getElementById('download-records');
const downloadHelp = document.getElementById('download-help');
const downloadMessage = document.getElementById('download-message');

let storageReadFailed = false;
let papers = loadPapers();
let editor = null;
const conditionInputs = [librarySearch, recordSearch, statusFilter, yearFilter, categoryFilter, sortSelect];
const defaultConditionValue = (input) => input === sortSelect ? DEFAULT_SORT : '';
// Условия — состояние текущего сеанса, при новом запуске начинаем со всей библиотеки.
conditionInputs.forEach((input) => { input.value = defaultConditionValue(input); });
const acceptedConditions = new Map(conditionInputs.map((input) => [input, input.value]));

function categoryKey(category) {
  const name = category.trim().toLocaleLowerCase('ru');
  return name ? `category:${name}` : 'missing';
}

function syncFilterOptions(select, options) {
  const selected = select.value;
  const previous = [...select.children];
  // Не пересоздаём неизменившиеся варианты при каждом введённом символе.
  if (previous.length === options.length && options.every(([value, label], index) =>
    previous[index].value === value && previous[index].textContent === label)) return;
  select.replaceChildren(...options.map(([value, label]) => new Option(label, value, false, value === selected)));
  select.value = selected;
}

function updateFilterOptions() {
  syncFilterOptions(statusFilter, [['', 'Все статусы'], ...Object.entries(STATUSES)]);
  const years = new Set(papers.filter((p) => p.year !== null).map((p) => p.year));
  // Исчезнувший выбранный год остаётся выбранным и даёт пустую выдачу.
  if (yearFilter.value && yearFilter.value !== 'missing') years.add(Number(yearFilter.value));
  syncFilterOptions(yearFilter, [['', 'Все годы'], ['missing', 'Год не указан'],
    ...[...years].sort((a, b) => b - a).map((year) => [String(year), String(year)])]);

  const categories = new Map();
  for (const paper of papers) {
    const key = categoryKey(paper.category);
    if (key !== 'missing' && !categories.has(key)) categories.set(key, paper.category.trim());
  }
  const selected = categoryFilter.value;
  if (selected && selected !== 'missing' && !categories.has(selected)) {
    const option = [...categoryFilter.children].find((item) => item.value === selected);
    categories.set(selected, option.textContent.slice('Категория: '.length));
  }
  const categoryOptions = [...categories].sort((a, b) => a[1].localeCompare(b[1], 'ru', { sensitivity: 'base' }));
  syncFilterOptions(categoryFilter, [['', 'Все категории'], ['missing', 'Без категории'],
    ...categoryOptions.map(([value, name]) => [value, `Категория: ${name}`])]);
}

function matchesFilters(paper) {
  const statusMatches = !statusFilter.value || paper.status === statusFilter.value;
  const yearMatches = !yearFilter.value || (yearFilter.value === 'missing'
    ? paper.year === null : paper.year === Number(yearFilter.value));
  const categoryMatches = !categoryFilter.value || categoryKey(paper.category) === categoryFilter.value;
  return statusMatches && yearMatches && categoryMatches;
}

function searchCriteria() {
  return {
    library: normalizeDoi(librarySearch.value).toLocaleLowerCase('ru'),
    records: recordSearch.value.trim().toLocaleLowerCase('ru'),
  };
}

function matchesSearch(paper, criteria) {
  const includes = (text, query) => text.toLocaleLowerCase('ru').includes(query);
  const libraryMatches = !criteria.library || [paper.title, normalizeDoi(paper.doi), paper.authors,
    paper.journal, ...paper.keywords].some((text) => includes(text, criteria.library));
  const recordsMatch = !criteria.records || [paper.conclusions, ...paper.quotes.map((q) => q.text)]
    .some((text) => includes(text, criteria.records));
  return libraryMatches && recordsMatch;
}

function compareViewEntries(a, b) {
  const first = a.paper;
  const second = b.paper;
  let primary = 0;
  switch (sortSelect.value) {
    case 'added-asc': primary = first.addedAt - second.addedAt; break;
    case 'title-asc':
    case 'title-desc':
      primary = first.title.localeCompare(second.title, 'ru', { sensitivity: 'base' });
      if (sortSelect.value === 'title-desc') primary = -primary;
      break;
    case 'year-asc':
    case 'year-desc':
      // Пустые годы всегда последние, независимо от направления.
      if (first.year === null && second.year !== null) return 1;
      if (second.year === null && first.year !== null) return -1;
      primary = first.year === null ? 0 : first.year - second.year;
      if (sortSelect.value === 'year-desc') primary = -primary;
      break;
    default: primary = second.addedAt - first.addedAt;
  }
  return primary || second.addedAt - first.addedAt || a.index - b.index;
}

function arrangeCards(orderedCards) {
  const active = document.activeElement;
  const keepFocus = active && active.closest('.paper')?.parentElement === list;
  const selection = keepFocus && typeof active.selectionStart === 'number'
    ? [active.selectionStart, active.selectionEnd, active.selectionDirection] : null;
  // Перемещаем только те карточки, чья позиция изменилась; поля не создаём заново.
  orderedCards.forEach((item, index) => {
    if (list.children[index] !== item) list.insertBefore(item, list.children[index] || null);
  });
  if (keepFocus && document.activeElement !== active) {
    active.focus({ preventScroll: true });
    if (selection) active.setSelectionRange(...selection);
  }
}

function changeCondition(input, value) {
  const previous = acceptedConditions.get(input);
  if (value === previous) return true;
  if (!mayDiscardEditor()) { input.value = previous; return false; }
  closeEditor(false);
  input.value = value;
  acceptedConditions.set(input, value);
  updateRecordsView();
  return true;
}

function readBibliography(fields, currentId = null) {
  const values = Object.fromEntries(Object.entries(fields).map(([name, input]) => [name, input.value.trim()]));
  values.doi = normalizeDoi(values.doi);
  if (!values.title) return { field: 'title', error: 'Введите название статьи' };
  if (values.doi && !isValidDoi(values.doi)) {
    return { field: 'doi', error: 'DOI начинается с 10. и содержит /, например 10.1038/nature14539' };
  }
  if (values.doi && papers.some((p) => p.id !== currentId && p.doi.toLowerCase() === values.doi.toLowerCase())) {
    return { field: 'doi', error: 'Статья с таким DOI уже есть в списке' };
  }
  const currentYear = new Date().getFullYear();
  if (values.year && (!/^\d{4}$/.test(values.year) || Number(values.year) < 1000 || Number(values.year) > currentYear)) {
    return { field: 'year', error: `Введите год от 1000 до ${currentYear} или оставьте поле пустым` };
  }
  const words = new Set();
  values.keywords = values.keywords.split(',').map((word) => word.trim()).filter((word) => {
    const key = word.toLocaleLowerCase('ru');
    if (!word || words.has(key)) return false;
    words.add(key);
    return true;
  });
  values.year = values.year ? Number(values.year) : null;
  return { values };
}

function clearFieldErrors(fields) {
  Object.values(fields).forEach((field) => field.removeAttribute('aria-invalid'));
}

function editorIsDirty() {
  return editor && Object.keys(PAPER_FIELDS).some((name) => editor.fields[name].value !== editor.initial[name]);
}

function mayDiscardEditor() {
  return !editorIsDirty() || confirm('Сбросить несохранённые изменения статьи?');
}

function closeEditor(restoreFocus = true) {
  if (!editor) return;
  const { host, button } = editor;
  host.replaceChildren();
  host.hidden = true;
  button.setAttribute('aria-expanded', 'false');
  editor = null;
  if (restoreFocus) button.focus();
}

function openEditor(id, item, button) {
  if (editor && editor.id === id) { editor.fields.title.focus(); return; }
  if (!mayDiscardEditor()) return;
  closeEditor(false);
  const paper = papers.find((p) => p.id === id);
  const host = item.querySelector('.paper-editor');
  const editForm = document.createElement('form');
  editForm.className = 'edit-form';
  editForm.noValidate = true;
  const heading = document.createElement('h4');
  heading.textContent = 'Редактирование статьи';
  editForm.append(heading);
  const fields = {};
  const initial = {};
  const message = document.createElement('p');
  message.className = 'hint';
  message.id = `edit-hint-${id}`;
  message.setAttribute('role', 'alert');
  for (const [name, text] of Object.entries(PAPER_FIELDS)) {
    const label = document.createElement('label');
    label.className = 'field';
    const caption = document.createElement('span');
    caption.className = 'label';
    caption.textContent = text;
    const input = document.createElement('input');
    input.type = 'text';
    input.required = name === 'title';
    input.value = name === 'keywords' ? paper.keywords.join(', ') : String(paper[name] ?? '');
    input.setAttribute('aria-describedby', message.id);
    if (name === 'year') input.inputMode = 'numeric';
    if (name === 'doi') { input.inputMode = 'url'; input.spellcheck = false; input.autocapitalize = 'off'; }
    fields[name] = input;
    initial[name] = input.value;
    input.addEventListener('input', () => { clearFieldErrors(fields); message.textContent = ''; });
    label.append(caption, input);
    editForm.append(label);
  }
  const actions = document.createElement('div');
  actions.className = 'edit-actions';
  const save = document.createElement('button');
  save.className = 'btn';
  save.type = 'submit';
  save.textContent = 'Сохранить изменения';
  const cancel = document.createElement('button');
  cancel.className = 'btn btn-secondary';
  cancel.type = 'button';
  cancel.textContent = 'Отмена';
  cancel.addEventListener('click', () => closeEditor());
  actions.append(save, cancel);
  editForm.append(message, actions);
  editForm.addEventListener('submit', (event) => {
    event.preventDefault();
    clearFieldErrors(fields);
    const result = readBibliography(fields, id);
    if (result.error) {
      message.textContent = result.error;
      fields[result.field].setAttribute('aria-invalid', 'true');
      fields[result.field].focus();
      return;
    }
    // Берём актуальную статью: статус, выводы и цитаты могли измениться при открытой форме.
    if (!updatePaper(id, result.values)) { message.textContent = STORAGE_ERROR; return; }
    const current = papers.find((p) => p.id === id);
    const bibliography = item.querySelector('.paper-bibliography');
    bibliography.replaceChildren(...renderBibliography(current).children);
    item.querySelector('.btn-delete[data-id]').setAttribute('aria-label', `Удалить статью «${current.title}»`);
    item.querySelector('.quote-list').setAttribute('aria-label', `Цитаты статьи «${current.title}»`);
    closeEditor(false);
    item.querySelector('.paper-message').textContent = 'Изменения сохранены';
    updateRecordsView();
    (item.hidden ? librarySearch : button).focus();
  });
  item.querySelector('.paper-message').textContent = '';
  editor = { id, host, fields, initial, button };
  host.append(editForm);
  host.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  fields.title.focus();
}

// Общая проверка перед чтением и записью: не удаляем повреждённые записи молча.
// Значения по умолчанию нужны старым статьям и не записываются при открытии.
function preparePapers(data) {
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const requireValid = (condition) => {
    if (!condition) throw new Error('Неподдерживаемая структура библиотеки');
  };
  requireValid(Array.isArray(data));
  const ids = new Set();
  const reserveId = (object) => {
    if (!has(object, 'id')) return;
    requireValid(typeof object.id === 'string' && object.id.trim().length > 0 && !ids.has(object.id));
    ids.add(object.id);
  };

  // Сначала резервируем все существующие ID, затем создаём только отсутствующие.
  for (const paper of data) {
    requireValid(isObject(paper) && typeof paper.title === 'string' && paper.title.trim().length > 0);
    reserveId(paper);
    for (const field of ['doi', 'conclusions', 'authors', 'journal', 'category']) {
      requireValid(!has(paper, field) || typeof paper[field] === 'string');
    }
    requireValid(!has(paper, 'addedAt') || (Number.isFinite(paper.addedAt)
      && Number.isFinite(new Date(paper.addedAt).getTime())));
    requireValid(!has(paper, 'status') || (typeof paper.status === 'string' && has(STATUSES, paper.status)));
    // Верхняя граница текущего года проверяется при вводе в форме.
    // При чтении не уничтожаем ранее сохранённый год из-за перевода часов.
    requireValid(!has(paper, 'year') || paper.year === null
      || (Number.isInteger(paper.year) && paper.year >= 1000 && paper.year <= 9999));
    requireValid(!has(paper, 'keywords') || (Array.isArray(paper.keywords)
      && paper.keywords.every((word) => typeof word === 'string')));
    requireValid(!has(paper, 'quotes') || Array.isArray(paper.quotes));
    for (const quote of has(paper, 'quotes') ? paper.quotes : []) {
      requireValid(isObject(quote) && typeof quote.text === 'string' && quote.text.trim().length > 0
        && Number.isSafeInteger(quote.page) && quote.page > 0);
      reserveId(quote);
    }
  }

  const missingId = () => {
    const base = newId();
    let id = base;
    let suffix = 0;
    while (ids.has(id)) id = `${base}-${++suffix}`;
    ids.add(id);
    return id;
  };
  return data.map((paper) => ({
    ...paper,
    id: has(paper, 'id') ? paper.id : missingId(),
    doi: has(paper, 'doi') ? paper.doi : '',
    addedAt: has(paper, 'addedAt') ? paper.addedAt : Date.now(),
    status: has(paper, 'status') ? paper.status : DEFAULT_STATUS,
    conclusions: has(paper, 'conclusions') ? paper.conclusions : '',
    quotes: (has(paper, 'quotes') ? paper.quotes : []).map((quote) => ({
      ...quote,
      id: has(quote, 'id') ? quote.id : missingId(),
    })),
    authors: has(paper, 'authors') ? paper.authors : '',
    year: has(paper, 'year') ? paper.year : null,
    journal: has(paper, 'journal') ? paper.journal : '',
    keywords: has(paper, 'keywords') ? [...paper.keywords] : [],
    category: has(paper, 'category') ? paper.category : '',
  }));
}

function loadPapers() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === null) return [];
    return preparePapers(JSON.parse(stored));
  } catch {
    storageReadFailed = true;
    return [];
  }
}

function savePapers(nextPapers) {
  if (storageReadFailed) return false;
  try {
    const prepared = preparePapers(nextPapers);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prepared));
    papers = prepared;
    return true;
  } catch {
    return false;
  }
}

const STORAGE_ERROR = 'Не удалось сохранить. Проверьте доступ к хранилищу браузера и свободное место, затем повторите попытку.';

function updatePaper(id, changes) {
  return savePapers(papers.map((p) => p.id === id ? { ...p, ...changes } : p));
}

function recordMessage(element, message, isError = false) {
  element.textContent = message;
  element.dataset.error = String(isError);
}

function hasRecords(paper) {
  return Boolean(paper.conclusions.trim() || paper.quotes.length);
}

// Фильтруем существующие карточки, не теряя введённые, но ещё не сохранённые выводы.
function updateRecordsView() {
  updateFilterOptions();
  const criteria = searchCriteria();
  const cards = new Map([...list.children].map((item) => [item.dataset.id, item]));
  const matching = [];
  const hidden = [];
  papers.forEach((paper, index) => {
    const item = cards.get(paper.id);
    const matches = matchesSearch(paper, criteria) && matchesFilters(paper);
    item.hidden = !matches;
    if (matches) matching.push({ paper, index, item });
    else hidden.push(item);
    // Совпавшие записи сразу доступны для чтения.
    if (criteria.records && matches) item.querySelector('.paper-notes').open = true;
  });
  matching.sort(compareViewEntries);
  arrangeCards([...matching.map((entry) => entry.item), ...hidden]);
  const found = matching.length;
  searchResult.textContent = `Найдено статей: ${found} из ${papers.length}`;
  noResults.hidden = found > 0 || papers.length === 0;
  empty.hidden = papers.length > 0;
  empty.textContent = storageReadFailed
    ? 'Библиотека недоступна: не удалось прочитать сохранённые данные.'
    : 'Список пуст — добавьте первую статью.';
  const available = papers.some(hasRecords);
  downloadButton.disabled = !available;
  downloadHelp.textContent = available ? 'Скачивание в формате TXT.' : 'Пока нет сохранённых записей.';
  downloadMessage.textContent = '';
}

function renderQuote(quote, paper, quoteList, status) {
  const item = document.createElement('li');
  item.className = 'quote-item';
  const text = document.createElement('blockquote');
  text.className = 'quote-text';
  text.textContent = quote.text;
  const footer = document.createElement('div');
  footer.className = 'quote-footer';
  const page = document.createElement('p');
  page.textContent = `Страница ${quote.page}`;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'btn-delete';
  remove.textContent = 'Удалить цитату';
  remove.setAttribute('aria-label', `Удалить цитату со страницы ${quote.page}`);
  remove.addEventListener('click', () => {
    const current = papers.find((p) => p.id === paper.id);
    if (!updatePaper(paper.id, { quotes: current.quotes.filter((q) => q.id !== quote.id) })) {
      recordMessage(status, STORAGE_ERROR, true);
      return;
    }
    const next = item.nextElementSibling || item.previousElementSibling;
    item.remove();
    recordMessage(status, 'Цитата удалена.');
    updateRecordsView();
    (next ? next.querySelector('button') : quoteList.parentElement.querySelector('textarea')).focus();
  });
  footer.append(page, remove);
  item.append(text, footer);
  return item;
}

function renderNotes(paper) {
  const details = document.createElement('details');
  details.className = 'paper-notes';
  const summary = document.createElement('summary');
  summary.textContent = 'Заметки';
  const content = document.createElement('div');
  content.className = 'notes-content';
  const noteForm = document.createElement('form');
  noteForm.className = 'notes-form';
  const noteLabel = document.createElement('label');
  noteLabel.className = 'field';
  noteLabel.textContent = 'Выводы';
  const note = document.createElement('textarea');
  note.value = paper.conclusions;
  note.rows = 4;
  noteLabel.append(note);
  const save = document.createElement('button');
  save.className = 'btn';
  save.type = 'submit';
  save.textContent = 'Сохранить выводы';
  const noteStatus = document.createElement('p');
  noteStatus.className = 'record-status';
  noteStatus.setAttribute('role', 'status');
  note.addEventListener('input', () => recordMessage(noteStatus, 'Есть несохранённые изменения.'));
  noteForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!updatePaper(paper.id, { conclusions: note.value.trim() })) {
      recordMessage(noteStatus, STORAGE_ERROR, true);
      return;
    }
    note.value = papers.find((p) => p.id === paper.id).conclusions;
    recordMessage(noteStatus, 'Выводы сохранены.');
    updateRecordsView();
  });
  noteForm.append(noteLabel, save, noteStatus);

  const quoteForm = document.createElement('form');
  quoteForm.className = 'quote-form';
  quoteForm.noValidate = true;
  const heading = document.createElement('h4');
  heading.textContent = 'Цитаты';
  const quoteLabel = document.createElement('label');
  quoteLabel.className = 'field';
  quoteLabel.textContent = 'Текст цитаты';
  const quoteText = document.createElement('textarea');
  quoteText.rows = 3;
  quoteLabel.append(quoteText);
  const pageLabel = document.createElement('label');
  pageLabel.className = 'field';
  pageLabel.textContent = 'Номер страницы';
  const page = document.createElement('input');
  page.type = 'text';
  page.inputMode = 'numeric';
  page.placeholder = 'Например, 12';
  pageLabel.append(page);
  const add = document.createElement('button');
  add.className = 'btn';
  add.type = 'submit';
  add.textContent = 'Добавить цитату';
  const quoteStatus = document.createElement('p');
  quoteStatus.className = 'record-status';
  quoteStatus.id = `quote-status-${paper.id}`;
  quoteStatus.setAttribute('role', 'status');
  quoteText.setAttribute('aria-describedby', quoteStatus.id);
  page.setAttribute('aria-describedby', quoteStatus.id);
  const quotes = document.createElement('ul');
  quotes.className = 'quote-list';
  quotes.setAttribute('aria-label', `Цитаты статьи «${paper.title}»`);
  quotes.append(...paper.quotes.map((q) => renderQuote(q, paper, quotes, quoteStatus)));
  for (const field of [quoteText, page]) {
    field.addEventListener('input', () => {
      field.removeAttribute('aria-invalid');
      recordMessage(quoteStatus, '');
    });
  }
  quoteForm.addEventListener('submit', (event) => {
    event.preventDefault();
    quoteText.removeAttribute('aria-invalid');
    page.removeAttribute('aria-invalid');
    const text = quoteText.value.trim();
    const pageValue = page.value.trim();
    const pageNumber = Number(pageValue);
    const invalid = !text ? quoteText : !/^\d+$/.test(pageValue) || !Number.isSafeInteger(pageNumber) || pageNumber < 1 ? page : null;
    if (invalid) {
      invalid.setAttribute('aria-invalid', 'true');
      recordMessage(quoteStatus, !text ? 'Введите текст цитаты.' : 'Введите целый номер страницы больше нуля.', true);
      invalid.focus();
      return;
    }
    const quote = { id: newId(), text, page: pageNumber };
    const current = papers.find((p) => p.id === paper.id);
    if (!updatePaper(paper.id, { quotes: [...current.quotes, quote] })) {
      recordMessage(quoteStatus, STORAGE_ERROR, true);
      return;
    }
    quotes.append(renderQuote(quote, paper, quotes, quoteStatus));
    quoteForm.reset();
    recordMessage(quoteStatus, 'Цитата сохранена.');
    updateRecordsView();
    quoteText.focus();
  });
  quoteForm.append(heading, quoteLabel, pageLabel, add, quoteStatus);
  content.append(noteForm, quoteForm, quotes);
  details.append(summary, content);
  return details;
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// https://doi.org/10.1038/nature14539 и doi:10.1038/nature14539 → 10.1038/nature14539
function normalizeDoi(raw) {
  return raw
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .trim();
}

function isValidDoi(doi) {
  return /^10\.\d+\/\S+$/.test(doi);
}

function doiLink(doi) {
  return 'https://doi.org/' + encodeURIComponent(doi).replace(/%2F/gi, '/');
}

// Дата — ДД.ММ.ГГГГ по местному времени
function formatDate(timestamp) {
  const d = new Date(timestamp);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

function showHint(text, input) {
  hint.textContent = text;
  if (input) {
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  }
}

function clearHint() {
  hint.textContent = storageReadFailed ? STORAGE_READ_ERROR : '';
  clearFieldErrors(addFields);
}

function renderStatusSelect(paper) {
  const label = document.createElement('label');
  label.className = 'paper-status';

  const text = document.createElement('span');
  text.textContent = 'Статус';

  const select = document.createElement('select');
  select.dataset.id = paper.id;
  Object.entries(STATUSES).forEach(([value, name]) => {
    select.add(new Option(name, value, false, value === paper.status));
  });

  label.append(text, select);
  return label;
}

function renderDeleteButton(paper) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn-delete';
  button.dataset.id = paper.id;
  button.textContent = 'Удалить';
  button.setAttribute('aria-label', `Удалить статью «${paper.title}»`);
  return button;
}

function renderBibliography(paper) {
  const bibliography = document.createElement('div');
  bibliography.className = 'paper-bibliography';
  const title = document.createElement('h3');
  title.className = 'paper-title';
  title.textContent = paper.title;

  const doi = document.createElement('p');
  doi.className = 'paper-doi';
  if (paper.doi) {
    const link = document.createElement('a');
    link.href = doiLink(paper.doi);
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = paper.doi;
    doi.append('DOI: ', link);
  } else {
    doi.textContent = 'DOI не указан';
  }

  const metadata = document.createElement('div');
  metadata.className = 'paper-metadata';
  for (const [name, label] of [['authors', 'Авторы'], ['year', 'Год публикации'], ['journal', 'Журнал'], ['category', 'Категория']]) {
    if (paper[name] === '' || paper[name] === null) continue;
    const line = document.createElement('p');
    line.className = 'paper-meta';
    line.textContent = `${label}: ${paper[name]}`;
    metadata.append(line);
  }
  if (paper.keywords.length) {
    const words = document.createElement('ul');
    words.className = 'keyword-list';
    words.setAttribute('aria-label', 'Ключевые слова');
    for (const word of paper.keywords) {
      const tag = document.createElement('li');
      tag.className = 'keyword-tag';
      tag.textContent = word;
      words.append(tag);
    }
    metadata.append(words);
  }
  bibliography.append(title, doi, metadata);
  return bibliography;
}

function renderPaper(paper) {
  const item = document.createElement('li');
  item.className = 'paper';
  item.dataset.id = paper.id;
  item.dataset.status = paper.status;

  const date = document.createElement('p');
  date.className = 'paper-date';
  date.textContent = `Добавлена ${formatDate(paper.addedAt)}`;

  const footer = document.createElement('div');
  footer.className = 'paper-footer';
  const actions = document.createElement('div');
  actions.className = 'paper-actions';
  const edit = document.createElement('button');
  edit.className = 'btn btn-secondary';
  edit.type = 'button';
  edit.textContent = 'Редактировать';
  edit.setAttribute('aria-expanded', 'false');
  const host = document.createElement('div');
  host.className = 'paper-editor';
  host.id = `paper-editor-${paper.id}`;
  host.hidden = true;
  edit.setAttribute('aria-controls', host.id);
  edit.addEventListener('click', () => openEditor(paper.id, item, edit));
  actions.append(renderStatusSelect(paper), edit, renderDeleteButton(paper));
  footer.append(date, actions);

  const message = document.createElement('p');
  message.className = 'record-status paper-message';
  message.setAttribute('role', 'status');
  item.append(renderBibliography(paper), footer, message, host, renderNotes(paper));
  return item;
}

// «Всего: 4 · Прочитать: 2 · Читаю: 1 · Прочитано: 1»
function renderCounter() {
  const parts = [`Всего: ${papers.length}`];
  Object.entries(STATUSES).forEach(([value, name]) => {
    const count = papers.filter((p) => p.status === value).length;
    parts.push(`${name}: ${count}`);
  });
  counter.textContent = parts.join(' · ');
}

function render() {
  list.replaceChildren(...papers.map(renderPaper));
  empty.hidden = papers.length > 0;
  renderCounter();
  updateRecordsView();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  clearHint();
  if (storageReadFailed) {
    showHint(STORAGE_READ_ERROR);
    return;
  }

  const result = readBibliography(addFields);
  if (result.error) {
    showHint(result.error, addFields[result.field]);
    return;
  }

  const paper = {
    ...result.values, id: newId(), addedAt: Date.now(), status: DEFAULT_STATUS, conclusions: '', quotes: [],
  };
  if (!savePapers([paper, ...papers])) {
    showHint(STORAGE_ERROR);
    return;
  }
  list.prepend(renderPaper(paper));
  renderCounter();
  updateRecordsView();
  form.reset();
  titleInput.focus();
});

// Смена статуса также пересчитывает выдачу при активном фильтре.
list.addEventListener('change', (event) => {
  const select = event.target.closest('select[data-id]');
  if (!select) return;
  const paper = papers.find((p) => p.id === select.dataset.id);
  if (!paper || !STATUSES[select.value]) return;

  if (!updatePaper(paper.id, { status: select.value })) {
    select.value = paper.status;
    showHint(STORAGE_ERROR);
    return;
  }
  const item = select.closest('.paper');
  item.dataset.status = select.value;
  renderCounter();
  updateRecordsView();
  if (item.hidden) librarySearch.focus();
});

// Удаление: спрашиваем подтверждение, потом убираем из списка и localStorage
list.addEventListener('click', (event) => {
  const button = event.target.closest('.btn-delete[data-id]');
  if (!button) return;
  const index = papers.findIndex((p) => p.id === button.dataset.id);
  if (index === -1) return;
  const paper = papers[index];
  const visibleIndex = [...list.children].filter((item) => !item.hidden).indexOf(button.closest('.paper'));
  const question = hasRecords(paper)
    ? `Удалить статью «${paper.title}» вместе с выводами и цитатами?`
    : `Удалить статью «${paper.title}»?`;
  if (!confirm(question)) return;
  if (editor && editor.id === paper.id && !mayDiscardEditor()) return;

  if (!savePapers(papers.filter((p) => p.id !== paper.id))) {
    showHint(STORAGE_ERROR);
    return;
  }
  if (editor && editor.id === paper.id) closeEditor(false);
  button.closest('.paper').remove();
  renderCounter();
  updateRecordsView();

  // фокус — на следующую статью, а если статей нет — на поле названия
  const visible = [...list.children].filter((item) => !item.hidden);
  const next = visible[Math.max(0, visibleIndex)] || visible[visible.length - 1];
  const searchActive = conditionInputs.some((input) => input.value !== defaultConditionValue(input));
  (next ? next.querySelector('.btn-delete[data-id]') : searchActive ? librarySearch : titleInput).focus();
});

// Начали исправлять поле — убираем подсказку
Object.values(addFields).forEach((input) => {
  input.addEventListener('input', () => {
    if (input.hasAttribute('aria-invalid')) clearHint();
  });
});

[librarySearch, recordSearch].forEach((input) => {
  input.addEventListener('input', () => changeCondition(input, input.value));
});

clearLibrarySearch.addEventListener('click', () => {
  if (changeCondition(librarySearch, '')) librarySearch.focus();
});

[statusFilter, yearFilter, categoryFilter, sortSelect].forEach((input) => {
  input.addEventListener('change', () => changeCondition(input, input.value));
});

resetFilters.addEventListener('click', () => {
  if (conditionInputs.some((input) => input.value !== defaultConditionValue(input))) {
    if (!mayDiscardEditor()) return;
    closeEditor(false);
    for (const input of conditionInputs) {
      input.value = defaultConditionValue(input);
      acceptedConditions.set(input, input.value);
    }
    updateRecordsView();
  }
  librarySearch.focus();
});

downloadButton.addEventListener('click', () => {
  const withRecords = papers.filter(hasRecords);
  if (!withRecords.length) return;
  const sections = withRecords.map((paper) => {
    const lines = [paper.title, paper.doi ? `DOI: ${paper.doi}` : 'DOI не указан'];
    if (paper.conclusions.trim()) lines.push('', 'Выводы:', paper.conclusions);
    if (paper.quotes.length) {
      lines.push('', 'Цитаты:');
      paper.quotes.forEach((q) => lines.push(`Страница ${q.page}:`, q.text, ''));
    }
    return lines.join('\n').trimEnd();
  });
  let url;
  const link = document.createElement('a');
  try {
    // BOM помогает текстовым редакторам правильно определить UTF-8.
    const blob = new Blob(['\uFEFF', sections.join('\n\n────────────────────\n\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `zametki-${formatDate(Date.now()).replace(/\./g, '-')}.txt`;
    link.hidden = true;
    document.body.append(link);
    link.click();
  } catch {
    downloadMessage.textContent = 'Не удалось скачать записи. Повторите попытку.';
  } finally {
    link.remove();
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
});

libraryNav.addEventListener('click', () => navigateToSection('library'));
addPaperShortcut.addEventListener('click', focusAddPaperForm);

render();
if (storageReadFailed) showHint(STORAGE_READ_ERROR);
