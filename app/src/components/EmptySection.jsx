import { Card } from './ui/card'

const metrics = [
  'Всего публикаций', 'Прочитать', 'Читаю', 'Прочитано',
  'Научные категории', 'Сохранённые заметки', 'Сохранённые цитаты', 'Прогресс чтения',
]
const charts = ['Статусы чтения', 'Публикации по годам', 'Категории исследований']
const panel = 'gap-2 rounded-material-md border border-outline-variant bg-surface-container-low p-4 text-on-surface shadow-elevation-1 ring-0'

// Показывает подсказки и нулевые показатели пустой библиотеки.
export default function EmptySection({ id }) {
  return (
    <div className="grid gap-4 text-on-surface-variant">
      {id === 'dashboard' && (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {metrics.map((label) => (
            <Card key={label} className={panel}>
              <p className="text-on-surface-variant">{label}</p>
              <p className="mt-auto text-headline-small">{label === 'Прогресс чтения' ? '0%' : '0'}</p>
            </Card>
          ))}
        </div>
      )}
      <Card className={panel}>
        <div className="flex justify-between gap-2">
          <h2 className="text-base font-semibold">Прогресс чтения</h2>
          <span>0%</span>
        </div>
        <progress aria-label="Прогресс чтения" className="h-2 w-full accent-primary" value={0} max={100} />
        <p>Прочитано 0 из 0 статей</p>
        {id === 'reading' && <p>Показатели рассчитаны по всей сохранённой библиотеке.</p>}
      </Card>
      {id === 'reading' ? (
        <p>В библиотеке пока нет публикаций. Добавьте первую статью кнопкой в верхней панели.</p>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-3">
            {charts.map((title) => (
              <Card key={title} className={panel}>
                <h2 className="text-base font-semibold">{title}</h2>
                <p>Пока нет публикаций.</p>
              </Card>
            ))}
          </div>
          <Card className={panel}>
            <h2 className="text-base font-semibold">Последние публикации</h2>
            <p>Пять последних добавленных источников.</p>
            <p>Пока нет публикаций. Добавьте первую статью.</p>
          </Card>
        </>
      )}
    </div>
  )
}


