import { useEffect, useMemo, useRef } from 'react'
import { ArcElement, BarController, BarElement, CategoryScale, Chart, DoughnutController, Legend, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js'
import { SCOPE_COLORS } from './config.js'
import { month, n0 } from './format.js'

Chart.defaults.font.size = 13
Chart.defaults.color = '#6a5f58'
Chart.register(ArcElement, BarController, BarElement, CategoryScale, DoughnutController, Legend, LineController, LineElement, LinearScale, PointElement, Tooltip)

// `config` must be memoised by the caller: a new object rebuilds the chart.
export function Plot({ config, label, tall }) {
  const canvas = useRef(null)
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const chart = new Chart(canvas.current, {
      ...config,
      options: {
        responsive: true, maintainAspectRatio: false, animation: still ? false : undefined,
        interaction: { intersect: false, mode: config.type === 'doughnut' ? 'nearest' : 'index', axis: config.options?.indexAxis === 'y' ? 'y' : 'x' },
        ...config.options,
        plugins: { legend: { position: 'bottom', labels: { boxWidth: 9, boxHeight: 9, usePointStyle: true } }, ...config.options?.plugins },
      },
    })
    return () => chart.destroy()
  }, [config])
  return <div className={tall ? 'chart tall' : 'chart'}><canvas ref={canvas} role="img" aria-label={label} /></div>
}

export const stacked = (horizontal) => ({
  indexAxis: horizontal ? 'y' : 'x',
  scales: { x: { stacked: true, grid: { display: horizontal } }, y: { stacked: true, grid: { display: !horizontal, color: '#f1ebe4' } } },
})
export const scopeSets = (values) => SCOPE_COLORS.map((color, i) => ({ label: `Scope ${i + 1}`, data: values.map((v) => Number(v[i].toFixed(2))), backgroundColor: color }))

export function Trend({ trend }) {
  const config = useMemo(() => ({ type: 'bar', data: { labels: trend.map((t) => month(t.month)), datasets: scopeSets(trend.map((t) => t.scopes)).slice(0, 2) }, options: stacked() }), [trend])
  return <Plot config={config} label={`Monthly Scope 1 and 2 emissions: ${trend.map((t) => `${month(t.month)} ${n0(t.scopes[0] + t.scopes[1])} tonnes`).join(', ')}`} />
}
