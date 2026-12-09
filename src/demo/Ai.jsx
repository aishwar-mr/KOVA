import { useMemo, useState } from 'react'
import { facts, request } from '../ai/ai.js'
import { useLimit } from './ShowMore.jsx'
import { day } from './format.js'

const SUGGEST = ['Which process should we look at first, and why?', 'Which findings are worth fixing before the others?', 'What do the Scope 1, 2 and 3 figures mean for us?', 'What must we do when a customer withdraws consent for tracking?']

// Citations like [S2] in the answer point at the numbered sources returned with it.
function Answer({ r }) {
  const cited = [...new Set([...r.answer.matchAll(/\[S(\d+)\]/g)].map((m) => Number(m[1])))].filter((n) => r.sources[n - 1])
  return (
    <div data-testid="ai-answer">
      <p style={{ whiteSpace: 'pre-wrap' }}>{r.answer}</p>
      {cited.length > 0 && <ul className="history">{cited.map((n) => { const s = r.sources[n - 1]; return <li key={n}><span>[S{n}] <a href={s.url} target="_blank" rel="noreferrer">{s.publisher}, {s.source_title} ({s.year})</a>, {s.locator}</span></li> })}</ul>}
      <p className="muted">
        {r.flagged && <b className="warn-text">Not fully verified: a figure or claim could not be matched to the inputs. Check before acting. </b>}
        AI-written{r.models?.length ? ` by ${r.models.join(' and ')}` : ''}{r.cached ? ' (saved earlier today)' : ''}, reviewed {r.rounds} time{r.rounds === 1 ? '' : 's'} against the figures and sources.
      </p>
    </div>
  )
}

function useCall() {
  const [state, set] = useState({ busy: false, error: '', result: null })
  const run = async (body) => {
    set({ busy: true, error: '', result: null })
    try { set({ busy: false, error: '', result: await request(body) }) } catch (e) { set({ busy: false, error: e.message, result: null }) }
  }
  return [state, run]
}

export default function Ai({ data, model, filters, lca }) {
  const f = useMemo(() => facts(data.rows, model, filters, lca && !lca.error ? lca : null), [data, model, filters, lca])
  const [tab, setTab] = useState('summary')
  const [sum, runSummary] = useCall()
  const [ask, runAsk] = useCall()
  const [question, setQuestion] = useState('')
  const [findings, moreFindings] = useLimit(f.findings, 3)
  return (
    <>
      <p className="note">Feedback for {day(f.period.slice(0, 10))} to {day(f.period.slice(-10))}, written from your figures and a library of sourced references.</p>
      <div className="tabs" role="tablist">
        {[['summary', 'Summary and recommendations'], ['ask', 'Ask a question']].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className="ghost" onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'summary' ? (
        <section className="card" role="tabpanel">
          <h2>Summary and recommendations</h2>
          <p className="muted">The actions most worth taking, ranked. The first run can take up to half a minute.</p>
          <div className="gap-row"><button className="btn" disabled={sum.busy} onClick={() => runSummary({ mode: 'summary', facts: f })}>{sum.busy ? 'Writing…' : 'Write the summary'}</button></div>
          {sum.error && <p role="alert" className="warn-text">{sum.error} The findings below come from the readings alone.</p>}
          {sum.result && <Answer r={sum.result} />}
          <h3>Findings from the readings</h3>
          <ul className="history" data-testid="ai-findings">
            {findings.map((t, i) => <li key={i}><span>{t}</span></li>)}
            {!f.findings.length && <li><span className="muted">Nothing is outside the benchmark or loading range in this period.</span></li>}
          </ul>
          {moreFindings}
          {f.findings.length > 0 && <p className="muted">For each: check set points, idle running and maintenance.</p>}
        </section>
      ) : (
        <section className="card" role="tabpanel">
          <h2>Ask a question</h2>
          <p className="muted">Answers come only from this plant's figures and the sourced reference library. If neither covers it, the answer says so.</p>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); runAsk({ mode: 'ask', question, facts: f }) }}>
            <label className="fields-q" style={{ display: 'grid', gap: 5 }}>Question
              <textarea rows="3" value={question} onChange={(e) => setQuestion(e.target.value)} required maxLength={500} style={{ width: '100%', padding: 10, font: 'inherit', border: '1.5px solid var(--line)', borderRadius: 8 }} />
            </label>
            <div>{SUGGEST.map((s) => <button type="button" className="ghost" key={s} onClick={() => setQuestion(s)}>{s}</button>)}</div>
            <button className="btn" disabled={ask.busy}>{ask.busy ? 'Asking…' : 'Ask'}</button>
          </form>
          {ask.error && <p role="alert" className="warn-text">{ask.error}</p>}
          {ask.result && <Answer r={ask.result} />}
        </section>
      )}
    </>
  )
}
