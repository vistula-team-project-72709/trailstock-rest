const localSeed = [
  ['Ridgeline 32L Pack', 'Backpacks', 34900, 12],
  ['Alpine Dome 2P', 'Tents', 72990, 4],
  ['Summit Flask 750 ml', 'Hydration', 8990, 27],
  ['Ember Camp Lantern', 'Lighting', 11900, 0],
  ['Pinecrest Quilt', 'Sleeping gear', 23900, 8]
]
const testSeed = [
  ['Traverse 18L Pack', 'Backpacks', 19900, 15],
  ['Northstar Headlamp', 'Lighting', 9490, 3],
  ['Glacier Bottle 1L', 'Hydration', 7500, 16]
]

function json(data, status = 200) {
  return Response.json(data, {status, headers: {'Cache-Control':'no-store'}})
}
const error = (message, status) => json({error:message}, status)

async function readJson(message, limit) {
  const reader = message.body.getReader()
  const decoder = new TextDecoder()
  let text = '', size = 0
  while (true) {
    const {value, done} = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel()
      throw new Error('Too large')
    }
    text += decoder.decode(value, {stream:true})
  }
  return JSON.parse(text + decoder.decode())
}

function validate(item) {
  const {name, category, price, stock} = item || {}
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80 ||
      typeof category !== 'string' || !category.trim() || category.trim().length > 36 ||
      !Number.isFinite(price) || price < 0 || price > 999999.99 ||
      Math.round(price * 100) / 100 !== price ||
      !Number.isInteger(stock) || stock < 0 || stock > 99999) return null
  return {name:name.trim(), category:category.trim(), price, stock}
}

function partnerProduct(row) {
  const {id, name, price, stock = null, currency = 'PLN', description, category} = row ?? {}
  const validId = Number.isSafeInteger(id) || (typeof id === 'string' && id.trim().length > 0)
  if (!validId || typeof name !== 'string' || !name.trim() ||
      typeof currency !== 'string' || currency !== 'PLN' ||
      !Number.isFinite(price) || price < 0 ||
      (stock !== null && (!Number.isSafeInteger(stock) || stock < 0))) throw new Error('Invalid supplier record')
  const item = {id, name:name.trim(), price, stock,
    category:typeof category === 'string' && category.trim() ? category.trim() : 'Study supplies'}
  if (typeof description === 'string' && description.trim()) item.description = description.trim()
  return item
}

async function remote(url) {
  if (!url) return error('Partner API is not connected yet.', 503)
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 4500)
  let stage = 'connection'
  try {
    const response = await fetch(url, {
      headers: {Accept:'application/json', 'User-Agent':'Trailstock/1.0'},
      signal:controller.signal
    })
    if (!response.ok) return error('Partner API returned HTTP ' + response.status + '.', 502)
    stage = 'response'
    const rows = await readJson(response, 1000000)
    if (!Array.isArray(rows)) throw new Error()
    stage = 'products'
    return json(rows.map(partnerProduct))
  } catch (e) {
    if (controller.signal.aborted) return error('Partner API timed out. Try refreshing.', 502)
    console.warn('Partner request failed', stage, e.name)
    const messages = {
      connection:'Partner API could not be reached. Try refreshing.',
      response:'Partner API returned an invalid product list.',
      products:'Partner products do not match the expected format.'
    }
    return error(messages[stage], 502)
  } finally {
    clearTimeout(timeout)
  }
}

async function seed(query, store) {
  if (await query("SELECT 1 FROM sqlite_sequence WHERE name='products'").first()) return
  const rows = store === 'Summit Supply' ? testSeed : localSeed
  const selects = rows.map(() => "SELECT ?, ?, ?, ?, 'store'").join(' UNION ALL ')
  await query("INSERT INTO products(name,category,cents,stock,owner) SELECT * FROM (" +
    selects + ") WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name='products')",
    ...rows.flat()).run()
}

async function principal(key) {
  if (!key || !/^[a-zA-Z0-9_-]{32,128}$/.test(key)) return ''
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('')
}

export async function handle(request, env, assets) {
  const {pathname} = new URL(request.url)
  const method = request.method
  const store = env.STORE || 'Trailstock'
  const types = {'/':'text/html','/app.js':'text/javascript','/style.css':'text/css'}
  if (Object.hasOwn(assets, pathname) && method === 'GET') {
    return new Response(assets[pathname], {headers:{
      'Content-Type': types[pathname] + '; charset=utf-8',
      'Cache-Control':'no-cache',
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'",
      'X-Content-Type-Options':'nosniff'
    }})
  }
  if (pathname === '/api/external' && method === 'GET') return remote(env.PARTNER_API_URL)
  if (pathname === '/api/store' && method === 'GET') return json({store})
  const match = pathname.match(/^\/api\/products(?:\/([1-9]\d*))?\/?$/)
  if (!match) return error('Route not found.', 404)
  const id = Number(match[1] || 0)
  if (!Number.isSafeInteger(id)) return error('Invalid product ID.', 400)
  if (!(id ? ['GET','PUT','DELETE'] : ['GET','POST']).includes(method))
    return error('Method not allowed.', 405)
  try {
    const query = (sql, ...args) => {
      const statement = env.DB.prepare(sql)
      return statement.bind(...args)
    }
    const key = request.headers.get('X-Editor-Key')
    const owner = await principal(key)
    const admin = Boolean(owner && env.ADMIN_KEY && key === env.ADMIN_KEY)
    const present = row => {
      const item = {id:row.id, name:row.name, category:row.category, price:row.cents / 100, stock:row.stock}
      if (owner) item.editable = admin || row.owner === owner
      return item
    }
    await seed(query, store)
    const current = id && await query('SELECT * FROM products WHERE id=?', id).first()
    if (id && !current) return error('Product not found.', 404)
    if (method === 'GET') {
      if (id) return json(present(current))
      const {results} = await query('SELECT * FROM products ORDER BY id').all()
      return json(results.map(present))
    }
    if (!owner) return error('An editor key is required.', 401)
    if (id && !admin && current.owner !== owner) return error('Only the creator can change this product.', 403)
    if (method === 'DELETE') {
      await query('DELETE FROM products WHERE id=?', id).run()
      return new Response(null, {status:204})
    }
    if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json')
      return error('Use application/json.', 415)
    const item = validate(await readJson(request, 4096).catch(() => null))
    if (!item) return error('Check the name, category, price and stock quantity.', 400)
    const args = [item.name, item.category, Math.round(item.price * 100), item.stock]
    const saved = id
      ? await query('UPDATE products SET name=?,category=?,cents=?,stock=? WHERE id=? RETURNING *', ...args, id).first()
      : await query('INSERT INTO products(name,category,cents,stock,owner) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM products)<500 RETURNING *', ...args, owner).first()
    if (!saved) return error('Product could not be saved. Check catalog capacity or refresh.', 409)
    return json(present(saved), id ? 200 : 201)
  } catch (e) {
    console.error('Product operation failed', e.message)
    return error('The inventory database is unavailable.', 500)
  }
}
