import { useState } from 'react'

const emptyFields = { title: '', authors: '', year: '' }

const paperFields = [
  { name: 'title', label: 'Название статьи', type: 'text' },
  { name: 'authors', label: 'Авторы', type: 'text' },
  { name: 'year', label: 'Год публикации', type: 'number' },
]

export default function PaperForm({ onAdd }) {
  const [fields, setFields] = useState(emptyFields)
  const [errors, setErrors] = useState({})

  function handleChange(event) {
    const { name, value } = event.target
    setFields((previousFields) => ({ ...previousFields, [name]: value }))
    setErrors((previousErrors) => ({ ...previousErrors, [name]: undefined }))
  }

  function handleSubmit(event) {
    event.preventDefault()

    const title = fields.title.trim()
    const authors = fields.authors.trim()
    const year = Number(fields.year)
    const nextErrors = {}

    if (!title) nextErrors.title = 'Введите название статьи.'
    if (!authors) nextErrors.authors = 'Введите имена авторов.'
    if (!Number.isInteger(year) || year <= 0) {
      nextErrors.year = 'Введите целый год больше нуля.'
    }

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    onAdd({ title, authors, year })
    setFields(emptyFields)
  }

  return (
    <form
      aria-labelledby="paper-form-heading"
      className="mb-6 grid gap-4 rounded-material-md border border-outline-variant bg-surface-container-low p-4 shadow-elevation-1 sm:p-6"
      noValidate
      onSubmit={handleSubmit}
    >
      <h2 id="paper-form-heading" className="text-title-large">Добавить статью</h2>
      {paperFields.map(({ name, label, type }) => {
        const inputId = `paper-${name}`
        const error = errors[name]

        return (
          <div key={name} className="grid gap-2">
            <label htmlFor={inputId} className="text-body-medium font-medium">{label}</label>
            <input
              id={inputId}
              name={name}
              type={type}
              value={fields[name]}
              onChange={handleChange}
              required
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${inputId}-error` : undefined}
              className="min-h-11 w-full min-w-0 rounded-material-sm border border-outline-variant bg-surface px-3 text-on-surface focus-visible:outline-2 focus-visible:outline-primary aria-invalid:border-primary"
            />
            {error && (
              <p id={`${inputId}-error`} className="text-body-medium text-primary" role="alert">
                {error}
              </p>
            )}
          </div>
        )
      })}
      <button
        type="submit"
        className="min-h-11 cursor-pointer justify-self-start rounded-material-sm bg-primary px-4 font-medium text-surface"
      >
        Добавить статью
      </button>
    </form>
  )
}
