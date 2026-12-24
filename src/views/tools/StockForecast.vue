<template>
  <div class="stock" @dragover.prevent @drop.prevent="drop">
    <input type="file" multiple hidden ref="input" @change="pick" />
    <div class="error" role="alert" v-if="failure">{{ tr(failure) }}</div>
    <section v-if="!latest" class="panel">
      <div class="drop" :class="{ dragging }" @dragenter.prevent="dragging = true" @dragleave="leave">
        <svg viewBox="0 0 48 48" width="54" height="54" aria-hidden="true">
          <path d="M3 13 24 3 45 13 24 24Z" fill="var(--accent)" opacity=".5" />
          <path d="m3 17 19 10v18L3 35zm42 0L26 27v18l19-10z" fill="var(--accent-strong)" />
        </svg>
        <h2>{{ tr('title') }}</h2>
        <p>{{ tr('tip') }}</p>
        <div class="line">
          <button class="btn btn-primary" @click="input.click()" :disabled="busy">{{ tr('add') }}</button>
          <button v-if="canRefresh" class="btn" @click="grant" :disabled="busy">{{ tr('link') }}</button>
          <button class="btn" @click="demo" :disabled="busy">{{ tr('demo') }}</button>
        </div>
        <p v-if="canRefresh">{{ tr('refreshHelp') }}</p>
      </div>
      <p class="center">{{ tr('privacy') }}</p>
      <details>
        <summary>{{ tr('guide') }}</summary>
        <p>{{ tr('paths') }}</p>
        <code>%APPDATA%\CivIdleSaves　·　CivIdle</code>
        <code>%APPDATA%\CivIdleLocal　·　CivIdle_1, CivIdle_2 …</code>
      </details>
    </section>
    <p v-if="busy" role="status">{{ tr('loading') }} {{ readCount }}</p>
    <template v-if="latest">
      <section class="panel">
        <div class="line spread">
          <h2>
            {{ city }} <small v-if="sample">{{ tr('sample') }}</small>
          </h2>
          <div class="line">
            <button class="btn" :disabled="busy" @click="input.click()">{{ tr('add') }}</button>
            <button class="btn" v-if="canRefresh" :disabled="busy" @click="grant">{{ tr('link') }}</button>
            <button class="btn btn-primary" v-if="handles.length" :disabled="busy" @click="refresh">
              {{ tr('refresh') }}
            </button>
            <button class="btn" @click="clear">{{ tr('clear') }}</button>
          </div>
        </div>
        <div class="grid meta">
          <div>
            <small>{{ tr('current') }}</small
            ><b>{{ time(latest.stamp, true) }}</b>
          </div>
          <div>
            <small>{{ tr('files') }}</small
            ><b>{{ series.length }}</b>
          </div>
          <div>
            <small>{{ tr('intervals') }}</small
            ><b>{{ cal.intervals }}</b>
          </div>
          <div>
            <small>{{ tr('tick') }}</small
            ><b>{{ formatNumberDetail(latest.tick) }}</b>
          </div>
        </div>
        <p v-if="bad">{{ tr('ignored', { n: bad }) }}</p>
        <p v-if="ignored">{{ tr('removed', { n: ignored }) }}</p>
        <p class="warn" v-if="!cal.intervals">{{ tr('more') }}</p>
      </section>
      <section v-if="cal.intervals" class="panel settings">
        <div class="grid">
          <label>{{ tr('time') }}<input class="input" type="datetime-local" v-model="target" /></label>
          <label
            >{{ tr('speed')
            }}<select class="input" v-model="speed">
              <option :value="0">{{ tr('follow') }} ({{ latest.speed }}×)</option>
              <option v-for="n in 16" :key="n" :value="n">{{ n }}×</option>
            </select></label
          >
          <label
            >{{ tr('buffer')
            }}<input type="number" class="input" min="0" max="100" step="0.5" v-model.number="buffer"
          /></label>
        </div>
        <div class="line quick">
          <button class="btn" v-for="h in [10, 22]" :key="h" @click="setTarget(h)">
            {{ tr('target', { hour: h }) }}
          </button>
          <button class="btn" v-for="h in [2, 8, 12, 24]" :key="h" @click="plus(h)">+{{ h }}h</button>
          <button class="btn btn-primary" @click="now = Date.now() / 1000">{{ tr('calc') }}</button>
        </div>
        <div class="error" v-if="invalid">{{ tr(invalid) }}</div>
        <template v-if="report">
          <p>
            {{ tr('begin') }} {{ time(report.timer.start) }}　→　{{ time(report.timer.end) }}　·　{{
              report.timer.speed
            }}×　·　{{ formatNumberDetail(Math.floor(report.timer.ticks)) }} ticks
          </p>
          <p class="warn" v-if="report.timer.fast < report.timer.duration">
            {{
              tr('warp', { time: time(report.timer.start + report.timer.fast), speed: report.timer.after })
            }}
          </p>
        </template>
      </section>
      <template v-if="report">
        <div class="grid totals">
          <div>
            <small>{{ tr('shortages') }}</small
            ><strong :class="{ negative: shortages.size }">{{ tr('items', { n: shortages.size }) }}</strong>
          </div>
          <div>
            <small>{{ tr('missingTotal') }}</small
            ><strong :title="formatNumberDetail(sum('missing'))">{{ num(sum('missing')) }}</strong>
          </div>
          <div>
            <small>{{ tr('orderTotal') }}</small
            ><strong :title="formatNumberDetail(sum('order'))">{{ num(sum('order')) }}</strong>
          </div>
        </div>
        <p class="sub">{{ tr('summary') }}</p>
        <p class="change" v-if="diff.fixed.length">
          {{ tr('fixed') }}　{{ diff.fixed.map(tGame).join(' / ') }}
        </p>
        <p class="negative" v-if="diff.new.length">{{ tr('new') }}　{{ diff.new.map(tGame).join(' / ') }}</p>
        <details class="warn" v-if="notes.length" :open="cal.intervals < 3">
          <summary>{{ tr('notes') }} ({{ notes.length }})</summary>
          <p v-for="n in notes" :key="n">{{ n }}</p>
        </details>
        <p class="change" v-if="!report.rows.some((r) => r.order)">
          {{ tr(notes.length ? 'uncertain' : 'ok') }}
        </p>
      </template>
      <section class="panel" v-if="!invalid">
        <div class="line spread">
          <h2>{{ tr(report ? 'only' : 'stock') }}</h2>
          <button v-if="report" class="btn" @click="exportRows">{{ tr('export') }}</button>
        </div>
        <div class="line filters">
          <input
            type="search"
            class="input"
            v-model.trim="search"
            :placeholder="tr('search')"
            :aria-label="tr('search')"
          />
          <label v-if="report"><input type="checkbox" v-model="all" /> {{ tr('all') }}</label>
          <label v-if="report"><input type="checkbox" v-model="details" /> {{ tr('moreCols') }}</label>
        </div>
        <div v-if="visible.length" class="scroll">
          <table>
            <thead>
              <tr>
                <th v-for="key in columns" :key="key">{{ tr(key) }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in visible" :key="row.resource">
                <td>{{ tGame(row.resource) }}</td>
                <td v-if="report" :class="{ negative: row.missing }">{{ when(row) }}</td>
                <td
                  v-for="field in numeric"
                  :key="field"
                  :class="{ highlight: field === 'order' && row.order }"
                  :title="formatNumberDetail(row[field])"
                >
                  {{ num(row[field]) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else>{{ tr('emptyTable') }}</p>
      </section>
    </template>
    <details class="panel">
      <summary>{{ tr('help') }}</summary>
      <p>{{ tr('method') }}</p>
      <p>{{ tr('method2') }}</p>
      <p>{{ tr('method3') }}</p>
      <p>{{ tr('privacy') }}</p>
    </details>
  </div>
</template>

<script setup>
import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue'
import { t, tGame, locale } from '@/i18n'
import { formatNumber, formatNumberDetail, FULL_SUFFIXES } from '@/utils/format'
import civilizations from '@/data/civilization.json'
import { readCivFile } from '@/utils/readSave'
import { snapshot, history, calibrate, related } from '@/utils/stock/snapshots'
import { forecast } from '@/utils/stock/forecast'
import { virtual } from '@/utils/stock/rules'

const tr = (k, args) => t('stock.' + k, args)
const num = (n) => (n === 0 ? '0' : formatNumber(n, FULL_SUFFIXES))
const series = shallowRef([]),
  handles = shallowRef([]),
  input = ref(),
  dragging = ref(false)
const busy = ref(false),
  sample = ref(false),
  failure = ref(''),
  readCount = ref(''),
  bad = ref(0),
  ignored = ref(0)
const canRefresh = typeof window.showOpenFilePicker === 'function'
const now = ref(Date.now() / 1000),
  buffer = ref(3),
  speed = ref(0),
  all = ref(false),
  details = ref(false),
  search = ref('')
const emptyDiff = () => ({ fixed: [], new: [] })
const diff = ref(emptyDiff())
let ticket = 0
const latest = computed(() => series.value.at(-1))
const city = computed(() =>
  tGame(civilizations.find((c) => c.id === latest.value?.city)?.name || latest.value?.city)
)
function asInput(date) {
  const d = new Date(date)
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
function deadline(h) {
  const d = new Date()
  d.setHours(h, 0, 0, 0)
  if (+d <= Date.now()) d.setDate(d.getDate() + 1)
  return +d
}
const defaultTarget = () => asInput(Math.min(deadline(10), deadline(22)))
const target = ref(defaultTarget())
function setTarget(h) {
  now.value = Date.now() / 1000
  target.value = asInput(deadline(h))
}
function plus(h) {
  now.value = Date.now() / 1000
  target.value = asInput(Math.ceil((Date.now() + h * 3600000) / 60000) * 60000)
}
const cal = computed(() => (latest.value ? calibrate(series.value) : null))
const calculation = computed(() => {
  if (!cal.value?.intervals) return {}
  const end = Date.parse(target.value) / 1000
  if (!Number.isFinite(end) || end <= now.value || typeof buffer.value !== 'number')
    return { error: 'invalid' }
  try {
    return {
      data: forecast(series.value, end, {
        now: now.value,
        calibration: cal.value,
        margin: buffer.value / 100,
        speed: speed.value
      })
    }
  } catch (e) {
    return { error: e.message === 'invalid' ? 'invalid' : 'badSave' }
  }
})
const report = computed(() => calculation.value.data),
  invalid = computed(() => calculation.value.error)
const notes = computed(() => {
  const groups = new Map()
  for (const [type, ...args] of report.value?.notes || []) {
    if (!groups.has(type)) groups.set(type, new Set())
    if (args.length) groups.get(type).add(args.map(tGame).join(' / '))
  }
  return [...groups].map(([k, items]) => [tr(k), ...items].join(' · '))
})
const shortages = computed(
  () => new Set((report.value?.rows || []).filter((x) => x.missing).map((x) => x.resource))
)
const sum = (k) => report.value.rows.reduce((a, b) => a + b[k], 0)
const numeric = computed(() =>
  report.value
    ? ['stock', 'demand', ...(details.value ? ['built', 'production'] : []), 'missing', 'order']
    : ['stock']
)
const columns = computed(() => ['resource', ...(report.value ? ['empty'] : []), ...numeric.value])
const visible = computed(() => {
  const list =
    report.value?.rows ??
    Object.entries(latest.value?.stock || {})
      .filter(([r, n]) => !virtual.has(r) && n > 0)
      .map(([resource, stock]) => ({ resource, stock }))
  const q = search.value.toLowerCase()
  return list.filter(
    (r) =>
      (!report.value || all.value || r.order > 0) &&
      (tGame(r.resource) + ' ' + r.resource).toLowerCase().includes(q)
  )
})
function time(stamp, seconds = false) {
  return new Date(stamp * 1000).toLocaleString(locale.value === 'en' ? 'en-GB' : 'zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: seconds ? '2-digit' : undefined,
    hour12: false
  })
}
function when(row) {
  if (row.empty === null) return tr(row.order ? 'bufferOnly' : 'enough')
  return row.empty <= now.value ? tr('depleted') : time(row.empty)
}
watch(
  [target, speed, buffer],
  () => {
    diff.value = emptyDiff()
  },
  { flush: 'sync' }
)
function apply(items, isExample = false) {
  const before = latest.value,
    prior = shortages.value,
    compare = report.value && Date.parse(target.value) > Date.now()
  const merged = [...items, ...(sample.value || isExample ? [] : series.value)]
  const next = history(merged)
  if (!next.length) throw Error('badSave')
  ignored.value = merged.length - next.length
  now.value = Date.now() / 1000
  if (!(Date.parse(target.value) > Date.now())) target.value = defaultTarget()
  series.value = next
  diff.value = emptyDiff()
  if (compare && report.value && before && related(before, latest.value)) {
    diff.value = {
      fixed: [...prior].filter((k) => !shortages.value.has(k)),
      new: [...shortages.value].filter((k) => !prior.has(k))
    }
  }
  sample.value = isExample
}
function clear() {
  ++ticket
  handles.value = []
  series.value = []
  search.value = ''
  failure.value = ''
  bad.value = ignored.value = 0
  busy.value = sample.value = all.value = details.value = false
  diff.value = emptyDiff()
}
onBeforeUnmount(clear)
function leave(e) {
  if (!e.currentTarget.contains(e.relatedTarget)) dragging.value = false
}
function drop(e) {
  dragging.value = false
  if (!busy.value) load([...e.dataTransfer.files])
}
function pick(e) {
  const files = [...e.target.files]
  e.target.value = ''
  load(files)
}
async function load(files) {
  if (!files.length) return false
  failure.value = ''
  if (files.length > 20) {
    failure.value = 'max'
    return false
  }
  const id = ++ticket
  busy.value = true
  const items = []
  try {
    for (const [i, f] of files.entries()) {
      readCount.value = i + 1 + ' / ' + files.length
      try {
        items.push(snapshot(await readCivFile(f), f.lastModified / 1000))
      } catch {
        /* damaged or rotating file */
      }
      if (id !== ticket) return false
    }
    if (!items.length) throw Error('badSave')
    bad.value = files.length - items.length
    apply(items)
    return true
  } catch {
    failure.value = 'badSave'
    return false
  } finally {
    if (id === ticket) busy.value = false
  }
}
async function grant() {
  const id = ticket
  try {
    const chosen = await window.showOpenFilePicker({ multiple: true })
    const files = await Promise.all(chosen.map((h) => h.getFile()))
    if (id === ticket && (await load(files)))
      handles.value = [...new Set([...chosen, ...handles.value])].slice(0, 20)
  } catch (e) {
    if (e.name !== 'AbortError') failure.value = 'badSave'
  }
}
async function refresh() {
  const id = ticket
  try {
    const files = await Promise.all(handles.value.map((h) => h.getFile().catch(() => null)))
    if (id === ticket) await load(files)
  } catch {
    failure.value = 'badSave'
  }
}
function demo() {
  clear()
  const stamp = Math.floor(Date.now() / 1000)
  const items = Array.from({ length: 5 }, (_, i) => {
    const age = (4 - i) * 120
    const buildings = [
      {
        type: 'Warehouse',
        level: 1,
        resources: { Supercomputer: 22000 + 8 * age, Internet: 250000 + 4 * age, Radio: 8500 + 4 * age }
      },
      { type: 'AILab', level: 2, resources: { CivGPT: i * 3000 } },
      { type: 'Headquarter', level: 1, resources: { Warp: 3600 } }
    ]
    return snapshot(
      {
        current: {
          tick: 1000 - age,
          city: 'Canadian',
          speedUp: 2,
          tiles: buildings.map((b, xy) => [xy, { building: { status: 'completed', capacity: 1, ...b } }])
        }
      },
      stamp - age / 2
    )
  })
  plus(8)
  apply(items, true)
}
function exportRows() {
  const csv = (v) =>
    typeof v === 'number'
      ? String(v)
      : '"' +
        String(v)
          .replace(/^\s*[=+@\-]/, "'$&")
          .replaceAll('"', '""') +
        '"'
  const rows = [
    columns.value.map((trKey) => tr(trKey)),
    ...visible.value.map((r) => [tGame(r.resource), when(r), ...numeric.value.map((k) => r[k])])
  ]
  const url = URL.createObjectURL(
    new Blob(['\ufeff' + rows.map((row) => row.map(csv).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8'
    })
  )
  const a = document.createElement('a')
  a.href = url
  a.download = 'CivIdle-stock.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
</script>

<style scoped>
.stock {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
  font-size: 14px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
}
.panel,
.totals div {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 20px;
  background: var(--bg);
  min-width: 0;
}
.line {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.spread {
  justify-content: space-between;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 175px), 1fr));
  gap: 14px;
}
.meta,
.quick,
.filters,
.settings p {
  margin-top: 14px;
}
.meta b,
.totals strong {
  display: block;
}
.meta b {
  font-size: 16px;
  font-weight: 550;
}
.totals strong {
  font-size: 24px;
  line-height: 1.4;
  letter-spacing: -0.02em;
}
.totals div {
  background: var(--bg-soft);
}
.totals div:last-child {
  background: var(--accent-soft);
  color: var(--accent-strong);
}
.sub {
  margin-top: -12px;
}
h2 {
  font-size: 17px;
  font-weight: 600;
}
small,
p,
td,
code {
  font-size: 13px;
}
small,
p {
  color: var(--text-2);
  overflow-wrap: anywhere;
}
p,
code {
  margin-top: 6px;
}
code {
  display: block;
  overflow-wrap: anywhere;
}
.drop {
  padding: 44px 16px;
  text-align: center;
  background: var(--bg-soft);
  border: 1px dashed var(--text-4);
  border-radius: 10px;
}
.drop.dragging {
  border-color: var(--accent);
  background: var(--accent-soft);
}
.drop h2 {
  margin-top: 10px;
  font-size: 20px;
}
.drop .line {
  justify-content: center;
  margin: 18px 0 10px;
}
.center {
  text-align: center;
  margin: 14px 0;
}
summary {
  cursor: pointer;
  color: var(--accent-strong);
  font-weight: 500;
}
.warn {
  padding: 10px 14px;
  background: #fff5df;
  color: #884410;
  border-radius: 8px;
}
.warn summary,
.warn p {
  color: inherit;
}
.negative {
  color: #ac3927;
}
.change {
  color: #187650;
}
.settings .input {
  min-width: 0;
  display: block;
  width: 100%;
  min-height: 42px;
  margin-top: 6px;
}
.settings label {
  min-width: 0;
  font-weight: 500;
}
.filters input[type='search'] {
  max-width: 270px;
}
label:has(input[type='checkbox']) {
  cursor: pointer;
}
input[type='checkbox'] {
  width: 16px;
  height: 16px;
  accent-color: var(--accent);
  vertical-align: middle;
}
.scroll {
  overflow: auto;
  max-height: 62vh;
  border: 1px solid var(--border);
  border-radius: 8px;
  margin-top: 14px;
}
table {
  width: 100%;
  white-space: nowrap;
  border-spacing: 0;
  text-align: right;
}
th,
td {
  padding: 11px 12px;
  background: #fff;
  border-bottom: 1px solid var(--border);
}
th {
  font-size: 13px;
  font-weight: 600;
  background: var(--bg-2);
  position: sticky;
  top: 0;
  z-index: 1;
}
th:first-child,
td:first-child {
  position: sticky;
  left: 0;
  text-align: left;
}
th:first-child {
  z-index: 2;
}
td.highlight {
  color: var(--accent-strong);
  font-weight: 650;
  background: var(--accent-soft);
}
.btn-primary {
  background: var(--accent-strong);
}
.btn:disabled {
  opacity: 0.55;
  cursor: wait;
}
@media (max-width: 700px) {
  .panel,
  .totals div {
    padding: 14px;
  }
  .grid.meta {
    grid-template-columns: 1fr 1fr;
  }
  .grid.totals {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }
  .totals div {
    padding: 10px 7px;
    overflow-wrap: anywhere;
  }
  .totals strong {
    font-size: 17px;
  }
  .btn {
    padding: 8px 11px;
    min-height: 42px;
    white-space: normal;
  }
  th,
  td {
    padding: 9px 8px;
  }
  td:first-child,
  th:first-child {
    max-width: 110px;
    white-space: normal;
    overflow-wrap: anywhere;
  }
}
</style>
