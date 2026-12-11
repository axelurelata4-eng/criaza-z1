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
