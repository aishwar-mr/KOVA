import { useMemo, useState } from 'react'
import { ask, facts, PROVIDERS } from '../ai/ai.js'

const SUGGEST = ['Which process should we look at first, and why?', 'Explain the biggest finding in plain words for the shop floor.', 'What would we need to measure to confirm these findings?']

export default function Ai({ data, model, filters, lca }) {
  const f = useMemo(() => facts(data.rows, model, filters, lca && !lca.error ? lca : null), [data, model, filters, lca])
  const [provider, setProvider] = useState('gemini')
  const [modelName, setModelName] = useState(PROVIDERS.gemini.model)
  const [key, setKey] = useState('')
  const [question, setQuestion] = useState(SUGGEST[0])
  const [answer, setAnswer] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setError(''); setAnswer('')
    try { setAnswer(await ask(provider, key.trim(), modelName.trim(), f, question)) } catch (err) { setError(err.message) }
    setBusy(false)
  }
  return (
    <>
      <p className="note"><b>Synthetic sample data.</b> Feedback for {f.period}. The AI is optional: the findings below come from the readings alone and need no key.</p>
      <section className="card">
        <h2>Findings from the readings</h2>
        <ul className="history" data-testid="ai-findings">
          {f.findings.map((t, i) => <li key={i}><span>{t}</span></li>)}
          {!f.findings.length && <li><span className="muted">Nothing is outside the sample benchmark or loading range in this period.</span></li>}
        </ul>
        <p className="muted">Possible causes, not verified on site. Same rules as the Energy audit page.</p>
      </section>
      <section className="card">
        <h2>Ask the AI</h2>
        <p className="muted">Sends only the figures for this period and filters (energy, carbon, process efficiency, findings) to the provider you choose, with your own key. The key stays in this page and is gone on refresh. This is a prototype route: a shared plant should call the AI from a server instead, so keys are never typed into a browser.</p>
        <form className="stack" onSubmit={go}>
          <div className="fields">
          <label>Provider
            <select value={provider} onChange={(e) => { setProvider(e.target.value); setModelName(PROVIDERS[e.target.value].model) }}>
              {Object.entries(PROVIDERS).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
            </select></label>
          <label>Model <input value={modelName} onChange={(e) => setModelName(e.target.value)} required /></label>
          <label>Your API key <input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} required /></label>
          </div>
          <label className="fields-q" style={{ display: "grid", gap: 5 }}>Question <textarea rows="3" style={{ width: "100%", padding: 10, font: "inherit", border: "1.5px solid var(--line)", borderRadius: 8 }} value={question} onChange={(e) => setQuestion(e.target.value)} required /></label>
          <div>{SUGGEST.map((s) => <button type="button" className="ghost" key={s} onClick={() => setQuestion(s)}>{s}</button>)}</div>
          <button className="btn" disabled={busy}>{busy ? 'Asking…' : 'Ask'}</button>
        </form>
        {error && <p role="alert" className="warn-text">{error}</p>}
        {answer && <div data-testid="ai-answer"><h3>Answer <small className="muted">AI-written from the figures above; check before acting</small></h3><p style={{ whiteSpace: 'pre-wrap' }}>{answer}</p></div>}
      </section>
    </>
  )
}
