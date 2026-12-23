import { Card } from './ui/card'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { statuses } from '../lib/papers'
import { categoryKey } from '../lib/library'
import ReadingBoard from './ReadingBoard'
import Distribution from './Distribution'

const panel = 'min-w-0 gap-2 rounded-material-md border border-outline-variant bg-surface-container-low p-4 text-on-surface shadow-elevation-1 ring-0'
const colors = {
  toread: 'border-l-on-secondary-container stroke-on-secondary-container',
  reading: 'border-l-on-reading-container stroke-on-reading-container',
  done: 'border-l-on-tertiary-container stroke-on-tertiary-container',
}

// Считает публикации по годам или категориям, включая незаполненные поля.
function distribution(papers, years) {
  const rows = new Map()
  for (const paper of papers) {
    const key = years ? paper.year ?? null : categoryKey(paper.category)
    const label = years ? paper.year ?? 'Без года' : paper.category?.trim() || 'Без категории (не указана)'
    if (!rows.has(key)) rows.set(key, { key, label, count: 0 })
    rows.get(key).count++
  }
  return [...rows.values()].sort((first, second) => years
    ? (first.key ?? Infinity) - (second.key ?? Infinity)
    : second.count - first.count || first.label.localeCompare(second.label, 'ru'))
}

// Выводит общий прогресс и выбранный раздел независимо от фильтров библиотеки.
export default function Overview({ papers, reading, onOpen, onStatus }) {
  const total = papers.length
  const groups = Object.entries(statuses).map(([key, label]) => ({
    key, label, items: papers.filter(paper => paper.status === key),
  }))
  const done = groups.find(group => group.key === 'done').items.length
  const progress = total ? Math.round(done / total * 100) : 0
  const meter = (
    <Card className={panel}>
      <div className="flex justify-between gap-2">
        <h2 className="text-base font-semibold">Прогресс чтения</h2>
        <span>{progress}%</span>
      </div>
      <progress aria-label="Прогресс чтения" className="h-2 w-full accent-primary" value={progress} max={100} />
      <p>Прочитано {done} из {total} статей</p>
      {reading && <p>Всего статей: {total}. Показатели рассчитаны по всей сохранённой библиотеке.</p>}
    </Card>
  )
  if (reading) return (
    <div className="grid gap-4">
      {meter}
      {total ? <ReadingBoard groups={groups} onStatus={onStatus} onOpen={onOpen} />
        : <p>В библиотеке пока нет публикаций. Добавьте первую статью кнопкой в верхней панели.</p>}
    </div>
  )

  const categories = distribution(papers, false)
  const metrics = [
    ['Всего публикаций', total], ...groups.map(group => [group.label, group.items.length]),
    ['Научные категории', categories.filter(row => row.key !== 'missing').length],
    ['Сохранённые заметки', papers.filter(paper => paper.conclusions?.trim()).length],
    ['Сохранённые цитаты', papers.reduce((sum, paper) => sum + (paper.quotes?.length ?? 0), 0)],
    ['Прогресс чтения', progress + '%'],
  ]
  const charts = [
    ['Публикации по годам', distribution(papers, true), true],
    ['Категории исследований', categories, false],
  ]
  return (
    <div className="grid grid-cols-1 gap-4 wrap-anywhere">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {metrics.map(([label, value]) => (
          <Card key={label} className={panel}>
            <p className="text-on-surface-variant">{label}</p>
            <p className="mt-auto text-headline-small">{value}</p>
          </Card>
        ))}
      </div>
      {meter}
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className={panel}>
          <h2 className="text-base font-semibold">Статусы чтения</h2>
          {total ? <>
            <svg viewBox="0 0 160 160" className="mx-auto w-36" aria-hidden="true">
              {groups.map(({ key, items }, index) => (
                <circle key={key} cx="80" cy="80" r="56" fill="none" strokeWidth="20" pathLength={total}
                  className={colors[key]} transform="rotate(-90 80 80)" strokeDasharray={items.length + ' ' + total}
                  strokeDashoffset={-groups.slice(0, index).reduce((sum, group) => sum + group.items.length, 0)} />
              ))}
              <text x="80" y="88" textAnchor="middle" className="fill-on-surface text-2xl">{total}</text>
            </svg>
            {groups.map(({ key, label, items }) => (
              <p key={key} className={'flex justify-between border-l-4 pl-2 ' + colors[key]}>
                {label}<strong>{items.length} · {Math.round(items.length / total * 100)}%</strong>
              </p>
            ))}
          </> : <p>Пока нет публикаций.</p>}
        </Card>
        {charts.map(([title, rows, years]) => (
          <Card key={title} className={panel}>
            <h2 className="text-base font-semibold">{title}</h2>
            {total ? <Distribution rows={rows} years={years} /> : <p>Пока нет публикаций.</p>}
          </Card>
        ))}
      </div>
      <Card className={panel}>
        <h2 className="text-base font-semibold">Последние публикации</h2>
        <p>Пять последних добавленных источников.</p>
        {!total && <p>Пока нет публикаций. Добавьте первую статью.</p>}
        {papers.slice(0, 5).map(paper => (
          <article key={paper.id} className="flex flex-wrap items-center gap-3 border-t border-outline-variant py-4">
            <div className="min-w-0 flex-[1_1_280px] text-on-surface-variant">
              <h3 className="text-base font-semibold text-on-surface">{paper.title}</h3>
              {paper.authors && <p>{paper.authors}</p>}
              <p>{paper.year ?? 'Год не указан'} · {paper.journal || 'Журнал не указан'}</p>
              <p>Добавлено: {new Date(paper.addedAt).toLocaleDateString('ru-RU')}</p>
            </div>
            <Badge>{statuses[paper.status]}</Badge>
            <Button className="min-h-11 max-sm:w-full" variant="outline" onClick={() => onOpen(paper.id)}
              aria-label={'Показать в библиотеке: ' + paper.title}>Показать в библиотеке</Button>
          </article>
        ))}
      </Card>
    </div>
  )
}
