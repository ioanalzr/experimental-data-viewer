// Session query parser: plain sentence or short syntax -> filter chips. Offline and deterministic, no AI.
// Examples:  "Good sessions with ≥50 MOp neurons and pyal ready"   "good MOp>=50 pyal"
//            "good or okay, running in perturb, task2, since march 2025, not muscimol"
// Works like mille-X's calendar quick-add: known words are read, the rest is shown as "not understood".

export const AREAS = ['CP', 'MOp', 'MOs', 'SSp', 'VAL'] // more come from any extra <area>_n column in the CSV (setColumns)
export const EPOCHS = ['free0', 'free1', 'perturb']
export const STATUSES = ['Good', 'Okay', 'Not great', 'Bad', 'unrated']
export const PREP = { bhv: 'bhv_uploaded', ksort: 'ksort_uploaded', pyal: 'pyal_uploaded' }
export const YESNO = { histology: 'histology', pose: 'pose2d' }
export const CHECKS = { MOs: 'MOs_check', VAL: 'VAL_check' }

const AREA_ALIAS = { cp: 'CP', str: 'CP', striatum: 'CP', mop: 'MOp', m1: 'MOp', mos: 'MOs', m2: 'MOs', ssp: 'SSp', s1: 'SSp', val: 'VAL', thalamus: 'VAL' }
let AREA_RE = '(cp|str|striatum|mop|m1|mos|m2|ssp|s1|val|thalamus)'
let EXTRA = [] // other columns the remote code added: [{ name, numeric }]
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const STATUS_ALIAS = { good: 'Good', okay: 'Okay', ok: 'Okay', 'not great': 'Not great', bad: 'Bad', unrated: 'unrated', unknown: 'unrated', '?': 'unrated', unscored: 'unrated' }
const STATUS_RE = '(not great|good|okay|ok|bad|unrated|unknown|unscored|\\?)'
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const DATE_RE = `(\\d{4}-\\d{2}-\\d{2}|\\d{4}-\\d{2}|${MONTH_RE}\\s+\\d{4}|\\d{4})`
const OPS = { '>=': '>=', '≥': '>=', '=>': '>=', '<=': '<=', '≤': '<=', '=<': '<=', '>': '>', '<': '<', '=': '=', '==': '=' }
const OP_WORDS = [
  [/^(at least|min(?:imum)?|no fewer than|no less than)$/, '>='],
  [/^(at most|max(?:imum)?|no more than|up to)$/, '<='],
  [/^(more than|over|above|greater than)$/, '>'],
  [/^(fewer than|less than|under|below)$/, '<'],
  [/^(exactly|equal to)$/, '=']
]
const OP_RE = '(>=|=>|≥|<=|=<|≤|==|>|<|=|at least|minimum|min|no fewer than|no less than|at most|maximum|max|no more than|up to|more than|over|above|greater than|fewer than|less than|under|below|exactly|equal to)'
const NEG_RE = '(not|no|without|missing|non|excluding|except|exclude)'
const TAGS = { naive: 'Naive', muscimol: 'Muscimol', '6ohda': '6ohda', '6-ohda': '6ohda', pd: '6ohda', new_traj: 'new_traj', 'new traj': 'new_traj', 'new trajectory': 'new_traj', no_mop: 'no_MOp', 'bhv only': 'bhv only', 'behaviour only': 'bhv only', 'behavior only': 'bhv only' }
const TAG_RE = '(new trajectory|new_traj|new traj|bhv only|behaviou?r only|no_mop|naive|muscimol|6-?ohda|pd)'
const FILLER = new Set('sessions session with and or that which where have has had having are is were was the a an all show me find list give get i want need of for in on during neurons neuron units unit cells cell counts count ns data ready uploaded done preprocessed recorded animals animal mice mouse ones please also both who whose epoch epochs period periods'.split(' '))

function opOf(s) {
  s = s.trim()
  if (OPS[s]) return OPS[s]
  for (const [re, op] of OP_WORDS) if (re.test(s)) return op
  return '>='
}

function areaOf(s) { return AREA_ALIAS[s.toLowerCase()] }

