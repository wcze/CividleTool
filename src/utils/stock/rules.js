import buildings from '../../data/buildings.json' with { type: 'json' }
import prices from '../../data/prices.json' with { type: 'json' }

// The catalogue stores rounded display amounts. Recover integral recipe weights
// before exponentiation, or small rounding errors can look like unpaid inputs.
function rule(b) {
  const cost = Object.fromEntries(b.build_resources.map((x) => [x.resource, Number(x.count)]))
  const def = { input: b.input || {}, output: b.output || {}, cost, growth: Number(b.mult) || 1.5 }
  if (b.special !== 'WorldWonder') return def
  if (!b.builder_init) {
    // Religion unlocks missing tech metadata in the building export (build 1022).
    if (['StPetersBasilica', 'ProphetsMosque', 'GreatDagonPagoda', 'Pantheon'].includes(b.building)) {
      def.cost = { Faith: 1157780.7692307692 }
      def.builder = 163.50205765094483
    }
    return def
  }
  const i = b.age_index,
    t = b.column
  const m = Math.round(300 + 10 * i ** 3 * t ** 2 + (100 * 5 ** i * 1.5 ** t) / t ** 2)
  for (const [key, value] of Object.entries(cost)) {
    const price = prices[key] ?? 1
    const precise = (Math.round((value * price) / m) * m) / price
    if (precise > 0 && Math.round(precise) === value) cost[key] = precise
  }
  const total = Object.values(cost).reduce((a, b) => a + b, 0)
  def.builder = total / (500 * (i ** 1.5 + 3) + 50 * t ** 1.5)
  return def
}
export const defs = Object.create(null)
for (const b of buildings) defs[b.building] = rule(b)
for (const [id, original] of Object.entries({
  ONeillCylinder: 'AldersonDisk',
  FutureCircularCollider: 'LargeHadronCollider',
  StellarEngine: 'DysonSphere',
  TiangongSpaceStation: 'InternationalSpaceStation',
  PortOfRotterdam: 'PortOfSingapore'
}))
  defs[id] ??= defs[original]
export const virtual = new Set([
  'Worker',
  'Power',
  'Science',
  'Warp',
  'Festival',
  'Explorer',
  'Teleport',
  'Cycle',
  'TradeValue'
])
export function cost(kind, level, end = level + 1) {
  const { growth, cost } = defs[kind]
  const scale = end === level + 1 ? growth ** level : (growth ** end - growth ** level) / (growth - 1)
  return Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, v * scale]))
}
