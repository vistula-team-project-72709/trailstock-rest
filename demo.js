import { start } from './server.js'

for (const [port, other, label] of [[8080, 8081, 'Trailstock'], [8081, 8080, 'Summit Supply']]) {
  start(port, 'demo-' + port + '.sqlite', {
    STORE: label,
    PARTNER_API_URL: 'http://127.0.0.1:' + other + '/api/products'
  }).on('listening', () => console.log(label + ' at http://127.0.0.1:' + port))
}
