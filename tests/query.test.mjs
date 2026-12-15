// node --test tests/query.test.mjs   (checks how sentences are read)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { label, parseQuery, toQuery } from '../query.js'

const read = (q) => parseQuery(q).map(label)
const cases = {
  'Good sessions with ≥50 MOp neurons and pyal ready': ['Status = Good', 'MOp neurons ≥ 50', 'pyal uploaded = yes'],
  'good MOp>=50 pyal': ['Status = Good', 'MOp neurons ≥ 50', 'pyal uploaded = yes'],
  'good or okay, running in perturb, task2, since march 2025, not muscimol': ['Status = Good or Okay', 'Running in perturb', 'Task = task2', 'Date from 2025-03-01', 'Tag is not Muscimol'],
  'at least 100 CP neurons, no running in free0, 10-50-10': ['CP neurons ≥ 100', 'Not running in free0', 'Timing = 10-50-10'],
  'M061 or M063 histology': ['Animal = M061 or M063', 'Histology = yes'],
  'sessions after 2025 with 3 probes and fewer than 10% bad trials': ['Date from 2026-01-01', 'Probes = 3', 'Bad trials < 10'],
  'not bad, VAL confirmed, ksort not uploaded': ['Status is not Bad', 'VAL? = yes', 'ksort uploaded = no'],
  'not great or bad between jan 2026 and feb 2026': ['Status = Not great or Bad', 'Date 2026-01-01 to 2026-02-28'],
  '50+ SSp, running throughout': ['SSp neurons ≥ 50', 'Running in all epochs'],
  'no MOp neurons, no_MOp': ['No MOp neuron count', 'Tag = no_MOp'],
  'good behaviour': ['Status = Good', 'Not understood: “behaviour”']
}
for (const [q, want] of Object.entries(cases)) {
  test(q, () => {
    assert.deepEqual(read(q), want)
    assert.deepEqual(read(toQuery(parseQuery(q))), want, 'chips -> text -> chips gives the same chips')
  })
}
