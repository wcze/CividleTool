/* CivIdle 1022. This solver only consumes normalized inventory and numeric map features.
   No game saves, account identifiers or external services are bundled. */
export function createPlanner(rules) {
  'use strict'
  const { ages, cities, people, buildings, tech } = rules
  const entries = Object.entries,
    keys = Object.keys,
    has = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k)
  const all = keys(people),
    ids = all.filter((k) => ![1, 2].includes(people[k].t))
  const clock = () => (typeof performance === 'object' ? performance.now() : Date.now())
  const byAge = ages.map((k, i) => ids.filter((p) => people[p].a === i))
  const eligible = (k) => people[k].t === 0 && !people[k].c
  const normal = byAge.map((a) => a.filter(eligible))
  const card = (t) => ages.map((k, i) => all.find((p) => people[p].a === i && people[p].t === t))
  const wild = card(1),
    promote = card(2)
  const goalLabels = [
    'output',
    'builder',
    'science',
    'happy',
    'transport',
    'storage',
    'worker',
    'effective',
    'person',
    'custom'
  ]
  const mapOf = (x) =>
    x instanceof Map
      ? x
      : new Map(
          x?.$type === 'Map' && Array.isArray(x.value) ? x.value : Array.isArray(x) ? x : entries(x || {})
        )
  const setOf = (x) =>
    x instanceof Set ? x : new Set(x?.$type === 'Set' ? x.value : Array.isArray(x) ? x : [])
  function valid(test, why) {
    if (!test) throw new Error(why)
  }
  function amount(x, limit = 1e12) {
    if (x === undefined || x === null) return 0
    valid(Number.isSafeInteger(x) && x >= 0 && x <= limit, 'invalid')
    return x
  }
  function costs(fib) {
    let a = 1,
      b = 2
    const table = [0],
      aw = [0],
      tw = [0]
    for (let i = 1; i <= 71; i++) {
      table.push(table[i - 1] + (fib ? a : 2 ** (i - 1)))
      aw.push(aw[i - 1] + table[i])
      tw.push(tw[i - 1] + aw[i])
      ;[a, b] = [b, a + b]
    }
    return [table, aw, tw]
  }
  const ordinary = costs(false),
    fibonacci = costs(true)
  const price = (k) => (k === 'Fibonacci' ? fibonacci : ordinary)
  function top(arr, n) {
    let i = 0
    while (i < 70 && arr[i + 1] <= n) i++
    return i
  }
  function share(k, aw, tw) {
    const p = price(k)
    return eligible(k) ? p[1][aw] + p[2][tw] : 0
  }
  function normalize(data) {
    const o = data?.options ?? data,
      c = data?.current || {}
    valid(o && o.greatPeople && typeof o.greatPeople === 'object' && !Array.isArray(o.greatPeople), 'missing')
    if (!data?.options)
      valid(
        has(o, 'ageWisdom') ||
          has(o, 'timelessWisdom') ||
          Object.values(o.greatPeople).some(
            (g) => g && typeof g === 'object' && has(g, 'level') && has(g, 'amount')
          ),
        'missing'
      )
    const tw = amount(o.timelessWisdom, 40)
    const age = ages.map((a) => amount(o.ageWisdom?.[a], 40))
    let inv = {},
      budget = {},
      sum = 0,
      left = 0,
      level = 0,
      unknown = keys(o.greatPeople).filter((k) => !has(people, k))
    for (const k of all) {
      let item = o.greatPeople[k]
      if (item != null)
        valid(typeof item === 'object' && (has(item, 'amount') || has(item, 'level')), 'missing')
      const n = amount(item?.amount),
        l = amount(item?.level, k === 'Fibonacci' ? 62 : 40)
      if ([1, 2].includes(people[k].t)) valid(l === 0, 'invalid')
      const a = people[k].a
      inv[k] = { l, n, owned: !!item }
      budget[k] = n + price(k)[0][l] + share(k, age[a], tw)
      if (!item && eligible(k) && (tw || age[a])) throw new Error('incomplete')
      sum += budget[k]
      left += n
      level += l + (eligible(k) ? age[a] + tw : 0)
    }
    valid(Number.isSafeInteger(sum) && sum <= 5e13, 'invalid')
    valid(!unknown.length || all.some((k) => inv[k].owned), 'version')
    const tiles = mapOf(c.tiles),
      adaptive = {},
      w = {},
      count = {},
      spot = {},
      selected = {},
      upgrades = {}
    for (const [k, v] of mapOf(c.adaptiveGreatPeople))
      if (typeof k === 'string' && typeof v === 'string' && has(people, k) && has(buildings, v))
        adaptive[k] = v
    for (const [k, v] of mapOf(c.unlockedUpgrades)) if (v && /^[A-Z]\w+$/.test(k)) upgrades[k] = 1
    let era = -1
    for (const [k, v] of mapOf(c.unlockedTech)) if (v && has(tech, k)) era = Math.max(era, tech[k])
    const cube = (xy) => {
      let x = xy >> 16,
        y = xy & 65535
      return [x - Math.floor(y / 2), y]
    }
    const dist = (x, y) => {
      let [q, r] = cube(x),
        [a, b] = cube(y)
      return Math.max(Math.abs(q - a), Math.abs(r - b), Math.abs(q - a + r - b))
    }
    for (let [i, t] of tiles) {
      let b = t?.building,
        k = b?.type
      if (
        !b ||
        typeof k !== 'string' ||
        !has(buildings, k) ||
        b.status === 'building' ||
        b.level < 1 ||
        t.explored === false
      )
        continue
      const def = buildings[k]
      if (has(def, 'special')) {
        if ((b.capacity === 0 && b.status !== 'upgrading') || !Number.isFinite(b.level)) continue
        w[k] = b.level
        spot[k] = Number(i)
        if (k === 'Broadway') for (const g of setOf(b.greatPeople)) if (has(people, g)) selected[g] = 1
      } else count[k] = (count[k] || 0) + 1
    }
    const ganges = [],
      hermitage = []
    for (const [i, t] of tiles) {
      const k = t?.building?.type
      if (!k || !has(buildings, k)) continue
      if (
        w.GangesRiver &&
        dist(spot.GangesRiver, Number(i)) <= (c.festival && c.city === 'Indian' ? 2 : 1) &&
        !buildings[k].worker &&
        !has(buildings[k], 'special')
      )
        ganges.push(k)
      if (w.Hermitage && dist(spot.Hermitage, Number(i)) <= 2) hermitage.push(k)
    }
    const city = has(cities, c.city) ? c.city : ''
    const W = wild.map((k) => (k ? budget[k] : 0)),
      P = promote.map((k) => (k ? budget[k] : 0))
    const suggestions = keys(count)
      .filter((k) => canTarget(k, city))
      .sort((a, b) => count[b] - count[a])
    const target =
      suggestions.find((k) => buildings[k].produces && !buildings[k].worker && !buildings[k].power) ||
      suggestions[0] ||
      ''
    return {
      inv,
      budget,
      tw,
      age,
      sum,
      left,
      level,
      city,
      unknown,
      era,
      adaptive,
      w,
      count,
      selected,
      upgrades,
      ganges: [...new Set(ganges)],
      hermitage: [...new Set(hermitage)],
      W,
      P,
      target,
      hasMap: tiles.size > 0,
      owned: all.filter((k) => inv[k].owned).length,
      pending: Array.isArray(o.greatPeopleChoicesV2) ? o.greatPeopleChoicesV2.length : 0
    }
  }
  function canTarget(k, city) {
    const b = buildings[k]
    return b && (!has(b, 'special') || k === 'SwissBank') && (!city || !b.c || b.c === city)
  }
  function coefficients(s, opt) {
    const { w, upgrades: u, era } = s
    const target = opt.target,
      goal = opt.goal,
      building = buildings[target],
      active = (k) => Number(!!w[k])
    valid(goalLabels.includes(goal), 'ledger')
    let focus = {},
      wisdom = Array(9).fill(0),
      sup = 0,
      hints = []
    const add = (k, v) => {
      if (v) focus[k] = (focus[k] || 0) + v
    }
    if (goal === 'effective') {
      for (const k of ids) add(k, 1)
    }
    if (goal === 'person') {
      valid(ids.includes(opt.person), 'ledger')
      add(opt.person, 1)
    }
    if (goal === 'custom') {
      for (const k of ids)
        if (Number.isFinite(opt.weights?.[k]) && opt.weights[k] > 0) add(k, Math.min(1000, opt.weights[k]))
      valid(keys(focus).length, 'weights')
    }
    if (goal === 'output' || goal === 'storage') {
      valid(has(buildings, target), 'ledger')
      const out = goal === 'output'
      for (const k of ids) {
        let p = people[k]
        if ((p.eff === 'output' || (out && p.eff === 'onlyOutput')) && p.b.includes(target)) add(k, p.m)
        if (
          p.t === 3 &&
          (s.adaptive[k] === target ||
            (!s.adaptive[k] &&
              opt.bind &&
              p.a === building.a &&
              !building.worker &&
              !has(building, 'special')))
        ) {
          add(k, p.m)
          if (!s.adaptive[k]) hints.push({ type: 'bind', person: k })
        }
      }
      if (out) {
        add('FreemanDyson', active('DysonSphere') + active('StellarEngine'))
        if (u.PVsNP) sup++
        if (target === 'AILab' && w.Habitat67) {
          add('GeoffreyHinton', 1)
          wisdom[8]++
        }
        if (target === 'ResearchFund' && w.NiagaraFalls) {
          add('AlbertEinstein', 1)
          wisdom[6]++
        }
        if (building.science || target === 'CloneLab') add('VeraRubin', active('MatrioshkaBrain'))
        if (building.science) add('Beethoven', active('CologneCathedral'))
        if (building.power) add('JohnBradfield', active('SydneyHarbourBridge'))
        if (s.ganges.includes(target) && building.a >= 0) wisdom[building.a]++
      } else {
        add('WilliamShepherd', active('TiangongSpaceStation') + active('InternationalSpaceStation'))
        if (u.RoomTemperatureSuperconductor) sup += 5
        if (s.hermitage.includes(target)) add('Tchaikovsky', 1)
        if (w.YangtzeRiver) add('WuZetian', 1)
      }
      if (target === 'Cosmodrome' && w.Sputnik1) wisdom[7]++
      if (goal === 'output' && target === 'AtomicFacility' && w.ManhattanProject)
        hints.push({ type: 'gandhi' })
    }
    for (const k of ids) {
      const g = people[k]
      if (g.eff === goal && ['transport', 'builder', 'happy'].includes(goal)) add(k, g.m)
      if (goal === 'science') {
        if (g.eff === 'sci') add(k, (g.m * (g.sci[0] * opt.busy + g.sci[1] * (100 - opt.busy))) / 100)
        if (g.eff === 'conditional' && opt.busy >= 50 && opt.conditional) add(k, g.m)
      }
    }
    if (goal === 'builder') add('EmmanuelleCharpentier', 2 * active('PalmJumeirah'))
    if (goal === 'happy') add('DanAlderson', 5 * (active('AldersonDisk') + active('ONeillCylinder')))
    if (goal === 'science') add('VeraRubin', active('MatrioshkaBrain'))
    if (goal === 'worker') add('LeeKuanYew', active('MarinaBaySands'))
    const copy = {
      Hatshepsut: active('NileRiver'),
      RamessesII: w.AbuSimbel || 0,
      Confucius: active('MountTai'),
      ZhengHe: active('YangtzeRiver') + (u.Honor4 || 0),
      JohnDRockefeller: active('WallStreet'),
      JPMorgan: active('Shenandoah'),
      HarunAlRashid: active('ProphetsMosque'),
      NebuchadnezzarII: active('ZagrosMountains')
    }
    const direct = {},
      first = {},
      personal = ['effective', 'person', 'custom'].includes(goal)
    const q = (n) => Math.round(n * 10000)
    const activeBirth = []
    for (const k of ids) {
      let p = people[k],
        a = p.a,
        v = focus[k] || 0
      // Only tick bonuses double. Wonder level effects use floor(permanent + run).
      const star = !personal && p.t !== 4 && p.day && p.day === opt.birthday ? 1 : 0
      if (star && v) activeBirth.push(k)
      direct[k] = v * (personal ? 1 : 1 + star + (copy[k] || 0) + (s.selected[k] || 0))
      let bonus = 1
      if (!personal) {
        if (w.Sundarbans) bonus += 0.5
        if (w.DuneOfPilat && a === era - 1) bonus++
        if (
          w.CothonOfCarthage &&
          ((a === 8 && u.BerberAlliance) ||
            (a === 5 && u.PincerMovement) ||
            (a === 6 && u.MediterraneanTrades))
        )
          bonus += 0.5
        if (w.Aphrodite && a === 2) first[k] = q(v)
      }
      if (eligible(k)) wisdom[a] += v * bonus
      if (k === 'WuZetian' && goal === 'storage' && w.YangtzeRiver) {
        wisdom[a] -= bonus
        direct[k] = 1
        first[k] = 0
      }
      if (k === 'AlbertEinstein' && goal === 'output' && target === 'ResearchFund' && w.NiagaraFalls) {
        wisdom[a] -= bonus
        direct[k] = 1
        first[k] = 0
      }
      direct[k] = q(direct[k])
    }
    if (activeBirth.length) hints.push({ type: 'birthday', people: activeBirth })
    const aw = wisdom.map(q),
      tw = q(sup) + aw.reduce((x, y) => x + y, 0)
    const impact = (k, l) => direct[k] * l + (l > 0 ? first[k] || 0 : 0)
    const score = (levels, age, t) =>
      ids.reduce((n, k) => n + impact(k, levels[k]), 0) + age.reduce((n, l, i) => n + aw[i] * l, 0) + tw * t
    const cur = score(Object.fromEntries(ids.map((k) => [k, s.inv[k].l])), s.age, s.tw)
    const none = tw === 0 && !ids.some((k) => direct[k] > 0)
    return { direct, first, aw, tw, impact, score, cur, none, hints }
  }

  // Compare the actual gain first. Irreversible promotions and wildcard uses break ties,
  // followed by total effective levels and then the number of changes to the save.
  const better = (a, b) =>
    !b ||
    a.v > b.v ||
    (a.v === b.v &&
      (a.click < b.click ||
        (a.click === b.click &&
          (a.pay < b.pay ||
            (a.pay === b.pay &&
              (a.eff > b.eff || (a.eff === b.eff && (a.ch < b.ch || (a.ch === b.ch && a.sum < b.sum)))))))))
  const localBetter = (a, b) =>
    !b ||
    a.v > b.v ||
    (a.v === b.v &&
      (a.d < b.d ||
        (a.d === b.d &&
          (a.eff > b.eff || (a.eff === b.eff && (a.ch < b.ch || (a.ch === b.ch && a.sum < b.sum)))))))
  // Prefix maximum on (shortage, net consumption). The compressed Fenwick index only
  // contains attainable states, so a large number of fragments need not allocate a dense grid.
  function prune(list, cap) {
    if (list.length < 2) return list
    list.sort(
      (a, b) => a.d - b.d || a.net - b.net || b.v - a.v || b.eff - a.eff || a.ch - b.ch || a.sum - b.sum
    )
    let res = []
    if (!cap) {
      let win
      for (const a of list)
        if (localBetter(a, win)) {
          res.push(a)
          win = a
        }
      return res
    }
    const ranks = new Map(
      [...new Set(list.map((s) => s.net))].sort((a, b) => a - b).map((v, j) => [v, j + 1])
    )
    const tree = new Array(ranks.size + 1)
    for (const a of list) {
      let n = ranks.get(a.net),
        skip = false
      for (let j = n; j > 0; j -= j & -j)
        if (!localBetter(a, tree[j])) {
          skip = true
          break
        }
      if (skip) continue
      res.push(a)
      for (let j = n; j < tree.length; j += j & -j) if (localBetter(a, tree[j])) tree[j] = a
    }
    return res
  }
  function suffixPrune(xs, bounded) {
    if (bounded) {
      xs.sort((a, b) => a.need - b.need || a.click - b.click || (better(a, b) ? -1 : better(b, a) ? 1 : 0))
      const ranks = new Map(
        [...new Set(xs.map((x) => x.click))].sort((a, b) => a - b).map((v, j) => [v, j + 1])
      )
      const tree = new Array(ranks.size + 1),
        out = []
      for (const a of xs) {
        let n = ranks.get(a.click),
          skip = false
        for (let j = n; j > 0; j -= j & -j)
          if (!better(a, tree[j])) {
            skip = true
            break
          }
        if (skip) continue
        out.push(a)
        for (let j = n; j < tree.length; j += j & -j) if (better(a, tree[j])) tree[j] = a
      }
      return out
    }
    xs.sort((a, b) => a.need - b.need || (better(a, b) ? -1 : better(b, a) ? 1 : 0))
    let best,
      out = []
    for (const a of xs)
      if (better(a, best)) {
        best = a
        out.push(a)
      }
    return out
  }
  function baseLimits(s, opt) {
    const min = {}
    for (const k of ids) min[k] = !eligible(k) || !opt.reset || opt.hold ? s.inv[k].l : 0
    return { min, t: opt.reset ? 0 : s.tw, a: opt.reset ? ages.map(() => 0) : s.age.slice() }
  }
  function solve(s, opt, mode, coeff, progress = () => {}) {
    const { min, t: lowT, a: lowA } = baseLimits(s, opt)
    const limit = mode === 2 && Number.isSafeInteger(opt.limit) && opt.limit >= 0 ? opt.limit : Infinity
    const bounded = Number.isFinite(limit)
    const keep = new Set(opt.protected || [])
    const safeTime = clock() + 35000
    const cards = ages.map((_, i) => (mode === 0 ? 0 : s.W[i])),
      pr = ages.map((_, i) => (mode === 2 ? s.P[i] : 0))
    const inbound = [0],
      zero = { v: 0, need: 0, click: 0, pay: 0, eff: 0, ch: 0, sum: 0 }
    for (let i = 0; i < 8; i++)
      inbound.push(mode === 2 && promote[i] ? Math.min(limit, inbound[i] + cards[i] + pr[i]) : 0)
    const deficit = (i, aw, t) =>
      normal[i].reduce((n, k) => {
        let cost = share(k, aw, t) + price(k)[0][min[k]]
        if (!opt.reset && !s.inv[k].owned && cost > 0 && !min[k]) cost++
        return n + Math.max(0, cost - s.budget[k])
      }, 0)
    let maxT = lowT
    while (maxT < 40 && ages.every((_, i) => deficit(i, lowA[i], maxT + 1) <= cards[i] + inbound[i])) maxT++
    let best,
      attempts = 0
    for (let t = maxT; t >= lowT; t--) {
      progress((maxT - t) / (maxT - lowT + 1))
      let tail = [{ ...zero, v: t * coeff.tw, ch: t !== s.tw ? 1 : 0 }]
      for (let i = 8; i >= 0 && tail.length; i--) {
        const cap = cards[i] + inbound[i],
          xCap = mode === 2 && promote[i] ? tail.at(-1).need : 0
        const local = []
        // Only deficits need a wildcard. Positive leftovers can fuel a promotion.
        for (let aw = lowA[i]; aw <= 40 && deficit(i, aw, t) <= cap; aw++) {
          if (clock() > safeTime) throw new Error('complex')
          let points = [
            {
              d: 0,
              net: 0,
              v: coeff.aw[i] * aw,
              eff: (t + aw) * normal[i].length,
              ch: aw === s.age[i] ? 0 : 1,
              sum: 0,
              aw,
              seq: ''
            }
          ]
          const baseDef = deficit(i, aw, t)
          const order = byAge[i]
          for (let h = 0; h < order.length; h++) {
            let k = order[h],
              g = s.inv[k],
              arr = price(k)[0],
              balance = s.budget[k] - share(k, aw, t)
            const minimum = !opt.reset && !g.owned && balance < 0 ? Math.max(1, min[k]) : min[k]
            const hi = top(arr, balance + cap - baseDef + Math.max(0, arr[minimum] - balance))
            // When even the most demanding downstream option can be met with leftovers,
            // lowering this person's level cannot improve the primary goal.
            let lo = Math.max(minimum, top(arr, balance - (keep.has(k) ? 0 : xCap)))
            if (lo > hi) {
              points = []
              break
            }
            const variants = []
            for (let l = lo; l <= hi; l++) {
              const net = arr[l] - balance,
                d = Math.max(0, net)
              if (d > cap) continue
              variants.push({
                d,
                net: keep.has(k) ? d : net,
                v: coeff.impact(k, l),
                eff: l,
                ch: l === g.l ? 0 : 1,
                seq: String.fromCharCode(48 + l),
                sum: arr[l]
              })
            }
            let expanded = []
            for (const prev of points)
              for (const piece of variants) {
                const d = prev.d + piece.d
                if (d > cap) break
                const net = Math.max(d - xCap, prev.net + piece.net)
                expanded.push({
                  d,
                  net,
                  v: prev.v + piece.v,
                  eff: prev.eff + piece.eff,
                  ch: prev.ch + piece.ch,
                  sum: prev.sum + piece.sum,
                  aw,
                  seq: prev.seq + piece.seq
                })
                if (expanded.length >= 75000) {
                  expanded = prune(expanded, xCap)
                  if (expanded.length >= 74000 || clock() > safeTime) throw Error('complex')
                }
              }
            points = prune(expanded, xCap)
          }
          for (const p of points) local.push(p)
        }
        let grouped = new Map()
        const available = cards[i] + pr[i]
        const opts = prune(local, xCap)
        for (const p of opts) {
          if ((attempts & 127) === 0 && clock() > safeTime) throw Error('complex')
          for (const q of tail) {
            const x = q.need
            if (x > 0 && (!promote[i] || mode !== 2)) break
            // An outgoing unit costs one Promotion + any one same-age shard. Promotion can
            // be made from Wildcard. Unused special shards themselves can be the second input.
            const need = Math.max(0, p.d - cards[i], p.d + x - available, p.net + 2 * x - available)
            if (need > inbound[i]) break
            const row = {
              need,
              v: p.v + q.v,
              click: q.click + x,
              pay: p.d + Math.max(0, x - pr[i]) + q.pay,
              eff: p.eff + q.eff,
              ch: p.ch + q.ch,
              sum: p.sum + q.sum,
              aw: p.aw,
              out: x,
              seq: p.seq,
              next: q
            }
            if (row.click + need > limit) continue
            const idx = bounded ? need + '_' + row.click : need
            if (better(row, grouped.get(idx))) grouped.set(idx, row)
            attempts++
          }
        }
        tail = suffixPrune([...grouped.values()], bounded)
      }
      for (const row of tail) if (row.need === 0 && better(row, best)) best = { ...row, t }
    }
    valid(best && best.need === 0, 'infeasible')
    const l = {},
      a = [],
      send = []
    for (let i = 0, r = best; i < 9; i++, r = r.next) {
      a[i] = r.aw
      send[i] = r.out
      byAge[i].forEach((k, n) => (l[k] = r.seq.charCodeAt(n) - 48))
    }
    const ans = assemble(s, opt, mode, coeff, { a, t: best.t, l, send })
    valid(ans.score === best.v && ans.promotions <= limit && ans.promotions === best.click, 'ledger')
    ans.count = attempts
    return ans
  }

  // Produce a sequential, executable ledger and independently apply each charge to inventory.
  function assemble(s, opt, mode, c, target) {
    let { a, t, l, send } = target
    const fund = Object.create(null),
      base = Object.create(null),
      made = new Set(),
      before = new Set(),
      missing = [],
      ops = [],
      checkpoints = []
    const resetWisdom = s.tw > t || a.some((aw, i) => aw < s.age[i])
    const resetBodies = ids.some((k) => l[k] < s.inv[k].l)
    valid(opt.reset || !(resetWisdom || resetBodies), 'ledger')
    const oldT = resetWisdom ? 0 : s.tw,
      oldA = resetWisdom ? ages.map(() => 0) : s.age.slice()
    let promotions = 0,
      wildUses = 0
    for (const k of all) {
      const g = s.inv[k],
        a0 = people[k].a
      base[k] = resetBodies && eligible(k) ? 0 : g.l
      fund[k] =
        g.n + price(k)[0][g.l] - price(k)[0][base[k]] + share(k, s.age[a0], s.tw) - share(k, oldA[a0], oldT)
      if (g.owned || (resetWisdom && eligible(k) && s.tw + s.age[a0] > 0)) before.add(k)
    }
    const margin = (k) => s.budget[k] - share(k, a[people[k].a], t) - price(k)[0][l[k]]
    const fee = (k, n) => {
      valid(Number.isSafeInteger(n) && n >= 0 && fund[k] >= n, 'ledger')
      fund[k] -= n
    }
    function move(src, food, n, to) {
      if (!n) return
      let g = people[src],
        h = people[to]
      valid(n > 0 && Number.isSafeInteger(n) && mode >= 1, 'ledger')
      const pre = [fund[src], food ? fund[food] : 0, fund[to]]
      if (food) {
        valid(mode === 2 && g.t === 2 && people[food].a === g.a && h.a === g.a + 1, 'ledger')
        fee(src, n)
        fee(food, n)
        promotions += n
      } else {
        valid(g.t === 1 && h.t !== 1 && g.a === h.a, 'ledger')
        fee(src, n)
        wildUses += n
      }
      let auto = 0
      fund[to] += n
      if (!before.has(to) && !made.has(to) && ![1, 2].includes(h.t)) {
        fee(to, 1)
        base[to] = 1
        auto = 1
      }
      made.add(to)
      ops.push({ src, food, n, to, age: g.a, pre, post: [fund[src], food ? fund[food] : 0, fund[to]], auto })
    }
    for (let i = 0; i < 9; i++) {
      let w = wild[i],
        p = promote[i],
        x = send[i]
      for (const k of byAge[i]) if (margin(k) < 0) move(w, null, -margin(k), k)
      if (!x) continue
      valid(p && wild[i + 1], 'ledger')
      move(w, null, Math.max(0, x - fund[p]), p)
      let donors = byAge[i]
        .filter((k) => margin(k) > 0 && !opt.protected?.includes(k))
        .sort((g, h) => margin(h) - margin(g) || g.localeCompare(h))
      for (const k of donors) {
        if (!x) break
        const n = Math.min(x, margin(k))
        move(p, k, n, wild[i + 1])
        x -= n
      }
      if (x) {
        const n = Math.min(x, fund[p] - x)
        move(p, p, n, wild[i + 1])
        x -= n
      }
      if (x) move(p, w, x, wild[i + 1])
    }
    for (const k of ids)
      if (base[k] > l[k]) {
        valid(opt.reset && eligible(k) && base[k] === 1 && l[k] === 0, 'ledger')
        missing.push(k)
        base[k] = 0
        fund[k]++
      }
    for (let j = oldT + 1; j <= t; j++) {
      for (const list of normal) for (const k of list) fee(k, price(k)[1][j])
    }
    for (let i = 0; i < 9; i++) {
      for (let j = oldA[i] + 1; j <= a[i]; j++) for (const k of normal[i]) fee(k, price(k)[0][j])
    }
    let total = 0,
      eff = 0,
      spent = 0,
      left = 0
    for (const k of ids) {
      const arr = price(k)[0],
        age = people[k].a
      let start = base[k]
      while (base[k] < 70 && fund[k] >= arr[base[k] + 1] - arr[base[k]]) {
        fee(k, arr[base[k] + 1] - arr[base[k]])
        base[k]++
      }
      valid(base[k] >= l[k], 'ledger')
      if (base[k] > start) checkpoints.push([k, start, base[k]])
      spent += arr[base[k]] + share(k, a[age], t)
      eff += base[k] + (eligible(k) ? t + a[age] : 0)
    }
    for (const k of all) left += fund[k]
    total = left + spent
    valid(total + promotions === s.sum, 'ledger')
    const details = ids
      .filter((k) => c.direct[k] || c.first[k])
      .map((k) => ({ k, gain: c.impact(k, base[k]) - c.impact(k, s.inv[k].l), unit: c.direct[k] }))
    return {
      mode,
      t,
      a,
      l: base,
      send,
      ops,
      resetBodies,
      resetWisdom,
      missing,
      levels: checkpoints,
      remaining: fund,
      left,
      total,
      eff,
      score: c.score(base, a, t),
      details,
      promotions,
      wildUses,
      fromTw: oldT,
      fromAge: oldA
    }
  }
  function compute(s, opt, progress = () => {}) {
    const c = coefficients(s, opt)
    const plans = []
    for (let mode = 0; mode < 3; mode++) {
      const z = solve(s, opt, mode, c, (p) => progress((mode + p) / 3))
      valid(z.score >= c.cur && (!mode || z.score >= plans.at(-1).score), 'ledger')
      plans.push(z)
    }
    return { plans, cur: c.cur, aw: c.aw, tw: c.tw, hints: c.hints, none: c.none, weight: c.direct }
  }
  return {
    normalize,
    compute,
    coefficients,
    solve,
    goalLabels,
    price,
    canTarget,
    share,
    eligible,
    all,
    ids,
    byAge,
    normal,
    wild,
    promote
  }
}
