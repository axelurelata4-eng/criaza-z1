'use strict';
/* =====================================================================
   AgroGranja Manager · servidor central (sin dependencias, Node 22.13+)
   - Mismas reglas de negocio que la versión de navegador (src/core.js).
   - Base de datos SQLite compartida (node:sqlite) con escritura transaccional.
   - Sesiones por cookie HttpOnly, contraseñas con scrypt, permisos en el servidor.
   - Todas las operaciones se ejecutan una por una (cola), así dos usuarios
     nunca modifican el inventario o la caja al mismo tiempo.
   ===================================================================== */
process.env.TZ = process.env.TZ || 'America/Lima';
const fs = require('fs'), path = require('path'), vm = require('vm'), http = require('http'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

/* ---------- configuración ---------- */
const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DB_FILE = path.resolve(process.env.DB_FILE || path.join(__dirname, 'data', 'agrogranja.sqlite'));
const BACKUP_DIR = path.resolve(process.env.BACKUP_DIR || path.join(__dirname, 'data', 'respaldos'));
const BACKUP_KEEP = +process.env.BACKUP_KEEP || 14;
const COOKIE_SECURE = /^(1|true|si|sí)$/i.test(process.env.COOKIE_SECURE || '');
const TRUST_PROXY = /^(1|true|si|sí)$/i.test(process.env.TRUST_PROXY || '');
const MAX_BODY = 12 * 1024 * 1024;
const args = process.argv.slice(2);
const flag = n => args.includes(n);
const valFlag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };

/* ---------- cargar la lógica de negocio compartida ---------- */
for (const f of ['core.js', 'reportes.js']) vm.runInThisContext(fs.readFileSync(path.join(__dirname, 'src', f), 'utf8'), { filename: f });
// núcleo: S, SESSION, UserError, tx, guardar, hashPass, etc. quedan como globales de este proceso

/* ---------- contraseñas con scrypt (reemplaza el hash del navegador) ---------- */
const scrypt = (p, s) => new Promise((ok, no) => crypto.scrypt(String(p), String(s), 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => e ? no(e) : ok(k.toString('hex'))));
hashPass = async (pass, salt) => 's1:' + await scrypt(pass, salt);
const sha256Viejo = (pass, salt) => crypto.createHash('sha256').update(salt + ':' + pass).digest('hex');
// respaldos hechos con la versión de navegador traen otro tipo de hash: se convierte al primer ingreso correcto
async function migrarHash(usuario, pass) {
  const u = S.users.find(x => x.usuario === String(usuario || '').trim().toLowerCase());
  if (!u || String(u.hash).startsWith('s1:')) return;
  if (igualesSeguro(sha256Viejo(String(pass || ''), u.salt), u.hash)) { u.hash = await hashPass(String(pass), u.salt); persistir(); }
}
const igualesSeguro = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

/* ---------- base de datos SQLite ---------- */
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;');
const COLS = ['users', 'clientes', 'proveedores', 'lotes', 'movInv', 'compras', 'ventas', 'cobros', 'pagos', 'gastos', 'cajas', 'movCaja', 'eventos', 'perdidas', 'bitacora'];
for (const c of COLS) db.exec(`CREATE TABLE IF NOT EXISTS ${c} (id TEXT PRIMARY KEY, n INTEGER NOT NULL, json TEXT NOT NULL)`);
db.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
const q = {
  up: Object.fromEntries(COLS.map(c => [c, db.prepare(`INSERT INTO ${c}(id,n,json) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET n=excluded.n, json=excluded.json`)])),
  del: Object.fromEntries(COLS.map(c => [c, db.prepare(`DELETE FROM ${c} WHERE id=?`)])),
  all: Object.fromEntries(COLS.map(c => [c, db.prepare(`SELECT id,n,json FROM ${c} ORDER BY n`)])),
  metaUp: db.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v'),
  metaGet: db.prepare('SELECT v FROM meta WHERE k=?')
};
const cache = Object.fromEntries(COLS.map(c => [c, new Map()]));
const metaCache = {};
const colVer = Object.fromEntries([...COLS, 'config'].map(c => [c, 1]));

