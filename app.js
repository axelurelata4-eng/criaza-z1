'use strict';
/* =====================================================================
   AgroGranja Manager · núcleo de negocio (sin DOM)
   Datos guardados en el navegador (localStorage). No es una base de datos
   centralizada: ver limitaciones en la entrega.
   ===================================================================== */
const VERSION = 1;
class UserError extends Error {}

/* ---------- utilidades ---------- */
const r2 = x => Math.round((Number(x || 0) + Number.EPSILON) * 100) / 100;
const num = x => { const n = Number(String(x ?? '').trim().replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const pad = (n, w = 4) => String(n).padStart(w, '0');
const pad2 = n => String(n).padStart(2, '0');
const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
function localISO(d = new Date()) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); }
const hoy = () => localISO().slice(0, 10);
const tsDe = f => (f || hoy()) + 'T' + localISO().slice(11);
function addDays(ymd, n) { const [y, m, d] = ymd.split('-').map(Number); const dt = new Date(y, m - 1, d + n); return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()); }
function diffDays(a, b) { const pa = a.split('-').map(Number), pb = b.split('-').map(Number); return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000); }
function weekStart(ymd) { const [y, m, d] = ymd.split('-').map(Number); const wd = (new Date(y, m - 1, d).getDay() + 6) % 7; return addDays(ymd, -wd); }
function fechaValida(f) { if (!/^\d{4}-\d{2}-\d{2}$/.test(f || '')) return false; const [y, m, d] = f.split('-').map(Number); const dt = new Date(y, m - 1, d); return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d; }
const fmtN = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fm = n => 'S/ ' + fmtN.format(r2(n));
const fi = n => new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(n || 0);
const fdate = f => f ? f.slice(8, 10) + '/' + f.slice(5, 7) + '/' + f.slice(0, 4) : '';
const fts = t => t ? fdate(t.slice(0, 10)) + ' ' + t.slice(11, 16) : '';
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const enR = (f, d, h) => (!d || f >= d) && (!h || f <= h);

/* ---------- almacenamiento ---------- */
const _mem = {}; const _storage = { ok: true };
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return _mem[k] ?? null; } },
  set(k, v) { _mem[k] = v; try { localStorage.setItem(k, v); return true; } catch (e) { _storage.ok = false; return false; } },
  del(k) { delete _mem[k]; try { localStorage.removeItem(k); } catch (e) { } }
};
const KEY = m => 'agm_db_' + m;
let S = null, SESSION = null, MODE = 'demo';

/* ---------- constantes ---------- */
const MET = ['efectivo', 'transferencia', 'billetera'];
const CAT_GASTOS = ['Alimentación animal', 'Medicamentos y vacunas', 'Atención veterinaria', 'Transporte de animales', 'Mano de obra y salarios', 'Mantenimiento de corrales', 'Agua y electricidad', 'Limpieza y desinfección', 'Alquiler', 'Combustible', 'Reparaciones', 'Comisiones', 'Otros gastos'];
const ESPECIES_BASE = [
  { id: 'vaca', nombre: 'Vacas y toros', pref: 'VAC', individual: true, stockMin: 3, razas: ['Brown Swiss', 'Holstein', 'Criolla', 'Cebú', 'Simmental'] },
  { id: 'oveja', nombre: 'Ovejas y carneros', pref: 'OVE', individual: true, stockMin: 6, razas: ['Corriedale', 'Hampshire', 'Criolla', 'Suffolk'] },
  { id: 'cerdo', nombre: 'Cerdos', pref: 'CER', individual: true, stockMin: 4, razas: ['Landrace', 'Duroc', 'Yorkshire', 'Criollo'] },
  { id: 'gallina', nombre: 'Gallinas y gallos', pref: 'GAL', individual: false, stockMin: 20, razas: ['Ponedora Lohmann', 'Criolla', 'Plymouth Rock', 'Pollo de engorde'] }
];
const ROLES = { admin: 'Administrador general', vendedor: 'Vendedor', almacen: 'Encargado de inventario', cajero: 'Cajero / recaudación' };
const MODULOS = {
  admin: ['*'],
  vendedor: ['dashboard', 'inventario', 'ventas', 'clientes', 'cobrar', 'comprobantes'],
  almacen: ['dashboard', 'inventario', 'compras', 'proveedores', 'crianza'],
  cajero: ['dashboard', 'caja', 'cobrar', 'pagar', 'gastos', 'clientes', 'proveedores', 'reportes', 'comprobantes']
};
const ACCIONES = {
  'inv.editar': ['almacen'], 'compra.crear': ['almacen'], 'compra.pagar': ['cajero'], 'venta.crear': ['vendedor'],
  'cobro.crear': ['vendedor', 'cajero'], 'caja.operar': ['cajero'], 'gasto.crear': ['cajero'], 'cliente.editar': ['vendedor', 'cajero'],
  'proveedor.editar': ['almacen', 'cajero'], 'crianza.crear': ['almacen'], 'finanzas': ['cajero'], 'anular': [], 'eliminar': [], 'config': [], 'costos': []
};
const TIPOS_EVENTO = {
  nacimiento: 'Nacimiento', peso: 'Cambio de peso', alimentacion: 'Alimentación', vacuna: 'Vacunación', desparasitacion: 'Desparasitación',
  control: 'Control veterinario', enfermedad: 'Enfermedad', tratamiento: 'Tratamiento', muerte: 'Mortalidad', baja: 'Baja (descarte)', traslado: 'Traslado entre corrales'
};
const TIPOS_CLIENTE = ['Particular', 'Comerciante', 'Restaurante', 'Mercado', 'Otro'];

/* ---------- sesión y permisos ---------- */
const usuarioActual = () => (SESSION && S) ? (S.users.find(u => u.id === SESSION.userId) || null) : null;
const rol = () => { const u = usuarioActual(); return u ? u.rol : null; };
function puede(a) { const r = rol(); if (!r) return false; if (r === 'admin') return true; return (ACCIONES[a] || []).includes(r); }
function exigir(a) { if (!puede(a)) throw new UserError('No tiene permiso para realizar esta acción.'); }
function accesoModulo(m) { const r = rol(); if (!r) return false; const p = MODULOS[r] || []; return p.includes('*') || p.includes(m); }

async function hashPass(pass, salt) {
  try {
    if (globalThis.crypto && crypto.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pass));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch (e) { }
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57; const s = salt + ':' + pass;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'w' + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}
async function agregarUsuario(db, { nombre, usuario, pass, rol }) {
  const salt = uid();
  db.users.push({ id: uid(), nombre, usuario: usuario.toLowerCase(), rol, salt, hash: await hashPass(pass, salt), activo: true, creado: localISO() });
}

function log(accion, detalle) {
  const u = usuarioActual();
  S.bitacora.push({ id: uid(), ts: localISO(), userId: u ? u.id : null, usuario: u ? u.nombre : 'Sistema', accion, detalle: detalle || '' });
  if (S.bitacora.length > 3000) S.bitacora.splice(0, S.bitacora.length - 3000);
}

/* ---------- base de datos ---------- */
function nuevaBD(modo) {
  return {
    v: VERSION, modo,
    config: {
      negocio: 'AgroGranja Manager', ruc: '', direccion: '', telefono: '', logo: '', moneda: 'S/',
      metodos: { efectivo: 'Efectivo', transferencia: 'Transferencia bancaria', billetera: 'Billetera digital (Yape/Plin)' },
      catGastos: CAT_GASTOS.slice(), especies: JSON.parse(JSON.stringify(ESPECIES_BASE)),
      ubicaciones: ['Corral 1', 'Corral 2', 'Corral 3', 'Galpón avícola', 'Cobertizo'],
      corr: { venta: 0, compra: 0, cobro: 0, pago: 0, gasto: 0, caja: 0, movimiento: 0, cliente: 0, proveedor: 0 },
      descMaxVendedor: 5, diasControl: 60, diasAlerta: 7, sesionMin: 30
    },
    users: [], clientes: [], proveedores: [], lotes: [], movInv: [], compras: [], ventas: [], cobros: [], pagos: [],
    gastos: [], cajas: [], movCaja: [], eventos: [], perdidas: [], bitacora: []
  };
}
function clientePublico() { return { id: uid(), codigo: 'CLI-0000', nombre: 'Público general', doc: '', tipo: 'Particular', telefono: '', direccion: '', email: '', fecha: hoy(), estado: 'activo', obs: 'Para ventas al contado sin datos del cliente.', general: true }; }
async function crearBDReal() {
  const db = nuevaBD('real');
  await agregarUsuario(db, { nombre: 'Administrador', usuario: 'admin', pass: 'admin123', rol: 'admin' });
  db.clientes.push(clientePublico());
  S = db; guardar();
}
function guardar() { store.set(KEY(S.modo), JSON.stringify(S)); }
function cargarBD(modo) { const t = store.get(KEY(modo)); if (!t) return null; try { const d = JSON.parse(t); return d && d.v === VERSION ? d : null; } catch (e) { return null; } }
async function iniciar() {
  MODE = store.get('agm_mode') || 'demo';
  S = cargarBD(MODE);
  if (!S) { if (MODE === 'demo') await cargarDemo(); else await crearBDReal(); }
  return MODE;
}
async function cambiarModo(m) {
  SESSION = null; MODE = m; store.set('agm_mode', m);
  S = cargarBD(m);
  if (!S) { if (m === 'demo') await cargarDemo(); else await crearBDReal(); }
}
async function reiniciarDemo() { const act = MODE; store.del(KEY('demo')); if (act === 'demo') { SESSION = null; await cargarDemo(); } }
async function eliminarDemo() { store.del(KEY('demo')); if (MODE === 'demo') { await cambiarModo('real'); } }
function tx(fn) {
  const snap = JSON.stringify(S);
  try { const r = fn(); guardar(); return r; } catch (e) { S = JSON.parse(snap); throw e; }
}

/* ---------- autenticación ---------- */
async function login(usuario, pass) {
  const u = S.users.find(x => x.usuario === String(usuario || '').trim().toLowerCase());
  if (!u || !u.activo) throw new UserError('Usuario o contraseña incorrectos.');
  const h = await hashPass(pass || '', u.salt);
  if (h !== u.hash) throw new UserError('Usuario o contraseña incorrectos.');
  SESSION = { userId: u.id, desde: localISO() };
  log('Inicio de sesión', ROLES[u.rol]); guardar();
  return u;
}
function logout() { if (SESSION && S) { log('Cierre de sesión', ''); guardar(); } SESSION = null; }
async function cambiarClave(actual, nueva) {
  const u = usuarioActual(); if (!u) throw new UserError('Sesión no válida.');
  if (await hashPass(actual || '', u.salt) !== u.hash) throw new UserError('La contraseña actual no es correcta.');
  if (String(nueva || '').length < 6) throw new UserError('La nueva contraseña debe tener al menos 6 caracteres.');
  u.salt = uid(); u.hash = await hashPass(nueva, u.salt); log('Cambio de contraseña', ''); guardar();
}
async function guardarUsuario(d) {
  exigir('config');
  const usuario = String(d.usuario || '').trim().toLowerCase();
  if (!d.nombre || !String(d.nombre).trim()) throw new UserError('Escribe el nombre del usuario.');
  if (!/^[a-z0-9._-]{3,20}$/.test(usuario)) throw new UserError('El usuario debe tener 3 a 20 caracteres (letras, números, punto o guion).');
  if (!ROLES[d.rol]) throw new UserError('Selecciona un rol.');
  const snap = JSON.stringify(S);
  try {
    if (d.id) {
      const u = S.users.find(x => x.id === d.id); if (!u) throw new UserError('Usuario no encontrado.');
      if (S.users.some(x => x.id !== u.id && x.usuario === usuario)) throw new UserError('Ya existe otro usuario con ese nombre de acceso.');
      const eraAdmin = u.rol === 'admin' && u.activo;
      u.nombre = String(d.nombre).trim(); u.usuario = usuario; u.rol = d.rol; u.activo = d.activo !== false;
      if (eraAdmin && !S.users.some(x => x.rol === 'admin' && x.activo)) throw new UserError('Debe quedar al menos un administrador activo.');
      if (d.pass) { if (String(d.pass).length < 6) throw new UserError('La contraseña debe tener al menos 6 caracteres.'); u.salt = uid(); u.hash = await hashPass(d.pass, u.salt); }
      log('Usuario editado', u.usuario);
    } else {
      if (S.users.some(x => x.usuario === usuario)) throw new UserError('Ya existe un usuario con ese nombre de acceso.');
      if (String(d.pass || '').length < 6) throw new UserError('La contraseña debe tener al menos 6 caracteres.');
      await agregarUsuario(S, { nombre: String(d.nombre).trim(), usuario, pass: d.pass, rol: d.rol });
      log('Usuario creado', usuario + ' (' + ROLES[d.rol] + ')');
    }
    guardar();
  } catch (e) { S = JSON.parse(snap); throw e; }
}

/* ---------- helpers de datos ---------- */
const nextNum = tipo => { const P = { venta: 'V', compra: 'C', cobro: 'CB', pago: 'PG', gasto: 'G', caja: 'CJ', movimiento: 'MC' }; const c = S.config.corr; c[tipo] = (c[tipo] || 0) + 1; return P[tipo] + '-' + pad(c[tipo], 6); };
const L = id => S.lotes.find(x => x.id === id);
const clienteNombre = id => (S.clientes.find(c => c.id === id) || {}).nombre || '—';
const provNombre = id => (S.proveedores.find(c => c.id === id) || {}).nombre || '—';
const espDe = id => S.config.especies.find(e => e.id === id);
const espNombre = id => (espDe(id) || {}).nombre || id;
const metLabel = m => m === 'mixto' ? 'Pago mixto' : (S && S.config.metodos[m]) || m;
function reqFecha(f, futuro) {
  f = f || hoy();
  if (!fechaValida(f)) throw new UserError('La fecha no es válida.');
  if (!futuro && f > hoy()) throw new UserError('La fecha no puede ser futura.');
  return f;
}
function reqMonto(x, nombre, permitirCero) {
  const n = num(x); if (!(n > 0) && !(permitirCero && n === 0)) throw new UserError((nombre || 'El importe') + ' debe ser mayor que cero.');
  if (n < 0) throw new UserError((nombre || 'El importe') + ' no puede ser negativo.'); return r2(n);
}
const reqMot = m => { m = String(m || '').trim(); if (m.length < 3) throw new UserError('Escribe el motivo (mínimo 3 caracteres).'); return m; };

function normalizarPago(pago, monto, permitirMixto = true) {
  const m = pago && pago.metodo;
  if (m === 'mixto') {
    if (!permitirMixto) throw new UserError('Este pago no admite método mixto.');
    const d = pago.desglose || {}; const out = { efectivo: r2(num(d.efectivo)), transferencia: r2(num(d.transferencia)), billetera: r2(num(d.billetera)) };
    if (MET.some(k => out[k] < 0)) throw new UserError('Los importes del pago mixto no pueden ser negativos.');
    if (Math.abs(r2(out.efectivo + out.transferencia + out.billetera) - monto) > 0.005) throw new UserError('El desglose del pago mixto debe sumar ' + fm(monto) + '.');
    return { metodo: 'mixto', desglose: out };
  }
  if (!MET.includes(m)) throw new UserError('Selecciona el método de pago.');
  const out = { efectivo: 0, transferencia: 0, billetera: 0 }; out[m] = monto; return { metodo: m, desglose: out };
}

/* ---------- caja ---------- */
const cajaAbierta = () => S.cajas.find(c => c.estado === 'abierta') || null;
function saldosCaja(caja) {
  const r = { inicial: caja.saldoInicial, ingEf: 0, egEf: 0, ingTr: 0, egTr: 0, ingBi: 0, egBi: 0 };
  for (const m of S.movCaja) {
    if (m.cajaId !== caja.id) continue;
    const k = m.metodo === 'efectivo' ? 'Ef' : m.metodo === 'transferencia' ? 'Tr' : 'Bi';
    r[(m.tipo === 'ingreso' ? 'ing' : 'eg') + k] += m.monto;
  }
  for (const k of ['ingEf', 'egEf', 'ingTr', 'egTr', 'ingBi', 'egBi']) r[k] = r2(r[k]);
  r.esperado = r2(r.inicial + r.ingEf - r.egEf); r.netoTr = r2(r.ingTr - r.egTr); r.netoBi = r2(r.ingBi - r.egBi);
  return r;
}
function _movCaja(o) {
  const caja = cajaAbierta();
  if (!caja) throw new UserError('No hay caja abierta. Abre la caja antes de registrar movimientos de dinero.');
  const monto = r2(o.monto); if (!(monto > 0)) throw new UserError('El importe debe ser mayor que cero.');
  if (!MET.includes(o.metodo)) throw new UserError('Método de pago no válido.');
  if (o.tipo === 'egreso' && o.metodo === 'efectivo') { const s = saldosCaja(caja); if (monto > s.esperado + 0.005) throw new UserError('Efectivo insuficiente en caja (disponible ' + fm(s.esperado) + ').'); }
  const u = usuarioActual();
  const m = { id: uid(), numero: nextNum('movimiento'), ts: tsDe(o.fecha), fecha: o.fecha || hoy(), cajaId: caja.id, tipo: o.tipo, categoria: o.categoria, concepto: o.concepto, monto, metodo: o.metodo, usuarioId: u ? u.id : null, usuario: u ? u.nombre : '', docTipo: o.docTipo || '', docId: o.docId || '', docNumero: o.docNumero || '', revierte: o.revierte || null, revertido: false };
  S.movCaja.push(m); return m;
}
function _revertirMovs(docTipo, docId, concepto) {
  const orig = S.movCaja.filter(m => m.docTipo === docTipo && m.docId === docId && !m.revierte && !m.revertido);
  if (!orig.length) return;
  if (!cajaAbierta()) throw new UserError('Abre la caja para registrar la reversión del dinero de esta operación.');
  for (const m of orig) {
    _movCaja({ tipo: m.tipo === 'ingreso' ? 'egreso' : 'ingreso', categoria: 'Anulación', concepto, monto: m.monto, metodo: m.metodo, docTipo: m.docTipo, docId: m.docId, docNumero: m.docNumero, revierte: m.id });
    m.revertido = true;
  }
}
function abrirCaja(d) {
  exigir('caja.operar');
  return tx(() => {
    if (cajaAbierta()) throw new UserError('Ya hay una caja abierta. Ciérrala antes de abrir otra.');
    const saldo = reqMonto(d.saldoInicial, 'El saldo inicial', true); const fecha = reqFecha(d.fecha);
    const u = usuarioActual();
    const c = { id: uid(), numero: nextNum('caja'), ts: tsDe(fecha), fecha, saldoInicial: saldo, estado: 'abierta', usuarioId: u.id, usuario: u.nombre, obs: d.obs || '', arqueos: [], cierre: null };
    S.cajas.push(c); log('Apertura de caja', c.numero + ' · saldo inicial ' + fm(saldo)); return c;
  });
}
function arqueoCaja(d) {
  exigir('caja.operar');
  return tx(() => {
    const c = cajaAbierta(); if (!c) throw new UserError('No hay caja abierta.');
    const contado = reqMonto(d.contado, 'El dinero contado', true); const s = saldosCaja(c);
    const a = { ts: localISO(), esperado: s.esperado, contado, diferencia: r2(contado - s.esperado), usuario: usuarioActual().nombre, obs: d.obs || '' };
    c.arqueos.push(a); log('Arqueo de caja', c.numero + ' · diferencia ' + fm(a.diferencia)); return a;
  });
}
function cerrarCaja(d) {
  exigir('caja.operar');
  return tx(() => {
    const c = cajaAbierta(); if (!c) throw new UserError('No hay caja abierta.');
    const contado = reqMonto(d.contado, 'El dinero contado', true); const s = saldosCaja(c); const dif = r2(contado - s.esperado);
    if (Math.abs(dif) > 0.005 && !String(d.obs || '').trim()) throw new UserError('Hay una diferencia de ' + fm(dif) + '. Escribe una observación para cerrar la caja.');
    c.estado = 'cerrada';
    c.cierre = { ts: tsDe(d.fecha), esperado: s.esperado, contado, diferencia: dif, usuario: usuarioActual().nombre, obs: d.obs || '', netoTr: s.netoTr, netoBi: s.netoBi };
    log('Cierre de caja', c.numero + ' · esperado ' + fm(s.esperado) + ' · contado ' + fm(contado) + ' · diferencia ' + fm(dif)); return c;
  });
}
function movimientoManual(d) {
  exigir('caja.operar');
  return tx(() => {
    const tipo = d.tipo === 'ingreso' ? 'ingreso' : 'egreso';
    const cats = tipo === 'ingreso' ? ['Otros ingresos'] : ['Retiro autorizado', 'Otros egresos'];
    if (!cats.includes(d.categoria)) throw new UserError('Selecciona la categoría.');
    const concepto = String(d.concepto || '').trim(); if (concepto.length < 3) throw new UserError('Escribe el concepto del movimiento.');
    const fecha = reqFecha(d.fecha);
    const m = _movCaja({ tipo, categoria: d.categoria, concepto, monto: reqMonto(d.monto), metodo: d.metodo, fecha, docTipo: 'manual', docId: uid(), docNumero: '' });
    log('Movimiento de caja', d.categoria + ' · ' + fm(m.monto) + ' · ' + concepto); return m;
  });
}

/* ---------- clientes y proveedores ---------- */
function validarDoc(doc) {
  doc = String(doc || '').trim(); if (!doc) return '';
  if (!/^\d{8}$/.test(doc) && !/^\d{11}$/.test(doc)) throw new UserError('El documento debe ser un DNI de 8 dígitos o un RUC de 11 dígitos.');
  return doc;
}
function guardarCliente(d) {
  exigir('cliente.editar');
  return tx(() => {
    const nombre = String(d.nombre || '').trim(); if (nombre.length < 3) throw new UserError('Escribe el nombre o razón social del cliente.');
    const doc = validarDoc(d.doc);
    if (doc && S.clientes.some(c => c.doc === doc && c.id !== d.id)) throw new UserError('Ya existe un cliente con ese documento.');
    if (!TIPOS_CLIENTE.includes(d.tipo)) throw new UserError('Selecciona el tipo de cliente.');
    if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) throw new UserError('El correo electrónico no es válido.');
    let c;
    if (d.id) {
      c = S.clientes.find(x => x.id === d.id); if (!c) throw new UserError('Cliente no encontrado.'); if (c.general) throw new UserError('El cliente "Público general" no se puede editar.');
    } else { c = { id: uid(), codigo: 'CLI-' + pad(++S.config.corr.cliente, 4), fecha: hoy(), general: false }; S.clientes.push(c); }
    Object.assign(c, { nombre, doc, tipo: d.tipo, telefono: String(d.telefono || '').trim(), direccion: String(d.direccion || '').trim(), email: String(d.email || '').trim(), estado: d.estado === 'inactivo' ? 'inactivo' : 'activo', obs: String(d.obs || '').trim() });
    log(d.id ? 'Cliente editado' : 'Cliente creado', c.codigo + ' · ' + c.nombre); return c;
  });
}
function guardarProveedor(d) {
  exigir('proveedor.editar');
  return tx(() => {
    const nombre = String(d.nombre || '').trim(); if (nombre.length < 3) throw new UserError('Escribe el nombre o razón social del proveedor.');
    const doc = validarDoc(d.doc);
    if (doc && S.proveedores.some(c => c.doc === doc && c.id !== d.id)) throw new UserError('Ya existe un proveedor con ese documento.');
    let p;
    if (d.id) { p = S.proveedores.find(x => x.id === d.id); if (!p) throw new UserError('Proveedor no encontrado.'); }
    else { p = { id: uid(), codigo: 'PRV-' + pad(++S.config.corr.proveedor, 4), fecha: hoy() }; S.proveedores.push(p); }
    Object.assign(p, { nombre, doc, telefono: String(d.telefono || '').trim(), direccion: String(d.direccion || '').trim(), especies: d.especies || [], contacto: String(d.contacto || '').trim(), obs: String(d.obs || '').trim(), estado: d.estado === 'inactivo' ? 'inactivo' : 'activo' });
    log(d.id ? 'Proveedor editado' : 'Proveedor creado', p.codigo + ' · ' + p.nombre); return p;
  });
}
function eliminarCliente(id) {
  exigir('eliminar');
  return tx(() => {
    const c = S.clientes.find(x => x.id === id); if (!c) throw new UserError('Cliente no encontrado.'); if (c.general) throw new UserError('No se puede eliminar al cliente "Público general".');
    if (S.ventas.some(v => v.clienteId === id)) throw new UserError('El cliente tiene ventas registradas. Márcalo como inactivo en lugar de eliminarlo.');
    S.clientes = S.clientes.filter(x => x.id !== id); log('Cliente eliminado', c.codigo + ' · ' + c.nombre);
  });
}
function eliminarProveedor(id) {
  exigir('eliminar');
  return tx(() => {
    const p = S.proveedores.find(x => x.id === id); if (!p) throw new UserError('Proveedor no encontrado.');
    if (S.compras.some(v => v.proveedorId === id)) throw new UserError('El proveedor tiene compras registradas. Márcalo como inactivo en lugar de eliminarlo.');
    S.proveedores = S.proveedores.filter(x => x.id !== id); log('Proveedor eliminado', p.codigo + ' · ' + p.nombre);
  });
}

/* ---------- inventario ---------- */
function _crearLote(o) {
  const esp = espDe(o.especie); const n = (S.config.corr[esp.pref] = (S.config.corr[esp.pref] || 0) + 1);
  const l = {
    id: uid(), codigo: esp.pref + (o.individual ? '-' : '-L') + pad(n, 4), especie: o.especie, raza: o.raza || '', sexo: o.sexo || 'mixto', individual: !!o.individual,
    edad: o.edad || '', fechaNac: o.fechaNac || '', pesoKg: r2(o.pesoKg || 0), cantInicial: o.cantidad, cantDisp: o.cantidad, vendidos: 0, muertos: 0, bajas: 0,
    valor: r2(o.valor), costos: { adq: r2(o.adq), transp: r2(o.transp), extras: [] }, fechaIngreso: o.fecha, procedencia: o.procedencia || '', proveedorId: o.proveedorId || '',
    estado: 'disponible', ubicacion: o.ubicacion || (S.config.ubicaciones[0] || ''), sanidad: '', obs: o.obs || '', foto: '', origen: o.origen || 'compra', refId: o.refId || '', precioRef: 0, creado: localISO()
  };
  S.lotes.push(l); _kardex(l, 'entrada', o.origen === 'nacimiento' ? 'Nacimiento' : o.origen === 'inicial' ? 'Inventario inicial' : 'Compra', o.cantidad, o.refNum || '', o.fecha);
  return l;
}
function _kardex(l, tipo, motivo, cantidad, ref, fecha) {
  const u = usuarioActual();
  S.movInv.push({ id: uid(), ts: tsDe(fecha), fecha: fecha || hoy(), loteId: l.id, codigo: l.codigo, especie: l.especie, tipo, motivo, cantidad, ref: ref || '', usuario: u ? u.nombre : '', usuarioId: u ? u.id : null });
}
function editarLote(id, d) {
  exigir('inv.editar');
  return tx(() => {
    const l = L(id); if (!l) throw new UserError('Registro de inventario no encontrado.');
    if (d.raza !== undefined) l.raza = String(d.raza).trim();
    if (d.sexo) l.sexo = d.sexo;
    if (d.ubicacion !== undefined) l.ubicacion = String(d.ubicacion).trim();
    if (d.precioRef !== undefined) { const p = num(d.precioRef); if (p < 0) throw new UserError('El precio de referencia no puede ser negativo.'); l.precioRef = r2(p); }
    if (d.pesoKg !== undefined && d.pesoKg !== '') { const p = num(d.pesoKg); if (p < 0) throw new UserError('El peso no puede ser negativo.'); l.pesoKg = r2(p); }
    if (d.sanidad !== undefined) l.sanidad = String(d.sanidad).trim();
    if (d.obs !== undefined) l.obs = String(d.obs).trim();
    if (d.edad !== undefined) l.edad = String(d.edad).trim();
    if (d.foto !== undefined) l.foto = d.foto;
    if (d.estado && d.estado !== l.estado) {
      if (!['disponible', 'reservado', 'en tratamiento'].includes(d.estado)) throw new UserError('Estado no permitido.');
      if (l.cantDisp <= 0) throw new UserError('Este registro ya no tiene animales.');
      l.estado = d.estado;
    }
    log('Inventario editado', l.codigo); return l;
  });
}
function registrarIngresoPropio(d) {
  exigir('crianza.crear');
  return tx(() => _ingresoPropio(d));
}
function _ingresoPropio(d) {
  const esp = espDe(d.especie); if (!esp) throw new UserError('Selecciona la especie.');
  const cantidad = num(d.cantidad); if (!Number.isInteger(cantidad) || cantidad < 1) throw new UserError('La cantidad debe ser un número entero mayor que cero.');
  const fecha = reqFecha(d.fecha); const costoUnit = r2(num(d.costoUnit)); if (costoUnit < 0) throw new UserError('El costo no puede ser negativo.');
  const origen = d.origen === 'inicial' ? 'inicial' : 'nacimiento';
  const out = [];
  const crear = (n, val) => out.push(_crearLote({ especie: d.especie, raza: d.raza, sexo: d.sexo, cantidad: n, individual: !!d.individual && n === 1, valor: val, adq: val, transp: 0, pesoKg: num(d.pesoKg), fecha, origen, ubicacion: d.ubicacion, procedencia: origen === 'nacimiento' ? 'Nacimiento en granja' : 'Inventario inicial', obs: d.obs, refNum: '' }));
  if (d.individual) for (let i = 0; i < cantidad; i++) crear(1, costoUnit); else crear(cantidad, r2(costoUnit * cantidad));
  return out;
}
function _cierreLote(l, causa) {
  if (l.cantDisp === 0) l.estado = causa;
}

/* ---------- compras ---------- */
function saldoCompra(c) { return r2(c.total - sum(S.pagos.filter(p => p.compraId === c.id && p.estado === 'activo'), p => p.monto)); }
function pagadoCompra(c) { return r2(c.total - saldoCompra(c)); }
function estadoCompra(c) {
  if (c.estado === 'anulada') return 'anulada';
  const s = saldoCompra(c); if (s <= 0.005) return 'pagada';
  if (c.venc && c.venc < hoy()) return 'vencida';
  return pagadoCompra(c) > 0.005 ? 'parcial' : 'pendiente';
}
function _pagarCompra(c, monto, metodo, tipo, fecha, obs) {
  const u = usuarioActual();
  if (!MET.includes(metodo)) throw new UserError('Selecciona el método de pago.');
  const pg = { id: uid(), numero: nextNum('pago'), ts: tsDe(fecha), fecha, compraId: c.id, proveedorId: c.proveedorId, monto: r2(monto), metodo, tipo, usuarioId: u.id, usuario: u.nombre, obs: obs || '', estado: 'activo' };
  S.pagos.push(pg);
  _movCaja({ tipo: 'egreso', categoria: 'Pago a proveedor', concepto: 'Pago de compra ' + c.numero + ' · ' + provNombre(c.proveedorId), monto: pg.monto, metodo, fecha, docTipo: 'pago', docId: pg.id, docNumero: pg.numero });
  return pg;
}
function registrarCompra(d) {
  exigir('compra.crear');
  return tx(() => {
    const prov = S.proveedores.find(p => p.id === d.proveedorId); if (!prov) throw new UserError('Selecciona un proveedor.');
    const esp = espDe(d.especie); if (!esp) throw new UserError('Selecciona la especie.');
    const fecha = reqFecha(d.fecha);
    const cantidad = num(d.cantidad); if (!Number.isInteger(cantidad) || cantidad < 1) throw new UserError('La cantidad debe ser un número entero mayor que cero.');
    const precioUnit = reqMonto(d.precioUnit, 'El precio unitario');
    const pesoTotal = r2(num(d.pesoTotal)); if (pesoTotal < 0) throw new UserError('El peso no puede ser negativo.');
    const transp = reqMonto(d.transp || 0, 'El transporte', true), traslado = reqMonto(d.traslado || 0, 'El gasto de traslado', true), otros = reqMonto(d.otros || 0, 'Otros costos', true);
    const base = r2(cantidad * precioUnit), extras = r2(transp + traslado + otros), total = r2(base + extras);
    const pagado = reqMonto(d.pagado || 0, 'El monto pagado', true);
    if (pagado > total + 0.005) throw new UserError('El monto pagado no puede superar el importe de la compra (' + fm(total) + ').');
    if (pagado > 0 && !MET.includes(d.metodo)) throw new UserError('Selecciona la forma de pago.');
    const saldo = r2(total - pagado); let venc = '';
    if (saldo > 0.005) { venc = d.venc; if (!fechaValida(venc)) throw new UserError('Indica la fecha de vencimiento de la deuda.'); if (venc < fecha) throw new UserError('El vencimiento no puede ser anterior a la fecha de compra.'); }
    const u = usuarioActual();
    const c = { id: uid(), numero: nextNum('compra'), ts: tsDe(fecha), fecha, proveedorId: prov.id, especie: d.especie, raza: String(d.raza || '').trim(), sexo: d.sexo || 'mixto', cantidad, pesoTotal, precioUnit, base, transp, traslado, otros, total, venc, formaPago: pagado > 0 ? d.metodo : (d.metodo || ''), individual: !!d.individual, loteIds: [], usuarioId: u.id, usuario: u.nombre, obs: String(d.obs || '').trim(), estado: 'activa' };
    S.compras.push(c);
    const n = d.individual ? cantidad : 1;
    let accB = 0, accE = 0;
    for (let i = 0; i < n; i++) {
      const q = d.individual ? 1 : cantidad; const ultimo = i === n - 1;
      const b = ultimo ? r2(base - accB) : r2(base / n), e = ultimo ? r2(extras - accE) : r2(extras / n); accB += b; accE += e;
      const l = _crearLote({ especie: d.especie, raza: c.raza, sexo: c.sexo, cantidad: q, individual: !!d.individual, valor: r2(b + e), adq: b, transp: e, pesoKg: pesoTotal && cantidad ? r2(pesoTotal / cantidad) : 0, fecha, proveedorId: prov.id, procedencia: d.procedencia || prov.nombre, ubicacion: d.ubicacion, origen: 'compra', refId: c.id, refNum: c.numero });
      c.loteIds.push(l.id);
    }
    if (pagado > 0) _pagarCompra(c, pagado, d.metodo, 'inicial', fecha);
    log('Compra registrada', c.numero + ' · ' + cantidad + ' ' + espNombre(c.especie) + ' · ' + fm(total)); return c;
  });
}
function pagarCompra(d) {
  exigir('compra.pagar');
  return tx(() => {
    const c = S.compras.find(x => x.id === d.compraId); if (!c || c.estado !== 'activa') throw new UserError('Compra no válida.');
    const monto = reqMonto(d.monto, 'El pago'); const saldo = saldoCompra(c);
    if (saldo <= 0.005) throw new UserError('Esta compra ya está pagada.');
    if (monto > saldo + 0.005) throw new UserError('El pago no puede superar el saldo pendiente (' + fm(saldo) + ').');
    const fecha = reqFecha(d.fecha);
    const pg = _pagarCompra(c, monto, d.metodo, 'abono', fecha, d.obs);
    log('Pago a proveedor', pg.numero + ' · ' + provNombre(c.proveedorId) + ' · ' + fm(monto)); return pg;
  });
}
function pagarProveedor(d) {
  exigir('compra.pagar');
  return tx(() => {
    const monto = reqMonto(d.monto, 'El pago'); let resto = monto;
    const deudas = S.compras.filter(c => c.proveedorId === d.proveedorId && c.estado === 'activa' && saldoCompra(c) > 0.005).sort((a, b) => (a.venc || a.fecha).localeCompare(b.venc || b.fecha));
    const total = r2(sum(deudas, saldoCompra)); if (!deudas.length) throw new UserError('El proveedor no tiene deudas pendientes.');
    if (monto > total + 0.005) throw new UserError('El pago supera la deuda total del proveedor (' + fm(total) + ').');
    const fecha = reqFecha(d.fecha); const out = [];
    for (const c of deudas) { if (resto <= 0.005) break; const x = Math.min(resto, saldoCompra(c)); out.push(_pagarCompra(c, r2(x), d.metodo, 'abono', fecha, d.obs)); resto = r2(resto - x); }
    log('Pago a proveedor', provNombre(d.proveedorId) + ' · ' + fm(monto)); return out;
  });
}
function anularPago(id, motivo) {
  exigir('anular');
  return tx(() => {
    const p = S.pagos.find(x => x.id === id); if (!p || p.estado !== 'activo') throw new UserError('Pago no válido.');
    const c = S.compras.find(x => x.id === p.compraId); if (c && c.estado !== 'activa') throw new UserError('La compra ya está anulada.');
    p.motivoAnul = reqMot(motivo);
    _revertirMovs('pago', p.id, 'Anulación del pago ' + p.numero);
    p.estado = 'anulado'; p.fechaAnul = localISO(); log('Pago anulado', p.numero + ' · ' + p.motivoAnul);
  });
}
function anularCompra(id, motivo) {
  exigir('anular');
  return tx(() => {
    const c = S.compras.find(x => x.id === id); if (!c || c.estado !== 'activa') throw new UserError('Compra no válida.');
    motivo = reqMot(motivo);
    for (const lid of c.loteIds) {
      const l = L(lid);
      if (l.cantDisp !== l.cantInicial || l.vendidos || l.muertos || l.bajas || l.costos.extras.length || !['disponible', 'reservado', 'en tratamiento'].includes(l.estado))
        throw new UserError('No se puede anular: los animales de esta compra ya tuvieron ventas, bajas o costos asociados (' + l.codigo + ').');
      if (S.eventos.some(e => e.loteId === l.id && !['vacuna', 'desparasitacion', 'control', 'alimentacion', 'peso', 'traslado', 'enfermedad', 'tratamiento'].includes(e.tipo)))
        throw new UserError('No se puede anular: hay registros de crianza que afectan a ' + l.codigo + '.');
    }
    for (const p of S.pagos.filter(x => x.compraId === c.id && x.estado === 'activo')) { _revertirMovs('pago', p.id, 'Anulación de la compra ' + c.numero); p.estado = 'anulado'; p.motivoAnul = 'Anulación de la compra ' + c.numero; p.fechaAnul = localISO(); }
    for (const lid of c.loteIds) { const l = L(lid); _kardex(l, 'salida', 'Anulación de compra', l.cantDisp, c.numero); l.cantDisp = 0; l.valor = 0; l.estado = 'anulado'; }
    c.estado = 'anulada'; c.motivoAnul = motivo; c.fechaAnul = localISO(); log('Compra anulada', c.numero + ' · ' + motivo);
  });
}

