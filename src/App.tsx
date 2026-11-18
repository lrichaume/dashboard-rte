import { useState } from 'react'
import './App.css'

function App() {
  const [count, setCount] = useState(0)

  return (
    <>
      <h1>Dashboard RTE créateur de graphes</h1>
      <button type="button" 
        onClick={ () => setCount((c) => c + 1)}>
          Clics : {count}
      </button>
    </>
  )
}

export default App