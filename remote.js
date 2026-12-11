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
