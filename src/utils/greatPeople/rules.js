import source from '../../data/greatPeople.json' with { type: 'json' }
import buildingList from '../../data/buildings.json' with { type: 'json' }
import cityList from '../../data/civilization.json' with { type: 'json' }

// Person metadata is versioned separately. a = zero-based age, t = type
// (0 normal, 1 wildcard, 2 promotion, 3 adaptive, 4 wonder level),
// m = per-level multiplier, b = buildings, c = exclusive civilization.
const cities = Object.fromEntries(cityList.map(c => [c.id, c.name]))
const cityIds = new Map(cityList.map(c => [c.name, c.id]))
const buildings = {}
const tech = {}
for (const b of buildingList) {
  const item = { a: source.ages.indexOf(b.age) }
  if (b.tech && b.age) tech[b.tech] = item.a
  if (b.city) item.c = cityIds.get(b.city) || b.city
  if (b.special || b.building === 'Headquarter') item.special = true
  if (b.output?.Science) item.science = true
  if (b.output?.Worker) item.worker = true
  if (b.output?.Power) item.power = true
  if (Object.keys(b.output || {}).length) item.produces = true
  buildings[b.building] = item
}
// Upgrade-only entries don't always have a tech in the generated building list.
for (const id of ['Church', 'Mosque', 'Pagoda']) {
  if (buildings[id]?.a === -1) buildings[id].a = source.ages.indexOf('ClassicalAge')
}
for (const id of ['TiangongSpaceStation', 'ONeillCylinder', 'StellarEngine', 'FutureCircularCollider', 'PortOfRotterdam']) {
  buildings[id] ??= { special: true, a: source.ages.indexOf('InformationAge') }
}
export const rules = { ...source, cities, buildings, tech }
