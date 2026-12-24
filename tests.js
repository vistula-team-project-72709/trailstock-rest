import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { start } from './server.js'
import { createServer } from 'node:http'

async function serve(t, options = {}, file = ':memory:') {
  const app = start(0,file,options)
  await once(app,'listening')
  const url = 'http://127.0.0.1:' + app.address().port
  const stop = () => new Promise(resolve => {
    if (!app.listening) return resolve()
    app.close(resolve)
    app.closeAllConnections()
  })
  t.after(stop)
  return {url,stop,products:url+'/api/products',partner:url+'/api/external'}
}
const get = async url => (await fetch(url)).json()
const key = crypto.randomUUID()
const product = {name:'Test pack',category:'Backpacks',price:135.95,stock:6}
function write(url, method, data, editor = key) {
  return fetch(url,{method,headers:{'Content-Type':'application/json','X-Editor-Key':editor},body:JSON.stringify(data)})
}

test('Both backends retrieve only the other database and recover from an outage', async t => {
  const settings = {}
  const a = await serve(t, settings)
  const b = await serve(t, {STORE:'Summit Supply',PARTNER_API_URL:a.products})
  settings.PARTNER_API_URL = b.products
  assert.notDeepEqual(await get(a.products),await get(b.products))
  assert.deepEqual(await get(a.partner),await get(b.products))
  assert.deepEqual(await get(b.partner),await get(a.products))
  const response = await write(a.products,'POST',product)
  assert.equal(response.status,201)
  const {id} = await response.json()
  const path = a.products+'/'+id
  assert.deepEqual((await get(b.partner)).at(-1),{id,...product})
  assert.equal((await get(b.products)).length,3)
  assert.equal((await write(path,'PUT',{...product,stock:9})).status,200)
  assert.equal((await get(b.partner)).at(-1).stock,9)
  assert.equal((await write(path,'DELETE')).status,204)
  assert.equal((await get(b.partner)).length,5)
  await b.stop()
  assert.equal((await fetch(a.partner)).status,502)
  const saved = await (await write(a.products,'POST',product)).json()
  const local = a.products+'/'+saved.id
  assert.equal((await write(local,'PUT',{...product,stock:0})).status,200)
  assert.equal((await get(local)).stock,0)
  assert.equal((await write(local,'DELETE')).status,204)
  assert.equal((await fetch(local)).status,404)
  const replacement = await serve(t, {STORE:'Summit Supply'})
  settings.PARTNER_API_URL = replacement.products
  assert.deepEqual(await get(a.partner),await get(replacement.products))
})

test('Unconfigured or invalid external responses leave local products available', async t => {
  const settings = {}
  const a = await serve(t,settings)
  assert.equal((await fetch(a.partner)).status,503)
  settings.PARTNER_API_URL = a.url + '/api/store'
  assert.equal((await fetch(a.partner)).status,502)
  assert.equal((await get(a.products)).length,5)
})

test('StudyMarket sends PLN, descriptions and optional stock without categories', async t => {
  let rows = [{id:5, name:'Document folder', description:'Fits A4', price:9.9, currency:'PLN', stock:0},
    {id:'pencil', name:'Pencil', price:2.5}]
  const supplier = createServer((req,res) => {
    assert.equal(req.url,'/api/products')
    assert.equal(req.headers['x-editor-key'],undefined)
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(rows))
  }).listen(0,'127.0.0.1')
  await once(supplier,'listening')
  t.after(() => supplier.close())
  const a = await serve(t,{PARTNER_API_URL:'http://127.0.0.1:'+supplier.address().port+'/api/products'})
  const response = await fetch(a.partner,{headers:{'X-Editor-Key':key}})
  assert.deepEqual(await response.json(),[
    {id:5,name:'Document folder',description:'Fits A4',price:9.9,category:'Study supplies',stock:0},
    {id:'pencil',name:'Pencil',price:2.5,category:'Study supplies',stock:null}
  ])
  rows = [{...rows[0],currency:'USD'}]
  assert.equal((await fetch(a.partner)).status,502)
  assert.equal((await get(a.products)).length,5)
})

test('Ownership, method restrictions, public fields and input validation', async t => {
  const {products} = await serve(t)
  for (const bad of [{stock:-1},{stock:0.1},{price:1.123},{name:'  '},{category:null},{price:'4'}])
    assert.equal((await write(products,'POST',{...product,...bad})).status,400)
  assert.equal((await write(products,'POST',product,'')).status,401)
  assert.equal((await write(products,'DELETE')).status,405)
  const row = await (await write(products,'POST',product)).json()
  const path = products+'/'+row.id
  assert.equal(row.editable,true)
  assert.deepEqual(await get(path),{id:row.id,...product})
  assert.equal((await write(path,'DELETE',undefined,crypto.randomUUID())).status,403)
  assert.equal((await write(products+'/1','PUT',product)).status,403)
})

test('Inventory persists after restarting without duplicate seeds', async t => {
  const dir = mkdtempSync(join(tmpdir(),'trailstock-'))
  const file = join(dir,'test.sqlite')
  try {
    const a = await serve(t,{},file)
    await write(a.products,'POST',product)
    await a.stop()
    const b = await serve(t,{},file)
    const rows = await get(b.products)
    assert.equal(rows.length,6)
    assert.equal(rows.at(-1).name,product.name)
    await b.stop()
  } finally { rmSync(dir,{recursive:true,force:true}) }
})
