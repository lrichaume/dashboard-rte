import { useState } from 'react';
import { PerspectiveViewer } from './PerspectiveViewer.tsx'
import { api, useSources } from './api.ts';

// Temporary J2 step-1 UI: open/close folders and pick one table (tabs and blocks come next).
function App() {
  const sources = useSources()
  const [tableName, setTableName] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  if (sources === undefined) {
    return <h1 className='text-block'>Connecting to the backend...</h1>
  }

  const run = (p: Promise<unknown>) => {
    setError(undefined)
    p.catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }
  const opened = new Set(sources.folders.map((f) => f.name))
  const tables = [
    ...sources.combined.map((c) => ({ table: c.table, label: `All simus / ${c.label}` })),
    ...sources.folders.flatMap((f) => f.tables.map((t) => ({ table: t.table, label: `${f.name} / ${t.label}` }))),
  ]
  const current = tables.some((t) => t.table === tableName) ? tableName : undefined

  return (<>
    <div className='toolbar'>
      {sources.available.map((name) => opened.has(name)
        ? <button key={name} onClick={() => run(api.request('closeFolder', { name }))}>Close {name}</button>
        : <button key={name} onClick={() => run(api.request('openFolder', { name }))}>Open {name}</button>)}
      <label>
        Table{' '}
        <select value={current ?? ''} onChange={(e) => setTableName(e.target.value)}>
          <option value=''>(choose a table)</option>
          {tables.map((t) => <option key={t.table} value={t.table}>{t.label}</option>)}
        </select>
      </label>
      <span>{tables.length} tables</span>
      {error !== undefined && <span className='error'>{error}</span>}
    </div>
    {current === undefined
      ? <p className='text-block'>Open a folder, then choose a table.</p>
      : <PerspectiveViewer tableName={current} />}
  </>)
}

export default App