/* ---------- ventas y cobros ---------- */
function saldoVenta(v) { return r2(v.total - sum(S.cobros.filter(c => c.ventaId === v.id && c.estado === 'activo'), c => c.monto)); }
function cobradoVenta(v) { return r2(v.total - saldoVenta(v)); }
function estadoVenta(v) {
  if (v.estado === 'anulada') return 'anulada';
  const s = saldoVenta(v); if (s <= 0.005) return 'pagada';
  if (v.venc && v.venc < hoy()) return 'vencida';
  return cobradoVenta(v) > 0.005 ? 'parcial' : 'pendiente';
}
const diasAtraso = venc => (venc && venc < hoy()) ? diffDays(venc, hoy()) : 0;
function _cobrar(v, monto, pago, tipo, fecha, obs) {
  monto = r2(monto); const u = usuarioActual(); const p = normalizarPago(pago, monto);
  const cb = { id: uid(), numero: nextNum('cobro'), ts: tsDe(fecha), fecha, ventaId: v.id, clienteId: v.clienteId, monto, metodo: p.metodo, desglose: p.desglose, tipo, usuarioId: u.id, usuario: u.nombre, obs: obs || '', estado: 'activo' };
  S.cobros.push(cb);
  for (const m of MET) {
    const x = cb.desglose[m];
    if (x > 0) _movCaja({ tipo: 'ingreso', categoria: tipo === 'inicial' ? 'Venta cobrada' : 'Cobro de deuda', concepto: (tipo === 'inicial' ? 'Cobro de la venta ' : 'Abono a la venta ') + v.numero + ' · ' + clienteNombre(v.clienteId), monto: x, metodo: m, fecha, docTipo: 'cobro', docId: cb.id, docNumero: cb.numero });
  }
  return cb;
}
function registrarVenta(d) {
  exigir('venta.crear');
  return tx(() => {
    const cli = S.clientes.find(c => c.id === d.clienteId); if (!cli) throw new UserError('Selecciona un cliente.');
    if (cli.estado !== 'activo') throw new UserError('El cliente está inactivo.');
    const fecha = reqFecha(d.fecha);
    if (!Array.isArray(d.lineas) || !d.lineas.length) throw new UserError('Agrega al menos un animal a la venta.');
    const lineas = []; let subtotal = 0, costo = 0;
    for (const ln of d.lineas) {
      const l = L(ln.loteId); if (!l) throw new UserError('Uno de los animales seleccionados no existe.');
      if (l.estado !== 'disponible') throw new UserError(l.codigo + ' no está disponible para la venta (estado: ' + l.estado + ').');
      const q = num(ln.cantidad); if (!Number.isInteger(q) || q < 1) throw new UserError('La cantidad de ' + l.codigo + ' debe ser un número entero mayor que cero.');
      if (q > l.cantDisp) throw new UserError('No hay suficientes animales de ' + l.codigo + ': disponibles ' + l.cantDisp + ', solicitados ' + q + '.');
      const modo = ln.modo === 'kg' ? 'kg' : 'unidad'; const precio = reqMonto(ln.precio, 'El precio de ' + l.codigo);
      let kg = 0, sub;
      if (modo === 'kg') { kg = num(ln.kg); if (!(kg > 0)) throw new UserError('Indica los kilogramos vendidos de ' + l.codigo + '.'); sub = r2(kg * precio); } else sub = r2(q * precio);
      const c = q === l.cantDisp ? l.valor : r2(l.valor * q / l.cantDisp);
      l.cantDisp -= q; l.vendidos += q; l.valor = r2(l.valor - c); if (l.cantDisp === 0) l.estado = 'vendido';
      lineas.push({ loteId: l.id, codigo: l.codigo, especie: l.especie, raza: l.raza, cantidad: q, modo, precio, kg, subtotal: sub, costo: c });
      subtotal = r2(subtotal + sub); costo = r2(costo + c);
    }
    let descuento = r2(num(d.descuento)); if (descuento < 0) throw new UserError('El descuento no puede ser negativo.');
    if (descuento > subtotal + 0.005) throw new UserError('El descuento no puede superar el subtotal.');
    if (rol() !== 'admin' && subtotal > 0 && descuento / subtotal * 100 > S.config.descMaxVendedor + 1e-9) throw new UserError('Descuentos mayores al ' + S.config.descMaxVendedor + '% requieren la autorización del administrador.');
    const total = r2(subtotal - descuento); if (!(total > 0)) throw new UserError('El total de la venta debe ser mayor que cero.');
    const tipoPago = d.tipoPago === 'credito' ? 'credito' : 'contado';
    let pagado = tipoPago === 'contado' ? total : r2(num(d.pagado));
    if (pagado < 0) throw new UserError('El monto pagado no puede ser negativo.');
    if (tipoPago === 'credito') {
      if (cli.general) throw new UserError('Las ventas al crédito requieren un cliente registrado (no "Público general").');
      if (pagado >= total - 0.005) throw new UserError('El adelanto debe ser menor que el total. Si el cliente paga todo, usa "Contado".');
    }
    let venc = ''; if (r2(total - pagado) > 0.005) { venc = d.venc; if (!fechaValida(venc)) throw new UserError('Indica la fecha de vencimiento del saldo.'); if (venc < fecha) throw new UserError('El vencimiento no puede ser anterior a la fecha de venta.'); }
    const u = usuarioActual();
    const v = { id: uid(), numero: nextNum('venta'), ts: tsDe(fecha), fecha, clienteId: cli.id, lineas, subtotal, descuento, total, costo, tipoPago, venc, vendedorId: u.id, vendedor: u.nombre, obs: String(d.obs || '').trim(), estado: 'activa' };
    S.ventas.push(v);
    for (const ln of lineas) _kardex(L(ln.loteId), 'salida', 'Venta', ln.cantidad, v.numero, fecha);
    if (pagado > 0.005) _cobrar(v, pagado, d.pago || {}, 'inicial', fecha);
    log('Venta registrada', v.numero + ' · ' + cli.nombre + ' · ' + fm(total) + (tipoPago === 'credito' ? ' (crédito)' : '')); return v;
  });
}
function abonarVenta(d) {
  exigir('cobro.crear');
  return tx(() => {
    const v = S.ventas.find(x => x.id === d.ventaId); if (!v || v.estado !== 'activa') throw new UserError('Venta no válida.');
    const monto = reqMonto(d.monto, 'El abono'); const saldo = saldoVenta(v);
    if (saldo <= 0.005) throw new UserError('Esta venta ya está pagada.');
    if (monto > saldo + 0.005) throw new UserError('El abono no puede superar el saldo pendiente (' + fm(saldo) + ').');
    const cb = _cobrar(v, monto, d.pago || {}, 'abono', reqFecha(d.fecha), d.obs);
    log('Cobro registrado', cb.numero + ' · ' + clienteNombre(v.clienteId) + ' · ' + fm(monto)); return cb;
  });
}
function abonarCliente(d) {
  exigir('cobro.crear');
  return tx(() => {
    const monto = reqMonto(d.monto, 'El abono'); let resto = monto;
    const deudas = S.ventas.filter(v => v.clienteId === d.clienteId && v.estado === 'activa' && saldoVenta(v) > 0.005).sort((a, b) => (a.venc || a.fecha).localeCompare(b.venc || b.fecha));
    if (!deudas.length) throw new UserError('El cliente no tiene deudas pendientes.');
    const total = r2(sum(deudas, saldoVenta)); if (monto > total + 0.005) throw new UserError('El abono supera la deuda total del cliente (' + fm(total) + ').');
    const fecha = reqFecha(d.fecha); const pg = normalizarPago(d.pago || {}, monto); const out = [];
    let restoDes = { ...pg.desglose };
    for (const v of deudas) {
      if (resto <= 0.005) break; const x = r2(Math.min(resto, saldoVenta(v)));
      let sub; // reparte el desglose proporcionalmente (efectivo primero)
      if (pg.metodo === 'mixto') { sub = { efectivo: 0, transferencia: 0, billetera: 0 }; let falta = x; for (const m of MET) { const t = r2(Math.min(falta, restoDes[m])); sub[m] = t; restoDes[m] = r2(restoDes[m] - t); falta = r2(falta - t); } out.push(_cobrar(v, x, { metodo: 'mixto', desglose: sub }, 'abono', fecha, d.obs)); }
      else out.push(_cobrar(v, x, { metodo: pg.metodo }, 'abono', fecha, d.obs));
      resto = r2(resto - x);
    }
    log('Cobro a cliente', clienteNombre(d.clienteId) + ' · ' + fm(monto)); return out;
  });
}
function anularCobro(id, motivo) {
  exigir('anular');
  return tx(() => {
    const c = S.cobros.find(x => x.id === id); if (!c || c.estado !== 'activo') throw new UserError('Cobro no válido.');
    const v = S.ventas.find(x => x.id === c.ventaId); if (v && v.estado !== 'activa') throw new UserError('La venta ya está anulada.');
    c.motivoAnul = reqMot(motivo); _revertirMovs('cobro', c.id, 'Anulación del cobro ' + c.numero);
    c.estado = 'anulado'; c.fechaAnul = localISO(); log('Cobro anulado', c.numero + ' · ' + c.motivoAnul);
  });
}
function anularVenta(id, motivo) {
  exigir('anular');
  return tx(() => {
    const v = S.ventas.find(x => x.id === id); if (!v || v.estado !== 'activa') throw new UserError('Venta no válida.');
    motivo = reqMot(motivo);
    for (const c of S.cobros.filter(x => x.ventaId === v.id && x.estado === 'activo')) { _revertirMovs('cobro', c.id, 'Anulación de la venta ' + v.numero); c.estado = 'anulado'; c.motivoAnul = 'Anulación de la venta ' + v.numero; c.fechaAnul = localISO(); }
    for (const ln of v.lineas) {
      const l = L(ln.loteId); l.cantDisp += ln.cantidad; l.vendidos -= ln.cantidad; l.valor = r2(l.valor + ln.costo); if (l.estado === 'vendido') l.estado = 'disponible';
      _kardex(l, 'entrada', 'Anulación de venta', ln.cantidad, v.numero);
    }
    v.estado = 'anulada'; v.motivoAnul = motivo; v.fechaAnul = localISO(); log('Venta anulada', v.numero + ' · ' + motivo);
  });
}

/* ---------- gastos ---------- */
function registrarGasto(d) {
  exigir('gasto.crear');
  return tx(() => {
    if (!S.config.catGastos.includes(d.categoria)) throw new UserError('Selecciona la categoría del gasto.');
    const descripcion = String(d.descripcion || '').trim(); if (descripcion.length < 3) throw new UserError('Escribe la descripción del gasto.');
    const monto = reqMonto(d.monto, 'El importe'); const fecha = reqFecha(d.fecha);
    if (!MET.includes(d.metodo)) throw new UserError('Selecciona el método de pago.');
    let atrib = { tipo: 'general' };
    if (d.loteId) {
      const l = L(d.loteId); if (!l) throw new UserError('El animal o lote elegido no existe.');
      if (l.cantDisp <= 0) throw new UserError('No se puede atribuir el gasto a ' + l.codigo + ' porque ya no tiene animales en inventario. Regístralo como gasto general.');
      atrib = { tipo: 'lote', loteId: l.id };
    }
    const u = usuarioActual();
    const g = { id: uid(), numero: nextNum('gasto'), ts: tsDe(fecha), fecha, categoria: d.categoria, descripcion, proveedorId: d.proveedorId || '', monto, metodo: d.metodo, comprobante: String(d.comprobante || '').trim(), adjunto: d.adjunto || null, usuarioId: u.id, usuario: u.nombre, obs: String(d.obs || '').trim(), atrib, estado: 'activo' };
    S.gastos.push(g);
    _movCaja({ tipo: 'egreso', categoria: 'Gasto operativo', concepto: g.categoria + ' · ' + descripcion, monto, metodo: d.metodo, fecha, docTipo: 'gasto', docId: g.id, docNumero: g.numero });
    if (atrib.tipo === 'lote') { const l = L(atrib.loteId); l.valor = r2(l.valor + monto); l.costos.extras.push({ gastoId: g.id, categoria: g.categoria, monto }); }
    log('Gasto registrado', g.numero + ' · ' + g.categoria + ' · ' + fm(monto)); return g;
  });
}
function anularGasto(id, motivo) {
  exigir('anular');
  return tx(() => {
    const g = S.gastos.find(x => x.id === id); if (!g || g.estado !== 'activo') throw new UserError('Gasto no válido.');
    g.motivoAnul = reqMot(motivo);
    if (g.atrib.tipo === 'lote') {
      const l = L(g.atrib.loteId);
      if (l.valor < g.monto - 0.005) throw new UserError('No se puede anular: este costo ya fue trasladado a animales vendidos o dados de baja.');
      l.valor = r2(l.valor - g.monto); l.costos.extras = l.costos.extras.filter(e => e.gastoId !== g.id);
    }
    _revertirMovs('gasto', g.id, 'Anulación del gasto ' + g.numero);
    g.estado = 'anulado'; g.fechaAnul = localISO(); log('Gasto anulado', g.numero + ' · ' + g.motivoAnul);
  });
}

/* ---------- crianza y sanidad ---------- */
const EVENTOS_INFO = ['peso', 'alimentacion', 'vacuna', 'desparasitacion', 'control', 'enfermedad', 'tratamiento', 'traslado'];
function registrarEvento(d) {
  exigir('crianza.crear');
  return tx(() => {
    const tipo = d.tipo; if (!TIPOS_EVENTO[tipo]) throw new UserError('Selecciona el tipo de evento.');
    const fecha = reqFecha(d.fecha); const u = usuarioActual();
    const prox = d.proxFecha || ''; if (prox && !fechaValida(prox)) throw new UserError('La fecha del próximo control no es válida.');
    if (prox && prox < fecha) throw new UserError('La próxima fecha de control no puede ser anterior a la fecha del evento.');
    const ev = { id: uid(), ts: tsDe(fecha), fecha, tipo, loteId: '', codigo: '', especie: d.especie || '', cantidad: 0, detalle: String(d.detalle || '').trim(), pesoKg: 0, proxFecha: prox, atendido: false, responsable: String(d.responsable || u.nombre).trim(), usuarioId: u.id, usuario: u.nombre, loteIds: [] };
    if (tipo === 'nacimiento') {
      const lotes = _ingresoPropio({ ...d, origen: 'nacimiento', fecha });
      ev.especie = d.especie; ev.cantidad = Math.floor(num(d.cantidad)); ev.loteIds = lotes.map(l => l.id); ev.codigo = lotes.map(l => l.codigo).join(', ');
      S.eventos.push(ev); log('Nacimiento registrado', ev.cantidad + ' ' + espNombre(d.especie)); return ev;
    }
    const l = L(d.loteId); if (!l) throw new UserError('Selecciona el animal o lote.');
    if (l.cantDisp <= 0) throw new UserError(l.codigo + ' ya no tiene animales en inventario.');
    ev.loteId = l.id; ev.codigo = l.codigo; ev.especie = l.especie;
    if (['muerte', 'baja'].includes(tipo)) {
      const q = num(d.cantidad); if (!Number.isInteger(q) || q < 1) throw new UserError('La cantidad debe ser un número entero mayor que cero.');
      if (q > l.cantDisp) throw new UserError('Solo hay ' + l.cantDisp + ' animales en ' + l.codigo + '.');
      if (ev.detalle.length < 3) throw new UserError('Escribe el motivo ' + (tipo === 'muerte' ? 'del fallecimiento' : 'de la baja') + '.');
      const val = q === l.cantDisp ? l.valor : r2(l.valor * q / l.cantDisp);
      l.cantDisp -= q; l.valor = r2(l.valor - val); if (tipo === 'muerte') l.muertos += q; else l.bajas += q;
      _cierreLote(l, tipo === 'muerte' ? 'fallecido' : 'dado de baja');
      ev.cantidad = q; _kardex(l, 'salida', tipo === 'muerte' ? 'Fallecimiento' : 'Baja', q, '', fecha);
      S.perdidas.push({ id: uid(), ts: ev.ts, fecha, loteId: l.id, codigo: l.codigo, especie: l.especie, tipo, cantidad: q, valor: val, motivo: ev.detalle, eventoId: ev.id });
    } else if (tipo === 'peso') {
      const p = num(d.pesoKg); if (!(p > 0)) throw new UserError('Indica el peso en kilogramos.'); l.pesoKg = r2(p); ev.pesoKg = r2(p);
    } else if (tipo === 'traslado') {
      const nu = String(d.ubicacionNueva || '').trim(); if (!nu) throw new UserError('Indica el corral de destino.'); ev.detalle = 'De ' + (l.ubicacion || '—') + ' a ' + nu + (ev.detalle ? ' · ' + ev.detalle : ''); l.ubicacion = nu;
    } else if (['enfermedad', 'tratamiento'].includes(tipo)) {
      if (ev.detalle.length < 3) throw new UserError('Describe la enfermedad o el tratamiento registrado.');
      if (d.marcarTratamiento && l.estado === 'disponible') l.estado = 'en tratamiento';
    }
    if (['vacuna', 'desparasitacion', 'control'].includes(tipo)) { l.sanidad = ((l.sanidad ? l.sanidad + ' | ' : '') + fdate(fecha) + ' ' + TIPOS_EVENTO[tipo] + (ev.detalle ? ': ' + ev.detalle : '')).slice(-600); }
    S.eventos.push(ev); log('Evento de crianza', TIPOS_EVENTO[tipo] + ' · ' + l.codigo); return ev;
  });
}
function atenderEvento(id) { exigir('crianza.crear'); return tx(() => { const e = S.eventos.find(x => x.id === id); if (!e) throw new UserError('Evento no encontrado.'); e.atendido = true; log('Control atendido', TIPOS_EVENTO[e.tipo] + ' · ' + e.codigo); }); }
function eliminarEvento(id) {
  exigir('eliminar');
  return tx(() => {
    const e = S.eventos.find(x => x.id === id); if (!e) throw new UserError('Evento no encontrado.');
    if (!EVENTOS_INFO.includes(e.tipo)) throw new UserError('Los nacimientos y las bajas afectan el inventario y no se pueden eliminar.');
    S.eventos = S.eventos.filter(x => x.id !== id); log('Evento eliminado', TIPOS_EVENTO[e.tipo] + ' · ' + e.codigo);
  });
}

/* ---------- configuración ---------- */
function guardarConfig(d) {
  exigir('config');
  return tx(() => {
    const c = S.config;
    if (d.negocio !== undefined) { if (!String(d.negocio).trim()) throw new UserError('Escribe el nombre comercial.'); c.negocio = String(d.negocio).trim(); }
    for (const k of ['ruc', 'direccion', 'telefono']) if (d[k] !== undefined) c[k] = String(d[k]).trim();
    if (d.ruc) { if (!/^\d{11}$/.test(c.ruc)) throw new UserError('El RUC debe tener 11 dígitos.'); }
    if (d.logo !== undefined) c.logo = d.logo;
    if (d.metodos) for (const k of ['transferencia', 'billetera', 'efectivo']) if (d.metodos[k] && String(d.metodos[k]).trim()) c.metodos[k] = String(d.metodos[k]).trim();
    if (d.descMaxVendedor !== undefined) { const x = num(d.descMaxVendedor); if (x < 0 || x > 100) throw new UserError('El descuento máximo debe estar entre 0 y 100.'); c.descMaxVendedor = x; }
    if (d.diasControl !== undefined) { const x = num(d.diasControl); if (!Number.isInteger(x) || x < 1) throw new UserError('Los días sin control deben ser un entero positivo.'); c.diasControl = x; }
    if (d.diasAlerta !== undefined) { const x = num(d.diasAlerta); if (!Number.isInteger(x) || x < 1) throw new UserError('Los días de aviso deben ser un entero positivo.'); c.diasAlerta = x; }
    if (d.sesionMin !== undefined) { const x = num(d.sesionMin); if (!Number.isInteger(x) || x < 5) throw new UserError('El tiempo de sesión debe ser de al menos 5 minutos.'); c.sesionMin = x; }
    if (d.catGastos) { const arr = d.catGastos.map(s => String(s).trim()).filter(Boolean); if (!arr.length) throw new UserError('Debe existir al menos una categoría de gasto.'); c.catGastos = [...new Set(arr)]; }
    if (d.ubicaciones) c.ubicaciones = [...new Set(d.ubicaciones.map(s => String(s).trim()).filter(Boolean))];
    if (d.corr) for (const k of Object.keys(d.corr)) { const x = num(d.corr[k]); if (!Number.isInteger(x) || x < 1) throw new UserError('El correlativo debe ser un entero positivo.'); if (x - 1 < c.corr[k]) throw new UserError('El correlativo de "' + k + '" no puede retroceder (ya se usó hasta ' + c.corr[k] + ').'); c.corr[k] = x - 1; }
    log('Configuración actualizada', ''); return c;
  });
}
function guardarEspecie(d) {
  exigir('config');
  return tx(() => {
    const nombre = String(d.nombre || '').trim(); if (nombre.length < 3) throw new UserError('Escribe el nombre del tipo de animal.');
    const pref = String(d.pref || '').trim().toUpperCase(); if (!/^[A-Z]{3}$/.test(pref)) throw new UserError('El prefijo debe tener 3 letras.');
    const razas = String(d.razas || '').split(',').map(s => s.trim()).filter(Boolean);
    const stockMin = num(d.stockMin); if (stockMin < 0) throw new UserError('El stock mínimo no puede ser negativo.');
    let e;
    if (d.id) { e = espDe(d.id); if (!e) throw new UserError('No encontrado.'); if (S.config.especies.some(x => x.id !== e.id && x.pref === pref)) throw new UserError('Ese prefijo ya está en uso.'); if (e.pref !== pref && S.lotes.some(l => l.especie === e.id)) throw new UserError('No se puede cambiar el prefijo: ya hay animales con códigos de esta especie.'); }
    else { if (S.config.especies.some(x => x.pref === pref)) throw new UserError('Ese prefijo ya está en uso.'); e = { id: pref.toLowerCase() + uid().slice(0, 3) }; S.config.especies.push(e); }
    Object.assign(e, { nombre, pref, individual: !!d.individual, stockMin, razas }); log('Tipo de animal guardado', nombre); return e;
  });
}
function eliminarEspecie(id) {
  exigir('config');
  return tx(() => {
    if (S.lotes.some(l => l.especie === id) || S.compras.some(c => c.especie === id)) throw new UserError('Ya hay operaciones con este tipo de animal; no se puede eliminar.');
    S.config.especies = S.config.especies.filter(e => e.id !== id); log('Tipo de animal eliminado', id);
  });
}
function exportarRespaldo() { exigir('config'); return JSON.stringify(S); }
function restaurarRespaldo(texto) {
  exigir('config');
  let d; try { d = JSON.parse(texto); } catch (e) { throw new UserError('El texto no es un respaldo válido (JSON dañado).'); }
  const claves = ['config', 'users', 'clientes', 'proveedores', 'lotes', 'movInv', 'compras', 'ventas', 'cobros', 'pagos', 'gastos', 'cajas', 'movCaja', 'eventos', 'perdidas', 'bitacora'];
  if (!d || d.v !== VERSION || claves.some(k => !(k in d))) throw new UserError('El archivo no corresponde a un respaldo de AgroGranja Manager.');
  if (!d.users.some(u => u.rol === 'admin' && u.activo)) throw new UserError('El respaldo no contiene un administrador activo.');
  const modo = S.modo, me = usuarioActual().usuario; d.modo = modo; S = d; guardar();
  const u = S.users.find(x => x.usuario === me); if (u) SESSION = { userId: u.id, desde: localISO() }; else SESSION = null;
  log('Respaldo restaurado', ''); guardar();
}

/* ---------- cálculos ---------- */
function rangoPeriodo(p) {
  const h = hoy();
  if (p === 'hoy') return { desde: h, hasta: h };
  if (p === 'semana') return { desde: weekStart(h), hasta: h };
  if (p === 'mes') return { desde: h.slice(0, 7) + '-01', hasta: h };
  if (p === 'año') return { desde: h.slice(0, 4) + '-01-01', hasta: h };
  return { desde: '', hasta: '' };
}
function stockPorEspecie() {
  const o = {}; for (const e of S.config.especies) o[e.id] = 0;
  for (const l of S.lotes) if (l.estado === 'disponible' || l.estado === 'reservado' || l.estado === 'en tratamiento') o[l.especie] = (o[l.especie] || 0) + l.cantDisp;
  return o;
}
function stockVendible(especie) { return sum(S.lotes.filter(l => l.estado === 'disponible' && (!especie || l.especie === especie)), l => l.cantDisp); }
function calc(desde, hasta) {
  const V = S.ventas.filter(v => v.estado === 'activa' && enR(v.fecha, desde, hasta));
  const ventas = r2(sum(V, v => v.total)), costo = r2(sum(V, v => v.costo));
  const G = S.gastos.filter(g => g.estado === 'activo' && enR(g.fecha, desde, hasta));
  const gastos = r2(sum(G, g => g.monto)), gGen = r2(sum(G.filter(g => g.atrib.tipo === 'general'), g => g.monto));
  const perdidas = r2(sum(S.perdidas.filter(p => enR(p.fecha, desde, hasta)), p => p.valor));
  const C = S.cobros.filter(c => c.estado === 'activo' && enR(c.fecha, desde, hasta));
  const recaudado = r2(sum(C, c => c.monto)), abonos = r2(sum(C.filter(c => c.tipo === 'abono'), c => c.monto));
  const recMet = {}; for (const m of MET) recMet[m] = r2(sum(C, c => c.desglose[m] || 0));
  const CP = S.compras.filter(c => c.estado === 'activa' && enR(c.fecha, desde, hasta));
  const compras = r2(sum(CP, c => c.total));
  const M = S.movCaja.filter(m => enR(m.fecha, desde, hasta));
  const ing = r2(sum(M.filter(m => m.tipo === 'ingreso'), m => m.monto)), egr = r2(sum(M.filter(m => m.tipo === 'egreso'), m => m.monto));
  const gananciaBruta = r2(ventas - costo), resultado = r2(gananciaBruta - gGen - perdidas);
  return { ventas, nVentas: V.length, costo, gananciaBruta, gastos, gastosGenerales: gGen, gastosAtribuidos: r2(gastos - gGen), perdidas, resultado, margen: ventas > 0 ? resultado / ventas * 100 : 0,
    recaudado, abonos, cobrosIniciales: r2(recaudado - abonos), recMet, compras, nCompras: CP.length, animalesComprados: sum(CP, c => c.cantidad), animalesVendidos: sum(V, v => sum(v.lineas, l => l.cantidad)),
    ingresosCaja: ing, egresosCaja: egr, flujo: r2(ing - egr) };
}
const porCobrar = () => r2(sum(S.ventas.filter(v => v.estado === 'activa'), saldoVenta));
const porPagar = () => r2(sum(S.compras.filter(c => c.estado === 'activa'), saldoCompra));
function valorInventario() { return r2(sum(S.lotes.filter(l => l.cantDisp > 0), l => l.valor)); }
function resumenMensual(n = 6) {
  const out = []; const h = hoy(); let y = +h.slice(0, 4), m = +h.slice(5, 7);
  for (let i = 0; i < n; i++) { out.unshift({ y, m }); m--; if (m === 0) { m = 12; y--; } }
  return out.map(({ y, m }) => {
    const desde = y + '-' + pad2(m) + '-01', hasta = y + '-' + pad2(m) + '-31'; const c = calc(desde, hasta);
    return { ym: y + '-' + pad2(m), label: MESES[m - 1], ...c };
  });
}
function ventasPorEspecie(desde, hasta) {
  const o = {}; for (const e of S.config.especies) o[e.id] = { unidades: 0, monto: 0 };
  for (const v of S.ventas.filter(v => v.estado === 'activa' && enR(v.fecha, desde, hasta))) {
    for (const ln of v.lineas) { const neto = v.subtotal > 0 ? ln.subtotal * (1 - v.descuento / v.subtotal) : 0; const x = o[ln.especie] || (o[ln.especie] = { unidades: 0, monto: 0 }); x.unidades += ln.cantidad; x.monto = r2(x.monto + neto); }
  }
  return o;
}
function alertas() {
  const h = hoy(), lim = addDays(h, S.config.diasAlerta);
  const stockBajo = []; const st = stockVendible; for (const e of S.config.especies) { const q = st(e.id); if (q <= e.stockMin) stockBajo.push({ especie: e.nombre, cant: q, min: e.stockMin }); }
  const sanitarias = S.eventos.filter(e => e.proxFecha && !e.atendido && e.proxFecha <= lim).sort((a, b) => a.proxFecha.localeCompare(b.proxFecha));
  const sinControl = [];
  for (const l of S.lotes) {
    if (l.cantDisp <= 0) continue;
    const ult = S.eventos.filter(e => e.loteId === l.id && ['vacuna', 'desparasitacion', 'control'].includes(e.tipo)).map(e => e.fecha).sort().pop() || l.fechaIngreso;
    const dias = diffDays(ult, h); if (dias >= S.config.diasControl) sinControl.push({ lote: l, dias, tiene: ult !== l.fechaIngreso });
  }
  const cobrarVenc = S.ventas.filter(v => v.estado === 'activa' && saldoVenta(v) > 0.005 && v.venc && v.venc < h);
  const cobrarProx = S.ventas.filter(v => v.estado === 'activa' && saldoVenta(v) > 0.005 && v.venc && v.venc >= h && v.venc <= lim);
  const pagarVenc = S.compras.filter(c => c.estado === 'activa' && saldoCompra(c) > 0.005 && c.venc && c.venc < h);
  const pagarProx = S.compras.filter(c => c.estado === 'activa' && saldoCompra(c) > 0.005 && c.venc && c.venc >= h && c.venc <= lim);
  return { stockBajo, sanitarias, sinControl, cobrarVenc, cobrarProx, pagarVenc, pagarProx, cajaCerrada: !cajaAbierta() };
}
function estadoCuentaCliente(id) {
  const filas = [];
  for (const v of S.ventas.filter(v => v.clienteId === id && v.estado === 'activa')) filas.push({ ts: v.ts, doc: v.numero, concepto: 'Venta', cargo: v.total, abono: 0 });
  for (const c of S.cobros.filter(c => c.clienteId === id && c.estado === 'activo')) { const v = S.ventas.find(x => x.id === c.ventaId); if (v && v.estado === 'activa') filas.push({ ts: c.ts, doc: c.numero, concepto: (c.tipo === 'inicial' ? 'Pago inicial de ' : 'Abono a ') + v.numero, cargo: 0, abono: c.monto }); }
  filas.sort((a, b) => a.ts.localeCompare(b.ts) || (a.cargo ? -1 : 1)); let s = 0; for (const f of filas) { s = r2(s + f.cargo - f.abono); f.saldo = s; } return filas;
}
function estadoCuentaProveedor(id) {
  const filas = [];
  for (const c of S.compras.filter(c => c.proveedorId === id && c.estado === 'activa')) filas.push({ ts: c.ts, doc: c.numero, concepto: 'Compra', cargo: c.total, abono: 0 });
  for (const p of S.pagos.filter(p => p.proveedorId === id && p.estado === 'activo')) { const c = S.compras.find(x => x.id === p.compraId); if (c && c.estado === 'activa') filas.push({ ts: p.ts, doc: p.numero, concepto: (p.tipo === 'inicial' ? 'Pago inicial de ' : 'Pago a ') + c.numero, cargo: 0, abono: p.monto }); }
  filas.sort((a, b) => a.ts.localeCompare(b.ts) || (a.cargo ? -1 : 1)); let s = 0; for (const f of filas) { s = r2(s + f.cargo - f.abono); f.saldo = s; } return filas;
}
function totalesCliente(id) {
  const V = S.ventas.filter(v => v.clienteId === id && v.estado === 'activa');
  const comprado = r2(sum(V, v => v.total)), saldo = r2(sum(V, saldoVenta));
  return { nVentas: V.length, comprado, pagado: r2(comprado - saldo), saldo, ultima: V.map(v => v.fecha).sort().pop() || '' };
}
function totalesProveedor(id) {
  const C = S.compras.filter(c => c.proveedorId === id && c.estado === 'activa');
  const comprado = r2(sum(C, c => c.total)), saldo = r2(sum(C, saldoCompra));
  return { nCompras: C.length, comprado, pagado: r2(comprado - saldo), saldo };
}
function buscarGlobal(q) {
  q = String(q || '').trim().toLowerCase(); if (q.length < 2) return [];
  const out = [];
  for (const l of S.lotes) if ((l.codigo + ' ' + l.raza + ' ' + espNombre(l.especie)).toLowerCase().includes(q)) out.push({ t: 'Inventario', txt: l.codigo + ' · ' + espNombre(l.especie) + ' ' + l.raza, ruta: 'inventario', q: l.codigo, mod: 'inventario' });
  for (const c of S.clientes) if ((c.nombre + ' ' + c.doc + ' ' + c.codigo).toLowerCase().includes(q)) out.push({ t: 'Cliente', txt: c.nombre, ruta: 'clientes', q: c.nombre, mod: 'clientes' });
  for (const p of S.proveedores) if ((p.nombre + ' ' + p.doc + ' ' + p.codigo).toLowerCase().includes(q)) out.push({ t: 'Proveedor', txt: p.nombre, ruta: 'proveedores', q: p.nombre, mod: 'proveedores' });
  for (const v of S.ventas) if (v.numero.toLowerCase().includes(q)) out.push({ t: 'Venta', txt: v.numero + ' · ' + clienteNombre(v.clienteId), ruta: 'ventas', q: v.numero, mod: 'ventas' });
  for (const c of S.compras) if (c.numero.toLowerCase().includes(q)) out.push({ t: 'Compra', txt: c.numero + ' · ' + provNombre(c.proveedorId), ruta: 'compras', q: c.numero, mod: 'compras' });
  return out.filter(x => accesoModulo(x.mod)).slice(0, 8);
}

/* ---------- verificación de integridad ---------- */
function integridad() {
  const out = []; const add = (nombre, errores, ok) => out.push({ nombre, ok: !errores.length, detalle: errores.length ? errores.slice(0, 6).join(' · ') : ok });
  let e = [];
  for (const l of S.lotes) {
    if (l.estado === 'anulado') continue;
    const vend = sum(S.ventas.filter(v => v.estado === 'activa'), v => sum(v.lineas.filter(x => x.loteId === l.id), x => x.cantidad));
    if (l.cantInicial !== l.cantDisp + vend + l.muertos + l.bajas) e.push(l.codigo + ': inicial ' + l.cantInicial + ' ≠ ' + (l.cantDisp + vend + l.muertos + l.bajas));
    if (l.cantDisp < 0) e.push(l.codigo + ' con cantidad negativa');
  }
  add('Existencias = ingresos − ventas − fallecimientos − bajas', e, 'Cada registro de inventario cuadra con sus ventas y bajas (' + S.lotes.length + ' registros).');
  e = [];
  for (const l of S.lotes) { const k = sum(S.movInv.filter(m => m.loteId === l.id), m => m.tipo === 'entrada' ? m.cantidad : -m.cantidad); if (k !== l.cantDisp) e.push(l.codigo + ': kardex ' + k + ' ≠ existencias ' + l.cantDisp); }
  add('Historial de movimientos de inventario = existencias', e, 'El kardex coincide con las existencias de todos los registros.');
  e = [];
  for (const l of S.lotes) {
    if (l.estado === 'anulado') continue;
    const total = r2(l.costos.adq + l.costos.transp + sum(l.costos.extras, x => x.monto));
    const vend = sum(S.ventas.filter(v => v.estado === 'activa'), v => sum(v.lineas.filter(x => x.loteId === l.id), x => x.costo));
    const per = sum(S.perdidas.filter(p => p.loteId === l.id), p => p.valor);
    if (Math.abs(total - (vend + l.valor + per)) > 0.011) e.push(l.codigo + ': costo ' + fm(total) + ' ≠ vendido+inventario+pérdidas ' + fm(vend + l.valor + per));
  }
  add('Costo acumulado = costo de vendidos + costo en inventario + pérdidas', e, 'Ningún costo se cuenta dos veces ni se pierde.');
  e = [];
  for (const v of S.ventas.filter(v => v.estado === 'activa')) { const s = saldoVenta(v); if (s < -0.005 || s > v.total + 0.005) e.push(v.numero + ' saldo ' + fm(s)); }
  for (const c of S.compras.filter(c => c.estado === 'activa')) { const s = saldoCompra(c); if (s < -0.005 || s > c.total + 0.005) e.push(c.numero + ' saldo ' + fm(s)); }
  add('Saldos de ventas y compras dentro de rango', e, 'Ningún saldo es negativo ni supera el importe de su documento.');
  e = [];
  const cob = r2(sum(S.cobros.filter(c => c.estado === 'activo'), c => c.monto));
  const movCob = r2(sum(S.movCaja.filter(m => m.docTipo === 'cobro' && m.tipo === 'ingreso' && !m.revierte), m => m.monto) - sum(S.movCaja.filter(m => m.docTipo === 'cobro' && m.tipo === 'egreso' && m.revierte), m => m.monto));
  if (Math.abs(cob - movCob) > 0.011) e.push('cobros ' + fm(cob) + ' ≠ caja ' + fm(movCob));
  const pag = r2(sum(S.pagos.filter(c => c.estado === 'activo'), c => c.monto));
  const movPag = r2(sum(S.movCaja.filter(m => m.docTipo === 'pago' && m.tipo === 'egreso' && !m.revierte), m => m.monto) - sum(S.movCaja.filter(m => m.docTipo === 'pago' && m.tipo === 'ingreso' && m.revierte), m => m.monto));
  if (Math.abs(pag - movPag) > 0.011) e.push('pagos ' + fm(pag) + ' ≠ caja ' + fm(movPag));
  const gas = r2(sum(S.gastos.filter(c => c.estado === 'activo'), c => c.monto));
  const movGas = r2(sum(S.movCaja.filter(m => m.docTipo === 'gasto' && m.tipo === 'egreso' && !m.revierte), m => m.monto) - sum(S.movCaja.filter(m => m.docTipo === 'gasto' && m.tipo === 'ingreso' && m.revierte), m => m.monto));
  if (Math.abs(gas - movGas) > 0.011) e.push('gastos ' + fm(gas) + ' ≠ caja ' + fm(movGas));
  add('Recaudación, pagos y gastos = movimientos de caja', e, 'Cobros ' + fm(cob) + ', pagos ' + fm(pag) + ' y gastos ' + fm(gas) + ' coinciden con la caja.');
  e = [];
  const vt = r2(sum(S.ventas.filter(v => v.estado === 'activa'), v => v.total)); const pc = porCobrar();
  if (Math.abs(r2(vt - cob) - pc) > 0.011) e.push('ventas − cobros = ' + fm(vt - cob) + ' ≠ por cobrar ' + fm(pc));
  const ct = r2(sum(S.compras.filter(v => v.estado === 'activa'), v => v.total)); const pp = porPagar();
  if (Math.abs(r2(ct - pag) - pp) > 0.011) e.push('compras − pagos = ' + fm(ct - pag) + ' ≠ por pagar ' + fm(pp));
  add('Cuentas por cobrar y por pagar = documentos − movimientos', e, 'Por cobrar ' + fm(pc) + ' y por pagar ' + fm(pp) + ' cuadran.');
  e = [];
  for (const c of S.cajas) { if (c.estado === 'cerrada') { const s = saldosCaja(c); if (Math.abs(s.esperado - c.cierre.esperado) > 0.011) e.push(c.numero + ': esperado cambió ' + fm(c.cierre.esperado) + ' → ' + fm(s.esperado)); } }
  add('Cajas cerradas conservan su saldo esperado', e, 'Los cierres de caja no han sido alterados.');
  e = [];
  const d = calc('', ''); const sumEsp = r2(sum(Object.values(ventasPorEspecie('', '')), x => x.monto));
  if (Math.abs(sumEsp - d.ventas) > 0.02) e.push('ventas por especie ' + fm(sumEsp) + ' ≠ ventas ' + fm(d.ventas));
  add('Reporte por especie = total de ventas', e, 'Ventas netas ' + fm(d.ventas) + ' (suman igual por especie).');
  return out;
}

