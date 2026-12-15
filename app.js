// Session selector: sessions table, animal page, session page, query box with chips, Copy names.
import { AREAS as BASE_AREAS, CHECKS, EPOCHS, PREP, STATUSES, YESNO, label, matches, parseQuery, setColumns, toQuery } from './query.js'

const $ = (sel, el = document) => el.querySelector(sel)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const AREAS = [...BASE_AREAS] // plus any <area>_n column the remote code adds
const KNOWN = new Set('name animal date status tags task timing probes run_free0 run_free1 run_perturb MOs_check VAL_check bad_trials cutoff_perc histology pose2d bhv_uploaded ksort_uploaded pyal_uploaded comment comment_same_as flags'.split(' '))
let NUMS = []
let EXTRA = [] // [{ name, numeric }]
const isNum = (v) => /^-?\d+(\.\d+)?(e-?\d+)?$/i.test(v)

const state = {
  sessions: [], animals: new Map(),
  query: localStorage.getItem('ss.query') ?? '',
  filters: [],
  unchecked: new Set(), // names the user unticked; new matches start ticked
  sort: { key: 'date', dir: 1 },
  format: localStorage.getItem('ss.format') || 'lines',
  editing: null // index of the chip being edited, or 'new'
}

// ------------------------------------------------------------------------------------------ data

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false
  text = text.replace(/^﻿/, '')
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c
    } else if (c === '"') q = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  const [head, ...body] = rows.filter((r) => r.some((x) => x !== ''))
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])))
}

// CSV strings -> numbers where the column is numeric, and the tag list
function typed(s) {
  for (const k of NUMS) s[k] = s[k] === '' || s[k] === null || s[k] === undefined ? null : Number(s[k])
  if (s.cutoff_perc !== '' && s.cutoff_perc !== 'bimodal' && s.cutoff_perc !== null) s.cutoff_perc = Number(s.cutoff_perc)
  s.tagList = s.tags ? String(s.tags).split(';').map((t) => t.trim()).filter(Boolean) : []
  return s
}

async function load() {
  const get = async (f) => {
    const r = await fetch(`data/${f}`, { cache: 'no-store' })
    if (!r.ok) { if (f === 'plot_data.csv') return []; throw new Error((await r.text().catch(() => '')) || `data/${f}: ${r.status}`) }
    if (f === 'sessions.csv' && r.headers.get('last-modified')) state.pulled = new Date(r.headers.get('last-modified'))
    if (f === 'sessions.csv') { state.example = r.headers.get('x-example-data') === '1'; state.live = r.headers.get('x-data-link') === '1' }
    return parseCsv(await r.text())
  }
  const [sessions, animals, plotData, plots] = await Promise.all([get('sessions.csv'), get('animals.csv'), get('plot_data.csv').catch(() => []), fetch('api/plots', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))])
  state.plots = plots
  state.charts = new Map()
  for (const p of plotData) { if (!p.session) continue; if (!state.charts.has(p.session)) state.charts.set(p.session, []); state.charts.get(p.session).push(p) }
  const cols = sessions.length ? Object.keys(sessions[0]) : []
  for (const c of cols) if (/^(.+)_n$/.test(c) && !AREAS.includes(c.slice(0, -2))) AREAS.push(c.slice(0, -2))
  EXTRA = cols.filter((c) => !KNOWN.has(c) && !/_n$/.test(c)).map((name) => ({ name, numeric: sessions.some((s) => s[name] !== '') && sessions.every((s) => s[name] === '' || isNum(s[name])) }))
  NUMS = ['probes', 'bad_trials', ...AREAS.map((a) => `${a}_n`), ...EXTRA.filter((e) => e.numeric).map((e) => e.name)]
  setColumns({ areas: AREAS.filter((a) => !BASE_AREAS.includes(a)), extra: EXTRA })
  COLS.splice(COLS.findIndex(([k]) => k === 'prep'), 0, ...AREAS.filter((a) => !BASE_AREAS.includes(a)).map((a) => [`${a}_n`, a]))
  state.sessions = sessions.map((s) => {
    s.plotCount = (plots[s.name] || []).length + new Set((state.charts.get(s.name) || []).map((p) => p.plot)).size
    return typed(s)
  })
  for (const a of animals) state.animals.set(a.name, { ...a, tagList: a.tags ? a.tags.split(';').map((t) => t.trim()) : [] })
}

const distinct = (k) => [...new Set(state.sessions.map((s) => s[k]).filter(Boolean))].sort()
const allTags = () => [...new Set(state.sessions.flatMap((s) => s.tagList))].sort()

// ------------------------------------------------------------------------------------------ pieces

const statusPill = (s) => `<span class="pill st-${esc(s.replace(/\s/g, '').toLowerCase())}">${esc(s === 'unrated' ? '?' : s)}</span>`
const yn = (v, title) => `<span class="yn yn-${v || 'blank'}" title="${esc(title)}: ${v || 'not recorded'}">${v === 'yes' ? '●' : v === 'no' ? '○' : v === 'tbc' ? '◐' : '·'}</span>`
const runDots = (s) => EPOCHS.map((e) => yn(s[`run_${e}`], `running ${e}`)).join('')
const prepDots = (s) => Object.entries(PREP).map(([p, f]) => yn(s[f], `${p} uploaded`)).join('')
const n = (v) => (v === null || v === undefined || v === '' ? '<span class="dim">–</span>' : esc(v))
const taskText = (s) => (s.timing ? `${esc(s.task)} <span class="dim">${esc(s.timing)}</span>` : esc(s.task))

let COLS = [
  ['name', 'Session'], ['animal', 'Animal'], ['date', 'Date'], ['status', 'Status'], ['timing', 'Task'],
  ['run', 'Running<br><span class="sub">f0 f1 pt</span>'], ...AREAS.map((a) => [`${a}_n`, a]),
  ['prep', 'Uploaded<br><span class="sub">bhv ks pyal</span>'], ['tags', 'Tags'], ['comment', 'Comment']
]
const STATUS_ORDER = Object.fromEntries(STATUSES.map((s, i) => [s, i]))

