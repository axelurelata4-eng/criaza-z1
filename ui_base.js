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
