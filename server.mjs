// Serves this folder on http://localhost:4380 (only to this computer). No dependencies: needs Node only.
//   node server.mjs            (or ./start.sh; "Install login item.command" runs it at every login on a Mac)
//   node server.mjs 4390       another port
import { createServer } from 'node:http'
import { readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const port = Number(process.argv[2] || process.env.PORT || 4380)
const PLOT = /\.(png|jpe?g|svg|gif|webp|pdf|html?)$/i

// data.conf: DATA_PATH, where the CSVs live. Read and changed from the Settings page.
//   user@host:/folder  -> on another computer; "Pull sessions.command" copies it into ./data, which the app reads
//   /folder or ~/folder -> on this computer; the app reads it directly, nothing to pull
// (An older remote.conf with REMOTE_HOST and REMOTE_DIR still works.)
const CONF = join(root, 'data.conf')
const OLD_CONF = join(root, 'remote.conf')
const REMOTE = /^([\w.-]+@[\w.-]+):(\/.*)$/
const SAFE = /^[^'"`$\;\n\r]+$/ // nothing the shell scripts could misread

async function readConf() {
  let text = ''
  let path = ''
  try {
    text = await readFile(CONF, 'utf8')
    path = (text.match(/^DATA_PATH="([^"]*)"/m) || [])[1] || ''
  } catch {
    try {
      text = await readFile(OLD_CONF, 'utf8')
      const get = (k) => (text.match(new RegExp(`^${k}="([^"]*)"`, 'm')) || [])[1] || ''
      if (get('REMOTE_HOST')) path = `${get('REMOTE_HOST')}:${get('REMOTE_DIR')}`
    } catch {}
  }
  const m = path.match(REMOTE)
  const remote = !!m
  const dir = m ? m[2] : path
  const local = !remote && path ? expand(path) : ''
  let warning = ''
  if (local) {
    try { await stat(join(local, 'sessions.csv')) } catch { warning = `There is no sessions.csv in ${local} yet.` }
  }
  return { path, remote, dir, exists: !!path, warning }
}

const expand = (p) => resolve(p.startsWith('~') ? homedir() + p.slice(1) : p)

/** The folder the app reads sessions.csv, animals.csv and plots/ from. data/example (fake data, in git) is used
 *  until a data path is set, or until the first pull from another computer. */
async function source() {
  const c = await readConf()
  if (c.exists && !c.remote) return { dir: expand(c.path), example: false }
  const pulled = join(root, 'data')
  try { await stat(join(pulled, 'sessions.csv')); if (c.exists) return { dir: pulled, example: false } } catch {}
  return { dir: join(root, 'data', 'example'), example: true }
}
const dataDir = async () => (await source()).dir

async function writeConf(path) {
  path = path.trim()
  if (path.length > 1) path = path.replace(/\/+$/, '')
  const ok = SAFE.test(path) && (REMOTE.test(path) || /^(\/|~\/|~$)/.test(path))
  if (!ok) throw new Error('Write a folder on this computer (/Users/me/metadata or ~/metadata) or on another one (user@host:/folder)')
  const text = `# Where the CSVs live. Changed from the app's Settings page. Not in git.\n#   user@host:/folder   on another computer: "Pull sessions.command" copies it into data/\n#   /folder or ~/folder  on this computer: the app reads it directly\nDATA_PATH="${path}"\n`
  await writeFile(CONF + '.tmp', text)
  await rename(CONF + '.tmp', CONF)
  await unlink(OLD_CONF).catch(() => {}) // replaced by data.conf
}

// <data folder>/plots/<session or animal name>/<files>  ->  { name: [files] }
async function plots() {
  const out = {}
  const dir = join(await dataDir(), 'plots')
  let names = []
  try { names = await readdir(dir, { withFileTypes: true }) } catch { return out }
  for (const d of names) {
    if (!d.isDirectory()) continue
    const files = (await readdir(join(dir, d.name))).filter((f) => PLOT.test(f) && !f.startsWith('.'))
    if (files.length) out[d.name] = files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  }
  return out
}

function readBody(req) {
  return new Promise((ok, fail) => {
    let b = ''
    req.on('data', (c) => { b += c; if (b.length > 10000) req.destroy() })
    req.on('end', () => ok(b)); req.on('error', fail)
  })
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.csv': 'text/csv', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.pdf': 'application/pdf', '.htm': 'text/html' }

createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (path === '/api/config') {
    const json = (code, obj) => res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(obj))
    if (req.method === 'GET') return json(200, await readConf())
    // Only this app's own page may change the settings (not some other web page open in the browser)
    const origin = req.headers.origin || ''
    if (req.method !== 'POST' || !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin) || !/json/.test(req.headers['content-type'] || '')) return json(403, { error: 'Not allowed' })
    try {
      const { path: p } = JSON.parse(await readBody(req))
      await writeConf(String(p || ''))
      return json(200, await readConf())
    } catch (e) { return json(400, { error: e.message }) }
  }
  if (path === '/api/plots') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(await plots())); return }
  if (path.endsWith('/')) path += 'index.html'
  // /data/... comes from the data folder (see data.conf), everything else from this folder
  const base = path.startsWith('/data/') ? await dataDir() : root
  const file = normalize(join(base, path.startsWith('/data/') ? path.slice(5) : path))
  if (!file.startsWith(base.endsWith(sep) ? base : base + sep) || (base === root && (/[\\/]tools[\\/]/.test(file) || /\.conf$/.test(file)))) { res.writeHead(403).end(); return }
  try {
    const body = await readFile(file)
    const { mtime } = await stat(file)
    const example = base !== root && (await source()).example
    res.writeHead(200, { 'last-modified': mtime.toUTCString(), 'x-example-data': example ? '1' : '0', 'content-type': (TYPES[extname(file).toLowerCase()] || 'application/octet-stream') + '; charset=utf-8', 'cache-control': 'no-store' })
    res.end(body)
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found')
  }
}).listen(port, '127.0.0.1', () => console.log(`Session selector: http://localhost:${port}  (Ctrl+C to stop)`))
