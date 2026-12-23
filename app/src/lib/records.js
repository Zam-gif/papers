// Проверяет наличие сохранённых записей для экспорта.
export function hasRecords(paper) {
  return Boolean(paper.conclusions.trim() || paper.quotes.length)
}

// Собирает один раздел TXT в прежнем формате.
function formatRecords(paper) {
  const lines = [paper.title, paper.doi ? 'DOI: ' + paper.doi : 'DOI не указан']
  if (paper.conclusions.trim()) lines.push('', 'Выводы:', paper.conclusions)
  if (paper.quotes.length) {
    lines.push('', 'Цитаты:')
    for (const quote of paper.quotes) lines.push('Страница ' + quote.page + ':', quote.text, '')
  }
  return lines.join('\n').trimEnd()
}

// Скачивает записи всей библиотеки в UTF-8 с маркером кодировки.
export function downloadRecords(papers) {
  let url
  try {
    const text = papers.filter(hasRecords).map(formatRecords).join('\n\n────────────────────\n\n')
    url = URL.createObjectURL(new Blob(['\uFEFF', text, '\n'], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'zametki-' + new Date().toLocaleDateString('ru-RU').replaceAll('.', '-') + '.txt'
    link.click()
    return true
  } catch {
    return false
  } finally {
    if (url) setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