function persistir() {
  const cambios = new Set();
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const c of COLS) {
      const seen = new Set(); const rows = S[c]; const cc = cache[c];
      for (let i = 0; i < rows.length; i++) {
        const it = rows[i]; if (!it.id) throw new Error('Registro sin id en ' + c);
        const j = JSON.stringify(it), sig = i + ':' + j; seen.add(it.id);
        if (cc.get(it.id) !== sig) { q.up[c].run(it.id, i, j); cc.set(it.id, sig); cambios.add(c); }
      }
      for (const id of [...cc.keys()]) if (!seen.has(id)) { q.del[c].run(id); cc.delete(id); cambios.add(c); }
    }
    const cfg = JSON.stringify(S.config); if (metaCache.config !== cfg) { q.metaUp.run('config', cfg); metaCache.config = cfg; cambios.add('config'); }
    const mt = JSON.stringify({ v: S.v, modo: S.modo }); if (metaCache.main !== mt) { q.metaUp.run('main', mt); metaCache.main = mt; }
    db.exec('COMMIT');
  } catch (e) { try { db.exec('ROLLBACK'); } catch (_) { } for (const c of COLS) cache[c].clear(); delete metaCache.config; delete metaCache.main; throw e; }
  for (const c of cambios) colVer[c]++;
}
guardar = persistir;   // el núcleo llama a guardar() al terminar cada operación válida

function cargarDesdeDB() {
  const m = q.metaGet.get('main'); if (!m) return false;
  const main = JSON.parse(m.v); const cfg = q.metaGet.get('config');
  const nuevo = nuevaBD(main.modo || 'real'); nuevo.v = main.v; nuevo.config = JSON.parse(cfg.v);
  for (const c of COLS) { nuevo[c] = []; cache[c].clear(); for (const r of q.all[c].all()) { nuevo[c].push(JSON.parse(r.json)); cache[c].set(r.id, r.n + ':' + r.json); } }
  S = nuevo; metaCache.config = cfg.v; metaCache.main = m.v; return true;
}

/* ---------- arranque de datos ---------- */
async function prepararDatos() {
  if (cargarDesdeDB()) return { nuevo: false };
  if (flag('--seed-demo')) { await cargarDemo(); return { nuevo: true, demo: true }; }
  const pass = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  const d = nuevaBD('real'); await agregarUsuario(d, { nombre: 'Administrador', usuario: 'admin', pass, rol: 'admin' });
  d.clientes.push(clientePublico()); S = d; persistir();
  return { nuevo: true, passAdmin: pass, generada: !process.env.ADMIN_PASSWORD };
}

/* ---------- respaldos ---------- */
function respaldoArchivo() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const d = new Date(), f = path.join(BACKUP_DIR, 'agrogranja-' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '-' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + '.sqlite');
  if (fs.existsSync(f)) return f;
  db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
  const todos = fs.readdirSync(BACKUP_DIR).filter(x => /^agrogranja-.*\.sqlite$/.test(x)).sort();
  for (const x of todos.slice(0, Math.max(0, todos.length - BACKUP_KEEP))) fs.unlinkSync(path.join(BACKUP_DIR, x));
  return f;
}