function epochsOf(s) {
  if (!s) return [...EPOCHS]
  const out = new Set()
  if (/\b(throughout|all|everywhere|whole|entire)\b/.test(s)) EPOCHS.forEach((e) => out.add(e))
  if (/free\s*0|first free|free period 0/.test(s)) out.add('free0')
  if (/free\s*1|second free|last free/.test(s)) out.add('free1')
  if (/\bfree\b(?!\s*[01])/.test(s) && !/first free|second free|last free/.test(s)) { out.add('free0'); out.add('free1') }
  if (/perturb/.test(s)) out.add('perturb')
  return out.size ? EPOCHS.filter((e) => out.has(e)) : [...EPOCHS]
}

// A date word -> [first day, last day] (ISO strings)
export function dateRange(s) {
  s = s.trim().toLowerCase()
  let m
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return [s, s]
  if ((m = s.match(/^(\d{4})-(\d{2})$/))) return [`${s}-01`, `${s}-${lastDay(+m[1], +m[2])}`]
  if ((m = s.match(new RegExp(`^${MONTH_RE}\\s+(\\d{4})$`)))) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3)) + 1
    const y = +m[2], mm = String(mo).padStart(2, '0')
    return [`${y}-${mm}-01`, `${y}-${mm}-${lastDay(y, mo)}`]
  }
  if ((m = s.match(/^(\d{4})$/))) return [`${s}-01-01`, `${s}-12-31`]
  return null
}
function lastDay(y, m) { return String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0') }
function dayAfter(iso) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) }
function dayBefore(iso) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10) }

