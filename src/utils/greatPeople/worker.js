import { createPlanner } from './solver.js'
import { rules } from './rules.js'

const planner = createPlanner(rules)
self.onmessage = ({ data: { inventory, options } }) => {
  try {
    const result = planner.compute(inventory, options, (progress) => self.postMessage({ progress }))
    self.postMessage({ result })
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
