import { useEffect, useState } from 'react';
import { PerspectiveViewer } from './PerspectiveViewer.tsx'
import { getClient } from './perspective.ts';

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; tables: string[] };

function App() {

  const [state, setState] = useState<State>({ kind: "loading" })
  const [tableName, setTableName] = useState<string | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    getClient()
      .then((client) => client.get_hosted_table_names())
      .then((tables) => {
        if (cancelled) return
        setState({ kind: "ready", tables })
        setTableName(tables[0])
      })
      .catch((e: unknown) => {
        if (cancelled) return
        setState({ kind: "error", message: e instanceof Error ? e.message : String(e) })
        console.error(e)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (state.kind === "error") {
    return (<>
      <h1 className='text-block'>Backend connection error</h1>
      <p className='text-block'>{state.message}</p>
    </>)
  }
  if (state.kind === "loading") {
    return <h1 className='text-block'>Loading...</h1>
  }

  return (<>
    <div className='toolbar'>
      <label>
        Table{' '}
        <select value={tableName} onChange={(e) => setTableName(e.target.value)}>
          {state.tables.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <span>{state.tables.length} tables (DuckDB)</span>
    </div>
    {tableName === undefined
      ? <p className='text-block'>No table found in the data folder.</p>
      : <PerspectiveViewer tableName={tableName} />}
  </>)
}

export default App
