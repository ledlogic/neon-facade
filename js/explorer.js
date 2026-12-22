// Mix Explorer: a 2D colour grid (hue across, lightness down) with sliders, and a detail
// panel for the picked colour: hex, RGB, HSL, closest Warpaints Fanatic paints and an
// Essentials acrylic mix. Renders into its own <section>; the app passes in shared helpers.
import { hexToRgb, rgbToHex, rgbToLab, labToLch, deltaE2000 } from './color.js';
import { matchPaints } from './generator.js';
import { findMix, mixNote, mixQuality, recipeText } from './mix.js';

const COLS = 24, ROWS = 11;

export function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, Math.round(l * 100)];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)];
}

const normHex = v => {
  let h = String(v || '').trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(h)) h = h.split('').map(c => c + c).join('');
  return /^[0-9a-f]{6}$/.test(h) ? '#' + h : null;
};

export function createExplorer({ root, D, tubes, paintRow, recipeHTML, tubeLink, esc, copy, onState }) {
  const st = { h: 0, w: 360, sat: 85, lmin: 12, lmax: 92, hex: '#ff2fa8' };
  const mixCache = new Map();
  const mixable = tubes.filter(t => t.kind !== 'metallic');

  root.innerHTML = `
    <div class="xgrid-wrap card">
      <div class="xcontrols">
        ${slider('xH', 'Hue start', 0, 359, st.h, '°')}
        ${slider('xW', 'Hue span', 20, 360, st.w, '°')}
        ${slider('xS', 'Saturation', 0, 100, st.sat, '%')}
        ${slider('xLmin', 'Darkest', 2, 60, st.lmin, '%')}
        ${slider('xLmax', 'Lightest', 40, 98, st.lmax, '%')}
      </div>
      <div id="xGrid" class="xgrid" role="grid" aria-label="Colour grid, hue across and lightness down"></div>
      <p class="meta">Hue runs across, lightness runs down, and the bottom row is greys. Click any square, or type a hex or use the picker on the right.</p>
    </div>
    <div id="xDetail" class="xdetail card" aria-live="polite"></div>`;

  function slider(id, label, min, max, val, unit) {
    return `<label class="xslider"><span>${label} <b id="${id}Val">${val}${unit}</b></span>
      <input type="range" id="${id}" min="${min}" max="${max}" value="${val}" data-unit="${unit}"></label>`;
  }

  const $ = s => root.querySelector(s);
  const target = hex => { const rgb = hexToRgb(hex); const lab = rgbToLab(rgb); return { hex, rgb, lab, lch: labToLch(lab) }; };

  function cellHexes() {
    const rows = [];
    const step = st.w >= 360 ? st.w / COLS : st.w / (COLS - 1);
    for (let r = 0; r < ROWS; r++) {
      const L = st.lmax - (st.lmax - st.lmin) * r / (ROWS - 1);
      const row = [];
      for (let c = 0; c < COLS; c++) row.push(hslToHex((st.h + step * c) % 360, st.sat, L));
      rows.push(row);
    }
    const greys = [];
    for (let c = 0; c < COLS; c++) greys.push(hslToHex(0, 0, 97 - 94 * c / (COLS - 1)));
    rows.push(greys);
    return rows;
  }

  function renderGrid() {
    $('#xGrid').innerHTML = cellHexes().map(row => row.map(h =>
      `<button class="xcell${h === st.hex ? ' on' : ''}" style="background:${h}" data-hex="${h}" aria-label="${h}" title="${h.toUpperCase()}"></button>`
    ).join('')).join('');
  }

  function mixOf(t) {
    if (!mixCache.has(t.hex)) mixCache.set(t.hex, findMix(t, tubes));
    return mixCache.get(t.hex);
  }

  function nearestTube(t) {
    let best = null;
    for (const tb of mixable) {
      const dE = deltaE2000(t.lab, tb.lab);
      if (!best || dE < best.dE) best = { tube: tb, dE };
    }
    return best;
  }

  function tubeRow(nt) {
    const href = tubeLink(nt.tube);
    const name = esc(nt.tube.name);
    return `<div class="mixrow"><span class="mixchips"><i style="background:${nt.tube.hex}"></i></span>
      <span class="mixtext">${href ? `<a href="${href}" target="_blank" rel="noopener" title="${esc(nt.tube.code)}">${name}</a>` : name}, straight from the tube</span>
      <span class="de q${mixQuality(nt.dE)}">ΔE ${nt.dE.toFixed(1)}</span></div>`;
  }

  function renderDetail() {
    const t = target(st.hex);
    const [hh, ss, ll] = rgbToHsl(t.rgb);
    const m = matchPaints(t, D.paints);
    let extra = '';
    if (m.fluoro && m.fluoro.dE < 25) extra += `<p class="opt-label">Fluorescent option</p>${paintRow(m.fluoro)}`;
    if (m.metallic && m.metallic.dE < 12 && !m.best.some(b => b.paint.kind === 'metallic')) extra += `<p class="opt-label">Metallic option</p>${paintRow(m.metallic)}`;
    const mx = mixOf(t);
    const note = mx ? mixNote(t, mx) : '';
    const nt = nearestTube(t);
    $('#xDetail').innerHTML = `
      <div class="xsel">
        <div class="xbig" style="background:${t.hex}"></div>
        <div class="xsel-info">
          <div class="xinputs">
            <label>Hex <input id="xHex" value="${t.hex.toUpperCase()}" maxlength="7" spellcheck="false" autocomplete="off"></label>
            <input type="color" id="xPick" value="${t.hex}" aria-label="Colour picker">
          </div>
          <dl class="vals"><dt>HEX</dt><dd>${t.hex.toUpperCase()}</dd><dt>RGB</dt><dd>${t.rgb.join(', ')}</dd><dt>HSL</dt><dd>${hh}°, ${ss}%, ${ll}%</dd></dl>
        </div>
      </div>
      <div class="xsection">
        <p class="opt-label">Closest Army Painter Warpaints Fanatic</p>
        ${m.best.map(x => paintRow(x)).join('')}${extra}
      </div>
      <div class="xsection">
        <p class="opt-label">Royal &amp; Langnickel Essentials mix</p>
        ${mx ? `<div class="mixrow"><span class="mixchips"><i style="background:${mx.hex}"></i></span>
          <span class="mixtext">${recipeHTML(mx)}</span><span class="de q${mixQuality(mx.dE)}">ΔE ${mx.dE.toFixed(1)}</span></div>` : '<p class="meta">No tube data loaded.</p>'}
        ${note ? `<p class="mixnote">${esc(note)}</p>` : ''}
        ${nt ? `<p class="opt-label">Closest single tube</p>${tubeRow(nt)}` : ''}
        <p class="mixnote">The chip beside the recipe is the colour the mix should come out as. Mix the parts given, then adjust by eye.</p>
      </div>
      <button id="xCopy" class="btn small">Copy colour and paints</button>`;
    $('#xHex').addEventListener('change', e => {
      const h = normHex(e.target.value);
      if (h) select(h); else e.target.value = st.hex.toUpperCase();
    });
    $('#xPick').addEventListener('input', e => select(e.target.value.toLowerCase()));
    $('#xCopy').addEventListener('click', () => copy(summary(t, m, mx, nt), 'Colour and paints copied'));
  }

  function summary(t, m, mx, nt) {
    const [hh, ss, ll] = rgbToHsl(t.rgb);
    const lines = [`Colour ${t.hex.toUpperCase()}  RGB ${t.rgb.join(', ')}  HSL ${hh}°, ${ss}%, ${ll}%`, '', 'Closest Warpaints Fanatic:'];
    for (const b of m.best) lines.push(`  ${b.paint.name} (${b.paint.code}) ΔE ${b.dE.toFixed(1)}`);
    if (mx) lines.push('', `Essentials mix: ${recipeText(mx, true)} (ΔE ${mx.dE.toFixed(1)})`);
    if (nt) lines.push(`Closest single tube: ${nt.tube.name} (${nt.tube.code}) ΔE ${nt.dE.toFixed(1)}`);
    return lines.join('\n');
  }

  function select(hex) {
    st.hex = hex;
    root.querySelectorAll('.xcell.on').forEach(b => b.classList.remove('on'));
    root.querySelectorAll(`.xcell[data-hex="${hex}"]`).forEach(b => b.classList.add('on'));
    renderDetail();
    onState(params());
  }

  root.addEventListener('input', e => {
    const map = { xH: 'h', xW: 'w', xS: 'sat', xLmin: 'lmin', xLmax: 'lmax' };
    const key = map[e.target.id];
    if (!key) return;
    st[key] = +e.target.value;
    if (st.lmin > st.lmax - 10) { if (key === 'lmin') st.lmax = st.lmin + 10; else st.lmin = st.lmax - 10; syncSliders(); }
    $('#' + e.target.id + 'Val').textContent = e.target.value + e.target.dataset.unit;
    renderGrid();
    onState(params());
  });
  $('#xGrid').addEventListener('click', e => {
    const b = e.target.closest('.xcell');
    if (b) select(b.dataset.hex);
  });

  function syncSliders() {
    for (const [id, key] of [['xH', 'h'], ['xW', 'w'], ['xS', 'sat'], ['xLmin', 'lmin'], ['xLmax', 'lmax']]) {
      const el = $('#' + id);
      el.value = st[key];
      $('#' + id + 'Val').textContent = st[key] + el.dataset.unit;
    }
  }

  function params() {
    return { c: st.hex.slice(1), h: st.h, w: st.w, sat: st.sat, lmin: st.lmin, lmax: st.lmax };
  }

  function load(p) {
    const num = (k, lo, hi) => { const v = parseInt(p.get(k), 10); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : null; };
    const set = (key, v) => { if (v !== null) st[key] = v; };
    set('h', num('h', 0, 359)); set('w', num('w', 20, 360)); set('sat', num('sat', 0, 100));
    set('lmin', num('lmin', 2, 60)); set('lmax', num('lmax', 40, 98));
    const h = normHex(p.get('c'));
    if (h) st.hex = h;
    syncSliders();
    renderGrid();
    renderDetail();
  }

  function show() { renderGrid(); renderDetail(); onState(params()); }

  // New random grid (hue start and saturation) and a random colour from it, greys excluded.
  function regenerate(rnd = Math.random) {
    st.h = Math.floor(rnd() * 360);
    st.sat = 35 + Math.floor(rnd() * 66);
    syncSliders();
    const rows = cellHexes().slice(0, ROWS);
    const row = rows[Math.floor(rnd() * rows.length)];
    st.hex = row[Math.floor(rnd() * row.length)];
    renderGrid();
    renderDetail();
    onState(params(), true);
  }

  return { load, show, params, regenerate };
}
