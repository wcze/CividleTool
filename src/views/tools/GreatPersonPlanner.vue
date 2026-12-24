<template>
  <div class="gp" @dragover.prevent @drop.prevent="drop">
    <input ref="picker" type="file" hidden @change="pick" />
    <div class="error" v-if="importError" role="alert">{{ tr(importError) }}</div>
    <section v-if="!s" class="panel welcome">
      <div class="upload" @dragenter.prevent="dragging = true" @dragleave="leave" :class="{ dragging }">
        <svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true">
          <path d="M5 15V9q0-3 3-3h12l6 6h13q4 0 4 4v23H5z" fill="var(--accent)" opacity=".35" />
          <path d="M3 20q0-3 3-3h36q3 0 3 3l-2 19q0 3-4 3H9q-4 0-4-3z" fill="var(--accent)" />
          <path
            d="M24 36V23m-5 5 5-5 5 5"
            stroke="white"
            stroke-width="2.3"
            stroke-linecap="round"
            stroke-linejoin="round"
            fill="none"
          />
        </svg>
        <h2>{{ tr(reading ? 'loading' : 'drop') }}</h2>
        <p>{{ tr('formats') }}</p>
        <div class="line">
          <button class="btn btn-primary" :disabled="reading" @click="picker.click()">
            {{ tr('pick') }}
          </button>
          <button class="btn" @click="load()">{{ tr('example') }}</button>
        </div>
      </div>
      <p class="privacy">{{ tr('local') }}</p>
      <details>
        <summary>{{ tr('where') }}</summary>
        <p>{{ tr('path') }}</p>
        <code>%APPDATA%\CivIdleSaves　·　CivIdle</code>
        <code>%APPDATA%\CivIdleLocal　·　CivIdle_1, CivIdle_2 …</code>
      </details>
    </section>
    <template v-else>
      <div class="line spread panel inventory">
        <div>
          <h2>{{ city }}</h2>
          <p class="filename">{{ demo ? tr('sample') : fileName }}</p>
        </div>
        <div class="counts">
          <div v-for="[k, v] in counters" :key="k">
            <small>{{ tr(k) }}</small
            ><b :title="formatNumberDetail(v)">{{ v < 1000 ? v : formatNumber(v, FULL_SUFFIXES) }}</b>
          </div>
        </div>
        <div class="line">
          <button class="btn" :disabled="reading" @click="picker.click()">
            {{ tr(reading ? 'loading' : 'change') }}
          </button>
          <button class="btn" @click="clear">{{ tr('clear') }}</button>
        </div>
      </div>
      <p v-if="warnings.length" class="warning">{{ warnings.join(' ') }}</p>
      <section class="panel">
        <div class="fields">
          <label
            >{{ tr('goals') }}
            <select class="input" v-model="o.goal" data-test="goal">
              <option v-for="k in api.goalLabels" :key="k" :value="k">{{ tr(k) }}</option>
            </select>
          </label>
          <label v-if="buildingGoal"
            >{{ tr('target') }}
            <select class="input" v-model="o.target" data-test="target">
              <optgroup v-for="g in targets" :key="g.name" :label="g.name">
                <option v-for="k in g.items" :key="k" :value="k">
                  {{ tGame(k) }}{{ s.count[k] ? ' × ' + s.count[k] : '' }}
                </option>
              </optgroup>
            </select>
          </label>
          <label v-if="o.goal === 'person'"
            >{{ tr('personPick') }}
            <select class="input" v-model="o.person">
              <optgroup v-for="(a, i) in api.byAge" :key="i" :label="age(i)">
                <option v-for="k in a" :key="k" :value="k">{{ tGame(k) }}</option>
              </optgroup>
            </select>
          </label>
          <label v-if="o.goal === 'science'"
            >{{ tr('busy') }}<input class="input" type="number" v-model.number="o.busy" min="0" max="100"
          /></label>
          <label v-if="o.goal === 'custom'"
            >{{ tr('add') }}
            <select class="input" @change="addWeight">
              <option value="">{{ tr('none') }}</option>
              <option v-for="k in api.ids" :key="k" :value="k" :disabled="k in o.weights">
                {{ tGame(k) }}
              </option>
            </select>
          </label>
          <label
            >{{ tr('options') }}
            <select class="input" v-model="o.permission" data-test="permission">
              <option v-for="k in ['reset', 'hold', 'locked']" :key="k" :value="k">{{ tr(k) }}</option>
            </select>
          </label>
          <label
            >{{ tr('cap')
            }}<input
              class="input"
              data-test="limit"
              type="number"
              min="0"
              step="1"
              v-model.number="o.limit"
              :placeholder="tr('any')"
          /></label>
        </div>
        <div class="line note">
          <label v-if="canBind"><input type="checkbox" v-model="o.bind" /> {{ tr('bind') }}</label>
          <label v-if="o.goal === 'science'"
            ><input type="checkbox" v-model="o.conditional" /> {{ tr('condition') }}</label
          >
          <span v-if="o.permission !== 'locked'">{{ tr('permission') }}</span>
        </div>
        <div v-if="o.goal === 'custom'" class="line">
          <div v-for="(_, k) in o.weights" :key="k" class="line weight">
            <label
              >{{ tGame(k) }} ×
              <input type="number" class="input" min="0" max="1000" step=".01" v-model.number="o.weights[k]"
            /></label>
            <button class="btn" :aria-label="tr('remove') + ' ' + tGame(k)" @click="delete o.weights[k]">
              ×
            </button>
          </div>
        </div>
        <details class="advanced">
          <summary>{{ tr('birthday') }} · {{ tr('protect') }}</summary>
          <div class="fields">
            <label
              >{{ tr('birthday') }}
              <select class="input" v-model="o.birthday" data-test="birthday">
                <option value="">{{ tr('noBirthday') }}</option>
                <option v-for="[day, list] in dates" :key="day" :value="day">
                  {{ day }}　{{ list.map(tGame).join(' / ') }}
                </option>
              </select>
            </label>
            <label
              >{{ tr('protect') }}
              <select class="input" @change="protect">
                <option value="">{{ tr('none') }}</option>
                <option v-for="k in api.ids" :key="k" :value="k" :disabled="o.protected.includes(k)">
                  {{ tGame(k) }}
                </option>
              </select>
            </label>
          </div>
          <div v-if="o.protected.length" class="line">
            <button
              v-for="k in o.protected"
              :key="k"
              class="btn"
              @click="o.protected = o.protected.filter((x) => x !== k)"
            >
              {{ tGame(k) }} ×
            </button>
          </div>
        </details>
        <div v-if="running" class="line note" role="status">
          <span>{{ tr('running') }}</span
          ><progress max="100" :value="progress" /><button class="btn" @click="cancel">
            {{ tr('stop') }}
          </button>
        </div>
        <div v-else-if="!result" class="line note">
          <p class="error" v-if="error">{{ tr(error) }}</p>
          <button class="btn btn-primary" @click="calculate">{{ tr('run') }}</button>
        </div>
      </section>

      <template v-if="plan && result && !error">
        <div class="line spread">
          <h2>
            {{ title }}　<small>{{ tr('current') }} {{ score(result.cur) }}</small>
          </h2>
          <button class="btn" @click="download">{{ tr('export') }}</button>
        </div>
        <p class="caption">{{ tr('info') }}</p>
        <div class="plans">
          <button
            v-for="p in result.plans"
            :key="p.mode"
            class="choice"
            :aria-pressed="mode === p.mode"
            @click="mode = p.mode"
          >
            <b>{{ tr('range' + p.mode) }}</b>
            <span class="score"
              >{{ score(p.score) }}
              <small>{{
                p.score === result.cur ? tr('same') : '+' + score(p.score - result.cur)
              }}</small></span
            >
            <small>{{ cost(p) }}</small>
          </button>
        </div>
        <section class="panel summary">
          <p class="warning" v-if="result.none">{{ tr('noImpact') }}</p>
          <p v-else-if="plan.score === result.cur" class="good">{{ tr('noChange') }}</p>
          <p v-for="hint in hints" :key="hint">{{ hint }}</p>
          <div class="line spread">
            <h2>{{ tr('wisdom') }}</h2>
            <small>{{ tr('phase') }}</small>
          </div>
          <div class="ages">
            <div v-for="row in wisdom" :key="row[0]" :class="{ changed: row[1] !== row[2] }">
              <small>{{ row[0] }}</small
              ><b>{{ transition(row[1], row[2]) }}</b>
            </div>
          </div>
          <div class="line key" v-if="related.length">
            <b>{{ tr('related') }}</b>
            <span v-for="k in related.slice(0, 8)" :key="k"
              >{{ tGame(k) }} <b>{{ transition(s.inv[k].l, plan.l[k]) }}</b></span
            >
          </div>
          <details>
            <summary>{{ tr('detail') }}</summary>
            <div class="scroll">
              <table>
                <thead>
                  <tr>
                    <th>{{ tr('contrib') }}</th>
                    <th>{{ tr('phase') }}</th>
                    <th>{{ tr('each') }}</th>
                    <th>{{ tr('diff') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, i) in breakdown" :key="i">
                    <td>{{ row[0] }}</td>
                    <td>{{ transition(row[1], row[2]) }}</td>
                    <td>{{ score(row[3]) }}</td>
                    <td>{{ score(row[4]) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </section>

        <section class="panel">
          <div class="line tabs">
            <button
              v-for="k in ['todo', 'rows', 'ledger']"
              :key="k"
              :aria-pressed="tab === k"
              @click="tab = k"
            >
              {{ tr(k) }}
            </button>
          </div>
          <div v-if="tab === 'todo'">
            <p v-if="!steps.length">{{ tr(result.none ? 'noImpact' : 'noChange') }}</p>
            <template v-else>
              <p class="warning" v-if="plan.ops.length">{{ tr('warning') }}</p>
              <div class="line note">
                <progress :max="steps.length" :value="checked.length" />{{
                  tr('progress', { n: checked.length, all: steps.length })
                }}
              </div>
              <label v-for="(step, i) in steps" :key="i" class="step" :class="{ done: checked.includes(i) }">
                <input type="checkbox" v-model="checked" :value="i" />
                <span>{{ i + 1 }}.</span>
                <span
                  >{{ step.text }}<small v-if="step.detail">{{ step.detail }}</small></span
                >
                <b>{{ step.count }}</b>
              </label>
            </template>
          </div>
          <div v-else-if="tab === 'rows'">
            <div class="line filters">
              <input
                class="input"
                type="search"
                v-model.trim="needle"
                :placeholder="tr('filter')"
                :aria-label="tr('filter')"
              />
              <select v-model="era" class="input" :aria-label="tr('age')">
                <option value="">{{ tr('all') }}</option>
                <option v-for="(_, i) in rules.ages" :key="i" :value="i">{{ age(i) }}</option>
              </select>
              <label><input type="checkbox" v-model="changed" /> {{ tr('changed') }}</label>
              <small>{{ filtered.length }} / {{ api.all.length }}</small>
            </div>
            <div class="scroll">
              <table>
                <thead>
                  <tr>
                    <th v-for="key in columns" :key="key">{{ tr(key) }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in filtered" :key="row.k">
                    <td>
                      {{ tGame(row.k) }}<small>{{ age(people[row.k].a) }}</small>
                    </td>
                    <td v-for="([v, n], i) in row.cells" :key="i" :class="{ good: n > v, decrease: n < v }">
                      {{ transition(v, n) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div v-else>
            <p class="good">{{ balance }}</p>
            <p>{{ tr('notice') }}</p>
            <div class="scroll">
              <table>
                <thead>
                  <tr>
                    <th v-for="k in ['age', 'spent', 'aged', 'sent', 'remaining']" :key="k">{{ tr(k) }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, i) in ledger" :key="i">
                    <td v-for="(v, j) in row" :key="j">{{ v }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </template>
      <section class="panel">
        <h2>{{ tr('quick') }}</h2>
        <p>{{ tr('quickHint') }}</p>
        <div class="quick">
          <button
            v-for="g in api.goalLabels.slice(0, 8)"
            :key="g"
            :aria-pressed="o.goal === g"
            @click="o.goal = g"
          >
            {{ tr(g)
            }}<b>{{ results[g] ? (results[g].none ? '—' : score(results[g].plans[2].score)) : '…' }}</b>
          </button>
        </div>
      </section>
    </template>
    <details class="panel">
      <summary>{{ tr('how') }}</summary>
      <p>{{ tr('terms') }}</p>
      <p>{{ tr('instructions') }}</p>
      <p>{{ tr('notice') }}</p>
    </details>
    <small>{{
      tr('scope', { build: rules.build, cities: Object.keys(rules.cities).length, people: api.all.length })
    }}</small>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { t, tGame } from '@/i18n'
import { formatNumber, formatNumberDetail, FULL_SUFFIXES } from '@/utils/format'
import version from '@/data/version.json'
import { rules } from '@/utils/greatPeople/rules'
import { api, usePlanner } from '@/utils/greatPeople/usePlanner'

const {
  inventory: s,
  fileName,
  demo,
  options: o,
  results,
  result,
  plan,
  mode,
  reading,
  running,
  progress,
  error,
  importError,
  checked,
  load,
  clear,
  cancel,
  calculate
} = usePlanner()
const { people, buildings } = rules
const tr = (key, params) => t('planner.' + key, params)
const age = (i) => tGame(rules.ages[i])
const transition = (a, b) => (a === b ? a : a + ' → ' + b)
const score = (v) => Number((v / 10000).toFixed(4))
const cost = (p) =>
  p.mode === 0
    ? tr('keep')
    : p.mode === 1
    ? tr('wildUses', { n: p.wildUses })
    : tr('promotions', { n: p.promotions })
const picker = ref(null)
const dragging = ref(false)
const needle = ref('')
const era = ref('')
const changed = ref(false)
const tab = ref('todo')
const columns = ['name', 'base', 'boost', 'level', 'remaining']
const buildingGoal = computed(() => ['output', 'storage'].includes(o.goal))
const canBind = computed(() => {
  const target = buildings[o.target]
  return (
    buildingGoal.value &&
    target &&
    !target.worker &&
    !target.special &&
    api.ids.some((k) => people[k].t === 3 && people[k].a === target.a && !s.value.adaptive[k])
  )
})
const city = computed(() => (s.value.city ? tGame(rules.cities[s.value.city]) : tr('generic')))
const title = computed(() =>
  [tr(o.goal), buildingGoal.value ? tGame(o.target) : o.goal === 'person' ? tGame(o.person) : '']
    .filter(Boolean)
    .join(' · ')
)
const counters = computed(() => [
  ['owned', s.value.owned],
  ['unused', s.value.left],
  ['wild', sum(s.value.W)],
  ['promo', sum(s.value.P)],
  ['effective', s.value.level]
])
const dates = computed(() => {
  const byDate = {}
  for (const k of api.ids) {
    const g = people[k]
    if (g.day && g.t !== 4) (byDate[g.day] ??= []).push(k)
  }
  return Object.entries(byDate).sort(([a], [b]) => a.localeCompare(b))
})
const targets = computed(() => {
  const state = s.value
  const ids = Object.keys(buildings).filter((k) => api.canTarget(k, state.city))
  const groups = [
    {
      name: tr('onMap'),
      items: ids.filter((k) => state.count[k]).sort((a, b) => state.count[b] - state.count[a])
    }
  ]
  for (let i = -1; i < 9; i++) {
    groups.push({
      name: i < 0 ? tGame('StoneAge') : age(i),
      items: ids.filter((k) => buildings[k].a === i && !state.count[k])
    })
  }
  return groups.filter((g) => g.items.length)
})
const warnings = computed(() => {
  const z = s.value
  return [
    demo.value && tr('demo'),
    version.build !== rules.build && tr('mismatch', { build: rules.build }),
    z.unknown.length && tr('unknown', { n: z.unknown.length }),
    !z.hasMap && tr('noMap'),
    z.pending && tr('pending', { n: z.pending })
  ].filter(Boolean)
})
const hints = computed(() =>
  result.value.hints.map((h) => {
    if (h.type === 'bind') return tr('bindFirst', { person: tGame(h.person), building: tGame(o.target) })
    if (h.type === 'birthday') return tr('born') + ' · ' + h.people.map(tGame).join(' / ')
    return tr(h.type)
  })
)
function pick(e) {
  const file = e.target.files[0]
  if (file) load(file)
  e.target.value = ''
}
function drop(e) {
  dragging.value = false
  if (e.dataTransfer?.files?.length === 1) load(e.dataTransfer.files[0])
  else importError.value = 'read'
}
function leave(e) {
  if (!e.currentTarget.contains(e.relatedTarget)) dragging.value = false
}
function protect(e) {
  const k = e.target.value
  if (k) o.protected = [...o.protected, k]
  e.target.value = ''
}
function addWeight(e) {
  if (e.target.value) o.weights[e.target.value] = 1
  e.target.value = ''
}
watch(s, () => {
  needle.value = ''
  era.value = ''
  changed.value = false
  tab.value = 'todo'
})
watch(
  () => o.goal,
  () => {
    tab.value = 'todo'
  }
)
const wisdom = computed(() => [
  [tr('timeless'), s.value.tw, plan.value.t],
  ...rules.ages.map((k, i) => [tGame(k), s.value.age[i], plan.value.a[i]])
])
const related = computed(() =>
  plan.value.details
    .filter((x) => x.unit)
    .sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain) || b.unit - a.unit)
    .map((x) => x.k)
)
const breakdown = computed(() => {
  const p = plan.value,
    r = result.value
  const info = wisdom.value
    .map(([name, a, b], i) => {
      const unit = i === 0 ? r.tw : r.aw[i - 1]
      return [name, a, b, unit, (b - a) * unit]
    })
    .filter((row) => row[3])
  for (const { k, unit, gain } of p.details) info.push([tGame(k), s.value.inv[k].l, p.l[k], unit, gain])
  return info
})
const steps = computed(() => {
  const p = plan.value,
    rows = []
  if (result.value.none || p.score === result.value.cur) return rows
  function add(text, detail = '', count = '') {
    rows.push({ text, detail, count })
  }
  if (p.resetBodies) add(tr('undoBody'))
  if (p.resetWisdom) add(tr('undoWisdom'))
  if (p.ops.length) add(tr('order'))
  for (const x of p.ops) {
    const { src, food, to, n, pre, post } = x
    const label = tGame(src) + (food ? ' + ' + tGame(food) : '') + ' → ' + tGame(to)
    const balances = [src, food === src ? null : food, to]
      .map((k, i) => (k ? tGame(k) + ' ' + transition(pre[i], post[i]) : ''))
      .filter(Boolean)
    if (x.auto) balances.push(tr('auto'))
    add(label, balances.join(' / '), tr(food ? 'times' : 'copies', { n }))
  }
  if (p.missing.length) add(tr('undoFirst'), p.missing.map(tGame).join(' / '))
  if (p.t > p.fromTw) add(tr('timeless') + ' ' + transition(p.fromTw, p.t))
  p.a.forEach((v, i) => {
    if (v > p.fromAge[i]) add(age(i) + ' · ' + tr('boost') + ' ' + transition(p.fromAge[i], v))
  })
  if (p.levels.length) add(tr('upgradeAll'))
  return rows
})
const rows = computed(() =>
  api.all.map((k) => {
    const p = plan.value,
      g = s.value.inv[k],
      i = people[k].a
    const old = api.eligible(k) ? s.value.tw + s.value.age[i] : 0
    const now = api.eligible(k) ? p.t + p.a[i] : 0
    const card = [1, 2].includes(people[k].t),
      none = ['—', '—']
    const cells = [
      card ? none : [g.l, p.l[k]],
      api.eligible(k) ? [old, now] : none,
      card ? none : [old + g.l, now + p.l[k]],
      [g.n, p.remaining[k]]
    ]
    return { k, cells }
  })
)
const filtered = computed(() => {
  const query = needle.value.toLowerCase().replace(/\s+/g, '')
  return rows.value.filter(
    (r) =>
      (era.value === '' || people[r.k].a === era.value) &&
      (!changed.value || r.cells.some(([x, y]) => x !== y)) &&
      (tGame(r.k) + r.k).toLowerCase().replace(/\s+/g, '').includes(query)
  )
})
function sum(values) {
  return values.reduce((x, y) => x + y, 0)
}
const balance = computed(() =>
  tr('check', { start: s.value.sum, loss: plan.value.promotions, end: plan.value.total })
)
const ledger = computed(() => {
  const p = plan.value
  const table = api.byAge.map((ids, i) => [
    age(i),
    sum(ids.map((k) => api.price(k)[0][p.l[k]])),
    sum(ids.map((k) => api.share(k, p.a[i], p.t))),
    p.send[i],
    sum(api.all.filter((k) => people[k].a === i).map((k) => p.remaining[k]))
  ])
  return [...table, [tr('summary'), ...[1, 2, 3, 4].map((i) => sum(table.map((r) => r[i])))]]
})
function download() {
  const p = plan.value
  const text = [
    city.value + ' · ' + title.value + ' · ' + tr('range' + mode.value),
    balance.value,
    tr('current') + ' → ' + tr('result') + '  ' + transition(score(result.value.cur), score(p.score)),
    ...wisdom.value.map(([name, a, b]) => name + ' ' + transition(a, b)),
    ...hints.value,
    tr('promotions', { n: p.promotions }),
    tr('wildUses', { n: p.wildUses }),
    tr('warning'),
    ''
  ]
  if (o.birthday) text.push(tr('birthday') + ' ' + o.birthday)
  if (o.goal === 'science')
    text.push(tr('busy') + ' ' + o.busy, (o.conditional ? '[x] ' : '[ ] ') + tr('condition'))
  if (o.goal === 'custom') text.push(...Object.entries(o.weights).map(([k, v]) => tGame(k) + ' × ' + v))
  if (o.protected.length) text.push(tr('protect') + ' · ' + o.protected.map(tGame).join(', '))
  if (o.limit !== '') text.push(tr('cap') + ' ' + o.limit)
  if (!steps.value.length) text.push(tr(result.value.none ? 'noImpact' : 'noChange'))
  steps.value.forEach((row, i) =>
    text.push(
      (checked.value.includes(i) ? '[x] ' : '[ ] ') + (i + 1) + '. ' + row.text + ' ' + row.count,
      row.detail
    )
  )
  text.push('', columns.map((k) => tr(k)).join('\t'))
  for (const row of rows.value)
    text.push([tGame(row.k), ...row.cells.map((v) => transition(...v))].join('\t'))
  const url = URL.createObjectURL(
    new Blob(['\ufeff' + text.join('\r\n')], { type: 'text/plain;charset=utf-8' })
  )
  const a = document.createElement('a')
  a.href = url
  a.download = 'CivIdle-' + o.goal + '-' + mode.value + '.txt'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
</script>

<style scoped>
.gp {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
  font-size: 14px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
}
.panel,
.choice {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 20px;
  background: var(--bg);
  min-width: 0;
}
h2 {
  font-size: 17px;
  font-weight: 600;
}
p,
small,
.note {
  color: var(--text-2);
  font-size: 13px;
  overflow-wrap: anywhere;
}
p {
  margin-top: 6px;
}
code {
  display: block;
  margin-top: 6px;
  overflow-wrap: anywhere;
}
.line,
.counts,
.key {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  align-items: center;
}
.spread {
  justify-content: space-between;
}
.upload {
  padding: 52px 14px;
  background: var(--bg-soft);
  border: 1px dashed var(--text-4);
  border-radius: 10px;
  text-align: center;
}
.upload h2 {
  margin-top: 10px;
  font-size: 20px;
}
.upload .line {
  justify-content: center;
  margin-top: 22px;
}
.upload.dragging {
  background: var(--accent-soft);
  border-color: var(--accent);
}
.upload .btn {
  min-height: 42px;
}
.privacy {
  text-align: center;
  margin: 14px 0;
}
summary {
  font-weight: 500;
  cursor: pointer;
  color: var(--accent-strong);
  padding: 3px 0;
}
.panel > details {
  margin-top: 14px;
  border-top: 1px solid var(--border);
  padding-top: 12px;
}
.inventory {
  background: var(--bg-soft);
  gap: 16px;
}
.inventory p {
  margin: 0;
}
.filename {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.counts {
  gap: 10px 24px;
}
.counts b,
td small,
.step small {
  display: block;
}
.counts b {
  font-size: 16px;
  font-weight: 600;
}
.fields,
.quick {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 195px), 1fr));
  gap: 12px;
}
.fields label {
  font-weight: 500;
  min-width: 0;
}
.fields .input {
  margin-top: 6px;
  font-weight: 400;
  min-height: 42px;
}
.fields select {
  text-overflow: ellipsis;
}
.note,
.advanced[open] .fields,
.weight,
.key {
  margin-top: 12px;
}
.weight .input {
  width: 80px;
}
.key {
  gap: 6px 20px;
}
input[type='checkbox'] {
  accent-color: var(--accent);
  width: 16px;
  height: 16px;
  vertical-align: middle;
}
label:has(input[type='checkbox']) {
  cursor: pointer;
}
.btn:focus-visible,
button:focus-visible,
summary:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}
.plans {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
button {
  cursor: pointer;
  font: inherit;
}
.upload .btn-primary {
  background: var(--accent-strong);
  color: white;
}
.choice {
  display: grid;
  text-align: left;
  gap: 4px;
  padding: 16px;
  overflow-wrap: anywhere;
}
.choice:hover,
.quick button:hover {
  border-color: var(--accent);
}
button[aria-pressed='true'],
.ages .changed {
  color: var(--accent-strong);
  background: var(--accent-soft);
  border-color: var(--accent);
}
.score {
  font-size: 26px;
  font-weight: 600;
  letter-spacing: -0.03em;
}
.score small {
  margin-left: 6px;
  letter-spacing: 0;
}
.caption {
  margin: -10px 0 -5px;
}
.good {
  color: #187650;
}
.decrease {
  color: #9f5121;
}
.warning {
  color: #8a4c12;
  background: #fff6e4;
  padding: 9px 12px;
  border-radius: 8px;
}
.summary > p {
  margin: 0 0 10px;
}
.ages {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  margin-top: 10px;
  gap: 6px;
}
.ages div {
  text-align: center;
  background: var(--bg-2);
  padding: 8px 3px;
  border-radius: 7px;
  display: grid;
  align-items: center;
  overflow-wrap: anywhere;
}
.ages b {
  font-size: 17px;
  font-weight: 600;
}
.tabs {
  border-bottom: 1px solid var(--border);
  margin-bottom: 12px;
}
.tabs button {
  padding: 0 3px 12px;
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  color: var(--text-2);
}
.tabs button[aria-pressed='true'] {
  border-bottom-color: var(--accent);
  color: var(--accent-strong);
  font-weight: 600;
}
.filters .input {
  width: auto;
  min-width: 0;
  max-width: 100%;
}
.filters [type='search'],
progress {
  flex: 1;
  min-width: 88px;
}
progress {
  height: 7px;
  accent-color: var(--accent);
  max-width: 100%;
}
.step {
  display: grid;
  grid-template-columns: 18px 24px 1fr auto;
  gap: 6px;
  align-items: baseline;
  padding: 12px 0;
  border-bottom: 1px solid var(--border);
  overflow-wrap: anywhere;
}
.step input {
  align-self: start;
  margin-top: 3px;
}
.step b {
  font-weight: 550;
  color: var(--accent-strong);
}
.step.done {
  color: var(--text-2);
  text-decoration: line-through;
}
.scroll {
  overflow: auto;
  max-height: 480px;
  margin-top: 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
}
table {
  width: 100%;
  border-spacing: 0;
  white-space: nowrap;
  text-align: right;
  font-size: 13px;
}
td,
th {
  padding: 10px 12px;
  background: white;
  border-bottom: 1px solid var(--border);
}
th {
  background: var(--bg-2);
  position: sticky;
  top: 0;
  z-index: 1;
  font-weight: 600;
}
td:first-child,
th:first-child {
  text-align: left;
  position: sticky;
  left: 0;
}
th:first-child {
  z-index: 2;
}
.quick {
  margin-top: 12px;
  gap: 8px;
}
.quick button {
  padding: 10px;
  border-radius: 8px;
  border: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  background: var(--bg-soft);
  text-align: left;
  overflow-wrap: anywhere;
}
.quick b {
  color: var(--accent-strong);
}
.quick button[aria-pressed='true'] {
  background: var(--accent-soft);
  border-color: var(--accent);
}
@media (min-width: 1280px) {
  .ages {
    grid-template-columns: repeat(10, minmax(0, 1fr));
  }
}
@media (max-width: 960px) {
  .panel {
    padding: 16px;
  }
  .choice {
    padding: 12px;
  }
  .score {
    font-size: 22px;
  }
  .score small {
    display: block;
    margin-left: 0;
  }
}
@media (max-width: 600px) {
  .panel {
    padding: 14px;
  }
  .plans {
    gap: 6px;
  }
  .choice {
    padding: 10px 7px;
    font-size: 13px;
  }
  .choice small,
  .ages small {
    font-size: 12px;
  }
  .score {
    font-size: 19px;
  }
  .ages {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .ages div:first-child {
    grid-column: 1/-1;
    display: flex;
    justify-content: center;
    gap: 10px;
  }
  .ages b {
    font-size: 15px;
  }
  .step {
    grid-template-columns: 18px 22px minmax(0, 1fr);
  }
  .step b {
    grid-column: 3;
  }
  .tabs {
    gap: 5px;
  }
  .tabs button {
    font-size: 13px;
  }
  td:first-child {
    max-width: 120px;
    white-space: normal;
  }
  .counts {
    gap: 10px 18px;
  }
  .quick {
    grid-template-columns: 1fr 1fr;
  }
  .quick button {
    display: grid;
    font-size: 13px;
  }
  .btn,
  summary,
  .tabs button {
    min-height: 40px;
  }
}
</style>
