import { useEffect, useState } from 'react';
import { PerspectiveViewer } from './PerspectiveViewer.tsx'
import { createTable } from './perspective.ts';

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; tableName: string };


const CSV_PATH = '/data/view_year_link.csv'
const TABLE_NAME = 'view_year_link'

function App() {

  const [state, setState] = useState<State>({ kind: "loading" })

  useEffect(() =>{
    let cancelled = false
    createTable(CSV_PATH, TABLE_NAME).then(() =>{
      if (cancelled) return
      setState({kind: "ready", tableName: TABLE_NAME})
    }).catch((e) => {
      if (cancelled) return 
      setState({kind: "error", message: e instanceof Error ? e.message : String(e)})
      console.error(e)
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (state.kind === "ready"){
    return <PerspectiveViewer tableName={state.tableName}/>
  }
  else if (state.kind === "error"){
    return (<>
    <h1 className='text-block'>Loading error</h1>
    <p className='text-block'>{state.message}</p>
    </>)
  }

  return <h1 className='text-block'>Loading...</h1>

}

export default App