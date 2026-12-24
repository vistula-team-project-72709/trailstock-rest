const $ = id => document.getElementById(id)
const shapes = {
  code:'M7 6 1 12l6 6M17 6l6 6-6 6M14 3l-4 18',
  plus:'M12 4v16M4 12h16',
  search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6',
  refresh:'M20 9a8.5 8.5 0 1 0-1 8M20 3v6h-6',
  box:'M12 2 2 7v10l10 5 10-5V7ZM2 7l10 5 10-5M12 12v10M7 4.5l10 5',
  link:'M10 14a5 5 0 0 0 7 0l4-4a5 5 0 0 0-7-7l-2 2M14 10a5 5 0 0 0-7 0l-4 4a5 5 0 0 0 7 7l2-2',
  edit:'M16 4l4 4M4 16 17 3q2-2 4 0t0 4L8 20l-6 2Z',
  delete:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.5'
}

function icon(key) {
  return '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + shapes[key] + '"/></svg>'
}
document.querySelectorAll('[data-icon]').forEach(node => node.innerHTML = icon(node.dataset.icon))

const pictures = new Map([
  ['Backpacks',['#f5eade','#df823f','<path d="M20 13v-3q4-5 8 0v3M12 23H8v14h32V23h-4"/><rect x="12" y="11" width="24" height="30" rx="7"/><path d="M13 18q11 6 22 0M18 17v6m12-6v6"/><rect x="16" y="27" width="16" height="10" rx="3" fill="#ffbf74"/><path d="M20 30h8"/>']],
  ['Tents',['#e4eee6','#7cad8a','<path d="M4 36 18 11l14 25Z" fill="#c5e1b4"/><path d="m18 11 15 3 12 20-13 2Z"/><path d="m12 36 6-16 6 16Z" fill="#345849"/><path d="m16 8 3 5m1-5-3 5"/>']],
  ['Hydration',['#e2edf7','#689bca','<rect x="19" y="6" width="10" height="8" rx="2" fill="#324954"/><path d="M19 13h10v4q4 2 4 6v14q0 4-4 4H19q-4 0-4-4V23q0-4 4-6Z"/><path d="M16 25h16v8H16Z" fill="#d4e9fe"/><path d="M29 9q11 1 4 10" fill="none"/>']],
  ['Lighting',['#faf0ce','#ffbd4f','<path d="M14 19v-5a10 10 0 0 1 20 0v5" fill="none"/><rect x="14" y="19" width="20" height="18" rx="4" fill="#fffadc"/><path d="M11 19 17 12h14l6 7Zm2 17h22v5H13Z"/><path d="M19 19v17m10-17v17M24 24v7"/>']],
  ['Sleeping gear',['#ece6f6','#9981be','<g transform="rotate(-32 24 24)"><rect x="14" y="4" width="21" height="40" rx="10"/><ellipse cx="24.5" cy="13" rx="7" ry="5" fill="#ded3f6"/><path d="M14 21h21M14 28h21M14 35h21M28 18v23"/></g>']]
])
function thumbnail(category) {
  const [bg, color, shape] = pictures.get(category) || ['#e5eee9','#a4ccbc','<path d="M8 16 24 8l16 8v17l-16 8-16-8Zm0 0 16 8 16-8M24 24v17M16 12l16 8"/>']
  return '<svg aria-hidden="true" viewBox="0 0 48 48"><rect width="48" height="48" fill="' + bg + '"/><g stroke="#293e3a" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" fill="' + color + '">' + shape + '</g></svg>'
}