/* ---------- datos de demostración ---------- */
async function cargarDemo() {
  const db = nuevaBD('demo');
  await agregarUsuario(db, { nombre: 'Ana Ríos (demo)', usuario: 'admin', pass: 'demo123', rol: 'admin' });
  await agregarUsuario(db, { nombre: 'Luis Vega (demo)', usuario: 'vendedor', pass: 'demo123', rol: 'vendedor' });
  await agregarUsuario(db, { nombre: 'Marta Soto (demo)', usuario: 'almacen', pass: 'demo123', rol: 'almacen' });
  await agregarUsuario(db, { nombre: 'Pedro Lara (demo)', usuario: 'cajero', pass: 'demo123', rol: 'cajero' });
  S = db; const admin = S.users.find(u => u.usuario === 'admin'); SESSION = { userId: admin.id, desde: localISO() };
  const T = hoy(); const d = n => addDays(T, n);
  S.clientes.push(clientePublico());
  const mkP = (nombre, doc, tel, dir, esp, contacto) => guardarProveedor({ nombre, doc, telefono: tel, direccion: dir, especies: esp, contacto, obs: 'Dato de demostración' });
  const P1 = mkP('Ganadería Los Andes S.A.C. (demo)', '20000000011', '999 000 111', 'Fundo Los Andes, km 14', ['vaca', 'oveja'], 'Sr. Aguirre');
  const P2 = mkP('Criador Marcos Quispe (demo)', '70000002', '999 000 222', 'Caserío La Esperanza', ['cerdo', 'oveja'], 'Marcos Quispe');
  const P3 = mkP('Avícola San Isidro E.I.R.L. (demo)', '20000000033', '999 000 333', 'Av. Los Pinos 120', ['gallina'], 'Rosa Paredes');
  const mkC = (nombre, doc, tipo, tel, dir) => guardarCliente({ nombre, doc, tipo, telefono: tel, direccion: dir, email: '', estado: 'activo', obs: 'Dato de demostración' });
  const C1 = mkC('Restaurante El Fogón (demo)', '20000000101', 'Restaurante', '988 100 101', 'Jr. Comercio 340');
  const C2 = mkC('Rosa Huamán · Puesto 14 Mercado (demo)', '70000011', 'Mercado', '988 100 102', 'Mercado Central');
  const C3 = mkC('Carlos Mendoza Rojas (demo)', '70000012', 'Particular', '988 100 103', 'Urb. Las Flores B-12');
  const C4 = mkC('Comercial Pecuaria Sierra (demo)', '20000000104', 'Comerciante', '988 100 104', 'Av. Industrial 800');
  const C5 = mkC('Pollería Doña Elena (demo)', '20000000105', 'Restaurante', '988 100 105', 'Av. Central 55');
  const compra = (dias, prov, esp, raza, sexo, cant, peso, pu, tr, tl, ot, pag, met, venc, ind) => registrarCompra({ fecha: d(dias), proveedorId: prov.id, especie: esp, raza, sexo, cantidad: cant, pesoTotal: peso, precioUnit: pu, transp: tr, traslado: tl, otros: ot, pagado: pag, metodo: met, venc: venc ? d(venc) : '', individual: ind, obs: 'Compra de demostración' });
  const gasto = (dias, cat, desc, monto, met, lote) => registrarGasto({ fecha: d(dias), categoria: cat, descripcion: desc + ' (demo)', monto, metodo: met, loteId: lote || '', comprobante: '' });
  const venta = (dias, cli, lineas, desc, tipo, pagado, pago, venc) => registrarVenta({ fecha: d(dias), clienteId: cli.id, lineas, descuento: desc, tipoPago: tipo, pagado, pago, venc: venc ? d(venc) : '', obs: 'Venta de demostración' });

  /* Tramo 1 · caja 1 */
  abrirCaja({ fecha: d(-75), saldoInicial: 12000, obs: 'Apertura demo' });
  const c1 = compra(-72, P1, 'vaca', 'Brown Swiss', 'hembra', 6, 2700, 3200, 600, 150, 0, 12000, 'transferencia', -7, true);
  compra(-70, P1, 'oveja', 'Corriedale', 'mixto', 12, 540, 380, 180, 0, 0, 4740, 'efectivo', 0, true);
  const c3 = compra(-68, P2, 'cerdo', 'Landrace', 'mixto', 10, 1100, 520, 200, 0, 0, 3000, 'efectivo', -40, true);
  compra(-65, P3, 'gallina', 'Ponedora Lohmann', 'hembra', 70, 140, 22, 60, 0, 0, 1600, 'billetera', 0, false);
  gasto(-71, 'Alimentación animal', 'Maíz y alfalfa para el mes', 650, 'efectivo');
  gasto(-66, 'Transporte de animales', 'Flete interno entre corrales', 120, 'efectivo');
  gasto(-60, 'Mano de obra y salarios', 'Jornal de cuidado de animales', 900, 'efectivo');
  const s1 = saldosCaja(cajaAbierta());
  cerrarCaja({ fecha: d(-46), contado: r2(s1.esperado - 15), obs: 'Faltante de S/ 15 por vuelto mal dado (dato demo)' });

  /* Tramo 2 · caja 2 */
  abrirCaja({ fecha: d(-45), saldoInicial: r2(cajaAbierta() ? 0 : S.cajas[0].cierre.contado), obs: 'Apertura demo' });
  movimientoManual({ tipo: 'ingreso', categoria: 'Otros ingresos', concepto: 'Aporte del propietario para capital de trabajo (demo)', monto: 16000, metodo: 'efectivo', fecha: d(-45) });
  pagarCompra({ compraId: c1.id, monto: 4000, metodo: 'transferencia', fecha: d(-44), obs: 'Pago parcial demo' });
  const lVaca1 = L(c1.loteIds[0]);
  gasto(-44, 'Atención veterinaria', 'Control veterinario de vacas (atribuido)', 350, 'efectivo', lVaca1.id);
  const c5 = compra(-40, P1, 'vaca', 'Holstein', 'hembra', 6, 2850, 3400, 700, 0, 0, 21100, 'transferencia', 0, true);
  const c6 = compra(-38, P1, 'oveja', 'Hampshire', 'mixto', 10, 450, 400, 150, 0, 0, 2000, 'efectivo', 9, true);
  compra(-35, P2, 'cerdo', 'Duroc', 'mixto', 8, 880, 540, 160, 0, 0, 4480, 'efectivo', 0, true);
  const c8 = compra(-30, P3, 'gallina', 'Ponedora Lohmann', 'hembra', 60, 120, 23, 50, 0, 0, 1430, 'efectivo', 0, false);
  pagarCompra({ compraId: c3.id, monto: 2400, metodo: 'efectivo', fecha: d(-36), obs: 'Saldo cancelado' });
  const lGal1 = L(S.compras.find(c => c.especie === 'gallina').loteIds[0]);
  gasto(-40, 'Alimentación animal', 'Balanceado para gallinas del primer lote (atribuido)', 480, 'efectivo', lGal1.id);
  gasto(-35, 'Medicamentos y vacunas', 'Vitaminas y antiparasitarios', 280, 'efectivo');
  gasto(-32, 'Agua y electricidad', 'Recibo mensual del fundo', 210, 'efectivo');
  gasto(-29, 'Mano de obra y salarios', 'Jornal de cuidado de animales', 900, 'efectivo');
  const cerdos = S.lotes.filter(l => l.especie === 'cerdo' && l.individual);
  const gal1 = S.lotes.find(l => l.especie === 'gallina' && l.estado === 'disponible');
  venta(-33, C1, [{ loteId: cerdos[0].id, cantidad: 1, precio: 780 }, { loteId: cerdos[1].id, cantidad: 1, precio: 780 }], 0, 'contado', 0, { metodo: 'transferencia' });
  venta(-30, C2, [{ loteId: gal1.id, cantidad: 12, precio: 38 }], 0, 'contado', 0, { metodo: 'efectivo' });
  const vacas = S.lotes.filter(l => l.especie === 'vaca');
  const v3 = venta(-26, C3, [{ loteId: vacas[0].id, cantidad: 1, precio: 4600 }], 0, 'credito', 1500, { metodo: 'efectivo' }, -5);
  const s2 = saldosCaja(cajaAbierta());
  cerrarCaja({ fecha: d(-16), contado: s2.esperado, obs: '' });

  /* Tramo 3 · caja 3 (queda abierta) */
  abrirCaja({ fecha: d(-15), saldoInicial: S.cajas[1].cierre.contado, obs: 'Apertura demo' });
  abonarVenta({ ventaId: v3.id, monto: 1000, pago: { metodo: 'efectivo' }, fecha: d(-15), obs: 'Abono demo' });
  const ovejas = S.lotes.filter(l => l.especie === 'oveja' && l.individual);
  const v4 = venta(-14, C4, [{ loteId: ovejas[0].id, cantidad: 1, precio: 520 }, { loteId: ovejas[1].id, cantidad: 1, precio: 520 }], 0, 'credito', 0, {}, 10);
  abonarVenta({ ventaId: v4.id, monto: 400, pago: { metodo: 'billetera' }, fecha: d(-6), obs: 'Abono demo' });
  const gal2 = S.lotes.find(l => l.especie === 'gallina' && l.cantInicial === 60);
  registrarEvento({ tipo: 'muerte', fecha: d(-13), loteId: gal2.id, cantidad: 5, detalle: 'Mortalidad en galpón, causa sin determinar (demo)', responsable: 'Marta Soto' });
  const vc = vacas.find(l => l.raza === 'Holstein');
  const v6 = venta(-8, C4, [{ loteId: vc.id, cantidad: 1, precio: 4900 }], 0, 'credito', 2000, { metodo: 'transferencia' }, 20);
  abonarVenta({ ventaId: v6.id, monto: 1000, pago: { metodo: 'efectivo' }, fecha: d(-2), obs: 'Abono demo' });
  abonarVenta({ ventaId: v3.id, monto: 500, pago: { metodo: 'transferencia' }, fecha: d(-3), obs: 'Abono demo' });
  const ov2 = S.lotes.filter(l => l.especie === 'oveja' && l.individual && l.estado === 'disponible');
  const cz = S.lotes.filter(l => l.especie === 'cerdo' && l.individual && l.estado === 'disponible');
  venta(-5, C1, [{ loteId: ov2[0].id, cantidad: 1, precio: 540 }, { loteId: ov2[1].id, cantidad: 1, precio: 540 }, { loteId: cz[0].id, cantidad: 1, precio: 800 }], 80, 'contado', 0, { metodo: 'efectivo' });
  venta(0, C5, [{ loteId: gal2.id, cantidad: 13, precio: 39 }], 0, 'contado', 0, { metodo: 'mixto', desglose: { efectivo: 300, transferencia: 0, billetera: 207 } });
  pagarCompra({ compraId: c6.id, monto: 700, metodo: 'efectivo', fecha: d(-3), obs: 'Pago parcial demo' });
  gasto(-14, 'Alimentación animal', 'Maíz, afrecho y alfalfa', 800, 'efectivo');
  gasto(-9, 'Combustible', 'Diésel para camioneta', 150, 'efectivo');
  gasto(-6, 'Mantenimiento de corrales', 'Reparación de cercos', 400, 'efectivo');
  const ovDisp = S.lotes.find(l => l.especie === 'oveja' && l.individual && l.estado === 'disponible');
  gasto(-2, 'Medicamentos y vacunas', 'Vacuna triple para ovejas (atribuido)', 180, 'transferencia', ovDisp.id);
  gasto(0, 'Limpieza y desinfección', 'Desinfectante para galpón', 90, 'efectivo');
  /* Crianza */
  const cd = S.lotes.find(l => l.especie === 'vaca' && l.estado === 'disponible');
  registrarEvento({ tipo: 'vacuna', fecha: d(-20), loteId: cd.id, detalle: 'Vacuna contra fiebre aftosa (demo)', proxFecha: d(3), responsable: 'Marta Soto' });
  registrarEvento({ tipo: 'desparasitacion', fecha: d(-18), loteId: ovDisp.id, detalle: 'Antiparasitario (demo)', proxFecha: d(6), responsable: 'Marta Soto' });
  registrarEvento({ tipo: 'control', fecha: d(-12), loteId: cz[1].id, detalle: 'Control de peso y estado general (demo)', proxFecha: d(-2), responsable: 'Marta Soto' });
  registrarEvento({ tipo: 'peso', fecha: d(-7), loteId: cd.id, pesoKg: 468, detalle: 'Pesaje mensual (demo)' });
  registrarEvento({ tipo: 'nacimiento', fecha: d(-10), especie: 'oveja', raza: 'Corriedale', sexo: 'mixto', cantidad: 2, individual: true, costoUnit: 0, ubicacion: 'Corral 2', detalle: 'Crías de oveja nacidas en la granja (demo)' });
  registrarEvento({ tipo: 'alimentacion', fecha: d(-4), loteId: gal2.id, detalle: 'Cambio a balanceado de postura (demo)' });
  guardar();
  SESSION = null; log('Datos de demostración cargados', ''); guardar();
}

'use strict';
/* =====================================================================
   Reportes (sin DOM). Cada reporte devuelve { cols:[{t,tipo}], rows:[[...]], tot?:[...] }
   tipos de columna: txt, int, money, pct, fecha, ts
   ===================================================================== */
const C_ = (t, tipo = 'txt') => ({ t, tipo });
const claveGrupo = (f, a) => a === 'semana' ? weekStart(f) : a === 'mes' ? f.slice(0, 7) : a === 'año' ? f.slice(0, 4) : f;
const etqGrupo = (k, a) => a === 'semana' ? 'Sem. ' + fdate(k) : a === 'mes' ? MESES[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4) : a === 'año' ? k : fdate(k);
const netoLinea = (v, ln) => v.subtotal > 0 ? ln.subtotal * (1 - v.descuento / v.subtotal) : 0;
const okUsr = (f, id) => !f.usuarioId || f.usuarioId === id;
function fmtCelda(tipo, v) {
  if (v === null || v === undefined || v === '') return '';
  switch (tipo) { case 'money': return fm(v); case 'int': return fi(v); case 'pct': return r2(v).toFixed(1) + ' %'; case 'fecha': return fdate(v); case 'ts': return fts(v); default: return String(v); }
}
function csvCelda(tipo, v) {
  if (v === null || v === undefined) return '';
  const t = tipo === 'money' || tipo === 'pct' ? r2(v).toFixed(2) : tipo === 'fecha' ? fdate(v) : tipo === 'ts' ? fts(v) : String(v);
  return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}
function aCSV(rep) {
  const l = [rep.cols.map(c => csvCelda('txt', c.t)).join(',')];
  for (const r of rep.rows) l.push(r.map((v, i) => csvCelda(rep.cols[i].tipo, v)).join(','));
  if (rep.tot) l.push(rep.tot.map((v, i) => csvCelda(rep.cols[i].tipo, v)).join(','));
  return '﻿' + l.join('\r\n');
}
function agrupar(items, fechaDe, a, acum) {
  const m = new Map();
  for (const it of items) { const k = claveGrupo(fechaDe(it), a); if (!m.has(k)) m.set(k, acum.init()); acum.add(m.get(k), it); }
  return [...m.entries()].sort((x, y) => x[0].localeCompare(y[0]));
}
function totalFila(rows, n, idxSumar) { const t = Array(n).fill(null); t[0] = 'Total'; for (const i of idxSumar) t[i] = r2(sum(rows, r => r[i] || 0)); return t; }

const REPORTES = [
  { id: 'ventas', titulo: 'Ventas diarias, semanales, mensuales y anuales', filtros: ['fechas', 'cliente', 'usuario', 'agrupar'], run: f => {
    const V = S.ventas.filter(v => v.estado === 'activa' && enR(v.fecha, f.desde, f.hasta) && (!f.clienteId || v.clienteId === f.clienteId) && okUsr(f, v.vendedorId));
    const g = agrupar(V, v => v.fecha, f.agrupar, { init: () => ({ n: 0, u: 0, sub: 0, des: 0, tot: 0, cos: 0 }), add: (a, v) => { a.n++; a.u += sum(v.lineas, l => l.cantidad); a.sub += v.subtotal; a.des += v.descuento; a.tot += v.total; a.cos += v.costo; } });
    const rows = g.map(([k, a]) => [etqGrupo(k, f.agrupar), a.n, a.u, r2(a.sub), r2(a.des), r2(a.tot), r2(a.cos), r2(a.tot - a.cos)]);
    return { cols: [C_('Período'), C_('N.º ventas', 'int'), C_('Animales', 'int'), C_('Subtotal', 'money'), C_('Descuentos', 'money'), C_('Ventas netas', 'money'), C_('Costo de los animales', 'money'), C_('Ganancia bruta', 'money')], rows, tot: totalFila(rows, 8, [1, 2, 3, 4, 5, 6, 7]) };
  } },
  { id: 'compras', titulo: 'Compras de animales', filtros: ['fechas', 'proveedor', 'especie', 'usuario'], run: f => {
    const rows = S.compras.filter(c => enR(c.fecha, f.desde, f.hasta) && (!f.proveedorId || c.proveedorId === f.proveedorId) && (!f.especie || c.especie === f.especie) && okUsr(f, c.usuarioId)).sort((a, b) => a.ts.localeCompare(b.ts))
      .map(c => [c.fecha, c.numero, provNombre(c.proveedorId), espNombre(c.especie) + (c.raza ? ' · ' + c.raza : ''), c.cantidad, c.total, c.estado === 'anulada' ? 0 : pagadoCompra(c), c.estado === 'anulada' ? 0 : saldoCompra(c), estadoCompra(c)]);
    const act = rows.filter(r => r[8] !== 'anulada'); const tot = ['Total (sin anuladas)', '', '', '', r2(sum(act, r => r[4])), r2(sum(act, r => r[5])), r2(sum(act, r => r[6])), r2(sum(act, r => r[7])), ''];
    return { cols: [C_('Fecha', 'fecha'), C_('N.º'), C_('Proveedor'), C_('Animales'), C_('Cantidad', 'int'), C_('Importe', 'money'), C_('Pagado', 'money'), C_('Saldo', 'money'), C_('Estado')], rows, tot };
  } },
  { id: 'recaudacion', titulo: 'Recaudación diaria y mensual', filtros: ['fechas', 'cliente', 'usuario', 'agrupar'], run: f => {
    const C = S.cobros.filter(c => c.estado === 'activo' && enR(c.fecha, f.desde, f.hasta) && (!f.clienteId || c.clienteId === f.clienteId) && okUsr(f, c.usuarioId));
    const g = agrupar(C, c => c.fecha, f.agrupar, { init: () => ({ ini: 0, ab: 0, ef: 0, tr: 0, bi: 0 }), add: (a, c) => { if (c.tipo === 'abono') a.ab += c.monto; else a.ini += c.monto; a.ef += c.desglose.efectivo; a.tr += c.desglose.transferencia; a.bi += c.desglose.billetera; } });
    const rows = g.map(([k, a]) => [etqGrupo(k, f.agrupar), r2(a.ini), r2(a.ab), r2(a.ini + a.ab), r2(a.ef), r2(a.tr), r2(a.bi)]);
    return { cols: [C_('Período'), C_('Cobros de ventas (contado/adelanto)', 'money'), C_('Cobros de deudas anteriores', 'money'), C_('Recaudación total', 'money'), C_('Efectivo', 'money'), C_('Transferencia', 'money'), C_('Billetera digital', 'money')], rows, tot: totalFila(rows, 7, [1, 2, 3, 4, 5, 6]) };
  } },
  { id: 'metodos', titulo: 'Ingresos por método de pago', filtros: ['fechas', 'usuario'], run: f => {
    const C = S.cobros.filter(c => c.estado === 'activo' && enR(c.fecha, f.desde, f.hasta) && okUsr(f, c.usuarioId));
    const O = S.movCaja.filter(m => m.tipo === 'ingreso' && m.categoria === 'Otros ingresos' && enR(m.fecha, f.desde, f.hasta) && okUsr(f, m.usuarioId));
    const rows = MET.map(k => { const a = r2(sum(C.filter(c => c.tipo === 'inicial'), c => c.desglose[k])), b = r2(sum(C.filter(c => c.tipo === 'abono'), c => c.desglose[k])), o = r2(sum(O.filter(m => m.metodo === k), m => m.monto)); return [metLabel(k), a, b, o, r2(a + b + o)]; });
    return { cols: [C_('Método'), C_('Cobros de ventas', 'money'), C_('Cobros de deudas', 'money'), C_('Otros ingresos', 'money'), C_('Total', 'money')], rows, tot: totalFila(rows, 5, [1, 2, 3, 4]) };
  } },
  { id: 'gastos', titulo: 'Gastos por categoría', filtros: ['fechas', 'usuario'], run: f => {
    const G = S.gastos.filter(g => g.estado === 'activo' && enR(g.fecha, f.desde, f.hasta) && okUsr(f, g.usuarioId));
    const cats = [...new Set([...S.config.catGastos, ...G.map(g => g.categoria)])];
    const rows = cats.map(c => { const x = G.filter(g => g.categoria === c); const t = r2(sum(x, g => g.monto)), a = r2(sum(x.filter(g => g.atrib.tipo === 'lote'), g => g.monto)); return [c, x.length, t, a, r2(t - a)]; }).filter(r => r[1] > 0);
    return { cols: [C_('Categoría'), C_('N.º gastos', 'int'), C_('Total', 'money'), C_('Cargado al costo de animales', 'money'), C_('Gasto operativo general', 'money')], rows, tot: totalFila(rows, 5, [1, 2, 3, 4]) };
  } },
  { id: 'rentabilidad', titulo: 'Ganancias y rentabilidad', filtros: ['fechas', 'especie'], run: f => {
    const V = S.ventas.filter(v => v.estado === 'activa' && enR(v.fecha, f.desde, f.hasta)); const rows = [];
    for (const e of S.config.especies.filter(e => !f.especie || e.id === f.especie)) {
      let ven = 0, cos = 0; for (const v of V) for (const ln of v.lineas) if (ln.especie === e.id) { ven += netoLinea(v, ln); cos += ln.costo; }
      ven = r2(ven); cos = r2(cos); rows.push([e.nombre, ven, cos, r2(ven - cos), ven > 0 ? (ven - cos) / ven * 100 : null]);
    }
    if (!f.especie) {
      const c = calc(f.desde, f.hasta);
      rows.push(['GANANCIA BRUTA (ventas − costo de los animales vendidos)', c.ventas, c.costo, c.gananciaBruta, c.ventas > 0 ? c.gananciaBruta / c.ventas * 100 : null]);
      rows.push(['(−) Gastos operativos generales (no incluidos en el costo de animales)', null, c.gastosGenerales, -c.gastosGenerales, null]);
      rows.push(['(−) Pérdidas por mortalidad y bajas', null, c.perdidas, -c.perdidas, null]);
      rows.push(['RESULTADO OPERATIVO ESTIMADO', c.ventas, r2(c.costo + c.gastosGenerales + c.perdidas), c.resultado, c.ventas > 0 ? c.margen : null]);
    }
    return { cols: [C_('Concepto'), C_('Ventas netas', 'money'), C_('Costo / gasto', 'money'), C_('Resultado', 'money'), C_('Margen sobre ventas', 'pct')], rows };
  } },
  { id: 'inventario', titulo: 'Inventario actual', filtros: ['especie'], run: f => {
    const rows = S.lotes.filter(l => l.cantDisp > 0 && (!f.especie || l.especie === f.especie)).sort((a, b) => a.codigo.localeCompare(b.codigo))
      .map(l => [l.codigo, espNombre(l.especie), l.raza, l.sexo, l.estado, l.cantDisp, l.pesoKg, r2(l.valor / l.cantDisp), l.valor, l.ubicacion, l.fechaIngreso]);
    return { cols: [C_('Código'), C_('Especie'), C_('Raza'), C_('Sexo'), C_('Estado'), C_('Cantidad', 'int'), C_('Peso prom. (kg)', 'int'), C_('Costo unitario', 'money'), C_('Valor en inventario', 'money'), C_('Ubicación'), C_('Ingreso', 'fecha')], rows, tot: ['Total', '', '', '', '', sum(rows, r => r[5]), null, null, r2(sum(rows, r => r[8])), '', ''] };
  } },
  { id: 'movinv', titulo: 'Entradas y salidas de animales', filtros: ['fechas', 'especie', 'usuario'], run: f => {
    const rows = S.movInv.filter(m => enR(m.fecha, f.desde, f.hasta) && (!f.especie || m.especie === f.especie) && okUsr(f, m.usuarioId)).sort((a, b) => a.ts.localeCompare(b.ts))
      .map(m => [m.ts, m.codigo, espNombre(m.especie), m.tipo === 'entrada' ? 'Entrada' : 'Salida', m.motivo, m.cantidad, m.ref, m.usuario]);
    const ent = sum(rows.filter(r => r[3] === 'Entrada'), r => r[5]), sal = sum(rows.filter(r => r[3] === 'Salida'), r => r[5]);
    return { cols: [C_('Fecha y hora', 'ts'), C_('Código'), C_('Especie'), C_('Tipo'), C_('Motivo'), C_('Cantidad', 'int'), C_('Documento'), C_('Usuario')], rows, tot: ['Entradas ' + ent + ' · Salidas ' + sal, '', '', '', '', ent - sal, '', ''] };
  } },
  { id: 'vendidos', titulo: 'Animales vendidos por especie', filtros: ['fechas', 'cliente'], run: f => {
    const V = S.ventas.filter(v => v.estado === 'activa' && enR(v.fecha, f.desde, f.hasta) && (!f.clienteId || v.clienteId === f.clienteId)); const rows = [];
    for (const e of S.config.especies) { let u = 0, m = 0; for (const v of V) for (const ln of v.lineas) if (ln.especie === e.id) { u += ln.cantidad; m += netoLinea(v, ln); } if (u) rows.push([e.nombre, u, r2(m), r2(m / u)]); }
    const u = sum(rows, r => r[1]), m = r2(sum(rows, r => r[2]));
    return { cols: [C_('Especie'), C_('Unidades vendidas', 'int'), C_('Ventas netas', 'money'), C_('Precio promedio por unidad', 'money')], rows, tot: ['Total', u, m, u ? r2(m / u) : 0] };
  } },
  { id: 'cobrar', titulo: 'Cuentas por cobrar', filtros: ['fechas', 'cliente'], run: f => {
    const rows = S.ventas.filter(v => v.estado === 'activa' && saldoVenta(v) > 0.005 && enR(v.fecha, f.desde, f.hasta) && (!f.clienteId || v.clienteId === f.clienteId)).sort((a, b) => (a.venc || '').localeCompare(b.venc || ''))
      .map(v => [clienteNombre(v.clienteId), v.numero, v.fecha, v.total, cobradoVenta(v), saldoVenta(v), v.venc, diasAtraso(v.venc), estadoVenta(v)]);
    return { cols: [C_('Cliente'), C_('Venta'), C_('Fecha', 'fecha'), C_('Importe', 'money'), C_('Abonado', 'money'), C_('Saldo', 'money'), C_('Vence', 'fecha'), C_('Días de atraso', 'int'), C_('Estado')], rows, tot: ['Total por cobrar', '', '', r2(sum(rows, r => r[3])), r2(sum(rows, r => r[4])), r2(sum(rows, r => r[5])), '', null, ''] };
  } },
  { id: 'pagar', titulo: 'Cuentas por pagar', filtros: ['fechas', 'proveedor'], run: f => {
    const rows = S.compras.filter(c => c.estado === 'activa' && saldoCompra(c) > 0.005 && enR(c.fecha, f.desde, f.hasta) && (!f.proveedorId || c.proveedorId === f.proveedorId)).sort((a, b) => (a.venc || '').localeCompare(b.venc || ''))
      .map(c => [provNombre(c.proveedorId), c.numero, c.fecha, c.total, pagadoCompra(c), saldoCompra(c), c.venc, diasAtraso(c.venc), estadoCompra(c)]);
    return { cols: [C_('Proveedor'), C_('Compra'), C_('Fecha', 'fecha'), C_('Importe', 'money'), C_('Pagado', 'money'), C_('Saldo', 'money'), C_('Vence', 'fecha'), C_('Días de atraso', 'int'), C_('Estado')], rows, tot: ['Total por pagar', '', '', r2(sum(rows, r => r[3])), r2(sum(rows, r => r[4])), r2(sum(rows, r => r[5])), '', null, ''] };
  } },
  { id: 'morosos', titulo: 'Clientes con deudas vencidas', filtros: ['cliente'], run: f => {
    const rows = []; for (const c of S.clientes) {
      if (f.clienteId && c.id !== f.clienteId) continue;
      const V = S.ventas.filter(v => v.clienteId === c.id && v.estado === 'activa' && saldoVenta(v) > 0.005 && v.venc && v.venc < hoy());
      if (V.length) rows.push([c.nombre, c.telefono, V.length, r2(sum(V, saldoVenta)), Math.max(...V.map(v => diasAtraso(v.venc)))]);
    }
    rows.sort((a, b) => b[3] - a[3]);
    return { cols: [C_('Cliente'), C_('Teléfono'), C_('Ventas vencidas', 'int'), C_('Saldo vencido', 'money'), C_('Máx. días de atraso', 'int')], rows, tot: ['Total vencido', '', sum(rows, r => r[2]), r2(sum(rows, r => r[3])), null] };
  } },
  { id: 'pagosprov', titulo: 'Pagos realizados a proveedores', filtros: ['fechas', 'proveedor', 'usuario'], run: f => {
    const rows = S.pagos.filter(p => enR(p.fecha, f.desde, f.hasta) && (!f.proveedorId || p.proveedorId === f.proveedorId) && okUsr(f, p.usuarioId)).sort((a, b) => a.ts.localeCompare(b.ts))
      .map(p => { const c = S.compras.find(x => x.id === p.compraId); return [p.fecha, p.numero, provNombre(p.proveedorId), c ? c.numero : '', metLabel(p.metodo), p.monto, p.usuario, p.estado === 'anulado' ? 'Anulado' : 'Vigente']; });
    return { cols: [C_('Fecha', 'fecha'), C_('N.º'), C_('Proveedor'), C_('Compra'), C_('Método'), C_('Monto', 'money'), C_('Usuario'), C_('Estado')], rows, tot: ['Total vigente', '', '', '', '', r2(sum(rows.filter(r => r[7] === 'Vigente'), r => r[5])), '', ''] };
  } },
  { id: 'flujo', titulo: 'Flujo de caja', filtros: ['fechas', 'usuario', 'agrupar'], run: f => {
    const M = S.movCaja.filter(m => enR(m.fecha, f.desde, f.hasta) && okUsr(f, m.usuarioId));
    const g = agrupar(M, m => m.fecha, f.agrupar, { init: () => ({ ie: 0, ee: 0, ig: 0, eg: 0 }), add: (a, m) => { const ef = m.metodo === 'efectivo'; if (m.tipo === 'ingreso') { if (ef) a.ie += m.monto; else a.ig += m.monto; } else { if (ef) a.ee += m.monto; else a.eg += m.monto; } } });
    const rows = g.map(([k, a]) => [etqGrupo(k, f.agrupar), r2(a.ie), r2(a.ee), r2(a.ie - a.ee), r2(a.ig), r2(a.eg), r2(a.ig - a.eg)]);
    return { cols: [C_('Período'), C_('Ingresos en efectivo', 'money'), C_('Egresos en efectivo', 'money'), C_('Neto efectivo', 'money'), C_('Ingresos transf. y billetera', 'money'), C_('Egresos transf. y billetera', 'money'), C_('Neto electrónico', 'money')], rows, tot: totalFila(rows, 7, [1, 2, 3, 4, 5, 6]) };
  } },
  { id: 'cajas', titulo: 'Aperturas y cierres de caja', filtros: ['fechas', 'usuario'], run: f => {
    const rows = S.cajas.filter(c => enR(c.fecha, f.desde, f.hasta) && okUsr(f, c.usuarioId)).map(c => [c.numero, c.ts, c.usuario, c.saldoInicial, c.cierre ? c.cierre.ts : '', c.cierre ? c.cierre.esperado : null, c.cierre ? c.cierre.contado : null, c.cierre ? c.cierre.diferencia : null, c.estado === 'abierta' ? 'Abierta' : 'Cerrada']);
    return { cols: [C_('Caja'), C_('Apertura', 'ts'), C_('Responsable'), C_('Saldo inicial', 'money'), C_('Cierre', 'ts'), C_('Esperado', 'money'), C_('Contado', 'money'), C_('Diferencia', 'money'), C_('Estado')], rows };
  } },
  { id: 'arqueos', titulo: 'Diferencias de arqueo', filtros: ['fechas', 'usuario'], run: f => {
    const rows = [];
    for (const c of S.cajas) {
      for (const a of c.arqueos) if (enR(a.ts.slice(0, 10), f.desde, f.hasta)) rows.push([c.numero, a.ts, 'Arqueo', a.esperado, a.contado, a.diferencia, a.usuario, a.obs]);
      if (c.cierre && enR(c.cierre.ts.slice(0, 10), f.desde, f.hasta)) rows.push([c.numero, c.cierre.ts, 'Cierre', c.cierre.esperado, c.cierre.contado, c.cierre.diferencia, c.cierre.usuario, c.cierre.obs]);
    }
    rows.sort((a, b) => a[1].localeCompare(b[1]));
    return { cols: [C_('Caja'), C_('Fecha y hora', 'ts'), C_('Tipo'), C_('Esperado', 'money'), C_('Contado', 'money'), C_('Diferencia', 'money'), C_('Usuario'), C_('Observación')], rows, tot: ['Diferencia acumulada', '', '', null, null, r2(sum(rows, r => r[5])), '', ''] };
  } },
  { id: 'mortalidad', titulo: 'Mortalidad y nacimientos', filtros: ['fechas', 'especie'], run: f => {
    const rows = S.eventos.filter(e => ['nacimiento', 'muerte', 'baja'].includes(e.tipo) && enR(e.fecha, f.desde, f.hasta) && (!f.especie || e.especie === f.especie)).sort((a, b) => a.ts.localeCompare(b.ts))
      .map(e => { const p = S.perdidas.find(x => x.eventoId === e.id); return [e.fecha, TIPOS_EVENTO[e.tipo], e.codigo, espNombre(e.especie), e.cantidad, e.detalle, p ? p.valor : null, e.responsable]; });
    const nac = sum(rows.filter(r => r[1] === 'Nacimiento'), r => r[4]), mor = sum(rows.filter(r => r[1] !== 'Nacimiento'), r => r[4]);
    return { cols: [C_('Fecha', 'fecha'), C_('Evento'), C_('Código'), C_('Especie'), C_('Cantidad', 'int'), C_('Detalle / motivo'), C_('Costo perdido', 'money'), C_('Responsable')], rows, tot: ['Nacidos ' + nac + ' · Muertos o dados de baja ' + mor, '', '', '', nac - mor, '', r2(sum(rows, r => r[6] || 0)), ''] };
  } },
  { id: 'costos', titulo: 'Costos de crianza por especie', filtros: ['fechas', 'especie'], run: f => {
    const rows = [];
    for (const e of S.config.especies.filter(e => !f.especie || e.id === f.especie)) {
      const Ls = S.lotes.filter(l => l.especie === e.id && l.estado !== 'anulado' && enR(l.fechaIngreso, f.desde, f.hasta)); if (!Ls.length) continue;
      const ex = Ls.flatMap(l => l.costos.extras); const ali = r2(sum(ex.filter(x => x.categoria === 'Alimentación animal'), x => x.monto)), vet = r2(sum(ex.filter(x => ['Medicamentos y vacunas', 'Atención veterinaria'].includes(x.categoria)), x => x.monto)), otr = r2(sum(ex, x => x.monto) - ali - vet);
      const adq = r2(sum(Ls, l => l.costos.adq)), tr = r2(sum(Ls, l => l.costos.transp)), tot = r2(adq + tr + ali + vet + otr), u = sum(Ls, l => l.cantInicial);
      rows.push([e.nombre, u, adq, tr, ali, vet, otr, tot, r2(tot / u)]);
    }
    return { cols: [C_('Especie'), C_('Animales ingresados', 'int'), C_('Adquisición', 'money'), C_('Transporte y recepción', 'money'), C_('Alimentación', 'money'), C_('Veterinarios', 'money'), C_('Otros directos', 'money'), C_('Costo total acumulado', 'money'), C_('Costo por animal', 'money')], rows, tot: totalFila(rows, 9, [1, 2, 3, 4, 5, 6, 7]) };
  } },
  { id: 'usuarios', titulo: 'Historial de movimientos por usuario', filtros: ['fechas', 'usuario'], run: f => {
    const rows = S.bitacora.filter(b => enR(b.ts.slice(0, 10), f.desde, f.hasta) && okUsr(f, b.userId)).slice().reverse().map(b => [b.ts, b.usuario, b.accion, b.detalle]);
    return { cols: [C_('Fecha y hora', 'ts'), C_('Usuario'), C_('Acción'), C_('Detalle')], rows };
  } },
  { id: 'resumen', titulo: 'Resumen general del negocio', filtros: ['fechas'], run: f => {
    const c = calc(f.desde, f.hasta); const st = stockPorEspecie(); const caja = cajaAbierta(); const sc = caja ? saldosCaja(caja) : null;
    const rows = [
      ['VENTAS Y COBROS', ''], ['Ventas netas (ingreso comercial)', fm(c.ventas)], ['Cantidad de ventas', fi(c.nVentas)], ['Recaudación (cobros efectivos)', fm(c.recaudado)], ['   · de ventas del período (contado/adelantos)', fm(c.cobrosIniciales)], ['   · de deudas anteriores', fm(c.abonos)],
      ['Cuentas por cobrar (hoy)', fm(porCobrar())], ['COMPRAS Y COSTOS', ''], ['Compras de animales', fm(c.compras)], ['Costo de los animales vendidos', fm(c.costo)], ['Gastos operativos del período', fm(c.gastos)], ['   · cargados al costo de animales', fm(c.gastosAtribuidos)], ['   · generales', fm(c.gastosGenerales)], ['Pérdidas por mortalidad y bajas', fm(c.perdidas)], ['Cuentas por pagar (hoy)', fm(porPagar())],
      ['RESULTADOS', ''], ['Ganancia bruta estimada', fm(c.gananciaBruta)], ['Resultado operativo estimado (ganancia neta)', fm(c.resultado)], ['Margen sobre ventas', c.ventas > 0 ? r2(c.margen).toFixed(1) + ' %' : '—'],
      ['INVENTARIO (hoy)', ''], ...S.config.especies.map(e => ['   ' + e.nombre, fi(st[e.id] || 0)]), ['Total de animales', fi(sum(Object.values(st), x => x))], ['Valor del inventario (a costo)', fm(valorInventario())],
      ['CAJA (hoy)', ''], ['Caja actual', caja ? caja.numero + ' abierta' : 'Cerrada'], ['Efectivo esperado en caja', sc ? fm(sc.esperado) : '—'], ['Flujo de caja del período (ingresos − egresos)', fm(c.flujo)]
    ];
    return { cols: [C_('Concepto'), C_('Valor')], rows };
  } }
];

