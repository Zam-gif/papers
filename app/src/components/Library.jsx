import { useState } from 'react'
import { LayoutGrid, Table2 } from 'lucide-react'
import { defaults, selectPapers } from '../lib/library'
import LibraryTools from './LibraryTools'
import PaperTable from './PaperTable'
import { Button } from './ui/button'
import { statuses } from '../lib/papers'
import PaperCard from './PaperCard'
import { Card } from './ui/card'

// Считает все публикации и показывает отобранные статьи в выбранном виде.
export default function Library({ papers, onEdit, onDelete }) {
  const [filters, setFilters] = useState(defaults)
  const [table, setTable] = useState(false)
  const [error, setError] = useState('')
  const visible = selectPapers(papers, filters)

  // Запрашивает подтверждение с учётом сохранённых записей.
  function confirmDelete(paper) {
    const extra = paper.conclusions || paper.quotes?.length ? ' вместе с выводами и цитатами' : ''
    if (!window.confirm(`Удалить статью «${paper.title}»${extra}?`)) return
    if (!onDelete(paper)) {
      setError('Не удалось удалить статью. Проверьте хранилище браузера.')
      return
    }
    setError('')
    document.getElementById('library-search').focus()
  }

  const counts = Object.entries(statuses).map(([key, label]) =>
    `${label}: ${papers.filter(paper => paper.status === key).length}`)
  return (
    <div className="grid grid-cols-1 gap-4">
      <Card className="gap-2 rounded-material-md border border-outline-variant bg-surface-container-low p-4 text-on-surface shadow-elevation-1 ring-0">
        <h2 className="text-xs font-semibold tracking-wider text-on-surface-variant uppercase">Статистика библиотеки</h2>
        <p aria-live="polite">Всего: {papers.length} · {counts.join(' · ')}</p>
      </Card>
      <LibraryTools papers={papers} filters={filters} setFilters={setFilters} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-title-large">Публикации</h2>
        <div role="group" aria-label="Вид библиотеки" className="flex gap-2">
          <Button className="min-h-11" aria-pressed={!table} variant={table ? 'outline' : 'default'} onClick={() => setTable(false)}><LayoutGrid />Карточки</Button>
          <Button className="min-h-11" aria-pressed={table} variant={table ? 'default' : 'outline'} onClick={() => setTable(true)}><Table2 />Таблица</Button>
        </div>
      </div>
      <p role="status">Найдено статей: {visible.length} из {papers.length}</p>
      {error && <p role="alert">{error}</p>}
      {papers.length > 0 && !visible.length && <p>Статьи не найдены. Измените или сбросьте условия поиска и фильтры.</p>}
      {table && visible.length > 0 && <PaperTable papers={visible} onEdit={onEdit} onDelete={confirmDelete} />}
      {!table && visible.map(paper => <PaperCard key={paper.id} paper={paper} onEdit={onEdit} onDelete={confirmDelete} />)}
      {!papers.length && <p className="text-on-surface-variant">Список пуст — добавьте первую статью.</p>}
      {!papers.some(paper => paper.conclusions || paper.quotes?.length) &&
        <p className="text-sm text-on-surface-variant">Пока нет сохранённых записей.</p>}
    </div>
  )
}
