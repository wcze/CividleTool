import assert from 'node:assert/strict'
import { createPlanner as make } from '../src/utils/greatPeople/solver.js'
import { rules } from '../src/utils/greatPeople/rules.js'
import { readCivFile } from '../src/utils/readSave.js'
import { deflateRawSync, gzipSync, deflateSync } from 'node:zlib'
import zh from '../src/i18n/locales/planner.zh.js'
import en from '../src/i18n/locales/planner.en.js'
const solver = make(rules)
const { people, ages, cities } = rules
const opts = {
  goal: 'output',
  target: 'AILab',
  person: 'Fibonacci',
  reset: true,
  busy: 70,
  bind: false,
  weights: { Fibonacci: 2, FreemanDyson: 1 }
}
const getCost = (key, level) => {
  if (key !== 'Fibonacci') return 2 ** level - 1
  let x = 1,
    y = 2,
    total = 0
  for (let i = 1; i <= level; i++) {
    total += x
    ;[x, y] = [y, x + y]
  }
  return total
}
function wisdom(k, n) {
  let sum = 0
  for (let j = 1; j <= n; j++) sum += getCost(k, j)
  return sum
}
function timeless(k, n) {
  let sum = 0
  for (let j = 1; j <= n; j++) sum += wisdom(k, j)
  return sum
}
function replay(s, p, options) {
  const g = structuredClone(s.inv),
    regular = (k) => people[k].t === 0 && !people[k].c
  const pay = (k, n) => {
    assert.ok(g[k].n >= n, 'negative ' + k)
    g[k].n -= n
  }
  let fees = 0
  for (const k of solver.ids)
    if (regular(k)) {
      const item = g[k]
      if (p.resetBodies) {
        item.n += getCost(k, item.l)
        item.l = 0
      }
      if (p.resetWisdom) item.n += wisdom(k, s.age[people[k].a]) + timeless(k, s.tw)
    }
  for (const x of p.ops) {
    const { src, food, to, n } = x
    assert.equal(x.pre[0], g[src].n)
    assert.equal(x.pre[2], g[to].n)
    if (food) {
      assert.equal(people[food].a, people[src].a)
      assert.equal(people[src].t, 2)
      assert(!options.protected?.includes(food))
      assert.equal(people[to].a, people[src].a + 1)
      pay(food, n)
      fees += n
    } else {
      assert.equal(people[src].t, 1)
      assert.notEqual(people[to].t, 1)
      assert.equal(people[src].a, people[to].a)
    }
    pay(src, n)
    g[to].n += n
    if (!g[to].owned && solver.ids.includes(to)) {
      g[to].l = 1
      pay(to, 1)
    }
    g[to].owned = true
    assert.equal(g[to].n, x.post[2])
  }
  for (const k of p.missing) {
    assert(regular(k) && options.reset && g[k].l === 1)
    g[k].n++
    g[k].l = 0
  }
  for (let t = p.fromTw + 1; t <= p.t; t++) for (const k of solver.ids) if (regular(k)) pay(k, wisdom(k, t))
  for (let i = 0; i < ages.length; i++)
    for (let a = p.fromAge[i] + 1; a <= p.a[i]; a++)
      for (const k of solver.byAge[i]) if (regular(k)) pay(k, getCost(k, a))
  for (const k of solver.ids) {
    const item = g[k]
    for (;;) {
      const next = getCost(k, item.l + 1) - getCost(k, item.l)
      if (item.n < next) break
      pay(k, next)
      item.l++
    }
  }
  if (!options.reset) {
    assert(p.t >= s.tw)
    p.a.forEach((x, i) => assert(x >= s.age[i]))
  }
  for (const k of solver.all) {
    assert.equal(g[k].n, p.remaining[k], k)
    assert.equal(g[k].l, p.l[k], k)
    if (!regular(k) || !options.reset || options.hold) assert(g[k].l >= s.inv[k].l)
  }
  assert.equal(fees, p.promotions)
  assert.equal(p.total + fees, s.sum)
  if (options.limit != null) assert(fees <= options.limit)
}
let checks = 0
function verify(s, opts) {
  const results = solver.compute(s, opts)
  for (const p of results.plans) {
    replay(s, p, opts)
    checks++
  }
  assert.equal(results.plans[0].ops.length, 0)
  assert.equal(results.plans[1].promotions, 0)
  return results
}
assert.equal(solver.all.length, 152)
assert.equal(Object.keys(cities).length, 18)
assert.equal(solver.normal.flat().length, 96)
assert.equal(solver.price('Socrates')[2][8], 968)
assert.equal(solver.price('Fibonacci')[1][8], 212)
assert.throws(() => solver.normalize({ current: {} }))
assert.throws(() => solver.normalize({ options: { greatPeople: { Fibonacci: -11 } } }))
let seed = 7182
function rnd(n) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed % n
}
for (const city of Object.keys(cities)) {
  const greatPeople = {}
  for (const [k, g] of Object.entries(people)) {
    if (g.c && g.c !== city) continue
    greatPeople[k] = { level: [1, 2].includes(g.t) ? 0 : rnd(4) + 2, amount: rnd(15) }
  }
  let buildings = Object.keys(rules.buildings).filter((k) => rules.buildings[k].c === city)
  const tiles = buildings.map((type, i) => [
    i,
    { building: { type, status: 'completed', capacity: 1, level: 2 } }
  ])
  tiles.push([256, { building: { type: 'House', status: 'completed', capacity: 1, level: 2 } }])
  const s = solver.normalize({
    options: { greatPeople },
    current: { city, tiles, unlockedTech: { Future: true } }
  })
  assert.equal(s.city, city)
  for (let goal of solver.goalLabels) {
    const options = {
      ...opts,
      goal,
      target: s.target || 'House',
      bind: true,
      reset: rnd(3) > 0,
      hold: !rnd(5),
      conditional: true,
      protected: ['Fibonacci', 'ChesterWNimitz'],
      limit: rnd(2) ? rnd(30) : null
    }
    verify(s, options)
  }
}
// Exhaustively compare small inventories with an independent collection of legal
// one-step transformations. Two normal people per age, two adjacent eras.
const subset = new Set([
  'Aeschylus',
  'Socrates',
  'Plato',
  'AshokaTheGreat',
  'Justinian',
  'Fibonacci',
  'Saladin'
])
const smallRules = {
  ...rules,
  people: Object.fromEntries(Object.entries(people).filter(([k]) => subset.has(k)))
}
for (let i = 0; i < 9; i++)
  if (![2, 3].includes(i)) smallRules.people['empty' + i] = { n: 'empty', a: i, t: 0 }
