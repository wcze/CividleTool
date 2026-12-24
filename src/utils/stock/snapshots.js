import { cost, defs, virtual } from './rules.js'

function mapEntries(v) {
  if (v instanceof Map) return v.entries()
  if (v?.$type === 'Map') return v.value
  return Array.isArray(v) ? v : Object.entries(v ?? {})
}

export const dict = () => Object.create(null)
export function add(obj, k, value) {
  obj[k] = (obj[k] ?? 0) + value
}
const keys = Object.keys
const recipes = (k) => new Set([...keys(defs[k]?.input || {}), ...keys(defs[k]?.output || {})])
const value = (n) => (Number.isFinite(n) ? n : 0)

// Retain only the fields used by the model. Identity is an in-memory cohort
// marker, never a part of the displayed, downloaded or persisted results.
export function snapshot(save, stamp) {
  const c = save?.current
  if (
    !c?.city ||
    typeof c.city !== 'string' ||
    !Number.isSafeInteger(c.tick) ||
    c.tick < 0 ||
    !Number.isFinite(stamp)
  )
    throw Error('badSave')
  const stock = dict(),
    total = dict(),
    tiles = new Map(),
    units = dict(),
    sites = dict()
  const owners = new Map(),
    jobs = []
  for (const [xy, tile] of mapEntries(c.tiles)) {
    const b = tile?.building
    if (!b) continue
    const k = b.type,
      l = b.level,
      goal = b.desiredLevel ?? l
    if (
      typeof k !== 'string' ||
      !Number.isInteger(l) ||
      l < 0 ||
      l > 1000 ||
      !Number.isInteger(goal) ||
      goal < 0 ||
      goal > 1000
    )
      throw Error('badSave')
    const done = b.status === 'completed'
    const capacity = value(b.capacity ?? 1)
    const resources = dict()
    for (const [r, n] of Object.entries(b.resources ?? {})) {
      resources[r] = value(n)
      add(total, r, resources[r])
      if (done) add(stock, r, resources[r])
    }
    const item = {
      k,
      l,
      goal,
      resources,
      capacity,
      status: b.status,
      special: !!(b.tradition || b.religion),
      paused: new Set()
    }
    tiles.set(Number(xy), item)
    if (!done) {
      for (const [r, flag] of mapEntries(b.suspendedInput)) if (flag === 1) item.paused.add(r)
      if (b.status === 'building' || b.status === 'upgrading') jobs.push(item)
      continue
    }
    if (!(b.resourceImportOptions & 1)) {
      for (const [r, order] of mapEntries(b.resourceImports))
        add(stock, r, -Math.min(Math.max(0, resources[r] ?? 0), Math.max(0, value(order?.cap))))
    }
    if (capacity > 0) {
      if (!units[k])
        for (const r of recipes(k)) {
          if (virtual.has(r)) continue
          if (!owners.has(r)) owners.set(r, new Set())
          owners.get(r).add(k)
        }
      add(units, k, Math.max(l, 1) * capacity)
      add(sites, k, capacity)
    }
  }
  if (!tiles.size || tiles.size > 50000) throw Error('badSave')
  return {
    stamp,
    tick: c.tick,
    city: c.city,
    cohort: save.options?.userId ?? null,
    speed: value(c.speedUp) || 1,
    offline: !!c.isOffline,
    free: c.unlockedUpgrades?.QuantumGravity ? 2 : 1,
    greedy: !!save.options?.greedyTransport,
    stock,
    total,
    tiles,
    units,
    sites,
    owners,
    jobs
  }
}

export function related(a, b) {
  if (a.city !== b.city || a.cohort !== b.cohort || a.tick >= b.tick) return false
  const dt = b.stamp - a.stamp
  if (dt <= 0 || dt >= 14400 || b.tick - a.tick > (dt + 120) * 16) return false
  let overlap = 0
  for (const [xy, t] of a.tiles) if (b.tiles.get(xy)?.k === t.k) overlap++
  return overlap >= 0.8 * Math.max(a.tiles.size, b.tiles.size)
}

export function history(samples) {
  if (!samples.length) return []
  const ordered = samples.slice().sort((a, b) => b.stamp - a.stamp || b.tick - a.tick)
  const newest = ordered[0],
    series = [newest]
  for (const s of ordered.slice(1)) {
    const prev = series.at(-1)
    if (related(s, newest) && s.tick < prev.tick && s.stamp < prev.stamp) series.push(s)
    if (series.length >= 11) break
  }
  return series.reverse()
}

