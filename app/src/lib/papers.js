export const statuses = { toread: 'Прочитать', reading: 'Читаю', done: 'Прочитано' }

// Читает библиотеку без перезаписи исходных данных при ошибке.
export function loadPapers() {
  try {
    const stored = JSON.parse(localStorage.getItem('papers') ?? '[]')
    const ids = new Set()
    return stored.map((paper) => {
      const id = paper.id ?? crypto.randomUUID()
      if (!paper.title.trim() || typeof id !== 'string' || !id.trim() || ids.has(id) ||
          !Object.hasOwn(statuses, paper.status ?? 'toread') ||
          !['doi', 'authors', 'journal', 'category'].every(key => typeof (paper[key] ?? '') === 'string') ||
          !(paper.keywords ?? []).every(word => typeof word === 'string') ||
          !(paper.year == null || Number.isInteger(paper.year)) ||
          Number.isNaN(new Date(paper.addedAt ?? Date.now()).getTime())) {
        throw new Error('Повреждённая запись')
      }
      ids.add(id)
      return {
        conclusions: '', quotes: [], ...paper, id,
        status: paper.status ?? 'toread', addedAt: paper.addedAt ?? Date.now(),
      }
    }).sort((first, second) => second.addedAt - first.addedAt)
  } catch {
    return null
  }
}

// Убирает пустые и повторные ключевые слова, сохраняя первое написание.
function parseKeywords(text) {
  const words = new Map()
  for (const word of text.split(',').map(part => part.trim())) {
    const key = word.toLocaleLowerCase('ru')
    if (word && !words.has(key)) words.set(key, word)
  }
  return [...words.values()]
}

// Проверяет все поля в порядке формы и готовит значения для localStorage.
export function readPaper(fields, papers, currentId) {
  const values = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.trim()]))
  const errors = {}
  if (!values.title) errors.title = 'Введите название статьи'
  else if ([...values.title].length > 250) errors.title = 'Название статьи не должно превышать 250 символов'

  if (values.doi) {
    values.doi = values.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').trim()
    if (!/^10\.\d+\/\S+$/.test(values.doi)) {
      errors.doi = 'DOI начинается с 10. и содержит /, например 10.1038/nature14539'
    } else if (papers.some(paper => paper.id !== currentId && paper.doi?.toLowerCase() === values.doi.toLowerCase())) {
      errors.doi = 'Статья с таким DOI уже есть в списке'
    }
  }
  if ([...values.authors].length > 200) errors.authors = 'Поле „Авторы“ не должно превышать 200 символов'
  const currentYear = new Date().getFullYear()
  const year = values.year ? Number(values.year) : null
  if (year !== null && (Number.isNaN(year) || !/^\d{4}$/.test(values.year) || year < 1000 || year > currentYear)) {
    errors.year = `Введите год от 1000 до ${currentYear} или оставьте поле пустым`
  }
  if (!Object.hasOwn(statuses, values.status)) errors.status = 'Выберите статус чтения'
  return { errors, values: { ...values, year, keywords: parseKeywords(values.keywords) } }
}
