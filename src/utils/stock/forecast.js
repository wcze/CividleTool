import { defs, cost, virtual } from './rules.js'
import { add, dict, rescale, calibrate } from './snapshots.js'

const EPS = 1e-6
const boosts = { FutureCircularCollider: 6, LargeHadronCollider: 6, PalmJumeirah: 2 }
const colliders = new Set(['FutureCircularCollider', 'LargeHadronCollider'])

export function clock(start, end, speed, free, warp) {
  if (!Number.isFinite(end) || !Number.isFinite(speed) || speed <= 0 || speed > 16 || end <= start)
    throw Error('invalid')
  const duration = end - start,
    after = Math.min(speed, free)
  const fast = speed > free ? Math.min(duration, Math.max(0, warp) / (speed - free)) : duration
  const ticks = fast * speed + (duration - fast) * after
  const timeAt = (t) => start + Math.min(t, fast * speed) / speed + Math.max(0, t - fast * speed) / after
  return { start, end, speed, free, fast, duration, ticks, after, timeAt }
}

export function roundUp(n) {
  if (n <= EPS) return 0
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1)
  return Math.ceil(n / unit - 1e-10) * unit
}

// Jump between input caps, level completions and shared builder changes.
// Inventory held at a work site is only available to that particular job.
export function* schedule(b, multiplier, greedy, until, bonuses, emit) {
  let t = 0,
    index = 0,
    level = b.l
  const rule = defs[b.k],
    target = Math.max(level + 1, b.goal)
  const held = Object.assign(dict(), b.resources),
    paused = new Set(b.paused)
  const remaining = (recipe) =>
    Object.entries(recipe)
      .map(([r, n]) => [r, n - (held[r] ?? 0), n])
      .filter(([, left, n]) => left > Math.max(EPS, n * 1e-12))
  const prefetch = greedy && !rule.builder
  while (t < until && level < target) {
    while (index < bonuses.length && bonuses[index].t <= t + EPS) multiplier += bonuses[index++].gain
    const due = cost(b.k, level),
      left = remaining(due)
    if (!left.length) {
      for (const [r, n] of Object.entries(due)) add(held, r, -n)
      paused.clear()
      yield { t, level: ++level }
      t++
      continue
    }
    // A cumulative greedy cap is relative to the current level.
    const slots = (prefetch ? remaining(cost(b.k, level, target)) : left).filter(([r]) => !paused.has(r))
    if (!slots.length || multiplier <= 0) return
    const rate = (multiplier * Math.max(1, level) * (rule.builder || 1)) / slots.length
    if (!Number.isFinite(rate) || rate <= 0) throw Error('badSave')
    let step = Math.min(...slots.map(([, n]) => n)) / rate
    if (left.every(([r]) => !paused.has(r))) step = Math.min(step, Math.max(...left.map(([, n]) => n)) / rate)
    const end = Math.min(until, t + step, bonuses[index]?.t ?? until)
    if (end <= t) return
    for (const [r] of slots) {
      emit(r, t, end, rate)
      add(held, r, rate * (end - t))
    }
    t = end
  }
}

function changes(jobs, capacity, greedy, until) {
  const drivers = jobs.filter((b) => Object.hasOwn(boosts, b.k))
  const result = []
  // At most one outstanding arrival per driver. Re-evaluate later completions
  // after each earlier one, including simultaneous upgrades.
  while (drivers.length) {
    const next = []
    for (const b of drivers) {
      for (const { t } of schedule(b, capacity[b.k], greedy, until, result, () => {})) {
        if (!result.length || t > result.at(-1).t + EPS) {
          next.push({ t, k: b.k, gain: boosts[b.k] })
          break
        }
      }
    }
    if (!next.length) break
    const first = Math.min(...next.map((x) => x.t))
    result.push(...next.filter((x) => x.t <= first + EPS))
  }
  return result
}