function sorted(list) {
  const { key, dir } = state.sort
  const v = (s) => (key === 'status' ? STATUS_ORDER[s.status] ?? 9 : key === 'run' ? EPOCHS.filter((e) => s[`run_${e}`] === 'yes').length : key === 'prep' ? Object.values(PREP).filter((f) => s[f] === 'yes').length : s[key])
  return [...list].sort((a, b) => {
    const x = v(a), y = v(b)
    if (x === y) return a.name < b.name ? -1 : 1
    if (x === null || x === '' || x === undefined) return 1
    if (y === null || y === '' || y === undefined) return -1
    return (x < y ? -1 : 1) * dir
  })
}

function table(list, { select = true } = {}) {
  const head = COLS.map(([k, t]) => `<th data-sort="${k}" class="c-${k.replace('_n', '')}${state.sort.key === k ? ' sorted' : ''}">${t}${state.sort.key === k ? (state.sort.dir > 0 ? ' ▴' : ' ▾') : ''}</th>`).join('')
  const allOn = list.length && list.every((s) => !state.unchecked.has(s.name))
  const rows = sorted(list).map((s) => `
    <tr class="${state.unchecked.has(s.name) ? 'off' : ''}" data-name="${esc(s.name)}">
      ${select ? `<td class="c-check"><input type="checkbox" data-check="${esc(s.name)}" ${state.unchecked.has(s.name) ? '' : 'checked'}></td>` : ''}
      <td class="c-name"><a href="#/session/${encodeURIComponent(s.name)}" class="mono">${esc(s.name)}</a>${s.flags ? ' <span class="warn" title="' + esc(s.flags) + '">!</span>' : ''}${s.plotCount ? `<span class="plotcount" title="${s.plotCount} plot${s.plotCount > 1 ? 's' : ''}">▦${s.plotCount}</span>` : ''}</td>
      <td><a href="#/animal/${esc(s.animal)}">${esc(s.animal)}</a></td>
      <td class="mono nowrap">${esc(s.date)}</td>
      <td>${statusPill(s.status)}</td>
      <td class="nowrap">${taskText(s)}</td>
      <td class="nowrap">${runDots(s)}</td>
      ${COLS.filter(([k]) => /_n$/.test(k)).map(([k]) => `<td class="num">${n(s[k])}</td>`).join('')}
      <td class="nowrap">${prepDots(s)}</td>
      <td class="c-tags">${s.tagList.map((t) => `<span class="tag">${esc(t)}</span>`).join(' ')}</td>
      <td class="c-comment" title="${esc(s.comment)}">${esc(s.comment)}</td>
    </tr>`).join('')
  return `<div class="tablewrap"><table class="sessions">
    <thead><tr>${select ? `<th class="c-check"><input type="checkbox" data-checkall ${allOn ? 'checked' : ''} title="Tick or untick all shown"></th>` : ''}${head}</tr></thead>
    <tbody>${rows || `<tr><td colspan="99" class="empty">No session matches.</td></tr>`}</tbody></table></div>`
}

// ------------------------------------------------------------------------------------------ chips + editor

const newFilters = () => [
  ['Status', () => ({ kind: 'status', values: ['Good'], neg: false })],
  ['Animal', () => ({ kind: 'animal', values: [] })],
  ['Task', () => ({ kind: 'task', values: [] })],
  ['Task timing', () => ({ kind: 'timing', values: [] })],
  ...AREAS.map((a) => [`${a} neurons`, () => ({ kind: 'num', field: `${a}_n`, area: a, op: '>=', value: 50 })]),
  ['Running', () => ({ kind: 'run', epochs: [...EPOCHS], value: 'yes' })],
  ...Object.entries(PREP).map(([p, f]) => [`${p} uploaded`, () => ({ kind: 'prep', field: f, prep: p, value: 'yes' })]),
  ['Histology', () => ({ kind: 'yesno', field: YESNO.histology, what: 'histology', value: 'yes' })],
  ['2d pose', () => ({ kind: 'yesno', field: YESNO.pose, what: 'pose', value: 'yes' })],
  ...Object.entries(CHECKS).map(([a, f]) => [`${a}?`, () => ({ kind: 'check', field: f, area: a, value: 'yes' })]),
  ['Tag', () => ({ kind: 'tag', value: allTags()[0], neg: false })],
  ['Date', () => ({ kind: 'date', from: null, to: null })],
  ['Probes', () => ({ kind: 'num', field: 'probes', op: '>=', value: 2 })],
  ['Bad trials', () => ({ kind: 'num', field: 'bad_trials', op: '<', value: 10 })],
  ['Has plots', () => ({ kind: 'plots', value: 'yes' })],
  ...EXTRA.map((e) => [e.name, () => (e.numeric ? { kind: 'num', field: e.name, op: '>=', value: 0 } : { kind: 'yesno', field: e.name, what: e.name, value: 'yes' })]),
  ['Text in name or comment', () => ({ kind: 'text', value: '' })]
]

function chips() {
  const list = state.filters.map((f, i) => `
    <span class="chip ${f.kind === 'unknown' ? 'chip-unknown' : ''} ${state.editing === i ? 'chip-open' : ''}">
      <button class="chip-label" data-edit="${i}" title="${f.kind === 'unknown' ? 'This word was not understood and is ignored' : 'Change this filter'}">${esc(label(f))}</button>
      <button class="chip-x" data-remove="${i}" title="Remove">×</button>
    </span>`).join('')
  return `<div class="chips">${list || '<span class="dim">No filters: all sessions are shown.</span>'}
    <span class="addwrap"><button class="chip chip-add" data-add>+ Filter</button>
    ${state.editing === 'menu' ? `<div class="menu">${newFilters().map(([t], i) => `<button data-new="${i}">${esc(t)}</button>`).join('')}</div>` : ''}</span>
  </div>${typeof state.editing === 'number' ? editor(state.filters[state.editing]) : ''}`
}

