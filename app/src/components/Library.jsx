import { statuses } from '../lib/papers'
import PaperCard from './PaperCard'
import { Card } from './ui/card'

// Считает публикации по статусам и выводит карточки от новых к старым.
export default function Library({ papers, onEdit }) {
  const counts = Object.entries(statuses).map(([key, label]) =>
    `${label}: ${papers.filter(paper => paper.status === key).length}`)
  return (
    <div className="grid grid-cols-1 gap-4">
      <Card className="gap-2 rounded-material-md border border-outline-variant bg-surface-container-low p-4 text-on-surface shadow-elevation-1 ring-0">
        <h2 className="text-xs font-semibold tracking-wider text-on-surface-variant uppercase">Статистика библиотеки</h2>
        <p aria-live="polite">Всего: {papers.length} · {counts.join(' · ')}</p>
      </Card>
      <h2 className="text-title-large">Публикации</h2>
      {papers.map(paper => <PaperCard key={paper.id} paper={paper} onEdit={onEdit} />)}
      {!papers.length && <p className="text-on-surface-variant">Список пуст — добавьте первую статью.</p>}
      {!papers.some(paper => paper.conclusions || paper.quotes?.length) &&
        <p className="text-sm text-on-surface-variant">Пока нет сохранённых записей.</p>}
    </div>
  )
}