export function summarize(resource, available, events, built, timer, margin) {
  const stock = Math.max(0, available)
  let prev = 0,
    rate = 0,
    used = 0,
    demand = 0,
    empty = null
  events.set(timer.ticks, events.get(timer.ticks) ?? 0)
  for (const [t, change] of [...events].sort((a, b) => a[0] - b[0])) {
    const next = used + rate * (t - prev)
    if (empty === null && rate > 0 && next > stock + EPS)
      empty = timer.timeAt(prev + Math.max(0, stock - used) / rate)
    demand = Math.max(demand, next)
    used = next
    prev = t
    rate += change
  }
  const missing = demand - stock > EPS ? demand - stock : 0
  const order = roundUp(demand * (1 + margin) - stock)
  if (![demand, missing, order, built, stock].every(Number.isFinite)) throw Error('badSave')
  return { resource, stock, demand, missing, order, empty, built, production: used - built }
}

export function forecast(
  series,
  end,
  { speed = 0, margin = 0.03, now = Date.now() / 1000, calibration } = {}
) {
  const s = series.at(-1)
  if (!s || !Number.isFinite(margin) || margin < 0 || margin > 1) throw Error('invalid')
  const stale = now - s.stamp > 180 || s.stamp > now + 30 || s.offline
  const timer = clock(stale ? now : s.stamp, end, speed || s.speed, s.free, s.stock.Warp || 0)
  const { capacity, flows, intervals, notes: base } = calibration ?? calibrate(series)
  const notes = [...base],
    events = new Map(),
    built = dict(),
    upgrades = dict()
  if (stale) notes.push(['stale'])
  const jobs = s.jobs.filter((b) => {
    if (b.special) {
      notes.push(['special', b.k])
      return false
    }
    return capacity[b.k] > 0
  })
  const bonuses = changes(jobs, capacity, s.greedy, timer.ticks)
  function change(r, t, n) {
    if (!events.has(r)) events.set(r, new Map())
    const changes = events.get(r)
    changes.set(t, (changes.get(t) || 0) + n)
  }
  function emit(r, from, to, rate) {
    change(r, from, rate)
    change(r, to, -rate)
    add(built, r, (to - from) * rate)
  }
  for (const [r, n] of Object.entries(flows)) change(r, 0, n)
  for (const b of jobs) {
    for (const { t, level } of schedule(b, capacity[b.k], s.greedy, timer.ticks, bonuses, emit)) {
      add(upgrades, b.k, 1)
      if (level < b.goal || b.capacity <= 0) continue
      const d = defs[b.k]
      for (const r of new Set([...Object.keys(d.input), ...Object.keys(d.output)])) {
        if (virtual.has(r)) continue
        const owners = s.owners.get(r)
        if (owners?.size === 1 && owners.has(b.k) && s.units[b.k] && r in flows) {
          change(
            r,
            t,
            rescale(flows[r], d.input[r], s.units[b.k], s.sites[b.k], level * b.capacity, b.capacity)
          )
        } else if (d.input[r]) notes.push(['restart', b.k, r])
      }
    }
  }
  for (const { t, k } of bonuses) {
    if (!colliders.has(k) || t >= timer.ticks) continue
    for (const [r, n] of Object.entries(defs.AILab.input)) {
      const owners = s.owners.get(r)
      if (owners?.size === 1 && owners.has('AILab') && flows[r] > 0) change(r, t, s.sites.AILab * n)
    }
  }
  const rows = []
  for (const k of new Set([...events.keys(), ...Object.keys(s.stock).filter((k) => s.stock[k] > 0)])) {
    if (!virtual.has(k))
      rows.push(summarize(k, s.stock[k] ?? 0, events.get(k) ?? new Map(), built[k] ?? 0, timer, margin))
  }
  rows.sort(
    (a, b) =>
      (a.empty ?? Infinity) - (b.empty ?? Infinity) ||
      b.order - a.order ||
      b.demand - a.demand ||
      a.resource.localeCompare(b.resource)
  )
  return {
    rows,
    timer,
    upgrades,
    intervals,
    notes: [...new Map(notes.map((n) => [JSON.stringify(n), n])).values()]
  }
}
