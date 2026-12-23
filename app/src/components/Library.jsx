import Workspace from './Workspace'
import { downloadRecords, hasRecords } from '../lib/records'
import { useEffect, useRef, useState } from 'react'
import { LayoutGrid, Table2 } from 'lucide-react'
import { defaults, selectPapers } from '../lib/library'
import LibraryTools from './LibraryTools'
import PaperTable from './PaperTable'
import { Button } from './ui/button'
import { statuses } from '../lib/papers'
import PaperCard from './PaperCard'
import { Card } from './ui/card'

// Считает все публикации и показывает отобранные статьи в выбранном виде.
export default function Library({ active, onOpen, onSave, papers, onEdit, onDelete }) {
  const [filters, setFilters] = useState(defaults)
  const [table, setTable] = useState(false)
  const [error, setError] = useState('')
  const [drafts, setDrafts] = useState(new Map())
  const opener = useRef(null)
  const available = papers.some(hasRecords)

  // Предупреждает при перезагрузке, пока есть несохранённые записи.
  useEffect(() => {
    if (!drafts.size) return
    const warn = event => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [drafts.size])

  // Хранит только отличия от сохранённой статьи.
  function changeDraft(draft, saved = active) {
    const next = new Map(drafts)
    if (draft.conclusions !== saved.conclusions || draft.text || draft.page) next.set(active.id, draft)
    else next.delete(active.id)
    setDrafts(next)
  }

  // Запоминает кнопку, с которой открыли статью.
  function openPaper(id, button) {
    opener.current = button
    onOpen(id)
  }

  // Возвращает фокус к статье или поиску, если статья скрылась.
  function goBack() {
    onOpen(null)
    requestAnimationFrame(() => {
      const target = opener.current?.isConnected ? opener.current : document.getElementById('library-search')
      target.focus()
      target.scrollIntoView({ block: 'center' })
    })
  }

  const visible = selectPapers(papers, filters)

  // Запрашивает подтверждение с учётом сохранённых записей.
  function confirmDelete(paper) {
    const extra = paper.conclusions || paper.quotes?.length ? ' вместе с выводами и цитатами' : ''
    if (!window.confirm(`Удалить статью «${paper.title}»${extra}?`)) return
    if (!onDelete(paper)) {
      setError('Не удалось удалить статью. Проверьте хранилище браузера.')
      return
    }
    const next = new Map(drafts)
    next.delete(paper.id)
    setDrafts(next)
    setError('')
    if (active) return goBack()
    document.getElementById('library-search').focus()
  }

  const counts = Object.entries(statuses).map(([key, label]) =>
    `${label}: ${papers.filter(paper => paper.status === key).length}`)
  if (active) return <Workspace key={active.id} paper={active} onBack={goBack}
    draft={drafts.get(active.id) ?? { conclusions: active.conclusions, text: '', page: '' }}
    onChange={changeDraft} onSave={onSave} onEdit={onEdit} onDelete={confirmDelete} error={error} />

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
      {table && visible.length > 0 && <PaperTable papers={visible} onEdit={onEdit} onDelete={confirmDelete} onOpen={openPaper} />}
      {!table && visible.map(paper => <PaperCard key={paper.id} paper={paper} onEdit={onEdit} onDelete={confirmDelete} onOpen={openPaper} />)}
      {!papers.length && <p className="text-on-surface-variant">Список пуст — добавьте первую статью.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button className="min-h-11" disabled={!available} onClick={() => {
          setError(downloadRecords(papers) ? '' : 'Не удалось скачать записи. Повторите попытку.')
        }}>Скачать записи</Button>
        <p className="text-sm text-on-surface-variant">{available ? 'Скачивание в формате TXT.' : 'Пока нет сохранённых записей.'}</p>
      </div>
    </div>
  )
}
