import { useEffect, useRef, useState } from 'react'
import PaperCard from './PaperCard'
import { Button } from './ui/button'
import { Card } from './ui/card'
import { Input } from './ui/input'
import { Label } from './ui/label'

const panel = 'min-w-0 gap-4 rounded-material-md bg-surface-container-low p-4 text-on-surface shadow-elevation-1'
const area = 'w-full resize-y rounded-lg border border-outline bg-surface p-3 focus:outline-primary'
const storageError = 'Не удалось сохранить записи. Проверьте хранилище браузера.'

// Показывает библиографию и две независимо сохраняемые формы записей.
export default function Workspace({ paper, draft, onChange, onSave, onBack, onEdit, onDelete, error }) {
  const [noteError, setNoteError] = useState(false)
  const [invalid, setInvalid] = useState('')
  const [message, setMessage] = useState('')
  const back = useRef(null)
  const note = useRef(null)
  const textField = useRef(null)
  const pageField = useRef(null)

  useEffect(() => {
    back.current.focus()
    back.current.scrollIntoView({ block: 'start' })
  }, [])

  // Обновляет черновик, не меняя сохранённые записи.
  function change(field, value) {
    if (field === 'conclusions') setNoteError(false)
    else {
      setInvalid('')
      setMessage('')
    }
    onChange({ ...draft, [field]: value })
  }

  // Очищает только содержимое поля до явного сохранения.
  function clearNote() {
    if (!draft.conclusions || !window.confirm('Очистить текст выводов? Изменение сохранится только после нажатия «Сохранить выводы».')) return
    change('conclusions', '')
    note.current.focus()
  }

  // Сохраняет выводы, оставляя незавершённую цитату в форме.
  function saveNote(e) {
    e.preventDefault()
    const conclusions = draft.conclusions.trim()
    const saved = onSave({ conclusions })
    setNoteError(!saved)
    if (saved) onChange({ ...draft, conclusions }, { ...paper, conclusions })
  }

  // Проверяет цитату и добавляет её к сохранённым записям.
  function addQuote(e) {
    e.preventDefault()
    const text = draft.text.trim()
    const value = draft.page.trim()
    const page = Number(value)
    if (!text) {
      setInvalid('text')
      textField.current.focus()
    } else if (!/^\d+$/.test(value) || !Number.isSafeInteger(page) || page < 1) {
      setInvalid('page')
      pageField.current.focus()
    } else if (onSave({ quotes: [...paper.quotes, { id: crypto.randomUUID(), text, page }] })) {
      onChange({ ...draft, text: '', page: '' })
      setMessage('Цитата сохранена.')
      textField.current.focus()
    } else setMessage(storageError)
  }

  // Возвращает фокус к соседней цитате или к полю ввода.
  function removeQuote(id, button) {
    const row = button.closest('li')
    const neighbor = row.nextElementSibling ?? row.previousElementSibling
    if (!onSave({ quotes: paper.quotes.filter(quote => quote.id !== id) })) {
      setMessage(storageError)
      return
    }
    setMessage('Цитата удалена.')
    const target = neighbor?.querySelector('button') ?? textField.current
    target.focus()
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      <Button ref={back} className="min-h-11 scroll-mt-40 justify-self-start" variant="outline" onClick={onBack}>← Назад в библиотеку</Button>
      <h1 className="text-title-large">Рабочее пространство статьи</h1>
      <PaperCard paper={paper} onEdit={onEdit} onDelete={onDelete} />
      {error && <p role="alert">{error}</p>}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <Card className={panel}>
          <form className="grid grid-cols-1 gap-3" onSubmit={saveNote}>
            <Label className="text-title-large" htmlFor="conclusions">Выводы</Label>
            <textarea id="conclusions" ref={note} rows={9} className={area} value={draft.conclusions}
              onChange={e => change('conclusions', e.target.value)} />
            <p role="status">{noteError ? storageError : draft.conclusions === paper.conclusions
              ? 'Все изменения выводов сохранены.' : 'Есть несохранённые изменения.'}</p>
            <div className="flex flex-wrap gap-2">
              <Button className="min-h-11" type="submit">Сохранить выводы</Button>
              <Button className="min-h-11" type="button" variant="outline" onClick={clearNote}>Очистить выводы</Button>
            </div>
          </form>
        </Card>
        <Card className={panel}>
          <h2 className="text-title-large">Цитаты</h2>
          <form className="grid grid-cols-1 gap-3" onSubmit={addQuote}>
            <Label htmlFor="quote">Текст цитаты</Label>
            <textarea id="quote" ref={textField} rows={4} className={area} value={draft.text}
              aria-invalid={invalid === 'text'} onChange={e => change('text', e.target.value)} />
            {invalid === 'text' && <p role="alert">Введите текст цитаты.</p>}
            <Label htmlFor="page">Номер страницы</Label>
            <Input className="min-h-11" id="page" inputMode="numeric" ref={pageField} value={draft.page}
              aria-invalid={invalid === 'page'} onChange={e => change('page', e.target.value)} />
            {invalid === 'page' && <p role="alert">Введите целый номер страницы больше нуля.</p>}
            <Button className="min-h-11 justify-self-start" type="submit">Добавить цитату</Button>
            <p role="status">{message || ((draft.text || draft.page) && 'Есть несохранённая цитата.')}</p>
          </form>
          {!paper.quotes.length && <p>Пока нет цитат.</p>}
          <ul>
            {paper.quotes.map(quote => (
              <li key={quote.id} className="border-t border-outline-variant py-3">
                <blockquote className="whitespace-pre-wrap wrap-anywhere">{quote.text}</blockquote>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span>Страница {quote.page}</span>
                  <Button className="min-h-11" variant="destructive" aria-label={'Удалить цитату со страницы ' + quote.page}
                    onClick={e => removeQuote(quote.id, e.currentTarget)}>Удалить цитату</Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  )
}
