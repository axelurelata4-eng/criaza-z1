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
