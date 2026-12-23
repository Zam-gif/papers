import { Card } from './ui/card'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { statuses } from '../lib/papers'

const colors = {
  toread: 'bg-secondary-container text-on-secondary-container',
  reading: 'bg-reading-container text-on-reading-container',
  done: 'bg-tertiary-container text-on-tertiary-container',
}
const metadata = [['authors', 'Авторы'], ['year', 'Год публикации'], ['journal', 'Журнал'], ['category', 'Категория']]

// Показывает библиографию, статус и дату добавления статьи.
export default function PaperCard({ paper, onEdit }) {
  const { title, doi, status, addedAt, keywords } = paper
  return (
    <Card data-status={status} className="min-w-0 gap-2 rounded-material-md border border-outline-variant border-l-[5px] border-l-on-secondary-container bg-surface-container-low p-4 text-on-surface shadow-elevation-1 ring-0 data-[status=reading]:border-l-on-reading-container data-[status=done]:border-l-on-tertiary-container">
      <h3 className="text-base font-semibold wrap-anywhere">{title}</h3>
      <div className="text-sm wrap-anywhere text-on-surface-variant">
        {doi ? <p>DOI: <a className="inline-flex min-h-11 max-w-full items-center text-primary underline" target="_blank" rel="noopener"
          href={'https://doi.org/' + encodeURIComponent(doi).replace(/%2F/gi, '/')}>{doi}</a></p> : 'DOI не указан'}
        {metadata.map(([name, label]) => paper[name] ? <p key={name}>{label}: {paper[name]}</p> : null)}
        {keywords?.length > 0 && <p>Ключевые слова: {keywords.join(', ')}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-sm text-on-surface-variant">Добавлена {new Date(addedAt).toLocaleDateString('ru-RU')}</span>
        <Badge className={colors[status]}>{statuses[status]}</Badge>
        <Button className="min-h-11" variant="outline" aria-haspopup="dialog" onClick={event => onEdit(paper, event.currentTarget)}>Редактировать</Button>
      </div>
    </Card>
  )
}
