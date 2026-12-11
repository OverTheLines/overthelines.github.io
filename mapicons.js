/* Over the Lines - the map's symbols: filled shapes, red on enemy ground and blue on ours
   (set B of the choices, picked 8 Dec 2026). Drawn for the app as plain SVG. Used by the map page (app.js). */
'use strict';
(function () {
  const DEFS = `<symbol id="mi-B-af" viewBox="0 0 32 32"><rect x="4" y="4" width="24" height="24" rx="2" fill="currentColor" stroke="#fff" stroke-width="2"/><path d="M8 16h16M16 8v16" stroke="#fff" stroke-width="3"/></symbol>
<symbol id="mi-B-fac" viewBox="0 0 32 32"><path d="M3 28V14l7 4v-4l7 4v-4l6 3V5h6v23Z" fill="currentColor" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/></symbol>
<symbol id="mi-B-stn" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="currentColor" stroke="#fff" stroke-width="2"/><path d="M8 19h16M8 13h16" stroke="#fff" stroke-width="2.2"/></symbol>
<symbol id="mi-B-rh" viewBox="0 0 32 32"><path d="M16 3 29 26H3Z" fill="currentColor" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M9 21h14M12 17v7M20 17v7" stroke="#fff" stroke-width="1.8"/></symbol>
<symbol id="mi-B-brr" viewBox="0 0 32 32"><rect x="3" y="10" width="26" height="12" rx="6" fill="currentColor" stroke="#fff" stroke-width="2"/><path d="M8 16h16" stroke="#fff" stroke-width="2.5"/></symbol>
<symbol id="mi-B-brl" viewBox="0 0 32 32"><rect x="3" y="10" width="26" height="12" rx="6" fill="currentColor" stroke="#fff" stroke-width="2"/><path d="M8 16h16M12 12v8M16 12v8M20 12v8" stroke="#fff" stroke-width="1.8"/></symbol>
<symbol id="mi-B-art" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="currentColor" stroke="#fff" stroke-width="2"/><circle cx="12" cy="20" r="3.4" fill="#fff"/><path d="M13 18 23 9" stroke="#fff" stroke-width="3" stroke-linecap="round"/></symbol>
<symbol id="mi-B-camp" viewBox="0 0 32 32"><path d="M16 3 29 26H3Z" fill="currentColor" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M16 12 21 23H11Z" fill="#fff"/></symbol>
<symbol id="mi-B-fort" viewBox="0 0 32 32"><path d="M16 3l12 7v12l-12 7-12-7V10Z" fill="currentColor" stroke="#fff" stroke-width="2"/><path d="M10 13h12v8H10zM10 13v-3M14 13v-3M18 13v-3M22 13v-3" stroke="#fff" stroke-width="1.8" fill="none"/></symbol>
<symbol id="mi-B-bat" viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="#f2c94c" stroke="#5a3e00" stroke-width="2"/><path d="M9 9l14 14M23 9 9 23" stroke="#5a3e00" stroke-width="3" stroke-linecap="round"/></symbol>
<symbol id="mi-B-bal" viewBox="0 0 32 32"><ellipse cx="16" cy="13" rx="8" ry="10" fill="currentColor" stroke="#fff" stroke-width="2"/><path d="M16 23v7" stroke="currentColor" stroke-width="2"/></symbol>


`;
  const holder = document.createElement('div');
  holder.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${DEFS}</defs></svg>`;
  document.body.appendChild(holder.firstChild);
  const set = 'B';
  // side: 'own' (blue), 'enemy' (red) or '' (neutral brown)
  window.mapIcon = (id, side, px = 20) => {
    const col = side === 'own' ? '#23508f' : side === 'enemy' ? '#a3241b' : '#6b5a3a';
    return `<svg class="mi" width="${px}" height="${px}" viewBox="0 0 32 32" style="color:${col}"><use href="#mi-${set}-${id}"/></svg>`;
  };
})();
