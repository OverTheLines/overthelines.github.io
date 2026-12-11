/* Over the Lines - the website's Map page: the app's own Map page (fcdc/web/app.js), drawn from data/map.json
   (written by tools/build_site_map.py from the app's own map data). Map units are IL-2 metres: Leaflet lat = x (north),
   lng = z (east), with L.CRS.Simple. */
'use strict';
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const NAT = { GERMANY: 'ger', BRITAIN: 'bri', FRANCE: 'fra', USA: 'usa', BELGIUM: 'bel' };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const nice = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
  const KINDS = {
    af: { name: 'Aerodrome', sym: 'af', z: -7.75 },
    factory: { name: 'Factory or works', sym: 'fac', z: -7.5 },
    station: { name: 'Railway station', sym: 'stn', z: -7 },
    rail_bridge: { name: 'Railway bridge', sym: 'brl', z: -6.5 },
    road_bridge: { name: 'Road bridge', sym: 'brr', z: -6.25 },
    artillery: { name: 'Artillery position', sym: 'art', z: -6.75 },
    camp: { name: 'Troop camp', sym: 'camp', z: -6.75 },
    fort: { name: 'Fort', sym: 'fort', z: -7.25 },
  };
  const S = { show: {}, mySide: 1, when: 'both', sidePolys: null, cur: null };
  let M, EXT, map, picLayer, shadeLayer, areaLayer, lineLayer, riverLayer, frontLayer, ptLayer, afLayer, baseLayer, battleLayer;
  const ll = (x, z) => L.latLng(x, z);

  // ------------------------------------------------------------ geometry (as in the app)
  const gridSquare = (x, z) => String(Math.floor((EXT.x1 - x) / 10000) + 1).padStart(2, '0') + String(Math.floor((z - EXT.z0) / 10000) + 1).padStart(2, '0');
  function nearestDist(pts, x, z) {
    let bd = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1;
      let t = ((x - ax) * dx + (z - az) * dz) / l; t = Math.max(0, Math.min(1, t));
      bd = Math.min(bd, (ax + t * dx - x) ** 2 + (az + t * dz - z) ** 2);
    }
    return Math.sqrt(bd);
  }
  function inPoly(poly, x, z) {
    let ins = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i], [xj, zj] = poly[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) ins = !ins;
    }
    return ins;
  }
  const SIDE_CACHE = new Map();
  function sidesOf(front, key) {
    if (SIDE_CACHE.has(key)) return SIDE_CACHE.get(key);
    const Ln = front.line, far = 400000;
    const ext = (p, q) => { const dx = p[0] - q[0], dz = p[1] - q[1], n = Math.hypot(dx, dz) || 1; return [p[0] + dx / n * far, p[1] + dz / n * far]; };
    const s = ext(Ln[0], Ln[1]), e = ext(Ln[Ln.length - 1], Ln[Ln.length - 2]);
    const cx = (EXT.x0 + EXT.x1) / 2, cz = (EXT.z0 + EXT.z1) / 2, B = 900000;
    const corners = [[cx + B, cz + B], [cx - B, cz + B], [cx - B, cz - B], [cx + B, cz - B]];
    const ang = (p) => Math.atan2(p[0] - cx, p[1] - cz);
    const walk = (dir) => {
      const a0 = ang(e), out = [];
      const norm = (a) => { let d = dir * (a - a0); while (d < 0) d += 2 * Math.PI; while (d >= 2 * Math.PI) d -= 2 * Math.PI; return d; };
      const span = norm(ang(s));
      corners.map((c) => [norm(ang(c)), c]).filter(([d]) => d < span).sort((p, q) => p[0] - q[0]).forEach(([, c]) => out.push(c));
      return [s, ...Ln, e, ...out];
    };
    const p1 = walk(1), p2 = walk(-1), ax = front.axis[front.axis.length >> 1];
    const res = inPoly(p1, ax[0], ax[1]) ? { ger: p1, all: p2 } : { ger: p2, all: p1 };
    res.nml = [...front.axis, ...front.allied.slice().reverse()];
    SIDE_CACHE.set(key, res);
    return res;
  }
  const sideAt = (x, z) => (!S.sidePolys ? '' : ((inPoly(S.sidePolys.ger, x, z) ? -1 : 1) === S.mySide ? 'own' : 'enemy'));

  // ------------------------------------------------------------ the map picture: an overview, sharp pieces when zoomed in
  const MapPicture = L.LayerGroup.extend({
    initialize(img, opts) { L.LayerGroup.prototype.initialize.call(this); this.img = img; this.o = opts; this.pc = {};
      this.addLayer(L.imageOverlay('map/overview.jpg', img.bounds, { interactive: false, pane: opts.pane })); },
    onAdd(m) { L.LayerGroup.prototype.onAdd.call(this, m); this._m = m; m.on('zoomend moveend', this._upd, this); this._upd(); },
    onRemove(m) { m.off('zoomend moveend', this._upd, this); Object.values(this.pc).forEach((l) => this.removeLayer(l)); this.pc = {};
      L.LayerGroup.prototype.onRemove.call(this, m); },
    _upd() {
      const m = this._m, n = 8, [[xs, zw], [xn, ze]] = this.img.bounds;
      const want = Math.pow(2, -m.getZoom()) < (ze - zw) / 4096, view = m.getBounds().pad(0.3);
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
        const k = r + '_' + c;
        const b = L.latLngBounds([xn - (r + 1) * (xn - xs) / n, zw + c * (ze - zw) / n], [xn - r * (xn - xs) / n, zw + (c + 1) * (ze - zw) / n]);
        const on = want && view.intersects(b);
        if (on && !this.pc[k]) { this.pc[k] = L.imageOverlay(`map/${r}_${c}.jpg`, b, { interactive: false, pane: this.o.pane }); this.addLayer(this.pc[k]); }
        else if (!on && this.pc[k]) { this.removeLayer(this.pc[k]); delete this.pc[k]; }
      }
    },
  });

  // ------------------------------------------------------------ the day: front, battles and squadron bases from the data
  const frontKeys = () => Object.keys(M.fronts).sort();
  function frontKey(iso) {
    const k = iso.replace(/-/g, ''); let best = frontKeys()[0];
    for (const f of frontKeys()) if (f <= k) best = f;
    return best;
  }
  function snapFor(iso) {
    let best = null;
    for (const d of Object.keys(M.snaps).sort()) if (d <= iso) best = d;
    return best || Object.keys(M.snaps).sort()[0];
  }
  const battlesOn = (iso) => { const k = iso.replace(/-/g, ''); return M.battles.filter((b) => b.start <= k && k <= b.end); };
  function dayView(iso) {
    const key = frontKey(iso), sd = snapFor(iso);
    return { date: iso, key, front: M.fronts[key], snap: sd, bases: M.snaps[sd] };
  }

  // ------------------------------------------------------------ drawing
  function drawLines() {
    lineLayer.clearLayers();
    if (S.show.trench) lineLayer.addLayer(L.polyline(M.trench.map((l) => l.map(([x, z]) => ll(x, z))),
      { pane: 'linePane', interactive: false, smoothFactor: 1.5, color: '#5a3a1c', weight: 1.6, opacity: 0.8 }));
  }
  function drawAreas(front, key, battle) {
    areaLayer.clearLayers();
    S.sidePolys = front ? sidesOf(front, key) : null;
    if (!front) return;
    const poly = (pts, o) => areaLayer.addLayer(L.polygon(pts.map(([x, z]) => ll(x, z)), { pane: 'areaPane', interactive: false, stroke: false, ...o }));
    if (S.show.enemy) poly(S.mySide < 0 ? S.sidePolys.all : S.sidePolys.ger, { fillColor: '#3c2828', fillOpacity: 0.26 });
    if (S.show.nml) poly(S.sidePolys.nml, { fillColor: '#785a37', fillOpacity: 0.5 });
    if (battle && S.show.battlearea) areaLayer.addLayer(L.rectangle(battle.box.map(([x, z]) => ll(x, z)),
      { pane: 'areaPane', interactive: false, color: '#d23a2f', weight: 1.6, dashArray: '8 5', fillColor: '#d23a2f', fillOpacity: 0.1 }));
  }
  const markIcon = (kind, side, label) => L.divIcon({ className: 'mk-wrap', iconSize: [22, 22], iconAnchor: [11, 11],
    html: `<div class="mk" title="${esc(label)}">${window.mapIcon(KINDS[kind].sym, side, 22)}</div>` });
  function drawPoints() {
    ptLayer.clearLayers();
    const z = map.getZoom(), b = map.getBounds().pad(0.15);
    for (const kind of ['factory', 'station', 'rail_bridge', 'road_bridge', 'artillery', 'camp', 'fort']) {
      if (!S.show[kind] || z < KINDS[kind].z) continue;
      for (const [x, zz, n] of M.points[kind]) {
        if (!b.contains(ll(x, zz))) continue;
        const m = L.marker(ll(x, zz), { keyboard: false, zIndexOffset: -800, icon: markIcon(kind, sideAt(x, zz), `${KINDS[kind].name}: ${n}`) });
        m.bindTooltip(`<b>${esc(KINDS[kind].name)}</b><br>${esc(n)}`, { direction: 'top', offset: [0, -10] });
        m.on('click', (e) => { L.DomEvent.stopPropagation(e); showPlace(x, zz); });
        ptLayer.addLayer(m);
      }
    }
  }
  function drawAerodromes() {
    afLayer.clearLayers();
    if (!S.show.af || map.getZoom() < KINDS.af.z) return;
    const near = map.getZoom() >= -6.5, b = map.getBounds().pad(0.15);
    for (const [n, x, z] of M.airfields) {
      if (!b.contains(ll(x, z))) continue;
      const m = L.marker(ll(x, z), { keyboard: false, zIndexOffset: -500,
        icon: L.divIcon({ className: 'mk-wrap', iconSize: null, html: `<div class="af2">${window.mapIcon('af', sideAt(x, z), 20)}${near ? `<span>${esc(n)}</span>` : ''}</div>` }) });
      m.bindTooltip(`<b>Aerodrome</b><br>${esc(n)}`, { direction: 'top', offset: [0, -10] });
      m.on('click', (e) => { L.DomEvent.stopPropagation(e); showPlace(x, z); });
      afLayer.addLayer(m);
    }
  }
  function drawRivers() {
    riverLayer.clearLayers();
    if (!S.show.rivers || map.getZoom() < -7.5) return;
    const towns = new Map(M.towns.map((t) => [t[0], t]));
    for (const rv of M.rivers) {
      const ts = rv.towns.map((n) => towns.get(n)).filter(Boolean);
      const spots = ts.length > 1 ? ts.slice(1).map((t, i) => [(t[1] + ts[i][1]) / 2, (t[2] + ts[i][2]) / 2]) : ts.map((t) => [t[1] - 900, t[2]]);
      for (const [x, z] of spots) riverLayer.addLayer(L.marker(ll(x, z), { interactive: false, keyboard: false, pane: 'linePane',
        icon: L.divIcon({ className: '', iconSize: null, html: `<div class="river-lab">${esc(rv.name)}</div>` }) }));
    }
  }
  const drawFront = (front, colour, dash, weight = 3) => frontLayer.addLayer(L.polyline(front.line.map(([x, z]) => ll(x, z)),
    { color: colour, weight, dashArray: dash, opacity: 0.95, interactive: false, lineJoin: 'round', pane: 'linePane' }));
  function drawBases(bases) {
    baseLayer.clearLayers();
    if (!S.show.bases || !bases) return;
    const af = new Map(M.airfields.map((a) => [a[0], a]));
    for (const [name, units0] of bases) {
      const a = af.get(name); if (!a) continue;
      const units = units0.filter((u) => S.show[NAT[M.squadrons[u[0]][1]]] !== false);
      if (!units.length) continue;
      const [si, pi, ins] = units[0], [sq, country] = M.squadrons[si];
      const pl = (M.planes[pi] || '').replace(/\s*\(flown as[^)]*\)/, '').split('/')[0];
      const src = ins && INS[ins];
      const mk = src ? `<img class="um" alt="" src="${esc(src)}" loading="lazy" onerror="this.remove()">` : '';
      const extra = units.length > 1 ? `<span class="n">${units.length}</span>` : '';
      const html = `<div class="ctr ${NAT[country] || ''}"><span class="ctr-ins">${mk}</span><span class="ctr-t">${esc(sq)}${pl ? `<br><small>${esc(pl)}</small>` : ''}</span>${extra}</div>`;
      const m = L.marker(ll(a[1], a[2]), { icon: L.divIcon({ className: '', iconSize: null, html }) });
      m.bindTooltip(`<b>${esc(name)}</b><br>` + units.map((u) => `${esc(M.squadrons[u[0]][0])} - ${esc(M.planes[u[1]] || '')}`).join('<br>'), { direction: 'top', offset: [0, -8] });
      m.on('click', (e) => { L.DomEvent.stopPropagation(e); showPlace(a[1], a[2]); });
      baseLayer.addLayer(m);
    }
  }
  function battleMarker(b) {
    battleLayer.addLayer(L.marker(ll(b.x, b.z), { interactive: false,
      icon: L.divIcon({ className: 'mk-wrap', iconSize: [26, 26], iconAnchor: [13, 13], html: `<div class="mk mk-bat">${window.mapIcon('bat', '', 26)}</div>` }) }));
    battleLayer.addLayer(L.marker(ll(b.x, b.z), { interactive: false,
      icon: L.divIcon({ className: '', iconSize: null, html: `<div class="battle-lab">${esc(b.name)}</div>` }) }));
  }
  const zoomClasses = () => { $('#map').classList.toggle('zoom-far', map.getZoom() < -6.25); };

  // ------------------------------------------------------------ the view: a day of the war, or a battle's line before and after
  function render() {
    const v = $('#sel-view').value;
    $('#view-date').classList.toggle('hidden', v !== 'date');
    $('#view-when').classList.toggle('hidden', !v.startsWith('b'));
    frontLayer.clearLayers(); battleLayer.clearLayers();
    if (v.startsWith('b')) {
      const b = M.battles[+v.slice(1)], w = S.when;
      const fb = M.fronts[b.before.key], fa = M.fronts[b.after.key];
      const cur = w === 'before' ? { ...b.before, front: fb } : { ...b.after, front: fa };
      S.cur = cur;
      if (S.show.front) {
        if (w !== 'after') drawFront(fb, w === 'both' ? '#3d7fd1' : '#d23a2f', w === 'both' ? '10 7' : null, w === 'both' ? 3 : 3.5);
        if (w !== 'before') drawFront(fa, '#d23a2f', null, 3.5);
      }
      if (S.show.battles) battleMarker(b);
      drawAreas(cur.front, cur.key, b);
      drawBases(M.snaps[cur.date] || M.snaps[snapFor(cur.date)]);
      showBattle(b);
      $('#vw-ongoing').innerHTML = '';
      $('#view-text').innerHTML = `<span class="muted">Before:</span> the line on ${esc(b.before.text)}; last change ${esc(M.fronts[b.before.key].change)}.<br>` +
        (b.changed ? `<span class="muted">After:</span> the line on ${esc(b.after.text)}; change ${esc(fa.change)}.`
          : '<span class="muted">After:</span> no change of the line is recorded for this battle in the campaign data.');
      map.flyToBounds(L.latLngBounds(b.box.map(([x, z]) => ll(x, z))).pad(0.15), { duration: 0.6 });
    } else {
      const iso = $('#inp-date').value || '1917-04-09';
      const d = dayView(iso), on = battlesOn(iso);
      S.cur = d;
      if (S.show.front) drawFront(d.front, '#d23a2f', null, 3.5);
      if (S.show.battles) on.forEach(battleMarker);
      drawAreas(d.front, d.key, null);
      drawBases(d.bases);
      $('#vw-battle').classList.add('hidden');
      $('#view-text').innerHTML = `<b>${esc(nice(iso))}</b>: front line as of ${esc(d.front.change)}.` +
        `<br><span class="muted">Squadrons at their aerodromes on ${esc(nice(d.snap))}.</span>` +
        (on.length ? '<br>The campaign records a battle\'s gains when it ends, so the line shown is the one before it.' : '');
      ongoing(on);
    }
    drawPoints(); drawAerodromes();
    if (!$('#place').classList.contains('hidden') && S.lastPlace) showPlace(...S.lastPlace);
  }
  function showBattle(b) {
    const info = (window.OTL_BATTLES || {})[b.name] || {};
    $('#vw-battle').classList.remove('hidden');
    $('#vw-title').textContent = b.name;
    $('#vw-dates').innerHTML = `${esc(nice(b.start.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3')))} &ndash; ${esc(nice(b.end.replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3')))}<span>Attacker: ${esc(b.attacker)}</span>`;
    $('#vw-fig').classList.toggle('hidden', !info.src);
    if (info.src) { $('#vw-img').src = info.src; $('#vw-cap').innerHTML = `${esc(info.cap)}<br><small>${info.credit || ''}</small>`; }
    $('#vw-sum').innerHTML = `${esc(info.text || '')} <a href="battles.html#${info.id || ''}">The battle &rarr;</a>`;
  }
  function ongoing(list) {
    const el = $('#vw-ongoing');
    el.innerHTML = list.length ? '<div class="vw-h">Battles on this day</div>' + list.map((b) => {
      const i = M.battles.indexOf(b), info = (window.OTL_BATTLES || {})[b.name] || {};
      return `<button class="vw-card" data-i="${i}"><i style="background-image:url('${esc(info.src || '')}')"></i><span><b>${esc(b.name)}</b><small>${esc(b.label.replace(/^.*\((.*)\)\s*$/, '$1'))}</small></span></button>`;
    }).join('') : '';
    $$('#vw-ongoing .vw-card').forEach((c) => c.onclick = () => { $('#sel-view').value = 'b' + c.dataset.i; render(); });
  }

  // ------------------------------------------------------------ what is at a place (click on the map)
  function showPlace(x, z) {
    S.lastPlace = [x, z];
    let nt = null, nd = Infinity;
    for (const t of M.towns) { const d = Math.hypot(t[1] - x, t[2] - z); if (d < nd) { nd = d; nt = t; } }
    const cur = S.cur, dist = cur ? nearestDist(cur.front.line, x, z) : null;
    const sd = sideAt(x, z), inNml = S.sidePolys && inPoly(S.sidePolys.nml, x, z);
    const side = !S.sidePolys ? '' : inNml ? "No man's land" : (inPoly(S.sidePolys.ger, x, z) ? 'German' : 'Allied') + ' side' + (sd === 'enemy' ? ' (enemy ground)' : '');
    const R = 2000, near = [];
    for (const [n, ax, az] of M.airfields) { const d = Math.hypot(ax - x, az - z); if (d < R) near.push([d, `Aerodrome: ${esc(n)}`]); }
    for (const kind of Object.keys(M.points)) for (const [px, pz, n] of M.points[kind]) {
      const d = Math.hypot(px - x, pz - z); if (d < R) near.push([d, `${KINDS[kind].name}: ${esc(n)} <span class="muted">(${(d / 1000).toFixed(1)} km)</span>`]);
    }
    near.sort((p, q) => p[0] - q[0]);
    const af = new Map(M.airfields.map((a) => [a[0], a]));
    const here = (cur && cur.bases ? cur.bases : M.snaps[snapFor(cur.date)]).filter(([n]) => { const a = af.get(n); return a && Math.hypot(a[1] - x, a[2] - z) < 1500; });
    $('#place-title').textContent = `Map square ${gridSquare(x, z)}`;
    $('#place-body').innerHTML = `<div class="kv"><div>Side</div><div>${side || '-'}</div>
      <div>To the front</div><div>${dist != null ? (dist / 1000).toFixed(1) + ' km' : '-'}</div>
      <div>Nearest town</div><div>${nt ? `${esc(nt[0])} <span class="muted">(${(nd / 1000).toFixed(1)} km)</span>` : '-'}</div>
      <div>Within 2 km</div><div>${near.length ? near.slice(0, 8).map((n) => n[1]).join('<br>') : 'nothing on IL-2\'s map'}</div></div>` +
      (here.length ? '<div class="here">' + here.map(([n, us]) => `<b>${esc(n)}</b><br>` +
        us.map((u) => `&nbsp;&nbsp;${esc(M.squadrons[u[0]][0])} <span class="muted">${esc(M.planes[u[1]] || '')}</span>`).join('<br>')).join('<br>') + '</div>' : '');
    $('#place').classList.remove('hidden');
  }

  // ------------------------------------------------------------ start
  let INS = {};
  async function start() {
    const [m, ins] = await Promise.all([fetch('data/map.json').then((r) => r.json()), fetch('data/insignia.json').then((r) => r.json()).catch(() => ({}))]);
    M = m; INS = ins; EXT = M.extent;
    map = L.map('map', { crs: L.CRS.Simple, minZoom: -9, maxZoom: -2, zoomSnap: 0.25, zoomDelta: 0.5, wheelPxPerZoomLevel: 90,
      attributionControl: false, zoomControl: true, scrollWheelZoom: true,
      maxBounds: [[EXT.x0 - 30000, EXT.z0 - 30000], [EXT.x1 + 30000, EXT.z1 + 30000]] });
    map.zoomControl.setPosition('bottomright');
    map.fitBounds([[EXT.x0, EXT.z0], [EXT.x1, EXT.z1]]);
    map.createPane('picPane').style.zIndex = 300;
    map.createPane('shadePane').style.zIndex = 310;
    map.createPane('areaPane').style.zIndex = 330;
    map.createPane('linePane').style.zIndex = 380;
    ['shadePane', 'areaPane', 'linePane'].forEach((p) => { map.getPane(p).style.pointerEvents = 'none'; });
    picLayer = new MapPicture(M.image, { pane: 'picPane' }).addTo(map);
    shadeLayer = L.rectangle([[-1e7, -1e7], [1e7, 1e7]], { pane: 'shadePane', stroke: false, fillColor: '#000', fillOpacity: 0.2, interactive: false }).addTo(map);
    areaLayer = L.layerGroup().addTo(map); lineLayer = L.layerGroup().addTo(map); riverLayer = L.layerGroup().addTo(map);
    frontLayer = L.layerGroup().addTo(map); ptLayer = L.layerGroup().addTo(map); afLayer = L.layerGroup().addTo(map);
    baseLayer = L.layerGroup().addTo(map); battleLayer = L.layerGroup().addTo(map);
    map.on('zoomend', () => { zoomClasses(); drawPoints(); drawAerodromes(); drawRivers(); });
    map.on('moveend', () => { drawPoints(); drawAerodromes(); });
    map.on('click', (e) => showPlace(e.latlng.lat, e.latlng.lng));
    zoomClasses();
    $('#credit').textContent = `${M.image.credit}. Railways, trenches, bridges, stations, factories, camps, forts, aerodromes and artillery positions from IL-2's own map data; front lines from the public histories of each battle.`;
    // the view
    $('#sel-view').innerHTML = '<option value="date">A day of the war</option><optgroup label="Battles: the line before and after">' +
      M.battles.map((b, i) => `<option value="b${i}">${esc(b.label)}</option>`).join('') + '</optgroup>';
    // the page opens on the Battle of Arras (9 April - 16 May 1917)
    const arras = M.battles.findIndex((b) => /Arras/.test(b.name));
    if (arras >= 0) $('#sel-view').value = 'b' + arras;
    $('#sel-view').onchange = render;
    $('#inp-date').onchange = render;
    $$('#view-when button').forEach((b) => b.onclick = () => { S.when = b.dataset.when; $$('#view-when button').forEach((x) => x.classList.toggle('on', x === b)); render(); });
    $$('#view-side button').forEach((b) => b.onclick = () => { S.mySide = +b.dataset.side; $$('#view-side button').forEach((x) => x.classList.toggle('on', x === b)); render(); });
    $('#place-close').onclick = () => $('#place').classList.add('hidden');
    // the layers
    const redraw = { picture: () => (S.show.picture ? picLayer.addTo(map) : picLayer.remove()), trench: drawLines, rivers: drawRivers, af: drawAerodromes };
    $$('#mapkey input[data-show]').forEach((cb) => {
      S.show[cb.dataset.show] = cb.checked;
      cb.onchange = () => { S.show[cb.dataset.show] = cb.checked; (redraw[cb.dataset.show] || render)(); };
    });
    const sh = $('#map-shade'), shv = $('#map-shade-v');
    sh.oninput = () => { shv.textContent = sh.value + '%'; shadeLayer.setStyle({ fillOpacity: sh.value / 100 }); };
    $$('#mapkey [data-sym]').forEach((el) => { el.innerHTML = window.mapIcon(el.dataset.sym, el.dataset.side || 'enemy', 20); });
    $$('.collapsible .toggle').forEach((t) => t.onclick = () => t.parentElement.classList.toggle('collapsed'));
    $('#btn-full').onclick = () => { $('#mapbox').classList.toggle('full'); document.body.classList.toggle('mapfull'); setTimeout(() => map.invalidateSize(), 60); };
    drawLines(); drawRivers(); render();
    $('#busy').remove();
  }
  start().catch((e) => { $('#busy').textContent = 'The map could not be loaded: ' + e.message; console.error(e); });
})();
