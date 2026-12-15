// Serves this folder on http://localhost:4380 (only to this computer). No dependencies: needs Node only.
//   node server.mjs            (or ./start.sh; "Install login item.command" runs it at every login on a Mac)
//   node server.mjs 4390       another port
import { createServer } from 'node:http'
import { readdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const port = Number(process.argv[2] || process.env.PORT || 4380)
const PLOT = /\.(png|jpe?g|svg|gif|webp|pdf|html?)$/i

// data/plots/<session or animal name>/<files>  ->  { name: [files] }
async function plots() {
  const out = {}
  const dir = join(root, 'data', 'plots')
  let names = []
  try { names = await readdir(dir, { withFileTypes: true }) } catch { return out }
  for (const d of names) {
    if (!d.isDirectory()) continue
    const files = (await readdir(join(dir, d.name))).filter((f) => PLOT.test(f) && !f.startsWith('.'))
    if (files.length) out[d.name] = files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  }
  return out
}

// remote.conf: where the master CSVs live. Read and changed from the Settings page.
const CONF = join(root, 'remote.conf')
const ADDRESS = /^([\w.-]+@[\w.-]+):(\/[^'"`$\\;\n\r]*)$/ // user@host:/absolute/folder, nothing the shell could misread

async function readConf() {
  let text = ''
  try { text = await readFile(CONF, 'utf8') } catch { return { host: '', dir: '', exists: false } }
  const get = (k) => (text.match(new RegExp(`^${k}="([^"]*)"`, 'm')) || [])[1] || ''
  return { host: get('REMOTE_HOST'), dir: get('REMOTE_DIR'), exists: true }
}

async function writeConf(address) {
  const m = address.trim().replace(/\/+$/, '').match(ADDRESS)
  if (!m) throw new Error('Write it as user@host:/folder, for example me@server.example.ac.uk:/data/metadata')
  const text = `# Where the master copy of the CSVs lives (the remote computer). Changed from the app's Settings page.\n# "Pull sessions.command" and "Upload starting CSVs.command" read this.\nREMOTE_HOST="${m[1]}"\nREMOTE_DIR="${m[2] || '/'}"\n`
  await writeFile(CONF + '.tmp', text)
  await rename(CONF + '.tmp', CONF)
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
      const { address } = JSON.parse(await readBody(req))
      await writeConf(String(address || ''))
      return json(200, await readConf())
    } catch (e) { return json(400, { error: e.message }) }
  }
  if (path === '/api/plots') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(await plots())); return }
  if (path.endsWith('/')) path += 'index.html'
  const file = normalize(join(root, path))
  if (!file.startsWith(root.endsWith(sep) ? root : root + sep) || /[\\/]tools[\\/]/.test(file) || /remote\.conf/.test(file)) { res.writeHead(403).end(); return }
  try {
    const body = await readFile(file)
    const { mtime } = await stat(file)
    res.writeHead(200, { 'last-modified': mtime.toUTCString(), 'content-type': (TYPES[extname(file).toLowerCase()] || 'application/octet-stream') + '; charset=utf-8', 'cache-control': 'no-store' })
    res.end(body)
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found')
  }
}).listen(port, '127.0.0.1', () => console.log(`Session selector: http://localhost:${port}  (Ctrl+C to stop)`))
