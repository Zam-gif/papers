import PaperActions from './PaperActions'

const columns = [
  ['title', 'Название'], ['authors', 'Авторы'], ['year', 'Год'],
  ['journal', 'Журнал'], ['category', 'Категория'],
]

// На узком экране переносит подписи столбцов к значениям каждой строки.
export default function PaperTable({ papers, onOpen, onEdit, onDelete }) {
  return (
    <table aria-label="Публикации" className="block w-full table-fixed text-left text-sm wrap-anywhere xl:table">
      <thead className="max-xl:sr-only">
        <tr className="bg-surface-container-low">
          {columns.map(([name, label]) => <th className="p-2" scope="col" key={name}>{label}</th>)}
          <th className="w-36 p-2" scope="col">Статус</th>
          <th className="w-40 p-2" scope="col">Действия</th>
        </tr>
      </thead>
      <tbody className="block xl:table-row-group">
        {papers.map(paper => (
          <tr key={paper.id} className="block border-b border-outline-variant py-2 xl:table-row">
            {columns.map(([name, label]) => (
              <td key={name} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2 p-2 xl:table-cell">
                <span aria-hidden="true" className="font-semibold xl:hidden">{label}</span>
                <span>{paper[name] || '—'}</span>
              </td>
            ))}
            <PaperActions onOpen={onOpen} paper={paper} onEdit={onEdit} onDelete={onDelete} table />
          </tr>
        ))}
      </tbody>
    </table>
  )
}
