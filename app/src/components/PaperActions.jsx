import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { statuses } from '../lib/papers'

const colors = {
  toread: 'bg-secondary-container text-on-secondary-container',
  reading: 'bg-reading-container text-on-reading-container',
  done: 'bg-tertiary-container text-on-tertiary-container',
}

// Показывает статус и общие действия в карточке или строке таблицы.
export default function PaperActions({ paper, onOpen, onEdit, onDelete, table }) {
  const badge = <Badge className={colors[paper.status]}>{statuses[paper.status]}</Badge>
  const actions = (
    <div className="flex flex-wrap gap-2">
      {onOpen && <Button className="min-h-11" onClick={event => onOpen(paper.id, event.currentTarget)}>Открыть статью</Button>}
      <Button className="min-h-11" variant="outline" aria-haspopup="dialog"
        onClick={event => onEdit(paper, event.currentTarget)}>Редактировать</Button>
      <Button className="min-h-11" variant="destructive" onClick={() => onDelete(paper)}>Удалить</Button>
    </div>
  )
  return table ? (
    <>
      <td className="block p-2 xl:table-cell"><span className="mr-2 inline-block w-24 font-semibold xl:hidden">Статус</span>{badge}</td>
      <td className="block p-2 xl:table-cell">{actions}</td>
    </>
  ) : <>{badge}{actions}</>
}
