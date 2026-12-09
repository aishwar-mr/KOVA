import { createRoot } from 'react-dom/client'
import Brand from './Brand.jsx'
import './css/tokens.css'
import './css/landing.css'

createRoot(document.getElementById('root')).render(
  <>
      <header className="dark">
        <div className="wrap">
          <Brand href="./" />
          <nav aria-label="Main"><a href="#features">Features</a><a href="#preview">Preview</a><a href="#contact">Contact</a><a className="btn" href="app/">Open demo</a></nav>
        </div>
      </header>
      <main>
        <div className="dark hero">
          <div className="wrap">
            <p className="kicker">Smart Fibre Recovery System</p>
            <h1>Scan. Trace. Reclaim.</h1>
            <p className="lead">KOVA gives mattresses and heavy soft furnishings a digital product passport that follows them from the factory to recovery and recycling. Aimed at the reporting needs of Indian manufacturers, with EU export in mind. A prototype, not a compliance tool.</p>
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
          <div className="cards">
            <article className="card"><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 12h8"/></svg><h3>Scan</h3><p>A digital product passport on every item: composition, flammability, care, warranty and take-back.</p><p className="status">In development</p></article>
            <article className="card"><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="10" r="3"/><path d="M12 22c5-5 7-8.5 7-12a7 7 0 0 0-14 0c0 3.500 2 7 7 12z"/></svg><h3>Trace</h3><p>A motion-triggered tag reports where a product was last seen after sale, with consent recorded at purchase.</p><p className="status">In development</p></article>
            <article className="card"><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5"/></svg><h3>Reclaim</h3><p>Recyclers see dyes, processes, chemical makeup and parts, so each item can be taken apart and recycled responsibly.</p><p className="status">In development</p></article>
            <article className="card"><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg><h3>Measure</h3><p>Energy, carbon and product footprint from the factory floor.</p><p className="status">In the demo today, on mattress sample data</p></article>
          </div>
        </section>
        <section className="wrap block preview" id="preview">
          <h2>A look at the dashboard</h2>
          <p className="note">March 2026, synthetic sample data from a fictitious mattress plant.</p>
          <div className="panel dark">
            <div>
              <p className="note">Factory footprint, Scope 1 + 2</p>
              <p className="big">38.2 <small>tCO₂e</small></p>
              <dl className="scopes">
                <div><dt><i style={{ background: 'var(--rust)' }}></i>Scope 1</dt><dd>13.4</dd></div>
                <div><dt><i style={{ background: 'var(--amber)' }}></i>Scope 2</dt><dd>24.8</dd></div>
              </dl>
              <p className="note">Scope 3 estimate, not included: 251.9 tCO₂e (placeholder-based)</p>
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
          <h2>Request a demo</h2>
          <form>
            <p className="note" id="form-note">This form is not connected yet.</p>
            <fieldset disabled aria-describedby="form-note">
              <label>Name <input name="name" autoComplete="name" required /></label>
              <label>Work email <input name="email" type="email" autoComplete="email" required /></label>
              <label>Company <input name="company" autoComplete="organization" required /></label>
              <label>Message <textarea name="message" rows={4}></textarea></label>
              <button className="btn">Send request</button>
            </fieldset>
          </form>
        </section>
      </main>
      <footer className="dark"><div className="wrap">KOVA is a prototype. Figures shown are illustrative.</div></footer>
  </>,
)