// Each rule: a regex anchored at the start of the remaining text, and what it makes.
// Order matters: longer, more specific phrases first.
let RULES = []
function buildRules() { RULES = [
  // "camera" or comment contains camera
  [/^"([^"]+)"/, (m) => ({ kind: 'text', value: m[1] })],
  [/^comments?\s*(?:contains?|mentions?|mentioning|says|with|:)\s*"?([^\s",]+)"?/, (m) => ({ kind: 'text', value: m[1] })],
  [/^name\s*(?:contains?|:)\s*"?([^\s",]+)"?/, (m) => ({ kind: 'text', value: m[1] })],
  // dates
  [new RegExp(`^between\\s+${DATE_RE}\\s+(?:and|to|-)\\s+${DATE_RE}`), (m) => {
    const a = dateRange(m[1]), b = dateRange(m[3]); return a && b && { kind: 'date', from: a[0], to: b[1] }
  }],
  [new RegExp(`^(?:from)\\s+${DATE_RE}\\s+(?:to|until|till)\\s+${DATE_RE}`), (m) => {
    const a = dateRange(m[1]), b = dateRange(m[3]); return a && b && { kind: 'date', from: a[0], to: b[1] }
  }],
  [new RegExp(`^(after|since|from|before|until|till|in|on|during)\\s+${DATE_RE}(?![\\d-])`), (m) => {
    const r = dateRange(m[2]); if (!r) return null
    switch (m[1]) {
      case 'after': return { kind: 'date', from: dayAfter(r[1]), to: null }
      case 'since': case 'from': return { kind: 'date', from: r[0], to: null }
      case 'before': return { kind: 'date', from: null, to: dayBefore(r[0]) }
      case 'until': case 'till': return { kind: 'date', from: null, to: r[1] }
      default: return { kind: 'date', from: r[0], to: r[1] }
    }
  }],
  [new RegExp(`^${MONTH_RE}\\s+\\d{4}(?![\\d-])`), (m) => { const r = dateRange(m[0]); return r && { kind: 'date', from: r[0], to: r[1] } }],
  [/^(\d{4}-\d{2}-\d{2}|\d{4}-\d{2})(?![\d-])/, (m) => { const r = dateRange(m[1]); return r && { kind: 'date', from: r[0], to: r[1] } }],
  [/^(20\d{2})(?![\d-])/, (m) => { const r = dateRange(m[1]); return { kind: 'date', from: r[0], to: r[1] } }],
  // task timing: 10-50-10, 10 - 50 - 10, 10/50/10
  [/^(?:timing\s*)?(\d{1,3})\s*[-–/]\s*(\d{1,3})\s*[-–/]\s*(\d{1,3})/, (m) => ({ kind: 'timing', values: [`${+m[1]}-${+m[2]}-${+m[3]}`] })],
  [/^task\s*([1-9])\b/, (m) => ({ kind: 'task', values: [`task${m[1]}`] })],
  [/^control( task)?\b/, () => ({ kind: 'task', values: ['control'] })],
  // VAL? / MOs? checks (before plain area words)
  [/^(val|mos)\s*(?:\?|check(?:ed)?|confirmed|hit|yes|ok)\s*(?:yes)?(?![\w])/, (m) => ({ kind: 'check', field: CHECKS[areaOf(m[1])], area: areaOf(m[1]), value: 'yes' })],
  [/^(val|mos)\s*(?:\?\s*)?(?:to be confirmed|tbc|unconfirmed)\b/, (m) => ({ kind: 'check', field: CHECKS[areaOf(m[1])], area: areaOf(m[1]), value: 'tbc' })],
  [/^(val|mos)\s*(?:\?\s*)?(?:no|not confirmed|not hit|missed)\b/, (m) => ({ kind: 'check', field: CHECKS[areaOf(m[1])], area: areaOf(m[1]), value: 'no' })],
  // neuron counts: ">=50 MOp", "at least 50 MOp neurons", "50+ MOp", "MOp>=50", "MOp neurons > 50"
  [new RegExp(`^${OP_RE}?\\s*(\\d+)\\s*(\\+)?\\s*${AREA_RE}\\b`), (m) => ({ kind: 'num', field: `${areaOf(m[4])}_n`, area: areaOf(m[4]), op: m[3] ? '>=' : opOf(m[1] || '>='), value: +m[2] })],
  [new RegExp(`^${AREA_RE}\\s*(?:neurons?|units?|cells?|counts?|ns|n)?\\s*${OP_RE}\\s*(\\d+)`), (m) => ({ kind: 'num', field: `${areaOf(m[1])}_n`, area: areaOf(m[1]), op: opOf(m[2]), value: +m[3] })],
  [new RegExp(`^${NEG_RE}\\s+${AREA_RE}\\s*(neurons?|units?|cells?|counts?|ns)\\b`), (m) => ({ kind: 'has', field: `${areaOf(m[2])}_n`, area: areaOf(m[2]), value: 'no' })],
  // tags (before preprocessing, so "bhv only" is a tag and "no_MOp" is a tag)
  [new RegExp(`^${NEG_RE}\\s+${TAG_RE}\\b`), (m) => ({ kind: 'tag', value: TAGS[m[2].replace('behavior', 'behaviour')] || TAGS[m[2]], neg: true })],
  [/^no mop\b(?!\s*(?:neurons?|units?|cells?|counts?))/, () => ({ kind: 'tag', value: 'no_MOp', neg: false })],
  [new RegExp(`^${TAG_RE}\\b`), (m) => ({ kind: 'tag', value: TAGS[m[1].replace('behavior', 'behaviour')] || TAGS[m[1]], neg: false })],
  // bad trials, probes, cutoff
  [new RegExp(`^bad\\s*trials?\\s*(?:%|perc(?:ent)?)?\\s*${OP_RE}\\s*(\\d+(?:\\.\\d+)?)\\s*%?`), (m) => ({ kind: 'num', field: 'bad_trials', op: opOf(m[1]), value: +m[2] })],
  [new RegExp(`^${OP_RE}\\s*(\\d+(?:\\.\\d+)?)\\s*%?\\s*bad\\s*trials?`), (m) => ({ kind: 'num', field: 'bad_trials', op: opOf(m[1]), value: +m[2] })],
  [new RegExp(`^(?:no\\.?\\s*)?probes?\\s*${OP_RE}\\s*(\\d)`), (m) => ({ kind: 'num', field: 'probes', op: opOf(m[1]), value: +m[2] })],
  [new RegExp(`^${OP_RE}?\\s*(\\d)\\s*(\\+)?\\s*probes?\\b`), (m) => ({ kind: 'num', field: 'probes', op: m[3] ? '>=' : m[1] ? opOf(m[1]) : '=', value: +m[2] })],
  [new RegExp(`^cut-?off(?:\\s*perc)?\\s*${OP_RE}\\s*(\\d+(?:\\.\\d+)?)`), (m) => ({ kind: 'num', field: 'cutoff_perc', op: opOf(m[1]), value: +m[2] })],
  [/^bimodal( cutoff)?\b/, () => ({ kind: 'bimodal' })],
  // preprocessing uploaded
  [/^(?:fully |all )?preprocess(?:ed|ing)(?: uploaded| done| ready)?(?![\w])/, () => ['bhv', 'ksort', 'pyal'].map((p) => ({ kind: 'prep', field: PREP[p], prep: p, value: 'yes' }))],
  [/^(?:not|no|without|missing)\s+(bhv|ksort|kilosort|pyal)(?:\s*rds\??)?/, (m) => ({ kind: 'prep', field: PREP[m[1].replace('kilosort', 'ksort')], prep: m[1].replace('kilosort', 'ksort'), value: 'no' })],
  [/^(bhv|ksort|kilosort|pyal)(?:\s*rds\??)?\s*(?:(?:is |are )?(?:not ready|not uploaded|not done|missing|no)\b)/, (m) => ({ kind: 'prep', field: PREP[m[1].replace('kilosort', 'ksort')], prep: m[1].replace('kilosort', 'ksort'), value: 'no' })],
  [/^(bhv|ksort|kilosort|pyal)(?:\s*rds\??)?(?:\s*(?:ready|uploaded|done|yes))?(?![\w])/, (m) => ({ kind: 'prep', field: PREP[m[1].replace('kilosort', 'ksort')], prep: m[1].replace('kilosort', 'ksort'), value: 'yes' })],
  [/^(?:not|no|without)\s+(histology|2d pose|pose)\b/, (m) => ({ kind: 'yesno', field: YESNO[m[1].replace('2d ', '')], what: m[1].replace('2d ', ''), value: 'no' })],
  [/^(histology|2d pose|pose)\b/, (m) => ({ kind: 'yesno', field: YESNO[m[1].replace('2d ', '')], what: m[1].replace('2d ', ''), value: 'yes' })],
  // running per epoch
  [/^(?:not running|no running|norunning|without running|didn'?t run|did not run|not run|no run)(?:\s+(?:in|during|for|at))?((?:\s*(?:the\s+)?(?:free\s*[01]|first free|second free|last free|free|perturb(?:ations?)?|perturbation epochs?|throughout|all epochs|whole session)(?:\s*(?:,|and|&|or)\s*)?)*)/, (m) => ({ kind: 'run', epochs: epochsOf(m[1]), value: 'no' })],
  [/^(?:running|ran|runs|run)(?:\s+(?:in|during|for|at))?((?:\s*(?:the\s+)?(?:free\s*[01]|first free|second free|last free|free|perturb(?:ations?)?|perturbation epochs?|throughout|all epochs|whole session)(?:\s*(?:,|and|&|or)\s*)?)*)/, (m) => ({ kind: 'run', epochs: epochsOf(m[1]), value: 'yes' })],
  // status
  [new RegExp(`^(?:not|except|excluding|no)\\s+(not great|good|okay|ok|bad|unrated|unknown|unscored)\\b`), (m) => ({ kind: 'status', values: [STATUS_ALIAS[m[1]]], neg: true })],
  [new RegExp(`^${STATUS_RE}(?![\\w])`), (m) => ({ kind: 'status', values: [STATUS_ALIAS[m[1]]], neg: false })],
  // animals: M061, m61, M063 and M062
  [/^m0*(\d{2,3})\b(?!_)/, (m) => ({ kind: 'animal', values: [`M${m[1].padStart(3, '0')}`] })],
  // a session name or part of one
  [/^(m\d{2,3}_[\w]+)/, (m) => ({ kind: 'text', value: m[1] })],
  // a bare area name: has neuron counts there
  [new RegExp(`^${AREA_RE}\\b`), (m) => ({ kind: 'has', field: `${areaOf(m[1])}_n`, area: areaOf(m[1]), value: 'yes' })],
  [/^(?:with |has |have )?plots?\b/, () => ({ kind: 'plots', value: 'yes' })],
  [/^(?:no|without) plots?\b/, () => ({ kind: 'plots', value: 'no' })],
  // any other column the remote code added: "firing_rate>=2", "has_video", "no has_video"
  ...EXTRA.flatMap(({ name, numeric }) => {
    const n = reEsc(name.toLowerCase())
    return numeric
      ? [[new RegExp(`^${n}\\s*${OP_RE}\\s*(-?\\d+(?:\\.\\d+)?)`), (m) => ({ kind: 'num', field: name, op: opOf(m[1]), value: +m[2] })]]
      : [[new RegExp(`^${NEG_RE}\\s+${n}(?![\\w])`), () => ({ kind: 'yesno', field: name, what: name, value: 'no' })],
         [new RegExp(`^${n}(?:\\s*(?:=|:)\\s*(yes|no))?(?![\\w])`), (m) => ({ kind: 'yesno', field: name, what: name, value: m[1] || 'yes' })]]
  })
] }
buildRules()

