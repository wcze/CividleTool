import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { snapshot, history, related, calibrate, rescale } from '../src/utils/stock/snapshots.js'
import { clock, schedule, roundUp, summarize, forecast } from '../src/utils/stock/forecast.js'
import { cost, defs } from '../src/utils/stock/rules.js'
import zh from '../src/i18n/locales/stock.zh.js'
import en from '../src/i18n/locales/stock.en.js'

const epoch = 1700000000
function building(type, resources, level = 1, goal = level, other = {}) {
  return {
    type,
    resources,
    level,
    desiredLevel: goal,
    status: goal > level ? 'upgrading' : 'completed',
    capacity: 1,
    ...other
  }
}
function save(tick, ...buildings) {
  return snapshot(
    {
      current: {
        city: 'Canadian',
        tick,
        speedUp: 2,
        unlockedUpgrades: { QuantumGravity: true },
        tiles: { $type: 'Map', value: buildings.map((b, i) => [i, { building: b }]) }
      },
      options: { greedyTransport: true }
    },
    epoch + tick / 2
  )
}
test('UI dictionaries cover both the table and the CSV headings', () => {
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
  const source = readFileSync(new URL('../src/views/tools/StockForecast.vue', import.meta.url), 'utf8')
  const keys = ['resource', 'empty', 'stock', 'demand', 'built', 'production', 'missing', 'order']
  for (const m of source.matchAll(/\btr\('([A-Za-z]+)'/g)) keys.push(m[1])
  for (const k of keys) assert.ok(zh[k] && en[k], k)
})
test('reserved imports and construction stock stay out of available inventory', () => {
  const a = save(
    0,
    building('Warehouse', { Radio: 200 }, 1, 1, { resourceImports: { Radio: { cap: 80 } } }),
    building('AILab', { Radio: 70 }, 1, 2)
  )
  assert.equal(a.stock.Radio, 120)
  assert.equal(a.total.Radio, 270)
  assert.equal(a.free, 2)
  assert.throws(() => snapshot({ current: {} }, epoch), /badSave/)
})
test('reject different accounts, maps, duplicate and rolled-back snapshots', () => {
  const a = save(0, building('Warehouse', {}))
  const b = save(60, building('Warehouse', {}))
  const c = save(120, building('Warehouse', {}))
  assert(!related({ ...a, cohort: 'other' }, b))
  assert(!related(save(10, building('Condo', {})), b))
  assert(!related({ ...a, stamp: b.stamp + 10 }, b))
  assert.deepEqual(
    history([b, c, a, b]).map((s) => s.tick),
    [0, 60, 120]
  )
  assert(!calibrate([c]).intervals)
  assert(calibrate([save(100, building('AILab', {}, 1, 2))]).notes.some((n) => n[0] === 'noBuilder'))
})
test('median ignores one-off trades and rescales the recipe', () => {
  const list = Array.from({ length: 7 }, (_, i) => {
    const n = 1000 - 60 * i
    return save(
      60 * i,
      building('AILab', { Radio: n, Supercomputer: 2 * n, Internet: n + (i >= 3 ? 1e5 : 0) })
    )
  })
  assert.equal(calibrate(list).flows.Internet, 1)
  assert.equal(rescale(22, 2, 1, 1, 41, 2), 122)
})
test('time warp and clock validation', () => {
  const t = clock(100, 200, 4, 2, 60)
  assert.deepEqual([t.fast, t.ticks, t.timeAt(120), t.timeAt(260)], [30, 260, 130, 200])
  assert.equal(clock(0, 120, 2, 2, 0).ticks, 240)
  assert.throws(() => clock(200, 100, 2, 2, 0))
})
test('manual pauses, greedy prefetch and redistribution', () => {
  function run(resources, goal, greedy, end, paused = []) {
    const b = save(
      0,
      building('AILab', resources, 1, goal, { suspendedInput: { $type: 'Map', value: paused } })
    ).jobs[0]
    const totals = {}
    const events = [
      ...schedule(b, 3, greedy, end, [], (k, a, z, r) => {
        totals[k] = (totals[k] || 0) + r * (z - a)
      })
    ]
    return { totals, events }
  }
  assert.deepEqual(run({ Radio: 30 }, 2, false, 100, [['Internet', 1]]).totals, { Supercomputer: 60 })
  assert.deepEqual(run({ Radio: 20, Internet: 10 }, 2, true, 200), {
    totals: { Internet: 20, Supercomputer: 60, Radio: 10 },
    events: [{ t: 30, level: 2 }]
  })
  assert(run({}, 3, true, 35).totals.Radio > run({}, 3, false, 35).totals.Radio)
  assert.deepEqual(run({}, 3, true, 500).totals, cost('AILab', 1, 3))
})
test('peak need accounts for recovery, exact coverage and reserve-only orders', () => {
  const timer = clock(0, 100, 1, 1, 0)
  const row = summarize(
    'Water',
    20,
    new Map([
      [0, 10],
      [5, -30]
    ]),
    0,
    timer,
    0.03
  )
  assert.deepEqual([row.demand, row.missing, row.order, row.empty], [50, 30, 32, 2])
  const reserve = summarize('Water', 1000, new Map([[0, 10]]), 0, timer, 0.03)
  assert.deepEqual([reserve.missing, reserve.order, reserve.empty], [0, 30, null])
  assert.equal(roundUp(600001000000), 610000000000)
})
test('stalled wonder still needs materials', () => {
  function sample(t) {
    return save(
      t,
      building('Warehouse', { Faith: 1e9 }),
      building('SantaClausVillage', { Faith: t * 120 }, 12, 13),
      building('WorldTradeOrganization', {}, 22, 23)
    )
  }
  const b = sample(100)
  const r = forecast([sample(0), b], b.stamp + 60, { now: b.stamp })
  const row = r.rows.find((x) => x.resource === 'MutualFund')
  assert(row.order > 0)
  assert.equal(row.empty, b.stamp)
})
test('completed factory restarts and pays construction only once', () => {
  const s = save(10, building('AILab', {}, 1, 2), building('AILab', {}, 2))
  const calibration = { capacity: { AILab: 3 }, flows: { Internet: 2 }, notes: [], intervals: 1 }
  const r = forecast([s], s.stamp + 50, { now: s.stamp, calibration })
  const row = r.rows.find((x) => x.resource === 'Internet')
  assert.equal(row.built, 30)
  assert.equal(row.production, 2 * 100 + 2 * (100 - 40))
})
test('a collider upgrade increases the remaining construction rate', () => {
  const k = 'FutureCircularCollider',
    s = save(0, building(k, {}, 1, 3))
  const duration = (n) => Object.values(cost(k, n)).reduce((a, b) => a + b, 0) / n / defs[k].builder
  const target = duration(1) / 1000 + 1 + duration(2) / 1006
  const calibration = { capacity: { [k]: 1000 }, flows: {}, notes: [], intervals: 1 }
  const run = (duration) => forecast([s], s.stamp + duration, { now: s.stamp, speed: 1, calibration })
  assert.equal(run(target - 0.01).upgrades[k], 1)
  assert.equal(run(target + 0.01).upgrades[k], 2)
})
test('stale timestamps rebase without leaking the original save', () => {
  const s = save(0, building('Warehouse', { Warp: 10 }))
  const r = forecast([s], epoch + 500, { now: epoch + 400 })
  assert.equal(r.timer.ticks, 200)
  assert(r.notes.some(([key]) => key === 'stale'))
  assert(!r.rows.some((row) => row.resource === 'Warp'))
})
