import { createRoot } from 'react-dom/client'
import Brand from './Brand.jsx'
import './css/tokens.css'
import './css/landing.css'

createRoot(document.getElementById('root')).render(
  <>
      <header className="dark">
        <div className="wrap">
          <Brand href="./" />
          <nav aria-label="Main"><a href="#features">Features</a><a href="#preview">Preview</a><a className="btn" href="app/">Open demo</a></nav>
        </div>
      </header>
      <main>
        <div className="dark hero">
          <div className="wrap">
            <h1>Scan. Trace. Reclaim.</h1>
            <p className="lead">KOVA gives mattresses and heavy soft furnishings a digital product passport that follows them from the factory to recovery and recycling. Built for Indian manufacturers, with EU export in mind.</p>
            <a className="btn" href="app/">Open demo</a>
            <ul className="highlights">
              <li><b>Passport</b>What it is made of</li>
              <li><b>Tracker</b>Where it was last seen</li>
              <li><b>Recovery</b>How to recycle it</li>
            </ul>
          </div>
        </div>
        <section className="wrap block" id="features">
          <h2>One record, factory to recycler</h2>
          <ol className="steps">
            <li><h3>Scan</h3><p>A digital product passport on every item: composition, flammability, care, warranty and take-back.</p></li>
            <li><h3>Trace</h3><p>A motion-triggered tag reports where a product was last seen after sale, with consent recorded at purchase.</p></li>
            <li><h3>Reclaim</h3><p>Recyclers see dyes, processes, chemical makeup and parts, so each item can be taken apart and recycled responsibly.</p></li>
            <li><h3>Measure</h3><p>Energy, carbon and product footprint from the factory floor.</p></li>
          </ol>
        </section>
        <section className="wrap block preview" id="preview">
          <h2>A look at the dashboard</h2>
          <p className="note">March 2026 · Sample Mattress Plant</p>
          <div className="panel dark" data-ui>
            <div>
              <p className="note">Factory footprint, Scope 1 + 2</p>
              <p className="big">38.2 <small>tCO₂e</small></p>
              <dl className="scopes">
                <div><dt><i style={{ background: 'var(--rust)' }}></i>Scope 1</dt><dd>13.4</dd></div>
                <div><dt><i style={{ background: 'var(--amber)' }}></i>Scope 2</dt><dd>24.8</dd></div>
              </dl>
              <p className="note">Scope 3 estimate, not included: 251.9 tCO₂e</p>
            </div>
            <table>
              <caption>Top emitters</caption>
              <tbody>
                <tr><th scope="row">Wadding oven (gas)</th><td><i style={{ width: '100%', background: 'var(--rust)' }}></i></td><td>10.1 t</td></tr>
                <tr><th scope="row">Air compressor</th><td><i style={{ width: '47%', background: 'var(--amber)' }}></i></td><td>4.7 t</td></tr>
                <tr><th scope="row">Quilting machine</th><td><i style={{ width: '37%', background: 'var(--amber)' }}></i></td><td>3.7 t</td></tr>
                <tr><th scope="row">Foam pouring line</th><td><i style={{ width: '38%', background: 'var(--amber)' }}></i></td><td>3.8 t</td></tr>
                <tr><th scope="row">Pocket spring coiler</th><td><i style={{ width: '34%', background: 'var(--amber)' }}></i></td><td>3.4 t</td></tr>
              </tbody>
            </table>
          </div>
        </section>
        <section className="wrap block" id="contact">
          <h2>See it working</h2>
          <p className="note">Sign in to the dashboard to explore the carbon view, the passport and tracking.</p>
          <a className="btn" href="app/">Open demo</a>
        </section>
      </main>
      <footer className="dark"><div className="wrap">KOVA · Scan. Trace. Reclaim.</div></footer>
  </>,
)
