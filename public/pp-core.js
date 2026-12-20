/* Pro Palco — camada comum (web + app Android).
 * - PP.fetch: chama a API (URL base + token Bearer + timeout + novas tentativas)
 * - PP.kv:    armazenamento chave/valor (localStorage na web, SQLite no app)
 * - PP.db:    linhas do repertório em SQLite (só no app); na web é null
 * - PP.ready: promessa que resolve quando o armazenamento está pronto */
(function () {
  'use strict';
  const DEFAULT_API = ''; //@API_BASE@  (o build do APK troca por https://SEU-APP.onrender.com)
  const N = window.PPNative;
  const native = !!(N && N.Capacitor && N.Capacitor.isNativePlatform && N.Capacitor.isNativePlatform());
  let base = DEFAULT_API;
  try { if (native) base = localStorage.getItem('pp_api') || DEFAULT_API; } catch (e) {}
  base = String(base || '').replace(/\/+$/, '');

  const PP = window.PP = { native, base, engine: 'localStorage', db: null };
  const DB = 'propalco', mem = new Map(), H = new Map();
  let P = null, full = false, timer = 0, pendMap = null;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const hash = s => { let x = 5381; for (let i = 0; i < s.length; i++) x = (x * 33 ^ s.charCodeAt(i)) >>> 0; return x; };
  const run = (statement, values) => P.run({ database: DB, statement, values: values || [], transaction: false }).catch(e => console.warn('SQLite run', e));

  /* ---------- chave/valor ---------- */
  const kv = PP.kv = {
    get(k) { if (PP.db) return mem.has(k) ? mem.get(k) : null; try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) {
      v = String(v);
      if (PP.db) { mem.set(k, v); return run('INSERT OR REPLACE INTO kv(k,v) VALUES(?,?)', [k, v]); }
      try { localStorage.setItem(k, v); } catch (e) {} return Promise.resolve();
    },
    remove(k) {
      if (PP.db) { mem.delete(k); return run('DELETE FROM kv WHERE k=?', [k]); }
      try { localStorage.removeItem(k); } catch (e) {} return Promise.resolve();
    }
  };

  /* ---------- sessão ---------- */
  PP.token = () => kv.get('pp_token');
  PP.setToken = t => t ? kv.set('pp_token', t) : kv.remove('pp_token');
  PP.authFail = () => Promise.all([kv.remove('pp_token'), kv.remove('pp_me')]).then(() => { location.href = '/login.html'; });
  PP.clearUser = async () => {
    clearTimeout(timer); pendMap = null; H.clear(); full = false;
    if (PP.db) { await run('DELETE FROM rows'); }
    for (const k of ['propalco2', 'pp_uid', 'pp_snap', 'pp_me', 'pp_token']) await kv.remove(k);
  };

  /* ---------- rede ---------- */
  PP.url = p => base + p;
  // opts: retries (padrão 0), timeout em ms (padrão 25 s: o Render gratuito pode levar ~50 s para acordar)
  PP.fetch = async (path, o) => {
    const { retries = 0, timeout = 25000, ...init } = o || {};
    init.headers = Object.assign({}, init.headers);
    const t = PP.token(); if (t) init.headers.Authorization = 'Bearer ' + t;
    if (!('credentials' in init)) init.credentials = base ? 'omit' : 'same-origin';
    for (let i = 0; ; i++) {
      const c = new AbortController(), id = setTimeout(() => c.abort(), timeout);
      try {
        const r = await fetch(base + path, Object.assign({}, init, { signal: c.signal }));
        clearTimeout(id);
        if (r.status >= 502 && r.status <= 504 && i < retries) { await sleep(i ? 7000 : 3000); continue; }
        return r;
      } catch (e) {
        clearTimeout(id);
        if (i >= retries) throw e;
        await sleep(i ? 7000 : 3000);
      }
    }
  };

  /* ---------- SQLite (só no app) ---------- */
  async function initNative() {
    P = N.CapacitorSQLite;
    try { await P.createConnection({ database: DB, version: 1, encrypted: false, mode: 'no-encryption', readonly: false }); } catch (e) { /* já existe */ }
    try { await P.open({ database: DB, readonly: false }); } catch (e) { /* já aberto */ }
    await P.execute({
      database: DB, transaction: false,
      statements: 'CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY NOT NULL, v TEXT);' +
                  'CREATE TABLE IF NOT EXISTS rows(key TEXT PRIMARY KEY NOT NULL, kind TEXT, json TEXT NOT NULL);'
    });
    const a = await P.query({ database: DB, statement: 'SELECT k,v FROM kv', values: [] });
    (a.values || []).forEach(r => { if (r && r.k !== undefined) mem.set(r.k, r.v); });
    const b = await P.query({ database: DB, statement: 'SELECT key,json FROM rows', values: [] });
    const out = [];
    (b.values || []).forEach(r => { if (r && r.json !== undefined) { try { out.push(JSON.parse(r.json)); H.set(r.key, hash(r.json)); } catch (e) {} } });
    PP.db = { rows: out, saveRows };
    PP.engine = 'SQLite';
  }
  // grava só as linhas que mudaram (Map chave -> objeto); com espera de 250 ms para juntar várias edições
  function saveRows(map) { pendMap = map; clearTimeout(timer); timer = setTimeout(writeRows, 250); }
  async function writeRows() {
    const map = pendMap; if (!map || !PP.db) return; pendMap = null;
    const set = [];
    if (full) { set.push({ statement: 'DELETE FROM rows', values: [] }); H.clear(); }
    map.forEach((v, k) => {
      const j = JSON.stringify(v), h = hash(j);
      if (H.get(k) !== h) { set.push({ statement: 'INSERT OR REPLACE INTO rows(key,kind,json) VALUES(?,?,?)', values: [k, v.k, j] }); H.set(k, h); }
    });
    [...H.keys()].forEach(k => { if (!map.has(k)) { set.push({ statement: 'DELETE FROM rows WHERE key=?', values: [k] }); H.delete(k); } });
    if (!set.length) return;
    try { await P.executeSet({ database: DB, set, transaction: true }); full = false; }
    catch (e) { console.warn('SQLite executeSet', e); full = true; pendMap = map; timer = setTimeout(writeRows, 3000); }
  }
  const flushNow = () => { clearTimeout(timer); return writeRows(); };
  addEventListener('visibilitychange', () => { if (document.hidden) flushNow(); });
  addEventListener('pagehide', flushNow);
  PP.flushNow = flushNow;

  PP.ready = native
    ? initNative().catch(e => { console.warn('SQLite indisponível; usando localStorage', e); PP.db = null; PP.engine = 'localStorage'; })
    : Promise.resolve();
})();