'use strict';
/* =====================================================================
   Interfaz · base: ayudantes, ventanas, tablas, gráficos, estructura, acceso, panel
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ui = { ruta: 'dashboard', f: {}, pg: {}, per: 'mes', nav: false, sel: {} };
const FL = m => (ui.f[m] = ui.f[m] || {});
const ACT = {}; const VIEWS = {};
const ICONOS = {
  dashboard: '<rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/>',
  inventario: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  compras: '<path d="M3 4h2l2.5 11h10l2-8H6.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
  ventas: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>',
  caja: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18M16 15h2"/>',
  clientes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M17 4.5a3.5 3.5 0 010 7M21.5 20c0-2.6-1.5-4.5-4-5.3"/>',
  proveedores: '<path d="M2 6h11v9H2zM13 9h4l3 3v3h-7"/><circle cx="6" cy="17.5" r="1.7"/><circle cx="16.5" cy="17.5" r="1.7"/>',
  gastos: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
  cobrar: '<circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9v6h6"/>',
  pagar: '<circle cx="12" cy="12" r="9"/><path d="M9 15l6-6M9 9h6v6"/>',
  crianza: '<path d="M12 20s-8-4.7-8-10.5A4.5 4.5 0 0112 7a4.5 4.5 0 018 2.5C20 15.3 12 20 12 20z"/><path d="M6 12h3l1.5-2.5 2 5L14 12h4"/>',
  costos: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  reportes: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
  comprobantes: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 14l2 2 4-4"/>',
  configuracion: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  buscar: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  mas: '<path d="M12 5v14M5 12h14"/>', salir: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>', alerta: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', usuario: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>', bajar: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>'
};
const ico = (n, c = '') => `<svg class="ico ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONOS[n] || ''}</svg>`;
const NAV = [
  { g: 'General', items: [['dashboard', 'Panel principal']] },
  { g: 'Operaciones', items: [['inventario', 'Inventario'], ['compras', 'Compras'], ['ventas', 'Ventas'], ['crianza', 'Crianza y sanidad']] },
  { g: 'Dinero', items: [['caja', 'Caja y recaudación'], ['cobrar', 'Cuentas por cobrar'], ['pagar', 'Cuentas por pagar'], ['gastos', 'Gastos operativos'], ['costos', 'Costos y rentabilidad']] },
  { g: 'Directorio', items: [['clientes', 'Clientes'], ['proveedores', 'Proveedores']] },
  { g: 'Información', items: [['reportes', 'Reportes'], ['comprobantes', 'Comprobantes'], ['configuracion', 'Configuración']] }
];
const TITULOS = {}; NAV.forEach(g => g.items.forEach(([k, t]) => TITULOS[k] = t));

/* ---------- avisos y ventanas ---------- */
function toast(msg, tipo = 'ok') {
  const r = $('#toasts'); if (!r) return; const d = document.createElement('div'); d.className = 'toast ' + tipo; d.setAttribute('role', 'status'); d.innerHTML = ico(tipo === 'ok' ? 'ok' : 'alerta') + '<span>' + esc(msg) + '</span>';
  r.appendChild(d); setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 300); }, tipo === 'ok' ? 3200 : 5500);
}
let _modal = null;
function modal(titulo, cuerpo, o = {}) {
  cerrarModal(); const prev = document.activeElement;
  const root = $('#modal-root'); const w = document.createElement('div'); w.className = 'ovl';
  w.innerHTML = `<div class="dlg ${o.ancho || ''}" role="dialog" aria-modal="true" aria-labelledby="mtit"><header><h2 id="mtit">${esc(titulo)}</h2><button type="button" class="ib" data-act="cerrar" aria-label="Cerrar">${ico('x')}</button></header>
  <form id="mform" novalidate><div class="dbody">${cuerpo}</div><div class="merr" id="merr" role="alert" hidden></div>
  <footer>${o.pie || ''}${o.sinOk ? '' : `<button type="button" class="btn ghost" data-act="cerrar">${o.cancelar || 'Cancelar'}</button><button type="submit" class="btn ${o.peligro ? 'danger' : 'primary'}" id="mok">${esc(o.ok || 'Guardar')}</button>`}${o.sinOk ? `<button type="button" class="btn primary" data-act="cerrar">Cerrar</button>` : ''}</footer></form></div>`;
  root.appendChild(w); document.body.classList.add('nomove');
  const form = $('#mform', w); let busy = false;
  _modal = { w, prev, onClose: o.onClose };
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); if (busy || !o.onOk) return; busy = true; const b = $('#mok', w); if (b) b.disabled = true; const er = $('#merr', w); er.hidden = true;
    try {
      const r = await o.onOk(new FormData(form), form);
      if (r === false) return;
      const luego = r && r.luego; const msg = typeof r === 'string' ? r : (r && r.msg);
      cerrarModal(); if (msg) toast(msg); renderVista(); if (luego) luego();
    } catch (e) {
      if (e instanceof UserError) { er.textContent = e.message; er.hidden = false; er.scrollIntoView({ block: 'nearest' }); }
      else { console.error(e); er.textContent = 'Ocurrió un error inesperado. No se guardaron cambios. Intenta de nuevo o recarga la página.'; er.hidden = false; }
    } finally { busy = false; if (b) b.disabled = false; }
  });
  if (o.onMount) o.onMount(w, form);
  const f = $('input:not([type=hidden]):not([disabled]), select, textarea', w.querySelector('.dbody')); (o.foco === false ? $('.dlg', w) : (f || $('.dlg', w))).focus?.();
}
function cerrarModal() {
  if (!_modal) return; const m = _modal; _modal = null; m.w.remove(); document.body.classList.remove('nomove');
  if (m.onClose) m.onClose(); if (m.prev && m.prev.focus && document.body.contains(m.prev)) m.prev.focus();
}
function confirmar(titulo, texto, onYes, o = {}) {
  const palabra = o.escribir ? String(o.escribir) : '';
  const cuerpo = `<p class="conf">${texto}</p>` + (palabra ? `<label class="fld"><span>Para confirmar, escribe <b>${esc(palabra)}</b></span><input name="conf" id="f_conf" autocomplete="off" autocapitalize="characters" required></label>` : '') + (o.motivo ? `<label class="fld"><span>Motivo (obligatorio)</span><textarea name="motivo" id="f_motivo" rows="2" required placeholder="${esc(o.ph || 'Explica por qué se realiza esta operación')}"></textarea></label>` : '');
  modal(titulo, cuerpo, { ancho: 'sm', ok: o.ok || 'Confirmar', peligro: o.peligro !== false, onOk: fd => { if (palabra && String(fd.get('conf') || '').trim().toUpperCase() !== palabra.toUpperCase()) throw new UserError('Escribe la palabra ' + palabra + ' para confirmar.'); return onYes(fd.get('motivo') || ''); } });
}

/* ---------- componentes de formulario ---------- */
const fld = (label, inner, o = {}) => `<label class="fld ${o.cls || ''}"><span>${label}${o.req ? ' <b class="req" aria-hidden="true">*</b>' : ''}</span>${inner}${o.hint ? `<small>${o.hint}</small>` : ''}</label>`;
const inp = (name, val = '', attrs = '') => `<input name="${name}" id="f_${name}" value="${esc(val)}" ${attrs}>`;
const txt = (name, val = '', rows = 2, attrs = '') => `<textarea name="${name}" id="f_${name}" rows="${rows}" ${attrs}>${esc(val)}</textarea>`;
const opt = (o, val) => (Array.isArray(o) ? o : [o, o]).length && `<option value="${esc(Array.isArray(o) ? o[0] : o)}" ${String(Array.isArray(o) ? o[0] : o) === String(val) ? 'selected' : ''}>${esc(Array.isArray(o) ? o[1] : o)}</option>`;
const sel = (name, opts, val = '', attrs = '', vacio = null) => `<select name="${name}" id="f_${name}" ${attrs}>${vacio !== null ? `<option value="">${esc(vacio)}</option>` : ''}${opts.map(o => opt(o, val)).join('')}</select>`;
const money = (name, val = '', attrs = '') => inp(name, val, `type="number" step="0.01" min="0" inputmode="decimal" ${attrs}`);
const fecha = (name, val = hoy(), attrs = '') => inp(name, val, `type="date" ${attrs}`);
const OPT_ESP = () => S.config.especies.map(e => [e.id, e.nombre]);
const OPT_MET = () => MET.map(m => [m, metLabel(m)]);
const OPT_CLI = (soloAct = true) => S.clientes.filter(c => !soloAct || c.estado === 'activo').map(c => [c.id, c.nombre + (c.doc ? ' · ' + c.doc : '')]);
const OPT_PRV = () => S.proveedores.filter(c => c.estado === 'activo').map(c => [c.id, c.nombre]);
const fv = (fd, k) => String(fd.get(k) ?? '').trim();

function pagoCampos(pref, conMixto = true) {
  const ops = OPT_MET().concat(conMixto ? [['mixto', 'Pago mixto']] : []);
  return `<div class="pago" data-pago="${pref}">${fld('Método de pago', sel(pref + '_metodo', ops, 'efectivo'))}
  <div class="mix" hidden>${MET.map(m => fld(metLabel(m), money(pref + '_mx_' + m, '', 'data-mix'), { cls: 'sm' })).join('')}<small class="mixsum"></small></div></div>`;
}
function leerPago(fd, pref) {
  const metodo = fv(fd, pref + '_metodo'); if (metodo !== 'mixto') return { metodo };
  const desglose = {}; MET.forEach(m => desglose[m] = num(fd.get(pref + '_mx_' + m))); return { metodo, desglose };
}
function montarPago(root, getMonto) {
  $$('.pago', root).forEach(p => {
    const s = $('select', p), mix = $('.mix', p), out = $('.mixsum', p);
    const upd = () => { mix.hidden = s.value !== 'mixto'; if (!mix.hidden) { const t = r2(sum($$('[data-mix]', p), i => num(i.value))); const m = getMonto ? getMonto() : 0; out.textContent = 'Suma ' + fm(t) + (m ? ' de ' + fm(m) : ''); out.className = 'mixsum ' + (Math.abs(t - m) < 0.006 ? 'okc' : 'badc'); } };
    p.addEventListener('input', upd); p.addEventListener('change', upd); upd(); p._upd = upd;
  });
}

/* ---------- tablas ---------- */
function tabla(id, cols, rows, o = {}) {
  if (!rows.length) return `<div class="vacio">${ico(o.icono || 'buscar')}<p>${o.vacio || 'No hay registros que coincidan.'}</p></div>`;
  const per = o.per || 12, pages = Math.ceil(rows.length / per), p = Math.min(ui.pg[id] || 1, pages), ini = (p - 1) * per;
  const hd = cols.map(c => `<th scope="col" class="${c.cls || ''}">${c.t}</th>`).join('');
  const bd = rows.slice(ini, ini + per).map(r => `<tr ${o.fila ? o.fila(r) : ''}>${cols.map(c => `<td data-l="${esc(c.t)}" class="${c.cls || ''}">${c.f(r)}</td>`).join('')}</tr>`).join('');
  const foot = o.tot ? `<tfoot><tr>${o.tot.map((x, i) => `<td class="${cols[i].cls || ''}">${x ?? ''}</td>`).join('')}</tr></tfoot>` : '';
  const pg = pages > 1 ? `<nav class="pager" aria-label="Paginación"><span>${ini + 1}–${Math.min(ini + per, rows.length)} de ${rows.length}</span><button class="btn sm ghost" data-act="pg" data-id="${id}" data-p="${p - 1}" ${p <= 1 ? 'disabled' : ''}>Anterior</button><b>${p} / ${pages}</b><button class="btn sm ghost" data-act="pg" data-id="${id}" data-p="${p + 1}" ${p >= pages ? 'disabled' : ''}>Siguiente</button></nav>` : '';
  return `<div class="tw"><table class="${o.cls || ''}"><thead><tr>${hd}</tr></thead><tbody>${bd}</tbody>${foot}</table></div>${pg}`;
}
const pill = (t, k) => `<span class="pill ${k || ''}">${esc(t)}</span>`;
const ESTADO_PILL = { pagada: 'ok', parcial: 'warn', pendiente: 'info', vencida: 'bad', anulada: 'mute', anulado: 'mute', activa: 'ok', disponible: 'ok', reservado: 'info', vendido: 'mute', 'en tratamiento': 'warn', fallecido: 'bad', 'dado de baja': 'mute', abierta: 'ok', cerrada: 'mute', activo: 'ok', inactivo: 'mute' };
const estPill = e => pill(e === 'parcial' ? 'Parcialmente pagada' : e.charAt(0).toUpperCase() + e.slice(1), ESTADO_PILL[e]);
const dato = (k, v) => `<div class="dato"><span>${k}</span><b>${v}</b></div>`;
const btn = (t, act, attrs = '', cls = '') => `<button type="button" class="btn ${cls}" data-act="${act}" ${attrs}>${t}</button>`;

/* ---------- filtros ---------- */
function filtro(mod, key, label, tipo, opts) {
  const v = FL(mod)[key] ?? ''; const id = `flt_${mod}_${key}`;
  const campo = tipo === 'sel' ? `<select id="${id}" data-fm="${mod}" data-fk="${key}"><option value="">Todos</option>${opts.map(o => opt(o, v)).join('')}</select>`
    : `<input id="${id}" data-fm="${mod}" data-fk="${key}" type="${tipo === 'fecha' ? 'date' : 'search'}" value="${esc(v)}" ${tipo === 'q' ? 'placeholder="Buscar…" autocomplete="off"' : ''}>`;
  return `<label class="fld flt"><span>${label}</span>${campo}</label>`;
}
const F_RANGO = m => filtro(m, 'desde', 'Desde', 'fecha') + filtro(m, 'hasta', 'Hasta', 'fecha');
function limpiaFiltros(m) { ui.f[m] = {}; ui.pg = {}; renderVista(); }
ACT.limpiar = el => limpiaFiltros(el.dataset.m);
ACT.pg = el => { ui.pg[el.dataset.id] = +el.dataset.p; refrescaRes(); };

/* ---------- gráficos ---------- */
function niceMax(v) { if (v <= 0) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; }
function niceStep(rango, n) { const x = rango / n, e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; }
const fK = v => { const a = Math.abs(v); return (v < 0 ? '−' : '') + (a >= 1e6 ? r2(a / 1e6) + ' M' : a >= 1e3 ? r2(a / 1e3) + ' k' : String(Math.round(a))); };
function chartBarras(labels, series, o = {}) {
  const W = 560, H = o.h || 210, ml = 44, mr = 6, mt = 10, mb = 24; const all = series.flatMap(s => s.vals);
  const hi = Math.max(0, ...all), lo = Math.min(0, ...all); const st = niceStep(Math.max(hi - lo, 1), 4);
  const top = Math.max(Math.ceil(hi / st) * st, st), mn = Math.floor(lo / st) * st, rng = top - mn; const y = v => mt + (top - v) / rng * (H - mt - mb);
  const n = labels.length, gw = (W - ml - mr) / n, bw = Math.min(26, gw * .72 / series.length);
  let g = ''; for (let v = mn; v <= top + st / 2; v += st) { g += `<line class="gl" x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${ml - 6}" y="${y(v) + 3.5}" text-anchor="end">${fK(v)}</text>`; }
  let b = ''; labels.forEach((lb, i) => {
    const cx = ml + gw * i + gw / 2; const w0 = bw * series.length;
    series.forEach((s, j) => { const v = s.vals[i], x = cx - w0 / 2 + bw * j, y0 = y(0), y1 = y(v); b += `<rect class="${s.cls}" x="${x.toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${Math.max(Math.abs(y0 - y1), v ? 1 : 0).toFixed(1)}" rx="2"><title>${esc(lb + ' · ' + s.name + ': ' + fm(v))}</title></rect>`; });
    b += `<text class="ax" x="${cx}" y="${H - 7}" text-anchor="middle">${esc(lb)}</text>`;
  });
  const leg = series.length > 1 ? `<div class="leg">${series.map(s => `<span><i class="${s.cls}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
  return `${leg}<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.aria || 'Gráfico')}">${g}<line class="gl0" x1="${ml}" x2="${W - mr}" y1="${y(0)}" y2="${y(0)}"/>${b}</svg>`;
}
function barrasH(items, o = {}) {
  const mx = Math.max(1, ...items.map(i => i.v));
  return `<div class="bh">${items.map(i => `<div class="bhr"><span class="bhl">${esc(i.l)}</span><div class="bht"><i class="${i.cls || 's1'}" style="width:${(i.v / mx * 100).toFixed(1)}%"></i></div><b>${i.txt}</b></div>`).join('')}</div>`;
}

/* ---------- estructura general ---------- */
const COLORES_ESP = ['s1', 's2', 's3', 's4', 's5'];
function marca() { return `<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="var(--primary)"/><path d="M16 25V14M16 17c0-4 2.6-6.5 7-6.5 0 4-2.6 6.5-7 6.5zM16 20c0-3-2-5-5.5-5 0 3 2 5 5.5 5z" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`; }
function logoNegocio() { return S.config.logo ? `<img class="logo" src="${esc(S.config.logo)}" alt="Logotipo">` : marca(); }
function renderApp() {
  const app = $('#app'); if (!S) return;
  if (!usuarioActual()) { app.innerHTML = vistaLogin(); montarLogin(); return; }
  if (!accesoModulo(ui.ruta)) ui.ruta = 'dashboard';
  const u = usuarioActual();
  const nav = NAV.map(g => { const it = g.items.filter(([k]) => accesoModulo(k)); return it.length ? `<div class="ng"><h3>${g.g}</h3>${it.map(([k, t]) => `<a href="#${k}" class="ni ${ui.ruta === k ? 'on' : ''}" data-act="ir" data-r="${k}" ${ui.ruta === k ? 'aria-current="page"' : ''}>${ico(k)}<span>${t}</span></a>`).join('')}</div>` : ''; }).join('');
  app.innerHTML = `<div class="shell ${ui.nav ? 'navopen' : ''}"><div class="scrim" data-act="nav"></div>
  <aside class="side" id="side" aria-label="Menú principal"><div class="brand">${logoNegocio()}<div><b>${esc(S.config.negocio)}</b><small>Gestión ganadera</small></div></div><nav>${nav}</nav>
  <div class="sfoot"><div class="modo ${MODE}"><span id="conx">${MODE === 'demo' ? 'Servidor · demostración' : 'Servidor conectado'}</span></div><a class="btn ghost sm" href="/catalogo" target="_blank" rel="noopener" style="margin-top:8px;width:100%">Catálogo para clientes</a></div></aside>
  <div class="main"><header class="top"><button class="ib menub" data-act="nav" aria-label="Abrir menú">${ico('menu')}</button>
  <div class="bus"><label class="sr" for="busq">Buscar en el sistema</label>${ico('buscar')}<input id="busq" type="search" placeholder="Buscar animal, cliente, venta…" autocomplete="off"><div class="bres" id="bres" hidden></div></div>
  <div class="usr"><button class="ub" data-act="usermenu" aria-haspopup="true" aria-expanded="false" id="ubtn"><span class="av">${esc(u.nombre.trim().charAt(0).toUpperCase())}</span><span class="un"><b>${esc(u.nombre)}</b><small>${ROLES[u.rol]}</small></span></button>
  <div class="umenu" id="umenu" hidden><button data-act="clave">Cambiar contraseña</button><button data-act="salir">Cerrar sesión</button></div></div></header>
  ${_storage.ok ? '' : '<div class="aviso warn">Este navegador no permite guardar datos. Lo que registres se perderá al cerrar o actualizar la página.</div>'}
  ${MODE === 'demo' ? '<div class="aviso">Estás viendo <b>datos de demostración</b> con precios ficticios. Este servidor se inició en modo de demostración.</div>' : ''}
  <main id="view" tabindex="-1"></main></div></div>`;
  renderVista(); resetInactividad();
}
function renderVista() {
  if (!usuarioActual()) { renderApp(); return; }
  const v = $('#view'); if (!v) { renderApp(); return; }
  const V = VIEWS[ui.ruta]; if (!V) { v.innerHTML = '<p>Sección no disponible.</p>'; return; }
  const sy = window.scrollY; v.innerHTML = `<div class="ph"><h1>${TITULOS[ui.ruta]}</h1><div class="pa">${V.acciones ? V.acciones() : ''}</div></div>` + V.render(); window.scrollTo(0, sy);
  document.title = TITULOS[ui.ruta] + ' · ' + S.config.negocio;
}
function refrescaRes() { const r = $('#res'); const V = VIEWS[ui.ruta]; if (r && V && V.res) { r.innerHTML = V.res(); } else renderVista(); }
function irA(r) {
  if (!accesoModulo(r)) { toast('No tienes permiso para entrar a esa sección.', 'err'); return; }
  ui.ruta = r; ui.nav = false; ui.pg = {}; try { history.replaceState(null, '', '#' + r); } catch (e) { location.hash = r; } renderApp(); window.scrollTo(0, 0); const v = $('#view'); if (v) v.focus({ preventScroll: true });
}
ACT.ir = (el, ev) => { ev.preventDefault(); irA(el.dataset.r); };
ACT.nav = () => { ui.nav = !ui.nav; $('.shell').classList.toggle('navopen', ui.nav); };
ACT.cerrar = () => cerrarModal();
ACT.usermenu = el => { const m = $('#umenu'); m.hidden = !m.hidden; el.setAttribute('aria-expanded', String(!m.hidden)); };
ACT.salir = () => { logout(); ui.ruta = 'dashboard'; renderApp(); };
ACT.modo = () => {
  const aDemo = MODE !== 'demo'; const base = aDemo ? 'Se mostrarán los datos de demostración. Tus datos reales se conservan aparte.' : 'Se abrirá la base de datos real. Los datos de demostración se conservan aparte.';
  confirmar('Cambiar de base de datos', base + ' Deberás iniciar sesión de nuevo.', async () => { await cambiarModo(aDemo ? 'demo' : 'real'); ui.ruta = 'dashboard'; renderApp(); return { msg: '' }; }, { ok: 'Cambiar', peligro: false });
};
ACT.clave = () => {
  modal('Cambiar contraseña', fld('Contraseña actual', inp('actual', '', 'type="password" autocomplete="current-password" required')) + fld('Nueva contraseña', inp('nueva', '', 'type="password" autocomplete="new-password" minlength="6" required'), { hint: 'Mínimo 6 caracteres.' }) + fld('Repite la nueva contraseña', inp('rep', '', 'type="password" autocomplete="new-password" required')), {
    ancho: 'sm', onOk: async fd => { if (fd.get('nueva') !== fd.get('rep')) throw new UserError('Las contraseñas nuevas no coinciden.'); await cambiarClave(fd.get('actual'), fd.get('nueva')); toast('Contraseña actualizada.'); cerrarModal(); return false; }
  });
};

/* ---------- inicio de sesión ---------- */
function vistaLogin() {
  const demo = MODE === 'demo';
  return `<div class="login"><div class="lcard"><div class="lbrand">${logoNegocio()}<div><h1>${esc(S.config.negocio)}</h1><p>Compra, crianza y venta de animales de granja</p></div></div>
  <form id="lform" novalidate>${fld('Usuario', inp('usuario', demo ? 'admin' : '', 'autocomplete="username" required autocapitalize="none"'))}${fld('Contraseña', inp('pass', demo ? 'demo123' : '', 'type="password" autocomplete="current-password" required'))}
  <div class="merr" id="lerr" role="alert" hidden></div><button class="btn primary lg" type="submit" id="lok">Ingresar</button></form>
  ${demo ? `<div class="ldemo"><b>Datos de demostración.</b> Contraseña de todos los usuarios: <code>demo123</code><div class="chips">${['admin', 'vendedor', 'almacen', 'cajero'].map(u => `<button type="button" class="chip" data-act="uchip" data-u="${u}">${u}</button>`).join('')}</div><small>Administrador, vendedor, encargado de inventario y cajero ven menús distintos.</small></div>` : `<div class="ldemo"><b>Acceso protegido.</b> Ingresa con el usuario que te dio el administrador.</div>`}
  </div></div>`;
}
function montarLogin() {
  const f = $('#lform'); const u = $('#f_usuario'); setTimeout(() => (MODE === 'demo' ? $('#f_pass') : u).focus(), 0);
  f.addEventListener('submit', async ev => {
    ev.preventDefault(); const b = $('#lok'), er = $('#lerr'); if (b.disabled) return; b.disabled = true; er.hidden = true;
    try { await login($('#f_usuario').value, $('#f_pass').value); const u0 = usuarioActual(); ui.ruta = (location.hash || '').slice(1); if (!VIEWS[ui.ruta] || !accesoModulo(ui.ruta)) ui.ruta = 'dashboard'; renderApp(); toast('Bienvenido, ' + u0.nombre + '.'); }
    catch (e) { er.textContent = e instanceof UserError ? e.message : 'No se pudo iniciar sesión.'; er.hidden = false; if (!(e instanceof UserError)) console.error(e); b.disabled = false; }
  });
}
ACT.uchip = el => { $('#f_usuario').value = el.dataset.u; $('#f_pass').value = 'demo123'; $('#f_pass').focus(); };

/* ---------- búsqueda global ---------- */
function montarBusqueda() {
  document.addEventListener('input', ev => {
    if (ev.target.id !== 'busq') return; const r = buscarGlobal(ev.target.value), box = $('#bres');
    box.hidden = !r.length && ev.target.value.trim().length < 2; box.innerHTML = r.length ? r.map((x, i) => `<button type="button" data-act="bres" data-i="${i}"><small>${x.t}</small>${esc(x.txt)}</button>`).join('') : '<p>Sin resultados.</p>'; box._r = r;
  });
}
ACT.bres = el => { const x = $('#bres')._r[+el.dataset.i]; $('#busq').value = ''; $('#bres').hidden = true; FL(x.ruta).q = x.q; irA(x.ruta); };

/* ---------- panel principal ---------- */
const nv = n => n + (n === 1 ? ' venta' : ' ventas');
const PERIODOS = [['hoy', 'Hoy'], ['semana', 'Semana'], ['mes', 'Mes'], ['año', 'Año'], ['todo', 'Todo']];
function kpi(t, v, o = {}) { return `<div class="kpi ${o.cls || ''}"><span>${t}</span><b>${v}</b>${o.sub ? `<small>${o.sub}</small>` : ''}</div>`; }
VIEWS.dashboard = {
  acciones() { return `<div class="seg" role="group" aria-label="Período">${PERIODOS.map(([k, t]) => `<button type="button" class="${ui.per === k ? 'on' : ''}" data-act="per" data-p="${k}" aria-pressed="${ui.per === k}">${t}</button>`).join('')}</div>`; },
  render() {
    const fin = puede('finanzas'), ven = fin || accesoModulo('ventas'); const R = rangoPeriodo(ui.per), c = calc(R.desde, R.hasta), h = hoy();
    const cH = calc(h, h), cS = calc(rangoPeriodo('semana').desde, h), cM = calc(rangoPeriodo('mes').desde, h);
    const st = stockPorEspecie(), tot = sum(Object.values(st), x => x), al = alertas(), caja = cajaAbierta(), sc = caja ? saldosCaja(caja) : null;
    const pt = PERIODOS.find(p => p[0] === ui.per)[1].toLowerCase();
    let h1 = '<section class="kgrid">';
    h1 += kpi('Animales disponibles', fi(tot), { sub: S.config.especies.length + ' tipos de animal', cls: 'k-main' });
    if (ven) h1 += kpi('Ventas de hoy', fm(cH.ventas), { sub: nv(cH.nVentas) }) + kpi('Ventas de la semana', fm(cS.ventas), { sub: nv(cS.nVentas) }) + kpi('Ventas del mes', fm(cM.ventas), { sub: nv(cM.nVentas) });
    if (ven) h1 += kpi('Pendiente de cobro', fm(porCobrar()), { sub: al.cobrarVenc.length ? al.cobrarVenc.length + (al.cobrarVenc.length === 1 ? ' vencida' : ' vencidas') : 'Sin deudas vencidas', cls: al.cobrarVenc.length ? 'warn' : '' });
    if (fin) h1 += kpi('Por pagar a proveedores', fm(porPagar()), { sub: al.pagarVenc.length ? al.pagarVenc.length + (al.pagarVenc.length === 1 ? ' vencida' : ' vencidas') : 'Sin deudas vencidas', cls: al.pagarVenc.length ? 'warn' : '' }) + kpi('Efectivo esperado en caja', sc ? fm(sc.esperado) : 'Caja cerrada', { sub: sc ? caja.numero + ' abierta' : 'Abre la caja para operar' });
    h1 += '</section>';
    let h2 = '';
    if (fin) {
      h2 = `<h2 class="sec">Resultados · ${pt} <small>${R.desde ? fdate(R.desde) + ' al ' + fdate(R.hasta) : 'todo el historial'}</small></h2><section class="kgrid">
      ${kpi('Ventas (ingreso comercial)', fm(c.ventas), { sub: 'Incluye ventas al crédito' })}${kpi('Dinero recaudado', fm(c.recaudado), { sub: 'Solo cobros efectivos · incl. ' + fm(c.abonos) + ' de deudas anteriores' })}
      ${kpi('Compras de animales', fm(c.compras), { sub: fi(c.animalesComprados) + ' animales' })}${kpi('Gastos operativos', fm(c.gastos), { sub: fm(c.gastosAtribuidos) + ' cargados al costo de animales' })}
      ${kpi('Ganancia bruta estimada', fm(c.gananciaBruta), { sub: 'Ventas − costo de lo vendido', cls: c.gananciaBruta < 0 ? 'neg' : 'pos' })}${kpi('Ganancia neta estimada', fm(c.resultado), { sub: 'Margen ' + (c.ventas > 0 ? r2(c.margen).toFixed(1) + ' %' : '—'), cls: c.resultado < 0 ? 'neg' : 'pos' })}
      ${kpi('Animales vendidos', fi(c.animalesVendidos), { sub: c.nVentas + ' ventas' })}${kpi('Animales comprados', fi(c.animalesComprados), { sub: c.nCompras + ' compras' })}</section>`;
    }
    const mm = resumenMensual(6), lab = mm.map(m => m.label);
    const ve = ventasPorEspecie(R.desde, R.hasta);
    const g1 = ven ? `<div class="card"><h3>Ventas por especie <small>${pt}</small></h3>${barrasH(S.config.especies.map((e, i) => ({ l: e.nombre, v: (ve[e.id] || { monto: 0 }).monto, cls: COLORES_ESP[i % 5], txt: fm((ve[e.id] || { monto: 0 }).monto) + ' · ' + fi((ve[e.id] || { unidades: 0 }).unidades) + ' u.' })))}</div>` : '';
    const g2 = fin ? `<div class="card"><h3>Evolución de ingresos <small>últimos 6 meses</small></h3>${chartBarras(lab, [{ name: 'Ventas', vals: mm.map(m => m.ventas), cls: 's1' }, { name: 'Recaudado', vals: mm.map(m => m.recaudado), cls: 's2' }], { aria: 'Ventas y recaudación por mes' })}</div>
      <div class="card"><h3>Compras frente a ventas <small>últimos 6 meses</small></h3>${chartBarras(lab, [{ name: 'Compras', vals: mm.map(m => m.compras), cls: 's3' }, { name: 'Ventas', vals: mm.map(m => m.ventas), cls: 's1' }], { aria: 'Compras y ventas por mes' })}</div>
      <div class="card"><h3>Gastos y ganancia neta <small>últimos 6 meses</small></h3>${chartBarras(lab, [{ name: 'Gastos', vals: mm.map(m => m.gastos), cls: 's4' }, { name: 'Ganancia neta', vals: mm.map(m => m.resultado), cls: 's2' }], { aria: 'Gastos y ganancia neta por mes' })}</div>` : '';
    const stk = `<div class="card"><h3>Animales por especie</h3>${S.config.especies.map((e, i) => { const q = stockVendible(e.id), bajo = q <= e.stockMin; return `<div class="srow"><i class="dot ${COLORES_ESP[i % 5]}"></i><span>${esc(e.nombre)}</span><b>${fi(st[e.id] || 0)}</b>${bajo ? pill('Stock bajo', 'warn') : ''}</div>`; }).join('')}<p class="mut sm">Stock bajo: ${S.config.especies.map(e => e.nombre.split(' ')[0] + ' ≤ ' + e.stockMin).join(' · ')} disponibles para venta.</p></div>`;
    const flujo = fin ? `<div class="card"><h3>Flujo de caja</h3><div class="tw"><table class="mini"><thead><tr><th></th><th class="r">Ingresos</th><th class="r">Egresos</th><th class="r">Neto</th></tr></thead><tbody>
      ${[['Hoy', cH], ['Este mes', cM]].map(([t, x]) => `<tr><td>${t}</td><td class="r">${fm(x.ingresosCaja)}</td><td class="r">${fm(x.egresosCaja)}</td><td class="r ${x.flujo < 0 ? 'neg' : 'pos'}"><b>${fm(x.flujo)}</b></td></tr>`).join('')}</tbody></table></div><p class="mut sm">Incluye efectivo, transferencias y billeteras digitales (se separan en Caja).</p></div>` : '';
    const L = [];
    if (fin && al.cajaCerrada) L.push(['warn', 'La caja está cerrada. Ábrela para registrar cobros y pagos.', 'caja']);
    al.stockBajo.forEach(x => L.push(['warn', `Stock bajo de ${x.especie}: quedan ${x.cant} (mínimo ${x.min}).`, 'inventario']));
    if (fin || accesoModulo('cobrar')) { if (al.cobrarVenc.length) L.push(['bad', `${al.cobrarVenc.length} ${al.cobrarVenc.length === 1 ? 'venta con cobro vencido' : 'ventas con cobro vencido'} por ${fm(sum(al.cobrarVenc, saldoVenta))}.`, 'cobrar']); if (al.cobrarProx.length) L.push(['info', `${al.cobrarProx.length} cobros vencen en los próximos ${S.config.diasAlerta} días.`, 'cobrar']); }
    if (fin) { if (al.pagarVenc.length) L.push(['bad', `${al.pagarVenc.length} ${al.pagarVenc.length === 1 ? 'compra con pago vencido' : 'compras con pago vencido'} por ${fm(sum(al.pagarVenc, saldoCompra))}.`, 'pagar']); if (al.pagarProx.length) L.push(['info', `${al.pagarProx.length} pagos a proveedores vencen en los próximos ${S.config.diasAlerta} días.`, 'pagar']); }
    if (accesoModulo('crianza')) {
      const venc = al.sanitarias.filter(e => e.proxFecha < h).length; if (al.sanitarias.length) L.push([venc ? 'bad' : 'info', `${al.sanitarias.length} controles sanitarios próximos o vencidos${venc ? ' (' + venc + ' ya vencidos)' : ''}.`, 'crianza']);
      if (al.sinControl.length) L.push(['mute', `${al.sinControl.length} registros sin control sanitario hace ${S.config.diasControl} días o más. Es un recordatorio de revisión, no un diagnóstico.`, 'crianza']);
    }
    const alh = `<div class="card"><h3>Alertas</h3>${L.length ? `<ul class="alist">${L.map(([k, t, r]) => `<li class="${k}">${ico(k === 'info' || k === 'mute' ? 'ok' : 'alerta')}<span>${esc(t)}</span><a href="#${r}" data-act="ir" data-r="${r}">Ver</a></li>`).join('')}</ul>` : '<p class="mut">Todo en orden. No hay alertas.</p>'}</div>`;
    let integ = '';
    if (rol() === 'admin') { const ch = integridad(), mal = ch.filter(x => !x.ok); integ = `<div class="card"><h3>Verificación de cifras</h3><p class="${mal.length ? 'badc' : 'okc'}">${ico(mal.length ? 'alerta' : 'ok')} ${mal.length ? mal.length + ' controles no cuadran' : 'Inventario, caja, deudas y reportes cuadran entre sí'}</p><button class="btn ghost sm" data-act="integ">Ver los ${ch.length} controles</button></div>`; }
    return h1 + h2 + `<div class="dgrid">${g1}${g2}${stk}${alh}${flujo}${integ}</div>`;
  }
};
ACT.per = el => { ui.per = el.dataset.p; renderVista(); };
ACT.integ = () => { const ch = integridad(); modal('Verificación de cifras', `<ul class="chk">${ch.map(x => `<li class="${x.ok ? 'ok' : 'bad'}">${ico(x.ok ? 'ok' : 'alerta')}<div><b>${esc(x.nombre)}</b><small>${esc(x.detalle)}</small></div></li>`).join('')}</ul>`, { sinOk: true, ancho: 'md' }); };

/* ---------- eventos globales ---------- */
let _tInact = null;
function resetInactividad() { clearTimeout(_tInact); if (!usuarioActual()) return; _tInact = setTimeout(() => { if (usuarioActual()) { logout(); cerrarModal(); renderApp(); toast('Sesión cerrada por inactividad.', 'err'); } }, S.config.sesionMin * 60000); }
function iniciarEventos() {
  document.addEventListener('click', ev => {
    const um = $('#umenu'); if (um && !um.hidden && !ev.target.closest('.usr')) um.hidden = true;
    const br = $('#bres'); if (br && !br.hidden && !ev.target.closest('.bus')) br.hidden = true;
    const el = ev.target.closest('[data-act]'); if (!el) return; const f = ACT[el.dataset.act]; if (!f) return;
    if (el.tagName === 'BUTTON' && el.type !== 'submit') ev.preventDefault();
    try { const r = f(el, ev); if (r && r.catch) r.catch(manejaError); } catch (e) { manejaError(e); }
  });
  document.addEventListener('input', ev => {
    const t = ev.target; resetInactividad();
    if (t.dataset && t.dataset.fm) { FL(t.dataset.fm)[t.dataset.fk] = t.value; ui.pg = {}; refrescaRes(); const n = $('#' + t.id); if (n && t.type === 'search') { n.focus(); try { n.setSelectionRange(t.value.length, t.value.length); } catch (e) { } } }
  });
  document.addEventListener('keydown', ev => {
    resetInactividad();
    if (ev.key === 'Escape') { if (_modal) cerrarModal(); else { const um = $('#umenu'); if (um) um.hidden = true; if (ui.nav) ACT.nav(); } }
    if (ev.key === 'Tab' && _modal) { const f = $$('button:not([disabled]),input:not([disabled]),select,textarea,a[href]', _modal.w).filter(x => x.offsetParent !== null); if (!f.length) return; const a = f[0], z = f[f.length - 1]; if (ev.shiftKey && document.activeElement === a) { ev.preventDefault(); z.focus(); } else if (!ev.shiftKey && document.activeElement === z) { ev.preventDefault(); a.focus(); } }
  });
  document.addEventListener('mousedown', e => { if (e.target.classList && e.target.classList.contains('ovl')) cerrarModal(); });
  window.addEventListener('hashchange', () => { const r = (location.hash || '').slice(1); if (usuarioActual() && VIEWS[r] && r !== ui.ruta) irA(r); });
  montarBusqueda();
}
function manejaError(e) { if (e instanceof UserError) toast(e.message, 'err'); else { console.error(e); toast('Ocurrió un error inesperado. Intenta de nuevo.', 'err'); } }

