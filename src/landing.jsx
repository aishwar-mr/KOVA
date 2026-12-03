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
            <p className="kicker">Carbon intelligence for manufacturing MSMEs</p>
            <h1>Measure every machine. Report to every standard.</h1>
            <p className="lead">Turn shop-floor bills and ERP data into Scope 1–3 emissions, machine-level efficiency benchmarks, and BRSR &amp; CSRD reports.</p>
            <a className="btn" href="app/">Open demo</a>
            <ul className="highlights">
              <li><b>Scope 1–3</b>Full inventory coverage</li>
              <li><b>BRSR · CSRD</b>Report templates</li>
              <li><b>Per-machine</b>Footprint &amp; efficiency</li>
            </ul>
          </div>
        </div>
        <section className="wrap block" id="features">
          <h2>What it does</h2>
          <div className="cards">
            <article className="card"><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 2v3M14 2v3M10 19v3M14 19v3M2 10h3M2 14h3M19 10h3M19 14h3"/></svg><h3>Machine footprint</h3><p>Emissions and efficiency against benchmark for each machine.</p></article>
            <article className="card"><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20c8-1 14-6 15-16C9 4 3 10 4 20zM8 16l7-7"/></svg><h3>Scope 1–3 inventory</h3><p>Direct, purchased-energy and value-chain emissions in one view.</p></article>
            <article className="card"><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/></svg><h3>Recommendations</h3><p>Reduction opportunities ranked by impact, cost and payback.</p></article>
            <article className="card"><svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h8l4 4v16H6zM14 2v4h4"/></svg><h3>Compliance reports</h3><p>BRSR, CSRD and carbon footprint report templates.</p></article>
          </div>
        </section>
        <section className="wrap block preview" id="preview">
          <h2>A look at the dashboard</h2>
          <p className="note">March 2026, synthetic sample data for an illustrative plant.</p>
          <div className="panel dark">
            <div>
              <p className="note">Net carbon footprint</p>
              <p className="big">173.5 <small>tCO₂e</small></p>
              <dl className="scopes">
                <div><dt><i style={{ background: 'var(--rust)' }}></i>Scope 1</dt><dd>31.5</dd></div>
                <div><dt><i style={{ background: 'var(--amber)' }}></i>Scope 2</dt><dd>81.7</dd></div>
                <div><dt><i style={{ background: 'var(--teal)' }}></i>Scope 3</dt><dd>60.4</dd></div>
              </dl>
            </div>
            <table>
              <caption>Top emitters</caption>
              <tbody>
                <tr><th scope="row">Induction Furnace</th><td><i style={{ width: '100%', background: 'var(--rust)' }}></i></td><td>28.1 t</td></tr>
                <tr><th scope="row">Steam Boiler</th><td><i style={{ width: '66%', background: 'var(--rust)' }}></i></td><td>18.5 t</td></tr>
                <tr><th scope="row">Injection Moulder</th><td><i style={{ width: '56%', background: 'var(--amber)' }}></i></td><td>15.6 t</td></tr>
                <tr><th scope="row">CNC Lathe #1</th><td><i style={{ width: '44%', background: 'var(--amber)' }}></i></td><td>12.3 t</td></tr>
                <tr><th scope="row">Air Compressor</th><td><i style={{ width: '39%', background: 'var(--amber)' }}></i></td><td>10.9 t</td></tr>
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
      <footer className="dark"><div className="wrap">Karbon Shunya is a prototype. Figures shown are illustrative.</div></footer>
  </>,
)
