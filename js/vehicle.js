// Vehicle mode: seven slots, each filled straight from the Fanatic range (washes included).
// Pure logic, no DOM. Each slot has default constraints in roles.json (vehicleRoles[].spec)
// that a scheme in schemes.json (vehicleSchemes[].slots[key]) can override.
import { deltaE2000, hueDist } from './color.js';
import { pickWeighted, emptyModel, pairKey, PAIRS } from './generator.js';

const HUELESS = 10;
const hasHue = c => c.lch.C >= HUELESS;
const BODY = 0, PANEL = 5;

function inHue(h, [a, b]) { return a <= b ? h >= a && h <= b : h >= a || h <= b; }
function distToRange(h, [a, b]) { return inHue(h, [a, b]) ? 0 : Math.min(hueDist(h, a), hueDist(h, b)); }

export function vehiclePool(D, slot) {
  const kinds = D.vehicleRoles[slot]?.kinds || ['standard'];
  return [...D.paints, ...D.washes].filter(p => kinds.includes(p.kind));
}

// The constraints for one slot under one scheme.
export function slotSpec(D, scheme, slot) {
  const role = D.vehicleRoles[slot];
  const base = role.spec || {};
  const over = (scheme.slots && scheme.slots[role.key]) || {};
  return { ...base, ...over, kindWeight: { ...(base.kindWeight || {}), ...(over.kindWeight || {}) } };
}

// How well one paint fits one slot, as a log-weight: 0 is perfect, negative is worse.
export function slotFit(spec, p, chosen) {
  const { L, C, h } = p.lch;
  let s = 0;
  if (spec.minC != null) s -= Math.max(0, spec.minC - C) / 8;
  if (spec.maxC != null) s -= Math.max(0, C - spec.maxC) / 8;
  if (spec.minL != null) s -= Math.max(0, spec.minL - L) / 6;
  if (spec.maxL != null) s -= Math.max(0, L - spec.maxL) / 6;
  if (spec.hueIn) {
    if (hasHue(p)) s -= Math.min(distToRange(h, spec.hueIn), 60) / 12;
    else if (!spec.neutralOk) s -= 1;
  }
  if (spec.prefer && spec.prefer.includes(p.code)) s += 1.2;
  if (spec.avoid && spec.avoid.includes(p.code)) s -= 4;
  s += spec.kindWeight?.[p.kind] || 0;
  const other = k => (k != null ? chosen[k] : null);
  if (spec.rel && other(spec.rel.to)) {
    const o = other(spec.rel.to);
    if (hasHue(p) && hasHue(o)) {
      const dev = (hueDist(h, o.lch.h) - spec.rel.hue) / spec.rel.tol;
      s -= Math.min(dev * dev, 4);
    } else if (!spec.rel.neutralOk) s -= 0.5;
  }
  if (spec.minDE && other(spec.minDE.to)) {
    const d = deltaE2000(p.lab, other(spec.minDE.to).lab);
    if (d < spec.minDE.value) s -= (spec.minDE.value - d) / 6;
  }
  if (spec.maxDE && other(spec.maxDE.to)) {
    const d = deltaE2000(p.lab, other(spec.maxDE.to).lab);
    if (d > spec.maxDE.value) s -= (d - spec.maxDE.value) / 6;
  }
  return s;
}

export function scoreVehicle(D, ids, scheme, model = emptyModel()) {
  const cols = ids.map(id => D.byId[id]);
  const chosen = {};
  let s = 0;
  cols.forEach((c, i) => { chosen[i] = c; });
  cols.forEach((c, i) => { s += slotFit(slotSpec(D, scheme, i), c, chosen); });
  const notes = [];
  const body = cols[BODY], panel = cols[PANEL];

  // panel lines must read darker than the body, unless the body is already near black
  if (body.lch.L >= 30) {
    const dL = body.lch.L - panel.lch.L;
    if (dL < 15) s -= (15 - dL) / 5;
    notes.push(`Panel lines ${Math.round(dL)} L darker than the body`);
  } else {
    notes.push('Dark body, so keep panel lines subtle or use a dark grey edge highlight instead');
  }
  const dTrim = deltaE2000(body.lab, cols[1].lab);
  notes.push(`Trim ΔE ${dTrim.toFixed(0)} from the body`);
  notes.push(`Weathering: ${cols[6].name.replace(' (Effects)', '')}`);

  // learned preferences
  const fb = ids.reduce((t, id) => t + (model.color[id] || 0), 0) * 0.8
    + PAIRS.vehicle.reduce((t, [i, j, w]) => t + (model.pair[pairKey(ids[i], ids[j])] || 0) * w, 0)
    + (model.scheme[scheme.id] || 0);
  s += fb;
  if (Math.abs(fb) > 0.05) notes.push(`Feedback ${fb > 0 ? '+' : ''}${fb.toFixed(2)}`);
  return { score: s, notes };
}

export function generateVehicle(D, model = emptyModel(), opts = {}) {
  const rnd = opts.rng || Math.random;
  const n = D.vehicleRoles.length;
  const locked = opts.locked || Array(n).fill(null);
  const T = opts.temperature ?? 1;
  const scheme = opts.scheme
    ? D.vehicleSchemeById[opts.scheme]
    : pickWeighted(D.vehicleSchemes, s => (s.weight ?? 1) * Math.exp((model.scheme[s.id] || 0) * 1.5), rnd);
  const pools = D.vehicleRoles.map((_, i) => vehiclePool(D, i));
  const specs = D.vehicleRoles.map((_, i) => slotSpec(D, scheme, i));
  const like = p => Math.exp((model.color[p.id] || 0) * 1.0);

  const cands = [];
  for (let k = 0; k < 140; k++) {
    const chosen = {};
    for (let i = 0; i < n; i++) {
      if (locked[i]) { chosen[i] = D.byId[locked[i]]; continue; }
      const used = new Set(Object.values(chosen));
      const pool = pools[i].filter(p => !used.has(p));
      chosen[i] = pickWeighted(pool, p => like(p) * Math.exp(slotFit(specs[i], p, chosen) * 1.3), rnd);
    }
    const ids = Array.from({ length: n }, (_, i) => chosen[i].id);
    if (new Set(ids).size < n) continue;
    if (opts.avoid && ids.join('.') === opts.avoid) continue;
    cands.push({ ids, ...scoreVehicle(D, ids, scheme, model) });
  }
  if (!cands.length) return null;
  const max = Math.max(...cands.map(c => c.score));
  const pick = pickWeighted(cands, c => Math.exp((c.score - max) / Math.max(0.05, T)), rnd);
  return { ids: pick.ids, scheme: scheme.id, score: pick.score, notes: pick.notes };
}
