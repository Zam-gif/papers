import { statuses } from './papers'

export const defaults = { search: '', records: '', status: '', year: '', category: '', sort: 'added-desc' }
const sorts = [
  ['added-desc', 'Дата добавления: новые первыми'],
  ['added-asc', 'Дата добавления: старые первыми'],
  ['title-asc', 'Название: А–Я / A–Z'],
  ['title-desc', 'Название: Я–А / Z–A'],
  ['year-desc', 'Год публикации: от новых к старым'],
  ['year-asc', 'Год публикации: от старых к новым'],
]

// Объединяет категории независимо от регистра и пробелов по краям.
export function categoryKey(value) {
  return value?.trim() ? 'category:' + value.trim().toLocaleLowerCase('ru') : 'missing'
}

// Строит списки по всей библиотеке, сохраняя выбор после удаления последнего совпадения.
export function filterOptions(papers, filters) {
  const years = new Set()
  const categories = new Map()
  for (const paper of papers) {
    if (paper.year) years.add(String(paper.year))
    const key = categoryKey(paper.category)
    if (key !== 'missing' && !categories.has(key)) categories.set(key, paper.category.trim())
  }
  if (filters.year && filters.year !== 'missing') years.add(filters.year)
  if (filters.category.startsWith('category:') && !categories.has(filters.category)) {
    categories.set(filters.category, filters.category.slice('category:'.length))
  }
  return [
    ['status', 'Статус чтения', [['', 'Все статусы'], ...Object.entries(statuses)]],
    ['year', 'Год публикации', [['', 'Все годы'], ['missing', 'Год не указан'],
      ...[...years].sort().reverse().map(year => [year, year])]],
    ['category', 'Категория исследования', [['', 'Все категории'], ['missing', 'Без категории'],
      ...[...categories].sort((first, second) => first[0].localeCompare(second[0], 'ru'))]],
    ['sort', 'Сортировка', sorts],
  ]
}

// Сравнивает публикации, оставляя пропущенные годы в конце при любом направлении.
function comparePapers(first, second, field, direction) {
  const newest = second.addedAt - first.addedAt
  let difference = -newest
  if (field === 'title') difference = first.title.localeCompare(second.title, 'ru', { sensitivity: 'base' })
  if (field === 'year') {
    if (!first.year || !second.year) return (second.year || 0) - (first.year || 0) || newest
    difference = first.year - second.year
  }
  return difference * direction || newest
}

// Применяет оба запроса и все фильтры, сортируя только полученную копию.
export function selectPapers(papers, filters) {
  const search = filters.search.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').toLocaleLowerCase('ru')
  const records = filters.records.trim().toLocaleLowerCase('ru')
  const [field, order] = filters.sort.split('-')
  return papers.filter(paper => {
    if (filters.status && filters.status !== paper.status) return false
    if (filters.year && filters.year !== String(paper.year ?? 'missing')) return false
    if (filters.category && filters.category !== categoryKey(paper.category)) return false
    if (search && ![paper.title, paper.doi, paper.authors, paper.journal, ...paper.keywords ?? []]
      .some(value => value?.toLocaleLowerCase('ru').includes(search))) return false
    return !records || paper.conclusions?.toLocaleLowerCase('ru').includes(records) ||
      paper.quotes?.some(quote => quote.text.toLocaleLowerCase('ru').includes(records))
  }).sort((first, second) => comparePapers(first, second, field, order === 'asc' ? 1 : -1))
}
