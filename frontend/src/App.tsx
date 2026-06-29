import { useState } from 'react'
import QueryEditor from './components/QueryEditor'
import ResultsTable from './components/ResultsTable'
import ExamplesPanel from './components/ExamplesPanel'
import { runQuery, runExplain, QueryResult } from './api'

const INITIAL_SQL = `-- Escribe tu consulta SQL (solo SELECT / WITH / EXPLAIN / SHOW)
SELECT 'hola mundo' AS saludo;`

type Mode = 'idle' | 'result' | 'plan' | 'error'

export default function App() {
  const [sql, setSql] = useState<string>(INITIAL_SQL)
  const [result, setResult] = useState<QueryResult | null>(null)
  const [plan, setPlan] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [mode, setMode] = useState<Mode>('idle')

  function reset() {
    setResult(null)
    setPlan(null)
    setError(null)
    setElapsed(null)
  }

  async function onRun() {
    setLoading(true)
    reset()
    try {
      const r = await runQuery(sql)
      setResult(r)
      setElapsed(r.elapsed_ms)
      setMode('result')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setMode('error')
    } finally {
      setLoading(false)
    }
  }

  async function onExplain() {
    setLoading(true)
    reset()
    try {
      const r = await runExplain(sql)
      setPlan(r.plan)
      setElapsed(r.elapsed_ms)
      setMode('plan')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setMode('error')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>SQL Playground</h1>
        <span className="subtitle">Modelo académico MIT · solo lectura</span>
      </header>

      <div className="app-body">
        <ExamplesPanel onSelect={(s) => setSql(s)} />

        <main className="main">
          <QueryEditor value={sql} onChange={setSql} />

          <div className="toolbar">
            <button onClick={onRun} disabled={loading} className="btn btn-primary">
              {loading ? 'Ejecutando…' : '▶ Ejecutar'}
            </button>
            <button onClick={onExplain} disabled={loading} className="btn">
              EXPLAIN ANALYZE
            </button>
            <div className="status">
              {elapsed !== null && <span>⏱ {elapsed} ms</span>}
              {mode === 'result' && result && (
                <span>
                  · {result.row_count} fila{result.row_count === 1 ? '' : 's'}
                  {result.truncated && ' (truncado a 1000)'}
                </span>
              )}
            </div>
          </div>

          {mode === 'error' && error && <div className="error">⚠ {error}</div>}
          {mode === 'plan' && plan && <pre className="plan">{plan}</pre>}
          {mode === 'result' && result && <ResultsTable result={result} />}
          {mode === 'idle' && (
            <div className="empty">Escribe una consulta o elige un ejemplo del panel.</div>
          )}
        </main>
      </div>
    </div>
  )
}
