import { useMemo } from 'react'
import { audit } from './audit.js'
import { day, month, n0, n1 } from './format.js'

export default function Audit({ data, model, filters, lca }) {
  const a = useMemo(() => audit(data.rows, model, filters, lca && !lca.error ? lca : null), [data, model, filters, lca])
  const pct = (x) => (x === null ? 'n/a' : `${x > 0 ? '+' : ''}${x.toFixed(0)}%`)
  const filterText = [filters.machine, filters.shift && `shift ${filters.shift}`, filters.job].filter(Boolean).join(', ') || 'all machines, shifts and jobs'
  return (
    <>
      <p className="note"><b>Synthetic sample data.</b> Energy and carbon audit for {day(a.range.from)} to {day(a.range.to)}. Findings are possible causes from the readings, not verified on site.
        <button className="ghost" onClick={() => window.print()}>Print or save as PDF</button></p>
      <section className="card print-head">
        <h2>Energy and carbon audit summary</h2>
        <p className="muted">Sample Mattress Plant (fictitious) · {day(a.range.from)} to {day(a.range.to)} · {filterText} · Scope 1 and 2 only</p>
      </section>
      <div className="stats">
        <div className="card stat"><p className="muted">Energy used</p><p className="value" data-testid="audit-kwh">{n0(a.kwh)} <small>kWh</small></p></div>
        <div className="card stat"><p className="muted">Carbon, Scope 1 + 2</p><p className="value">{n1(a.t)} <small>tCO₂e</small></p></div>
        <div className="card stat"><p className="muted">Above sample benchmark</p><p className="value">{n0(a.excessKwh)} <small>kWh</small></p></div>
        <div className="card stat"><p className="muted">Findings</p><p className="value" data-testid="findings-count">{a.findings.length}</p></div>
      </div>

      <section className="card">
        <h2>By process</h2>
        <p className="muted">Gap = energy per unit against the sample benchmark in machines.csv, an invented figure and not an industry one (negative = uses more). Loading = average kW while running ÷ rated kW; rated kW is a sample estimate, so confirm it against the nameplate and a clamp-meter reading.</p>
        <div className="scroll"><table className="audit-table">
          <thead><tr>{['Process', 'Energy', 'kWh', 'Per unit of output', 'Sample benchmark', 'Gap', 'Loading', 'tCO₂e'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>
            {a.processes.map((p) => (
              <tr key={p.asset_id}><th scope="row">{p.name}<small>{p.type}</small></th>
                <td>{n0(p.energy)} {p.unit}</td><td>{n0(p.kwh)}</td>
                <td>{p.perUnit === null ? 'n/a' : `${p.perUnit.toFixed(3)} ${p.unit}/${p.output_unit}`}</td>
                <td>{p.benchmark_per_unit} {p.unit}/{p.output_unit}</td>
                <td className={p.gap !== null && p.gap < -8 ? 'warn-text' : ''}>{pct(p.gap)}</td>
                <td>{p.loading === null ? 'n/a' : `${p.loading.toFixed(0)}%`}</td><td>{n1(p.t)}</td></tr>
            ))}
            {a.siteRow && <tr><th scope="row">{a.siteRow.name}</th><td /><td>{n0(a.siteRow.kwh)}</td><td /><td /><td /><td /><td>{n1(a.siteRow.t)}</td></tr>}
          </tbody>
        </table></div>
      </section>

      <section className="card">
        <h2>Findings</h2>
        <ul className="history" data-testid="findings">
          {a.findings.map((f, i) => <li key={i}><span>{f.text}</span></li>)}
          {!a.findings.length && <li><span className="muted">No process is below the sample benchmark or outside the loading range in this period.</span></li>}
        </ul>
        <p className="muted">Flagged when a process is more than {100 - 92}% below its sample benchmark, or averages under 50% or over 90% of its rated load.</p>
      </section>

      <section className="card">
        <h2>By batch</h2>
        <p className="muted">Factory energy and carbon tagged to each batch, per mattress (shared utilities and materials excluded). Only the period filter applies.</p>
        {lca && !lca.error ? (
          <div className="scroll"><table>
            <thead><tr>{['Batch', 'Month', 'Mattresses', 'kWh per mattress', 'kgCO₂e per mattress', 'Gap to sample benchmark'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{a.batches.map((b) => (
              <tr key={b.wo.wo_id}><th scope="row">{b.wo.product.name}</th><td>{month(b.wo.month)}</td><td>{n0(b.wo.good_units)}</td><td>{b.kwhPerUnit.toFixed(1)}</td><td>{b.kgPerUnit.toFixed(2)}</td>
                <td>{b.efficiency === null ? 'n/a' : pct(b.efficiency - 100)}</td></tr>
            ))}</tbody>
          </table></div>
        ) : <p className="loading">Loading product data…</p>}
      </section>
    </>
  )
}
