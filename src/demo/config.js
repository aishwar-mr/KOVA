export const SHIFTS = [['A', 'Shift A (06–14)'], ['B', 'Shift B (14–22)'], ['C', 'Shift C (22–06)']]
export const PERIODS = ['This month', 'Latest day', 'Last 7 days', 'Last 3 months', 'Financial year']
export const SCOPE_COLORS = ['#7b4b94', '#d9a21b', '#2f6fb0']

export const USERS = {
  admin: { name: 'Priya Sharma', title: 'Plant Admin', short: 'P. Sharma', initials: 'PS', email: 'priya@sampleplant.example' },
  manufacturer: { name: 'Meera Kulkarni', title: 'Product and Quality Manager', short: 'M. Kulkarni', initials: 'MK', email: 'meera@sampleplant.example' },
  operator: { name: 'Ramesh Nandkumar', title: 'Production Operator · Shift B', short: 'R. Nandkumar', initials: 'RN', email: 'ramesh@sampleplant.example' },
}

export const NAV = {
  admin: [
    ['Operate', [['dashboard', 'Dashboard'], ['input', 'Data input'], ['approvals', 'Approvals'], ['tracking', 'Tracking'], ['passport', 'Passport']]],
    ['Analyse', [['analytics', 'Analytics'], ['esg', 'ESG · Scopes'], ['machines', 'Machine footprint'], ['process', 'Process view'], ['audit', 'Energy audit'], ['lca', 'Product LCA'], ['ai', 'AI feedback']]],
  ],
  manufacturer: [['Manufacturing', [['process', 'Process view'], ['lca', 'Product LCA'], ['audit', 'Energy audit'], ['ai', 'AI feedback'], ['passport', 'Passport']]]],
  operator: [['My shift', [['dashboard', 'Shift overview'], ['input', 'Enter data'], ['machines', 'My machines']]]],
}
