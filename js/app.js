import { prepare, generate, scorePalette, generateOpen, scoreOpen, openPool, nameFor, matchQuality } from './generator.js';
import { VERSION } from './version.js';
import { prepareTubes, findMix, recipeText, mixNote, mixQuality } from './mix.js';
import { generateVehicle, scoreVehicle, vehiclePool, slotSpec } from './vehicle.js';
import { createExplorer } from './explorer.js';

const $ = sel => document.querySelector(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let D, current = null, explorer = null;
let tubes = [], tubeByCode = {}, storedMixes = {}, essMeta = {};
const liveMixes = new Map();
// Show/hide checkboxes: input id, body class added when unchecked, localStorage key.
const TOGGLES = [
  { id: 'showWarpaints', cls: 'hide-wp', key: 'neonfacade.showWarpaints' },
  { id: 'showMix', cls: 'hide-mix', key: 'neonfacade.showMix' },
];
const shown = id => $('#' + id).checked;
let mode = 'cyber';
const MODES = {
  cyber: { label: 'Cyberpunk', sub: 'Cyberpunk building palettes' },
  open: { label: 'Any Warpaints', sub: 'Five-paint schemes built from the whole Warpaints Fanatic range' },
  vehicle: { label: 'Vehicles', sub: 'Vehicle schemes: panels, glass, lights, panel lines and weathering' },
  explore: { label: 'Mix Explorer', sub: 'Pick any colour for its closest Fanatic paints and an Essentials mix' },
};
const MODE_IDS = Object.keys(MODES);
const urlMode = v => (MODE_IDS.includes(v) ? v : 'cyber');
const roles = () => ({ open: D.openRoles, vehicle: D.vehicleRoles }[mode] || D.roles);
const schemeById = () => ({ open: D.openSchemeById, vehicle: D.vehicleSchemeById }[mode] || D.schemeById);
const schemeList = () => ({ open: D.openSchemes, vehicle: D.vehicleSchemes }[mode] || D.schemes);
const generator = () => ({ open: generateOpen, vehicle: generateVehicle }[mode] || generate);
const scorer = () => ({ open: scoreOpen, vehicle: scoreVehicle }[mode] || scorePalette);
const paintMode = () => mode !== 'cyber'; // swatches are real paints rather than colours matched to paints
let locks = [];
const blank = v => roles().map(() => v);

// ---------- loading ----------
async function getJSON(name, fallback) {
  try {
    const r = await fetch(`data/${name}.json`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } catch (e) {
    if (fallback !== undefined) return fallback;
    throw new Error(`Could not load data/${name}.json`);
  }
}

async function init() {
  $('#version').textContent = `v${VERSION}`;
  for (const t of TOGGLES) {
    let on = true;
    try { on = localStorage.getItem(t.key) !== 'off'; } catch {}
    $('#' + t.id).checked = on;
    document.body.classList.toggle(t.cls, !on);
  }
  try {
    const [paints, colors, roles, schemes, names, ess, mixes] = await Promise.all([
      getJSON('paints'), getJSON('colors'), getJSON('roles'), getJSON('schemes'), getJSON('names'),
      getJSON('essentials', { tubes: [] }), getJSON('mixes', { mixes: {} }),
    ]);
    tubes = prepareTubes(ess);
    essMeta = ess;
    tubeByCode = Object.fromEntries(tubes.map(t => [t.code, t]));
    storedMixes = mixes.mixes || {};
    D = prepare({ paints, colors, roles, schemes, names });
  } catch (e) {
    $('#swatches').innerHTML = `<p class="error">${esc(e.message)}. If you opened index.html straight from disk, serve the folder instead (see README).</p>`;
    return;
  }
  explorer = createExplorer({
    root: $('#explorer'), D, tubes, paintRow, recipeHTML, tubeLink, esc, copy,
    onState: (params, push = false) => {
      if (mode !== 'explore') return;
      const u = new URL(location.href);
      u.search = '';
      u.searchParams.set('m', 'explore');
      for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
      history[push ? 'pushState' : 'replaceState'](null, '', u);
    },
  });
  setMode(urlMode(new URLSearchParams(location.search).get('m')), false);
  if (!loadFromUrl()) regenerate(false);
  bind();
}

// ---------- URL ----------
function loadFromUrl() {
  const p = new URLSearchParams(location.search);
  const m = urlMode(p.get('m'));
  if (m !== mode) setMode(m, false);
  if (mode === 'explore') { explorer.load(p); return true; }
  const s = p.get('s');
  if (!s) return false;
  const ids = s.split('.');
  const valid = (id, i) => {
    const c = D.byId[id];
    if (!c) return false;
    if (mode === 'open') return openPool(D, i).includes(c);
    if (mode === 'vehicle') return vehiclePool(D, i).includes(c);
    return c.tone === D.roles[i].tone;
  };
  if (ids.length !== roles().length || !ids.every(valid)) {
    toast('That link has colours this version does not know, generated a new set');
    return false;
  }
  const scheme = schemeById()[p.get('k')] ? p.get('k') : schemeList()[0].id;
  setCurrent({ ids, scheme, notes: scorer()(D, ids, schemeById()[scheme]).notes }, null);
  return true;
}
function setUrl(push) {
  const u = new URL(location.href);
  u.search = '';
  u.searchParams.set('s', current.ids.join('.'));
  u.searchParams.set('k', current.scheme);
  if (mode !== 'cyber') u.searchParams.set('m', mode);
  history[push ? 'pushState' : 'replaceState'](null, '', u);
}

// ---------- generation ----------
function regenerate(push = true, onlySlot = null) {
  if (mode === 'explore') { explorer.regenerate(); return; }
  const locked = current
    ? current.ids.map((id, i) => (onlySlot !== null ? (i === onlySlot ? null : id) : (locks[i] ? id : null)))
    : blank(null);
  const res = generator()(D, {
    locked,
    temperature: parseFloat($('#temp').value),
    avoid: current?.ids.join('.'),
    scheme: onlySlot !== null ? current.scheme : undefined,
  });
  if (!res) { toast('No valid combination with those locks'); return; }
  setCurrent(res, push);
}

function setCurrent(res, push) {
  current = { ...res, name: nameFor(D, res.ids, res.scheme, mode) };
  render();
  if (push !== null) setUrl(push);
}

function setMode(m, regen = true) {
  mode = m;
  locks = blank(false);
  current = null;
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
  $('#subtitle').textContent = MODES[mode].sub;
  document.body.dataset.mode = mode;
  if (mode === 'explore') {
    document.title = 'Mix Explorer · Neon Facade';
    if (regen) { history.pushState(null, '', '?m=explore'); explorer.show(); }
    return;
  }
  if (regen) regenerate(true);
}

// ---------- Essentials mixes ----------
function mixFor(c) {
  if (!tubes.length) return null;
  const s = storedMixes[c.id];
  if (s && s.hex.toLowerCase() === c.hex.toLowerCase() && s.items.every(([code]) => tubeByCode[code])) {
    return { items: s.items.map(([code, p]) => [tubeByCode[code], p]), hex: s.mix, dE: s.dE };
  }
  if (!liveMixes.has(c.id + c.hex)) liveMixes.set(c.id + c.hex, findMix(c, tubes));
  return liveMixes.get(c.id + c.hex);
}

function tubeLink(t) {
  if (t.walmart) return t.walmart;
  if (!essMeta.linkTemplate) return null;
  const q = (essMeta.linkQuery || '{name}').replace('{name}', t.name).replace('{code}', t.code);
  return essMeta.linkTemplate.replace('{query}', encodeURIComponent(q).replace(/%20/g, '+'));
}

function recipeHTML(m) {
  const link = t => {
    const href = tubeLink(t);
    const name = esc(t.name);
    return href ? `<a href="${href}" target="_blank" rel="noopener" title="${esc(t.raa === false ? t.code.replace('Walmart ', 'Walmart item ') : t.code + ' at Walmart')}">${name}</a>` : name;
  };
  const items = m.items.slice().sort((a, b) => b[1] - a[1]);
  if (items.length === 1) return `${link(items[0][0])}, straight from the tube`;
  return items.map(([t, p]) => `${p} ${p === 1 ? 'part' : 'parts'} ${link(t)}`).join(' + ');
}

function mixHTML(c) {
  const m = mixFor(c);
  if (!m) return '';
  const note = mixNote(c, m);
  const codes = m.items.map(([t, p]) => `${t.name} ${t.code}`).join(', ');
  return `<div class="mix"><p class="opt-label">Essentials acrylic mix</p>
      <div class="mixrow" title="${esc(codes)}"><span class="mixchips"><i style="background:${m.hex}"></i></span>
      <span class="mixtext">${recipeHTML(m)}</span><span class="de q${mixQuality(m.dE)}">ΔE ${m.dE.toFixed(1)}</span></div>
      ${note ? `<p class="mixnote">${esc(note)}</p>` : ''}</div>`;
}

// ---------- rendering ----------
function paintRow(m, exact = false) {
  const q = exact ? { tier: 1, label: 'This paint' } : matchQuality(m.dE);
  const p = m.paint;
  const href = D.linkTemplate.replace('{code}', encodeURIComponent(p.code));
  const flag = p.hueConfirmed === false ? ' <span class="flag" title="Glow hue not confirmed from the manufacturer">?</span>' : '';
  return `<a class="paint" href="${href}" target="_blank" rel="noopener" title="${esc(q.label)}">
    <span class="dot" style="background:${p.hex}"></span>
    <span class="pn">${esc(p.name)}${flag}</span>
    <span class="code">${p.code}</span>
    <span class="de q${q.tier}">${exact ? 'Paint' : 'ΔE ' + m.dE.toFixed(1)}</span></a>`;
}

function openSwatchBody(c) {
  const kind = { metallic: 'Metallic', fluoro: 'Fluorescent', effect: 'Effect', wash: 'Wash' }[c.kind];
  return `<dl class="vals"><dt>CODE</dt><dd>${c.code}</dd><dt>HEX</dt><dd>${c.hex.toUpperCase()}</dd><dt>RGB</dt><dd>${c.rgb.join(', ')}</dd><dt>RANGE</dt><dd>${esc(c.family)}${kind && kind !== c.family ? ' · ' + kind : ''}</dd></dl>
      <div class="paints"><p class="opt-label">Warpaints Fanatic</p>${paintRow({ paint: c, dE: 0 }, true)}
      ${c.desc ? `<p class="wash-desc">${esc(c.desc)}</p>` : ''}
      <p class="opt-label">Close alternatives</p>${c.matches.best.slice(0, 2).map(m => paintRow(m)).join('')}</div>`;
}

function swatchHTML(c, role, slot) {
  const m = c.matches;
  const tools = `<div class="tools">
        <button class="tool" data-act="lock" aria-pressed="${locks[slot]}">${locks[slot] ? 'Locked' : 'Lock'}</button>
        <button class="tool" data-act="reroll">Reroll</button>
      </div>`;
  if (paintMode()) {
    const tip = mode === 'vehicle' ? slotSpec(D, schemeById()[current.scheme], slot).tip : '';
    return `<article class="swatch k-${c.kind} ${locks[slot] ? 'locked' : ''}" data-slot="${slot}">
    <div class="chip" style="--c:${c.hex}"><span class="role">${slot + 1} · ${esc(role.label)}</span></div>
    <div class="body">
      <h3>${esc(c.name.replace(' (Effects)', ''))}</h3>
      <p class="usage">${esc(role.usage)}</p>
      ${tip ? `<p class="tip">${esc(tip)}</p>` : ''}
      ${openSwatchBody(c)}
      ${mixHTML(c)}
      ${tools}
    </div></article>`;
  }
  let extra = '';
  if (role.tone === 'lit' && m.fluoro && m.fluoro.dE < 30) extra = `<p class="opt-label">Fluorescent option</p>${paintRow(m.fluoro)}`;
  else if (c.tags?.includes('metal') && m.metallic && !m.best.some(b => b.paint.kind === 'metallic')) extra = `<p class="opt-label">Metallic option</p>${paintRow(m.metallic)}`;
  return `<article class="swatch ${role.tone} ${locks[slot] ? 'locked' : ''}" data-slot="${slot}">
    <div class="chip" style="--c:${c.hex}"><span class="role">${slot + 1} · ${esc(role.label)}</span></div>
    <div class="body">
      <h3>${esc(c.name)}</h3>
      <p class="usage">${esc(role.usage)}</p>
      <dl class="vals"><dt>HEX</dt><dd>${c.hex.toUpperCase()}</dd><dt>RGB</dt><dd>${c.rgb.join(', ')}</dd></dl>
      <div class="paints"><p class="opt-label">Warpaints Fanatic</p>${m.best.map(x => paintRow(x)).join('')}${extra}</div>
      ${mixHTML(c)}
      ${tools}
    </div></article>`;
}

function render() {
  const cols = current.ids.map(id => D.byId[id]);
  const scheme = schemeById()[current.scheme];
  $('#setName').textContent = current.name;
  document.title = `${current.name} · ${MODES[mode].label} · Neon Facade`;
  $('#schemeLabel').textContent = scheme.label;
  $('#schemeNote').textContent = scheme.note;
  $('#notes').innerHTML = (current.notes || []).map(n => `<li>${esc(n)}</li>`).join('');
  $('#strip').innerHTML = cols.map(c => `<span style="background:${c.hex}"></span>`).join('');
  $('#swatches').innerHTML = cols.map((c, i) => swatchHTML(c, roles()[i], i)).join('');
}

function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// The Warpaints bottles a set needs, in swatch order, each with the swatches that use it.
function warpaintsNeeded() {
  const need = new Map();
  const add = (p, use) => {
    if (!need.has(p.code)) need.set(p.code, { paint: p, uses: [] });
    need.get(p.code).uses.push(use);
  };
  current.ids.forEach((id, i) => {
    const c = D.byId[id], label = roles()[i].label;
    if (paintMode()) { add(c, label); return; }
    add(c.matches.best[0].paint, label);
    if (D.roles[i].tone === 'lit' && c.matches.fluoro && c.matches.fluoro.dE < 30) add(c.matches.fluoro.paint, label + ' (glow)');
  });
  return [...need.values()];
}

function tubesNeeded() {
  const need = new Map();
  current.ids.forEach((id, i) => {
    const mx = mixFor(D.byId[id]);
    if (!mx) return;
    for (const [t, parts] of mx.items) {
      if (!need.has(t.code)) need.set(t.code, { tube: t, uses: [] });
      need.get(t.code).uses.push(`${roles()[i].label} ${parts}pt`);
    }
  });
  return [...need.values()];
}

function shoppingText() {
  const rule = '-'.repeat(60);
  const out = [
    current.name.toUpperCase(),
    `${MODES[mode].label} · ${schemeById()[current.scheme].label}`,
    `Link: ${location.href}`,
    `Made with Neon Facade v${VERSION} on ${new Date().toISOString().slice(0, 10)}`,
    '', rule, 'SWATCHES', rule,
    ...paintList().split('\n').slice(3),
  ];
  if (shown('showWarpaints')) {
    const wp = warpaintsNeeded();
    out.push('', rule, `ARMY PAINTER WARPAINTS FANATIC TO BUY (${wp.length})`, rule);
    for (const { paint: p, uses } of wp) {
      const kind = p.kind === 'wash' ? 'Wash ' : '';
      out.push(`[ ] ${p.code}  ${kind}${p.name}  ${p.hex.toUpperCase()}  for ${uses.join(', ')}`);
    }
  }
  if (shown('showMix') && tubes.length) {
    const tb = tubesNeeded();
    out.push('', rule, `ROYAL & LANGNICKEL ESSENTIALS 120 ML TUBES TO BUY (${tb.length})`, rule);
    for (const { tube: t, uses } of tb) {
      out.push(`[ ] ${t.code}  ${t.name}  for ${uses.join(', ')}`);
      const href = tubeLink(t);
      if (href) out.push(`    ${href}`);
    }
    out.push('', 'Mix ratios are a starting point: mix the parts given, then adjust by eye.');
  }
  out.push('');
  return out.join('\r\n');
}

function downloadList() {
  const slug = current.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'paint-list';
  download(`${slug}-paints.txt`, shoppingText(), 'text/plain;charset=utf-8');
  toast('Paint list downloaded');
}

function paintList() {
  const lines = [`${current.name} (${schemeById()[current.scheme].label})`, location.href, ''];
  if (paintMode()) {
    current.ids.forEach((id, i) => {
      const c = D.byId[id];
      lines.push(`${roles()[i].label}: Warpaints Fanatic ${c.kind === 'wash' ? 'Wash ' : ''}${c.name} (${c.code}) ${c.hex.toUpperCase()}`);
      const mx = shown('showMix') && mixFor(c);
      if (mx) lines.push(`  Essentials mix: ${recipeText(mx, true)} (ΔE ${mx.dE.toFixed(1)})`);
    });
    return lines.join('\n');
  }
  current.ids.forEach((id, i) => {
    const c = D.byId[id], m = c.matches.best[0];
    let line = `${D.roles[i].label}: ${c.name} ${c.hex.toUpperCase()}`;
    if (shown('showWarpaints')) {
      line += ` -> Warpaints Fanatic ${m.paint.name} (${m.paint.code}, ΔE ${m.dE.toFixed(1)})`;
      if (D.roles[i].tone === 'lit' && c.matches.fluoro && c.matches.fluoro.dE < 30) line += `, glow: ${c.matches.fluoro.paint.name} (${c.matches.fluoro.paint.code})`;
    }
    lines.push(line);
    const mx = shown('showMix') && mixFor(c);
    if (mx) lines.push(`  Essentials mix: ${recipeText(mx, true)} (ΔE ${mx.dE.toFixed(1)})`);
  });
  return lines.join('\n');
}

// ---------- events ----------
function bind() {
  $('#regen').addEventListener('click', () => regenerate(true));
  $('#modes').addEventListener('click', e => {
    const b = e.target.closest('button[data-mode]');
    if (b && b.dataset.mode !== mode) setMode(b.dataset.mode);
  });
  $('#copyLink').addEventListener('click', () => copy(location.href, 'Link copied'));
  $('#copyList').addEventListener('click', () => copy(paintList(), 'Paint list copied'));
  $('#downloadList').addEventListener('click', downloadList);
  for (const t of TOGGLES) {
    $('#' + t.id).addEventListener('change', e => {
      document.body.classList.toggle(t.cls, !e.target.checked);
      try { localStorage.setItem(t.key, e.target.checked ? 'on' : 'off'); } catch {}
    });
  }
  $('#temp').addEventListener('input', e => { $('#tempVal').textContent = (+e.target.value).toFixed(1); });

  $('#swatches').addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const slot = +b.closest('.swatch').dataset.slot;
    const act = b.dataset.act;
    if (act === 'lock') { locks[slot] = !locks[slot]; render(); }
    else if (act === 'reroll') regenerate(true, slot);
  });

  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.repeat) return;
    const tag = document.activeElement?.tagName;
    if (['TEXTAREA', 'INPUT', 'BUTTON', 'A', 'SELECT', 'LABEL'].includes(tag)) return;
    e.preventDefault(); regenerate(true);
  });

  window.addEventListener('popstate', () => { if (!loadFromUrl()) regenerate(false); });
}

async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { prompt('Copy this:', text); }
}

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

init();
