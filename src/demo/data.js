// Figures copied from the prototype, including known inconsistencies. Replace here when real numbers exist.
export const MACHINES = [
  { name: 'CNC Lathe #1', foot: 13.1, eff: 78, bench: 88, color: '#157a52' },
  { name: 'Induction Furnace', foot: 34.6, eff: 71, bench: 85, color: '#b4472e' },
  { name: 'Injection Moulder', foot: 16.0, eff: 83, bench: 86, color: '#c0851a' },
  { name: 'Air Compressor', foot: 11.3, eff: 64, bench: 82, color: '#2f7f9e' },
  { name: 'Steam Boiler', foot: 19.4, eff: 74, bench: 83, color: '#7a5cb4' },
  { name: 'Welding Station', foot: 6.9, eff: 81, bench: 84, color: '#0f9e6e' },
  { name: 'Powder Coating Line', foot: 8.8, eff: 69, bench: 80, color: '#c94f7c' },
]
export const SCOPE = { s1: 54.0, s2: 73.4, s3: 61.9 } // tCO2e per month
export const ENERGY_KWH = 140720
export const INTENSITY = 0.42

export const FILTERS = {
  machine: { label: 'Machine', options: ['All machines', ...MACHINES.map((m) => m.name)] },
  shift: { label: 'Shift', options: ['All shifts', 'Shift A (06–14)', 'Shift B (14–22)', 'Shift C (22–06)'] },
  job: { label: 'Job', options: ['All jobs', 'JOB-2291 · Valve bodies', 'JOB-2288 · Brackets', 'JOB-2274 · Housings', 'JOB-2265 · Flanges'] },
  period: { label: 'Period', options: ['This month', 'Today', 'This week', 'This quarter', 'FY 2025–26'] },
}

export const TREND = {
  months: ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'],
  scopes: [
    { label: 'Scope 1', color: '#b4472e', data: [52, 55, 58, 60, 57, 54, 56, 53, 55, 54, 52, 50] },
    { label: 'Scope 2', color: '#c0851a', data: [78, 80, 82, 79, 75, 73, 74, 72, 70, 71, 69, 68] },
    { label: 'Scope 3', color: '#2f7f9e', data: [60, 62, 63, 61, 60, 62, 59, 58, 60, 57, 56, 55] },
  ],
}

export const APPROVALS = [
  { id: 1, who: 'R. Nandkumar', machine: 'Induction Furnace', shift: 'Shift B', val: '2,340 kWh · 41 pcs', time: '12 min ago' },
  { id: 2, who: 'S. Iyer', machine: 'CNC Lathe #1', shift: 'Shift A', val: 'Diesel bill ₹18,200', time: '38 min ago' },
  { id: 3, who: 'M. Deshpande', machine: 'Powder Coating Line', shift: 'Shift A', val: '880 kWh · 210 pcs', time: '1 hr ago' },
  { id: 4, who: 'A. Khan', machine: 'Injection Moulder', shift: 'Shift C', val: 'LPG cylinder ×3', time: '2 hr ago' },
]

export const USERS = {
  admin: { name: 'Priya Sharma', title: 'Plant Admin', initials: 'PS', email: 'priya@apexprecision.in' },
  operator: { name: 'Ramesh Nandkumar', title: 'Production Operator · Shift B', initials: 'RN', email: 'ramesh@apexprecision.in' },
}

export const NAV = {
  admin: [
    ['Operate', [['dashboard', 'Dashboard'], ['input', 'Data input'], ['approvals', 'Approvals']]],
    ['Analyse', [['analytics', 'Analytics'], ['esg', 'ESG · Scopes'], ['machines', 'Machine footprint'], ['ai', 'AI feedback']]],
    ['Report', [['reports', 'Compliance reports']]],
  ],
  operator: [['My shift', [['dashboard', 'Shift overview'], ['input', 'Enter data'], ['machines', 'My machines']]]],
}
