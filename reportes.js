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
