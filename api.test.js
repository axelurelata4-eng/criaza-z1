'use strict';
/* Pruebas del servidor: node tests/api.test.js  (levanta su propio servidor y base temporal) */
const { spawn } = require('child_process'); const fs = require('fs'), os = require('os'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agm-')); const PORT = 3200 + Math.floor(Math.random() * 500), B = 'http://localhost:' + PORT;
const env = { ...process.env, PORT, DB_FILE: path.join(dir, 'a.sqlite'), BACKUP_DIR: path.join(dir, 'b') };
let srv, ok = 0, bad = 0;
const check = (c, m) => { if (c) ok++; else { bad++; console.log('  ✗ ' + m); } };
const start = (extra = []) => new Promise((res, rej) => { srv = spawn('node', ['--no-warnings', path.join(__dirname, '..', 'server.js'), ...extra], { env }); let o = ''; srv.stdout.on('data', d => { o += d; if (/escuchando/.test(o)) res(o); }); srv.stderr.on('data', d => process.stderr.write(d)); setTimeout(() => rej(new Error('no arrancó')), 15000); });
const stop = () => new Promise(r => { srv.on('exit', r); srv.kill('SIGTERM'); });
class C { constructor() { this.sid = ''; this.ver = {}; this.S = {}; }
  async post(p, b) { const r = await fetch(B + p, { method: 'POST', headers: { 'content-type': 'application/json', cookie: this.sid ? 'sid=' + this.sid : '' }, body: JSON.stringify(b || {}) }); const sc = r.headers.get('set-cookie'); if (sc) { const m = /sid=([^;]*)/.exec(sc); this.sid = m ? m[1] : ''; } const d = await r.json().catch(() => ({})); if (d.data) { Object.assign(this.S, d.data); this.ver = d.ver; } return { s: r.status, d }; }
  login(u, p = 'demo123') { return this.post('/api/login', { usuario: u, pass: p }); }
  rpc(fn, ...args) { return this.post('/api/rpc', { fn, args, ver: this.ver }); } }
(async () => {
  console.log('Servidor con datos demo…'); await start(['--seed-demo']);
  const adm = new C(), ven = new C(), alm = new C(), caj = new C();
  // 1 login
  let r = await adm.login('admin', 'mala'); check(r.s === 401, 'clave mala rechazada');
  r = await adm.login('admin'); check(r.s === 200 && r.d.me.rol === 'admin', 'login admin');
  check(!JSON.stringify(r.d).includes('"hash"') && !JSON.stringify(r.d).includes('"salt"'), 'no se filtran hashes');
  await ven.login('vendedor'); await alm.login('almacen'); await caj.login('cajero');
  // 2 alcance por rol
  check(ven.S.compras === undefined && ven.S.gastos === undefined && ven.S.cajas === undefined, 'vendedor no recibe compras/gastos/caja');
  check(ven.S.lotes.every(l => l.valor === 0), 'vendedor no recibe costos de lotes');
  check(ven.S.ventas.every(v => v.costo === 0), 'vendedor no recibe costo de ventas');
  check(alm.S.ventas === undefined && alm.S.cajas === undefined, 'almacén no recibe ventas/caja');
  check(adm.S.ventas.length > 0 && adm.S.cajas !== undefined, 'admin recibe todo');
  check(ven.S.users.length === 1 && adm.S.users.length === 4, 'usuarios: cada rol ve lo suyo');
  // 3 permisos en servidor
  r = await ven.rpc('registrarGasto', { categoria: 'Otros gastos', descripcion: 'x', importe: 5, metodo: 'efectivo', fecha: '2026-12-01' }); check(r.s === 400, 'vendedor no puede registrar gasto');
  r = await ven.rpc('guardarConfig', { negocio: 'Hack' }); check(r.s === 400, 'vendedor no puede guardar configuración');
  r = await ven.rpc('noExiste'); check(r.s === 400, 'función fuera de la lista rechazada');
  r = await ven.rpc('exportarRespaldo'); check(r.s === 400, 'vendedor no puede exportar respaldo');
  r = await new C().post('/api/rpc', { fn: 'registrarVenta', args: [{}] }); check(r.s === 401, 'sin sesión no hay operaciones');
  r = await fetch(B + '/api/rpc', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' }); check(r.status === 415, 'tipo de contenido no JSON rechazado');
  r = await fetch(B + '/api/rpc', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://malo.com' }, body: '{}' }); check(r.status === 403, 'origen cruzado rechazado');
  r = await fetch(B + '/../../etc/passwd'); check(r.status === 404 || r.status === 200, 'ruta rara sin romper');
  r = await fetch(B + '/%2e%2e/server.js'); check((await r.text()).indexOf('DatabaseSync') < 0, 'no se puede leer server.js');
  // 4 ventas concurrentes sobre el mismo animal (individual)
  const lote = ven.S.lotes.find(l => l.individual && l.cantDisp > 0 && l.estado === 'disponible'); const cli = ven.S.clientes[0];
  const hoyLocal = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const venta = () => ({ clienteId: cli.id, tipoPago: 'contado', fecha: hoyLocal(), descuento: 0, lineas: [{ loteId: lote.id, cantidad: 1, precio: 900 }], pago: { metodo: 'efectivo' } });
  // abrir caja si hace falta
  const cj = caj.S.cajas.find(c => c.estado === 'abierta'); if (!cj) { r = await caj.rpc('abrirCaja', { efectivo: 100 }); check(r.s === 200, 'cajero abre caja: ' + JSON.stringify(r.d).slice(0, 120)); }
  const res = await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 ? ven : adm).rpc('registrarVenta', venta())));
  const oks = res.filter(x => x.s === 200).length; check(oks === 1, '8 ventas simultáneas del mismo animal: solo 1 se concreta (fueron ' + oks + ')');
  if (oks !== 1) console.log(res.map(x => x.s + ' ' + (x.d.error || '')).join('\n'));
  // 5 sincronización incremental
  await adm.post('/api/sync', { ver: adm.ver }); r = await adm.post('/api/sync', { ver: adm.ver }); check(r.s === 200 && !r.d.hayCambios, 'sync sin cambios no envía datos');
  r = await alm.post('/api/sync', { ver: alm.ver }); check(r.d.data.lotes && r.d.data.lotes.find(l => l.id === lote.id).cantDisp === 0, 'almacén ve el animal vendido por otro usuario');
  // 5b catálogo público y fotos
  const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
  const otro = alm.S.lotes.find(l => l.id !== lote.id && l.cantDisp > 0 && l.estado === 'disponible');
  r = await ven.post('/api/login', { usuario: 'vendedor', pass: 'demo123' });
  r = await alm.rpc('editarLote', otro.id, { precioRef: 500, foto: JPG }); check(r.s === 200, 'almacén sube foto: ' + JSON.stringify(r.d).slice(0, 100));
  r = await alm.rpc('editarLote', otro.id, { foto: 'data:text/html;base64,AAAA' }); check(r.s === 400, 'foto con formato falso rechazada');
  const miLote = r => r.S.lotes.find(l => l.id === otro.id);
  await alm.post('/api/sync', { ver: alm.ver }); check(/^\/foto\//.test(miLote(alm).foto), 'la sincronización envía URL y no la imagen');
  r = await alm.rpc('editarLote', otro.id, { foto: miLote(alm).foto, raza: 'Prueba' }); check(r.s === 200 && alm.S.lotes.find(l => l.id === otro.id).foto.startsWith('/foto/'), 'guardar con la URL no borra la foto');
  let cat = await (await fetch(B + '/api/catalogo')).json(); const ci = cat.items.find(i => i.id === otro.id);
  check(ci && ci.precio === 500 && /^\/foto\//.test(ci.foto), 'catálogo público muestra el animal con foto y precio');
  check(!JSON.stringify(cat).match(/costo|valor|hash|proveedor/i), 'catálogo no expone costos ni datos internos');
  check(!cat.items.some(i => i.id === lote.id), 'animal vendido no sale en el catálogo');
  let fr = await fetch(B + ci.foto); check(fr.status === 200 && fr.headers.get('content-type') === 'image/jpeg', 'foto pública se descarga');
  fr = await fetch(B + '/foto/' + lote.id); check(fr.status === 404, 'foto de animal vendido no es pública');
  fr = await fetch(B + '/catalogo'); check(fr.status === 200 && /Catálogo/.test(await fr.text()), 'página /catalogo');
  r = await alm.rpc('editarLote', otro.id, { foto: '' }); check(r.s === 200, 'quitar foto'); cat = await (await fetch(B + '/api/catalogo')).json(); check(cat.items.find(i => i.id === otro.id).foto === '', 'sin foto en el catálogo');
  // 6 usuarios: crear, desactivar → sesión muere
  r = await adm.rpc('guardarUsuario', { nombre: 'Temporal', usuario: 'temp', pass: 'clave123', rol: 'vendedor', activo: true }); check(r.s === 200, 'admin crea usuario: ' + JSON.stringify(r.d).slice(0, 100));
  const tmp = new C(); r = await tmp.login('temp', 'clave123'); check(r.s === 200, 'nuevo usuario ingresa');
  const uid = adm.S.users.find(u => u.usuario === 'temp').id;
  r = await adm.rpc('guardarUsuario', { id: uid, nombre: 'Temporal', usuario: 'temp', rol: 'vendedor', activo: false }); check(r.s === 200, 'admin desactiva usuario');
  r = await tmp.post('/api/sync', { ver: tmp.ver }); check(r.s === 401, 'usuario desactivado pierde la sesión');
  // 7 rate limit
  let ult; for (let i = 0; i < 7; i++) ult = await new C().login('cajero', 'x'); check(ult.s === 429, 'bloqueo tras intentos fallidos');
  // 8 logout
  r = await ven.post('/api/logout'); r = await ven.post('/api/sync', { ver: {} }); check(r.s === 401, 'logout cierra sesión');
  // 9 integridad tras todo
  const ventasAdm = adm.S.ventas.length; const totalAdm = adm.S.ventas.filter(v => v.estado === 'activa').length;
  // persistencia: reiniciar
  await stop(); await start();
  const a2 = new C(); r = await a2.login('admin'); check(r.s === 200, 'login tras reinicio');
  check(a2.S.ventas.length === ventasAdm, 'las ventas sobreviven al reinicio (' + a2.S.ventas.length + '/' + ventasAdm + ')');
  check(a2.S.users.some(u => u.usuario === 'temp' && !u.activo), 'usuarios sobreviven al reinicio');
  r = await a2.rpc('exportarRespaldo'); check(r.s === 200 && JSON.parse(r.d.result).ventas.length === ventasAdm, 'respaldo JSON completo');
  // cambiar clave + login con la nueva
  r = await a2.rpc('cambiarClave', 'demo123', 'nueva456'); check(r.s === 200, 'cambiar clave'); const a3 = new C(); r = await a3.login('admin', 'nueva456'); check(r.s === 200, 'login con la clave nueva');
  // 10 restaurar respaldo "de navegador" (hashes sha256 antiguos) y entrar
  const bk = JSON.parse((await a3.rpc('exportarRespaldo')).d.result); const crypto = require('crypto');
  for (const u of bk.users) u.hash = crypto.createHash('sha256').update(u.salt + ':demo123').digest('hex');
  r = await a3.rpc('restaurarRespaldo', JSON.stringify(bk)); check(r.s === 200, 'restaurar respaldo: ' + JSON.stringify(r.d).slice(0, 100));
  r = await new C().login('cajero', 'demo123'); check(r.s === 200, 'hash antiguo se acepta y se convierte');
  r = await new C().login('cajero', 'demo123'); check(r.s === 200, 'segundo ingreso con hash convertido');
  // integridad vía respaldo
  await stop(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${ok} correctas, ${bad} con error`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); try { srv.kill(); } catch (_) { } process.exit(1); });
