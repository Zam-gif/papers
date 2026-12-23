import { defaults, filterOptions } from '../lib/library'
import { Card } from './ui/card'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/label'

// Управляет поиском и отбором независимо от вида публикаций.
export default function LibraryTools({ papers, filters, setFilters }) {
  // Обновляет условие по имени поля.
  function change(event) {
    setFilters({ ...filters, [event.target.name]: event.target.value })
  }

  // Возвращает фокус в строку поиска после очистки.
  function reset(next) {
    setFilters(next)
    document.getElementById('library-search').focus()
  }

  return (
    <Card className="grid grid-cols-1 gap-4 rounded-material-md border border-outline-variant bg-surface-container-low p-4 text-on-surface shadow-elevation-1 ring-0">
      <h2 className="text-xs font-semibold tracking-wider text-on-surface-variant uppercase">Поиск и отбор</h2>
      <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-[1fr_auto_1fr]">
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="library-search">Поиск по библиотеке</Label>
          <Input id="library-search" type="search" name="search" value={filters.search} onChange={change}
            className="min-h-11 bg-surface" placeholder="Название, DOI, автор, журнал или ключевое слово" />
        </div>
        <Button className="min-h-11" variant="outline" aria-label="Очистить поиск по библиотеке"
          onClick={() => reset({ ...filters, search: '' })}>Очистить</Button>
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="record-search">Поиск по записям</Label>
          <Input id="record-search" type="search" name="records" value={filters.records} onChange={change}
            className="min-h-11 bg-surface" placeholder="Слово из вывода или цитаты" />
        </div>
      </div>
      <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1.4fr_1.8fr]">
        {filterOptions(papers, filters).map(([name, label, options]) => (
          <div key={name} className="grid min-w-0 gap-2">
            <Label htmlFor={'library-' + name}>{label}</Label>
            <select id={'library-' + name} name={name} value={filters[name]} onChange={change}
              className="min-h-11 w-full min-w-0 rounded-lg border border-outline-variant bg-surface px-2 text-sm">
              {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
            </select>
          </div>
        ))}
      </div>
      <Button variant="outline" className="min-h-11 sm:justify-self-end" onClick={() => reset(defaults)}>Сбросить фильтры и поиск</Button>
    </Card>
  )
}
