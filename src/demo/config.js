export const SHIFTS = [['A', 'Shift A (06–14)'], ['B', 'Shift B (14–22)'], ['C', 'Shift C (22–06)']]
export const PERIODS = ['This month', 'Latest day', 'Last 7 days', 'Last 3 months', 'Financial year']
export const SCOPE_COLORS = ['#b4472e', '#c0851a', '#2f7f9e']

export const USERS = {
  admin: { name: 'Priya Sharma', title: 'Plant Admin', short: 'P. Sharma', initials: 'PS', email: 'priya@sampleplant.example' },
  operator: { name: 'Ramesh Nandkumar', title: 'Production Operator · Shift B', short: 'R. Nandkumar', initials: 'RN', email: 'ramesh@sampleplant.example' },
}

export const NAV = {
  admin: [
    ['Operate', [['dashboard', 'Dashboard'], ['input', 'Data input'], ['approvals', 'Approvals'], ['tracking', 'Tracking'], ['passport', 'Passport']]],
    ['Analyse', [['analytics', 'Analytics'], ['esg', 'ESG · Scopes'], ['machines', 'Machine footprint'], ['process', 'Process view'], ['audit', 'Energy audit'], ['lca', 'Product LCA'], ['ai', 'AI feedback']]],
    ['Report', [['reports', 'Compliance reports']]],
  ],
  operator: [['My shift', [['dashboard', 'Shift overview'], ['input', 'Enter data'], ['machines', 'My machines']]]],
}