const checks = (name, all, on) => all.map((v) => `<label class="opt"><input type="checkbox" name="${name}" value="${esc(v)}" ${on.includes(v) ? 'checked' : ''}> ${esc(v === 'unrated' ? '? (unrated)' : v)}</label>`).join('')
const select = (name, opts, cur) => `<select name="${name}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`
const YES_NO = [['yes', 'yes'], ['no', 'no']]

function editor(f) {
  let body = ''
  switch (f.kind) {
    case 'status': body = checks('values', STATUSES, f.values) + `<label class="opt"><input type="checkbox" name="neg" ${f.neg ? 'checked' : ''}> exclude these</label>`; break
    case 'animal': body = checks('values', [...state.animals.keys()].filter((a) => state.sessions.some((s) => s.animal === a)), f.values); break
    case 'task': body = checks('values', distinct('task'), f.values); break
    case 'timing': body = checks('values', distinct('timing'), f.values); break
    case 'num': body = `${esc(f.area ? `${f.area} neurons` : label(f).split(' ')[0])} ${select('op', [['>=', '≥'], ['>', '>'], ['=', '='], ['<', '<'], ['<=', '≤']], f.op)} <input name="value" type="number" step="any" value="${esc(f.value)}">`; break
    case 'plots': body = `Plots ${select('value', [['yes', 'has plots'], ['no', 'no plots']], f.value)}`; break
    case 'has': body = `${esc(f.area)} neuron count ${select('value', [['yes', 'recorded'], ['no', 'missing']], f.value)}`; break
    case 'check': body = `${esc(f.area)}? ${select('value', [['yes', 'yes'], ['no', 'no'], ['tbc', 'to be confirmed']], f.value)}`; break
    case 'prep': body = `${esc(f.prep)} uploaded ${select('value', YES_NO, f.value)}`; break
    case 'yesno': body = `${f.what === 'pose' ? '2d pose' : f.what === 'histology' ? 'Histology' : esc(f.what)} ${select('value', YES_NO, f.value)}`; break
    case 'run': body = `${select('value', [['yes', 'Running'], ['no', 'Not running']], f.value)} in ${checks('epochs', EPOCHS, f.epochs)}`; break
    case 'tag': body = `${select('neg', [['', 'has tag'], ['1', 'does not have tag']], f.neg ? '1' : '')} ${select('value', allTags().map((t) => [t, t]), f.value)}`; break
    case 'date': body = `from <input type="date" name="from" value="${esc(f.from || '')}"> to <input type="date" name="to" value="${esc(f.to || '')}">`; break
    case 'text': body = `Name or comment contains <input name="value" value="${esc(f.value)}" autofocus>`; break
    default: body = `<span class="dim">“${esc(f.value)}” is ignored. Remove it, or reword it (see the examples).</span>`
  }
  return `<form class="editor" data-editor>${body}<span class="grow"></span><button type="submit" class="primary">Apply</button><button type="button" data-cancel>Cancel</button></form>`
}

function readEditor(form, f) {
  const fd = new FormData(form)
  const all = (k) => fd.getAll(k).map(String)
  const g = (k) => String(fd.get(k) ?? '')
  switch (f.kind) {
    case 'status': return { ...f, values: all('values'), neg: fd.has('neg') }
    case 'animal': case 'task': case 'timing': return { ...f, values: all('values') }
    case 'num': return { ...f, op: g('op'), value: Number(g('value')) }
    case 'run': return { ...f, value: g('value'), epochs: all('epochs').length ? all('epochs') : [...EPOCHS] }
    case 'tag': return { ...f, value: g('value'), neg: g('neg') === '1' }
    case 'date': return { ...f, from: g('from') || null, to: g('to') || null }
    case 'has': case 'check': case 'prep': case 'yesno': case 'text': case 'plots': return { ...f, value: g('value') }
    default: return f
  }
}

const isEmpty = (f) => (f.values && !f.values.length) || (f.kind === 'date' && !f.from && !f.to) || (f.kind === 'text' && !f.value) || (f.kind === 'num' && Number.isNaN(f.value))

function setFilters(list) {
  state.filters = list.filter((f) => !isEmpty(f))
  state.unchecked.clear()
  state.query = toQuery(state.filters)
  localStorage.setItem('ss.query', state.query)
  $('#q').value = state.query
}

// ------------------------------------------------------------------------------------------ copy

function formatNames(names) {
  if (state.format === 'python') return '[\n' + names.map((x) => `    "${x}",`).join('\n') + '\n]'
  if (state.format === 'comma') return names.join(', ')
  if (state.format === 'quoted') return names.map((x) => `"${x}"`).join(', ')
  return names.join('\n')
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true } catch {}
  const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'
  document.body.appendChild(ta); ta.select()
  let ok = false; try { ok = document.execCommand('copy') } catch {}
  ta.remove(); return ok
}

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show')
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2500)
}

async function copyNames(names) {
  if (!names.length) return toast('Nothing ticked to copy.')
  const text = formatNames(names)
  if (await copyText(text)) toast(`Copied ${names.length} session name${names.length === 1 ? '' : 's'}.`)
  else { toast('The browser blocked the clipboard: select the text below and copy it.'); const p = $('#preview'); if (p) { p.open = true; p.querySelector('textarea')?.select() } }
}

// ------------------------------------------------------------------------------------------ views

function viewSessions() {
  if (state.loadError) { $('#chips').innerHTML = ''; $('#main').innerHTML = `<div class="flagbox">Could not read the data: ${state.loadError}</div>`; return }
  const shown = state.sessions.filter((s) => matches(state.filters, s))
  const picked = sorted(shown).filter((s) => !state.unchecked.has(s.name)).map((s) => s.name)
  $('#chips').innerHTML = chips()
  $('#main').innerHTML = `
    <div class="bar">
      <span><b>${shown.length}</b> of ${state.sessions.length} sessions match · <b>${picked.length}</b> ticked</span>
      <span class="grow"></span>
      <label class="dim">Copy as ${select('format', [['lines', 'one per line'], ['python', 'Python list'], ['quoted', '"a", "b"'], ['comma', 'a, b']], state.format)}</label>
      <button class="primary" data-copy>Copy ${picked.length} name${picked.length === 1 ? '' : 's'}</button>
    </div>
    <details id="preview"><summary>Preview what will be copied</summary><textarea readonly rows="${Math.min(12, picked.length + 2)}">${esc(formatNames(picked))}</textarea></details>
    ${table(shown)}`
  $('#main').dataset.picked = JSON.stringify(picked)
}

