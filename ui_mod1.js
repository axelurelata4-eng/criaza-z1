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