/** Tell the parser about the CSV's columns: extra areas (<area>_n) and any other added columns. */
export function setColumns({ areas = [], extra = [] }) {
  for (const a of areas) AREA_ALIAS[a.toLowerCase()] = a
  AREA_RE = `(${Object.keys(AREA_ALIAS).sort((a, b) => b.length - a.length).map(reEsc).join('|')})`
  EXTRA = extra
  buildRules()
}

// Text -> list of filters. Single-valued fields (status, animal, task, timing) said more than once are ORed.
export function parseQuery(text) {
  let s = (text || '').toLowerCase().replace(/[≥]/g, '>=').replace(/[≤]/g, '<=').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()
  const raw = []
  while (s.length) {
    s = s.replace(/^[\s,;.&+:]+/, '')
    if (!s) break
    let hit = false
    for (const [re, make] of RULES) {
      const m = s.match(re)
      if (!m || !m[0].trim()) continue
      const f = make(m)
      if (!f) continue
      ;(Array.isArray(f) ? f : [f]).forEach((x) => raw.push(x))
      s = s.slice(m[0].length)
      hit = true
      break
    }
    if (hit) continue
    const w = s.match(/^[^\s,;]+/)[0]
    s = s.slice(w.length)
    const bare = w.replace(/[^\w?'-]/g, '')
    if (!FILLER.has(bare) && bare) raw.push({ kind: 'unknown', value: w })
  }
  return merge(raw)
}

function merge(list) {
  const out = []
  for (const f of list) {
    const same = ['status', 'animal', 'task', 'timing'].includes(f.kind) && out.find((o) => o.kind === f.kind && !!o.neg === !!f.neg)
    if (same) { f.values.forEach((v) => !same.values.includes(v) && same.values.push(v)); continue }
    if (f.kind === 'run') {
      const r = out.find((o) => o.kind === 'run' && o.value === f.value)
      if (r) { r.epochs = EPOCHS.filter((e) => r.epochs.includes(e) || f.epochs.includes(e)); continue }
    }
    if (f.kind === 'date') {
      const d = out.find((o) => o.kind === 'date')
      if (d) { if (f.from && (!d.from || f.from > d.from)) d.from = f.from; if (f.to && (!d.to || f.to < d.to)) d.to = f.to; continue }
    }
    // a later chip on the same field replaces an earlier one
    const i = out.findIndex((o) => o.kind === f.kind && o.field && o.field === f.field && o.op === f.op)
    if (i >= 0 && f.kind !== 'text') { out[i] = f; continue }
    out.push(f)
  }
  return out
}

// ------------------------------------------------------------------------------------- matching

const OPF = { '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '<': (a, b) => a < b, '=': (a, b) => a === b }

export function test(f, s) {
  switch (f.kind) {
    case 'status': return f.values.includes(s.status) !== !!f.neg
    case 'animal': return f.values.includes(s.animal)
    case 'task': return f.values.includes(s.task)
    case 'timing': return f.values.includes(s.timing)
    case 'num': return s[f.field] !== null && typeof s[f.field] === 'number' && OPF[f.op](s[f.field], f.value)
    case 'has': return (typeof s[f.field] === 'number' && s[f.field] > 0) === (f.value === 'yes')
    case 'check': case 'prep': case 'yesno': return s[f.field] === f.value
    case 'plots': return (s.plotCount > 0) === (f.value === 'yes')
    case 'run': return f.epochs.every((e) => s[`run_${e}`] === f.value)
    case 'tag': return s.tagList.includes(f.value) !== !!f.neg
    case 'date': return !!s.date && (!f.from || s.date >= f.from) && (!f.to || s.date <= f.to)
    case 'text': { const v = f.value.toLowerCase(); return s.name.toLowerCase().includes(v) || (s.comment || '').toLowerCase().includes(v) }
    case 'bimodal': return s.cutoff_perc === 'bimodal'
    default: return true // "not understood" chips never filter
  }
}

export const matches = (filters, s) => filters.every((f) => test(f, s))

// ------------------------------------------------------------------------------------- labels and text

const FIELD_LABEL = { bad_trials: 'Bad trials', probes: 'Probes', cutoff_perc: 'Cutoff %' }
const OP_LABEL = { '>=': '≥', '<=': '≤', '>': '>', '<': '<', '=': '=' }
const EPOCH_LABEL = (eps) => (eps.length === 3 ? 'all epochs' : eps.join(' + '))

export function label(f) {
  switch (f.kind) {
    case 'status': return `Status ${f.neg ? 'is not' : '='} ${f.values.join(' or ')}`
    case 'animal': return `Animal = ${f.values.join(' or ')}`
    case 'task': return `Task = ${f.values.join(' or ')}`
    case 'timing': return `Timing = ${f.values.join(' or ')}`
    case 'num': return `${f.area || FIELD_LABEL[f.field] || f.field}${f.area ? ' neurons' : ''} ${OP_LABEL[f.op]} ${f.value}`
    case 'plots': return f.value === 'yes' ? 'Has plots' : 'No plots'
    case 'has': return f.value === 'yes' ? `Has ${f.area} neurons` : `No ${f.area} neuron count`
    case 'check': return `${f.area}? = ${f.value === 'tbc' ? 'to be confirmed' : f.value}`
    case 'prep': return `${f.prep} uploaded = ${f.value}`
    case 'yesno': return `${f.what === 'pose' ? '2d pose' : f.what === 'histology' ? 'Histology' : f.what} = ${f.value}`
    case 'run': return `${f.value === 'yes' ? 'Running' : 'Not running'} in ${EPOCH_LABEL(f.epochs)}`
    case 'tag': return `Tag ${f.neg ? 'is not' : '='} ${f.value}`
    case 'date': return f.from && f.to ? (f.from === f.to ? `Date = ${f.from}` : `Date ${f.from} to ${f.to}`) : f.from ? `Date from ${f.from}` : `Date until ${f.to}`
    case 'text': return `Name or comment contains “${f.value}”`
    case 'bimodal': return 'Cutoff = bimodal'
    default: return `Not understood: “${f.value}”`
  }
}

// Filters -> short query text that parses back to the same filters (used after editing a chip by hand)
export function toQuery(filters) {
  return filters.map((f) => {
    switch (f.kind) {
      case 'status': return f.values.map((v) => (f.neg ? 'not ' : '') + v.toLowerCase()).join(f.neg ? ' ' : ' or ')
      case 'animal': case 'task': case 'timing': return f.values.join(' or ')
      case 'num': return f.area ? `${f.area}${f.op}${f.value}` : f.field === 'bad_trials' ? `bad trials${f.op}${f.value}` : f.field === 'probes' ? `probes${f.op}${f.value}` : f.field === 'cutoff_perc' ? `cutoff${f.op}${f.value}` : `${f.field}${f.op}${f.value}`
      case 'plots': return f.value === 'yes' ? 'plots' : 'no plots'
      case 'has': return f.value === 'yes' ? f.area : `no ${f.area} neurons`
      case 'check': return `${f.area} ${f.value === 'yes' ? 'confirmed' : f.value === 'tbc' ? 'tbc' : 'not confirmed'}`
      case 'prep': return (f.value === 'no' ? 'no ' : '') + f.prep
      case 'yesno': return (f.value === 'no' ? 'no ' : '') + f.what
      case 'run': return `${f.value === 'yes' ? 'running' : 'no running'} in ${f.epochs.length === 3 ? 'all' : f.epochs.join(' and ')}`
      case 'tag': return (f.neg ? 'not ' : '') + f.value.toLowerCase()
      case 'date': return f.from && f.to ? `between ${f.from} and ${f.to}` : f.from ? `since ${f.from}` : `until ${f.to}`
      case 'text': return `"${f.value}"`
      case 'bimodal': return 'bimodal'
      default: return f.value
    }
  }).join(', ')
}
