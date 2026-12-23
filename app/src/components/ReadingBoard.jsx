import { useState } from 'react'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { statuses } from '../lib/papers'

const fields = [['authors', 'Авторы'], ['year', 'Год'], ['journal', 'Журнал'], ['category', 'Категория']]

// Показывает все статьи по этапам чтения и сохраняет смену статуса.
export default function ReadingBoard({ groups, onStatus, onOpen }) {
  const [failedId, setFailedId] = useState(null)

  // После переноса карточки возвращает фокус к её списку статусов.
  function changeStatus(paper, status) {
    const saved = onStatus(paper, status)
    setFailedId(saved ? null : paper.id)
    if (saved) requestAnimationFrame(() => document.getElementById('stage-' + paper.id)?.focus())
  }

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      {groups.map(({ key, label, items }) => (
        <section key={key} className="min-w-0 space-y-3 rounded-material-md bg-surface-container-low p-4">
          <h2 className="flex justify-between font-semibold text-on-surface">{label}<span>{items.length}</span></h2>
          {!items.length && <p>Пока нет статей.</p>}
          {items.map(paper => (
            <Card key={paper.id} className="gap-2 p-4 wrap-anywhere shadow-elevation-1">
              <h3 className="text-base font-semibold">{paper.title}</h3>
              <div className="text-sm text-on-surface-variant">
                {fields.map(([name, title]) => paper[name] ? <p key={name}>{title}: {paper[name]}</p> : null)}
              </div>
              <select id={'stage-' + paper.id} aria-label={'Статус: ' + paper.title}
                className="min-h-11 w-full rounded-lg border border-outline-variant bg-surface px-2"
                value={paper.status} onChange={event => changeStatus(paper, event.target.value)}>
                {Object.entries(statuses).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
              </select>
              {failedId === paper.id && <p role="alert">Не удалось сохранить статус.</p>}
              <Button className="min-h-11" onClick={() => onOpen(paper.id)}>Открыть статью</Button>
            </Card>
          ))}
        </section>
      ))}
    </div>
  )
}