'use strict';
/* =====================================================================
   Interfaz · inventario, compras, ventas, clientes, proveedores
   ===================================================================== */
const q_ = (v, ...campos) => { const q = String(v || '').trim().toLowerCase(); return !q || campos.some(c => String(c || '').toLowerCase().includes(q)); };
const resumenLineas = v => v.lineas.map(l => l.cantidad + ' ' + (espNombre(l.especie).split(' ')[0]).toLowerCase()).join(', ');
const nombreLote = l => l.codigo + ' · ' + espNombre(l.especie) + (l.raza ? ' ' + l.raza : '');
const exp = (rep, nom) => `<button type="button" class="btn ghost sm" data-act="exportar" data-r="${rep}" data-n="${nom}">${ico('bajar')}Exportar CSV</button>`;
const hintUbic = () => `<datalist id="dl_ubic">${S.config.ubicaciones.map(u => `<option value="${esc(u)}">`).join('')}</datalist>`;

/* ================= INVENTARIO ================= */
function filtrarLotes() {
  const f = FL('inventario');
  return S.lotes.filter(l => l.estado !== 'anulado' && (!f.especie || l.especie === f.especie) && (!f.estado || l.estado === f.estado) && (!f.proveedor || l.proveedorId === f.proveedor) && enR(l.fechaIngreso, f.desde, f.hasta)
    && (!f.tipo || (f.tipo === 'ind' ? l.individual : !l.individual)) && (f.conStock !== '1' || l.cantDisp > 0)
    && q_(f.q, l.codigo, l.raza, l.ubicacion, espNombre(l.especie), provNombre(l.proveedorId), l.procedencia)).sort((a, b) => b.creado.localeCompare(a.creado) || b.codigo.localeCompare(a.codigo));
}
VIEWS.inventario = {
  acciones() { return (puede('crianza.crear') ? btn(ico('mas') + 'Ingreso al inventario', 'ingreso', '', 'primary') : '') + exp('inventario', 'inventario'); },
  render() {
    const tab = ui.sel.invTab || 'animales', f = FL('inventario');
    const st = stockPorEspecie();
    const resumen = `<section class="kgrid sm">${S.config.especies.map((e, i) => kpi(e.nombre, fi(st[e.id] || 0), { sub: fi(stockVendible(e.id)) + ' disponibles para venta' })).join('')}${kpi('Valor del inventario', fm(valorInventario()), { sub: 'A costo acumulado' })}</section>`;
    const filtros = `<div class="filtros">${filtro('inventario', 'q', 'Buscar', 'q')}${filtro('inventario', 'especie', 'Especie', 'sel', OPT_ESP())}${filtro('inventario', 'estado', 'Estado', 'sel', ['disponible', 'reservado', 'vendido', 'en tratamiento', 'fallecido', 'dado de baja'])}${filtro('inventario', 'proveedor', 'Proveedor', 'sel', S.proveedores.map(p => [p.id, p.nombre]))}${filtro('inventario', 'tipo', 'Tipo de registro', 'sel', [['ind', 'Individual'], ['lote', 'Por lote']])}${F_RANGO('inventario')}<label class="fld flt chk"><input type="checkbox" id="flt_inv_stock" data-act="soloStock" ${f.conStock === '1' ? 'checked' : ''}><span>Solo con existencias</span></label>${btn('Limpiar', 'limpiar', 'data-m="inventario"', 'ghost sm')}</div>`;
    return resumen + `<div class="tabs" role="tablist">${[['animales', 'Animales y lotes'], ['mov', 'Movimientos de inventario']].map(([k, t]) => `<button role="tab" class="${tab === k ? 'on' : ''}" aria-selected="${tab === k}" data-act="invTab" data-t="${k}">${t}</button>`).join('')}</div>` + filtros + `<div id="res">${this.res()}</div>`;
  },
  res() {
    if ((ui.sel.invTab || 'animales') === 'mov') {
      const f = FL('inventario'); const rows = S.movInv.filter(m => enR(m.fecha, f.desde, f.hasta) && (!f.especie || m.especie === f.especie) && q_(f.q, m.codigo, m.motivo, m.ref, m.usuario)).sort((a, b) => b.ts.localeCompare(a.ts));
      return tabla('invmov', [{ t: 'Fecha y hora', f: m => fts(m.ts) }, { t: 'Código', f: m => esc(m.codigo) }, { t: 'Especie', f: m => esc(espNombre(m.especie)) }, { t: 'Tipo', f: m => pill(m.tipo === 'entrada' ? 'Entrada' : 'Salida', m.tipo === 'entrada' ? 'ok' : 'warn') }, { t: 'Motivo', f: m => esc(m.motivo) }, { t: 'Cantidad', cls: 'r', f: m => (m.tipo === 'entrada' ? '+' : '−') + fi(m.cantidad) }, { t: 'Documento', f: m => esc(m.ref) }, { t: 'Usuario', f: m => esc(m.usuario) }], rows, { per: 15 });
    }
    const rows = filtrarLotes();
    return tabla('inv', [
      { t: 'Código', f: l => `<b>${esc(l.codigo)}</b>${l.individual ? '' : ' <small class="mut">lote</small>'}` }, { t: 'Especie y raza', f: l => esc(espNombre(l.especie)) + `<small class="sub">${esc(l.raza || '—')}</small>` }, { t: 'Sexo', f: l => esc(l.sexo) },
      { t: 'Existencias', cls: 'r', f: l => `<b>${fi(l.cantDisp)}</b><small class="sub">de ${fi(l.cantInicial)}</small>` }, { t: 'Peso (kg)', cls: 'r', f: l => l.pesoKg ? fi(l.pesoKg) : '—' },
      { t: 'Costo unit.', cls: 'r', f: l => l.cantDisp ? fm(l.valor / l.cantDisp) : '—' }, { t: 'Valor', cls: 'r', f: l => fm(l.valor) }, { t: 'Estado', f: l => estPill(l.estado) }, { t: 'Ubicación', f: l => esc(l.ubicacion || '—') }, { t: 'Ingreso', f: l => fdate(l.fechaIngreso) }
    ], rows, { fila: l => `class="click" data-act="lote" data-id="${l.id}" tabindex="0"`, per: 12, vacio: 'No hay animales que coincidan con los filtros.' });
  }
};
ACT.invTab = el => { ui.sel.invTab = el.dataset.t; ui.pg = {}; renderVista(); };
ACT.soloStock = el => { FL('inventario').conStock = el.checked ? '1' : ''; ui.pg = {}; refrescaRes(); };
ACT.exportar = el => exportarReporte(el.dataset.r, el.dataset.n);

