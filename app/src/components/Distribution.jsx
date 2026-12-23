// Показывает распределение и полную таблицу, если диаграмма сокращена.
export default function Distribution({ rows, years = false }) {
  const dated = rows.filter(row => row.key !== null)
  const limited = years ? dated.length > 12 : rows.length > 8
  const shown = years
    ? [...dated.slice(-12), ...rows.filter(row => row.key === null)]
    : rows.slice(0, 8)
  if (!years && limited) shown.push({
    key: 'other', label: 'Другие (остальные категории)',
    count: rows.slice(8).reduce((sum, row) => sum + row.count, 0),
  })
  const max = Math.max(...shown.map(row => row.count))
  return (
    <>
      {limited && <p>{years ? 'На диаграмме — последние 12 годов.' : 'Восемь крупнейших групп и сумма остальных.'}</p>}
      {shown.map(({ key, label, count }) => (
        <div key={key ?? 'missing'}>
          <div className="flex justify-between gap-2"><span>{label}</span><strong>{count}</strong></div>
          <div className="mt-1 rounded-full bg-outline-variant">
            <div className="h-1.5 rounded-full bg-primary" style={{ width: count / max * 100 + '%' }} />
          </div>
        </div>
      ))}
      <details>
        <summary className="min-h-11 cursor-pointer py-3 text-primary">{years ? 'Публикации по всем годам' : 'Публикации по всем категориям'}</summary>
        <table className="w-full table-fixed text-left">
          <thead><tr><th>{years ? 'Год' : 'Категория'}</th><th className="w-16">Статей</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.key ?? 'missing'}><td>{row.label}</td><td>{row.count}</td></tr>)}</tbody>
        </table>
      </details>
    </>
  )
}