function viewAnimal(name) {
  const a = state.animals.get(name) || { name, tagList: [] }
  const list = state.sessions.filter((s) => s.animal === name)
  const dates = list.map((s) => s.date).filter(Boolean).sort()
  const t0 = dates.length ? new Date(dates[0]).getTime() : 0, t1 = dates.length ? new Date(dates.at(-1)).getTime() : 1
  const span = Math.max(1, t1 - t0)
  const dots = list.filter((s) => s.date).map((s) => `<a class="tl-dot st-${s.status.replace(/\s/g, '').toLowerCase()}" href="#/session/${encodeURIComponent(s.name)}" style="left:${((new Date(s.date).getTime() - t0) / span) * 100}%" title="${esc(s.name)} · ${esc(s.status)}"></a>`).join('')
  const counts = STATUSES.map((st) => [st, list.filter((s) => s.status === st).length]).filter(([, c]) => c)
  $('#chips').innerHTML = ''
  $('#main').innerHTML = `
    <div class="crumbs"><a href="#/">Sessions</a> › Animal</div>
    <h1>${esc(name)} ${a.tagList.map((t) => `<span class="tag">${esc(t)}</span>`).join(' ')}</h1>
    <div class="cards">
      <div class="card"><div class="k">CBS Id</div><div class="v mono">${n(a.cbs_id)}</div></div>
      <div class="card"><div class="k">Rivet date</div><div class="v mono">${n(a.rivet_date)}</div></div>
      <div class="card"><div class="k">BL</div><div class="v">${n(a.bl)}</div></div>
      <div class="card"><div class="k">Imaged</div><div class="v">${n(a.imaged)}</div></div>
      <div class="card"><div class="k">Sessions</div><div class="v">${list.length} <span class="dim small">${counts.map(([st, c]) => `${c} ${esc(st === 'unrated' ? '?' : st)}`).join(' · ')}</span></div></div>
    </div>
    ${dates.length ? `<div class="timeline"><div class="tl-line">${dots}</div><div class="tl-ends mono"><span>${dates[0]}</span><span>${dates.at(-1)}</span></div></div>` : ''}
    <div class="bar"><span class="grow"></span><button data-filter-animal="${esc(name)}">Filter the table by ${esc(name)}</button><button class="primary" data-copy-these>Copy ${list.length} names</button></div>
    ${charts(name)}${gallery(name)}
    ${list.length ? table(list, { select: false }) : '<p class="dim">No sessions recorded for this animal.</p>'}`
  $('#main').dataset.picked = JSON.stringify(sorted(list).map((s) => s.name))
}

const caption = (f) => f.replace(/\.[^.]+$/, '').replace(/^\d+[_ -]+/, '').replace(/_/g, ' ')
// plot_data rows (session, plot, series, x, y, type) -> small SVG charts, one per plot name
const PALETTE = ['var(--blue)', 'var(--accent)', 'var(--green)', 'var(--violet)', 'var(--red)', 'var(--dim)']
function charts(name) {
  const rows = state.charts?.get(name) || []
  if (!rows.length) return ''
  const byPlot = new Map()
  for (const r of rows) { if (!byPlot.has(r.plot)) byPlot.set(r.plot, []); byPlot.get(r.plot).push(r) }
  return `<h2>Charts</h2><div class="plots">${[...byPlot].map(([plot, pts]) => `<figure class="plot chart"><figcaption class="ctitle">${esc(plot || 'Untitled')}</figcaption>${chart(pts)}</figure>`).join('')}</div>`
}

function chart(pts) {
  const W = 320, H = 190, L = 40, R = 10, T = 10, B = 26
  const type = (pts.find((p) => p.type)?.type || '').toLowerCase()
  const numX = pts.every((p) => p.x !== '' && !Number.isNaN(Number(p.x)))
  const bar = type === 'bar' || (!numX && type !== 'line' && type !== 'scatter')
  const series = [...new Set(pts.map((p) => p.series || ''))]
  const ys = pts.map((p) => Number(p.y)).filter((v) => !Number.isNaN(v))
  if (!ys.length) return '<p class="dim small">No numbers to draw.</p>'
  let y0 = Math.min(0, ...ys), y1 = Math.max(...ys); if (y1 === y0) y1 = y0 + 1
  const sy = (v) => T + (H - T - B) * (1 - (v - y0) / (y1 - y0))
  const fmt = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 1 ? +v.toFixed(2) : +v.toPrecision(2))
  let marks = '', xaxis = ''
  if (bar) {
    const cats = [...new Set(pts.map((p) => p.x))]
    const band = (W - L - R) / cats.length, bw = Math.max(2, (band * 0.8) / series.length)
    pts.forEach((p) => {
      const i = cats.indexOf(p.x), j = series.indexOf(p.series || ''), v = Number(p.y)
      if (Number.isNaN(v)) return
      const x = L + i * band + band * 0.1 + j * bw, y = sy(Math.max(v, 0)), h = Math.abs(sy(v) - sy(0))
      marks += `<rect x="${x}" y="${y}" width="${bw - 1}" height="${Math.max(h, 0.5)}" fill="${PALETTE[j % 6]}"><title>${esc(p.series ? p.series + ' · ' : '')}${esc(p.x)}: ${esc(p.y)}</title></rect>`
    })
    xaxis = cats.map((c, i) => `<text x="${L + (i + 0.5) * band}" y="${H - 8}" text-anchor="middle">${esc(String(c).slice(0, 10))}</text>`).join('')
  } else {
    const xs = pts.map((p) => Number(p.x)); let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x1 === x0) x1 = x0 + 1
    const sx = (v) => L + (W - L - R) * ((v - x0) / (x1 - x0))
    series.forEach((ser, j) => {
      const sp = pts.filter((p) => (p.series || '') === ser && !Number.isNaN(Number(p.y))).sort((a, b) => a.x - b.x)
      if (type !== 'scatter') marks += `<polyline fill="none" stroke="${PALETTE[j % 6]}" stroke-width="1.6" points="${sp.map((p) => `${sx(+p.x)},${sy(+p.y)}`).join(' ')}"/>`
      marks += sp.map((p) => `<circle cx="${sx(+p.x)}" cy="${sy(+p.y)}" r="${type === 'scatter' ? 3 : 2}" fill="${PALETTE[j % 6]}"><title>${esc(ser ? ser + ' · ' : '')}x ${esc(p.x)}, y ${esc(p.y)}</title></circle>`).join('')
    })
    xaxis = [x0, (x0 + x1) / 2, x1].map((v) => `<text x="${sx(v)}" y="${H - 8}" text-anchor="middle">${fmt(v)}</text>`).join('')
  }
  const yaxis = [y0, (y0 + y1) / 2, y1].map((v) => `<text x="${L - 5}" y="${sy(v) + 3}" text-anchor="end">${fmt(v)}</text><line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" class="grid"/>`).join('')
  const legend = series.length > 1 || series[0] ? `<div class="legend">${series.map((s, j) => `<span><i style="background:${PALETTE[j % 6]}"></i>${esc(s || '–')}</span>`).join('')}</div>` : ''
  return `<svg viewBox="0 0 ${W} ${H}" class="svgchart">${yaxis}<line x1="${L}" x2="${W - R}" y1="${sy(y0 > 0 ? y0 : 0)}" y2="${sy(y0 > 0 ? y0 : 0)}" class="axis"/>${marks}${xaxis}</svg>${legend}`
}