let key = localStorage.getItem('editorKey')
if (!key) {
  key = crypto.randomUUID()
  localStorage.setItem('editorKey', key)
}
const source = {local:[], external:[]}
const messages = {local:'Loading products…', external:'Connecting to partner…'}
const currency = new Intl.NumberFormat('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})

async function request(path, method = 'GET', body) {
  const headers = path.startsWith('/api/products') ? {'X-Editor-Key':key} : {}
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch(path, {method, headers, body:JSON.stringify(body), signal:AbortSignal.timeout(9000)})
  if (response.status === 204) return
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Request failed.')
  return data
}

function node(tag, content, cls) {
  const element = document.createElement(tag)
  if (content !== undefined) element.textContent = content
  if (cls) element.className = cls
  return element
}
function availability(row) {
  if (row.stock == null) return 'unknown'
  return row.stock === 0 ? 'out' : row.stock <= 5 ? 'low' : 'in'
}
function render(type) {
  const panel = $(type)
  const term = $('search').value.toLowerCase().trim()
  const stock = $('stock').value
  const rows = source[type].filter(row => (stock === 'all' || availability(row) === stock)
    && (row.name + ' ' + row.category).toLowerCase().includes(term))
  $(type+'Count').textContent = messages[type] ? '' : rows.length
  if (messages[type] || !rows.length) {
    const text = messages[type] || (source[type].length ? 'No matching products.' : 'No products yet.')
    const empty = node('div',text,'empty')
    empty.insertAdjacentHTML('afterbegin',icon('info'))
    panel.replaceChildren(empty)
    return
  }
  const table = node('table')
  const head = table.createTHead().insertRow()
  for (const title of ['Product','Category','Price (PLN)','Stock','Access']) head.append(node('th',title))
  const body = table.createTBody()
  for (const row of rows) {
    const tr = body.insertRow()
    const name = node('div',row.name,'product')
    name.insertAdjacentHTML('afterbegin',thumbnail(row.category))
    const productCell = tr.insertCell()
    productCell.append(name)
    if (row.description) productCell.append(node('div',row.description,'description'))
    tr.insertCell().textContent = row.category
    tr.insertCell().textContent = currency.format(row.price)
    const status = availability(row)
    const label = {out:'Out of stock',low:row.stock+' left',in:row.stock+' in stock',unknown:'Unknown'}[status]
    tr.insertCell().append(node('span',label,'badge '+status))
    const actions = node('div',undefined,'actions')
    tr.insertCell().append(actions)
    if (type === 'local' && row.editable) {
      for (const action of ['edit','delete']) {
        const button = node('button',undefined,'icon')
        button.innerHTML = icon(action)
        button.title = (action === 'edit' ? 'Edit ' : 'Delete ') + row.name
        button.setAttribute('aria-label', button.title)
        button.onclick = () => openEditor(action,row)
        actions.append(button)
      }
    } else actions.append(node('small','Read only'))
  }
  panel.replaceChildren(table)
}
function renderAll() { render('local'); render('external') }
const revision = {local:0,external:0}
async function load(type) {
  const version = ++revision[type]
  try {
    const data = await request(type === 'local' ? '/api/products' : '/api/external')
    if (version !== revision[type]) return
    source[type] = data
    messages[type] = ''
  } catch (error) {
    if (version !== revision[type]) return
    messages[type] = error.message || 'Could not load products.'
  }
  render(type)
}
async function refresh() {
  $('refresh').disabled = true
  await Promise.all([load('local'),load('external')])
  $('refresh').disabled = false
}
const form = $('form')
let mode, selected, timer
function openEditor(action, row = {}) {
  mode = action
  selected = row
  const deleting = action === 'delete'
  $('title').textContent = {add:'Add product',edit:'Edit product',delete:'Delete product?'}[mode]
  $('save').textContent = {add:'Add product',edit:'Save changes',delete:'Delete product'}[mode]
  $('save').classList.toggle('danger',deleting)
  $('note').textContent = deleting ? 'Remove “' + row.name + '” from your inventory? This cannot be undone.' :
    'Products are public. Use this browser to edit or delete items you add.'
  $('fields').hidden = deleting
  for (const input of form.querySelectorAll('input')) {
    input.disabled = deleting
    input.value = row[input.name] ?? ''
  }
  $('error').textContent = ''
  $('editor').showModal()
}
form.onsubmit = async event => {
  event.preventDefault()
  const data = Object.fromEntries(new FormData(form))
  data.price = Number(data.price)
  data.stock = Number(data.stock)
  $('save').disabled = $('cancel').disabled = true
  try {
    const url = '/api/products' + (selected.id ? '/' + selected.id : '')
    await request(url, {add:'POST',edit:'PUT',delete:'DELETE'}[mode], mode === 'delete' ? undefined : data)
    $('editor').close()
    $('search').value = ''
    $('stock').value = 'all'
    render('external')
    await load('local')
    $('toast').textContent = {add:'Product added',edit:'Changes saved',delete:'Product deleted'}[mode]
    clearTimeout(timer)
    timer = setTimeout(() => $('toast').textContent = '',2600)
  } catch (error) { $('error').textContent = error.message }
  finally { $('save').disabled = $('cancel').disabled = false }
}
$('editor').oncancel = event => { if ($('save').disabled) event.preventDefault() }
$('cancel').onclick = () => $('editor').close()
$('add').onclick = () => openEditor('add')
$('refresh').onclick = refresh
$('search').oninput = $('stock').onchange = renderAll
request('/api/store').then(({store}) => { $('brand').textContent = store; document.title = store + ' · Product catalog' }).catch(() => {})
refresh()
