import { useState } from 'react'

// Long lists show their first few rows, with one control to see the rest.
export function useLimit(list, n = 8) {
  const [all, setAll] = useState(false)
  const shown = all ? list : list.slice(0, n)
  const more = list.length > n && <button className="ghost more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>
  return [shown, more]
}
