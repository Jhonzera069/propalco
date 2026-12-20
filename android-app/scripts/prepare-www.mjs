// Monta android-app/www a partir de ../public, aponta a API para o Render e empacota os plugins nativos.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const pub = path.resolve(root, '..', 'public');
const www = path.join(root, 'www');

let api = (process.env.PP_API_URL || '').trim();
if (!api && fs.existsSync(path.join(root, 'api-url.txt'))) api = fs.readFileSync(path.join(root, 'api-url.txt'), 'utf8').trim();
api = api.replace(/\/+$/, '');
if (!/^(https:\/\/[^\s'"]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(api)) { // http só para testes locais
  console.error('\nERRO: informe a URL HTTPS do servidor (Render).\n  - arquivo android-app/api-url.txt com a URL, ou\n  - variável PP_API_URL=https://seu-app.onrender.com\n');
  process.exit(1);
}

fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www, { recursive: true });
for (const f of fs.readdirSync(pub)) {
  if (f === 'sw.js') continue; // service worker é só da versão web
  fs.cpSync(path.join(pub, f), path.join(www, f), { recursive: true });
}

// URL da API dentro do pp-core.js
const core = path.join(www, 'pp-core.js');
let js = fs.readFileSync(core, 'utf8');
if (!/const DEFAULT_API = '[^']*';/.test(js)) throw new Error('marcador DEFAULT_API não encontrado em pp-core.js');
js = js.replace(/const DEFAULT_API = '[^']*';/, `const DEFAULT_API = '${api}';`);
fs.writeFileSync(core, js);

// plugins nativos (SQLite, arquivos, compartilhar)
await build({ entryPoints: [path.join(root, 'src', 'native-entry.js')], bundle: true, minify: true, format: 'iife', outfile: path.join(www, 'pp-native.js'), logLevel: 'warning', target: 'es2020' });

// carrega pp-native.js antes do pp-core.js em todas as páginas
for (const f of fs.readdirSync(www).filter(x => x.endsWith('.html'))) {
  const fp = path.join(www, f);
  let h = fs.readFileSync(fp, 'utf8');
  if (h.includes('src="pp-core.js"')) {
    h = h.replace('<script src="pp-core.js"></script>', '<script src="pp-native.js"></script><script src="pp-core.js"></script>');
    fs.writeFileSync(fp, h);
  }
}
console.log('www pronto. API:', api, '| arquivos:', fs.readdirSync(www).join(', '));
