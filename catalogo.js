'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
  let D = null, filtro = '';
  const money = (m, n) => m + ' ' + Number(n).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function pintar() {
    const box = $('lista'); box.replaceChildren();
    const it = D.items.filter(i => !filtro || i.especie === filtro);
    if (!it.length) { box.appendChild(el('p', 'vacio', 'Por ahora no hay animales publicados en esta categoría.')); return; }
    for (const i of it) {
      const c = el('article', 'card'), ph = el('div', 'ph');
      if (i.foto) { const im = el('img'); im.src = i.foto; im.alt = 'Fotografía de ' + i.especieNombre + ' ' + i.codigo; im.loading = 'lazy'; ph.appendChild(im); } else ph.textContent = 'Sin fotografía';
      if (i.reservado) ph.appendChild(el('span', 'tag', 'Reservado'));
      const b = el('div', 'cb'); b.appendChild(el('h2', '', i.especieNombre + (i.raza ? ' · ' + i.raza : '')));
      const m = el('div', 'meta'); m.appendChild(el('span', '', i.individual ? 'Código ' + i.codigo : 'Lote de ' + i.cantidad));
      if (i.sexo && i.sexo !== 'mixto') m.appendChild(el('span', '', i.sexo === 'macho' ? 'Macho' : 'Hembra'));
      if (i.edad) m.appendChild(el('span', '', i.edad)); if (i.pesoKg) m.appendChild(el('span', '', i.pesoKg + ' kg'));
      b.appendChild(m); b.appendChild(el('div', 'precio', i.precio ? money(D.moneda, i.precio) + (i.individual ? '' : ' c/u') : 'Precio a consultar'));
      c.append(ph, b); box.appendChild(c);
    }
  }
  function chips() {
    const w = $('chips'); w.replaceChildren();
    for (const [id, t] of [['', 'Todos'], ...D.especies.map(e => [e.id, e.nombre])]) {
      const b = el('button', 'chip', t); b.type = 'button'; b.setAttribute('aria-pressed', String(filtro === id));
      b.addEventListener('click', () => { filtro = id; chips(); pintar(); }); w.appendChild(b);
    }
  }
  async function cargar() {
    try {
      const r = await fetch('/api/catalogo', { cache: 'no-store' }); if (!r.ok) throw 0; D = await r.json();
    } catch (e) { $('lista').replaceChildren(el('p', 'vacio', 'El catálogo no está disponible en este momento.')); return; }
    $('neg').textContent = D.negocio; document.title = 'Catálogo · ' + D.negocio; $('dir').textContent = [D.direccion, D.telefono && 'Tel. ' + D.telefono].filter(Boolean).join(' · ');
    if (/^data:image\//.test(D.logo)) { const l = $('logo'); l.src = D.logo; l.hidden = false; }
    const tel = String(D.telefono || '').replace(/\D/g, '');
    if (tel.length >= 9) { const a = $('wa'); a.href = 'https://wa.me/' + (tel.length === 9 ? '51' + tel : tel) + '?text=' + encodeURIComponent('Hola, vi su catálogo y quiero consultar por los animales disponibles.'); a.hidden = false; }
    $('pie').textContent = 'Precios referenciales en ' + D.moneda + '. Disponibilidad sujeta a venta previa.';
    chips(); pintar();
  }
  cargar(); setInterval(cargar, 120000);
})();
