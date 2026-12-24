import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { handle } from './api.js'

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const assets = { '/': read('index.html'), '/style.css': read('style.css'), '/app.js': read('app.js') }

function sqlite(file) {
  const db = new DatabaseSync(file)
  db.exec(read('drizzle/0000_products.sql'))
  return {
    prepare(sql) {
      const statement = db.prepare(sql)
      return {
        bind(...args) {
          return {
            first: () => statement.get(...args),
            all: () => ({results: statement.all(...args)}),
            run: () => statement.run(...args)
          }
        }
      }
    },
    close: () => db.close()
  }
}

export function start(port, file, options = {}) {
  const DB = sqlite(file)
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1:' + server.address().port)
      const init = {method: req.method, headers: req.headers}
      if (!['GET','HEAD'].includes(req.method)) {
        init.body = req
        init.duplex = 'half'
      }
      const result = await handle(new Request(url, init), {DB, ...options}, assets)
      res.writeHead(result.status, Object.fromEntries(result.headers))
      res.end(Buffer.from(await result.arrayBuffer()))
    } catch {
      res.writeHead(500).end()
    }
  })
  server.on('close', () => DB.close())
  return server.listen(port, '127.0.0.1')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 8080)
  start(port, process.env.DB_FILE || 'trailstock.sqlite', {
    PARTNER_API_URL: process.env.PARTNER_API_URL,
    ADMIN_KEY: process.env.ADMIN_KEY
  }).on('listening', () => console.log('Trailstock at http://127.0.0.1:' + port))
}