function gallery(name) {
  const files = state.plots?.[name] || []
  if (!files.length) return ''
  const url = (f) => `data/plots/${encodeURIComponent(name)}/${encodeURIComponent(f)}`
  return `<h2>Plots</h2><div class="plots">${files.map((f) => /\.(pdf|html?)$/i.test(f)
    ? `<figure class="plot"><a class="file" href="${url(f)}" target="_blank">Open ${esc(f)}</a><figcaption>${esc(caption(f))}</figcaption></figure>`
    : `<figure class="plot"><img src="${url(f)}" alt="${esc(caption(f))}" data-zoom loading="lazy"><figcaption>${esc(caption(f))}</figcaption></figure>`).join('')}</div>`
}
function extraRows(s) {
  const rows = EXTRA.filter((e) => s[e.name] !== '' && s[e.name] !== null && s[e.name] !== undefined)
  return rows.length ? `<h2>More</h2><table class="kv">${rows.map((e) => `<tr><th>${esc(e.name)}</th><td>${esc(s[e.name])}</td></tr>`).join('')}</table>` : ''
}

function bars(s) {
  const max = Math.max(1, ...state.sessions.flatMap((x) => AREAS.map((a) => x[`${a}_n`] || 0)))
  return AREAS.map((a) => {
    const v = s[`${a}_n`]
    return `<div class="barrow"><span class="bk">${a}</span><span class="btrack">${v ? `<span class="bfill" style="width:${(v / max) * 100}%"></span>` : ''}</span><span class="bv">${v ?? '<span class="dim">not counted</span>'}</span></div>`
  }).join('')
}

// ------------------------------------------------------------------------------------------ editing

const sv = (v) => (v === null || v === undefined ? '' : String(v))
function editSessionForm(s) {
  const ynSel = (k, opts = [['', '–'], ['yes', 'yes'], ['no', 'no']]) => `<select name="${k}">${opts.map(([v, t]) => `<option value="${v}" ${sv(s[k]) === v ? 'selected' : ''}>${t}</option>`).join('')}</select>`
  const text = (k, w = '') => `<input name="${k}" value="${esc(sv(s[k]))}" ${w}>`
  const field = (label, input) => `<label class="ef"><span>${label}</span>${input}</label>`
  const known = new Set(['name', 'animal', 'date', 'comment_same_as', 'flags', 'tagList', 'plotCount'])
  const extra = EXTRA.filter((e) => !known.has(e.name))
  $('#main').innerHTML = `
    <div class="crumbs"><a href="#/">Sessions</a> › <a href="#/animal/${esc(s.animal)}">${esc(s.animal)}</a> › Edit session</div>
    <form class="editsession" data-edit-form="${esc(s.name)}">
      <div class="titlerow"><h1 class="mono">${esc(s.name)}</h1><span class="grow"></span>
        <button type="button" data-cancel-edit>Cancel</button><button class="primary" type="submit">Save</button></div>
      <p id="editmsg" class="small"></p>
      <h2>Running</h2>
      <div class="efrow">${EPOCHS.map((e) => field(e, ynSel(`run_${e}`))).join('')}</div>
      <h2>Session</h2>
      <div class="efrow">
        ${field('Status', `<select name="status">${STATUSES.map((v) => `<option value="${v}" ${s.status === v ? 'selected' : ''}>${v === 'unrated' ? '? (unrated)' : v}</option>`).join('')}</select>`)}
        ${field('Tags <span class="dim">(a; b)</span>', text('tags'))}
        ${field('Task', text('task', 'size="8"'))}${field('Timing', text('timing', 'size="9" placeholder="10-50-10"'))}
        ${field('Probes', text('probes', 'size="3"'))}${field('Bad trials', text('bad_trials', 'size="6"'))}${field('Cutoff perc', text('cutoff_perc', 'size="7"'))}
      </div>
      <h2>Neurons per area</h2>
      <div class="efrow">${AREAS.map((a) => field(a, text(`${a}_n`, 'size="5" inputmode="numeric"'))).join('')}</div>
      <h2>Checks</h2>
      <div class="efrow">
        ${field('MOs?', ynSel('MOs_check', [['', '–'], ['yes', 'yes'], ['no', 'no'], ['tbc', 'tbc']]))}${field('VAL?', ynSel('VAL_check', [['', '–'], ['yes', 'yes'], ['no', 'no'], ['tbc', 'tbc']]))}
        ${field('Histology', ynSel('histology'))}${field('2d pose', ynSel('pose2d'))}
        ${Object.entries(PREP).map(([p, f]) => field(`${p} uploaded`, ynSel(f))).join('')}
      </div>
      ${extra.length ? `<h2>More</h2><div class="efrow">${extra.map((e) => field(esc(e.name), text(e.name))).join('')}</div>` : ''}
      <h2>Comment</h2>
      <textarea name="comment" rows="4">${esc(sv(s.comment))}</textarea>
    </form>`
}

