import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import {createTable} from './perspective.ts'
import './index.css'
import App from './App.tsx'

const root = document.getElementById('root')
if (root === null) {
  throw new Error("Élément #root introuvable dans index.html")
}



createTable('/data/view_year_link.csv', "view_year_link")
  .then( () =>{ 
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
  .catch(e => {console.error(e)})
  