function median(a) {
  const b = a.slice().sort((x, y) => x - y),
    mid = Math.floor(b.length / 2)
  return b.length % 2 ? b[mid] : (b[mid - 1] + b[mid]) / 2
}
function importing(b, greedy) {
  const target = greedy && !defs[b.k].builder ? Math.max(b.l + 1, b.goal) : b.l + 1
  return Object.entries(cost(b.k, b.l, target))
    .filter(([r, x]) => !b.paused.has(r) && (b.resources[r] ?? 0) < x)
    .map(([r]) => r)
}
function push(o, k, n) {
  ;(o[k] ??= []).push(n)
}
function observe(a, b) {
  const samples = dict(),
    paid = dict(),
    dt = b.tick - a.tick
  for (const [xy, v] of b.tiles) {
    const u = a.tiles.get(xy),
      k = v.k,
      rule = defs[k]
    if (!u || u.k !== k || !rule) continue
    if (v.l > u.l) for (const [r, n] of Object.entries(cost(k, u.l, v.l))) add(paid, r, n)
    if (
      v.l !== u.l ||
      v.goal !== u.goal ||
      v.status !== u.status ||
      !['building', 'upgrading'].includes(v.status)
    )
      continue
    const slots = importing(v, b.greedy)
    if (!slots.length || slots.join('|') !== importing(u, a.greedy).join('|')) continue
    const scale = Math.max(v.l, 1) * (rule.builder || 1)
    for (const r of slots) {
      const moved = (v.resources[r] ?? 0) - (u.resources[r] ?? 0)
      if (moved > 0 && a.stock[r] > 0 && b.stock[r] > 0)
        push(samples, k, (moved * slots.length) / (dt * scale))
    }
  }
  const flows = dict()
  for (const k of new Set([...keys(a.total), ...keys(b.total), ...keys(paid)])) {
    flows[k] = ((a.total[k] ?? 0) - (b.total[k] ?? 0) - (paid[k] ?? 0)) / dt
  }
  return { samples, flows }
}

export function rescale(rate, recipe, oldUnits, oldCount, units, count) {
  if (recipe && oldCount && rate >= recipe * oldUnits) {
    const bonus = (rate / recipe - oldUnits) / oldCount
    return recipe * (units + bonus * count)
  }
  return (rate * units) / oldUnits
}

export function calibrate(series) {
  const last = series.at(-1),
    work = dict(),
    history = dict(),
    capacity = dict(),
    flows = dict(),
    notes = []
  let intervals = 0
  for (let i = 1; i < series.length; i++) {
    const a = series[i - 1],
      b = series[i]
    if (b.tick - a.tick < 20) continue
    intervals++
    const obs = observe(a, b)
    for (const [k, list] of Object.entries(obs.samples)) push(work, k, median(list))
    for (const [r, raw] of Object.entries(obs.flows)) {
      const owners = last.owners.get(r)
      if (!owners) continue
      let v = raw
      if (owners.size === 1) {
        const [k] = owners
        if (!a.units[k] || a.units[k] !== b.units[k] || a.sites[k] !== b.sites[k]) continue
        v = rescale(raw, defs[k].input[r], a.units[k], a.sites[k], last.units[k], last.sites[k])
      }
      push(history, r, v)
    }
  }
  const wonders = keys(work)
    .filter((k) => defs[k].builder)
    .map((k) => median(work[k].slice(-3)))
  const shared = wonders.length ? median(wonders) : median(Object.values(work).map(median))
  for (const k of new Set(last.jobs.map((b) => b.k))) {
    if (!defs[k] || !keys(defs[k].cost).length) notes.push(['noCost', k])
    else if (defs[k].builder && wonders.length) capacity[k] = shared
    else if (work[k]) capacity[k] = median(work[k].slice(-4))
    else if (shared > 0) capacity[k] = shared
    else notes.push(['noBuilder', k])
  }
  for (const [r, set] of last.owners) {
    const samples = history[r]?.slice(-7)
    if (!samples?.length) {
      notes.push(['noFlow', r])
      continue
    }
    const owners = [...set],
      input = owners.some((k) => defs[k].input[r]),
      output = owners.some((k) => defs[k].output[r])
    let rate = median(samples)
    if (input && !output) {
      const positive = samples.filter((v) => v > 1e-4)
      rate = positive.length ? median(positive) : 0
      if (!positive.length) notes.push(['stopped', r])
    }
    if (output && !input) rate = Math.min(0, rate)
    if (Math.abs(rate) > 1e-4) flows[r] = rate
  }
  const ai = Object.entries(defs.AILab.input)
  if (ai.every(([r]) => last.owners.get(r)?.size === 1 && last.owners.get(r).has('AILab'))) {
    const ratios = ai.filter(([r]) => flows[r] > 0).map(([r, n]) => flows[r] / n)
    if (ratios.length >= 2) for (const [r, n] of ai) flows[r] = median(ratios) * n
  }
  for (const k of new Set([...last.tiles.values()].map((b) => b.k))) if (!defs[k]) notes.push(['unknown', k])
  if (intervals < 3) notes.push(['short'])
  return { capacity, flows, notes, intervals }
}
