import { createRoot } from 'react-dom/client'
import Brand from './Brand.jsx'
import './css/tokens.css'

createRoot(document.getElementById('root')).render(
  <>
      <main className="placeholder">
        <Brand href="../" />
        <h1>Dashboard demo</h1>
        <p>The dashboard is being built. Check back soon.</p>
        <a className="btn" href="../">Back to home</a>
      </main>
  </>,
)
