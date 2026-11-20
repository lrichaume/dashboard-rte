import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import {createTable} from './perspective.ts'
import './index.css'
import App from './App.tsx'

const root = document.getElementById('root')
if (root === null) {
  throw new Error("Élément #root introuvable dans index.html")
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)


createTable('/data/view_year_link.csv', "view_year_link")
  .then( async (table) =>{ 
    console.log(await table.schema())
    console.log(await table.size())
  })
  .catch(e => {console.error(e)})
  