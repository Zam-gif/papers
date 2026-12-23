import { useState } from 'react'
import { readPaper, statuses } from '../lib/papers'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/label'
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from './ui/dialog'

const inputs = [
  ['title', 'Название статьи', 'Deep learning'],
  ['doi', 'DOI — можно вставить ссылку', '10.1038/nature14539'],
  ['authors', 'Авторы', 'Yann LeCun; Yoshua Bengio'],
  ['year', 'Год публикации', '2015'],
  ['journal', 'Журнал', 'Nature'],
  ['keywords', 'Ключевые слова — через запятую', 'нейросети, обучение'],
  ['category', 'Категория исследования', 'Искусственный интеллект'],
  ['status', 'Статус чтения'],
]

// Открывает общую форму добавления и редактирования.
export default function PaperForm({ paper, papers, onClose, onSave, opener }) {
  const [initial] = useState(() => ({
    ...Object.fromEntries(inputs.map(([name]) => [name, String(paper?.[name] ?? '')])),
    keywords: paper?.keywords?.join(', ') ?? '',
    status: paper?.status ?? 'toread',
  }))
  const [fields, setFields] = useState(initial)
  const [errors, setErrors] = useState({})

  // Запрашивает подтверждение только при изменённых полях.
  function requestClose() {
    const dirty = inputs.some(([name]) => fields[name] !== initial[name])
    if (!dirty || window.confirm('Отменить несохранённые изменения?')) onClose()
  }

  // Перепроверяет только уже показанное сообщение у изменённого поля.
  function handleChange(event) {
    const { name, value } = event.target
    const next = { ...fields, [name]: value }
    setFields(next)
    if (errors[name]) setErrors({ ...errors, [name]: readPaper(next, papers, paper?.id).errors[name] })
  }

  // При ошибке оставляет форму открытой и возвращает фокус в первое неверное поле.
  function handleSubmit(e) {
    e.preventDefault()
    const result = readPaper(fields, papers, paper?.id)
    setErrors(result.errors)
    const first = Object.keys(result.errors)[0]
    if (first) e.currentTarget.elements.namedItem(first).focus()
    else if (!onSave(result.values)) setErrors({ storage: 'Не удалось сохранить статью. Проверьте доступ и свободное место в хранилище браузера.' })
  }

  return (
    <Dialog open onOpenChange={open => { if (!open) requestClose() }}>
      <DialogContent showCloseButton={false} className="max-h-[92dvh] grid-cols-1 overflow-y-auto rounded-2xl bg-surface text-on-surface sm:max-w-2xl"
        onCloseAutoFocus={event => { event.preventDefault(); opener.focus() }}>
        <div className="pr-12">
          <DialogTitle className="text-title-large">{paper ? 'Редактировать статью' : 'Добавить статью'}</DialogTitle>
          <DialogDescription className="mt-2 text-on-surface-variant">Обязательно только название статьи.</DialogDescription>
        </div>
        <form noValidate onSubmit={handleSubmit} className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
          {inputs.map(([name, label, placeholder]) => {
            const error = errors[name]
            const props = {
              id: 'paper-' + name, name, value: fields[name], onChange: handleChange,
              'aria-invalid': Boolean(error), 'aria-describedby': error ? name + '-error' : undefined,
              className: 'min-h-11 w-full min-w-0 rounded-lg border border-on-surface-variant bg-surface px-3 text-base',
            }
            return (
              <div key={name} className={`grid min-w-0 gap-2 ${['title', 'keywords'].includes(name) ? 'sm:col-span-2' : ''}`}>
                <Label htmlFor={props.id}>{label}</Label>
                {name === 'status' ? (
                  <select {...props}>
                    {Object.entries(statuses).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
                  </select>
                ) : (
                  <Input {...props} required={name === 'title'} placeholder={placeholder}
                    inputMode={name === 'year' ? 'numeric' : name === 'doi' ? 'url' : 'text'} />
                )}
                {error && <p role="alert" className="wrap-anywhere text-destructive" id={name + '-error'}>{error}</p>}
              </div>
            )
          })}
          {errors.storage && <p role="alert" className="col-span-full text-destructive">{errors.storage}</p>}
          <div className="col-span-full flex flex-wrap justify-end gap-2">
            <Button className="min-h-11" type="submit">Сохранить</Button>
            <DialogClose asChild><Button className="min-h-11" type="button" variant="outline">Отмена</Button></DialogClose>
          </div>
        </form>
        <DialogClose asChild>
          <Button className="absolute top-2 right-2 size-11 text-xl" variant="ghost" aria-label="Закрыть окно">×</Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  )
}

