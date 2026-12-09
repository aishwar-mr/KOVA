import { describe, estimate } from './entries.js'
import { useLimit } from './ShowMore.jsx'
import { n0 } from './format.js'

export default function Approvals({ data, model, resolve }) {
  const [reviewed, more] = useLimit(data.entries.filter((e) => e.status !== 'pending').reverse(), 5)
  return (
    <>
      <section className="card">
        <h2>Approval queue · <span data-testid="pending">{data.pending.length}</span> pending</h2>
                {data.pending.length === 0 ? <p className="loading">Nothing waiting for review.</p> : (
          <div className="scroll"><table className="queue">
            <thead><tr>{['Reading', 'Date', 'Output', 'Efficiency', 'tCO₂e', 'Submitted by', 'Action'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {data.pending.map(({ id, by, at, row }) => {
                const e = estimate(row, model)
                return (
                  <tr key={id}>
                    <th scope="row">{describe(row, model)}</th>
                    <td>{row.date}{row.shift && ` · ${row.shift}`}</td>
                    <td>{row.output_qty == null ? '–' : n0(row.output_qty)}</td>
                    <td>{e.efficiency === null ? '–' : `${e.efficiency}%`}</td>
                    <td>{e.tonnes.toFixed(2)}</td>
                    <td>{by}<small>{at}</small></td>
                    <td><span className="row nowrap">
                      <button className="ghost" onClick={() => resolve(id, 'rejected')} aria-label={`Reject ${describe(row, model)}`}>Reject</button>
                      <button className="btn" onClick={() => resolve(id, 'approved')} aria-label={`Approve ${describe(row, model)}`}>Approve</button>
                    </span></td>
                  </tr>
                )
              })}
            </tbody>
          </table></div>
        )}
      </section>
      {reviewed.length > 0 && (
        <section className="card">
          <h2>Reviewed</h2>
          <ul className="history">
            {reviewed.map((e) => <li key={e.id}><span>{describe(e.row, model)}<small>{e.by} · {e.row.date}</small></span><b className={`state ${e.status}`}>{e.status}</b></li>)}
          </ul>
          {more}
        </section>
      )}
    </>
  )
}