/* ---------- sesiones y seguridad ---------- */
const sesiones = new Map(); // token -> { userId, ultimo }
const intentos = new Map(); // ip -> { n, hasta }
const ahora = () => Date.now();
function ipDe(req) { return (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?'; }
function cookies(req) { const o = {}; for (const p of String(req.headers.cookie || '').split(';')) { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } return o; }
function usuarioDeSesion(req, pasivo) {
  const t = cookies(req).sid; if (!t) return null; const s = sesiones.get(t); if (!s) return null;
  const limite = (S.config.sesionMin || 30) * 60000; if (ahora() - s.ultimo > limite) { sesiones.delete(t); return null; }
  const u = S.users.find(x => x.id === s.userId); if (!u || !u.activo) { sesiones.delete(t); return null; }
  if (!pasivo) s.ultimo = ahora(); return u;
}
setInterval(() => { const l = (S.config.sesionMin || 30) * 60000; for (const [t, s] of sesiones) if (ahora() - s.ultimo > l) sesiones.delete(t); for (const [k, v] of intentos) if (v.hasta < ahora() && v.n < 5) intentos.delete(k); }, 60000).unref();
const cookieSid = (t, borrar) => `sid=${t}; Path=/; HttpOnly; SameSite=Strict; ${COOKIE_SECURE ? 'Secure; ' : ''}Max-Age=${borrar ? 0 : 60 * 60 * 24}`;

/* ---------- datos visibles según el rol ---------- */
const SCOPE = {
  admin: ['clientes', 'proveedores', 'lotes', 'movInv', 'compras', 'ventas', 'cobros', 'pagos', 'gastos', 'cajas', 'movCaja', 'eventos', 'perdidas', 'bitacora'],
  cajero: ['clientes', 'proveedores', 'lotes', 'movInv', 'compras', 'ventas', 'cobros', 'pagos', 'gastos', 'cajas', 'movCaja', 'eventos', 'perdidas', 'bitacora'],
  vendedor: ['clientes', 'lotes', 'movInv', 'ventas', 'cobros'],
  almacen: ['proveedores', 'lotes', 'movInv', 'compras', 'pagos', 'eventos', 'perdidas']
};
const pub = u => ({ id: u.id, nombre: u.nombre, usuario: u.usuario, rol: u.rol, activo: u.activo, creado: u.creado });
const urlFoto = l => l.foto ? '/foto/' + l.id + '?v=' + l.foto.length + '-' + l.foto.slice(-12).replace(/[^A-Za-z0-9]/g, '') : '';
function filas(col, u) {
  let r = S[col];
  if (col === 'lotes') r = r.map(l => l.foto ? { ...l, foto: urlFoto(l) } : l);   // la imagen se descarga aparte
  if (u.rol === 'vendedor') { // el vendedor no ve costos de los animales
    if (col === 'lotes') return r.map(l => ({ ...l, valor: 0, costos: { adq: 0, transp: 0, extras: [] } }));
    if (col === 'ventas') return r.map(v => ({ ...v, costo: 0, lineas: v.lineas.map(l => ({ ...l, costo: 0 })) }));
  }
  return r;
}
function instantanea(u, cver) {
  cver = cver && typeof cver === 'object' ? cver : {}; const data = {};
  for (const c of SCOPE[u.rol]) if (cver[c] !== colVer[c]) data[c] = filas(c, u);
  if (cver.config !== colVer.config) data.config = S.config;
  if (cver.users !== colVer.users) data.users = (u.rol === 'admin' ? S.users : S.users.filter(x => x.id === u.id)).map(pub);
  const ver = {}; for (const c of [...SCOPE[u.rol], 'config', 'users']) ver[c] = colVer[c];
  return { data, ver, hayCambios: Object.keys(data).length > 0 };
}

/* ---------- operaciones que el cliente puede pedir ---------- */
const RPC = new Set(['abrirCaja', 'arqueoCaja', 'cerrarCaja', 'movimientoManual', 'guardarCliente', 'guardarProveedor', 'eliminarCliente', 'eliminarProveedor', 'editarLote', 'registrarIngresoPropio', 'registrarCompra', 'pagarCompra', 'pagarProveedor', 'anularPago', 'anularCompra', 'registrarVenta', 'abonarVenta', 'abonarCliente', 'anularCobro', 'anularVenta', 'registrarGasto', 'anularGasto', 'registrarEvento', 'atenderEvento', 'eliminarEvento', 'guardarConfig', 'guardarEspecie', 'eliminarEspecie', 'guardarUsuario', 'cambiarClave', 'restaurarRespaldo', 'exportarRespaldo']);
const editarLoteSeg = (id, d) => {
  d = d && typeof d === 'object' ? { ...d } : {};
  if (typeof d.foto === 'string' && d.foto.startsWith('/foto/')) delete d.foto;      // la foto no cambió
  else if (d.foto && (!/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(d.foto) || d.foto.length > 900000)) throw new UserError('La fotografía no es válida o es demasiado pesada.');
  return editarLote(id, d);
};
const cambiarClaveSeg = async (a, n) => { const u = usuarioActual(); if (u) await migrarHash(u.usuario, a); return cambiarClave(a, n); };
const FNS = { abrirCaja, arqueoCaja, cerrarCaja, movimientoManual, guardarCliente, guardarProveedor, eliminarCliente, eliminarProveedor, editarLote: editarLoteSeg, registrarIngresoPropio, registrarCompra, pagarCompra, pagarProveedor, anularPago, anularCompra, registrarVenta, abonarVenta, abonarCliente, anularCobro, anularVenta, registrarGasto, anularGasto, registrarEvento, atenderEvento, eliminarEvento, guardarConfig, guardarEspecie, eliminarEspecie, guardarUsuario, cambiarClave: cambiarClaveSeg, restaurarRespaldo, exportarRespaldo };

/* ---------- cola: una operación a la vez ---------- */
let cola = Promise.resolve();
const exclusivo = fn => { const p = cola.then(fn); cola = p.catch(() => { }); return p; };

/* ---------- HTTP ---------- */
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
function cabeceras(extra) { return { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': CSP, ...extra }; }
function json(res, code, obj, extra) { const b = JSON.stringify(obj); res.writeHead(code, cabeceras({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra })); res.end(b); }
function leerCuerpo(req) {
  return new Promise((ok, no) => {
    if (!/^application\/json/i.test(req.headers['content-type'] || '')) return no(Object.assign(new Error('Tipo de contenido no permitido.'), { code: 415 }));
    let n = 0; const ch = [];
    req.on('data', c => { n += c.length; if (n > MAX_BODY) { no(Object.assign(new Error('El envío es demasiado grande.'), { code: 413 })); req.destroy(); } else ch.push(c); });
    req.on('end', () => { try { ok(ch.length ? JSON.parse(Buffer.concat(ch).toString('utf8')) : {}); } catch (e) { no(Object.assign(new Error('JSON no válido.'), { code: 400 })); } });
    req.on('error', no);
  });
}
function estatico(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  const f = path.normalize(path.join(PUBLIC, p)); if (!f.startsWith(PUBLIC + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404, cabeceras({ 'Content-Type': 'text/plain; charset=utf-8' })); return res.end('No encontrado'); }
  res.writeHead(200, cabeceras({ 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })); fs.createReadStream(f).pipe(res);
}
/* ---------- catálogo público para clientes ---------- */
const CATALOGO = process.env.CATALOGO_PUBLICO !== '0';
const espNom = id => (S.config.especies.find(e => e.id === id) || {}).nombre || id;
function catalogo() {
  const items = S.lotes.filter(l => l.cantDisp > 0 && (l.estado === 'disponible' || l.estado === 'reservado')).map(l => ({
    id: l.id, codigo: l.codigo, especie: l.especie, especieNombre: espNom(l.especie), raza: l.raza || '', sexo: l.sexo, edad: l.edad || '', pesoKg: l.pesoKg || 0,
    cantidad: l.cantDisp, individual: !!l.individual, precio: l.precioRef > 0 ? l.precioRef : 0, reservado: l.estado === 'reservado', foto: urlFoto(l)
  })).sort((a, b) => (b.foto ? 1 : 0) - (a.foto ? 1 : 0));
  const c = S.config; return { negocio: c.negocio, telefono: c.telefono || '', direccion: c.direccion || '', moneda: c.moneda || 'S/', logo: c.logo || '', especies: [...new Set(items.map(i => i.especie))].map(id => ({ id, nombre: espNom(id) })), items };
}
function enviarFoto(req, res, id) {
  const l = S.lotes.find(x => x.id === id && x.foto); const m = l && /^data:image\/jpeg;base64,(.+)$/.exec(l.foto);
  const publica = CATALOGO && l && l.cantDisp > 0 && (l.estado === 'disponible' || l.estado === 'reservado');
  if (!m || (!publica && !usuarioDeSesion(req, true))) { res.writeHead(404, cabeceras({ 'Content-Type': 'text/plain' })); return res.end('No encontrada'); }
  res.writeHead(200, cabeceras({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' })); res.end(Buffer.from(m[1], 'base64'));
}
const infoPublica = () => ({ negocio: S.config.negocio, logo: S.config.logo || '', demo: S.modo === 'demo' });

async function api(req, res, ruta) {
  const mismoOrigen = () => { const o = req.headers.origin; return !o || new URL(o).host === req.headers.host; };
  if (req.method !== 'GET' && !mismoOrigen()) return json(res, 403, { error: 'Origen no permitido.' });
  if (ruta === '/api/me' && req.method === 'GET') {
    return exclusivo(() => { const u = usuarioDeSesion(req); if (!u) return json(res, 401, { error: 'Sin sesión.', publico: infoPublica() }); const s = instantanea(u, {}); json(res, 200, { me: pub(u), publico: infoPublica(), ...s }); });
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido.' });
  let body; try { body = await leerCuerpo(req); } catch (e) { return json(res, e.code || 400, { error: e.message }); }
  if (ruta === '/api/login') {
    const ip = ipDe(req), it = intentos.get(ip) || { n: 0, hasta: 0 };
    if (it.n >= 5 && it.hasta > ahora()) return json(res, 429, { error: 'Demasiados intentos. Espera un minuto e intenta de nuevo.' });
    return exclusivo(async () => {
      try {
        SESSION = null; await migrarHash(body.usuario, body.pass); const u = await login(String(body.usuario || ''), String(body.pass || '')); intentos.delete(ip);
        const t = crypto.randomBytes(32).toString('hex'); sesiones.set(t, { userId: u.id, ultimo: ahora() }); SESSION = null;
        json(res, 200, { me: pub(u), publico: infoPublica(), ...instantanea(u, {}) }, { 'Set-Cookie': cookieSid(t) });
      } catch (e) {
        SESSION = null; if (e instanceof UserError) { it.n++; it.hasta = ahora() + 60000; intentos.set(ip, it); return json(res, 401, { error: e.message }); }
        console.error(e); json(res, 500, { error: 'Error interno.' });
      }
    });
  }
  if (ruta === '/api/logout') {
    const t = cookies(req).sid; if (t) sesiones.delete(t); return json(res, 200, { ok: true }, { 'Set-Cookie': cookieSid('', true) });
  }
  if (ruta === '/api/sync') return exclusivo(() => { const u = usuarioDeSesion(req, !!body.pasivo); if (!u) return json(res, 401, { error: 'Tu sesión expiró. Ingresa de nuevo.' }); json(res, 200, instantanea(u, body.ver)); });
  if (ruta === '/api/rpc') {
    return exclusivo(async () => {
      const u = usuarioDeSesion(req); if (!u) return json(res, 401, { error: 'Tu sesión expiró. Ingresa de nuevo.' });
      const fn = body.fn, a = body.args;
      if (typeof fn !== 'string' || !RPC.has(fn) || !Array.isArray(a) || a.length > 4) return json(res, 400, { error: 'Operación no válida.' });
      try {
        SESSION = { userId: u.id, desde: localISO() };
        const result = await FNS[fn](...a);
        // si la operación cambió usuarios o dejó la sesión sin usuario válido
        const sigue = S.users.find(x => x.id === u.id && x.activo); SESSION = null;
        if (!sigue) { sesiones.delete(cookies(req).sid); return json(res, 200, { result: result === undefined ? null : result, fin: true }, { 'Set-Cookie': cookieSid('', true) }); }
        const s = instantanea(sigue, body.ver);
        json(res, 200, { result: result === undefined ? null : result, ...s });
      } catch (e) {
        SESSION = null;
        if (e instanceof UserError) return json(res, 400, { error: e.message, usuario: true });
        console.error('[' + new Date().toISOString() + '] Error en', fn, e); json(res, 500, { error: 'Ocurrió un error interno. No se guardaron cambios.' });
      }
    });
  }
  json(res, 404, { error: 'No encontrado.' });
}

const servidor = http.createServer((req, res) => {
  const ruta = new URL(req.url, 'http://x').pathname;
  if (ruta === '/catalogo' || ruta === '/catalogo/') { req.url = '/catalogo.html'; return estatico(req, res); }
  if (ruta === '/api/catalogo' && req.method === 'GET') { if (!CATALOGO) return json(res, 404, { error: 'El catálogo no está habilitado.' }); return json(res, 200, catalogo()); }
  if (ruta.startsWith('/foto/') && req.method === 'GET') return enviarFoto(req, res, decodeURIComponent(ruta.slice(6)));
  if (ruta === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  if (ruta.startsWith('/api/')) return api(req, res, ruta).catch(e => { console.error(e); try { json(res, 500, { error: 'Error interno.' }); } catch (_) { } });
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  estatico(req, res);
});
servidor.requestTimeout = 60000; servidor.headersTimeout = 20000;

(async () => {
  if (flag('--backup')) { await prepararDatos(); const d = valFlag('--backup'); if (d && !d.startsWith('--')) { fs.writeFileSync(d, JSON.stringify(S)); console.log('Respaldo JSON guardado en', d); } else console.log('Respaldo SQLite guardado en', respaldoArchivo()); return; }
  const r = await prepararDatos();
  if (r.nuevo) {
    console.log('\n=== Base de datos nueva creada en ' + DB_FILE + ' ===');
    if (r.demo) console.log('Datos de demostración cargados. Usuarios: admin, vendedor, almacen, cajero · contraseña: demo123');
    else console.log('Usuario administrador: admin\nContraseña: ' + r.passAdmin + (r.generada ? '\n(Se generó al azar. Anótala y cámbiala al ingresar.)' : ''));
    console.log('');
  }
  try { respaldoArchivo(); } catch (e) { console.error('No se pudo crear el respaldo:', e.message); }
  setInterval(() => { try { respaldoArchivo(); } catch (e) { console.error('Respaldo falló:', e.message); } }, 6 * 3600 * 1000).unref();
  servidor.listen(PORT, HOST, () => console.log(`AgroGranja Manager escuchando en http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}  (zona horaria ${process.env.TZ})`));
  const cerrar = () => { console.log('\nCerrando…'); servidor.close(); cola.finally(() => { try { db.close(); } catch (_) { } process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); };
  process.on('SIGINT', cerrar); process.on('SIGTERM', cerrar);
})().catch(e => { console.error('No se pudo iniciar:', e); process.exit(1); });
