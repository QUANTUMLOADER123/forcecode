/* Zero-dependency static server for the built app (dist/).
 * Used by the Electron shell so the app runs from http://127.0.0.1 —
 * identical origin behaviour to the web version (CORS, workers, monaco). */
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

const DIST = path.join(__dirname, '..', 'dist')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}

function startServer() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    return Promise.reject(
      new Error('dist/index.html not found — run `npm run build` first'),
    )
  }
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0])
        let filePath = path.normalize(path.join(DIST, urlPath))
        if (!filePath.startsWith(DIST)) {
          res.writeHead(403).end('Forbidden')
          return
        }
        if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
          filePath = path.join(filePath, 'index.html')
        }
        if (!fs.existsSync(filePath)) {
          // SPA fallback
          filePath = path.join(DIST, 'index.html')
        }
        const ext = path.extname(filePath).toLowerCase()
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
        })
        fs.createReadStream(filePath).pipe(res)
      } catch (e) {
        res.writeHead(500).end(String(e && e.message))
      }
    })
    server.on('error', reject)
    // Port0 = random free port; the shell opens the window at the real port.
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      resolve({ port, url: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(r)) })
    })
  })
}

module.exports = { startServer }
