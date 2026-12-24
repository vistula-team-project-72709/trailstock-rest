import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const read = file => readFileSync(file, 'utf8')
const assets = { '/': read('index.html'), '/style.css': read('style.css'), '/app.js': read('app.js') }
mkdirSync('dist/server', {recursive:true})
writeFileSync('dist/server/index.js', read('api.js') + '\nconst assets = ' + JSON.stringify(assets) +
  '\nexport default { fetch(request, env) { return handle(request, env, assets) } }\n')
