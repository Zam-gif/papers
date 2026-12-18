const readingStatuses = {
  toread: {
    label: 'Прочитать',
    colors: 'bg-secondary-container text-on-secondary-container',
  },
  reading: {
    label: 'Читаю',
    colors: 'bg-reading-container text-on-reading-container',
  },
  done: {
    label: 'Прочитано',
    colors: 'bg-tertiary-container text-on-tertiary-container',
  },
}

export default function PaperCard({ title, authors, year, status }) {
  const { label, colors } = readingStatuses[status]

  return (
    <article className="grid gap-2 rounded-material-md border border-outline-variant bg-surface-container-low p-4 shadow-elevation-1 sm:p-6">
      <h2 className="text-title-large wrap-anywhere">{title}</h2>
      <p className="text-body-medium text-on-surface-variant wrap-anywhere">{authors}</p>
      <div className="flex flex-wrap items-center gap-2">
        <time className="text-body-medium text-on-surface-variant" dateTime={String(year)}>
          {year}
        </time>
        <span className={`rounded-material-sm px-2 py-1 text-label-medium ${colors}`}>
          {label}
        </span>
      </div>
    </article>
  )
}
