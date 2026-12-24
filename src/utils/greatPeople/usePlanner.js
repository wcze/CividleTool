import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import { rules } from './rules'
import { createPlanner } from './solver'
import { readCivFile } from '../readSave'

export const api = createPlanner(rules)
const defaults = () => ({
  goal: 'output',
  target: '',
  person: 'Fibonacci',
  permission: 'reset',
  bind: false,
  birthday: '',
  busy: 70,
  conditional: false,
  limit: '',
  protected: [],
  weights: {}
})

// Deliberately artificial inventory. No part of an imported save goes into the app bundle.
function example() {
  const greatPeople = {}
  api.all.forEach((id, i) => {
    const p = rules.people[id]
    if (p.c && p.c !== 'Canadian') return
    const card = [1, 2].includes(p.t)
    greatPeople[id] = {
      level: card ? 0 : p.t ? 6 : 7,
      amount: card ? 24 + (i % 22) : ((17 * i + 21) % 53) + 8
    }
  })
  greatPeople.FreemanDyson = { level: 7, amount: 64 }
  const types = [
    'AILab',
    'Habitat67',
    'StellarEngine',
    'DysonSphere',
    'MarinaBaySands',
    'MatrioshkaBrain',
    'PalmJumeirah'
  ]
  return {
    options: { greatPeople, ageWisdom: Object.fromEntries(rules.ages.map((k) => [k, 4])), timelessWisdom: 3 },
    current: {
      city: 'Canadian',
      unlockedTech: { Future: true },
      unlockedUpgrades: { PVsNP: true },
      adaptiveGreatPeople: [['SidMeier', 'AILab']],
      tiles: types.map((type, i) => [i, { building: { type, level: 10, status: 'completed', capacity: 1 } }])
    }
  }
}

export function usePlanner() {
  const inventory = shallowRef(null)
  const fileName = ref('')
  const demo = ref(false)
  const options = reactive(defaults())
  const results = shallowRef({})
  const result = computed(() => results.value[options.goal])
  const mode = ref(0)
  const plan = computed(() => result.value?.plans[mode.value])
  const reading = ref(false)
  const running = ref(false)
  const progress = ref(0)
  const error = ref('')
  const importError = ref('')
  const checks = reactive(new Map())
  const checkId = computed(() => options.goal + mode.value)
  const checked = computed({
    get: () => checks.get(checkId.value) || [],
    set: (value) => checks.set(checkId.value, value)
  })
  let worker,
    timer,
    ticket = 0,
    version = 0,
    key = ''
  function cancel() {
    clearTimeout(timer)
    version++
    worker?.terminate()
    worker = null
    running.value = false
  }
  function clear() {
    ticket++
    cancel()
    reading.value = demo.value = false
    inventory.value = null
    error.value = importError.value = key = fileName.value = ''
    results.value = {}
    checks.clear()
    Object.assign(options, defaults())
  }
  async function load(file) {
    const mine = ++ticket
    reading.value = true
    importError.value = ''
    try {
      const state = api.normalize(file ? await readCivFile(file) : example())
      if (mine !== ticket) return
      clear()
      demo.value = !file
      fileName.value = file?.name || ''
      options.target = state.target || 'House'
      options.goal = state.target ? 'output' : 'effective'
      inventory.value = state
      calculate()
    } catch (e) {
      if (mine === ticket) {
        reading.value = false
        importError.value = [
          'read',
          'empty',
          'large',
          'browser',
          'zip',
          'invalid',
          'incomplete',
          'version',
          'missing'
        ].includes(e.message)
          ? e.message
          : 'read'
      }
    }
  }
  function selectBest() {
    const plans = result.value.plans
    mode.value = plans.findIndex((p) => p.score === plans[2].score)
  }
  function configKey() {
    return JSON.stringify({ ...options, goal: null })
  }
  function calculate() {
    cancel()
    if (!inventory.value) return
    const id = version
    error.value = ''
    const opts = JSON.parse(JSON.stringify(options))
    const goal = opts.goal
    opts.limit = opts.limit === '' ? null : Number(opts.limit)
    opts.reset = opts.permission !== 'locked'
    opts.hold = opts.permission === 'hold'
    if (
      (opts.limit != null && (!Number.isSafeInteger(opts.limit) || opts.limit < 0)) ||
      !Number.isInteger(opts.busy) ||
      opts.busy < 0 ||
      opts.busy > 100 ||
      Object.values(opts.weights).some((v) => !Number.isFinite(v) || v < 0 || v > 1000)
    ) {
      error.value = 'badInput'
      return
    }
    const nextKey = configKey()
    if (key !== nextKey) {
      key = nextKey
      checks.clear()
      results.value = {}
    }
    const queue = [...new Set([goal, ...api.goalLabels.slice(0, 8)])].filter((k) => !results.value[k])
    if (result.value) selectBest()
    if (!queue.length) return
    running.value = !result.value
    progress.value = 0
    const receive = ({ data }) => {
      if (id !== version) return
      if (data.progress !== undefined) {
        if (queue[0] === goal) progress.value = Math.round(data.progress * 100)
        return
      }
      const k = queue.shift()
      if (data.result) results.value = { ...results.value, [k]: data.result }
      if (k === goal) {
        running.value = false
        if (data.result) selectBest()
        else
          error.value =
            { ledger: 'badLedger', complex: 'complex', infeasible: 'infeasible', weights: 'weights' }[
              data.error
            ] || 'failed'
      }
      next()
    }
    const next = () => {
      if (!queue.length) return cancel()
      const args = { inventory: inventory.value, options: { ...opts, goal: queue[0] } }
      if (worker) worker.postMessage(args)
      else
        timer = setTimeout(() => {
          if (id !== version) return
          try {
            receive({ data: { result: api.compute(args.inventory, args.options) } })
          } catch (e) {
            receive({ data: { error: e.message } })
          }
        }, 20)
    }
    try {
      worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
      worker.onmessage = receive
      worker.onerror = (e) => {
        if (id !== version) return
        e.preventDefault()
        worker?.terminate()
        worker = null
        next()
      }
    } catch {
      worker = null
    }
    next()
  }
  watch(
    () => options.goal,
    (goal) => {
      if (goal === 'custom' && !Object.keys(options.weights).length) {
        options.weights = { Fibonacci: 1 }
      }
    },
    { flush: 'sync' }
  )
  watch(
    options,
    () => {
      if (!inventory.value) return
      cancel()
      if (key !== configKey()) results.value = {}
      running.value = !result.value
      if (result.value) selectBest()
      timer = setTimeout(calculate, 150)
    },
    { deep: true, flush: 'sync' }
  )
  onBeforeUnmount(clear)
  return {
    inventory,
    fileName,
    demo,
    options,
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
  }
}