const small = make(smallRules)
function brute(x, limit, w, weights) {
  const level = (q, k) => {
    let n = 0
    while (getCost(k, n + 1) <= q) n++
    return n
  }
  const all = [x],
    seen = new Set()
  let max = -1
  for (const v of all) {
    const code = v.join('-')
    if (seen.has(code)) continue
    seen.add(code)
    const [a, b, c, d, j, f, k, left] = v
    let value = 0
    for (const [u, vv, key, key2] of [
      [a, b, 'Aeschylus', 'Socrates'],
      [j, f, 'Justinian', 'Fibonacci']
    ]) {
      let local = 0
      for (let z = 0; wisdom(key, z) <= u && wisdom(key2, z) <= vv; z++) {
        local = Math.max(
          local,
          (z + level(u - wisdom(key, z), key)) * weights[key] +
            (z + level(vv - wisdom(key2, z), key2)) * weights[key2]
        )
      }
      value += local
    }
    max = Math.max(max, value)
    if (!w) continue
    if (c > 0)
      for (const i of [0, 1, 3]) {
        let q = v.slice()
        q[2]--
        q[i]++
        all.push(q)
      }
    if (k > 0)
      for (const i of [4, 5]) {
        let q = v.slice()
        q[6]--
        q[i]++
        all.push(q)
      }
    if (left && d > 0)
      for (const i of [0, 1, 2, 3]) {
        let q = v.slice()
        q[3]--
        if (!q[i]) continue
        q[i]--
        q[6]++
        q[7]--
        all.push(q)
      }
  }
  return max
}
let exhaustive = 0
for (let t = 0; t < 70; t++) {
  const weights = { Aeschylus: rnd(5), Socrates: rnd(5), Justinian: rnd(6), Fibonacci: 1 + rnd(4) }
  const nums = [rnd(6), rnd(6), rnd(4), rnd(4), rnd(5), rnd(5), rnd(4)]
  const gp = Object.fromEntries([...subset].map((k, i) => [k, { level: 0, amount: nums[i] }]))
  const limit = rnd(4),
    s = small.normalize({ options: { greatPeople: gp } })
  const out = small.compute(s, { goal: 'custom', weights, reset: true, limit })
  for (let i = 0; i < 3; i++) {
    const l = i === 2 ? limit : 0
    assert.equal(
      out.plans[i].score / 10000,
      brute([...nums, l], l, i !== 0, weights),
      JSON.stringify({ nums, weights, l, i })
    )
    exhaustive++
  }
}
console.log(
  '18 cities, 10 objectives, ' +
    checks +
    ' transaction replays, ' +
    exhaustive +
    ' exhaustive comparisons passed'
)
assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
const fixture = {
  current: {
    city: 'Canadian',
    adaptiveGreatPeople: { $type: 'Map', value: [['SidMeier', 'AILab']] },
    tiles: {
      $type: 'Map',
      value: ['DysonSphere', 'StellarEngine', 'Habitat67', 'AILab'].map((type, i) => [
        i,
        { building: { type, level: 1, status: 'completed', capacity: 1 } }
      ])
    }
  },
  options: {
    greatPeople: {
      StephenHawking: { amount: 3, level: 0 },
      ElvisPresley: { amount: 4, level: 0 },
      YuriGagarin: { amount: 2, level: 0 },
      NeilArmstrong: { amount: 4, level: 2 }
    }
  }
}
const bytes = Buffer.from(JSON.stringify(fixture))
for (const blob of [
  bytes,
  deflateRawSync(bytes),
  gzipSync(bytes),
  deflateSync(bytes),
  deflateRawSync(bytes).toString('base64')
]) {
  assert.deepEqual(await readCivFile(new Blob([blob])), fixture)
}
await assert.rejects(readCivFile(new Blob(['not a save'])), /read/)
const ca = solver.normalize(fixture)
assert.equal(ca.target, 'AILab')
const coeff = solver.coefficients(ca, opts)
assert.equal(coeff.direct.FreemanDyson, 20000)
assert.equal(coeff.direct.GeoffreyHinton, 10000)
assert.equal(coeff.direct.SidMeier, 10000)
assert.equal(solver.coefficients(ca, { ...opts, birthday: '02-24' }).direct.SidMeier, 20000)
assert.equal(solver.coefficients(ca, { ...opts, birthday: '02-24' }).direct.FreemanDyson, 20000)
const cases = [0, 1, 2, 3, 4, 5].map((limit) => verify(ca, { ...opts, limit }).plans[2])
// Three Hawking shards buy Dyson 2 or one level each for Dyson, Sid and Hinton.
assert.equal(cases[0].score, 40000)
assert(cases.every((x, i) => !i || x.score >= cases[i - 1].score))
// Eight shards can buy 2/2/1 (3 + 3 + 1). Another level needs a ninth shard.
assert.equal(cases.at(-1).score, 70000)
console.log('Import formats, locales, birthday and capped promotions passed')