async function saveSession(form) {
  const name = form.dataset.editForm
  const s = state.sessions.find((x) => x.name === name)
  const changes = {}
  for (const el of form.elements) {
    if (!el.name) continue
    const v = el.value.trim()
    if (v !== sv(s[el.name]).trim()) changes[el.name] = v
  }
  for (const k of [...NUMS, 'cutoff_perc']) if (k in changes && changes[k] !== '' && !(k === 'cutoff_perc' && changes[k] === 'bimodal') && Number.isNaN(Number(changes[k]))) return ($('#editmsg').className = 'small bad', $('#editmsg').textContent = `${k} should be a number`)
  if (!Object.keys(changes).length) { state.editingSession = null; route(); return }
  $('#editmsg').className = 'small dim'; $('#editmsg').textContent = 'Saving…'
  try {
    const r = await fetch('api/edit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, changes }) })
    const out = await r.json()
    if (!r.ok) throw new Error(out.error || r.status)
    Object.assign(s, changes); typed(s)
    state.editingSession = null; route()
    toast(`Saved ${Object.keys(changes).length} change${Object.keys(changes).length > 1 ? 's' : ''}.`)
  } catch (err) { $('#editmsg').className = 'small bad'; $('#editmsg').textContent = `Not saved: ${err.message}` }
}

function viewSession(name) {
  const s = state.sessions.find((x) => x.name === name)
  $('#chips').innerHTML = ''
  if (!s) { $('#main').innerHTML = `<div class="crumbs"><a href="#/">Sessions</a></div><p>No session called ${esc(name)}.</p>`; return }
  const sib = state.sessions.filter((x) => x.animal === s.animal).sort((a, b) => (a.date + a.name < b.date + b.name ? -1 : 1))
  const i = sib.indexOf(s), prev = sib[i - 1], next = sib[i + 1]
  if (state.editingSession === s.name) return editSessionForm(s)
  const row = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`
  const ynText = (v) => (v === 'yes' ? 'yes' : v === 'no' ? 'no' : v === 'tbc' ? 'to be confirmed' : '<span class="dim">not recorded</span>')
  $('#main').innerHTML = `
    <div class="crumbs"><a href="#/">Sessions</a> › <a href="#/animal/${esc(s.animal)}">${esc(s.animal)}</a> › Session</div>
    <div class="titlerow"><h1 class="mono">${esc(s.name)}</h1>${statusPill(s.status)}<span class="grow"></span>
      ${prev ? `<a class="btn" href="#/session/${encodeURIComponent(prev.name)}" title="${esc(prev.name)}">‹ previous</a>` : ''}
      ${next ? `<a class="btn" href="#/session/${encodeURIComponent(next.name)}" title="${esc(next.name)}">next ›</a>` : ''}
      ${state.editable ? `<button data-edit-session="${esc(s.name)}" title="Change this session's data">Edit</button>` : ''}
      <button class="primary" data-copy-one="${esc(s.name)}">Copy name</button></div>
    ${s.flags ? `<div class="flagbox">Notes from the import: ${esc(s.flags)}</div>` : ''}
    <div class="cols">
      <div>
        <h2>Comment</h2>
        <p class="comment">${s.comment ? esc(s.comment) : '<span class="dim">No comment.</span>'}</p>
        ${s.comment_same_as ? `<p class="dim small">Notion said “Same”: this is the comment of <a href="#/session/${encodeURIComponent(s.comment_same_as)}">${esc(s.comment_same_as)}</a>.</p>` : ''}
        <h2>Neurons per area</h2>
        <div class="bars">${bars(s)}</div>
      </div>
      <div>
        <h2>Session</h2>
        <table class="kv">
          ${row('Animal', `<a href="#/animal/${esc(s.animal)}">${esc(s.animal)}</a>`)}
          ${row('Date', `<span class="mono">${esc(s.date) || '–'}</span>`)}
          ${row('Task', `${esc(s.task) || '–'} ${s.timing ? `<span class="dim">timing</span> <span class="mono">${esc(s.timing)}</span>` : ''}`)}
          ${row('Probes', n(s.probes))}
          ${row('Tags', s.tagList.map((t) => `<span class="tag">${esc(t)}</span>`).join(' ') || '–')}
          ${row('Running', EPOCHS.map((e) => `${e} ${ynText(s[`run_${e}`])}`).join(' · '))}
          ${row('Bad trials', n(s.bad_trials))}
          ${row('Cutoff perc', n(s.cutoff_perc))}
          ${row('MOs? / VAL?', `${ynText(s.MOs_check)} / ${ynText(s.VAL_check)}`)}
          ${row('Histology', ynText(s.histology))}
          ${row('2d pose', ynText(s.pose2d))}
        </table>
        <h2>Preprocessing uploaded</h2>
        <table class="kv">${Object.entries(PREP).map(([p, f]) => row(p, ynText(s[f]))).join('')}</table>
        ${extraRows(s)}
      </div>
    </div>
    ${charts(s.name)}${gallery(s.name)}`
}

const fillPrompt = (t, dir) => t.replace(/^<!--[\s\S]*?-->\s*/, '').replaceAll('{{DATA_DIR}}', dir || '<the folder with the CSVs>')
const modeText = (c) => !c.exists ? '' : c.link
  ? 'A link: the app reads it live each time you refresh the page. For a Google Sheet, share it as “Anyone with the link can view”.'
  : c.remote
  ? 'On another computer: double-click <b>Pull sessions.command</b> in the app folder to copy it here, then refresh this page.'
  : 'On this computer: the app reads it directly, so there is nothing to pull. Just refresh the page.'

const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[b & 63]).join('')

function editingSection(conf) {
  if (!conf.exists) return '<p class="dim small">Set a data path first.</p>'
  if (conf.remote) return '<p class="dim small">The data lives on another computer: edit it there (or with code), then pull. Editing from the app works for a folder on this computer or a Google Sheet.</p>'
  if (!conf.sheet && conf.link) return '<p class="dim small">This link can only be read.</p>'
  if (!conf.sheet) return '<p class="small">On: the <b>Edit</b> button on a session page writes straight into <span class="mono">sessions.csv</span> in your data folder.</p>'
  const key = conf.editToken || newKey()
  return `<form class="settings" data-editing>
    <p class="small">${conf.editable ? '<b class="ok">On.</b> The <b>Edit</b> button on a session page changes the Sheet.' : 'Off. Set it up once (about 3 minutes) to get an <b>Edit</b> button on session pages that changes the Sheet. Only this computer can edit: other people using the link stay read-only.'}</p>
    <ol class="small steps">
      <li>Your private key (keep it to yourself): <input name="editToken" value="${esc(key)}" class="mono" size="34" readonly> <button type="button" data-new-key>New key</button></li>
      <li><button type="button" data-copy-script>Copy the script</button> (it has the key in it).</li>
      <li>In the Sheet: <b>Extensions › Apps Script</b>. Replace everything there with the script, and save.</li>
      <li><b>Deploy › New deployment</b>, gear icon › <b>Web app</b>. Execute as: <b>Me</b>. Who has access: <b>Anyone</b>. Deploy, allow access, and copy the <b>Web app URL</b>.</li>
      <li>Paste it here: <input name="editUrl" value="${esc(conf.editUrl || '')}" placeholder="https://script.google.com/macros/s/…/exec" size="46"> <button class="primary" type="submit">Save</button></li>
    </ol>
    <p id="editingmsg" class="small"></p>
    <p class="dim small">If you press New key, copy the script again, replace it in Apps Script, and use Deploy › Manage deployments › edit › New version.</p>
  </form>`
}

async function saveEditing(form) {
  const msg = $('#editingmsg')
  try {
    const r = await fetch('api/config', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ editUrl: form.editUrl.value, editToken: form.editToken.value }) })
    const out = await r.json()
    if (!r.ok) throw new Error(out.error || r.status)
    state.editable = out.editable
    msg.className = 'small ok'; msg.textContent = out.editable ? 'Saved. Session pages now have an Edit button.' : 'Saved.'
  } catch (err) { msg.className = 'small bad'; msg.textContent = `Not saved: ${err.message}` }
}

async function viewSettings() {
  $('#chips').innerHTML = ''
  let conf = { path: '', exists: false }
  try { conf = await (await fetch('api/config', { cache: 'no-store' })).json() } catch {}
  $('#main').innerHTML = `
    <div class="crumbs"><a href="#/">Sessions</a> › Settings</div>
    <h1>Settings</h1>
    <form class="settings" data-settings>
      <label for="addr"><b>Data path</b> <span class="dim">(where sessions, animals and plot data live)</span></label>
      <div class="row"><input id="addr" name="path" spellcheck="false" placeholder="~/metadata   or   user@host:/folder" value="${esc(conf.path)}"><button class="primary" type="submit">Save</button></div>
      <p class="dim small">A Google Sheet link, a folder on this computer (<span class="mono">/Users/me/metadata</span> or <span class="mono">~/metadata</span>), or on another
        computer as <span class="mono">user@host:/folder</span>. Saved in <span class="mono">data.conf</span> in the app folder (not in git).</p>
      <p id="savemode" class="small">${modeText(conf)}</p>
      <p id="savemsg" class="small ${conf.warning ? 'bad' : ''}">${esc(conf.warning || '')}</p>
    </form>
    <h2>Editing</h2>
    ${editingSection(conf)}
    <h2>Prompt for Claude Code</h2>
    <p class="dim small">Paste this into Claude Code on the computer that writes the CSVs, so it knows what these files are and how to add neuron counts, columns and plots.</p>
    <div class="bar"><button class="primary" data-copy-prompt>Copy prompt</button></div>
    <textarea id="prompt" class="prompt" readonly rows="16"></textarea>`
  try { $('#prompt').value = fillPrompt(await (await fetch('PROMPT-for-remote-Claude-Code.md', { cache: 'no-store' })).text(), conf.dir) } catch {}
}

function route() {
  const h = decodeURIComponent(location.hash.slice(1) || '/')
  document.body.dataset.view = h.startsWith('/animal/') ? 'animal' : h.startsWith('/session/') ? 'session' : h === '/settings' ? 'settings' : 'sessions'
  if (h === '/settings') viewSettings()
  else if (h.startsWith('/animal/')) viewAnimal(h.slice(8))
  else if (h.startsWith('/session/')) viewSession(h.slice(9))
  else viewSessions()
}

// ------------------------------------------------------------------------------------------ events

const themeLabel = () => { $('#theme').textContent = document.documentElement.dataset.theme === 'light' ? 'Dark mode' : 'Light mode' }

function wire() {
  themeLabel()
  const q = $('#q')
  q.value = state.query
  q.addEventListener('input', () => {
    state.query = q.value; state.filters = parseQuery(q.value); state.editing = null; state.unchecked.clear()
    localStorage.setItem('ss.query', state.query)
    if (document.body.dataset.view !== 'sessions') location.hash = '#/'
    else viewSessions()
  })
  q.addEventListener('keydown', (e) => { if (e.key === 'Escape') { q.value = ''; q.dispatchEvent(new Event('input')) } })
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== q && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); q.select() }
    if (e.key === 'Escape') $('#lightbox').classList.remove('show')
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') { e.preventDefault(); copyNames(JSON.parse($('#main').dataset.picked || '[]')) }
  })

  document.addEventListener('click', (e) => {
    if (e.target.matches('img[data-zoom]')) { const lb = $('#lightbox'); lb.querySelector('img').src = e.target.src; lb.classList.add('show'); return }
    if (e.target.closest('#lightbox')) { $('#lightbox').classList.remove('show'); return }
    if (e.target.closest('#theme')) { const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; document.documentElement.dataset.theme = next; localStorage.setItem('ss.theme', next); themeLabel(); return }
    const t = e.target.closest('button, th[data-sort], input[type=checkbox], a')
    if (!t) { if (state.editing === 'menu') { state.editing = null; viewSessions() } return }
    const d = t.dataset
    if (d.sort) { state.sort = state.sort.key === d.sort ? { key: d.sort, dir: -state.sort.dir } : { key: d.sort, dir: d.sort === 'date' || d.sort === 'name' || d.sort === 'animal' ? 1 : -1 }; route() }
    else if (d.check !== undefined) { t.checked ? state.unchecked.delete(d.check) : state.unchecked.add(d.check); viewSessions() }
    else if (d.checkall !== undefined) { const shown = state.sessions.filter((s) => matches(state.filters, s)); shown.forEach((s) => (t.checked ? state.unchecked.delete(s.name) : state.unchecked.add(s.name))); viewSessions() }
    else if (d.copy !== undefined || d.copyThese !== undefined) copyNames(JSON.parse($('#main').dataset.picked || '[]'))
    else if (d.copyOne) copyNames([d.copyOne])
    else if (d.newKey !== undefined) { t.form.editToken.value = newKey(); toast('New key: copy the script again and save.') }
    else if (d.copyScript !== undefined) {
      // save the key first, so the script and the app agree
      const form = t.form
      fetch('api/config', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ editToken: form.editToken.value }) })
        .then(() => fetch('api/sheet-script', { cache: 'no-store' })).then((r) => r.text()).then(copyText).then((ok) => toast(ok ? 'Script copied (with your key).' : 'Could not copy the script.'))
    }
    else if (d.editSession) { state.editingSession = d.editSession; route() }
    else if (d.cancelEdit !== undefined) { state.editingSession = null; route() }
    else if (d.copyPrompt !== undefined) copyText($('#prompt').value).then((ok) => toast(ok ? 'Prompt copied.' : 'Select the text and copy it.'))
    else if (d.remove) { state.editing = null; setFilters(state.filters.filter((_, i) => i !== +d.remove)); viewSessions() }
    else if (d.edit) { state.editing = state.editing === +d.edit ? null : +d.edit; viewSessions() }
    else if (d.add !== undefined) { state.editing = state.editing === 'menu' ? null : 'menu'; viewSessions() }
    else if (d.new) { state.filters.push(newFilters()[+d.new][1]()); state.editing = state.filters.length - 1; viewSessions() }
    else if (d.cancel !== undefined) { state.filters = state.filters.filter((f) => !isEmpty(f)); state.editing = null; viewSessions() }
    else if (d.filterAnimal) { setFilters([...state.filters.filter((f) => f.kind !== 'animal'), { kind: 'animal', values: [d.filterAnimal] }]); location.hash = '#/' }
    else if (d.example !== undefined) { q.value = t.textContent; q.dispatchEvent(new Event('input')) }
  })

  document.addEventListener('submit', async (e) => {
    if (e.target.matches('[data-edit-form]')) { e.preventDefault(); saveSession(e.target); return }
    if (e.target.matches('[data-editing]')) { e.preventDefault(); saveEditing(e.target); return }
    if (e.target.matches('[data-settings]')) {
      e.preventDefault()
      const msg = $('#savemsg')
      try {
        const r = await fetch('api/config', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: e.target.path.value }) })
        const out = await r.json()
        if (!r.ok) throw new Error(out.error || r.status)
        e.target.path.value = out.path
        $('#savemode').innerHTML = modeText(out)
        msg.className = `small ${out.warning ? 'bad' : 'ok'}`; msg.textContent = out.warning ? `Saved, but: ${out.warning}` : 'Saved.'
        const pr = $('#prompt'); if (pr) pr.value = fillPrompt(await (await fetch('PROMPT-for-remote-Claude-Code.md', { cache: 'no-store' })).text(), out.dir)
      } catch (err) { msg.className = 'small bad'; msg.textContent = `Not saved: ${err.message}` }
      return
    }
    if (!e.target.matches('[data-editor]')) return
    e.preventDefault()
    const i = state.editing
    const list = [...state.filters]; list[i] = readEditor(e.target, list[i])
    state.editing = null; setFilters(list); viewSessions()
  })
  document.addEventListener('change', (e) => {
    if (e.target.name === 'format' && !e.target.closest('form')) { state.format = e.target.value; localStorage.setItem('ss.format', state.format); route() }
  })
  window.addEventListener('hashchange', () => { state.editing = null; state.editingSession = null; route(); window.scrollTo(0, 0) })
}

load().then(() => {
  state.filters = parseQuery(state.query)
  wire(); route()
  fetch('api/status', { cache: 'no-store' }).then((r) => r.json()).then((st) => {
    state.editable = !!st.editable && !state.example
    if (state.editable && document.body.dataset.view === 'session') route()
    if (st.stale) document.body.insertAdjacentHTML('afterbegin', '<div class="examplebar">The app was updated: restart it (Ctrl+C and <b>./start.sh</b> again, or run <b>Install login item.command</b>) to use the new version.</div>')
  }).catch(() => {})
  if (state.example) document.body.insertAdjacentHTML('afterbegin', '<div class="examplebar">Showing <b>example data</b> (fake sessions). Set your data path in <a href="#/settings">Settings</a> (if it is on another computer, then run Pull sessions.command).</div>')
  if (state.live) $('#pulled').textContent = 'Live from the data link'
  else if (state.pulled && !state.example) $('#pulled').textContent = `Data from ${state.pulled.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`
}).catch((err) => {
  // Still let Settings open, so a wrong data path can be fixed
  state.loadError = location.protocol === 'file:'
    ? 'Start the app (<code>./start.sh</code> or <code>node server.mjs</code> in this folder) and open the address it prints; opening index.html directly does not work.'
    : `${esc(err.message)}. Check the data path in <a href="#/settings">Settings</a>, then refresh the page.`
  try { wire() } catch {}
  route()
})