ACT.lote = el => {
  const l = L(el.dataset.id); if (!l) return; const edit = puede('inv.editar') && l.cantDisp > 0;
  const kx = S.movInv.filter(m => m.loteId === l.id).sort((a, b) => a.ts.localeCompare(b.ts)); const ev = S.eventos.filter(e => e.loteId === l.id).sort((a, b) => b.ts.localeCompare(a.ts));
  const tot = r2(l.costos.adq + l.costos.transp + sum(l.costos.extras, x => x.monto));
  const info = `<div class="datos">${dato('Especie', esc(espNombre(l.especie)))}${dato('Proveedor', esc(provNombre(l.proveedorId)))}${dato('Procedencia', esc(l.procedencia || '—'))}${dato('Ingreso', fdate(l.fechaIngreso) + ' · ' + (l.origen === 'compra' ? 'compra' : l.origen === 'nacimiento' ? 'nacimiento' : 'inventario inicial'))}${dato('Existencias', fi(l.cantDisp) + ' de ' + fi(l.cantInicial))}${dato('Vendidos / fallecidos / bajas', fi(l.vendidos) + ' / ' + fi(l.muertos) + ' / ' + fi(l.bajas))}</div>
  <h3 class="sub3">Costos acumulados</h3><div class="datos">${dato('Adquisición', fm(l.costos.adq))}${dato('Transporte y recepción', fm(l.costos.transp))}${dato('Gastos atribuidos', fm(sum(l.costos.extras, x => x.monto)))}${dato('Costo total', fm(tot))}${dato('Aún en inventario', fm(l.valor))}</div>`;
  const form = edit ? `<h3 class="sub3">Datos del registro</h3><div class="g2">${fld('Raza', inp('raza', l.raza, 'list="dl_raza"') + `<datalist id="dl_raza">${(espDe(l.especie).razas || []).map(r => `<option value="${esc(r)}">`).join('')}</datalist>`)}${fld('Sexo', sel('sexo', ['macho', 'hembra', 'mixto'], l.sexo))}
  ${fld('Estado', sel('estado', ['disponible', 'reservado', 'en tratamiento'], l.estado))}${fld('Ubicación en la granja', inp('ubicacion', l.ubicacion, 'list="dl_ubic"') + hintUbic())}${fld('Peso actual (kg)', money('pesoKg', l.pesoKg || ''))}${fld('Precio de referencia de venta (S/)', money('precioRef', l.precioRef || ''), { hint: 'Solo orientativo; se edita al vender.' })}${fld('Edad aproximada', inp('edad', l.edad, 'placeholder="Ej.: 8 meses"'))}</div>
  ${fld('Información sanitaria y vacunaciones', txt('sanidad', l.sanidad, 2))}${fld('Observaciones', txt('obs', l.obs, 2))}
  <div class="foto">${l.foto ? `<img src="${esc(l.foto)}" alt="Fotografía de ${esc(l.codigo)}">` : ''}${fld('Fotografía (opcional)', `<input type="file" accept="image/*" id="f_fotoarch">`)}<input type="hidden" name="foto" id="f_foto" value="${esc(l.foto || '')}">${l.foto ? '<label class="chk"><input type="checkbox" name="quitaFoto" value="1"> Quitar fotografía</label>' : ''}</div>`
    : `<div class="datos">${dato('Estado', estPill(l.estado))}${dato('Ubicación', esc(l.ubicacion || '—'))}${dato('Sexo', esc(l.sexo))}${dato('Raza', esc(l.raza || '—'))}${dato('Peso (kg)', l.pesoKg ? fi(l.pesoKg) : '—')}${dato('Edad', esc(l.edad || '—'))}</div><p class="sm"><b>Sanidad:</b> ${esc(l.sanidad || 'Sin registros')}</p><p class="sm"><b>Observaciones:</b> ${esc(l.obs || '—')}</p>${l.foto ? `<img class="fotoimg" src="${esc(l.foto)}" alt="Fotografía de ${esc(l.codigo)}">` : ''}`;
  const hist = `<h3 class="sub3">Historial de movimientos</h3>${kx.length ? `<ul class="hist">${kx.map(m => `<li><span>${fts(m.ts)}</span><b>${m.tipo === 'entrada' ? '+' : '−'}${m.cantidad}</b><span>${esc(m.motivo)}${m.ref ? ' · ' + esc(m.ref) : ''}</span></li>`).join('')}</ul>` : '<p class="mut">Sin movimientos.</p>'}
  ${ev.length ? `<h3 class="sub3">Eventos de crianza</h3><ul class="hist">${ev.slice(0, 8).map(e => `<li><span>${fdate(e.fecha)}</span><b>${TIPOS_EVENTO[e.tipo]}</b><span>${esc(e.detalle)}</span></li>`).join('')}</ul>` : ''}`;
  modal(nombreLote(l), info + form + hist, {
    ancho: 'lg', sinOk: !edit, ok: 'Guardar cambios', onMount: (w, fm_) => {
      const a = $('#f_fotoarch', w); if (a) a.addEventListener('change', () => { const fl = a.files[0]; if (!fl) return; if (!/^image\//.test(fl.type)) { toast('Elige un archivo de imagen.', 'err'); a.value = ''; return; } const rd = new FileReader(); rd.onload = () => { const im = new Image(); im.onload = () => { const k = Math.min(1, 640 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); $('#f_foto', w).value = c.toDataURL('image/jpeg', 0.72); toast('Fotografía lista. Guarda los cambios.'); }; im.onerror = () => toast('No se pudo leer la imagen.', 'err'); im.src = rd.result; }; rd.readAsDataURL(fl); });
    },
    onOk: fd => { const d = { raza: fv(fd, 'raza'), sexo: fv(fd, 'sexo'), estado: fv(fd, 'estado'), ubicacion: fv(fd, 'ubicacion'), pesoKg: fv(fd, 'pesoKg'), precioRef: fv(fd, 'precioRef') || 0, edad: fv(fd, 'edad'), sanidad: fv(fd, 'sanidad'), obs: fv(fd, 'obs'), foto: fd.get('quitaFoto') ? '' : fv(fd, 'foto') }; editarLote(l.id, d); return 'Registro actualizado.'; }
  });
};
ACT.ingreso = () => {
  const e0 = S.config.especies[0];
  modal('Ingreso al inventario', `<p class="mut sm">Úsalo para registrar animales que ya tenías antes de usar el sistema. Los nacimientos se registran en Crianza y sanidad, y las compras en Compras.</p><div class="g2">${fld('Fecha de ingreso', fecha('fecha'), { req: 1 })}${fld('Especie', sel('especie', OPT_ESP(), e0.id), { req: 1 })}${fld('Raza', inp('raza', '', 'list="dl_raza2"') + '<datalist id="dl_raza2"></datalist>')}${fld('Sexo', sel('sexo', ['macho', 'hembra', 'mixto'], 'mixto'))}
  ${fld('Cantidad de animales', inp('cantidad', '1', 'type="number" min="1" step="1" inputmode="numeric"'), { req: 1 })}${fld('Costo por animal (S/)', money('costoUnit', '0'), { hint: 'Coloca 0 si no conoces el costo.' })}${fld('Peso promedio (kg)', money('pesoKg'))}${fld('Ubicación', inp('ubicacion', S.config.ubicaciones[0] || '', 'list="dl_ubic"') + hintUbic())}</div>
  <label class="chk"><input type="checkbox" name="individual" id="f_individual"> Registrar cada animal con su propio código</label>${fld('Observaciones', txt('obs'))}`, {
    onMount: (w) => { const s = $('#f_especie', w), c = $('#f_individual', w), dl = $('#dl_raza2', w); const u = () => { const e = espDe(s.value); dl.innerHTML = (e.razas || []).map(r => `<option value="${esc(r)}">`).join(''); c.checked = !!e.individual; c.disabled = !e.individual; }; s.addEventListener('change', u); u(); },
    onOk: fd => { const n = num(fd.get('cantidad')); if (fd.get('individual') && n > 100) throw new UserError('Para registrar animales individuales el máximo es 100 por ingreso. Usa registro por lote.'); const r = registrarIngresoPropio({ fecha: fv(fd, 'fecha'), especie: fv(fd, 'especie'), raza: fv(fd, 'raza'), sexo: fv(fd, 'sexo'), cantidad: n, costoUnit: fv(fd, 'costoUnit'), pesoKg: fv(fd, 'pesoKg'), ubicacion: fv(fd, 'ubicacion'), individual: !!fd.get('individual'), obs: fv(fd, 'obs'), origen: 'inicial' }); return r.length + (r.length === 1 ? ' registro creado.' : ' registros creados.'); }
  });
};

/* ================= COMPRAS ================= */
VIEWS.compras = {
  acciones() { return (puede('compra.crear') ? btn(ico('mas') + 'Nueva compra', 'nuevaCompra', '', 'primary') : '') + exp('compras', 'compras'); },
  render() {
    return `<div class="filtros">${filtro('compras', 'q', 'Buscar', 'q')}${filtro('compras', 'proveedor', 'Proveedor', 'sel', S.proveedores.map(p => [p.id, p.nombre]))}${filtro('compras', 'especie', 'Especie', 'sel', OPT_ESP())}${filtro('compras', 'estado', 'Estado', 'sel', ['pendiente', 'parcial', 'pagada', 'vencida', 'anulada'])}${F_RANGO('compras')}${btn('Limpiar', 'limpiar', 'data-m="compras"', 'ghost sm')}</div><div id="res">${this.res()}</div>`;
  },
  res() {
    const f = FL('compras');
    const rows = S.compras.filter(c => (!f.proveedor || c.proveedorId === f.proveedor) && (!f.especie || c.especie === f.especie) && (!f.estado || estadoCompra(c) === f.estado) && enR(c.fecha, f.desde, f.hasta) && q_(f.q, c.numero, provNombre(c.proveedorId), c.raza)).sort((a, b) => b.ts.localeCompare(a.ts));
    const act = rows.filter(c => c.estado === 'activa');
    return tabla('compras', [{ t: 'Fecha', f: c => fdate(c.fecha) }, { t: 'N.º', f: c => `<b>${c.numero}</b>` }, { t: 'Proveedor', f: c => esc(provNombre(c.proveedorId)) }, { t: 'Animales', f: c => esc(espNombre(c.especie)) + `<small class="sub">${esc(c.raza || '')}</small>` }, { t: 'Cant.', cls: 'r', f: c => fi(c.cantidad) },
      { t: 'Importe', cls: 'r', f: c => fm(c.total) }, { t: 'Pagado', cls: 'r', f: c => c.estado === 'anulada' ? '—' : fm(pagadoCompra(c)) }, { t: 'Saldo', cls: 'r', f: c => c.estado === 'anulada' ? '—' : fm(saldoCompra(c)) }, { t: 'Estado', f: c => estPill(estadoCompra(c)) }],
      rows, { fila: c => `class="click" data-act="compra" data-id="${c.id}" tabindex="0"`, tot: ['Total (sin anuladas)', '', '', '', fi(sum(act, c => c.cantidad)), fm(sum(act, c => c.total)), fm(sum(act, pagadoCompra)), fm(sum(act, saldoCompra)), ''], vacio: 'Aún no hay compras registradas.' });
  }
};
ACT.nuevaCompra = () => {
  if (!S.proveedores.some(p => p.estado === 'activo')) { toast('Primero registra un proveedor.', 'err'); irA('proveedores'); return; }
  modal('Nueva compra de animales', `<div class="g2">${fld('Proveedor', sel('proveedorId', OPT_PRV(), ''), { req: 1 })}${fld('Fecha', fecha('fecha'), { req: 1 })}${fld('Especie', sel('especie', OPT_ESP(), S.config.especies[0].id), { req: 1 })}${fld('Raza', inp('raza', '', 'list="dl_raza3"') + '<datalist id="dl_raza3"></datalist>')}${fld('Sexo', sel('sexo', ['macho', 'hembra', 'mixto'], 'mixto'))}
  ${fld('Cantidad', inp('cantidad', '1', 'type="number" min="1" step="1" inputmode="numeric"'), { req: 1 })}${fld('Peso total (kg)', money('pesoTotal'))}${fld('Precio unitario (S/)', money('precioUnit', '', 'required'), { req: 1 })}</div>
  <label class="chk"><input type="checkbox" name="individual" id="f_individual"> Registrar cada animal con su propio código</label>
  <h3 class="sub3">Costos asociados</h3><div class="g3">${fld('Transporte (S/)', money('transp', '0'))}${fld('Traslado y recepción (S/)', money('traslado', '0'))}${fld('Otros costos (S/)', money('otros', '0'))}</div>
  <div class="totbox" id="tcompra"></div><h3 class="sub3">Pago</h3><div class="g2">${fld('Monto pagado ahora (S/)', money('pagado', '0'))}${fld('Forma de pago', sel('metodo', OPT_MET(), 'efectivo'))}${fld('Vencimiento del saldo', fecha('venc', addDays(hoy(), 15)), { hint: 'Solo si queda saldo pendiente.' })}${fld('Ubicación en la granja', inp('ubicacion', S.config.ubicaciones[0] || '', 'list="dl_ubic"') + hintUbic())}</div>${fld('Observaciones', txt('obs'))}
  ${cajaAbierta() ? '' : '<p class="aviso warn inl">La caja está cerrada. Solo podrás registrar la compra sin pago inicial.</p>'}`, {
    ancho: 'lg', ok: 'Registrar compra',
    onMount: (w, f) => {
      const s = $('#f_especie', w), c = $('#f_individual', w), dl = $('#dl_raza3', w);
      const u = () => { const e = espDe(s.value); dl.innerHTML = (e.razas || []).map(r => `<option value="${esc(r)}">`).join(''); c.checked = !!e.individual; c.disabled = !e.individual; }; s.addEventListener('change', u); u();
      const calc_ = () => { const g = n => num($('#f_' + n, w).value), base = r2(g('cantidad') * g('precioUnit')), ex = r2(g('transp') + g('traslado') + g('otros')), t = r2(base + ex), pg = g('pagado'); $('#tcompra', w).innerHTML = `<div><span>Animales</span><b>${fm(base)}</b></div><div><span>Costos asociados</span><b>${fm(ex)}</b></div><div class="t"><span>Importe total</span><b>${fm(t)}</b></div><div><span>Saldo pendiente</span><b class="${t - pg < -0.005 ? 'badc' : ''}">${fm(t - pg)}</b></div>`; };
      w.addEventListener('input', calc_); calc_();
    },
    onOk: fd => {
      const n = num(fd.get('cantidad')); if (fd.get('individual') && n > 100) throw new UserError('Para registrar animales individuales el máximo es 100 por compra. Usa registro por lote.');
      const c = registrarCompra({ proveedorId: fv(fd, 'proveedorId'), fecha: fv(fd, 'fecha'), especie: fv(fd, 'especie'), raza: fv(fd, 'raza'), sexo: fv(fd, 'sexo'), cantidad: n, pesoTotal: fv(fd, 'pesoTotal'), precioUnit: fv(fd, 'precioUnit'), transp: fv(fd, 'transp'), traslado: fv(fd, 'traslado'), otros: fv(fd, 'otros'), pagado: fv(fd, 'pagado'), metodo: fv(fd, 'metodo'), venc: fv(fd, 'venc'), individual: !!fd.get('individual'), ubicacion: fv(fd, 'ubicacion'), obs: fv(fd, 'obs') });
      return { msg: 'Compra ' + c.numero + ' registrada. Inventario actualizado.', luego: () => ACT.compra({ dataset: { id: c.id } }) };
    }
  });
};
ACT.compra = el => {
  const c = S.compras.find(x => x.id === el.dataset.id); if (!c) return; const pagos = S.pagos.filter(p => p.compraId === c.id).sort((a, b) => a.ts.localeCompare(b.ts));
  const pie = (c.estado === 'activa' ? (saldoCompra(c) > 0.005 && puede('compra.pagar') ? btn('Registrar pago', 'pagarCompra', `data-id="${c.id}"`, 'primary') : '') + (puede('anular') ? btn('Anular compra', 'anularCompra', `data-id="${c.id}"`, 'danger ghost') : '') : '') + btn('Comprobante', 'comp', `data-t="compra" data-id="${c.id}"`, 'ghost');
  modal('Compra ' + c.numero, `${c.estado === 'anulada' ? `<p class="aviso warn inl">Anulada el ${fts(c.fechaAnul)}. Motivo: ${esc(c.motivoAnul)}</p>` : ''}<div class="datos">${dato('Fecha', fdate(c.fecha))}${dato('Proveedor', esc(provNombre(c.proveedorId)))}${dato('Animales', fi(c.cantidad) + ' ' + esc(espNombre(c.especie)) + (c.raza ? ' · ' + esc(c.raza) : ''))}${dato('Peso total', c.pesoTotal ? fi(c.pesoTotal) + ' kg' : '—')}${dato('Responsable', esc(c.usuario))}${dato('Estado', estPill(estadoCompra(c)))}</div>
  <div class="totbox"><div><span>${fi(c.cantidad)} × ${fm(c.precioUnit)}</span><b>${fm(c.base)}</b></div><div><span>Transporte + traslado + otros</span><b>${fm(c.transp + c.traslado + c.otros)}</b></div><div class="t"><span>Importe total</span><b>${fm(c.total)}</b></div><div><span>Pagado</span><b>${fm(c.estado === 'anulada' ? 0 : pagadoCompra(c))}</b></div><div><span>Saldo${c.venc && c.estado === 'activa' && saldoCompra(c) > 0.005 ? ' · vence ' + fdate(c.venc) : ''}</span><b>${fm(c.estado === 'anulada' ? 0 : saldoCompra(c))}</b></div></div>
  <h3 class="sub3">Registros de inventario creados</h3><p class="sm">${c.loteIds.map(id => esc((L(id) || {}).codigo)).join(', ')}</p>
  <h3 class="sub3">Pagos</h3>${pagos.length ? `<ul class="hist">${pagos.map(p => `<li class="${p.estado === 'anulado' ? 'tach' : ''}"><span>${fts(p.ts)}</span><b>${fm(p.monto)}</b><span>${p.numero} · ${esc(metLabel(p.metodo))}${p.estado === 'anulado' ? ' · anulado: ' + esc(p.motivoAnul) : ''}</span>${p.estado === 'activo' && c.estado === 'activa' && puede('anular') ? `<button class="btn sm ghost" data-act="anularPago" data-id="${p.id}">Anular</button>` : ''}</li>`).join('')}</ul>` : '<p class="mut">Sin pagos registrados.</p>'}${c.obs ? `<p class="sm"><b>Observaciones:</b> ${esc(c.obs)}</p>` : ''}`, { ancho: 'lg', sinOk: true, pie });
};
ACT.pagarCompra = el => {
  const c = S.compras.find(x => x.id === el.dataset.id); if (!cajaAbierta()) { toast('Abre la caja para registrar pagos.', 'err'); return; }
  modal('Pago a proveedor · ' + c.numero, `<p class="sm">${esc(provNombre(c.proveedorId))} · saldo pendiente <b>${fm(saldoCompra(c))}</b></p><div class="g2">${fld('Monto a pagar (S/)', money('monto', saldoCompra(c)), { req: 1 })}${fld('Fecha', fecha('fecha'))}${fld('Método de pago', sel('metodo', OPT_MET(), 'efectivo'))}</div>${fld('Observaciones', txt('obs'))}`, {
    ancho: 'sm', ok: 'Registrar pago', onOk: fd => { const p = pagarCompra({ compraId: c.id, monto: fv(fd, 'monto'), metodo: fv(fd, 'metodo'), fecha: fv(fd, 'fecha'), obs: fv(fd, 'obs') }); return { msg: 'Pago ' + p.numero + ' registrado.', luego: () => ACT.compra({ dataset: { id: c.id } }) }; }
  });
};
ACT.anularPago = el => { const p = S.pagos.find(x => x.id === el.dataset.id); confirmar('Anular pago ' + p.numero, 'Se devolverá ' + fm(p.monto) + ' a la deuda del proveedor y se registrará la reversión en caja. El pago queda en el historial.', (m) => { anularPago(p.id, m); return { msg: 'Pago anulado.' }; }, { motivo: 1, ok: 'Anular pago' }); };
ACT.anularCompra = el => { const c = S.compras.find(x => x.id === el.dataset.id); confirmar('Anular compra ' + c.numero, 'Se retirarán del inventario los animales de esta compra y se revertirán sus pagos. Solo es posible si aún no tuvieron ventas ni bajas.', m => { anularCompra(c.id, m); return { msg: 'Compra anulada.' }; }, { motivo: 1, ok: 'Anular compra' }); };

/* ================= VENTAS ================= */
VIEWS.ventas = {
  acciones() { return (puede('venta.crear') ? btn(ico('mas') + 'Nueva venta', 'nuevaVenta', '', 'primary') : '') + exp('ventas', 'ventas'); },
  render() {
    return `<div class="filtros">${filtro('ventas', 'q', 'Buscar', 'q')}${filtro('ventas', 'cliente', 'Cliente', 'sel', S.clientes.map(c => [c.id, c.nombre]))}${filtro('ventas', 'estado', 'Estado', 'sel', ['pendiente', 'parcial', 'pagada', 'vencida', 'anulada'])}${F_RANGO('ventas')}${btn('Limpiar', 'limpiar', 'data-m="ventas"', 'ghost sm')}</div><div id="res">${this.res()}</div>`;
  },
  res() {
    const f = FL('ventas'); const mi = rol() === 'vendedor' ? usuarioActual().id : null;
    const rows = S.ventas.filter(v => (!mi || v.vendedorId === mi) && (!f.cliente || v.clienteId === f.cliente) && (!f.estado || estadoVenta(v) === f.estado) && enR(v.fecha, f.desde, f.hasta) && q_(f.q, v.numero, clienteNombre(v.clienteId), v.vendedor, resumenLineas(v))).sort((a, b) => b.ts.localeCompare(a.ts));
    const act = rows.filter(v => v.estado === 'activa');
    return (mi ? '<p class="mut sm">Ves solo las ventas que registraste tú.</p>' : '') + tabla('ventas', [{ t: 'Fecha', f: v => fdate(v.fecha) }, { t: 'N.º', f: v => `<b>${v.numero}</b>` }, { t: 'Cliente', f: v => esc(clienteNombre(v.clienteId)) }, { t: 'Detalle', f: v => esc(resumenLineas(v)) },
      { t: 'Total', cls: 'r', f: v => fm(v.total) }, { t: 'Cobrado', cls: 'r', f: v => v.estado === 'anulada' ? '—' : fm(cobradoVenta(v)) }, { t: 'Saldo', cls: 'r', f: v => v.estado === 'anulada' ? '—' : fm(saldoVenta(v)) }, { t: 'Estado', f: v => estPill(estadoVenta(v)) }, { t: 'Vendedor', f: v => esc(v.vendedor) }],
      rows, { fila: v => `class="click" data-act="venta" data-id="${v.id}" tabindex="0"`, tot: ['Total (sin anuladas)', '', '', '', fm(sum(act, v => v.total)), fm(sum(act, cobradoVenta)), fm(sum(act, saldoVenta)), '', ''], vacio: 'Aún no hay ventas registradas.' });
  }
};
const filaLinea = () => {
  const disp = S.lotes.filter(l => l.estado === 'disponible' && l.cantDisp > 0).sort((a, b) => a.codigo.localeCompare(b.codigo));
  return `<div class="ln"><label class="fld lnl"><span>Animal o lote</span><select class="l-lote"><option value="">Elige…</option>${disp.map(l => `<option value="${l.id}">${esc(l.codigo + ' · ' + espNombre(l.especie) + (l.raza ? ' ' + l.raza : '') + ' · ' + l.sexo + ' · disp. ' + l.cantDisp)}</option>`).join('')}</select></label>
  <label class="fld sm"><span>Cantidad</span><input class="l-q" type="number" min="1" step="1" value="1" inputmode="numeric"></label><label class="fld sm"><span>Precio por</span><select class="l-modo"><option value="unidad">Unidad</option><option value="kg">Kilogramo</option></select></label>
  <label class="fld sm l-kgw" hidden><span>Kg vendidos</span><input class="l-kg" type="number" min="0" step="0.01" inputmode="decimal"></label><label class="fld sm"><span>Precio (S/)</span><input class="l-p" type="number" min="0" step="0.01" inputmode="decimal"></label>
  <div class="lsub"><span>Subtotal</span><b class="l-sub">S/ 0.00</b><small class="l-info"></small></div><button type="button" class="ib l-x" aria-label="Quitar línea">${ico('x')}</button></div>`;
};
ACT.nuevaVenta = () => {
  if (!S.lotes.some(l => l.estado === 'disponible' && l.cantDisp > 0)) { toast('No hay animales disponibles para vender.', 'err'); return; }
  const cg = S.clientes.find(c => c.general);
  modal('Nueva venta', `<div class="g2">${fld('Cliente', sel('clienteId', OPT_CLI(), cg ? cg.id : ''), { req: 1 })}${fld('Fecha', fecha('fecha'), { req: 1 })}</div><h3 class="sub3">Animales</h3><div id="lns">${filaLinea()}</div>${btn(ico('mas') + 'Agregar otro animal', 'addLinea', '', 'ghost sm')}
  <div class="g2 mt">${fld('Descuento (S/)', money('descuento', '0'), { hint: rol() === 'admin' ? 'Sin límite para el administrador.' : 'Máximo ' + S.config.descMaxVendedor + ' % del subtotal sin autorización.' })}${fld('Forma de venta', sel('tipoPago', [['contado', 'Al contado'], ['credito', 'Al crédito o con adelanto']], 'contado'))}</div>
  <div class="totbox" id="tventa"></div>
  <div id="bContado"><h3 class="sub3">Cobro</h3>${pagoCampos('pg')}</div>
  <div id="bCredito" hidden><h3 class="sub3">Adelanto y vencimiento</h3><div class="g2">${fld('Adelanto recibido (S/)', money('adelanto', '0'), { hint: 'Pon 0 si no recibe nada ahora.' })}${fld('Vence el saldo', fecha('venc', addDays(hoy(), 15)))}</div><div id="pgAdel" hidden>${pagoCampos('pa')}</div></div>
  ${fld('Observaciones', txt('obs'))}${cajaAbierta() ? '' : '<p class="aviso warn inl">La caja está cerrada. Solo podrás registrar ventas al crédito sin adelanto.</p>'}`, {
    ancho: 'xl', ok: 'Confirmar venta',
    onMount: (w) => {
      const lns = $('#lns', w); let totalActual = 0, adel = 0;
      const calcLn = ln => {
        const l = L($('.l-lote', ln).value), q = $('.l-q', ln), modo = $('.l-modo', ln).value, kgw = $('.l-kgw', ln); kgw.hidden = modo !== 'kg';
        if (l) { q.max = l.cantDisp; if (l.individual || l.cantDisp === 1) { q.value = 1; q.readOnly = true; } else q.readOnly = false; $('.l-info', ln).textContent = 'Costo unit. ' + fm(l.valor / l.cantDisp) + (l.pesoKg ? ' · ' + fi(l.pesoKg) + ' kg' : ''); if (!$('.l-p', ln).value && l.precioRef) $('.l-p', ln).value = l.precioRef; } else $('.l-info', ln).textContent = '';
        const p = num($('.l-p', ln).value), s = modo === 'kg' ? r2(num($('.l-kg', ln).value) * p) : r2(num(q.value) * p); $('.l-sub', ln).textContent = fm(s); return s;
      };
      const tot = () => {
        const sub = r2(sum($$('.ln', lns), calcLn)), d = r2(num($('#f_descuento', w).value)), t = r2(sub - d); totalActual = t; const cr = $('#f_tipoPago', w).value === 'credito'; adel = cr ? num($('#f_adelanto', w).value) : t;
        $('#bContado', w).hidden = cr; $('#bCredito', w).hidden = !cr; $('#pgAdel', w).hidden = !(cr && adel > 0);
        $('#tventa', w).innerHTML = `<div><span>Subtotal</span><b>${fm(sub)}</b></div><div><span>Descuento</span><b>−${fm(d)}</b></div><div class="t"><span>Total a pagar</span><b>${fm(t)}</b></div><div><span>${cr ? 'Adelanto' : 'Cobrado ahora'}</span><b>${fm(cr ? adel : t)}</b></div><div><span>Saldo pendiente</span><b>${fm(cr ? t - adel : 0)}</b></div>`;
        $$('.pago', w).forEach(p => p._upd && p._upd());
      };
      montarPago(w, () => (totalActual && $('#f_tipoPago', w).value !== 'credito') ? totalActual : adel);
      w.addEventListener('input', tot); w.addEventListener('change', tot);
      w.addEventListener('click', ev => { const x = ev.target.closest('.l-x'); if (x) { if ($$('.ln', lns).length > 1) { x.closest('.ln').remove(); tot(); } else toast('La venta necesita al menos un animal.', 'err'); } });
      w._agregar = () => { lns.insertAdjacentHTML('beforeend', filaLinea()); tot(); }; tot();
    },
    onOk: (fd, form) => {
      const lineas = $$('.ln', form).map(ln => ({ loteId: $('.l-lote', ln).value, cantidad: $('.l-q', ln).value, modo: $('.l-modo', ln).value, kg: $('.l-kg', ln).value, precio: $('.l-p', ln).value })).filter(l => l.loteId || l.precio);
      const cr = fv(fd, 'tipoPago') === 'credito';
      const v = registrarVenta({ clienteId: fv(fd, 'clienteId'), fecha: fv(fd, 'fecha'), lineas, descuento: fv(fd, 'descuento'), tipoPago: fv(fd, 'tipoPago'), pagado: cr ? fv(fd, 'adelanto') : 0, pago: leerPago(fd, cr ? 'pa' : 'pg'), venc: cr ? fv(fd, 'venc') : '', obs: fv(fd, 'obs') });
      return { msg: 'Venta ' + v.numero + ' registrada por ' + fm(v.total) + '.', luego: () => ACT.venta({ dataset: { id: v.id } }) };
    }
  });
};
ACT.addLinea = () => { const w = $('.dlg') && $('.ovl'); if (w && w._agregar) w._agregar(); };
ACT.venta = el => {
  const v = S.ventas.find(x => x.id === el.dataset.id); if (!v) return; const cobs = S.cobros.filter(c => c.ventaId === v.id).sort((a, b) => a.ts.localeCompare(b.ts)); const ok = v.estado === 'activa';
  const pie = (ok && saldoVenta(v) > 0.005 && puede('cobro.crear') ? btn('Registrar abono', 'abonarVenta', `data-id="${v.id}"`, 'primary') : '') + (ok && puede('anular') ? btn('Anular venta', 'anularVenta', `data-id="${v.id}"`, 'danger ghost') : '') + btn('Comprobante', 'comp', `data-t="venta" data-id="${v.id}"`, 'ghost');
  modal('Venta ' + v.numero, `${!ok ? `<p class="aviso warn inl">Anulada el ${fts(v.fechaAnul)}. Motivo: ${esc(v.motivoAnul)}</p>` : ''}<div class="datos">${dato('Fecha', fts(v.ts))}${dato('Cliente', esc(clienteNombre(v.clienteId)))}${dato('Vendedor', esc(v.vendedor))}${dato('Forma', v.tipoPago === 'credito' ? 'Crédito' : 'Contado')}${dato('Vencimiento', v.venc ? fdate(v.venc) : '—')}${dato('Estado', estPill(estadoVenta(v)))}</div>
  <div class="tw"><table class="mini"><thead><tr><th>Animal</th><th class="r">Cant.</th><th class="r">Precio</th><th class="r">Subtotal</th></tr></thead><tbody>${v.lineas.map(l => `<tr><td>${esc(l.codigo)} · ${esc(espNombre(l.especie))} ${esc(l.raza || '')}</td><td class="r">${fi(l.cantidad)}</td><td class="r">${fm(l.precio)}${l.modo === 'kg' ? ' /kg × ' + fi(l.kg) + ' kg' : ''}</td><td class="r">${fm(l.subtotal)}</td></tr>`).join('')}</tbody></table></div>
  <div class="totbox"><div><span>Subtotal</span><b>${fm(v.subtotal)}</b></div><div><span>Descuento</span><b>−${fm(v.descuento)}</b></div><div class="t"><span>Total</span><b>${fm(v.total)}</b></div><div><span>Cobrado</span><b>${fm(ok ? cobradoVenta(v) : 0)}</b></div><div><span>Saldo pendiente</span><b>${fm(ok ? saldoVenta(v) : 0)}</b></div>${puede('costos') ? `<div><span>Costo de los animales</span><b>${fm(v.costo)}</b></div><div><span>Ganancia bruta</span><b>${fm(v.total - v.costo)}</b></div>` : ''}</div>
  <h3 class="sub3">Cobros</h3>${cobs.length ? `<ul class="hist">${cobs.map(c => `<li class="${c.estado === 'anulado' ? 'tach' : ''}"><span>${fts(c.ts)}</span><b>${fm(c.monto)}</b><span>${c.numero} · ${c.tipo === 'inicial' ? 'pago inicial' : 'abono'} · ${esc(metLabel(c.metodo))}${c.estado === 'anulado' ? ' · anulado: ' + esc(c.motivoAnul) : ''}</span>${c.estado === 'activo' && ok && puede('anular') ? `<button class="btn sm ghost" data-act="anularCobro" data-id="${c.id}">Anular</button>` : ''}</li>`).join('')}</ul>` : '<p class="mut">Aún no se recibió dinero por esta venta.</p>'}${v.obs ? `<p class="sm"><b>Observaciones:</b> ${esc(v.obs)}</p>` : ''}`, { ancho: 'lg', sinOk: true, pie });
};
ACT.abonarVenta = el => {
  const v = S.ventas.find(x => x.id === el.dataset.id); if (!cajaAbierta()) { toast('Abre la caja para registrar cobros.', 'err'); return; }
  modal('Abono · venta ' + v.numero, `<p class="sm">${esc(clienteNombre(v.clienteId))} · saldo pendiente <b>${fm(saldoVenta(v))}</b></p><div class="g2">${fld('Monto del abono (S/)', money('monto', saldoVenta(v)), { req: 1 })}${fld('Fecha', fecha('fecha'))}</div>${pagoCampos('pg')}${fld('Observaciones', txt('obs'))}`, {
    ancho: 'sm', ok: 'Registrar abono', onMount: w => montarPago(w, () => num($('#f_monto', w).value)),
    onOk: fd => { const c = abonarVenta({ ventaId: v.id, monto: fv(fd, 'monto'), fecha: fv(fd, 'fecha'), pago: leerPago(fd, 'pg'), obs: fv(fd, 'obs') }); return { msg: 'Abono ' + c.numero + ' registrado. Saldo: ' + fm(saldoVenta(v)), luego: () => ACT.comp({ dataset: { t: 'cobro', id: c.id } }) }; }
  });
};
ACT.anularCobro = el => { const c = S.cobros.find(x => x.id === el.dataset.id); confirmar('Anular cobro ' + c.numero, 'Se devolverán ' + fm(c.monto) + ' a la deuda del cliente y se registrará la reversión en caja. El cobro queda en el historial.', m => { anularCobro(c.id, m); return { msg: 'Cobro anulado.' }; }, { motivo: 1, ok: 'Anular cobro' }); };
ACT.anularVenta = el => { const v = S.ventas.find(x => x.id === el.dataset.id); confirmar('Anular venta ' + v.numero, 'Los animales vuelven al inventario y se revierten los cobros recibidos. La venta queda en el historial como anulada.', m => { anularVenta(v.id, m); return { msg: 'Venta anulada.' }; }, { motivo: 1, ok: 'Anular venta' }); };

/* ================= CLIENTES ================= */
VIEWS.clientes = {
  acciones() { return (puede('cliente.editar') ? btn(ico('mas') + 'Nuevo cliente', 'nuevoCliente', '', 'primary') : '') + exp('clientes', 'clientes'); },
  render() { return `<div class="filtros">${filtro('clientes', 'q', 'Buscar', 'q')}${filtro('clientes', 'tipo', 'Tipo', 'sel', TIPOS_CLIENTE)}${filtro('clientes', 'estado', 'Estado', 'sel', ['activo', 'inactivo'])}<label class="fld flt chk"><input type="checkbox" data-act="soloDeuda" ${FL('clientes').deuda ? 'checked' : ''}><span>Solo con deuda</span></label>${btn('Limpiar', 'limpiar', 'data-m="clientes"', 'ghost sm')}</div><div id="res">${this.res()}</div>`; },
  res() {
    const f = FL('clientes'); const rows = S.clientes.filter(c => (!f.tipo || c.tipo === f.tipo) && (!f.estado || c.estado === f.estado) && q_(f.q, c.nombre, c.doc, c.codigo, c.telefono)).map(c => ({ c, t: totalesCliente(c.id) })).filter(x => !f.deuda || x.t.saldo > 0.005).sort((a, b) => b.t.comprado - a.t.comprado);
    return tabla('clientes', [{ t: 'Código', f: x => x.c.codigo }, { t: 'Cliente', f: x => `<b>${esc(x.c.nombre)}</b>${x.t.nVentas >= 3 ? ' ' + pill('Frecuente', 'info') : ''}<small class="sub">${esc(x.c.tipo)}</small>` }, { t: 'DNI / RUC', f: x => esc(x.c.doc || '—') }, { t: 'Teléfono', f: x => esc(x.c.telefono || '—') },
      { t: 'Total comprado', cls: 'r', f: x => fm(x.t.comprado) }, { t: 'Total pagado', cls: 'r', f: x => fm(x.t.pagado) }, { t: 'Saldo', cls: 'r', f: x => x.t.saldo > 0.005 ? `<b class="badc">${fm(x.t.saldo)}</b>` : fm(0) }, { t: 'Estado', f: x => estPill(x.c.estado) }],
      rows, { fila: x => `class="click" data-act="cliente" data-id="${x.c.id}" tabindex="0"` });
  }
};
ACT.soloDeuda = el => { FL('clientes').deuda = el.checked ? '1' : ''; ui.pg = {}; refrescaRes(); };
function formCliente(c = {}) {
  return `<div class="g2">${fld('Nombre completo o razón social', inp('nombre', c.nombre || '', 'required'), { req: 1 })}${fld('Tipo de cliente', sel('tipo', TIPOS_CLIENTE, c.tipo || 'Particular'))}${fld('DNI (8) o RUC (11)', inp('doc', c.doc || '', 'inputmode="numeric" maxlength="11"'))}${fld('Teléfono', inp('telefono', c.telefono || '', 'type="tel"'))}${fld('Dirección', inp('direccion', c.direccion || ''))}${fld('Correo electrónico (opcional)', inp('email', c.email || '', 'type="email"'))}${c.id ? fld('Estado', sel('estado', ['activo', 'inactivo'], c.estado)) : ''}</div>${fld('Observaciones', txt('obs', c.obs || ''))}`;
}
ACT.nuevoCliente = () => modal('Nuevo cliente', formCliente(), { onOk: fd => { const c = guardarCliente({ nombre: fv(fd, 'nombre'), tipo: fv(fd, 'tipo'), doc: fv(fd, 'doc'), telefono: fv(fd, 'telefono'), direccion: fv(fd, 'direccion'), email: fv(fd, 'email'), obs: fv(fd, 'obs') }); return 'Cliente ' + c.codigo + ' registrado.'; } });
ACT.editarCliente = el => { const c = S.clientes.find(x => x.id === el.dataset.id); modal('Editar cliente', formCliente(c), { onOk: fd => { guardarCliente({ id: c.id, nombre: fv(fd, 'nombre'), tipo: fv(fd, 'tipo'), doc: fv(fd, 'doc'), telefono: fv(fd, 'telefono'), direccion: fv(fd, 'direccion'), email: fv(fd, 'email'), estado: fv(fd, 'estado'), obs: fv(fd, 'obs') }); return 'Cliente actualizado.'; } }); };
ACT.cliente = el => {
  const c = S.clientes.find(x => x.id === el.dataset.id); if (!c) return; const t = totalesCliente(c.id); const vs = S.ventas.filter(v => v.clienteId === c.id).sort((a, b) => b.ts.localeCompare(a.ts));
  const pie = (!c.general && puede('cliente.editar') ? btn('Editar', 'editarCliente', `data-id="${c.id}"`, 'ghost') : '') + (t.saldo > 0.005 && puede('cobro.crear') ? btn('Registrar abono', 'abonarCliente', `data-id="${c.id}"`, 'primary') : '') + btn('Estado de cuenta', 'comp', `data-t="ecliente" data-id="${c.id}"`, 'ghost') + (!c.general && puede('eliminar') ? btn('Eliminar', 'elimCliente', `data-id="${c.id}"`, 'danger ghost') : '');
  modal(c.nombre, `<div class="datos">${dato('Código', c.codigo)}${dato('Tipo', esc(c.tipo))}${dato('DNI / RUC', esc(c.doc || '—'))}${dato('Teléfono', esc(c.telefono || '—'))}${dato('Dirección', esc(c.direccion || '—'))}${dato('Correo', esc(c.email || '—'))}${dato('Registrado', fdate(c.fecha))}${dato('Estado', estPill(c.estado))}</div>
  <div class="totbox"><div><span>Ventas</span><b>${t.nVentas}</b></div><div><span>Total comprado</span><b>${fm(t.comprado)}</b></div><div><span>Total pagado</span><b>${fm(t.pagado)}</b></div><div class="t"><span>Saldo pendiente</span><b>${fm(t.saldo)}</b></div></div>
  <h3 class="sub3">Historial de compras del cliente</h3>${vs.length ? `<ul class="hist">${vs.slice(0, 12).map(v => `<li class="${v.estado === 'anulada' ? 'tach' : ''}"><span>${fdate(v.fecha)}</span><b>${fm(v.total)}</b><span>${v.numero} · ${esc(resumenLineas(v))} · ${v.estado === 'anulada' ? 'anulada' : (estadoVenta(v) === 'pagada' ? 'pagada' : 'saldo ' + fm(saldoVenta(v)))}</span></li>`).join('')}</ul>` : '<p class="mut">Todavía no compró.</p>'}${c.obs ? `<p class="sm"><b>Observaciones:</b> ${esc(c.obs)}</p>` : ''}`, { ancho: 'lg', sinOk: true, pie });
};
ACT.abonarCliente = el => {
  const c = S.clientes.find(x => x.id === el.dataset.id); const t = totalesCliente(c.id); if (!cajaAbierta()) { toast('Abre la caja para registrar cobros.', 'err'); return; }
  modal('Abono · ' + c.nombre, `<p class="sm">Deuda total <b>${fm(t.saldo)}</b>. El abono se aplica primero a la deuda más antigua.</p><div class="g2">${fld('Monto del abono (S/)', money('monto', t.saldo), { req: 1 })}${fld('Fecha', fecha('fecha'))}</div>${pagoCampos('pg')}${fld('Observaciones', txt('obs'))}`, {
    ancho: 'sm', ok: 'Registrar abono', onMount: w => montarPago(w, () => num($('#f_monto', w).value)), onOk: fd => { const r = abonarCliente({ clienteId: c.id, monto: fv(fd, 'monto'), fecha: fv(fd, 'fecha'), pago: leerPago(fd, 'pg'), obs: fv(fd, 'obs') }); return { msg: 'Abono registrado en ' + r.length + (r.length === 1 ? ' venta.' : ' ventas.') }; }
  });
};
ACT.elimCliente = el => { const c = S.clientes.find(x => x.id === el.dataset.id); confirmar('Eliminar cliente', `Se eliminará a <b>${esc(c.nombre)}</b>. Solo es posible si no tiene ventas.`, () => { eliminarCliente(c.id); return { msg: 'Cliente eliminado.' }; }, { ok: 'Eliminar', escribir: 'ELIMINAR' }); };

/* ================= PROVEEDORES ================= */
VIEWS.proveedores = {
  acciones() { return (puede('proveedor.editar') ? btn(ico('mas') + 'Nuevo proveedor', 'nuevoProv', '', 'primary') : '') + exp('proveedores', 'proveedores'); },
  render() { return `<div class="filtros">${filtro('proveedores', 'q', 'Buscar', 'q')}${filtro('proveedores', 'especie', 'Especie que suministra', 'sel', OPT_ESP())}<label class="fld flt chk"><input type="checkbox" data-act="soloDeudaP" ${FL('proveedores').deuda ? 'checked' : ''}><span>Solo con deuda</span></label>${btn('Limpiar', 'limpiar', 'data-m="proveedores"', 'ghost sm')}</div><div id="res">${this.res()}</div>`; },
  res() {
    const f = FL('proveedores'); const rows = S.proveedores.filter(p => (!f.especie || (p.especies || []).includes(f.especie)) && q_(f.q, p.nombre, p.doc, p.codigo, p.contacto)).map(p => ({ p, t: totalesProveedor(p.id) })).filter(x => !f.deuda || x.t.saldo > 0.005);
    return tabla('proveedores', [{ t: 'Código', f: x => x.p.codigo }, { t: 'Proveedor', f: x => `<b>${esc(x.p.nombre)}</b><small class="sub">${esc(x.p.contacto || '')}</small>` }, { t: 'DNI / RUC', f: x => esc(x.p.doc || '—') }, { t: 'Suministra', f: x => esc((x.p.especies || []).map(espNombre).join(', ') || '—') },
      { t: 'Total comprado', cls: 'r', f: x => fm(x.t.comprado) }, { t: 'Total pagado', cls: 'r', f: x => fm(x.t.pagado) }, { t: 'Saldo', cls: 'r', f: x => x.t.saldo > 0.005 ? `<b class="badc">${fm(x.t.saldo)}</b>` : fm(0) }, { t: 'Estado', f: x => estPill(x.p.estado) }], rows, { fila: x => `class="click" data-act="proveedor" data-id="${x.p.id}" tabindex="0"` });
  }
};
ACT.soloDeudaP = el => { FL('proveedores').deuda = el.checked ? '1' : ''; ui.pg = {}; refrescaRes(); };
function formProv(p = {}) {
  return `<div class="g2">${fld('Nombre o razón social', inp('nombre', p.nombre || '', 'required'), { req: 1 })}${fld('Persona de contacto', inp('contacto', p.contacto || ''))}${fld('DNI (8) o RUC (11)', inp('doc', p.doc || '', 'inputmode="numeric" maxlength="11"'))}${fld('Teléfono', inp('telefono', p.telefono || '', 'type="tel"'))}${fld('Dirección', inp('direccion', p.direccion || ''))}${p.id ? fld('Estado', sel('estado', ['activo', 'inactivo'], p.estado)) : ''}</div>
  <fieldset class="chks"><legend>Especies que suministra</legend>${S.config.especies.map(e => `<label class="chk"><input type="checkbox" name="esp" value="${e.id}" ${(p.especies || []).includes(e.id) ? 'checked' : ''}> ${esc(e.nombre)}</label>`).join('')}</fieldset>${fld('Observaciones', txt('obs', p.obs || ''))}`;
}
const leerProv = (fd, id) => ({ id, nombre: fv(fd, 'nombre'), contacto: fv(fd, 'contacto'), doc: fv(fd, 'doc'), telefono: fv(fd, 'telefono'), direccion: fv(fd, 'direccion'), estado: fv(fd, 'estado'), especies: fd.getAll('esp'), obs: fv(fd, 'obs') });
ACT.nuevoProv = () => modal('Nuevo proveedor', formProv(), { onOk: fd => { const p = guardarProveedor(leerProv(fd)); return 'Proveedor ' + p.codigo + ' registrado.'; } });
ACT.editarProv = el => { const p = S.proveedores.find(x => x.id === el.dataset.id); modal('Editar proveedor', formProv(p), { onOk: fd => { guardarProveedor(leerProv(fd, p.id)); return 'Proveedor actualizado.'; } }); };
ACT.proveedor = el => {
  const p = S.proveedores.find(x => x.id === el.dataset.id); if (!p) return; const t = totalesProveedor(p.id); const cs = S.compras.filter(c => c.proveedorId === p.id).sort((a, b) => b.ts.localeCompare(a.ts));
  const pie = (puede('proveedor.editar') ? btn('Editar', 'editarProv', `data-id="${p.id}"`, 'ghost') : '') + (t.saldo > 0.005 && puede('compra.pagar') ? btn('Pagar deuda', 'pagarProv', `data-id="${p.id}"`, 'primary') : '') + btn('Estado de cuenta', 'comp', `data-t="eprov" data-id="${p.id}"`, 'ghost') + (puede('eliminar') ? btn('Eliminar', 'elimProv', `data-id="${p.id}"`, 'danger ghost') : '');
  modal(p.nombre, `<div class="datos">${dato('Código', p.codigo)}${dato('Contacto', esc(p.contacto || '—'))}${dato('DNI / RUC', esc(p.doc || '—'))}${dato('Teléfono', esc(p.telefono || '—'))}${dato('Dirección', esc(p.direccion || '—'))}${dato('Suministra', esc((p.especies || []).map(espNombre).join(', ') || '—'))}</div>
  <div class="totbox"><div><span>Compras</span><b>${t.nCompras}</b></div><div><span>Total comprado</span><b>${fm(t.comprado)}</b></div><div><span>Total pagado</span><b>${fm(t.pagado)}</b></div><div class="t"><span>Saldo pendiente</span><b>${fm(t.saldo)}</b></div></div>
  <h3 class="sub3">Historial de compras</h3>${cs.length ? `<ul class="hist">${cs.slice(0, 12).map(c => `<li class="${c.estado === 'anulada' ? 'tach' : ''}"><span>${fdate(c.fecha)}</span><b>${fm(c.total)}</b><span>${c.numero} · ${fi(c.cantidad)} ${esc(espNombre(c.especie))} · ${c.estado === 'anulada' ? 'anulada' : (estadoCompra(c) === 'pagada' ? 'pagada' : 'saldo ' + fm(saldoCompra(c)))}</span></li>`).join('')}</ul>` : '<p class="mut">Sin compras.</p>'}${p.obs ? `<p class="sm"><b>Observaciones:</b> ${esc(p.obs)}</p>` : ''}`, { ancho: 'lg', sinOk: true, pie });
};
ACT.pagarProv = el => {
  const p = S.proveedores.find(x => x.id === el.dataset.id); const t = totalesProveedor(p.id); if (!cajaAbierta()) { toast('Abre la caja para registrar pagos.', 'err'); return; }
  modal('Pago a ' + p.nombre, `<p class="sm">Deuda total <b>${fm(t.saldo)}</b>. El pago se aplica primero a la compra que vence antes.</p><div class="g2">${fld('Monto a pagar (S/)', money('monto', t.saldo), { req: 1 })}${fld('Fecha', fecha('fecha'))}${fld('Método de pago', sel('metodo', OPT_MET(), 'efectivo'))}</div>${fld('Observaciones', txt('obs'))}`, { ancho: 'sm', ok: 'Registrar pago', onOk: fd => { const r = pagarProveedor({ proveedorId: p.id, monto: fv(fd, 'monto'), metodo: fv(fd, 'metodo'), fecha: fv(fd, 'fecha'), obs: fv(fd, 'obs') }); return 'Pago aplicado a ' + r.length + (r.length === 1 ? ' compra.' : ' compras.'); } });
};
ACT.elimProv = el => { const p = S.proveedores.find(x => x.id === el.dataset.id); confirmar('Eliminar proveedor', `Se eliminará a <b>${esc(p.nombre)}</b>. Solo es posible si no tiene compras.`, () => { eliminarProveedor(p.id); return { msg: 'Proveedor eliminado.' }; }, { ok: 'Eliminar', escribir: 'ELIMINAR' }); };

'use strict';
/* =====================================================================
   Interfaz · caja, cobrar, pagar, gastos, crianza, costos, reportes, comprobantes, configuración
   ===================================================================== */
const OPT_USR = () => S.users.map(u => [u.id, u.nombre]);

/* ---------- archivos: descargar y copiar ---------- */
async function copiarTexto(t) {
  try { await navigator.clipboard.writeText(t); toast('Copiado al portapapeles.'); return true; } catch (e) { return false; }
}
async function descargar(nombre, data, textoAlt) {
  if (typeof SERVER !== 'undefined' && SERVER) {   // navegador normal: descarga directa
    try {
      const tipo = /\.csv$/i.test(nombre) ? 'text/csv;charset=utf-8' : /\.html$/i.test(nombre) ? 'text/html;charset=utf-8' : /\.json$/i.test(nombre) ? 'application/json' : 'text/plain;charset=utf-8';
      const url = URL.createObjectURL(new Blob([data], { type: tipo }));
      const a = document.createElement('a'); a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000); toast('Archivo descargado: ' + nombre); return;
    } catch (e) { console.error(e); }
  }
  let d = null; try { d = await claude.use('downloads'); } catch (e) { }
  if (d) {
    try { await d.save({ filename: nombre, data }); toast('Archivo listo: ' + nombre); return; }
    catch (e) { if (e && e.code === 'declined') return; if (e && e.code === 'rate_limited') { toast('Espera un momento e intenta de nuevo.', 'err'); return; } }
  }
  const t = typeof data === 'string' ? (textoAlt || data) : '';
  modal('Guardar ' + nombre, `<p class="sm">Este visor no permite guardar archivos directamente. Copia el contenido y pégalo en un archivo con el nombre <b>${esc(nombre)}</b>.</p><textarea id="f_txtcopia" class="copia" rows="10" readonly>${esc(t)}</textarea>`, { sinOk: true, ancho: 'lg', pie: btn('Copiar contenido', 'copiaTxt', '', 'primary'), onMount: w => $('#f_txtcopia', w).select() });
}
ACT.copiaTxt = async () => { const t = $('#f_txtcopia'); if (!(await copiarTexto(t.value))) { t.select(); toast('Selecciona el texto y cópialo con Ctrl+C.', 'err'); } };

/* ---------- exportar a CSV ---------- */
const FILTROS_DEF = () => ({ desde: '', hasta: '', especie: '', clienteId: '', proveedorId: '', usuarioId: '', agrupar: 'dia' });
function repExtra(id) {
  if (id === 'ventas') return { cols: [C_('Fecha', 'fecha'), C_('N.º'), C_('Cliente'), C_('Detalle'), C_('Total', 'money'), C_('Cobrado', 'money'), C_('Saldo', 'money'), C_('Estado'), C_('Vendedor')], rows: S.ventas.slice().sort((a, b) => a.ts.localeCompare(b.ts)).map(v => [v.fecha, v.numero, clienteNombre(v.clienteId), resumenLineas(v), v.total, v.estado === 'anulada' ? 0 : cobradoVenta(v), v.estado === 'anulada' ? 0 : saldoVenta(v), estadoVenta(v), v.vendedor]) };
  if (id === 'clientes') return { cols: [C_('Código'), C_('Nombre'), C_('Tipo'), C_('DNI/RUC'), C_('Teléfono'), C_('Dirección'), C_('Total comprado', 'money'), C_('Total pagado', 'money'), C_('Saldo', 'money'), C_('Estado')], rows: S.clientes.map(c => { const t = totalesCliente(c.id); return [c.codigo, c.nombre, c.tipo, c.doc, c.telefono, c.direccion, t.comprado, t.pagado, t.saldo, c.estado]; }) };
  if (id === 'proveedores') return { cols: [C_('Código'), C_('Nombre'), C_('DNI/RUC'), C_('Teléfono'), C_('Especies'), C_('Total comprado', 'money'), C_('Total pagado', 'money'), C_('Saldo', 'money'), C_('Estado')], rows: S.proveedores.map(p => { const t = totalesProveedor(p.id); return [p.codigo, p.nombre, p.doc, p.telefono, (p.especies || []).map(espNombre).join(' / '), t.comprado, t.pagado, t.saldo, p.estado]; }) };
  if (id === 'gastos') return { cols: [C_('Fecha', 'fecha'), C_('N.º'), C_('Categoría'), C_('Descripción'), C_('Importe', 'money'), C_('Método'), C_('Comprobante'), C_('Usuario'), C_('Estado')], rows: S.gastos.slice().sort((a, b) => a.ts.localeCompare(b.ts)).map(g => [g.fecha, g.numero, g.categoria, g.descripcion, g.monto, metLabel(g.metodo), g.comprobante, g.usuario, g.estado]) };
  if (id === 'movcaja') return { cols: [C_('Fecha y hora', 'ts'), C_('N.º'), C_('Concepto'), C_('Categoría'), C_('Tipo'), C_('Método'), C_('Importe', 'money'), C_('Usuario'), C_('Documento')], rows: S.movCaja.slice().sort((a, b) => a.ts.localeCompare(b.ts)).map(m => [m.ts, m.numero, m.concepto, m.categoria, m.tipo, metLabel(m.metodo), m.monto, m.usuario, m.docNumero]) };
  return null;
}
function exportarReporte(id, nom) {
  let rep;
  if (nom === 'reporte') { const f = FL('reportes'); rep = REPORTES.find(r => r.id === (f.rep || REPORTES[0].id)).run(filtrosRep()); nom = f.rep || REPORTES[0].id; }
  else rep = repExtra(id) || (REPORTES.find(r => r.id === id) || {}).run && REPORTES.find(r => r.id === id).run(FILTROS_DEF());
  if (!rep) { toast('No hay datos para exportar.', 'err'); return; }
  descargar(nom + '-' + hoy() + '.csv', aCSV(rep));
}

/* ================= CAJA ================= */
VIEWS.caja = {
  acciones() { return exp('movcaja', 'movimientos-de-caja'); },
  render() {
    const c = cajaAbierta(), tab = ui.sel.cajaTab || 'mov'; let top;
    if (!c) {
      const ult = S.cajas.filter(x => x.estado === 'cerrada').pop();
      top = `<div class="card cajacard cerr"><div><h2>La caja está cerrada</h2><p>Para registrar cobros, pagos y gastos primero abre la caja con el efectivo que hay al comenzar.</p></div>${puede('caja.operar') ? btn('Abrir caja', 'abrirCaja', '', 'primary lg') : '<p class="mut">Solo el cajero o el administrador pueden abrir la caja.</p>'}</div>${ult ? `<p class="mut sm">Último cierre: ${esc(ult.numero)} el ${fts(ult.cierre.ts)} · contado ${fm(ult.cierre.contado)} · diferencia ${fm(ult.cierre.diferencia)}</p>` : ''}`;
    } else {
      const s = saldosCaja(c);
      top = `<div class="card cajacard"><div><h2>Caja ${esc(c.numero)} abierta</h2><p>Desde ${fts(c.ts)} · responsable ${esc(c.usuario)}</p></div>${puede('caja.operar') ? `<div class="pa">${btn(ico('mas') + 'Ingreso', 'movCaja', 'data-t="ingreso"', 'ghost')}${btn('Egreso o retiro', 'movCaja', 'data-t="egreso"', 'ghost')}${btn('Arqueo', 'arqueo', '', 'ghost')}${btn('Cerrar caja', 'cerrarCaja', '', 'primary')}</div>` : ''}</div>
      <section class="kgrid"><div class="kpi k-main"><span>Efectivo esperado en caja</span><b>${fm(s.esperado)}</b><small>Inicial ${fm(s.inicial)} + ingresos ${fm(s.ingEf)} − egresos ${fm(s.egEf)}</small></div>${kpi('Transferencias bancarias (neto)', fm(s.netoTr), { sub: 'Ingresos ' + fm(s.ingTr) + ' · egresos ' + fm(s.egTr) })}${kpi('Billeteras digitales (neto)', fm(s.netoBi), { sub: 'Ingresos ' + fm(s.ingBi) + ' · egresos ' + fm(s.egBi) })}</section><p class="mut sm">Transferencias y billeteras se muestran aparte: no son dinero físico en la caja.</p>`;
    }
    const tabs = `<div class="tabs" role="tablist">${[['mov', 'Movimientos'], ['hist', 'Historial de cajas']].map(([k, t]) => `<button role="tab" class="${tab === k ? 'on' : ''}" aria-selected="${tab === k}" data-act="cajaTab" data-t="${k}">${t}</button>`).join('')}</div>`;
    const filtros = tab === 'mov' ? `<div class="filtros">${filtro('caja', 'q', 'Buscar', 'q')}${filtro('caja', 'tipo', 'Tipo', 'sel', [['ingreso', 'Ingresos'], ['egreso', 'Egresos']])}${filtro('caja', 'metodo', 'Método', 'sel', OPT_MET())}${filtro('caja', 'cat', 'Categoría', 'sel', [...new Set(S.movCaja.map(m => m.categoria))])}${F_RANGO('caja')}${btn('Limpiar', 'limpiar', 'data-m="caja"', 'ghost sm')}</div>` : '';
    return top + tabs + filtros + `<div id="res">${this.res()}</div>`;
  },
  res() {
    if ((ui.sel.cajaTab || 'mov') === 'hist') {
      const rows = S.cajas.slice().reverse();
      return tabla('cajas', [{ t: 'Caja', f: c => `<b>${c.numero}</b>` }, { t: 'Apertura', f: c => fts(c.ts) }, { t: 'Responsable', f: c => esc(c.usuario) }, { t: 'Saldo inicial', cls: 'r', f: c => fm(c.saldoInicial) }, { t: 'Cierre', f: c => c.cierre ? fts(c.cierre.ts) : '—' }, { t: 'Esperado', cls: 'r', f: c => c.cierre ? fm(c.cierre.esperado) : fm(saldosCaja(c).esperado) }, { t: 'Contado', cls: 'r', f: c => c.cierre ? fm(c.cierre.contado) : '—' }, { t: 'Diferencia', cls: 'r', f: c => c.cierre ? `<b class="${Math.abs(c.cierre.diferencia) > 0.005 ? 'badc' : ''}">${fm(c.cierre.diferencia)}</b>` : '—' }, { t: 'Estado', f: c => estPill(c.estado) }], rows, { fila: c => `class="click" data-act="cajaDet" data-id="${c.id}" tabindex="0"`, vacio: 'Aún no se abrió ninguna caja.' });
    }
    const f = FL('caja');
    const rows = S.movCaja.filter(m => (!f.tipo || m.tipo === f.tipo) && (!f.metodo || m.metodo === f.metodo) && (!f.cat || m.categoria === f.cat) && enR(m.fecha, f.desde, f.hasta) && q_(f.q, m.concepto, m.categoria, m.docNumero, m.usuario, m.numero)).sort((a, b) => b.ts.localeCompare(a.ts));
    const ing = sum(rows.filter(m => m.tipo === 'ingreso'), m => m.monto), eg = sum(rows.filter(m => m.tipo === 'egreso'), m => m.monto);
    return tabla('movcaja', [{ t: 'Fecha y hora', f: m => fts(m.ts) }, { t: 'N.º', f: m => m.numero || '' }, { t: 'Concepto', f: m => esc(m.concepto) }, { t: 'Categoría', f: m => esc(m.categoria) }, { t: 'Método', f: m => pill(metLabel(m.metodo).split(' ')[0], m.metodo === 'efectivo' ? 'ok' : 'info') },
      { t: 'Importe', cls: 'r', f: m => `<b class="${m.tipo === 'ingreso' ? 'pos' : 'neg'}">${m.tipo === 'ingreso' ? '+' : '−'}${fm(m.monto)}</b>` }, { t: 'Usuario', f: m => esc(m.usuario) }, { t: 'Documento', f: m => esc(m.docNumero || '—') }],
      rows, { per: 15, tot: ['Ingresos ' + fm(ing) + ' · Egresos ' + fm(eg), '', '', '', '', `<b>${fm(ing - eg)}</b>`, '', ''], vacio: 'No hay movimientos de caja.' });
  }
};
ACT.cajaTab = el => { ui.sel.cajaTab = el.dataset.t; ui.pg = {}; renderVista(); };
ACT.abrirCaja = () => {
  const ult = S.cajas.filter(x => x.estado === 'cerrada').pop();
  modal('Abrir caja', `<div class="g2">${fld('Saldo inicial en efectivo (S/)', money('saldoInicial', ult ? ult.cierre.contado : '0', 'required'), { req: 1, hint: ult ? 'Propuesto: efectivo contado en el último cierre.' : 'Cuenta el efectivo que hay ahora en caja.' })}${fld('Fecha', fecha('fecha'))}</div>${fld('Observaciones', txt('obs'))}`, { ancho: 'sm', ok: 'Abrir caja', onOk: fd => { const c = abrirCaja({ saldoInicial: fv(fd, 'saldoInicial'), fecha: fv(fd, 'fecha'), obs: fv(fd, 'obs') }); return 'Caja ' + c.numero + ' abierta.'; } });
};
ACT.movCaja = el => {
  const ing = el.dataset.t === 'ingreso';
  modal(ing ? 'Registrar otro ingreso' : 'Registrar egreso o retiro', `<div class="g2">${fld('Categoría', sel('categoria', ing ? ['Otros ingresos'] : ['Retiro autorizado', 'Otros egresos'], ''), { req: 1 })}${fld('Fecha', fecha('fecha'))}${fld('Importe (S/)', money('monto', '', 'required'), { req: 1 })}${fld('Método', sel('metodo', OPT_MET(), 'efectivo'))}</div>${fld('Concepto', inp('concepto', '', 'required placeholder="' + (ing ? 'Ej.: aporte del propietario' : 'Ej.: retiro del propietario') + '"'), { req: 1 })}${!ing ? '<p class="mut sm">Los pagos a proveedores se registran en Cuentas por pagar, y los gastos en Gastos operativos, para que se reflejen en los reportes.</p>' : '<p class="mut sm">Los cobros de ventas se registran en Ventas o Cuentas por cobrar, para no duplicarlos.</p>'}`, {
    ancho: 'sm', ok: 'Registrar', onOk: fd => { movimientoManual({ tipo: ing ? 'ingreso' : 'egreso', categoria: fv(fd, 'categoria'), concepto: fv(fd, 'concepto'), monto: fv(fd, 'monto'), metodo: fv(fd, 'metodo'), fecha: fv(fd, 'fecha') }); return 'Movimiento registrado.'; }
  });
};
function difBox(esp) { return `<div class="totbox"><div><span>Efectivo esperado</span><b>${fm(esp)}</b></div><div><span>Dinero contado</span><b id="dContado">—</b></div><div class="t"><span>Diferencia (contado − esperado)</span><b id="dDif">—</b></div></div>`; }
function montarDif(w, esp) { const i = $('#f_contado', w), upd = () => { const v = i.value === '' ? null : r2(num(i.value)); $('#dContado', w).textContent = v === null ? '—' : fm(v); const d = v === null ? null : r2(v - esp); const e = $('#dDif', w); e.textContent = d === null ? '—' : fm(d); e.className = d === null || Math.abs(d) < 0.005 ? '' : (d < 0 ? 'badc' : 'warnc'); }; i.addEventListener('input', upd); upd(); }
ACT.arqueo = () => { const c = cajaAbierta(), esp = saldosCaja(c).esperado; modal('Arqueo de caja', `<p class="sm">Cuenta el efectivo físico y compáralo con lo que registra el sistema. El arqueo no cierra la caja.</p>${difBox(esp)}${fld('Dinero contado (S/)', money('contado', '', 'required'), { req: 1 })}${fld('Observaciones', txt('obs'))}`, { ancho: 'sm', ok: 'Guardar arqueo', onMount: w => montarDif(w, esp), onOk: fd => { const a = arqueoCaja({ contado: fv(fd, 'contado'), obs: fv(fd, 'obs') }); return 'Arqueo guardado. Diferencia: ' + fm(a.diferencia); } }); };
ACT.cerrarCaja = () => { const c = cajaAbierta(), s = saldosCaja(c); modal('Cerrar caja ' + c.numero, `<p class="sm">Efectivo: inicial ${fm(s.inicial)} + ingresos ${fm(s.ingEf)} − egresos ${fm(s.egEf)}. Transferencias netas ${fm(s.netoTr)} y billeteras netas ${fm(s.netoBi)} no entran en el conteo físico.</p>${difBox(s.esperado)}${fld('Dinero contado (S/)', money('contado', '', 'required'), { req: 1 })}${fld('Observaciones', txt('obs'), { hint: 'Obligatorias si hay diferencia.' })}`, { ancho: 'sm', ok: 'Cerrar caja', peligro: true, onMount: w => montarDif(w, s.esperado), onOk: fd => { const x = cerrarCaja({ contado: fv(fd, 'contado'), obs: fv(fd, 'obs') }); return 'Caja cerrada. Diferencia: ' + fm(x.cierre.diferencia); } }); };
ACT.cajaDet = el => {
  const c = S.cajas.find(x => x.id === el.dataset.id), s = saldosCaja(c), ms = S.movCaja.filter(m => m.cajaId === c.id);
  modal('Caja ' + c.numero, `<div class="datos">${dato('Apertura', fts(c.ts))}${dato('Responsable', esc(c.usuario))}${dato('Estado', estPill(c.estado))}${dato('Movimientos', ms.length)}${c.cierre ? dato('Cierre', fts(c.cierre.ts)) : ''}${c.obs ? dato('Observación de apertura', esc(c.obs)) : ''}</div>
  <div class="totbox"><div><span>Saldo inicial</span><b>${fm(s.inicial)}</b></div><div><span>Ingresos en efectivo</span><b>${fm(s.ingEf)}</b></div><div><span>Egresos en efectivo</span><b>${fm(s.egEf)}</b></div><div class="t"><span>Efectivo esperado</span><b>${fm(s.esperado)}</b></div>${c.cierre ? `<div><span>Contado al cierre</span><b>${fm(c.cierre.contado)}</b></div><div><span>Diferencia</span><b class="${Math.abs(c.cierre.diferencia) > 0.005 ? 'badc' : ''}">${fm(c.cierre.diferencia)}</b></div>` : ''}<div><span>Transferencias (neto)</span><b>${fm(s.netoTr)}</b></div><div><span>Billeteras (neto)</span><b>${fm(s.netoBi)}</b></div></div>
  ${c.cierre && c.cierre.obs ? `<p class="sm"><b>Observación del cierre:</b> ${esc(c.cierre.obs)}</p>` : ''}<h3 class="sub3">Arqueos</h3>${c.arqueos.length ? `<ul class="hist">${c.arqueos.map(a => `<li><span>${fts(a.ts)}</span><b>${fm(a.diferencia)}</b><span>esperado ${fm(a.esperado)} · contado ${fm(a.contado)} · ${esc(a.usuario)}${a.obs ? ' · ' + esc(a.obs) : ''}</span></li>`).join('')}</ul>` : '<p class="mut">Sin arqueos intermedios.</p>'}`, { ancho: 'lg', sinOk: true });
};

/* ================= CUENTAS POR COBRAR / PAGAR ================= */
const rangoVenc = f => { const h = hoy(), lim = addDays(h, S.config.diasAlerta); return v => !f.venc || (f.venc === 'vencida' ? v.venc && v.venc < h : f.venc === 'proxima' ? v.venc && v.venc >= h && v.venc <= lim : true); };
VIEWS.cobrar = {
  acciones() { return exp('cobrar', 'cuentas-por-cobrar'); },
  render() {
    const V = S.ventas.filter(v => v.estado === 'activa' && saldoVenta(v) > 0.005), h = hoy(), venc = V.filter(v => v.venc && v.venc < h);
    return `<section class="kgrid sm">${kpi('Total por cobrar', fm(sum(V, saldoVenta)), { sub: V.length + ' ventas con saldo', cls: 'k-main' })}${kpi('Vencido', fm(sum(venc, saldoVenta)), { sub: venc.length + ' ventas', cls: venc.length ? 'warn' : '' })}${kpi('Vence en ' + S.config.diasAlerta + ' días', fm(sum(V.filter(v => v.venc && v.venc >= h && v.venc <= addDays(h, S.config.diasAlerta)), saldoVenta)), {})}${kpi('Clientes con deuda', new Set(V.map(v => v.clienteId)).size, {})}</section>
    <div class="filtros">${filtro('cobrar', 'q', 'Buscar', 'q')}${filtro('cobrar', 'cliente', 'Cliente', 'sel', S.clientes.map(c => [c.id, c.nombre]))}${filtro('cobrar', 'estado', 'Estado', 'sel', ['pendiente', 'parcial', 'vencida', 'pagada'])}${filtro('cobrar', 'venc', 'Vencimiento', 'sel', [['vencida', 'Vencidas'], ['proxima', 'Próximas a vencer']])}${F_RANGO('cobrar')}${btn('Limpiar', 'limpiar', 'data-m="cobrar"', 'ghost sm')}</div><div id="res">${this.res()}</div>`;
  },
  res() {
    const f = FL('cobrar'), rv = rangoVenc(f);
    const rows = S.ventas.filter(v => v.estado === 'activa' && v.tipoPago === 'credito' || (v.estado === 'activa' && saldoVenta(v) > 0.005)).filter(v => (f.estado ? estadoVenta(v) === f.estado : saldoVenta(v) > 0.005) && (!f.cliente || v.clienteId === f.cliente) && rv(v) && enR(v.fecha, f.desde, f.hasta) && q_(f.q, v.numero, clienteNombre(v.clienteId))).sort((a, b) => (a.venc || '9').localeCompare(b.venc || '9'));
    return tabla('cobrar', [{ t: 'Cliente', f: v => `<b>${esc(clienteNombre(v.clienteId))}</b>` }, { t: 'Venta', f: v => v.numero }, { t: 'Fecha', f: v => fdate(v.fecha) }, { t: 'Importe', cls: 'r', f: v => fm(v.total) }, { t: 'Adelanto', cls: 'r', f: v => fm(sum(S.cobros.filter(c => c.ventaId === v.id && c.estado === 'activo' && c.tipo === 'inicial'), c => c.monto)) }, { t: 'Total abonado', cls: 'r', f: v => fm(cobradoVenta(v)) }, { t: 'Saldo', cls: 'r', f: v => `<b>${fm(saldoVenta(v))}</b>` },
      { t: 'Vence', f: v => v.venc ? fdate(v.venc) : '—' }, { t: 'Atraso', cls: 'r', f: v => diasAtraso(v.venc) && saldoVenta(v) > 0.005 ? `<b class="badc">${diasAtraso(v.venc)} d</b>` : '—' }, { t: 'Estado', f: v => estPill(estadoVenta(v)) },
      { t: '', f: v => saldoVenta(v) > 0.005 && puede('cobro.crear') ? `<button class="btn sm primary" data-act="abonarVenta" data-id="${v.id}">Abonar</button>` : '' }], rows, { fila: v => `class="click" data-act="venta" data-id="${v.id}" tabindex="0"`, tot: ['Total', '', '', fm(sum(rows, v => v.total)), '', fm(sum(rows, cobradoVenta)), fm(sum(rows, saldoVenta)), '', '', '', ''], vacio: 'No hay cuentas por cobrar con esos filtros.' });
  }
};
VIEWS.pagar = {
  acciones() { return exp('pagar', 'cuentas-por-pagar'); },
  render() {
    const C = S.compras.filter(c => c.estado === 'activa' && saldoCompra(c) > 0.005), h = hoy(), venc = C.filter(c => c.venc && c.venc < h);
    return `<section class="kgrid sm">${kpi('Total por pagar', fm(sum(C, saldoCompra)), { sub: C.length + ' compras con saldo', cls: 'k-main' })}${kpi('Vencido', fm(sum(venc, saldoCompra)), { sub: venc.length + ' compras', cls: venc.length ? 'warn' : '' })}${kpi('Vence en ' + S.config.diasAlerta + ' días', fm(sum(C.filter(c => c.venc && c.venc >= h && c.venc <= addDays(h, S.config.diasAlerta)), saldoCompra)), {})}${kpi('Proveedores con deuda', new Set(C.map(c => c.proveedorId)).size, {})}</section>
    <div class="filtros">${filtro('pagar', 'q', 'Buscar', 'q')}${filtro('pagar', 'proveedor', 'Proveedor', 'sel', S.proveedores.map(p => [p.id, p.nombre]))}${filtro('pagar', 'estado', 'Estado', 'sel', ['pendiente', 'parcial', 'vencida', 'pagada'])}${filtro('pagar', 'venc', 'Vencimiento', 'sel', [['vencida', 'Vencidas'], ['proxima', 'Próximas a vencer']])}${F_RANGO('pagar')}${btn('Limpiar', 'limpiar', 'data-m="pagar"', 'ghost sm')}</div><div id="res">${this.res()}</div>`;
  },
  res() {
    const f = FL('pagar'), rv = rangoVenc(f);
    const rows = S.compras.filter(c => c.estado === 'activa' && (f.estado ? estadoCompra(c) === f.estado : saldoCompra(c) > 0.005) && (!f.proveedor || c.proveedorId === f.proveedor) && rv(c) && enR(c.fecha, f.desde, f.hasta) && q_(f.q, c.numero, provNombre(c.proveedorId))).sort((a, b) => (a.venc || '9').localeCompare(b.venc || '9'));
    return tabla('pagar', [{ t: 'Proveedor', f: c => `<b>${esc(provNombre(c.proveedorId))}</b>` }, { t: 'Compra', f: c => c.numero }, { t: 'Fecha', f: c => fdate(c.fecha) }, { t: 'Importe', cls: 'r', f: c => fm(c.total) }, { t: 'Abonado', cls: 'r', f: c => fm(pagadoCompra(c)) }, { t: 'Saldo', cls: 'r', f: c => `<b>${fm(saldoCompra(c))}</b>` },
      { t: 'Vence', f: c => c.venc ? fdate(c.venc) : '—' }, { t: 'Atraso', cls: 'r', f: c => diasAtraso(c.venc) && saldoCompra(c) > 0.005 ? `<b class="badc">${diasAtraso(c.venc)} d</b>` : '—' }, { t: 'Estado', f: c => estPill(estadoCompra(c)) },
      { t: '', f: c => saldoCompra(c) > 0.005 && puede('compra.pagar') ? `<button class="btn sm primary" data-act="pagarCompra" data-id="${c.id}">Pagar</button>` : '' }], rows, { fila: c => `class="click" data-act="compra" data-id="${c.id}" tabindex="0"`, tot: ['Total', '', '', fm(sum(rows, c => c.total)), fm(sum(rows, pagadoCompra)), fm(sum(rows, saldoCompra)), '', '', '', ''], vacio: 'No hay cuentas por pagar con esos filtros.' });
  }
};

/* ================= GASTOS ================= */
VIEWS.gastos = {
  acciones() { return (puede('gasto.crear') ? btn(ico('mas') + 'Nuevo gasto', 'nuevoGasto', '', 'primary') : '') + exp('gastos', 'gastos'); },
  render() {
    const R = rangoPeriodo('mes'), c = calc(R.desde, R.hasta);
    return `<section class="kgrid sm">${kpi('Gastos del mes', fm(c.gastos), { sub: fm(c.gastosGenerales) + ' generales · ' + fm(c.gastosAtribuidos) + ' cargados a animales', cls: 'k-main' })}${kpi('Total registrado', fm(sum(S.gastos.filter(g => g.estado === 'activo'), g => g.monto)), { sub: S.gastos.filter(g => g.estado === 'activo').length + ' gastos' })}</section>
    <div class="filtros">${filtro('gastos', 'q', 'Buscar', 'q')}${filtro('gastos', 'cat', 'Categoría', 'sel', S.config.catGastos)}${filtro('gastos', 'metodo', 'Método', 'sel', OPT_MET())}${filtro('gastos', 'estado', 'Estado', 'sel', [['activo', 'Vigentes'], ['anulado', 'Anulados']])}${F_RANGO('gastos')}${btn('Limpiar', 'limpiar', 'data-m="gastos"', 'ghost sm')}</div><div id="res">${this.res()}</div>`;
  },
  res() {
    const f = FL('gastos'); const rows = S.gastos.filter(g => (!f.cat || g.categoria === f.cat) && (!f.metodo || g.metodo === f.metodo) && (!f.estado || g.estado === f.estado) && enR(g.fecha, f.desde, f.hasta) && q_(f.q, g.descripcion, g.numero, g.categoria, g.comprobante, provNombre(g.proveedorId))).sort((a, b) => b.ts.localeCompare(a.ts)); const act = rows.filter(g => g.estado === 'activo');
    return tabla('gastos', [{ t: 'Fecha', f: g => fdate(g.fecha) }, { t: 'N.º', f: g => g.numero }, { t: 'Categoría', f: g => esc(g.categoria) }, { t: 'Descripción', f: g => esc(g.descripcion) + (g.atrib.tipo === 'lote' ? `<small class="sub">Cargado a ${esc((L(g.atrib.loteId) || {}).codigo)}</small>` : '') }, { t: 'Método', f: g => esc(metLabel(g.metodo).split(' ')[0]) }, { t: 'Importe', cls: 'r', f: g => `<b>${fm(g.monto)}</b>` }, { t: 'Usuario', f: g => esc(g.usuario) }, { t: 'Estado', f: g => estPill(g.estado) }],
      rows, { fila: g => `class="click" data-act="gasto" data-id="${g.id}" tabindex="0"`, tot: ['Total vigente', '', '', '', '', fm(sum(act, g => g.monto)), '', ''], vacio: 'Aún no hay gastos registrados.' });
  }
};
ACT.nuevoGasto = () => {
  const lotes = S.lotes.filter(l => l.cantDisp > 0).sort((a, b) => a.codigo.localeCompare(b.codigo));
  modal('Nuevo gasto', `<div class="g2">${fld('Categoría', sel('categoria', S.config.catGastos, ''), { req: 1 })}${fld('Fecha', fecha('fecha'))}${fld('Importe (S/)', money('monto', '', 'required'), { req: 1 })}${fld('Método de pago', sel('metodo', OPT_MET(), 'efectivo'))}</div>${fld('Descripción', inp('descripcion', '', 'required'), { req: 1 })}
  <div class="g2">${fld('Proveedor (opcional)', sel('proveedorId', OPT_PRV(), '', '', 'Sin proveedor'))}${fld('N.º de comprobante (opcional)', inp('comprobante', ''))}</div>
  ${fld('Cargar este gasto al costo de un animal o lote (opcional)', sel('loteId', lotes.map(l => [l.id, l.codigo + ' · ' + espNombre(l.especie) + (l.raza ? ' ' + l.raza : '') + ' · ' + l.cantDisp + ' u.']), '', '', 'No, es un gasto general'), { hint: 'Si lo eliges, el gasto pasa a formar parte del costo de esos animales y se resta de la ganancia solo cuando se vendan. Así no se cuenta dos veces.' })}
  ${fld('Adjuntar imagen del comprobante (opcional, máx. 500 KB)', `<input type="file" accept="image/*" id="f_adjarch"><input type="hidden" name="adj" id="f_adj">`)}${fld('Observaciones', txt('obs'))}${cajaAbierta() ? '' : '<p class="aviso warn inl">La caja está cerrada. Ábrela para registrar gastos pagados.</p>'}`, {
    ancho: 'lg', ok: 'Registrar gasto', onMount: w => { const a = $('#f_adjarch', w); a.addEventListener('change', () => { const fl = a.files[0]; if (!fl) { $('#f_adj', w).value = ''; return; } if (fl.size > 500 * 1024) { toast('El archivo supera los 500 KB. Elige una imagen más liviana.', 'err'); a.value = ''; $('#f_adj', w).value = ''; return; } const rd = new FileReader(); rd.onload = () => { $('#f_adj', w).value = JSON.stringify({ n: fl.name, d: rd.result }); }; rd.readAsDataURL(fl); }); },
    onOk: fd => { let adj = null; try { adj = fd.get('adj') ? JSON.parse(fd.get('adj')) : null; } catch (e) { } const g = registrarGasto({ categoria: fv(fd, 'categoria'), fecha: fv(fd, 'fecha'), monto: fv(fd, 'monto'), metodo: fv(fd, 'metodo'), descripcion: fv(fd, 'descripcion'), proveedorId: fv(fd, 'proveedorId'), comprobante: fv(fd, 'comprobante'), loteId: fv(fd, 'loteId'), adjunto: adj, obs: fv(fd, 'obs') }); return { msg: 'Gasto ' + g.numero + ' registrado.', luego: () => ACT.comp({ dataset: { t: 'gasto', id: g.id } }) }; }
  });
};
ACT.gasto = el => {
  const g = S.gastos.find(x => x.id === el.dataset.id); if (!g) return; const l = g.atrib.tipo === 'lote' ? L(g.atrib.loteId) : null;
  const pie = (g.estado === 'activo' && puede('anular') ? btn('Anular gasto', 'anularGasto', `data-id="${g.id}"`, 'danger ghost') : '') + btn('Comprobante', 'comp', `data-t="gasto" data-id="${g.id}"`, 'ghost');
  modal('Gasto ' + g.numero, `${g.estado === 'anulado' ? `<p class="aviso warn inl">Anulado el ${fts(g.fechaAnul)}. Motivo: ${esc(g.motivoAnul)}</p>` : ''}<div class="datos">${dato('Fecha', fdate(g.fecha))}${dato('Categoría', esc(g.categoria))}${dato('Importe', fm(g.monto))}${dato('Método', esc(metLabel(g.metodo)))}${dato('Proveedor', esc(g.proveedorId ? provNombre(g.proveedorId) : '—'))}${dato('Comprobante', esc(g.comprobante || '—'))}${dato('Registrado por', esc(g.usuario))}${dato('Tratamiento contable', l ? 'Costo de ' + esc(l.codigo) : 'Gasto general')}</div><p class="sm">${esc(g.descripcion)}</p>${g.obs ? `<p class="sm"><b>Observaciones:</b> ${esc(g.obs)}</p>` : ''}${g.adjunto ? `<h3 class="sub3">Adjunto: ${esc(g.adjunto.n)}</h3><img class="fotoimg" src="${esc(g.adjunto.d)}" alt="Comprobante adjunto">` : ''}`, { ancho: 'lg', sinOk: true, pie });
};
ACT.anularGasto = el => { const g = S.gastos.find(x => x.id === el.dataset.id); confirmar('Anular gasto ' + g.numero, 'Se devolverán ' + fm(g.monto) + ' a la caja (reversión registrada) y el gasto dejará de contar en los reportes. Queda en el historial.', m => { anularGasto(g.id, m); return { msg: 'Gasto anulado.' }; }, { motivo: 1, ok: 'Anular gasto' }); };

/* ================= CRIANZA Y SANIDAD ================= */
VIEWS.crianza = {
  acciones() { return puede('crianza.crear') ? btn(ico('mas') + 'Registrar evento', 'nuevoEvento', '', 'primary') + exp('mortalidad', 'mortalidad-y-nacimientos') : exp('mortalidad', 'mortalidad-y-nacimientos'); },
  render() {
    const al = alertas(), tab = ui.sel.criTab || 'ev', h = hoy(); const R = rangoPeriodo('mes');
    const nac = sum(S.eventos.filter(e => e.tipo === 'nacimiento' && enR(e.fecha, R.desde, R.hasta)), e => e.cantidad), mor = sum(S.eventos.filter(e => ['muerte', 'baja'].includes(e.tipo) && enR(e.fecha, R.desde, R.hasta)), e => e.cantidad);
    const k = `<section class="kgrid sm">${kpi('Controles próximos o vencidos', al.sanitarias.length, { sub: al.sanitarias.filter(e => e.proxFecha < h).length + ' ya vencidos', cls: al.sanitarias.some(e => e.proxFecha < h) ? 'warn' : '' })}${kpi('Sin control hace ' + S.config.diasControl + '+ días', al.sinControl.length, { sub: 'Recordatorio de revisión' })}${kpi('Nacimientos del mes', nac)}${kpi('Fallecidos o bajas del mes', mor)}</section>`;
    const tabs = `<div class="tabs" role="tablist">${[['ev', 'Eventos registrados'], ['pend', 'Controles pendientes']].map(([t, n]) => `<button role="tab" class="${tab === t ? 'on' : ''}" aria-selected="${tab === t}" data-act="criTab" data-t="${t}">${n}</button>`).join('')}</div>`;
    const fil = tab === 'ev' ? `<div class="filtros">${filtro('crianza', 'q', 'Buscar', 'q')}${filtro('crianza', 'tipo', 'Tipo de evento', 'sel', Object.entries(TIPOS_EVENTO))}${filtro('crianza', 'especie', 'Especie', 'sel', OPT_ESP())}${F_RANGO('crianza')}${btn('Limpiar', 'limpiar', 'data-m="crianza"', 'ghost sm')}</div>` : '';
    return k + tabs + fil + `<div id="res">${this.res()}</div><p class="mut sm nota">Las alertas son recordatorios de fechas registradas. No son diagnósticos veterinarios: ante cualquier duda sobre la salud de un animal consulta a un veterinario.</p>`;
  },
  res() {
    if ((ui.sel.criTab || 'ev') === 'pend') {
      const al = alertas(), h = hoy();
      const a = tabla('criPend', [{ t: 'Fecha del control', f: e => `<b class="${e.proxFecha < h ? 'badc' : ''}">${fdate(e.proxFecha)}</b>` }, { t: 'Animal o lote', f: e => esc(e.codigo) }, { t: 'Tipo', f: e => TIPOS_EVENTO[e.tipo] }, { t: 'Detalle previo', f: e => esc(e.detalle) }, { t: 'Estado', f: e => e.proxFecha < h ? pill('Vencido', 'bad') : pill('Próximo', 'info') }, { t: '', f: e => puede('crianza.crear') ? `<button class="btn sm primary" data-act="atender" data-id="${e.id}">Marcar atendido</button>` : '' }], al.sanitarias, { vacio: 'No hay controles próximos ni vencidos.' });
      const b = al.sinControl.length ? `<h3 class="sub3">Sin control sanitario registrado hace ${S.config.diasControl} días o más</h3>` + tabla('criSin', [{ t: 'Código', f: x => esc(x.lote.codigo) }, { t: 'Animal', f: x => esc(espNombre(x.lote.especie) + ' ' + (x.lote.raza || '')) }, { t: 'Existencias', cls: 'r', f: x => fi(x.lote.cantDisp) }, { t: 'Días', cls: 'r', f: x => x.dias }, { t: 'Referencia', f: x => x.tiene ? 'Último control registrado' : 'Desde el ingreso' }, { t: '', f: x => puede('crianza.crear') ? `<button class="btn sm ghost" data-act="evLote" data-id="${x.lote.id}">Registrar control</button>` : '' }], al.sinControl, { per: 8 }) : '';
      return a + b;
    }
    const f = FL('crianza'); const rows = S.eventos.filter(e => (!f.tipo || e.tipo === f.tipo) && (!f.especie || e.especie === f.especie) && enR(e.fecha, f.desde, f.hasta) && q_(f.q, e.codigo, e.detalle, e.responsable)).sort((a, b) => b.ts.localeCompare(a.ts));
    return tabla('eventos', [{ t: 'Fecha', f: e => fdate(e.fecha) }, { t: 'Evento', f: e => pill(TIPOS_EVENTO[e.tipo], ['muerte', 'baja', 'enfermedad'].includes(e.tipo) ? 'bad' : e.tipo === 'nacimiento' ? 'ok' : 'info') }, { t: 'Animal o lote', f: e => esc(e.codigo || espNombre(e.especie)) }, { t: 'Cant.', cls: 'r', f: e => e.cantidad ? fi(e.cantidad) : '' }, { t: 'Detalle', f: e => esc(e.detalle) + (e.pesoKg ? ` · ${fi(e.pesoKg)} kg` : '') }, { t: 'Próx. control', f: e => e.proxFecha ? (e.atendido ? 'Atendido' : fdate(e.proxFecha)) : '' }, { t: 'Responsable', f: e => esc(e.responsable) }], rows, { fila: e => `class="click" data-act="evento" data-id="${e.id}" tabindex="0"`, vacio: 'Aún no hay eventos de crianza.' });
  }
};
ACT.criTab = el => { ui.sel.criTab = el.dataset.t; ui.pg = {}; renderVista(); };
ACT.atender = el => { atenderEvento(el.dataset.id); toast('Control marcado como atendido.'); renderVista(); };
ACT.evLote = el => ACT.nuevoEvento({ dataset: { lote: el.dataset.id, tipo: 'control' } });
ACT.evento = el => {
  const e = S.eventos.find(x => x.id === el.dataset.id); if (!e) return;
  const pie = (puede('eliminar') && EVENTOS_INFO.includes(e.tipo) ? btn('Eliminar registro', 'elimEvento', `data-id="${e.id}"`, 'danger ghost') : '') + (e.proxFecha && !e.atendido && puede('crianza.crear') ? btn('Marcar control atendido', 'atender', `data-id="${e.id}"`, 'primary') : '');
  modal(TIPOS_EVENTO[e.tipo], `<div class="datos">${dato('Fecha', fdate(e.fecha))}${dato('Animal o lote', esc(e.codigo || '—'))}${dato('Cantidad', e.cantidad ? fi(e.cantidad) : '—')}${dato('Responsable', esc(e.responsable))}${dato('Próximo control', e.proxFecha ? fdate(e.proxFecha) + (e.atendido ? ' (atendido)' : '') : '—')}${dato('Registrado por', esc(e.usuario))}</div><p class="sm">${esc(e.detalle) || '<span class="mut">Sin detalle.</span>'}</p>`, { sinOk: true, pie, ancho: 'md' });
};
ACT.elimEvento = el => { const e = S.eventos.find(x => x.id === el.dataset.id); confirmar('Eliminar registro', 'Se eliminará este registro de crianza. No afecta el inventario.', () => { eliminarEvento(e.id); return { msg: 'Registro eliminado.' }; }, { ok: 'Eliminar', escribir: 'ELIMINAR' }); };
ACT.nuevoEvento = el => {
  const pre = (el && el.dataset) || {}; const lotes = S.lotes.filter(l => l.cantDisp > 0).sort((a, b) => a.codigo.localeCompare(b.codigo)); const ra = S.config.especies[0];
  const sh = (t, inner) => `<div data-t="${t}">${inner}</div>`;
  modal('Registrar evento de crianza', `<div class="g2">${fld('Tipo de evento', sel('tipo', Object.entries(TIPOS_EVENTO), pre.tipo || 'vacuna'), { req: 1 })}${fld('Fecha', fecha('fecha'))}</div>
  ${sh('nacimiento', `<div class="g2">${fld('Especie', sel('especie', OPT_ESP(), ra.id))}${fld('Raza', inp('raza', '', 'list="dl_raza4"') + '<datalist id="dl_raza4"></datalist>')}${fld('Sexo', sel('sexo', ['macho', 'hembra', 'mixto'], 'mixto'))}${fld('Cantidad de crías', inp('cantidad_n', '1', 'type="number" min="1" step="1"'))}${fld('Costo por cría (S/)', money('costoUnit', '0'))}${fld('Corral', inp('ubicacion', S.config.ubicaciones[0] || '', 'list="dl_ubic"') + hintUbic())}</div><label class="chk"><input type="checkbox" name="individual" id="f_individual"> Registrar cada cría con su propio código</label>`)}
  ${sh('vacuna desparasitacion control alimentacion peso enfermedad tratamiento traslado muerte baja', fld('Animal o lote', sel('loteId', lotes.map(l => [l.id, l.codigo + ' · ' + espNombre(l.especie) + (l.raza ? ' ' + l.raza : '') + ' · ' + l.cantDisp + ' u.']), pre.lote || '', '', 'Elige…'), { req: 1 }))}
  ${sh('peso', fld('Peso (kg)', money('pesoKg')))}${sh('muerte baja', fld('Cantidad de animales', inp('cantidad_m', '1', 'type="number" min="1" step="1"')))}${sh('traslado', fld('Corral de destino', inp('ubicacionNueva', '', 'list="dl_ubic"') + hintUbic()))}${sh('enfermedad tratamiento', '<label class="chk"><input type="checkbox" name="marcarTratamiento" value="1"> Marcar el registro como “en tratamiento” (no se podrá vender hasta cambiar el estado)</label>')}
  ${fld('Detalle o motivo', txt('detalle', '', 2, 'placeholder="Producto aplicado, motivo, observaciones…"'))}
  <div class="g2">${sh('vacuna desparasitacion control enfermedad tratamiento', fld('Próxima fecha de control', fecha('proxFecha', '', ''), { hint: 'Genera una alerta cuando se acerque.' }))}${fld('Responsable', inp('responsable', usuarioActual().nombre))}</div>`, {
    ancho: 'lg', ok: 'Registrar evento', onMount: w => {
      const s = $('#f_tipo', w), es = $('#f_especie', w), c = $('#f_individual', w), dl = $('#dl_raza4', w);
      const u = () => { $$('[data-t]', w).forEach(n => { n.hidden = !n.dataset.t.split(' ').includes(s.value); }); const e = espDe(es.value); dl.innerHTML = (e.razas || []).map(r => `<option value="${esc(r)}">`).join(''); c.checked = !!e.individual; c.disabled = !e.individual; };
      s.addEventListener('change', u); es.addEventListener('change', u); u();
    },
    onOk: fd => { const t = fv(fd, 'tipo'); const ev = registrarEvento({ tipo: t, fecha: fv(fd, 'fecha'), loteId: fv(fd, 'loteId'), especie: fv(fd, 'especie'), raza: fv(fd, 'raza'), sexo: fv(fd, 'sexo'), cantidad: t === 'nacimiento' ? fv(fd, 'cantidad_n') : fv(fd, 'cantidad_m'), costoUnit: fv(fd, 'costoUnit'), ubicacion: fv(fd, 'ubicacion'), individual: !!fd.get('individual'), pesoKg: fv(fd, 'pesoKg'), ubicacionNueva: fv(fd, 'ubicacionNueva'), marcarTratamiento: !!fd.get('marcarTratamiento'), detalle: fv(fd, 'detalle'), proxFecha: ['vacuna', 'desparasitacion', 'control', 'enfermedad', 'tratamiento'].includes(t) ? fv(fd, 'proxFecha') : '', responsable: fv(fd, 'responsable') }); return t === 'nacimiento' ? 'Nacimiento registrado: el inventario aumentó en ' + ev.cantidad + '.' : (['muerte', 'baja'].includes(t) ? 'Registrado: el inventario bajó en ' + ev.cantidad + '.' : 'Evento registrado.'); }
  });
};

/* ================= COSTOS Y RENTABILIDAD ================= */
function ingresoPorLote() { const o = {}; for (const v of S.ventas.filter(v => v.estado === 'activa')) for (const ln of v.lineas) { const x = o[ln.loteId] || (o[ln.loteId] = { ing: 0, costo: 0, cant: 0 }); x.ing = r2(x.ing + netoLinea(v, ln)); x.costo = r2(x.costo + ln.costo); x.cant += ln.cantidad; } return o; }
VIEWS.costos = {
  acciones() { return exp('costos', 'costos-de-crianza'); },
  render() {
    const tab = ui.sel.cosTab || 'res';
    const tabs = `<div class="tabs" role="tablist">${[['res', 'Resultado del negocio'], ['lote', 'Por animal o lote'], ['venta', 'Por operación de venta']].map(([k, t]) => `<button role="tab" class="${tab === k ? 'on' : ''}" aria-selected="${tab === k}" data-act="cosTab" data-t="${k}">${t}</button>`).join('')}</div>`;
    if (tab === 'res') {
      const R = rangoPeriodo(ui.per), c = calc(R.desde, R.hasta), ve = ventasPorEspecie(R.desde, R.hasta); const rent = REPORTES.find(r => r.id === 'rentabilidad').run({ desde: R.desde, hasta: R.hasta, especie: '' });
      return tabs + `<div class="seg" role="group" aria-label="Período">${PERIODOS.map(([k, t]) => `<button type="button" class="${ui.per === k ? 'on' : ''}" data-act="perCos" data-p="${k}" aria-pressed="${ui.per === k}">${t}</button>`).join('')}</div>
      <section class="kgrid sm mt">${kpi('Ventas netas', fm(c.ventas), {})}${kpi('Costo de los animales vendidos', fm(c.costo), {})}${kpi('Ganancia bruta', fm(c.gananciaBruta), { cls: c.gananciaBruta < 0 ? 'neg' : 'pos' })}${kpi('Gastos generales', fm(c.gastosGenerales), {})}${kpi('Pérdidas por mortalidad', fm(c.perdidas), {})}${kpi('Resultado operativo', fm(c.resultado), { sub: 'Margen ' + (c.ventas > 0 ? r2(c.margen).toFixed(1) + ' %' : '—'), cls: c.resultado < 0 ? 'neg' : 'pos' })}</section>
      <div class="card"><h3>Cómo se calcula</h3><ol class="form"><li><b>Ganancia bruta</b> = ventas netas − costo de los animales vendidos (compra + transporte + gastos cargados a esos animales).</li><li><b>Resultado operativo</b> = ganancia bruta − gastos generales (no cargados a animales) − pérdidas por mortalidad y bajas.</li><li><b>Margen</b> = resultado ÷ ventas netas × 100.</li><li>Las ventas al crédito cuentan como ventas, pero no como dinero recaudado hasta que se cobran. Los animales que siguen en inventario conservan su costo y no restan ganancia.</li></ol></div>
      <h3 class="sub3">Rentabilidad por especie</h3>${tabla('rentesp', REPORTES.find(r => r.id === 'rentabilidad').run({ desde: R.desde, hasta: R.hasta, especie: '' }).cols.map((cl, i) => ({ t: cl.t, cls: i ? 'r' : '', f: r => i === 0 ? esc(r[0]) : esc(fmtCelda(cl.tipo, r[i])) })), rent.rows, { per: 20 })}`;
    }
    if (tab === 'lote') return tabs + `<div class="filtros">${filtro('costos', 'q', 'Buscar', 'q')}${filtro('costos', 'especie', 'Especie', 'sel', OPT_ESP())}${filtro('costos', 'estado', 'Situación', 'sel', [['stock', 'Con existencias'], ['vendido', 'Con ventas']])}${btn('Limpiar', 'limpiar', 'data-m="costos"', 'ghost sm')}</div><div id="res">${this.res()}</div>`;
    return tabs + `<div class="filtros">${filtro('costos', 'q', 'Buscar', 'q')}${F_RANGO('costos')}${btn('Limpiar', 'limpiar', 'data-m="costos"', 'ghost sm')}</div><div id="res">${this.res()}</div>`;
  },
  res() {
    const tab = ui.sel.cosTab || 'res', f = FL('costos'); if (tab === 'res') return '';
    if (tab === 'lote') {
      const ip = ingresoPorLote(); const rows = S.lotes.filter(l => l.estado !== 'anulado' && (!f.especie || l.especie === f.especie) && (f.estado !== 'stock' || l.cantDisp > 0) && (f.estado !== 'vendido' || l.vendidos > 0) && q_(f.q, l.codigo, l.raza, espNombre(l.especie))).sort((a, b) => b.creado.localeCompare(a.creado));
      return tabla('costlote', [{ t: 'Código', f: l => `<b>${esc(l.codigo)}</b><small class="sub">${esc(espNombre(l.especie))}</small>` }, { t: 'Adquisición', cls: 'r', f: l => fm(l.costos.adq) }, { t: 'Transporte', cls: 'r', f: l => fm(l.costos.transp) }, { t: 'Alimentación', cls: 'r', f: l => fm(sum(l.costos.extras.filter(x => x.categoria === 'Alimentación animal'), x => x.monto)) }, { t: 'Veterinarios', cls: 'r', f: l => fm(sum(l.costos.extras.filter(x => ['Medicamentos y vacunas', 'Atención veterinaria'].includes(x.categoria)), x => x.monto)) }, { t: 'Otros', cls: 'r', f: l => fm(sum(l.costos.extras.filter(x => !['Alimentación animal', 'Medicamentos y vacunas', 'Atención veterinaria'].includes(x.categoria)), x => x.monto)) },
        { t: 'Costo total', cls: 'r', f: l => `<b>${fm(l.costos.adq + l.costos.transp + sum(l.costos.extras, x => x.monto))}</b>` }, { t: 'En inventario', cls: 'r', f: l => fm(l.valor) }, { t: 'Vendido (neto)', cls: 'r', f: l => (ip[l.id] ? fm(ip[l.id].ing) : '—') }, { t: 'Ganancia bruta', cls: 'r', f: l => ip[l.id] ? `<b class="${ip[l.id].ing - ip[l.id].costo < 0 ? 'neg' : 'pos'}">${fm(ip[l.id].ing - ip[l.id].costo)}</b>` : '—' }], rows, { per: 12 });
    }
    const rows = S.ventas.filter(v => v.estado === 'activa' && enR(v.fecha, f.desde, f.hasta) && q_(f.q, v.numero, clienteNombre(v.clienteId), resumenLineas(v))).sort((a, b) => b.ts.localeCompare(a.ts));
    return tabla('costvta', [{ t: 'Fecha', f: v => fdate(v.fecha) }, { t: 'Venta', f: v => v.numero }, { t: 'Cliente', f: v => esc(clienteNombre(v.clienteId)) }, { t: 'Detalle', f: v => esc(resumenLineas(v)) }, { t: 'Ingreso', cls: 'r', f: v => fm(v.total) }, { t: 'Costo', cls: 'r', f: v => fm(v.costo) }, { t: 'Ganancia bruta', cls: 'r', f: v => `<b class="${v.total - v.costo < 0 ? 'neg' : 'pos'}">${fm(v.total - v.costo)}</b>` }, { t: 'Margen', cls: 'r', f: v => v.total ? r2((v.total - v.costo) / v.total * 100) + ' %' : '—' }], rows, { tot: ['Total', '', '', '', fm(sum(rows, v => v.total)), fm(sum(rows, v => v.costo)), fm(sum(rows, v => v.total - v.costo)), ''] });
  }
};
ACT.cosTab = el => { ui.sel.cosTab = el.dataset.t; ui.pg = {}; renderVista(); };
ACT.perCos = el => { ui.per = el.dataset.p; renderVista(); };

/* ================= REPORTES ================= */
function filtrosRep() { const f = FL('reportes'); return { desde: f.desde || '', hasta: f.hasta || '', especie: f.especie || '', clienteId: f.clienteId || '', proveedorId: f.proveedorId || '', usuarioId: f.usuarioId || '', agrupar: f.agrupar || 'dia' }; }
function tablaRep(rep, id) {
  const cols = rep.cols.map((c, i) => ({ t: esc(c.t), cls: ['money', 'int', 'pct'].includes(c.tipo) ? 'r' : '', f: r => esc(fmtCelda(c.tipo, r[i])) }));
  if (id === 'resumen') return tabla('rep', [{ t: 'Concepto', f: r => r[1] === '' ? `<b class="secrow">${esc(r[0])}</b>` : esc(r[0]) }, { t: 'Valor', cls: 'r', f: r => `<b>${esc(r[1])}</b>` }], rep.rows, { per: 60, cls: 'mini' });
  return tabla('rep', cols, rep.rows, { per: 15, tot: rep.tot ? rep.tot.map((v, i) => v === null || v === undefined ? '' : `<b>${esc(fmtCelda(rep.cols[i].tipo, v))}</b>`) : null, vacio: 'No hay datos en este reporte con los filtros elegidos.' });
}
VIEWS.reportes = {
  acciones() { return btn(ico('bajar') + 'Exportar CSV', 'exportarReporte', '', 'ghost'); },
  render() {
    const f = FL('reportes'); if (!f.rep) f.rep = 'resumen'; const R = REPORTES.find(r => r.id === f.rep), fl = R.filtros;
    const sel_ = `<label class="fld flt wide"><span>Reporte</span><select id="flt_reportes_rep" data-fm="reportes" data-fk="rep">${REPORTES.map((r, i) => `<option value="${r.id}" ${r.id === f.rep ? 'selected' : ''}>${String(i + 1).padStart(2, '0')} · ${esc(r.titulo)}</option>`).join('')}</select></label>`;
    return `<div class="filtros">${sel_}${fl.includes('fechas') ? F_RANGO('reportes') : ''}${fl.includes('especie') ? filtro('reportes', 'especie', 'Especie', 'sel', OPT_ESP()) : ''}${fl.includes('cliente') ? filtro('reportes', 'clienteId', 'Cliente', 'sel', S.clientes.map(c => [c.id, c.nombre])) : ''}${fl.includes('proveedor') ? filtro('reportes', 'proveedorId', 'Proveedor', 'sel', S.proveedores.map(c => [c.id, c.nombre])) : ''}${fl.includes('usuario') ? filtro('reportes', 'usuarioId', 'Usuario', 'sel', OPT_USR()) : ''}${fl.includes('agrupar') ? `<label class="fld flt"><span>Agrupar por</span><select id="flt_reportes_agrupar" data-fm="reportes" data-fk="agrupar">${[['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['año', 'Año']].map(o => opt(o, f.agrupar || 'dia')).join('')}</select></label>` : ''}${btn('Limpiar filtros', 'limpiaRep', '', 'ghost sm')}</div><div id="res">${this.res()}</div>`;
  },
  res() { const f = FL('reportes'); const R = REPORTES.find(r => r.id === (f.rep || 'resumen')); const rep = R.run(filtrosRep()); return `<div class="card rep"><h2>${esc(R.titulo)}</h2><p class="mut sm">${f.desde || f.hasta ? 'Del ' + (f.desde ? fdate(f.desde) : 'inicio') + ' al ' + (f.hasta ? fdate(f.hasta) : 'hoy') : 'Todo el historial'} · generado ${fts(localISO())}</p>${tablaRep(rep, R.id)}</div>`; }
};
ACT.limpiaRep = () => { const r = FL('reportes').rep; ui.f.reportes = { rep: r }; renderVista(); };
ACT.exportarReporte = () => exportarReporte('', 'reporte');

/* ================= COMPROBANTES ================= */
function docComp(t, id) {
  const cfg = S.config; const resp = x => x || '—';
  if (t === 'venta') { const v = S.ventas.find(x => x.id === id); return { titulo: 'Comprobante interno de venta', num: v.numero, fecha: fts(v.ts), datos: [['Cliente', clienteNombre(v.clienteId)], ['Vendedor', v.vendedor], ['Forma de venta', v.tipoPago === 'credito' ? 'Crédito' : 'Contado'], ['Vence saldo', v.venc ? fdate(v.venc) : '—'], ['Estado', v.estado === 'anulada' ? 'ANULADA' : estadoVenta(v)]], cols: ['Detalle', 'Cant.', 'Precio', 'Subtotal'], filas: v.lineas.map(l => [l.codigo + ' · ' + espNombre(l.especie) + (l.raza ? ' ' + l.raza : ''), fi(l.cantidad), fm(l.precio) + (l.modo === 'kg' ? '/kg × ' + fi(l.kg) + ' kg' : ''), fm(l.subtotal)]), tot: [['Subtotal', fm(v.subtotal)], ['Descuento', '−' + fm(v.descuento)], ['TOTAL', fm(v.total)], ['Cobrado', fm(v.estado === 'anulada' ? 0 : cobradoVenta(v))], ['Saldo pendiente', fm(v.estado === 'anulada' ? 0 : saldoVenta(v))]], resp: v.vendedor, obs: v.obs }; }
  if (t === 'compra') { const c = S.compras.find(x => x.id === id); return { titulo: 'Comprobante interno de compra', num: c.numero, fecha: fts(c.ts), datos: [['Proveedor', provNombre(c.proveedorId)], ['Responsable', c.usuario], ['Vence saldo', c.venc ? fdate(c.venc) : '—'], ['Estado', c.estado === 'anulada' ? 'ANULADA' : estadoCompra(c)]], cols: ['Detalle', 'Cant.', 'Precio', 'Subtotal'], filas: [[espNombre(c.especie) + (c.raza ? ' ' + c.raza : ''), fi(c.cantidad), fm(c.precioUnit), fm(c.base)], ['Transporte', '', '', fm(c.transp)], ['Traslado y recepción', '', '', fm(c.traslado)], ['Otros costos', '', '', fm(c.otros)]], tot: [['TOTAL', fm(c.total)], ['Pagado', fm(c.estado === 'anulada' ? 0 : pagadoCompra(c))], ['Saldo pendiente', fm(c.estado === 'anulada' ? 0 : saldoCompra(c))]], resp: c.usuario, obs: c.obs }; }
  if (t === 'cobro') { const c = S.cobros.find(x => x.id === id), v = S.ventas.find(x => x.id === c.ventaId); return { titulo: 'Comprobante interno de cobro', num: c.numero, fecha: fts(c.ts), datos: [['Cliente', clienteNombre(c.clienteId)], ['Venta', v.numero], ['Concepto', c.tipo === 'inicial' ? 'Pago inicial de la venta' : 'Abono a deuda'], ['Estado', c.estado === 'anulado' ? 'ANULADO' : 'Vigente']], cols: ['Método', 'Importe'], filas: MET.filter(m => c.desglose[m] > 0).map(m => [metLabel(m), fm(c.desglose[m])]), tot: [['TOTAL COBRADO', fm(c.monto)], ['Saldo de la venta', fm(v.estado === 'activa' ? saldoVenta(v) : 0)]], resp: c.usuario, obs: c.obs }; }
  if (t === 'pago') { const p = S.pagos.find(x => x.id === id), c = S.compras.find(x => x.id === p.compraId); return { titulo: 'Comprobante interno de pago a proveedor', num: p.numero, fecha: fts(p.ts), datos: [['Proveedor', provNombre(p.proveedorId)], ['Compra', c.numero], ['Método', metLabel(p.metodo)], ['Estado', p.estado === 'anulado' ? 'ANULADO' : 'Vigente']], cols: ['Concepto', 'Importe'], filas: [[(p.tipo === 'inicial' ? 'Pago inicial de la compra ' : 'Pago a cuenta de la compra ') + c.numero, fm(p.monto)]], tot: [['TOTAL PAGADO', fm(p.monto)], ['Saldo de la compra', fm(c.estado === 'activa' ? saldoCompra(c) : 0)]], resp: p.usuario, obs: p.obs }; }
  if (t === 'gasto') { const g = S.gastos.find(x => x.id === id); return { titulo: 'Comprobante interno de gasto', num: g.numero, fecha: fts(g.ts), datos: [['Categoría', g.categoria], ['Proveedor', g.proveedorId ? provNombre(g.proveedorId) : '—'], ['Comprobante externo', g.comprobante || '—'], ['Método de pago', metLabel(g.metodo)], ['Estado', g.estado === 'anulado' ? 'ANULADO' : 'Vigente']], cols: ['Descripción', 'Importe'], filas: [[g.descripcion, fm(g.monto)]], tot: [['TOTAL', fm(g.monto)]], resp: g.usuario, obs: g.obs }; }
  if (t === 'mov') { const m = S.movCaja.find(x => x.id === id); return { titulo: 'Comprobante interno de movimiento de caja', num: m.numero || '—', fecha: fts(m.ts), datos: [['Tipo', m.tipo === 'ingreso' ? 'Ingreso' : 'Egreso'], ['Categoría', m.categoria], ['Método', metLabel(m.metodo)], ['Documento de referencia', m.docNumero || '—']], cols: ['Concepto', 'Importe'], filas: [[m.concepto, fm(m.monto)]], tot: [[m.tipo === 'ingreso' ? 'TOTAL INGRESO' : 'TOTAL EGRESO', fm(m.monto)]], resp: m.usuario, obs: '' }; }
  if (t === 'ecliente' || t === 'eprov') { const cli = t === 'ecliente', ent = cli ? S.clientes.find(x => x.id === id) : S.proveedores.find(x => x.id === id), fl = cli ? estadoCuentaCliente(id) : estadoCuentaProveedor(id); return { titulo: 'Estado de cuenta ' + (cli ? 'del cliente' : 'del proveedor'), num: ent.codigo, fecha: fts(localISO()), datos: [[cli ? 'Cliente' : 'Proveedor', ent.nombre], ['DNI / RUC', ent.doc || '—'], ['Teléfono', ent.telefono || '—']], cols: ['Fecha', 'Documento', 'Concepto', cli ? 'Cargo' : 'Compra', cli ? 'Abono' : 'Pago', 'Saldo'], filas: fl.map(x => [fts(x.ts), x.doc, x.concepto, x.cargo ? fm(x.cargo) : '', x.abono ? fm(x.abono) : '', fm(x.saldo)]), tot: [['SALDO PENDIENTE', fm(fl.length ? fl[fl.length - 1].saldo : 0)]], resp: usuarioActual().nombre, obs: '' }; }
  return null;
}
const AVISO = 'Documento interno de control. No es una boleta, factura ni comprobante electrónico válido ante SUNAT.';
function compHTML(d, full) {
  const cfg = S.config;
  const cab = `<header class="ch"><div><h1>${esc(cfg.negocio)}</h1><p>${cfg.ruc ? 'RUC ' + esc(cfg.ruc) + '<br>' : ''}${esc(cfg.direccion || '')}${cfg.telefono ? ' · Tel. ' + esc(cfg.telefono) : ''}</p></div><div class="cn"><b>${esc(d.titulo.toUpperCase())}</b><span>N.º ${esc(d.num)}</span><span>${esc(d.fecha)}</span></div></header>`;
  const dat = `<dl class="cd">${d.datos.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
  const tb = `<table><thead><tr>${d.cols.map((c, i) => `<th class="${i ? 'r' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${d.filas.length ? d.filas.map(r => `<tr>${r.map((c, i) => `<td class="${i && !/^[A-Za-z]/.test(String(c)) ? 'r' : (i ? 'r' : '')}">${esc(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${d.cols.length}">Sin movimientos.</td></tr>`}</tbody></table>`;
  const tot = `<dl class="ct">${d.tot.map(([k, v], i) => `<div class="${i === d.tot.findIndex(x => /^TOTAL|^SALDO PEND/.test(x[0])) ? 'g' : ''}"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
  const pie = `${d.obs ? `<p class="co"><b>Observaciones:</b> ${esc(d.obs)}</p>` : ''}<div class="cf"><div><i></i>Responsable: ${esc(d.resp)}</div><div><i></i>Recibí conforme</div></div><p class="ca">${AVISO}</p>`;
  return cab + dat + tb + tot + pie;
}
function compTexto(d) { const l = []; l.push(S.config.negocio, d.titulo.toUpperCase() + ' N.º ' + d.num, d.fecha, ''); d.datos.forEach(([k, v]) => l.push(k + ': ' + v)); l.push('', d.cols.join(' | ')); d.filas.forEach(r => l.push(r.join(' | '))); l.push(''); d.tot.forEach(([k, v]) => l.push(k + ': ' + v)); if (d.obs) l.push('', 'Observaciones: ' + d.obs); l.push('', 'Responsable: ' + d.resp, AVISO); return l.join('\n'); }
const CSS_COMP = 'body{font:14px/1.45 system-ui,sans-serif;color:#1a1a1a;max-width:760px;margin:24px auto;padding:0 16px}.ch{display:flex;justify-content:space-between;gap:16px;border-bottom:2px solid #2f6b3f;padding-bottom:12px;margin-bottom:14px}.ch h1{font-size:20px;margin:0 0 4px;color:#1f4d2d}.ch p{margin:0;color:#555;font-size:12px}.cn{text-align:right;display:flex;flex-direction:column;gap:2px}.cn b{font-size:13px}.cd{display:grid;grid-template-columns:repeat(2,1fr);gap:6px 18px;margin:0 0 14px}.cd div{display:flex;gap:8px}.cd dt{color:#666;min-width:110px}.cd dd{margin:0;font-weight:600}table{width:100%;border-collapse:collapse;margin-bottom:10px}th,td{padding:7px 8px;border-bottom:1px solid #ddd;text-align:left}th{background:#eef2ea;font-size:12px;text-transform:uppercase;letter-spacing:.03em}.r{text-align:right}.ct{margin:0 0 14px auto;max-width:320px}.ct div{display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dotted #ccc}.ct dt{color:#555}.ct dd{margin:0;font-weight:600}.ct .g{font-size:16px;border-bottom:2px solid #2f6b3f}.cf{display:flex;gap:40px;margin:46px 0 14px}.cf div{flex:1;border-top:1px solid #333;padding-top:4px;font-size:12px}.cf i{display:none}.ca{font-size:11px;color:#777;border-top:1px solid #ddd;padding-top:8px}.bt{margin:0 0 16px}.bt button{padding:8px 16px;font:inherit;cursor:pointer}@media print{.bt{display:none}body{margin:0}}';
function docCompleto(d) { return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(d.titulo)} ${esc(d.num)}</title><style>${CSS_COMP}</style></head><body><div class="bt"><button onclick="window.print()">Imprimir</button></div>${compHTML(d)}</body></html>`; }
ACT.comp = el => {
  const t = el.dataset.t, id = el.dataset.id; const d = docComp(t, id); if (!d) return;
  modal(d.titulo, `<div class="comp">${compHTML(d)}</div><p class="mut sm nota">Para imprimirlo, guarda el archivo y ábrelo en tu navegador: allí aparece el botón Imprimir.</p>`, { sinOk: true, ancho: 'lg', pie: btn(ico('bajar') + 'Guardar para imprimir', 'compGuardar', `data-t="${t}" data-id="${id}"`, 'primary') + btn('Copiar texto', 'compCopiar', `data-t="${t}" data-id="${id}"`, 'ghost') });
};
ACT.compGuardar = el => { const d = docComp(el.dataset.t, el.dataset.id); descargar('comprobante-' + String(d.num).replace(/[^A-Za-z0-9-]/g, '') + '.html', docCompleto(d), compTexto(d)); };
ACT.compCopiar = async el => { const d = docComp(el.dataset.t, el.dataset.id); if (!(await copiarTexto(compTexto(d)))) descargar('comprobante.txt', compTexto(d)); };
VIEWS.comprobantes = {
  render() {
    return `<p class="mut sm">Documentos internos con número correlativo. No sustituyen a una boleta o factura electrónica de SUNAT.</p><div class="card"><h3>Estados de cuenta</h3><div class="filtros"><label class="fld flt"><span>Cliente</span><select id="ec_cli"><option value="">Elige…</option>${S.clientes.filter(c => !c.general).map(c => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select></label>${btn('Ver estado de cuenta', 'ecSel', 'data-k="cli"', 'ghost sm')}<label class="fld flt"><span>Proveedor</span><select id="ec_prv"><option value="">Elige…</option>${S.proveedores.map(c => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select></label>${btn('Ver estado de cuenta', 'ecSel', 'data-k="prv"', 'ghost sm')}</div></div>
    <div class="filtros">${filtro('comprobantes', 'q', 'Buscar', 'q')}${filtro('comprobantes', 'tipo', 'Tipo', 'sel', [['venta', 'Ventas'], ['compra', 'Compras'], ['cobro', 'Cobros'], ['pago', 'Pagos a proveedores'], ['gasto', 'Gastos'], ['mov', 'Movimientos de caja']])}${F_RANGO('comprobantes')}${btn('Limpiar', 'limpiar', 'data-m="comprobantes"', 'ghost sm')}</div><div id="res">${this.res()}</div>`;
  },
  res() {
    const f = FL('comprobantes'), rows = [], ok = t => !f.tipo || f.tipo === t, am = accesoModulo;
    if (ok('venta')) S.ventas.forEach(v => rows.push({ t: 'venta', id: v.id, tipo: 'Venta', num: v.numero, ts: v.ts, ter: clienteNombre(v.clienteId), monto: v.total, an: v.estado === 'anulada' }));
    if (ok('compra') && am('compras')) S.compras.forEach(v => rows.push({ t: 'compra', id: v.id, tipo: 'Compra', num: v.numero, ts: v.ts, ter: provNombre(v.proveedorId), monto: v.total, an: v.estado === 'anulada' }));
    if (ok('cobro')) S.cobros.forEach(v => rows.push({ t: 'cobro', id: v.id, tipo: 'Cobro', num: v.numero, ts: v.ts, ter: clienteNombre(v.clienteId), monto: v.monto, an: v.estado === 'anulado' }));
    if (ok('pago') && am('pagar')) S.pagos.forEach(v => rows.push({ t: 'pago', id: v.id, tipo: 'Pago a proveedor', num: v.numero, ts: v.ts, ter: provNombre(v.proveedorId), monto: v.monto, an: v.estado === 'anulado' }));
    if (ok('gasto') && am('gastos')) S.gastos.forEach(v => rows.push({ t: 'gasto', id: v.id, tipo: 'Gasto', num: v.numero, ts: v.ts, ter: v.categoria, monto: v.monto, an: v.estado === 'anulado' }));
    if (ok('mov') && am('caja')) S.movCaja.forEach(v => rows.push({ t: 'mov', id: v.id, tipo: 'Mov. de caja', num: v.numero || '', ts: v.ts, ter: v.concepto, monto: v.monto, an: false }));
    const r = rows.filter(x => enR(x.ts.slice(0, 10), f.desde, f.hasta) && q_(f.q, x.num, x.ter, x.tipo)).sort((a, b) => b.ts.localeCompare(a.ts));
    return tabla('comp', [{ t: 'Fecha', f: x => fts(x.ts) }, { t: 'Tipo', f: x => x.tipo }, { t: 'N.º', f: x => `<b>${esc(x.num)}</b>` }, { t: 'Detalle', f: x => esc(x.ter) }, { t: 'Importe', cls: 'r', f: x => fm(x.monto) }, { t: 'Estado', f: x => x.an ? pill('Anulado', 'mute') : pill('Vigente', 'ok') }, { t: '', f: x => `<button class="btn sm ghost" data-act="comp" data-t="${x.t}" data-id="${x.id}">Ver</button>` }], r, { per: 14 });
  }
};
ACT.ecSel = el => { const k = el.dataset.k, v = $('#ec_' + k).value; if (!v) { toast('Elige primero una opción.', 'err'); return; } ACT.comp({ dataset: { t: k === 'cli' ? 'ecliente' : 'eprov', id: v } }); };

/* ================= CONFIGURACIÓN ================= */
const CFG_TABS = [['negocio', 'Negocio'], ['usuarios', 'Usuarios y permisos'], ['catalogos', 'Catálogos'], ['param', 'Parámetros'], ['datos', 'Respaldo y datos'], ['bitacora', 'Historial de acciones']];
VIEWS.configuracion = {
  render() {
    const tab = ui.sel.cfgTab || 'negocio', c = S.config;
    const tabs = `<div class="tabs scroll" role="tablist">${CFG_TABS.map(([k, t]) => `<button role="tab" class="${tab === k ? 'on' : ''}" aria-selected="${tab === k}" data-act="cfgTab" data-t="${k}">${t}</button>`).join('')}</div>`;
    let b = '';
    if (tab === 'negocio') b = `<form class="card cfg" id="cfgForm" data-form="negocio" novalidate><div class="g2">${fld('Nombre comercial', inp('negocio', c.negocio, 'required'))}${fld('RUC (si corresponde)', inp('ruc', c.ruc, 'inputmode="numeric" maxlength="11"'))}${fld('Dirección', inp('direccion', c.direccion))}${fld('Teléfono', inp('telefono', c.telefono))}</div>
      <h3 class="sub3">Nombres de los métodos de pago</h3><div class="g3">${MET.map(m => fld(m === 'efectivo' ? 'Efectivo' : m === 'transferencia' ? 'Transferencia' : 'Billetera digital', inp('met_' + m, c.metodos[m]))).join('')}</div>
      <h3 class="sub3">Logotipo</h3><div class="foto">${c.logo ? `<img src="${esc(c.logo)}" alt="Logotipo" class="logoprev">` : '<p class="mut sm">Sin logotipo. Se usa el símbolo del sistema.</p>'}${fld('Subir imagen', '<input type="file" accept="image/*" id="f_logoarch"><input type="hidden" name="logo" id="f_logo" value="' + esc(c.logo) + '">')}${c.logo ? '<label class="chk"><input type="checkbox" name="quitaLogo" value="1"> Quitar logotipo</label>' : ''}</div>
      <div class="merr" id="cerr" hidden></div><div class="acts"><button class="btn primary" type="submit">Guardar</button></div><p class="mut sm">Moneda: soles peruanos (S/).</p></form>`;
    else if (tab === 'usuarios') b = `<div class="card"><div class="ch2"><h3>Usuarios</h3>${btn(ico('mas') + 'Nuevo usuario', 'nuevoUsuario', '', 'primary sm')}</div>${tabla('usuarios', [{ t: 'Nombre', f: u => `<b>${esc(u.nombre)}</b>` }, { t: 'Usuario', f: u => esc(u.usuario) }, { t: 'Rol', f: u => ROLES[u.rol] }, { t: 'Estado', f: u => estPill(u.activo ? 'activo' : 'inactivo') }, { t: 'Creado', f: u => fts(u.creado) }, { t: '', f: u => `<button class="btn sm ghost" data-act="editUsuario" data-id="${u.id}">Editar</button>` }], S.users)}</div>
      <div class="card"><h3>Qué puede hacer cada rol</h3><div class="tw"><table class="mini"><thead><tr><th>Rol</th><th>Secciones</th><th>Acciones principales</th></tr></thead><tbody>
      <tr><td><b>${ROLES.admin}</b></td><td>Todas</td><td>Todo, incluidas anulaciones, eliminaciones, configuración y respaldos</td></tr>
      <tr><td><b>${ROLES.vendedor}</b></td><td>Panel, inventario (consulta), ventas, clientes, cuentas por cobrar, comprobantes</td><td>Registrar ventas (descuento hasta ${c.descMaxVendedor} %), cobrar, crear clientes</td></tr>
      <tr><td><b>${ROLES.almacen}</b></td><td>Panel, inventario, compras, proveedores, crianza y sanidad</td><td>Registrar compras, editar inventario, eventos sanitarios, nacimientos y bajas</td></tr>
      <tr><td><b>${ROLES.cajero}</b></td><td>Panel, caja, cobrar, pagar, gastos, clientes, proveedores, reportes, comprobantes</td><td>Abrir y cerrar caja, cobrar, pagar a proveedores, registrar gastos</td></tr></tbody></table></div></div>`;
    else if (tab === 'catalogos') b = `<div class="card"><div class="ch2"><h3>Tipos de animal y razas</h3>${btn(ico('mas') + 'Nuevo tipo', 'nuevaEsp', '', 'primary sm')}</div>${tabla('esp', [{ t: 'Tipo', f: e => `<b>${esc(e.nombre)}</b>` }, { t: 'Prefijo', f: e => e.pref }, { t: 'Registro', f: e => e.individual ? 'Individual o por lote' : 'Por lote' }, { t: 'Stock mínimo', cls: 'r', f: e => fi(e.stockMin) }, { t: 'Razas', f: e => esc(e.razas.join(', ')) }, { t: '', f: e => `<button class="btn sm ghost" data-act="editEsp" data-id="${e.id}">Editar</button>` }], c.especies)}</div>
      <form class="card cfg" data-form="cat" novalidate><div class="g2">${fld('Categorías de gasto (una por línea)', txt('cats', c.catGastos.join('\n'), 8))}${fld('Corrales y ubicaciones (una por línea)', txt('ubic', c.ubicaciones.join('\n'), 8))}</div><div class="merr" id="cerr" hidden></div><div class="acts"><button class="btn primary" type="submit">Guardar catálogos</button></div></form>`;
    else if (tab === 'param') { const k = c.corr; b = `<form class="card cfg" data-form="param" novalidate><h3>Parámetros</h3><div class="g2">${fld('Descuento máximo del vendedor (% del subtotal)', inp('descMax', c.descMaxVendedor, 'type="number" min="0" max="100" step="0.5"'))}${fld('Días sin control sanitario para avisar', inp('diasControl', c.diasControl, 'type="number" min="1" step="1"'))}${fld('Días de anticipación para alertas de vencimiento', inp('diasAlerta', c.diasAlerta, 'type="number" min="1" step="1"'))}${fld('Cierre de sesión por inactividad (minutos)', inp('sesionMin', c.sesionMin, 'type="number" min="5" step="1"'))}</div>
      <h3 class="sub3">Próximo número de cada documento</h3><div class="g3">${[['venta', 'Ventas (V-)'], ['compra', 'Compras (C-)'], ['cobro', 'Cobros (CB-)'], ['pago', 'Pagos (PG-)'], ['gasto', 'Gastos (G-)'], ['caja', 'Cajas (CJ-)'], ['movimiento', 'Mov. de caja (MC-)']].map(([x, t]) => fld(t, inp('corr_' + x, (k[x] || 0) + 1, 'type="number" min="1" step="1"'))).join('')}</div><p class="mut sm">Un correlativo no puede retroceder para evitar números repetidos.</p>
      <div class="merr" id="cerr" hidden></div><div class="acts"><button class="btn primary" type="submit">Guardar parámetros</button></div></form>`; }
    else if (tab === 'datos') b = `<div class="card"><h3>Copia de seguridad</h3><p class="sm">Guarda todo el contenido del servidor en un archivo JSON. Guárdalo en un lugar seguro: contiene contraseñas cifradas y todos los movimientos.</p><div class="acts">${btn(ico('bajar') + 'Descargar respaldo', 'respaldo', '', 'primary')}</div>
      <h3 class="sub3">Restaurar un respaldo</h3><p class="sm">Reemplaza todos los datos actuales por los del respaldo. Antes de restaurar, descarga uno nuevo si quieres conservar lo actual.</p>${fld('Archivo de respaldo (.json)', '<input type="file" accept=".json,application/json" id="f_resp">')}<div class="acts">${btn('Restaurar respaldo', 'restaurar', '', 'danger ghost')}</div></div>
      <div class="card"><h3>Respaldos automáticos del servidor</h3><p class="sm">El servidor guarda una copia completa de la base de datos cada pocas horas en su carpeta de respaldos y conserva las más recientes. Esta copia JSON sirve para guardar o mover los datos manualmente.</p></div>
      <div class="card"><h3>Verificación de cifras</h3><p class="sm">Comprueba que inventario, caja, deudas y reportes cuadran entre sí.</p><div class="acts">${btn('Ejecutar verificación', 'integ', '', 'ghost')}</div></div>`;
    else b = `<div class="filtros">${filtro('cfg', 'q', 'Buscar', 'q')}${filtro('cfg', 'usuario', 'Usuario', 'sel', [...new Set(S.bitacora.map(x => x.usuario))])}${F_RANGO('cfg')}${btn('Limpiar', 'limpiar', 'data-m="cfg"', 'ghost sm')}</div><div id="res">${this.res()}</div>`;
    return tabs + b;
  },
  res() { const f = FL('cfg'); const rows = S.bitacora.filter(b => (!f.usuario || b.usuario === f.usuario) && enR(b.ts.slice(0, 10), f.desde, f.hasta) && q_(f.q, b.accion, b.detalle, b.usuario)).slice().reverse(); return tabla('bit', [{ t: 'Fecha y hora', f: b => fts(b.ts) }, { t: 'Usuario', f: b => esc(b.usuario) }, { t: 'Acción', f: b => `<b>${esc(b.accion)}</b>` }, { t: 'Detalle', f: b => esc(b.detalle) }], rows, { per: 20 }); }
};
ACT.cfgTab = el => { ui.sel.cfgTab = el.dataset.t; ui.pg = {}; renderVista(); };
function montarCfg() {
  document.addEventListener('submit', ev => {
    const f = ev.target; if (!f.dataset || !f.dataset.form) return; ev.preventDefault(); const fd = new FormData(f), er = $('#cerr', f); er.hidden = true;
    try {
      const t = f.dataset.form;
      if (t === 'negocio') guardarConfig({ negocio: fv(fd, 'negocio'), ruc: fv(fd, 'ruc'), direccion: fv(fd, 'direccion'), telefono: fv(fd, 'telefono'), logo: fd.get('quitaLogo') ? '' : fv(fd, 'logo'), metodos: { efectivo: fv(fd, 'met_efectivo'), transferencia: fv(fd, 'met_transferencia'), billetera: fv(fd, 'met_billetera') } });
      else if (t === 'cat') guardarConfig({ catGastos: fv(fd, 'cats').split('\n'), ubicaciones: fv(fd, 'ubic').split('\n') });
      else if (t === 'param') { const corr = {}; ['venta', 'compra', 'cobro', 'pago', 'gasto', 'caja', 'movimiento'].forEach(k => corr[k] = fv(fd, 'corr_' + k)); guardarConfig({ descMaxVendedor: fv(fd, 'descMax'), diasControl: fv(fd, 'diasControl'), diasAlerta: fv(fd, 'diasAlerta'), sesionMin: fv(fd, 'sesionMin'), corr }); }
      toast('Cambios guardados.'); renderApp();
    } catch (e) { if (e instanceof UserError) { er.textContent = e.message; er.hidden = false; } else { console.error(e); er.textContent = 'Ocurrió un error inesperado.'; er.hidden = false; } }
  });
  document.addEventListener('change', ev => {
    const t = ev.target;
    if (t.id === 'flt_reportes_rep') { renderVista(); return; }
    if (t.id === 'f_logoarch' && t.files[0]) { const fl = t.files[0]; if (!/^image\//.test(fl.type)) { toast('Elige un archivo de imagen.', 'err'); t.value = ''; return; } const rd = new FileReader(); rd.onload = () => { const im = new Image(); im.onload = () => { const k = Math.min(1, 220 / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); $('#f_logo').value = c.toDataURL('image/png'); toast('Logotipo listo. Presiona Guardar.'); }; im.src = rd.result; }; rd.readAsDataURL(fl); }
  });
}
function formUsuario(u = {}) {
  return `<div class="g2">${fld('Nombre completo', inp('nombre', u.nombre || '', 'required'), { req: 1 })}${fld('Usuario de acceso', inp('usuario', u.usuario || '', 'autocapitalize="none" required'), { req: 1 })}${fld('Rol', sel('rol', Object.entries(ROLES), u.rol || 'vendedor'), { req: 1 })}${u.id ? fld('Estado', sel('activo', [['1', 'Activo'], ['0', 'Inactivo']], u.activo ? '1' : '0')) : ''}${fld(u.id ? 'Nueva contraseña (opcional)' : 'Contraseña', inp('pass', '', 'type="password" autocomplete="new-password" minlength="6"'), { hint: 'Mínimo 6 caracteres.', req: !u.id })}</div>`;
}
ACT.nuevoUsuario = () => modal('Nuevo usuario', formUsuario(), { onOk: async fd => { await guardarUsuario({ nombre: fv(fd, 'nombre'), usuario: fv(fd, 'usuario'), rol: fv(fd, 'rol'), pass: fv(fd, 'pass') }); return 'Usuario creado.'; } });
ACT.editUsuario = el => { const u = S.users.find(x => x.id === el.dataset.id); modal('Editar usuario', formUsuario(u), { onOk: async fd => { await guardarUsuario({ id: u.id, nombre: fv(fd, 'nombre'), usuario: fv(fd, 'usuario'), rol: fv(fd, 'rol'), activo: fv(fd, 'activo') !== '0', pass: fv(fd, 'pass') }); return 'Usuario actualizado.'; } }); };
function formEsp(e = {}) { return `<div class="g2">${fld('Nombre del tipo de animal', inp('nombre', e.nombre || '', 'required'), { req: 1 })}${fld('Prefijo del código (3 letras)', inp('pref', e.pref || '', 'maxlength="3" style="text-transform:uppercase" required'), { req: 1 })}${fld('Stock mínimo para alertar', inp('stockMin', e.stockMin ?? 0, 'type="number" min="0" step="1"'))}</div>${fld('Razas (separadas por coma)', txt('razas', (e.razas || []).join(', '), 2))}<label class="chk"><input type="checkbox" name="individual" ${e.individual ? 'checked' : ''}> Permite seguimiento individual con código por animal</label>`; }
ACT.nuevaEsp = () => modal('Nuevo tipo de animal', formEsp(), { onOk: fd => { guardarEspecie({ nombre: fv(fd, 'nombre'), pref: fv(fd, 'pref'), stockMin: fv(fd, 'stockMin'), razas: fv(fd, 'razas'), individual: !!fd.get('individual') }); return 'Tipo de animal creado.'; } });
ACT.editEsp = el => { const e = espDe(el.dataset.id); modal('Editar tipo de animal', formEsp(e), { pie: btn('Eliminar', 'elimEsp', `data-id="${e.id}"`, 'danger ghost'), onOk: fd => { guardarEspecie({ id: e.id, nombre: fv(fd, 'nombre'), pref: fv(fd, 'pref'), stockMin: fv(fd, 'stockMin'), razas: fv(fd, 'razas'), individual: !!fd.get('individual') }); return 'Tipo de animal actualizado.'; } }); };
ACT.elimEsp = el => { const e = espDe(el.dataset.id); confirmar('Eliminar tipo de animal', `Se eliminará <b>${esc(e.nombre)}</b>. Solo es posible si no tiene operaciones.`, () => { eliminarEspecie(e.id); cerrarModal(); return { msg: 'Tipo eliminado.' }; }, { ok: 'Eliminar', escribir: 'ELIMINAR' }); };
ACT.respaldo = () => { const t = exportarRespaldo(); descargar('respaldo-agrogranja-' + (MODE === 'demo' ? 'demo-' : '') + hoy() + '.json', t); };
ACT.restaurar = () => {
  const a = $('#f_resp'); if (!a || !a.files[0]) { toast('Elige primero el archivo de respaldo.', 'err'); return; }
  const rd = new FileReader(); rd.onload = () => confirmar('Restaurar respaldo', 'Se reemplazarán TODOS los datos actuales por los del archivo. Esta acción no se puede deshacer.', () => { restaurarRespaldo(rd.result); return { msg: 'Respaldo restaurado.' }; }, { ok: 'Restaurar', peligro: true }); rd.onerror = () => toast('No se pudo leer el archivo.', 'err'); rd.readAsText(a.files[0]);
};
ACT.resetDemo = () => confirmar('Restablecer la demostración', 'Se borran los cambios hechos en la demostración y se cargan de nuevo los datos de ejemplo. Tus datos reales no se tocan.', async () => { await reiniciarDemo(); ui.ruta = 'dashboard'; renderApp(); return { msg: '' }; }, { ok: 'Restablecer', peligro: false });
ACT.elimDemo = () => confirmar('Eliminar los datos de demostración', 'Se eliminan solo los datos de demostración. Tus datos reales no se tocan y pasarás a la base real.', async () => { await eliminarDemo(); ui.ruta = 'dashboard'; renderApp(); return { msg: '' }; }, { ok: 'Eliminar demostración' });

/* =====================================================================
   Capa de conexión al servidor central.
   Las pantallas siguen llamando a las mismas funciones de siempre
   (registrarVenta, abrirCaja…); aquí esas funciones se reemplazan por
   llamadas al servidor, que valida permisos, guarda en la base de datos
   y devuelve los datos actualizados. Los cambios de otros usuarios
   llegan por consulta periódica.
   ===================================================================== */
const SERVER = true;
const COLECCIONES = ['users', 'clientes', 'proveedores', 'lotes', 'movInv', 'compras', 'ventas', 'cobros', 'pagos', 'gastos', 'cajas', 'movCaja', 'eventos', 'perdidas', 'bitacora'];
const NET = { ver: {}, seq: 0, timer: null, pendiente: false };

function http(metodo, ruta, cuerpo, asincrono) {
  const x = new XMLHttpRequest();
  const tratar = () => {
    let d = {}; try { d = JSON.parse(x.responseText || '{}'); } catch (e) { }
    return { status: x.status, d };
  };
  if (asincrono) return new Promise(ok => {
    x.open(metodo, ruta, true); x.setRequestHeader('Content-Type', 'application/json');
    x.onload = () => ok(tratar()); x.onerror = x.ontimeout = () => ok({ status: 0, d: {} }); x.timeout = 20000;
    x.send(cuerpo === undefined ? null : JSON.stringify(cuerpo));
  });
  try { x.open(metodo, ruta, false); x.setRequestHeader('Content-Type', 'application/json'); x.send(cuerpo === undefined ? null : JSON.stringify(cuerpo)); }
  catch (e) { return { status: 0, d: {} }; }
  return tratar();
}
function bdVacia(publico) {
  const d = nuevaBD(publico && publico.demo ? 'demo' : 'real');
  if (publico) { d.config.negocio = publico.negocio || d.config.negocio; d.config.logo = publico.logo || ''; MODE = publico.demo ? 'demo' : 'real'; }
  return d;
}
function aplicar(r) {
  if (!r || !r.data) return;
  for (const k of Object.keys(r.data)) S[k] = r.data[k];
  NET.ver = r.ver || NET.ver; NET.seq++;
}
function sesionTerminada(msg) {
  SESSION = null; detenerSync(); S = bdVacia(null);
  setTimeout(() => { try { cerrarModal(); renderApp(); if (msg) toast(msg, 'err'); } catch (e) { } }, 0);
}
function resolver(resp) {
  const { status, d } = resp;
  if (status === 0) throw new UserError('No hay conexión con el servidor. Revisa tu red e intenta de nuevo.');
  if (status === 401 && SESSION) { sesionTerminada('Tu sesión expiró. Ingresa de nuevo.'); throw new UserError(d.error || 'Tu sesión expiró.'); }
  if (status >= 400) { if (d.usuario || status < 500) throw new UserError(d.error || 'No se pudo completar la operación.'); throw new Error(d.error || 'Error del servidor'); }
  return d;
}
function rpc(fn, args) {
  const d = resolver(http('POST', '/api/rpc', { fn, args, ver: NET.ver }));
  aplicar(d);
  if (d.fin) sesionTerminada('Tu usuario fue desactivado o eliminado.');
  return d.result;
}
// funciones que cambian datos: se ejecutan en el servidor
for (const fn of ['abrirCaja', 'arqueoCaja', 'cerrarCaja', 'movimientoManual', 'guardarCliente', 'guardarProveedor', 'eliminarCliente', 'eliminarProveedor', 'editarLote', 'registrarIngresoPropio', 'registrarCompra', 'pagarCompra', 'pagarProveedor', 'anularPago', 'anularCompra', 'registrarVenta', 'abonarVenta', 'abonarCliente', 'anularCobro', 'anularVenta', 'registrarGasto', 'anularGasto', 'registrarEvento', 'atenderEvento', 'eliminarEvento', 'guardarConfig', 'guardarEspecie', 'eliminarEspecie', 'guardarUsuario', 'cambiarClave', 'restaurarRespaldo', 'exportarRespaldo'])
  globalThis[fn] = (...a) => rpc(fn, a);
// (en un <script> clásico las funciones declaradas son globales y reasignables)

async function iniciar() {
  const r = http('GET', '/api/me');
  S = bdVacia(r.d.publico); for (const k of COLECCIONES) S[k] = []; NET.ver = {};
  if (r.status === 200) { aplicar(r.d); SESSION = { userId: r.d.me.id }; arrancarSync(); }
  else SESSION = null;
  return MODE;
}
async function login(usuario, pass) {
  const d = resolver(await http('POST', '/api/login', { usuario, pass }, true));
  S = bdVacia(d.publico); for (const k of COLECCIONES) S[k] = []; NET.ver = {};
  aplicar(d); SESSION = { userId: d.me.id }; arrancarSync();
  return usuarioActual();
}
function logout() {
  const pub = { negocio: S.config.negocio, logo: S.config.logo, demo: MODE === 'demo' };
  detenerSync(); try { http('POST', '/api/logout', {}); } catch (e) { }
  SESSION = null; NET.ver = {}; S = bdVacia(pub);
}

/* ---------- actualización automática ---------- */
const hayEdicion = () => !!document.querySelector('.ovl') || (document.activeElement && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName) && document.activeElement.id !== 'busq');
async function sincronizar() {
  if (!SESSION || document.hidden) return;
  const mio = NET.seq;
  const r = await http('POST', '/api/sync', { ver: NET.ver, pasivo: true }, true);
  const c = document.getElementById('conx');
  if (r.status === 401) { sesionTerminada('Tu sesión expiró. Ingresa de nuevo.'); return; }
  if (r.status !== 200) { if (c) { c.textContent = 'Sin conexión · reintentando'; c.classList.add('off'); } return; }
  if (c) { c.textContent = MODE === 'demo' ? 'Servidor · demostración' : 'Servidor conectado'; c.classList.remove('off'); }
  if (mio !== NET.seq) return;            // mientras tanto hubo otra operación propia: esta respuesta ya es vieja
  if (r.d.hayCambios) { aplicar(r.d); NET.pendiente = true; }
  if (NET.pendiente && !hayEdicion()) { NET.pendiente = false; try { renderVista(); } catch (e) { console.error(e); } }
}
function arrancarSync() { detenerSync(); NET.timer = setInterval(sincronizar, 6000); }
function detenerSync() { clearInterval(NET.timer); NET.timer = null; NET.pendiente = false; }
document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });

(async () => {
  try { await iniciar(); } catch (e) { console.error(e); S = bdVacia(null); }
  iniciarEventos(); montarCfg();
  renderApp();
})();
