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
  dashboard: Object.freeze({ label: 'Обзор', available: true, viewId: 'dashboard-view', headingId: 'dashboard-heading', navId: 'nav-dashboard' }),
  library: Object.freeze({ label: 'Библиотека', available: true, viewId: 'library-view', headingId: 'library-heading', navId: 'nav-library' }),
  reading: Object.freeze({ label: 'Список чтения', available: true, viewId: 'reading-view', headingId: 'reading-heading', navId: 'nav-reading' }),
  notes: Object.freeze({ label: 'Заметки и цитаты', available: false }),
  categories: Object.freeze({ label: 'Категории', available: false }),
  export: Object.freeze({ label: 'Экспорт', available: false }),
  settings: Object.freeze({ label: 'Настройки', available: false }),
});
let activeSection = 'dashboard';
const dashboardNav = document.getElementById('nav-dashboard');
const libraryNav = document.getElementById('nav-library');
const addPaperShortcut = document.getElementById('add-paper-shortcut');

// Переключает раздел и переводит фокус на его заголовок по запросу.
function navigateToSection(sectionId, focusHeading = true) {
  if (!Object.prototype.hasOwnProperty.call(APP_SECTIONS, sectionId)) return false;
  const section = APP_SECTIONS[sectionId];
  if (!section.available) return false;
  if (workspaceOpen) closePaperWorkspace(false);
  // Разделы лишь скрываются: редактор, формы и черновики остаются в тех же узлах.
  if (sectionId !== activeSection) {
    document.getElementById(APP_SECTIONS[activeSection].viewId).hidden = true;
  }
  activeSection = sectionId;
  document.getElementById(section.viewId).hidden = false;
  document.getElementById('main-content').setAttribute('aria-labelledby', section.headingId);
  document.title = `${section.label} — Research Paper Tracker`;
  if (sectionId === 'dashboard') renderDashboard();
  if (sectionId === 'reading') renderReadingList();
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

// Открывает форму добавления из верхней панели.
function focusAddPaperForm() {
  openAddPaperModal();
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
const paperModal = document.getElementById('paper-modal');
const modalBody = document.getElementById('paper-modal-body');
const modalHeading = document.getElementById('paper-modal-heading');
const formStatus = document.getElementById('paper-status');
const checkedFields = { title: addFields.title, doi: addFields.doi, authors: addFields.authors, year: addFields.year, status: formStatus };
const fieldMessages = Object.fromEntries(Object.entries(checkedFields).map(([name, input]) => [
  name, document.getElementById(`${input.id}-error`),
]));
const appMessage = document.getElementById('app-message');
const MODAL_DISCARD_QUESTION = 'Отменить несохранённые изменения?';
let modalSession = null;
formStatus.value = DEFAULT_STATUS;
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
let libraryMode = 'cards';
let detailPaperId = null;
let libraryOrder = [];
let libraryMatches = new Set();
let workspaceOpen = false;
let workspaceReturn = null;
const tableRows = new Map();
const mobileRows = new Map();
const readingEntries = new Map();
// Один компонент и один черновик на статью. Контейнер не определяет их срок жизни.
const notesComponents = new Map();
const recordDrafts = new Map();

// Возвращает компонент заметок статьи, если он создан.
function getNotesComponent(id) { return notesComponents.get(id) || null; }

// Синхронизирует черновик заметок и цитаты с текущим вводом.
function getRecordDraft(id) {
  const component = getNotesComponent(id);
  const draft = recordDrafts.get(id);
  if (!draft) return null;
  // Читаем и программно изменённые значения (ввод, автозаполнение, тесты).
  // Прямые ссылки работают также в скрытом или отсоединённом компоненте.
  if (component) Object.assign(draft, {
    conclusions: component.note.value,
    quoteText: component.quoteText.value,
    quotePage: component.page.value,
  });
  return draft;
}

// Проверяет, есть ли у статьи несохранённые выводы или цитата.
function hasRecordDraft(id) {
  const paper = papers.find(p => p.id === id);
  const draft = getRecordDraft(id);
  return Boolean(paper && draft && (draft.conclusions !== paper.conclusions
    || draft.quoteText || draft.quotePage));
}

// Проверяет форму статьи и черновики записей на несохранённые изменения.
function hasUnsavedChanges() {
  return modalIsDirty() || [...recordDrafts.keys()].some(hasRecordDraft);
}

// Удаляет компонент заметок статьи и связанный черновик.
function releaseNotesComponent(id) {
  const component = getNotesComponent(id);
  if (component) component.root.remove();
  notesComponents.delete(id);
  recordDrafts.delete(id);
}

const tableView = document.getElementById('library-table-view');
const tableBody = document.getElementById('library-table-body');
const mobileList = document.getElementById('library-mobile-rows');
const detailPanel = document.getElementById('library-detail-panel');
const detailContent = document.getElementById('library-detail-content');
const libraryBrowser = document.getElementById('library-browser');
const workspaceBack = document.getElementById('workspace-back');
const cardsToggle = document.getElementById('view-cards');
const tableToggle = document.getElementById('view-table');

// Собирает карточки из библиотеки и открытой рабочей области.
function paperCards() { return [...list.children, ...detailContent.children]; }
// Находит карточку статьи по идентификатору.
function paperCard(id) { return paperCards().find((item) => item.dataset.id === id); }

// Переключает представление библиотеки между карточками и таблицей.
function setLibraryMode(mode) {
  if (!['cards', 'table'].includes(mode)) return false;
  libraryMode = mode;
  updateRecordsView();
  return true;
}

// Открывает редактор или рабочую область по выбранному действию.
function openPaperDetails(id, action = 'details', button = null) {
  const item = paperCard(id);
  if (!item) return false;
  if (action === 'edit') return openEditor(id, item, button);
  return openPaperWorkspace(id, action, button);
}

// Заменяет библиографические сведения в карточке статьи.
function setWorkspaceBibliography(item, paper, opened) {
  item.querySelector('.paper-bibliography').replaceChildren(...renderBibliography(paper, opened).children);
}

// Открывает рабочую область статьи и запоминает место для возврата.
function openPaperWorkspace(id, action = 'details', button = null) {
  const paper = papers.find(p => p.id === id);
  const item = paperCard(id);
  if (!paper || !item) return false;
  const previousReturn = workspaceOpen ? workspaceReturn : null;
  const returnContext = previousReturn || { section: activeSection, status: paper.status, target: button, id, x: window.scrollX || 0, y: window.scrollY || 0 };
  if (workspaceOpen && detailPaperId === id && activeSection === 'library') {
    getNotesComponent(id).root.open = true;
    if (action === 'notes') getNotesComponent(id).note.focus();
    else item.querySelector('.paper-title').focus({ preventScroll: true });
    return true;
  }
  navigateToSection('library', false);
  document.getElementById('workspace-navigation-message').textContent = '';
  workspaceReturn = returnContext;
  workspaceBack.textContent = returnContext.section === 'reading' ? '← Назад к списку чтения' : '← Назад в библиотеку';
  workspaceBack.setAttribute('aria-controls', returnContext.section === 'reading' ? 'reading-view' : 'library-browser');
  workspaceOpen = true;
  detailPaperId = id;
  setWorkspaceBibliography(item, paper, true);
  getNotesComponent(id).root.open = true;
  syncLibraryPresentation();
  updateWorkspaceState();
  document.getElementById('main-content').setAttribute('aria-labelledby', 'workspace-title');
  document.title = `${paper.title} — Research Paper Tracker`;
  if (action === 'notes') {
    getNotesComponent(id).note.focus();
  } else {
    item.querySelector('.paper-title').focus({ preventScroll: true });
  }
  detailPanel.scrollIntoView({ block: 'start', behavior: 'auto' });
  return true;
}

// Закрывает рабочую область и при необходимости возвращает позицию и фокус.
function closePaperWorkspace(restorePosition = true) {
  if (!workspaceOpen) return;
  const context = workspaceReturn;
  const item = paperCard(detailPaperId);
  const paper = papers.find(p => p.id === detailPaperId);
  if (item && paper) setWorkspaceBibliography(item, paper, false);
  workspaceOpen = false; detailPaperId = null; workspaceReturn = null;
  updateRecordsView();
  document.getElementById('main-content').setAttribute('aria-labelledby', 'library-heading');
  document.title = 'Библиотека — Research Paper Tracker';
  if (!restorePosition) return;
  const returnToReading = context?.section === 'reading';
  if (returnToReading) navigateToSection('reading', false);
  const candidates = [context?.target];
  if (returnToReading) candidates.push(readingEntries.get(context.id)?.open);
  else if (context && libraryMatches.has(context.id)) {
    if (libraryMode === 'table') candidates.push(tableRows.get(context.id)?.actions.details, mobileRows.get(context.id)?.actions.details);
    else candidates.push(paperCard(context.id)?.querySelector('.open-paper'));
  }
  const target = candidates.find(node => node?.isConnected && !node.disabled && node.getClientRects().length);
  if (target) {
    const movedColumn = returnToReading && papers.find(p => p.id === context.id)?.status !== context.status;
    target.focus({ preventScroll: !movedColumn });
    if (!movedColumn && window.scrollTo && context) window.scrollTo({ left: context.x, top: context.y, behavior: 'auto' });
  } else (returnToReading ? document.getElementById('reading-heading') : librarySearch).focus();
}

// Обновляет заголовок рабочей области и сообщения о состоянии записей.
function updateWorkspaceState() {
  for (const paper of papers) {
    const component = getNotesComponent(paper.id);
    if (component) component.quoteEmpty.hidden = paper.quotes.length > 0;
  }
  if (!workspaceOpen) return;
  const paper = papers.find(p => p.id === detailPaperId);
  if (!paper) return;
  const component = getNotesComponent(paper.id);
  const draft = getRecordDraft(paper.id);
  if (component.noteStatus.dataset.error !== 'true') {
    recordMessage(component.noteStatus, draft.conclusions === paper.conclusions ? 'Все изменения выводов сохранены.' : 'Есть несохранённые изменения.');
  }
  if (component.quoteStatus.dataset.error !== 'true' && (draft.quoteText || draft.quotePage)) {
    recordMessage(component.quoteStatus, 'Есть несохранённая цитата.');
  }
  document.title = `${paper.title} — Research Paper Tracker`;
}

workspaceBack.addEventListener('click', () => closePaperWorkspace());

// Доска — проекция papers по ID, без редакторов записей и отдельного хранилища.
function createReadingEntry(id) {
  const root = dashboardElement('li', 'reading-item');
  root.dataset.id = id;
  const title = dashboardElement('h3', 'reading-item-title');
  const metadata = dashboardElement('div', 'reading-item-metadata');
  const actions = dashboardElement('div', 'reading-item-actions');
  const paper = papers.find(p => p.id === id);
  const status = renderStatusSelect(paper);
  const select = status.querySelector('select');
  select.addEventListener('change', () => changePaperStatus({ target: select }));
  const open = dashboardElement('button', 'btn btn-secondary', 'Открыть статью');
  open.type = 'button'; open.setAttribute('aria-controls', 'library-detail-panel');
  open.addEventListener('click', () => openPaperWorkspace(id, 'details', open));
  const message = dashboardElement('p', 'record-status');
  message.id = `reading-message-${id}`;
  message.setAttribute('role', 'status');
  select.setAttribute('aria-describedby', message.id);
  actions.append(status, open);
  root.append(title, metadata, actions, message);
  return { root, title, metadata, select, open, message };
}

// Обновляет доску чтения и счётчики по статусам.
function renderReadingList() {
  const error = document.getElementById('reading-error');
  error.hidden = !storageReadFailed;
  error.textContent = storageReadFailed ? STORAGE_READ_ERROR : '';
  document.getElementById('reading-content').hidden = storageReadFailed;
  if (storageReadFailed) return;
  const active = document.activeElement;
  const restoreFocus = activeSection === 'reading' && active?.closest('.reading-item');
  const summary = dashboardSummary(papers);
  document.getElementById('reading-total').textContent = `Всего статей: ${summary.total}`;
  document.getElementById('reading-board-summary').textContent = `Прочитано ${summary.statuses.done} из ${summary.total} статей`;
  document.getElementById('reading-board-percent').textContent = `${summary.progress}%`;
  document.getElementById('reading-board-progress').value = summary.progress;
  document.getElementById('reading-empty').hidden = papers.length > 0;
  document.getElementById('reading-board').hidden = papers.length === 0;
  const existing = new Set(papers.map(p => p.id));
  for (const [id, entry] of readingEntries) {
    if (!existing.has(id)) { entry.root.remove(); readingEntries.delete(id); }
  }
  for (const status of Object.keys(STATUSES)) {
    const count = document.getElementById(`reading-count-${status}`);
    count.textContent = String(summary.statuses[status]);
    count.setAttribute('aria-label', `Статей: ${summary.statuses[status]}`);
    document.getElementById(`reading-empty-${status}`).hidden = summary.statuses[status] > 0;
    const host = document.getElementById(`reading-list-${status}`);
    papers.filter(p => p.status === status).forEach((paper, index) => {
      if (!readingEntries.has(paper.id)) readingEntries.set(paper.id, createReadingEntry(paper.id));
      const entry = readingEntries.get(paper.id);
      if (entry.root.dataset.status !== status && entry.message.dataset.error === 'true') recordMessage(entry.message, '');
      entry.root.dataset.status = status;
      entry.title.textContent = paper.title;
      entry.title.setAttribute('title', paper.title);
      entry.metadata.replaceChildren();
      for (const [key, name] of [['authors', 'Авторы'], ['year', 'Год'], ['journal', 'Журнал'], ['category', 'Категория']]) {
        if (paper[key] === '' || paper[key] === null) continue;
        const line = dashboardElement('p', `reading-meta reading-meta-${key}`, `${name}: ${paper[key]}`);
        line.setAttribute('title', String(paper[key]));
        entry.metadata.append(line);
      }
      entry.select.value = status;
      entry.select.setAttribute('aria-label', `Статус чтения: ${paper.title}`);
      entry.open.setAttribute('aria-label', `Открыть статью: ${paper.title}`);
      if (host.children[index] !== entry.root) host.insertBefore(entry.root, host.children[index] || null);
    });
  }
  if (restoreFocus && active.isConnected) active.focus();
}

const LIBRARY_ACTION_LABELS = Object.freeze({ details: 'Подробности', edit: 'Редактировать', notes: 'Заметки и цитаты', delete: 'Удалить' });

// Создаёт значок для действия в библиотеке.
function libraryActionIcon(action) {
  const paths = {
    details: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
    edit: 'M15 4l5 5M4 15L15 4a2 2 0 0 1 5 5L9 20l-6 1z',
    notes: 'M6 3h14v18H6zM3 7h5M3 12h5M3 17h5M11 8h5M11 12h5M11 16h3',
    delete: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  };
  const icon = chartSvg('svg', { viewBox: '0 0 24 24', class: 'library-action-icon pointer-events-none size-5', fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' });
  icon.append(chartSvg('path', { d: paths[action] }));
  return icon;
}

// Только представление: исходная свободная строка авторов остаётся в статье и редакторе.
function compactAuthors(value) {
  const authors = value.split(value.includes(';') || value.includes('\n') ? /[;\n]+/ : /,+/).map(name => name.trim()).filter(Boolean);
  return authors.length > 2 ? `${authors.slice(0, 2).join('; ')} et al.` : value.trim();
}

const LIBRARY_CELL_STYLES = {
  title: 'line-clamp-3 leading-[1.4]',
  authors: 'line-clamp-2 leading-[1.4]',
  journal: 'line-clamp-2 leading-[1.4]',
  category: 'line-clamp-2 leading-[1.4]',
  actions: 'flex flex-wrap gap-0.5',
};

// Создаёт строку таблицы или её представление для телефона.
function createLibraryRow(id, mobile) {
  const row = dashboardElement(mobile ? 'li' : 'tr', mobile
    ? 'library-mobile-row grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 rounded-material-md border border-l-[3px] border-solid border-outline-variant border-l-on-secondary-container bg-surface-container-low p-3 text-on-surface data-[status=reading]:border-l-on-reading-container data-[status=done]:border-l-on-tertiary-container'
    : 'library-row hover:bg-surface-container-high focus-within:bg-surface-container-high');
  row.dataset.id = id;
  const cells = {};
  for (const [key, label] of [['title', 'Название'], ['authors', 'Авторы'], ['year', 'Год'], ['journal', 'Журнал'], ['category', 'Категория'], ['status', 'Статус'], ['actions', 'Действия']]) {
    const cellLayout = mobile
      ? 'min-w-0 [overflow-wrap:anywhere] [&.cell-title]:col-span-full [&.cell-authors]:col-span-full [&.cell-actions]:col-span-full max-sm:[&.cell-status]:col-span-full'
      : 'border-0 border-b border-solid border-outline-variant p-1.5 text-left align-middle wrap-break-word [&.cell-title]:font-semibold';
    const cell = dashboardElement(mobile ? 'div' : key === 'title' ? 'th' : 'td', `library-cell cell-${key} ${cellLayout}`);
    if (!mobile && key === 'title') cell.setAttribute('scope', 'row');
    if (mobile) cell.append(dashboardElement('span', 'mobile-field-label mb-1 block text-[.8rem] text-on-surface-variant', label));
    const content = dashboardElement('div', `library-cell-content min-w-0 ${LIBRARY_CELL_STYLES[key] ?? ''}`);
    cell.append(content); cells[key] = content;
    row.append(cell);
  }
  const select = renderStatusSelect(papers.find(p => p.id === id)).querySelector('select');
  select.addEventListener('change', () => changePaperStatus({ target: select }));
  select.className = (mobile ? '' : 'w-full ') + 'min-h-[44px] min-w-[44px]! max-w-full rounded-material-sm! border-outline! border-l-[3px]! border-l-on-secondary-container! bg-secondary-container! px-[5px]! py-2! text-[.85rem]! font-medium! whitespace-nowrap text-clip text-on-secondary-container! focus:outline-primary! data-[status=reading]:border-l-on-reading-container! data-[status=reading]:bg-reading-container! data-[status=reading]:text-on-reading-container! data-[status=done]:border-l-on-tertiary-container! data-[status=done]:bg-tertiary-container! data-[status=done]:text-on-tertiary-container!';
  cells.status.append(select);
  const actions = {};
  for (const [key, label] of Object.entries(LIBRARY_ACTION_LABELS)) {
    const button = dashboardElement('button', `${key === 'delete' ? 'btn-delete' : 'btn btn-secondary'} library-icon-button inline-flex! size-11 min-h-[44px] min-w-[44px] max-w-full flex-[0_0_44px] items-center justify-center rounded-material-sm! border-0! bg-transparent! p-2.5! text-on-surface-variant! hover:bg-primary-container! hover:text-on-primary-container! focus-visible:outline-primary! data-[action=delete]:hover:bg-error-container! data-[action=delete]:hover:text-on-error-container!`);
    button.append(libraryActionIcon(key));
    button.setAttribute('title', label);
    button.type = 'button'; button.dataset.action = key;
    if (key !== 'delete') button.setAttribute('aria-controls', key === 'edit' ? 'paper-modal' : 'library-detail-panel');
    if (key === 'edit') button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', () => {
      if (key === 'delete') deletePaper({ target: paperCard(id).querySelector('.btn-delete[data-id]') });
      else openPaperDetails(id, key, button);
    });
    cells.actions.append(button); actions[key] = button;
  }
  return { row, cells, select, actions };
}

// Синхронизирует карточки, таблицу и открытую рабочую область.
function syncLibraryPresentation() {
  list.hidden = libraryMode !== 'cards'; tableView.hidden = libraryMode !== 'table';
  cardsToggle.setAttribute('aria-pressed', String(libraryMode === 'cards'));
  tableToggle.setAttribute('aria-pressed', String(libraryMode === 'table'));
  const existing = new Set(papers.map(p => p.id));
  for (const map of [tableRows, mobileRows]) for (const [id, entry] of map) {
    if (!existing.has(id)) { entry.row.remove(); map.delete(id); }
  }
  // Проекции строк не содержат форм заметок/редактора. Все черновики — в одной карточке по ID.
  const cards = paperCards().sort((a, b) => libraryOrder.indexOf(a.dataset.id) - libraryOrder.indexOf(b.dataset.id));
  for (const [map, host, mobile] of [[tableRows, tableBody, false], [mobileRows, mobileList, true]]) {
    cards.forEach((item, index) => {
      const paper = papers.find(p => p.id === item.dataset.id);
      if (!map.has(paper.id)) map.set(paper.id, createLibraryRow(paper.id, mobile));
      const entry = map.get(paper.id); entry.row.hidden = !libraryMatches.has(paper.id);
      for (const key of ['title', 'authors', 'year', 'journal', 'category']) {
        const full = String(paper[key] ?? '').trim();
        entry.cells[key].textContent = (key === 'authors' ? compactAuthors(full) : full) || '—';
        entry.cells[key].setAttribute('title', full || '—');
      }
      entry.select.value = paper.status;
      entry.row.dataset.status = paper.status;
      entry.select.dataset.status = paper.status;
      entry.select.setAttribute('aria-label', `Статус: ${paper.title}`);
      for (const [key, button] of Object.entries(entry.actions)) button.setAttribute('aria-label', `${LIBRARY_ACTION_LABELS[key]}: ${paper.title}`);
      if (host.children[index] !== entry.row) host.insertBefore(entry.row, host.children[index] || null);
    });
  }
  if (workspaceOpen && !existing.has(detailPaperId)) {
    workspaceOpen = false; detailPaperId = null; workspaceReturn = null;
    document.getElementById('main-content').setAttribute('aria-labelledby', 'library-heading');
    document.title = 'Библиотека — Research Paper Tracker';
  }
  for (const item of [...detailContent.children]) {
    if (!workspaceOpen || item.dataset.id !== detailPaperId) list.append(item);
  }
  const selected = workspaceOpen && paperCard(detailPaperId);
  libraryBrowser.hidden = Boolean(selected);
  detailPanel.hidden = !selected;
  if (selected) {
    selected.hidden = false;
    if (selected.parentElement !== detailContent) detailContent.append(selected);
    document.getElementById('main-content').setAttribute('aria-labelledby', 'workspace-title');
  }
}
const conditionInputs = [librarySearch, recordSearch, statusFilter, yearFilter, categoryFilter, sortSelect];
// Возвращает начальное значение поиска, фильтра или сортировки.
const defaultConditionValue = (input) => input === sortSelect ? DEFAULT_SORT : '';
// Условия — состояние текущего сеанса, при новом запуске начинаем со всей библиотеки.
conditionInputs.forEach((input) => { input.value = defaultConditionValue(input); });
const acceptedConditions = new Map(conditionInputs.map((input) => [input, input.value]));

// Только производные данные: вычисления не изменяют papers и не пишут в хранилище.
function dashboardSummary(records) {
  const statuses = { toread: 0, reading: 0, done: 0 };
  const years = new Map();
  const categories = new Map();
  let notes = 0;
  let quotes = 0;
  let missingYear = 0;
  for (const paper of records) {
    statuses[paper.status]++;
    if (paper.conclusions.trim()) notes++;
    quotes += paper.quotes.length;
    if (paper.year === null) missingYear++;
    else years.set(paper.year, (years.get(paper.year) || 0) + 1);
    const key = categoryKey(paper.category);
    if (!categories.has(key)) categories.set(key, {
      key, label: key === 'missing' ? 'Без категории (не указана)' : paper.category.trim(), count: 0,
    });
    categories.get(key).count++;
  }
  return {
    total: records.length, statuses, notes, quotes,
    categoryCount: [...categories.keys()].filter((key) => key !== 'missing').length,
    progress: records.length ? Math.round(statuses.done / records.length * 100) : 0,
    years: [...years].sort((a, b) => a[0] - b[0]).map(([year, count]) => ({ label: String(year), count })),
    missingYear,
    categories: [...categories.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ru', { sensitivity: 'base' })),
    recent: records.map((paper, index) => ({ paper, index }))
      .sort((a, b) => b.paper.addedAt - a.paper.addedAt || a.index - b.index).slice(0, 5).map(({ paper }) => paper),
  };
}

// Создаёт HTML-элемент с заданным классом и текстом.
function dashboardElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = String(text);
  return element;
}

// Создаёт SVG-элемент диаграммы с заданными атрибутами и текстом.
function chartSvg(tag, attributes = {}, text) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = String(text);
  return element;
}

// Создаёт раскрываемую таблицу значений диаграммы.
function chartTable(rows, label) {
  const details = dashboardElement('details', 'chart-data group');
  details.append(dashboardElement('summary', "flex min-h-[44px] cursor-pointer items-center text-[.9rem] text-primary before:mr-2 before:content-['＋'] focus-visible:outline-primary! group-open:before:content-['−']", 'Все значения'));
  const table = dashboardElement('table', 'chart-table w-full table-fixed border-collapse text-[.85rem] [&_:is(th,td)]:border-0 [&_:is(th,td)]:border-b [&_:is(th,td)]:border-solid [&_:is(th,td)]:border-outline-variant [&_:is(th,td)]:px-1 [&_:is(th,td)]:py-2 [&_:is(th,td)]:text-left [&_:is(th,td)]:font-normal [&_:is(th,td)]:[overflow-wrap:anywhere] [&_:is(th,td):last-child]:w-[30%] [&_:is(th,td):last-child]:text-right');
  table.append(dashboardElement('caption', 'px-0 py-2 text-left text-on-surface-variant', label));
  const head = dashboardElement('thead');
  const headings = dashboardElement('tr');
  for (const title of ['Группа', 'Статей']) {
    const th = dashboardElement('th', '', title); th.setAttribute('scope', 'col'); headings.append(th);
  }
  head.append(headings);
  const body = dashboardElement('tbody');
  for (const row of rows) {
    const tr = dashboardElement('tr');
    const name = dashboardElement('th', '', row.label); name.setAttribute('scope', 'row');
    tr.append(name, dashboardElement('td', '', row.count)); body.append(tr);
  }
  table.append(head, body); details.append(table);
  return details;
}

const DASHBOARD_STATUS_STYLES = {
  toread: { stroke: 'stroke-on-secondary-container', border: 'border-on-secondary-container', top: 'border-t-on-secondary-container', chip: 'bg-secondary-container text-on-secondary-container' },
  reading: { stroke: 'stroke-on-reading-container', border: 'border-on-reading-container', top: 'border-t-on-reading-container', chip: 'bg-reading-container text-on-reading-container' },
  done: { stroke: 'stroke-on-tertiary-container', border: 'border-on-tertiary-container', top: 'border-t-on-tertiary-container', chip: 'bg-tertiary-container text-on-tertiary-container' },
};

// Отображает распределение статей по статусам чтения.
function renderStatusChart(summary) {
  const host = document.getElementById('status-chart');
  const svg = chartSvg('svg', { viewBox: '0 0 160 160', class: 'status-donut mx-auto my-0 block h-auto w-[140px] max-w-full', 'aria-hidden': 'true', focusable: 'false' });
  const circumference = 2 * Math.PI * 56;
  svg.append(chartSvg('circle', { cx: 80, cy: 80, r: 56, class: 'donut-track fill-none stroke-outline-variant stroke-[20]' }));
  let offset = 0;
  const legend = dashboardElement('ul', 'chart-legend m-0 grid list-none gap-2.5 p-0');
  for (const [key, label] of Object.entries(STATUSES)) {
    const count = summary.statuses[key];
    if (count) {
      const length = count / summary.total * circumference;
      svg.append(chartSvg('circle', { cx: 80, cy: 80, r: 56, class: `donut-segment chart-${key} fill-none stroke-[20] ${DASHBOARD_STATUS_STYLES[key].stroke}`,
        'stroke-dasharray': `${length} ${circumference - length}`, 'stroke-dashoffset': -offset,
        transform: 'rotate(-90 80 80)' }));
      offset += length;
    }
    const row = dashboardElement('li', `legend-${key} flex flex-wrap justify-between gap-x-3 gap-y-1.5 border-0 border-l-4 border-solid pl-2.5 text-[.85rem] ${DASHBOARD_STATUS_STYLES[key].border}`);
    const percent = summary.total ? Math.round(count / summary.total * 100) : 0;
    row.append(dashboardElement('span', '', label), dashboardElement('strong', '', `${count} · ${percent}%`));
    legend.append(row);
  }
  svg.append(chartSvg('text', { x: 80, y: 87, 'text-anchor': 'middle', class: 'donut-total fill-on-surface font-app text-[26px] font-[650]' }, summary.total));
  host.replaceChildren(svg, legend);
  if (!summary.total) host.append(dashboardElement('p', 'record-help m-0 text-[.9rem] text-on-surface-variant [overflow-wrap:anywhere]', 'Пока нет публикаций.'));
}

// Отображает распределение статей по годам публикации.
function renderYearChart(summary) {
  const host = document.getElementById('year-chart');
  const all = [...summary.years];
  if (summary.missingYear) all.push({ label: 'Год не указан', count: summary.missingYear });
  host.replaceChildren();
  if (!summary.total) { host.append(dashboardElement('p', 'record-help m-0 text-[.9rem] text-on-surface-variant [overflow-wrap:anywhere]', 'Пока нет публикаций.')); return; }
  const shown = summary.years.slice(-12);
  if (summary.years.length > 12) host.append(dashboardElement('p', 'record-help m-0 text-[.9rem] text-on-surface-variant [overflow-wrap:anywhere]', 'На диаграмме — последние 12 годов. Полные данные в таблице.'));
  if (summary.missingYear) shown.push({ label: 'Без года', count: summary.missingYear });
  host.append(renderHorizontalBars(shown, 'year-bars', 'year-bar-label'), chartTable(all, 'Публикации по всем годам'));
}

// Отображает распределение статей по категориям.
function renderCategoryChart(summary) {
  const host = document.getElementById('category-chart');
  host.replaceChildren();
  if (!summary.total) { host.append(dashboardElement('p', 'record-help m-0 text-[.9rem] text-on-surface-variant [overflow-wrap:anywhere]', 'Пока нет публикаций.')); return; }
  const rows = summary.categories.slice(0, 8);
  if (summary.categories.length > 8) {
    rows.push({ label: 'Другие (остальные категории)', count: summary.categories.slice(8).reduce((sum, row) => sum + row.count, 0) });
    host.append(dashboardElement('p', 'record-help m-0 text-[.9rem] text-on-surface-variant [overflow-wrap:anywhere]', 'Восемь крупнейших групп и сумма остальных. Полные данные в таблице.'));
  }
  host.append(renderHorizontalBars(rows, 'category-bars', 'category-bar-label'), chartTable(summary.categories, 'Публикации по всем категориям'));
}

// Строит горизонтальные полосы по числовым значениям групп.
function renderHorizontalBars(rows, listClass, labelClass) {
  const list = dashboardElement('ul', `${listClass} m-0 grid list-none gap-2.5 p-0`);
  const max = Math.max(...rows.map((row) => row.count));
  for (const row of rows) {
    const item = dashboardElement('li', 'min-w-0');
    const label = dashboardElement('div', `${labelClass} mb-[5px] flex items-baseline justify-between gap-3 text-[.85rem]`);
    label.append(dashboardElement('span', 'min-w-0 [overflow-wrap:anywhere]', row.label), dashboardElement('strong', '', row.count));
    const svg = chartSvg('svg', { viewBox: '0 0 100 6', class: 'block h-1.5 w-full', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false' });
    svg.append(chartSvg('rect', { width: 100, height: 6, rx: 3, class: 'chart-track fill-outline-variant' }),
      chartSvg('rect', { width: row.count / max * 100, height: 6, rx: 3, class: 'chart-bar fill-primary' }));
    item.append(label, svg); list.append(item);
  }
  return list;
}

// Создаёт значок показателя на экране обзора.
function metricIcon(key) {
  const paths = {
    total: 'M4 4h6v16H4zM14 4h6v16h-6z',
    toread: 'M6 3h12v18l-6-4-6 4z',
    reading: 'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1zM12 6v14',
    done: 'M5 12l4 4L19 6M20 12v8H4V4h10',
    categories: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    notes: 'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5',
    quotes: 'M4 6h6v7H6l-2 5v-5zM14 6h6v7h-4l-2 5v-5z',
    progress: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  };
  const svg = chartSvg('svg', { viewBox: '0 0 24 24', class: 'metric-icon size-7 flex-[0_0_28px] rounded-material-sm bg-primary-container p-1 text-on-primary-container', fill: 'none',
    stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'aria-hidden': 'true', focusable: 'false' });
  svg.append(chartSvg('path', { d: paths[key] }));
  return svg;
}

let lastDashboardPapers = null;
// Обновляет сводку, диаграммы и последние статьи на экране обзора.
function renderDashboard() {
  const error = document.getElementById('dashboard-error');
  error.hidden = !storageReadFailed;
  document.getElementById('dashboard-content').hidden = storageReadFailed;
  if (storageReadFailed) { error.textContent = `Данные библиотеки недоступны. ${STORAGE_READ_ERROR}`; return; }
  // Поиски, смена раздела и ввод черновиков не пересоздают содержимое обзора.
  if (lastDashboardPapers === papers) return;
  lastDashboardPapers = papers;
  const summary = dashboardSummary(papers);
  const metrics = document.getElementById('dashboard-metrics');
  metrics.replaceChildren();
  for (const [key, label, value] of [
    ['total', 'Всего публикаций', summary.total], ['toread', 'Прочитать', summary.statuses.toread],
    ['reading', 'Читаю', summary.statuses.reading], ['done', 'Прочитано', summary.statuses.done],
    ['categories', 'Научные категории', summary.categoryCount], ['notes', 'Сохранённые заметки', summary.notes],
    ['quotes', 'Сохранённые цитаты', summary.quotes], ['progress', 'Прогресс чтения', `${summary.progress}%`],
  ]) {
    const border = DASHBOARD_STATUS_STYLES[key]?.top ?? 'border-t-primary';
    const tile = dashboardElement('div', `metric-card metric-${key} min-w-0 rounded-material-md border border-solid border-outline-variant bg-surface-container-low text-on-surface shadow-elevation-1 border-t-[3px] p-4 ${border}`);
    tile.dataset.metric = key;
    const title = dashboardElement('dt', 'flex flex-col-reverse items-start gap-2 text-[.82rem] text-on-surface-variant wrap-break-word sm:flex-row sm:items-center sm:justify-between');
    title.append(dashboardElement('span', 'min-w-0', label), metricIcon(key));
    tile.append(title, dashboardElement('dd', 'mx-0 mt-1 mb-0 text-[1.65rem] leading-[1.2] font-[650]', value)); metrics.append(tile);
  }
  document.getElementById('reading-percent').textContent = `${summary.progress}%`;
  document.getElementById('reading-progress').value = summary.progress;
  document.getElementById('reading-progress-text').textContent = `Прочитано ${summary.statuses.done} из ${summary.total} статей`;
  renderStatusChart(summary); renderYearChart(summary); renderCategoryChart(summary);
  const recent = document.getElementById('recent-publications');
  recent.replaceChildren();
  document.getElementById('recent-empty').hidden = summary.total > 0;
  for (const paper of summary.recent) {
    const item = dashboardElement('li', 'recent-paper flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-3 border-0 border-t border-solid border-outline-variant px-0 py-4'); item.dataset.id = paper.id;
    const body = dashboardElement('div', 'recent-description min-w-0 flex-[1_1_280px]');
    body.append(dashboardElement('h3', 'mx-0 mt-0 mb-1.5 text-[length:var(--text-title-medium)] [overflow-wrap:anywhere]', paper.title));
    if (paper.authors) body.append(dashboardElement('p', 'paper-meta m-0 text-[.9rem] text-on-surface-variant [overflow-wrap:anywhere]', paper.authors));
    body.append(dashboardElement('p', 'paper-meta m-0 text-[.9rem] text-on-surface-variant [overflow-wrap:anywhere]', `${paper.year ?? 'Год не указан'} · ${paper.journal || 'Журнал не указан'}`));
    body.append(dashboardElement('p', 'paper-meta m-0 text-[.9rem] text-on-surface-variant [overflow-wrap:anywhere]', `Добавлено: ${formatDate(paper.addedAt)}`));
    const status = dashboardElement('span', `recent-status border-0 border-l-4 border-solid pl-2.5 text-[.85rem] ${DASHBOARD_STATUS_STYLES[paper.status].border} ${DASHBOARD_STATUS_STYLES[paper.status].chip}`, STATUSES[paper.status]); status.dataset.status = paper.status;
    const button = dashboardElement('button', 'btn btn-secondary max-w-full [overflow-wrap:anywhere] max-sm:w-full', 'Показать в библиотеке'); button.type = 'button';
    button.setAttribute('aria-label', `Показать в библиотеке: ${paper.title}`);
    button.addEventListener('click', () => showPaperInLibrary(paper.id));
    const actions = dashboardElement('div', 'recent-actions flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2.5 max-sm:w-full'); actions.append(status, button);
    item.append(body, actions); recent.append(item);
  }
}

// Показывает выбранную статью в библиотеке с учётом текущих условий поиска.
function showPaperInLibrary(id) {
  const paper = papers.find((entry) => entry.id === id);
  if (!paper) return false;
  const message = document.getElementById('dashboard-navigation-message');
  let reset = false;
  if (!matchesSearch(paper, searchCriteria()) || !matchesFilters(paper)) {
    if (!confirm('Сбросить поиск, фильтры и сортировку, чтобы показать статью?')) return false;
    // Согласие на отбор не заменяет отдельное согласие на сброс правок.
    // Ни условия, ни DOM не меняются, пока оба необходимых решения не приняты.
    if (!mayDiscardEditor()) return false;
    closeEditor(false);
    for (const input of conditionInputs) {
      input.value = defaultConditionValue(input);
      acceptedConditions.set(input, input.value);
    }
    updateRecordsView();
    reset = true;
  }
  message.textContent = '';
  navigateToSection('library', false);
  document.getElementById('library-navigation-message').textContent = reset ? 'Отбор сброшен, чтобы показать статью.' : '';
  if (libraryMode === 'table') openPaperDetails(id);
  document.getElementById('workspace-navigation-message').textContent = reset ? 'Отбор сброшен, чтобы показать статью.' : '';
  const item = paperCard(id);
  for (const entry of paperCards()) delete entry.dataset.navigationTarget;
  item.dataset.navigationTarget = 'true';
  const heading = item.querySelector('.paper-title');
  heading.setAttribute('tabindex', '-1');
  heading.scrollIntoView({ block: 'start', behavior: 'auto' });
  heading.focus({ preventScroll: true });
  return true;
}

// Возвращает ключ категории без учёта регистра и крайних пробелов.
function categoryKey(category) {
  const name = category.trim().toLocaleLowerCase('ru');
  return name ? `category:${name}` : 'missing';
}

// Обновляет варианты фильтра, сохраняя выбранное значение.
function syncFilterOptions(select, options) {
  const selected = select.value;
  const previous = [...select.children];
  // Не пересоздаём неизменившиеся варианты при каждом введённом символе.
  if (previous.length === options.length && options.every(([value, label], index) =>
    previous[index].value === value && previous[index].textContent === label)) return;
  select.replaceChildren(...options.map(([value, label]) => new Option(label, value, false, value === selected)));
  select.value = selected;
}

// Обновляет варианты статусов, годов и категорий из всей библиотеки.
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

// Проверяет соответствие статьи выбранным фильтрам.
function matchesFilters(paper) {
  const statusMatches = !statusFilter.value || paper.status === statusFilter.value;
  const yearMatches = !yearFilter.value || (yearFilter.value === 'missing'
    ? paper.year === null : paper.year === Number(yearFilter.value));
  const categoryMatches = !categoryFilter.value || categoryKey(paper.category) === categoryFilter.value;
  return statusMatches && yearMatches && categoryMatches;
}

// Подготавливает запросы поиска по библиотеке и записям.
function searchCriteria() {
  return {
    library: normalizeDoi(librarySearch.value).toLocaleLowerCase('ru'),
    records: recordSearch.value.trim().toLocaleLowerCase('ru'),
  };
}

// Проверяет совпадения с запросами по библиографии и записям статьи.
function matchesSearch(paper, criteria) {
  // Ищет подготовленный запрос в строке без учёта регистра.
  const includes = (text, query) => text.toLocaleLowerCase('ru').includes(query);
  const libraryMatches = !criteria.library || [paper.title, normalizeDoi(paper.doi), paper.authors,
    paper.journal, ...paper.keywords].some((text) => includes(text, criteria.library));
  const recordsMatch = !criteria.records || [paper.conclusions, ...paper.quotes.map((q) => q.text)]
    .some((text) => includes(text, criteria.records));
  return libraryMatches && recordsMatch;
}

// Сравнивает статьи по выбранному порядку сортировки.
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

// Переставляет существующие карточки с сохранением фокуса и выделения.
function arrangeCards(orderedCards) {
  const active = document.activeElement;
  const keepFocus = active && active.closest('.paper')?.parentElement === list;
  const selection = keepFocus && typeof active.selectionStart === 'number'
    ? [active.selectionStart, active.selectionEnd, active.selectionDirection] : null;
  // Перемещаем только те карточки, чья позиция изменилась; поля не создаём заново.
  // Открытая статья остаётся на месте: не сбрасываем фокус/прокрутку её редакторов.
  orderedCards.filter(item => !workspaceOpen || item.dataset.id !== detailPaperId).forEach((item, index) => {
    if (list.children[index] !== item) list.insertBefore(item, list.children[index] || null);
  });
  if (keepFocus && document.activeElement !== active) {
    active.focus({ preventScroll: true });
    if (selection) active.setSelectionRange(...selection);
  }
}

// Применяет новое условие библиотеки после проверки черновика редактора.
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

// Проверяет поля формы и подготавливает допустимые данные для записи.
function readBibliography(currentId) {
  const values = Object.fromEntries(Object.entries(addFields).map(([name, input]) => [name, input.value.trim()]));
  const errors = {};
  if (values.title === '') {
    errors.title = 'Введите название статьи';
  } else if (Array.from(values.title).length > 250) {
    errors.title = 'Название статьи не должно превышать 250 символов';
  }
  const hasDoi = values.doi !== '';
  values.doi = normalizeDoi(values.doi);
  if (hasDoi) {
    if (!isValidDoi(values.doi)) {
      errors.doi = 'DOI начинается с 10. и содержит /, например 10.1038/nature14539';
    } else if (papers.some((paper) => paper.id !== currentId && paper.doi.toLowerCase() === values.doi.toLowerCase())) {
      errors.doi = 'Статья с таким DOI уже есть в списке';
    }
  }
  if (Array.from(values.authors).length > 200) {
    errors.authors = 'Поле „Авторы“ не должно превышать 200 символов';
  }
  const currentYear = new Date().getFullYear();
  const year = values.year === '' ? null : Number(values.year);
  if (year !== null && (Number.isNaN(year) || !/^\d{4}$/.test(values.year) || year < 1000 || year > currentYear)) {
    errors.year = `Введите год от 1000 до ${currentYear} или оставьте поле пустым`;
  }
  if (!Object.prototype.hasOwnProperty.call(STATUSES, formStatus.value)) {
    errors.status = 'Выберите статус чтения';
  }
  if (Object.keys(errors).length > 0) return { errors };
  const words = new Set();
  values.keywords = values.keywords.split(',').map((word) => word.trim()).filter((word) => {
    const key = word.toLocaleLowerCase('ru');
    if (!word || words.has(key)) return false;
    words.add(key);
    return true;
  });
  values.year = year;
  return { values };
}

// Показывает или очищает сообщение под одним полем формы.
function setFieldError(name, message) {
  fieldMessages[name].textContent = message;
  if (message !== '') {
    checkedFields[name].setAttribute('aria-invalid', 'true');
  } else {
    checkedFields[name].removeAttribute('aria-invalid');
  }
}

// Очищает сообщения при сбросе формы.
function clearFieldErrors() {
  for (const name of Object.keys(checkedFields)) setFieldError(name, '');
}

// Показывает все ошибки и возвращает фокус к первой по порядку формы.
function showFieldErrors(errors) {
  let firstInvalidField = null;
  for (const [name, field] of Object.entries(checkedFields)) {
    setFieldError(name, errors[name] ?? '');
    if (firstInvalidField === null && errors[name]) firstInvalidField = field;
  }
  firstInvalidField?.focus();
}

// Считывает текущие значения полей формы статьи.
function modalValues() {
  return { ...Object.fromEntries(Object.entries(addFields).map(([name, input]) => [name, input.value])), status: formStatus.value };
}

// Сравнивает текущий ввод с начальными значениями формы.
function modalIsDirty() {
  return Boolean(modalSession && Object.entries(modalValues()).some(([name, value]) => value !== modalSession.initial[name]));
}

// Проверяет, изменена ли форма редактирования статьи.
function editorIsDirty() { return Boolean(editor && modalIsDirty()); }
// Запрашивает согласие на сброс несохранённых изменений редактора.
function mayDiscardEditor() { return !editorIsDirty() || confirm(MODAL_DISCARD_QUESTION); }

// Возвращает фокус к элементу, из которого открыли форму, или к доступной замене.
function focusModalReturn(session, savedId = null) {
  if (!session) return;
  const saved = savedId && paperCard(savedId);
  if (activeSection === 'library' && !workspaceOpen && saved?.hidden) { librarySearch.focus(); return; }
  const target = session.returnTarget;
  if (target?.isConnected && !target.disabled && target.getClientRects().length) {
    target.focus({ preventScroll: true }); return;
  }
  (activeSection === 'library' ? librarySearch : document.getElementById(APP_SECTIONS[activeSection].headingId)).focus({ preventScroll: true });
}

// Принудительное завершение вызывается только после отдельного согласия либо успешной записи.
function finishPaperModal(restoreFocus = true, savedId = null) {
  const session = modalSession;
  if (editor) editor.button.setAttribute('aria-expanded', 'false');
  editor = null;
  modalSession = null;
  if (paperModal.open) paperModal.close();
  modalBody.hidden = true;
  form.reset(); formStatus.value = DEFAULT_STATUS;
  clearFieldErrors(); hint.textContent = '';
  if (restoreFocus) focusModalReturn(session, savedId);
}

// Закрывает форму редактирования, если она открыта.
function closeEditor(restoreFocus = true) {
  if (editor) finishPaperModal(restoreFocus);
}

// Закрывает форму после проверки несохранённых изменений.
function requestModalClose() {
  if (!modalSession) return true;
  if (modalIsDirty() && !confirm(MODAL_DISCARD_QUESTION)) return false;
  finishPaperModal();
  return true;
}

// Подготавливает и открывает форму в режиме добавления или редактирования.
function beginPaperModal(mode, paper, button) {
  if (modalSession) {
    if (modalSession.mode === mode && modalSession.id === (paper?.id ?? null)) { titleInput.focus(); return true; }
    if (modalIsDirty() && !confirm(MODAL_DISCARD_QUESTION)) return false;
    finishPaperModal(false);
  }
  form.reset(); formStatus.value = paper?.status || DEFAULT_STATUS;
  clearFieldErrors(); hint.textContent = storageReadFailed ? STORAGE_READ_ERROR : '';
  for (const [name, field] of Object.entries(addFields)) {
    field.value = paper ? (name === 'keywords' ? paper.keywords.join(', ') : String(paper[name] ?? '')) : '';
  }
  modalHeading.textContent = mode === 'edit' ? 'Редактировать статью' : 'Добавить статью';
  modalSession = { mode, id: paper?.id ?? null, initial: modalValues(), returnTarget: button || document.activeElement };
  modalBody.hidden = false;
  if (mode === 'edit') {
    const initial = Object.fromEntries(Object.keys(PAPER_FIELDS).map(name => [name, addFields[name].value]));
    editor = { id: paper.id, host: modalBody, fields: addFields, initial, button, initialStatus: paper.status };
    button.setAttribute('aria-expanded', 'true');
  }
  if (!paperModal.open) paperModal.showModal();
  titleInput.focus({ preventScroll: true });
  return true;
}

// Открывает форму для новой статьи.
function openAddPaperModal() { return beginPaperModal('add', null, addPaperShortcut); }

// Находит статью и открывает форму с её данными.
function openEditor(id, item, button) {
  const paper = papers.find(p => p.id === id);
  if (!paper) return false;
  return beginPaperModal('edit', paper, button);
}

// Общая проверка перед чтением и записью: не удаляем повреждённые записи молча.
// Значения по умолчанию нужны старым статьям и не записываются при открытии.
function preparePapers(data) {
  // Проверяет наличие собственного свойства в сохранённой записи.
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  // Проверяет, что значение представляет объект записи.
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  // Прерывает обработку при нарушении структуры библиотеки.
  const requireValid = (condition) => {
    if (!condition) throw new Error('Неподдерживаемая структура библиотеки');
  };
  requireValid(Array.isArray(data));
  const ids = new Set();
  // Резервирует существующий идентификатор после проверки его уникальности.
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

  // Создаёт и резервирует свободный идентификатор для старой записи.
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

// Загружает библиотеку из хранилища и отмечает ошибку чтения.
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

// Проверяет и сохраняет новую версию библиотеки в браузере.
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

// Сохраняет изменения статьи по её идентификатору.
function updatePaper(id, changes) {
  return savePapers(papers.map((p) => p.id === id ? { ...p, ...changes } : p));
}

// Выводит сообщение о записи и отмечает, является ли оно ошибкой.
function recordMessage(element, message, isError = false) {
  element.textContent = message;
  element.dataset.error = String(isError);
}

// Проверяет, есть ли у статьи сохранённые выводы или цитаты.
function hasRecords(paper) {
  return Boolean(paper.conclusions.trim() || paper.quotes.length);
}

// Фильтруем существующие карточки, не теряя введённые, но ещё не сохранённые выводы.
function updateRecordsView() {
  const active = document.activeElement;
  const activePaper = active?.closest('.paper');
  const selection = activePaper && typeof active.selectionStart === 'number'
    ? [active.selectionStart, active.selectionEnd, active.selectionDirection] : null;
  updateFilterOptions();
  const criteria = searchCriteria();
  const cards = new Map(paperCards().map((item) => [item.dataset.id, item]));
  const matching = [];
  const hidden = [];
  libraryMatches = new Set();
  papers.forEach((paper, index) => {
    const item = cards.get(paper.id);
    const matches = matchesSearch(paper, criteria) && matchesFilters(paper);
    item.hidden = !matches;
    if (matches) { matching.push({ paper, index, item }); libraryMatches.add(paper.id); }
    else hidden.push(item);
    // Совпавшие записи сразу доступны для чтения.
    if (criteria.records && matches) getNotesComponent(paper.id).root.open = true;
  });
  matching.sort(compareViewEntries);
  libraryOrder = [...matching.map(entry => entry.paper.id), ...hidden.map(item => item.dataset.id)];
  arrangeCards([...matching.map((entry) => entry.item), ...hidden]);
  syncLibraryPresentation();
  updateWorkspaceState();
  if (activePaper && !activePaper.hidden && (libraryMode === 'cards' || activePaper.parentElement === detailContent)) {
    active.focus({ preventScroll: true });
    if (selection) active.setSelectionRange(...selection);
  }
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
  renderDashboard();
  renderReadingList();
}

// Создаёт элемент цитаты с номером страницы и кнопкой удаления.
function renderQuote(quote, paper, quoteList, status) {
  const item = document.createElement('li');
  item.className = 'quote-item';
  item.dataset.quoteId = quote.id;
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
  // Удаляет цитату из сохранённой статьи и возвращает фокус в список.
  remove.addEventListener('click', () => {
    const current = papers.find((p) => p.id === paper.id);
    if (!current) { recordMessage(status, 'Статья больше не найдена.', true); return; }
    if (!updatePaper(paper.id, { quotes: current.quotes.filter((q) => q.id !== quote.id) })) {
      recordMessage(status, STORAGE_ERROR, true);
      return;
    }
    const next = item.nextElementSibling || item.previousElementSibling;
    item.remove();
    recordMessage(status, 'Цитата удалена.');
    updateRecordsView();
    (next ? next.querySelector('button') : getNotesComponent(paper.id).quoteText).focus();
  });
  footer.append(page, remove);
  item.append(text, footer);
  return item;
}

// Создаёт редакторы выводов и цитат для статьи.
function renderNotes(paper) {
  const existing = getNotesComponent(paper.id);
  if (existing) return existing.root;
  const draft = recordDrafts.get(paper.id) || { conclusions: paper.conclusions, quoteText: '', quotePage: '' };
  recordDrafts.set(paper.id, draft);
  const details = document.createElement('details');
  details.className = 'paper-notes';
  const summary = document.createElement('summary');
  summary.textContent = 'Заметки';
  const content = document.createElement('div');
  content.className = 'notes-content';
  const noteForm = document.createElement('form');
  noteForm.className = 'notes-form';
  const noteHeading = dashboardElement('h2', 'workspace-section-title', 'Научные выводы');
  const noteLabel = document.createElement('label');
  noteLabel.className = 'field';
  noteLabel.textContent = 'Выводы';
  const note = document.createElement('textarea');
  note.name = 'conclusions';
  note.value = draft.conclusions;
  note.rows = 4;
  noteLabel.append(note);
  const save = document.createElement('button');
  save.className = 'btn';
  save.type = 'submit';
  save.textContent = 'Сохранить выводы';
  const noteStatus = document.createElement('p');
  noteStatus.className = 'record-status';
  noteStatus.id = `note-status-${paper.id}`;
  noteStatus.setAttribute('role', 'status');
  note.setAttribute('aria-describedby', noteStatus.id);
  // Синхронизирует черновик выводов и обновляет сообщение о сохранении.
  function syncNoteDraft() {
    getRecordDraft(paper.id);
    const current = papers.find(p => p.id === paper.id);
    const clean = current && note.value === current.conclusions;
    recordMessage(noteStatus, clean ? (workspaceOpen && detailPaperId === paper.id ? 'Все изменения выводов сохранены.' : '') : 'Есть несохранённые изменения.');
  }
  note.addEventListener('input', syncNoteDraft);
  const clear = dashboardElement('button', 'btn btn-secondary note-clear', 'Очистить выводы');
  clear.type = 'button';
  // Очищает черновик выводов после подтверждения.
  clear.addEventListener('click', () => {
    if (!note.value || !confirm('Очистить текст выводов? Изменение сохранится только после нажатия «Сохранить выводы».')) return;
    note.value = ''; syncNoteDraft(); note.focus();
  });
  // Сохраняет выводы статьи и обновляет состояние черновика.
  noteForm.addEventListener('submit', (event) => {
    event.preventDefault();
    getRecordDraft(paper.id);
    if (!papers.some(p => p.id === paper.id)) { recordMessage(noteStatus, 'Статья больше не найдена.', true); return; }
    if (!updatePaper(paper.id, { conclusions: note.value.trim() })) {
      recordMessage(noteStatus, STORAGE_ERROR, true);
      return;
    }
    note.value = papers.find((p) => p.id === paper.id).conclusions;
    getRecordDraft(paper.id);
    recordMessage(noteStatus, 'Выводы сохранены.');
    updateRecordsView();
  });
  const noteActions = dashboardElement('div', 'note-actions');
  noteActions.append(save, clear);
  noteForm.append(noteHeading, noteLabel, noteStatus, noteActions);

  const quoteForm = document.createElement('form');
  quoteForm.className = 'quote-form';
  quoteForm.noValidate = true;
  const heading = document.createElement('h4');
  heading.textContent = 'Добавить цитату';
  const quoteLabel = document.createElement('label');
  quoteLabel.className = 'field';
  quoteLabel.textContent = 'Текст цитаты';
  const quoteText = document.createElement('textarea');
  quoteText.name = 'quote-text';
  quoteText.value = draft.quoteText;
  quoteText.rows = 3;
  quoteLabel.append(quoteText);
  const pageLabel = document.createElement('label');
  pageLabel.className = 'field';
  pageLabel.textContent = 'Номер страницы';
  const page = document.createElement('input');
  page.name = 'quote-page';
  page.type = 'text';
  page.inputMode = 'numeric';
  page.placeholder = 'Например, 12';
  page.value = draft.quotePage;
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
    // Обновляет черновик цитаты при вводе текста или номера страницы.
    field.addEventListener('input', () => {
      getRecordDraft(paper.id);
      field.removeAttribute('aria-invalid');
      recordMessage(quoteStatus, workspaceOpen && detailPaperId === paper.id && (quoteText.value || page.value) ? 'Есть несохранённая цитата.' : '');
    });
  }
  // Проверяет текст и страницу, затем сохраняет цитату.
  quoteForm.addEventListener('submit', (event) => {
    event.preventDefault();
    getRecordDraft(paper.id);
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
    if (!current) { recordMessage(quoteStatus, 'Статья больше не найдена.', true); return; }
    if (!updatePaper(paper.id, { quotes: [...current.quotes, quote] })) {
      recordMessage(quoteStatus, STORAGE_ERROR, true);
      return;
    }
    quotes.append(renderQuote(quote, paper, quotes, quoteStatus));
    quoteForm.reset();
    getRecordDraft(paper.id);
    recordMessage(quoteStatus, 'Цитата сохранена.');
    updateRecordsView();
    quoteText.focus();
  });
  quoteForm.append(heading, quoteLabel, pageLabel, add, quoteStatus);
  const quotePanel = dashboardElement('section', 'quotes-panel');
  const quoteHeading = dashboardElement('h2', 'workspace-section-title', 'Цитаты');
  quoteHeading.id = `quotes-heading-${paper.id}`;
  quotePanel.setAttribute('aria-labelledby', quoteHeading.id);
  const quoteEmpty = dashboardElement('p', 'record-help quote-empty', 'Пока нет цитат. Добавьте первую цитату с номером страницы.');
  quoteEmpty.hidden = paper.quotes.length > 0;
  quotePanel.append(quoteHeading, quoteForm, quotes, quoteEmpty);
  content.append(noteForm, quotePanel);
  details.append(summary, content);
  notesComponents.set(paper.id, {
    root: details, content, noteForm, note, noteStatus, quoteForm, quoteText, page, quoteStatus, quotes, quoteEmpty,
  });
  return details;
}

// Создаёт идентификатор на основе времени и случайной части.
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

// Проверяет формат DOI после удаления префикса.
function isValidDoi(doi) {
  return /^10\.\d+\/\S+$/.test(doi);
}

// Строит адрес статьи по сохранённому DOI.
function doiLink(doi) {
  return 'https://doi.org/' + encodeURIComponent(doi).replace(/%2F/gi, '/');
}

// Дата — ДД.ММ.ГГГГ по местному времени
function formatDate(timestamp) {
  const d = new Date(timestamp);
  // Дополняет день или месяц до двух цифр.
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

// Показывает общую ошибку записи или чтения библиотеки.
function showHint(text) {
  hint.textContent = text;
  if (!paperModal.open) { appMessage.textContent = text; appMessage.dataset.error = 'true'; }
}

// Очищает общую подсказку перед повторной отправкой формы.
function clearHint() {
  hint.textContent = storageReadFailed ? STORAGE_READ_ERROR : '';
}

// Создаёт список выбора статуса чтения для статьи.
function renderStatusSelect(paper) {
  const label = document.createElement('label');
  label.className = 'paper-status min-w-0 max-w-full';

  const text = document.createElement('span');
  text.textContent = 'Статус';

  const select = document.createElement('select');
  select.name = 'reading-status';
  select.className = 'min-w-[44px]! max-w-full';
  select.dataset.id = paper.id;
  Object.entries(STATUSES).forEach(([value, name]) => {
    select.add(new Option(name, value, false, value === paper.status));
  });

  label.append(text, select);
  return label;
}

// Создаёт кнопку удаления с доступным названием статьи.
function renderDeleteButton(paper) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'btn-delete';
  button.dataset.id = paper.id;
  button.textContent = 'Удалить';
  button.setAttribute('aria-label', `Удалить статью «${paper.title}»`);
  return button;
}

// Создаёт библиографический блок карточки или рабочей области.
function renderBibliography(paper, workspace = false) {
  const bibliography = document.createElement('div');
  bibliography.className = 'paper-bibliography min-w-0';
  const title = document.createElement(workspace ? 'h1' : 'h3');
  title.className = 'paper-title mx-0 mt-0 mb-1.5 scroll-mt-[144px] sm:scroll-mt-[116px] text-[length:var(--text-title-medium)] leading-[1.4] [overflow-wrap:anywhere]';
  title.textContent = paper.title;
  if (workspace) { title.id = 'workspace-title'; title.setAttribute('tabindex', '-1'); }

  const doi = document.createElement('p');
  doi.className = 'paper-doi m-0 text-[.9rem] text-on-surface-variant [overflow-wrap:anywhere]';
  if (paper.doi) {
    const link = document.createElement('a');
    link.className = 'inline-flex min-h-[44px] max-w-full items-center text-primary [overflow-wrap:anywhere] focus-visible:outline-primary!';
    link.href = doiLink(paper.doi);
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = paper.doi;
    doi.append('DOI: ', link);
  } else {
    doi.textContent = 'DOI не указан';
  }

  const metadata = document.createElement('div');
  metadata.className = 'paper-metadata mt-1.5 grid min-w-0 gap-1 empty:hidden';
  for (const [name, label] of [['authors', 'Авторы'], ['year', 'Год публикации'], ['journal', 'Журнал'], ['category', 'Категория']]) {
    if (paper[name] === '' || paper[name] === null) continue;
    const line = document.createElement('p');
    line.className = `paper-meta paper-meta-${name} m-0 text-[.9rem] text-on-surface-variant [overflow-wrap:anywhere]`;
    line.textContent = `${label}: ${paper[name]}`;
    metadata.append(line);
  }
  if (paper.keywords.length) {
    const words = document.createElement('ul');
    words.className = 'keyword-list m-0 flex list-none flex-wrap gap-1.5 p-0';
    words.setAttribute('aria-label', 'Ключевые слова');
    for (const word of paper.keywords) {
      const tag = document.createElement('li');
      tag.className = 'keyword-tag max-w-full rounded-material-sm border border-solid border-outline-variant bg-secondary-container px-2 py-[3px] text-[.85rem] text-on-secondary-container [overflow-wrap:anywhere]';
      tag.textContent = word;
      words.append(tag);
    }
    metadata.append(words);
  }
  bibliography.append(title, doi, metadata);
  return bibliography;
}

// Создаёт карточку статьи и связывает её с действиями библиотеки.
function renderPaper(paper) {
  const item = document.createElement('li');
  item.className = 'paper min-w-0 rounded-material-md border border-solid border-outline-variant bg-surface-container-low text-on-surface shadow-elevation-1 border-l-[5px] border-l-on-secondary-container px-4 py-3.5 data-[status=reading]:border-l-on-reading-container data-[status=done]:border-l-on-tertiary-container data-[navigation-target=true]:outline-2 data-[navigation-target=true]:outline-offset-2 data-[navigation-target=true]:outline-primary';
  item.dataset.id = paper.id;
  item.dataset.status = paper.status;

  const date = document.createElement('p');
  date.className = 'paper-date m-0 text-[.9rem] text-on-surface-variant [overflow-wrap:anywhere]';
  date.textContent = `Добавлена ${formatDate(paper.addedAt)}`;

  const footer = document.createElement('div');
  footer.className = 'paper-footer mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2';
  const actions = document.createElement('div');
  actions.className = 'paper-actions flex flex-wrap items-center gap-1.5';
  const open = dashboardElement('button', 'btn btn-secondary open-paper', 'Открыть статью');
  open.type = 'button';
  open.setAttribute('aria-controls', 'library-detail-panel');
  open.addEventListener('click', () => openPaperWorkspace(paper.id, 'details', open));
  const edit = document.createElement('button');
  edit.className = 'btn btn-secondary';
  edit.type = 'button';
  edit.textContent = 'Редактировать';
  edit.setAttribute('aria-expanded', 'false');
  edit.setAttribute('aria-controls', 'paper-modal');
  edit.setAttribute('aria-haspopup', 'dialog');
  edit.addEventListener('click', () => openEditor(paper.id, item, edit));
  actions.append(renderStatusSelect(paper), open, edit, renderDeleteButton(paper));
  footer.append(date, actions);

  const message = document.createElement('p');
  message.className = 'record-status paper-message';
  message.setAttribute('role', 'status');
  const overview = dashboardElement('div', 'paper-overview');
  overview.append(renderBibliography(paper), footer, message);
  item.append(overview, renderNotes(paper));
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

// Первоначально выводит карточки и обновляет представления библиотеки.
function render() {
  list.replaceChildren(...papers.map(renderPaper));
  empty.hidden = papers.length > 0;
  renderCounter();
  updateRecordsView();
}

// Проверяет форму перед добавлением или обновлением статьи.
form.addEventListener('submit', (event) => {
  event.preventDefault();
  clearHint();
  const id = editor?.id ?? null;
  const result = readBibliography(id);
  if (result.errors) showFieldErrors(result.errors);
  else clearFieldErrors();
  if (storageReadFailed) { showHint(STORAGE_READ_ERROR); return; }
  if (result.errors) return;
  const session = modalSession;
  let savedId;
  if (id) {
    const current = papers.find(p => p.id === id);
    if (!current) { showHint('Статья больше не найдена. Закройте окно и обновите библиотеку.'); return; }
    const status = formStatus.value === editor.initialStatus ? current.status : formStatus.value;
    if (!updatePaper(id, { ...result.values, status })) { showHint(STORAGE_ERROR); return; }
    const item = paperCard(id);
    const saved = papers.find(p => p.id === id);
    setWorkspaceBibliography(item, saved, workspaceOpen && detailPaperId === id);
    item.querySelector('select').value = saved.status;
    item.dataset.status = saved.status;
    item.querySelector('.btn-delete[data-id]').setAttribute('aria-label', `Удалить статью «${saved.title}»`);
    getNotesComponent(id).quotes.setAttribute('aria-label', `Цитаты статьи «${saved.title}»`);
    recordMessage(item.querySelector('.paper-message'), 'Изменения сохранены');
    savedId = id;
  } else {
    const paper = { ...result.values, id: newId(), addedAt: Date.now(), status: formStatus.value, conclusions: '', quotes: [] };
    if (!savePapers([paper, ...papers])) { showHint(STORAGE_ERROR); return; }
    list.prepend(renderPaper(paper));
    savedId = paper.id;
  }
  renderCounter(); updateRecordsView();
  finishPaperModal(false);
  appMessage.dataset.error = 'false';
  appMessage.textContent = paperCard(savedId).hidden
    ? 'Статья сохранена, но скрыта текущими условиями поиска и фильтров.'
    : id ? 'Изменения статьи сохранены.' : 'Статья добавлена.';
  focusModalReturn(session, savedId);
});

// Смена статуса также пересчитывает выдачу при активном фильтре.
function changePaperStatus(event) {
  const select = event.target.closest('select[data-id]');
  if (!select) return;
  const paper = papers.find((p) => p.id === select.dataset.id);
  if (!paper || !STATUSES[select.value]) return;

  if (!updatePaper(paper.id, { status: select.value })) {
    select.value = paper.status;
    showHint(STORAGE_ERROR);
    recordMessage(paperCard(paper.id).querySelector('.paper-message'), STORAGE_ERROR, true);
    const entry = readingEntries.get(paper.id);
    if (entry) recordMessage(entry.message, STORAGE_ERROR, true);
    return;
  }
  const item = paperCard(paper.id);
  item.querySelector('select').value = select.value;
  item.dataset.status = select.value;
  recordMessage(item.querySelector('.paper-message'), 'Статус сохранён.');
  const entry = readingEntries.get(paper.id);
  if (entry) recordMessage(entry.message, 'Статус сохранён.');
  renderCounter();
  updateRecordsView();
  if (item.hidden && !workspaceOpen && !select.closest('.reading-item')) librarySearch.focus();
}
list.addEventListener('change', changePaperStatus);
detailContent.addEventListener('change', changePaperStatus);

// Удаление: спрашиваем подтверждение, потом убираем из списка и localStorage
function deletePaper(event) {
  const button = event.target.closest('.btn-delete[data-id]');
  if (!button) return;
  const index = papers.findIndex((p) => p.id === button.dataset.id);
  if (index === -1) return;
  const paper = papers[index];
  const returnToReading = workspaceOpen && detailPaperId === paper.id && workspaceReturn?.section === 'reading';
  const visibleIds = libraryOrder.filter(id => libraryMatches.has(id));
  const visibleIndex = visibleIds.indexOf(paper.id);
  const question = hasRecords(paper)
    ? `Удалить статью «${paper.title}» вместе с выводами и цитатами?`
    : `Удалить статью «${paper.title}»?`;
  if (!confirm(question)) return;
  if (editor && editor.id === paper.id && !mayDiscardEditor()) return;

  if (!savePapers(papers.filter((p) => p.id !== paper.id))) {
    showHint(STORAGE_ERROR);
    recordMessage(button.closest('.paper').querySelector('.paper-message'), STORAGE_ERROR, true);
    return;
  }
  if (editor && editor.id === paper.id) closeEditor(false);
  releaseNotesComponent(paper.id);
  button.closest('.paper').remove();
  renderCounter();
  updateRecordsView();

  if (returnToReading) {
    navigateToSection('reading');
    return;
  }

  // фокус — на следующую статью, а если статей нет — на поле названия
  const visible = libraryOrder.map(paperCard).filter(item => !item.hidden);
  const next = visible[Math.max(0, visibleIndex)] || visible[visible.length - 1];
  const searchActive = conditionInputs.some((input) => input.value !== defaultConditionValue(input));
  if (next && libraryMode === 'table') {
    // Скрытая CSS-проекция не получает фокус: действия доступны в общей панели.
    openPaperDetails(next.dataset.id);
    next.querySelector('.btn-delete[data-id]').focus();
  } else (next ? next.querySelector('.btn-delete[data-id]') : searchActive ? librarySearch : addPaperShortcut).focus();
}
list.addEventListener('click', deletePaper);
detailContent.addEventListener('click', deletePaper);

// Обновляет только показанную ошибку изменённого поля.
for (const [name, field] of Object.entries(checkedFields)) {
  field.addEventListener(name === 'status' ? 'change' : 'input', () => {
    if (!field.hasAttribute('aria-invalid')) return;
    const { errors } = readBibliography(editor?.id ?? null);
    const message = errors?.[name] ?? '';
    if (fieldMessages[name].textContent !== message) setFieldError(name, message);
  });
}

[librarySearch, recordSearch].forEach((input) => {
  input.addEventListener('input', () => changeCondition(input, input.value));
});

// Очищает строку поиска по библиотеке и возвращает в неё фокус.
clearLibrarySearch.addEventListener('click', () => {
  if (changeCondition(librarySearch, '')) librarySearch.focus();
});

[statusFilter, yearFilter, categoryFilter, sortSelect].forEach((input) => {
  input.addEventListener('change', () => changeCondition(input, input.value));
});

// Сбрасывает поиск, фильтры и сортировку библиотеки.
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

// Выгружает сохранённые выводы и цитаты библиотеки в текстовый файл.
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
document.getElementById('nav-reading').addEventListener('click', () => navigateToSection('reading'));
cardsToggle.addEventListener('click', () => setLibraryMode('cards'));
tableToggle.addEventListener('click', () => setLibraryMode('table'));
dashboardNav.addEventListener('click', () => navigateToSection('dashboard'));
addPaperShortcut.addEventListener('click', focusAddPaperForm);
document.getElementById('paper-modal-close').addEventListener('click', requestModalClose);
document.getElementById('paper-modal-cancel').addEventListener('click', requestModalClose);
// Обрабатывает закрытие формы клавишей Escape с проверкой черновика.
paperModal.addEventListener('cancel', event => { event.preventDefault(); requestModalClose(); });
// Только жест, начавшийся и завершившийся на фоне: перетаскивание из поля не закрывает окно.
let backdropPointer = false;
// Проверяет, что указатель находится на фоне за границами диалога.
function isModalBackdrop(event) {
  const rect = paperModal.getBoundingClientRect();
  return event.target === paperModal && (event.clientX < rect.left || event.clientX > rect.right
    || event.clientY < rect.top || event.clientY > rect.bottom);
}
// Запоминает, началось ли нажатие на фоне диалога.
paperModal.addEventListener('pointerdown', event => { backdropPointer = isModalBackdrop(event); });
// Закрывает форму, если нажатие началось и завершилось на фоне.
paperModal.addEventListener('click', event => {
  if (backdropPointer && isModalBackdrop(event)) requestModalClose();
  backdropPointer = false;
});
// Предупреждает о риске потерять черновики при уходе со страницы.
window.addEventListener('beforeunload', event => {
  if (hasUnsavedChanges()) { event.preventDefault(); event.returnValue = ''; }
});

render();
if (storageReadFailed) showHint(STORAGE_READ_ERROR);
