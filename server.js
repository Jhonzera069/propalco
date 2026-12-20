require('dotenv').config();
const crypto = require('crypto'), nodemailer = require('nodemailer');
const express = require('express'), mysql = require('mysql2/promise'), bcrypt = require('bcryptjs'),
  jwt = require('jsonwebtoken'), cookieParser = require('cookie-parser'), path = require('path');
const { PORT = 3000, JWT_SECRET, DB_HOST = 'localhost', DB_USER = 'root', DB_PASS = '', DB_NAME = 'propalco' } = process.env;
const DB_PORT = +(process.env.DB_PORT || 3306);
const DB_SSL = process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined; // bancos na nuvem (TiDB, etc.) exigem TLS
const APP_URL = (process.env.APP_URL || 'http://localhost:' + PORT).replace(/\/$/, '');
const mailer = process.env.SMTP_HOST ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port: +(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined }) : null;
if (!JWT_SECRET || JWT_SECRET.length < 24) { console.error('Defina JWT_SECRET (24+ caracteres) no arquivo .env'); process.exit(1); }
if (!/^\w+$/.test(DB_NAME)) { console.error('DB_NAME invalido'); process.exit(1); }

const pool = mysql.createPool({ host: DB_HOST, port: DB_PORT, ssl: DB_SSL, user: DB_USER, password: DB_PASS, database: DB_NAME, connectionLimit: 10, charset: 'utf8mb4' });
const DDL = [
  `CREATE TABLE IF NOT EXISTS users (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(80) NOT NULL, email VARCHAR(190) NOT NULL UNIQUE, pass_hash VARCHAR(100) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS app_data (user_id INT UNSIGNED PRIMARY KEY, json LONGTEXT NOT NULL, ts BIGINT NOT NULL DEFAULT 0, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];
DDL.push(
  `CREATE TABLE IF NOT EXISTS repertoires (user_id INT UNSIGNED NOT NULL, id BIGINT UNSIGNED NOT NULL, name VARCHAR(120) NOT NULL, blocks TEXT NOT NULL, pos INT NOT NULL DEFAULT 0, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY (user_id,id), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS songs (user_id INT UNSIGNED NOT NULL, id BIGINT UNSIGNED NOT NULL, rep_id BIGINT UNSIGNED NOT NULL, pos INT NOT NULL DEFAULT 0, title VARCHAR(200) NOT NULL, artist VARCHAR(160) NOT NULL, block VARCHAR(160) NOT NULL, tone VARCHAR(20) NOT NULL, bpm SMALLINT UNSIGNED NOT NULL DEFAULT 70, capo TINYINT UNSIGNED NOT NULL DEFAULT 0, fav TINYINT(1) NOT NULL DEFAULT 0, dur FLOAT NOT NULL DEFAULT 0, shift_off TINYINT NOT NULL DEFAULT 0, notes TEXT NOT NULL, cifra MEDIUMTEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY (user_id,id), KEY idx_rep (user_id,rep_id,pos), FOREIGN KEY (user_id,rep_id) REFERENCES repertoires(user_id,id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS shows (user_id INT UNSIGNED NOT NULL, id BIGINT UNSIGNED NOT NULL, show_date VARCHAR(10) NOT NULL, show_time VARCHAR(5) NOT NULL, venue VARCHAR(200) NOT NULL, rep_id BIGINT UNSIGNED NULL, notes TEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY (user_id,id), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS prefs (user_id INT UNSIGNED PRIMARY KEY, data TEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
);
DDL.push(
  `CREATE TABLE IF NOT EXISTS docs (user_id INT UNSIGNED NOT NULL, id BIGINT UNSIGNED NOT NULL, ty CHAR(1) NOT NULL, data MEDIUMTEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY (user_id,id), KEY idx_ty (user_id,ty), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS password_resets (id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL, token_hash CHAR(64) NOT NULL, expires_at DATETIME NOT NULL, KEY idx_hash (token_hash), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`
);
async function init() {
  try { // cria o banco se o usuario tiver permissao; senao rode schema.sql manualmente
    const c = await mysql.createConnection({ host: DB_HOST, port: DB_PORT, ssl: DB_SSL, user: DB_USER, password: DB_PASS });
    await c.query('CREATE DATABASE IF NOT EXISTS `' + DB_NAME + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    await c.end();
  } catch (e) { console.warn('Aviso: nao foi possivel criar o banco automaticamente:', e.message); }
  for (const q of DDL) await pool.query(q);
  for (const q of ['ALTER TABLE shows ADD COLUMN fin TEXT NULL', 'ALTER TABLE songs ADD COLUMN sg TEXT NULL']) { try { await pool.query(q); } catch {} } // colunas novas (ignora se ja existem)
}

const app = express();
app.disable('x-powered-by'); app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  next();
});
// CORS: app Android (Capacitor) chama a API de outra origem. Extras: CORS_ORIGINS="https://a.com,https://b.com"
const ORIGINS = new Set(['https://localhost', 'http://localhost', 'capacitor://localhost', 'ionic://localhost',
  ...(process.env.CORS_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean)]);
app.use((req, res, next) => {
  const o = req.headers.origin;
  if (o && ORIGINS.has(o)) {
    res.set({ 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Credentials': 'true', Vary: 'Origin',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
      'Access-Control-Max-Age': '86400' });
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  }
  next();
});
app.use(express.json({ limit: '10mb' })); app.use(cookieParser());
app.get('/api/ping', (req, res) => res.json({ ok: 1 })); // saude/acordar o servidor (sem login)

// ---- autenticacao (JWT em cookie httpOnly) ----
const sign = u => jwt.sign({ id: u.id }, JWT_SECRET, { expiresIn: '30d' });
const setCookie = (res, t) => res.cookie('pp_token', t, { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', maxAge: 30 * 864e5, path: '/' });
const bearer = req => { const m = /^Bearer (.+)$/i.exec(req.headers.authorization || ''); return m ? m[1] : null; };
const auth = req => { try { return jwt.verify(bearer(req) || req.cookies.pp_token, JWT_SECRET); } catch { return null; } };
const hits = new Map(); // limite simples: 10 falhas / 15 min por IP
const blocked = ip => (hits.get(ip) || []).filter(t => Date.now() - t < 9e5).length >= 10;
const fail = ip => hits.set(ip, [...(hits.get(ip) || []).filter(t => Date.now() - t < 9e5), Date.now()]);

// Qualquer rota fora desta lista exige login; paginas redirecionam, a API devolve 401.
const PUBLIC = new Set(['/login.html', '/manifest.json', '/icon.svg', '/api/login', '/api/register', '/api/ping', '/pp-core.js', '/api/logout', '/api/forgot', '/api/reset', '/reset.html']);
app.use((req, res, next) => {
  const a = auth(req);
  if (a && req.path === '/login.html') return res.redirect('/');
  if (PUBLIC.has(req.path)) return next();
  if (a) { req.uid = a.id; return next(); }
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Nao autenticado.' });
  res.redirect('/login.html');
});

const fall = (res, e) => { console.error(e); res.status(500).json({ error: 'Erro no servidor.' }); };

app.post('/api/register', async (req, res) => {
  const { name, email, password } = req.body || {};
  const n = String(name || '').trim().slice(0, 80), e = String(email || '').trim().toLowerCase().slice(0, 190), p = String(password || '');
  if (n.length < 2 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || p.length < 8 || p.length > 72)
    return res.status(400).json({ error: 'Informe nome, e-mail valido e senha de 8 a 72 caracteres.' });
  try {
    const [r] = await pool.execute('INSERT INTO users(name,email,pass_hash) VALUES(?,?,?)', [n, e, await bcrypt.hash(p, 12)]);
    const t = sign({ id: r.insertId }); setCookie(res, t); res.json({ id: r.insertId, name: n, email: e, token: t });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Este e-mail ja esta cadastrado.' });
    fall(res, err);
  }
});

app.post('/api/login', async (req, res) => {
  if (blocked(req.ip)) return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
  const e = String((req.body || {}).email || '').trim().toLowerCase(), p = String((req.body || {}).password || '');
  try {
    const [[u]] = await pool.execute('SELECT id,name,email,pass_hash FROM users WHERE email=?', [e]);
    if (!u || !(await bcrypt.compare(p, u.pass_hash))) { fail(req.ip); return res.status(401).json({ error: 'E-mail ou senha incorretos.' }); }
    const t = sign(u); setCookie(res, t); res.json({ id: u.id, name: u.name, email: u.email, token: t });
  } catch (err) { fall(res, err); }
});

app.post('/api/logout', (req, res) => { res.clearCookie('pp_token', { path: '/' }); res.json({ ok: 1 }); });

app.get('/api/me', async (req, res) => {
  try {
    const [[u]] = await pool.execute('SELECT id,name,email FROM users WHERE id=?', [req.uid]);
    if (!u) { res.clearCookie('pp_token', { path: '/' }); return res.status(401).json({ error: 'Conta nao encontrada.' }); }
    res.json(u);
  } catch (err) { fall(res, err); }
});

app.patch('/api/me', async (req, res) => {
  const n = String((req.body || {}).name || '').trim().slice(0, 80);
  if (n.length < 2) return res.status(400).json({ error: 'Informe um nome com ao menos 2 letras.' });
  try {
    await pool.execute('UPDATE users SET name=? WHERE id=?', [n, req.uid]);
    const [[u]] = await pool.execute('SELECT id,name,email FROM users WHERE id=?', [req.uid]);
    res.json(u);
  } catch (err) { fall(res, err); }
});

app.post('/api/password', async (req, res) => {
  if (blocked(req.ip)) return res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
  const cur = String((req.body || {}).current || ''), nw = String((req.body || {}).next || '');
  if (nw.length < 8 || nw.length > 72) return res.status(400).json({ error: 'A nova senha deve ter de 8 a 72 caracteres.' });
  try {
    const [[u]] = await pool.execute('SELECT pass_hash FROM users WHERE id=?', [req.uid]);
    if (!u || !(await bcrypt.compare(cur, u.pass_hash))) { fail(req.ip); return res.status(400).json({ error: 'Senha atual incorreta.' }); }
    await pool.execute('UPDATE users SET pass_hash=? WHERE id=?', [await bcrypt.hash(nw, 12), req.uid]);
    res.json({ ok: 1 });
  } catch (err) { fall(res, err); }
});

// ---- recuperacao de senha (link por e-mail, valido por 1 hora, uso unico) ----
const fgh = new Map();
const fgBlocked = ip => { const a = (fgh.get(ip) || []).filter(t => Date.now() - t < 9e5); a.push(Date.now()); fgh.set(ip, a); return a.length > 5; };
app.post('/api/forgot', async (req, res) => {
  res.json({ ok: 1 }); // a resposta e a mesma exista ou nao o e-mail
  const e = String((req.body || {}).email || '').trim().toLowerCase();
  if (!e || fgBlocked(req.ip)) return;
  try {
    const [[u]] = await pool.execute('SELECT id,name,email FROM users WHERE email=?', [e]);
    if (!u) return;
    const t = crypto.randomBytes(32).toString('hex'), h = crypto.createHash('sha256').update(t).digest('hex');
    await pool.execute('DELETE FROM password_resets WHERE user_id=?', [u.id]);
    await pool.execute('INSERT INTO password_resets(user_id,token_hash,expires_at) VALUES(?,?,DATE_ADD(NOW(), INTERVAL 1 HOUR))', [u.id, h]);
    const link = APP_URL + '/reset.html?token=' + t;
    if (mailer) await mailer.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: u.email, subject: 'Pro Palco - recuperar senha',
      text: 'Ola, ' + u.name + '!\n\nPara criar uma nova senha, abra o link abaixo (vale por 1 hora):\n' + link + '\n\nSe voce nao pediu isso, ignore este e-mail.' });
    else console.log('[SEM SMTP] Link de recuperacao para ' + u.email + ': ' + link);
  } catch (err) { console.error('forgot:', err.message); }
});
app.post('/api/reset', async (req, res) => {
  const t = String((req.body || {}).token || ''), pw = String((req.body || {}).password || '');
  if (!/^[a-f0-9]{64}$/.test(t)) return res.status(400).json({ error: 'Link invalido ou expirado.' });
  if (pw.length < 8 || pw.length > 72) return res.status(400).json({ error: 'A senha deve ter de 8 a 72 caracteres.' });
  try {
    const [[r]] = await pool.execute('SELECT user_id FROM password_resets WHERE token_hash=? AND expires_at>NOW()', [crypto.createHash('sha256').update(t).digest('hex')]);
    if (!r) return res.status(400).json({ error: 'Link invalido ou expirado. Peca um novo.' });
    await pool.execute('UPDATE users SET pass_hash=? WHERE id=?', [await bcrypt.hash(pw, 12), r.user_id]);
    await pool.execute('DELETE FROM password_resets WHERE user_id=?', [r.user_id]);
    res.json({ ok: 1 });
  } catch (err) { fall(res, err); }
});

// ---- dados em tabelas (repertoires, songs, shows, docs, prefs) ----
const num = (v, lo, hi, d = 0) => { v = Number(v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const ID = v => { const n = Number(v); if (!Number.isSafeInteger(n) || n < 0) throw new Error('id'); return n; };
const ORD = { r: 0, s: 1, h: 2, x: 2, p: 3 }; // repertorios antes das musicas (chave estrangeira)

async function upsert(c, u, x) {
  if (x.k === 'r') return c.execute(
    'INSERT INTO repertoires(user_id,id,name,blocks,pos) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name),blocks=VALUES(blocks),pos=VALUES(pos)',
    [u, ID(x.id), str(x.name, 120), JSON.stringify(Array.isArray(x.blocks) ? x.blocks.slice(0, 200).map(b => str(b, 160)) : []), num(x.pos, 0, 1e6)]);
  if (x.k === 's') return c.execute(
    'INSERT INTO songs(user_id,id,rep_id,pos,title,artist,block,tone,bpm,capo,fav,dur,shift_off,notes,cifra,sg) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE rep_id=VALUES(rep_id),pos=VALUES(pos),title=VALUES(title),artist=VALUES(artist),block=VALUES(block),tone=VALUES(tone),bpm=VALUES(bpm),capo=VALUES(capo),fav=VALUES(fav),dur=VALUES(dur),shift_off=VALUES(shift_off),notes=VALUES(notes),cifra=VALUES(cifra),sg=VALUES(sg)',
    [u, ID(x.id), ID(x.rep), num(x.pos, 0, 1e6), str(x.t, 200), str(x.a, 160), str(x.b, 160), str(x.kk, 20), num(x.bpm, 0, 999, 70), num(x.cp, 0, 24), x.fav ? 1 : 0, num(x.du, 0, 600), Math.round(num(x.off, -12, 12)), str(x.nt, 5000), str(x.c, 200000), x.sg && JSON.stringify(x.sg).length < 3000 ? JSON.stringify(x.sg) : null]);
  if (x.k === 'h') return c.execute(
    'INSERT INTO shows(user_id,id,show_date,show_time,venue,rep_id,notes,fin) VALUES(?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE show_date=VALUES(show_date),show_time=VALUES(show_time),venue=VALUES(venue),rep_id=VALUES(rep_id),notes=VALUES(notes),fin=VALUES(fin)',
    [u, ID(x.id), str(x.d, 10), str(x.h, 5), str(x.v, 200), x.rep == null ? null : ID(x.rep), str(x.n, 5000), x.fin && JSON.stringify(x.fin).length < 4000 ? JSON.stringify(x.fin) : null]);
  if (x.k === 'x') {
    const d = JSON.stringify(x.data || {}); if (d.length > 400000) throw new Error('id');
    return c.execute('INSERT INTO docs(user_id,id,ty,data) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE ty=VALUES(ty),data=VALUES(data)', [u, ID(x.id), str(x.ty, 1), d]);
  }
  if (x.k === 'p') {
    const cron = x.cron && JSON.stringify(x.cron).length < 8000 ? x.cron : null;
    return c.execute('INSERT INTO prefs(user_id,data) VALUES(?,?) ON DUPLICATE KEY UPDATE data=VALUES(data)',
      [u, JSON.stringify({ fs: num(x.fs, 10, 60, 19), spd: num(x.spd, 1, 300, 30), lt: x.lt ? 1 : 0, act: x.act == null ? null : Number(x.act) || null, la: str(x.la, 160), cron, sgs: Array.isArray(x.sgs) ? x.sgs.slice(0, 8).map(g => ({ id: str(g.id, 30), name: str(g.name, 40) })) : [] })]);
  }
}
async function applySync(u, up, del) { // tudo em uma transacao: ou grava tudo, ou nada
  const c = await pool.getConnection(), T = { r: 'repertoires', s: 'songs', h: 'shows', x: 'docs' };
  try {
    await c.beginTransaction();
    for (const x of [...up].sort((a, b) => ORD[a.k] - ORD[b.k])) await upsert(c, u, x);
    for (const k of del) { const [t, id] = String(k).split(':'); if (T[t] && /^\d{1,16}$/.test(id)) await c.execute(`DELETE FROM ${T[t]} WHERE user_id=? AND id=?`, [u, id]); }
    await c.commit();
  } catch (e) { await c.rollback(); throw e; } finally { c.release(); }
}
async function loadRows(u) {
  const [r] = await pool.execute('SELECT id,name,blocks,pos FROM repertoires WHERE user_id=? ORDER BY pos,id', [u]);
  const [s] = await pool.execute('SELECT id,rep_id,pos,title,artist,block,tone,bpm,capo,fav,dur,shift_off,notes,cifra,sg FROM songs WHERE user_id=? ORDER BY rep_id,pos,id', [u]);
  const [h] = await pool.execute('SELECT id,show_date,show_time,venue,rep_id,notes,fin FROM shows WHERE user_id=? ORDER BY show_date,show_time', [u]);
  const [[p]] = await pool.execute('SELECT data FROM prefs WHERE user_id=?', [u]);
  const [x] = await pool.execute('SELECT id,ty,data FROM docs WHERE user_id=? ORDER BY id', [u]);
  return { r, s, h, p, x };
}
const jp = t => { try { return t ? JSON.parse(t) : null; } catch { return null; } };
function toRows(d) {
  const o = [];
  d.r.forEach(r => { let b = []; try { b = JSON.parse(r.blocks); } catch {} o.push({ k: 'r', id: Number(r.id), name: r.name, blocks: b, pos: r.pos }); });
  d.s.forEach(s => o.push({ k: 's', id: Number(s.id), rep: Number(s.rep_id), pos: s.pos, t: s.title, a: s.artist, b: s.block, kk: s.tone, bpm: s.bpm, c: s.cifra, cp: s.capo, fav: s.fav, nt: s.notes, du: Math.round(s.dur * 100) / 100, off: s.shift_off, sg: jp(s.sg) }));
  d.h.forEach(h => o.push({ k: 'h', id: Number(h.id), d: h.show_date, h: h.show_time, v: h.venue, rep: h.rep_id == null ? null : Number(h.rep_id), n: h.notes, fin: jp(h.fin) }));
  (d.x || []).forEach(x => o.push({ k: 'x', id: Number(x.id), ty: x.ty, data: jp(x.data) || {} }));
  if (d.p) { try { o.push(Object.assign({ k: 'p' }, JSON.parse(d.p.data))); } catch {} }
  return o;
}
async function migrate(u, js) { // converte o JSON da versao anterior (tabela app_data) para as novas tabelas
  let S; try { S = JSON.parse(js); } catch { return; }
  if (!S || !Array.isArray(S.reps)) return;
  const rows = [], seen = new Set();
  S.reps.forEach((r, i) => {
    rows.push({ k: 'r', id: r.id, name: r.name, blocks: r.blocks, pos: i });
    (r.songs || []).forEach((m, j) => { let id = Number(m.id); while (seen.has(id)) id += 1e6; seen.add(id);
      rows.push({ k: 's', id, rep: r.id, pos: j, t: m.t, a: m.a, b: m.b, kk: m.k, bpm: m.bpm, c: m.c, cp: m.cp, fav: m.fav, nt: m.nt, du: m.du, off: m.off }); });
  });
  (S.shows || []).forEach(x => rows.push({ k: 'h', id: x.id, d: x.d, h: x.h, v: x.v, rep: S.reps.some(r => r.id === x.r) ? x.r : null, n: x.n }));
  rows.push({ k: 'p', fs: S.fs, spd: S.spd, lt: S.lt, act: S.active, la: S.la, cron: S.cron });
  await applySync(u, rows, []);
}

app.get('/api/data', async (req, res) => {
  try {
    let d = await loadRows(req.uid);
    if (!d.r.length && !d.p) { // conta da versao antiga: converte uma unica vez
      const [[old]] = await pool.execute('SELECT json FROM app_data WHERE user_id=?', [req.uid]);
      if (old) { await migrate(req.uid, old.json); d = await loadRows(req.uid); }
    }
    res.json({ rows: toRows(d) });
  } catch (err) { fall(res, err); }
});

// recebe so o que mudou: { up: [linhas novas/alteradas], del: ['s:123', ...] }
app.post('/api/sync', async (req, res) => {
  const { up, del } = req.body || {};
  if (!Array.isArray(up) || !Array.isArray(del) || up.length > 20000 || del.length > 20000) return res.status(400).json({ error: 'Requisicao invalida.' });
  try { await applySync(req.uid, up.filter(x => x && ORD[x.k] !== undefined), del); res.json({ ok: 1 }); }
  catch (e) { if (e.message === 'id') return res.status(400).json({ error: 'Dados invalidos.' }); fall(res, e); }
});

app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', setHeaders: r => r.setHeader('Cache-Control', 'no-cache') }));
app.use((err, req, res, next) => res.status(400).json({ error: 'Requisicao invalida.' }));

init().then(() => app.listen(PORT, () => console.log('Pro Palco em http://localhost:' + PORT)))
  .catch(e => { console.error('Falha ao iniciar (verifique o MySQL e o .env):', e.message); process.exit(1); });
