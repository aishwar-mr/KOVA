// Sample plant figures for trying the AI function from a script (same shape as src/ai/ai.js facts()).
export const FACTS = {
  period: '2026-03-01 to 2026-03-31', note: 'Synthetic sample data. Benchmarks are invented. Scope 1+2 is the footprint; Scope 3 is separate.',
  energy_kwh: 52000, scope12_tco2e: 38.2, above_benchmark_kwh: 12000, scope3_tco2e: 251.9,
  processes: [{ name: 'Screw air compressor', kwh: 5200, efficiency_pct: 80, loading_pct: 37, tco2e: 3.5 }, { name: 'Gas-fired thermobond wadding oven', kwh: 41000, efficiency_pct: 82, loading_pct: null, tco2e: 9.2 }],
  findings: ['Screw air compressor is 20% below its sample benchmark efficiency, using about 25% more energy per m3. The excess is about 1,386 kWh (0.9 tCO2e) in this period. Check set points, idle running and maintenance.', 'Screw air compressor averages 37% of its rated load while running. The motor may be oversized or run part-loaded; consider right-sizing or a variable-speed drive.', 'Gas-fired thermobond wadding oven is 18% below its sample benchmark efficiency, using about 22% more energy per kg wadding. The excess is about 9,054 kWh (1.8 tCO2e) in this period. Check set points, idle running and maintenance.'],
}
