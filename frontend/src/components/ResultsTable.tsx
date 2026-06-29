import { QueryResult } from '../api'

interface Props {
  result: QueryResult
}

function renderCell(value: unknown) {
  if (value === null || value === undefined) return <em className="null">NULL</em>
  if (typeof value === 'object') return <code>{JSON.stringify(value)}</code>
  return String(value)
}

export default function ResultsTable({ result }: Props) {
  if (result.row_count === 0) {
    return <div className="empty">La consulta no devolvió filas.</div>
  }
  return (
    <div className="results-wrapper">
      <table className="results">
        <thead>
          <tr>
            {result.columns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{renderCell(cell)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
