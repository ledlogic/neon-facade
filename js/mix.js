// Mixing recipes from a tube range (data/essentials.json), using a single-constant
// Kubelka-Munk model per RGB channel: each tube's K/S is taken from its colour, scaled by
// its tinting strength, mixed by parts, and turned back into a colour. Pure logic, no DOM.
import { hexToRgb, rgbToHex, rgbToLab, deltaE2000, labToLch } from './color.js';

const toLin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const toSrgb = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
// Real paint masstones reflect a few percent even when they look black, so clamp the ends.
const ks = R => { R = Math.min(Math.max(R, 0.012), 0.95); return (1 - R) ** 2 / (2 * R); };
const fromKs = k => 1 + k - Math.sqrt(k * k + 2 * k);
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

export function prepareTubes(raw) {
  return raw.tubes.map(t => {
    const rgb = hexToRgb(t.hex);
    const lab = rgbToLab(rgb);
    return { ...t, rgb, lab, lch: labToLch(lab), ks: rgb.map(c => ks(toLin(c))) };
  });
}

// items: [[tube, parts], ...] -> { hex, lab }
export function mixColour(items) {
  let wsum = 0;
  const k = [0, 0, 0];
  for (const [t, p] of items) {
    const w = p * (t.strength || 1);
    wsum += w;
    for (let c = 0; c < 3; c++) k[c] += t.ks[c] * w;
  }
  const rgb = k.map(v => toSrgb(fromKs(v / wsum)));
  return { hex: rgbToHex(rgb), lab: rgbToLab(rgb.map(v => Math.max(0, Math.min(255, v)))) };
}

const COPRIME_PAIRS = [];
for (let a = 1; a <= 8; a++) for (let b = 1; b <= 8; b++) if (gcd(a, b) === 1) COPRIME_PAIRS.push([a, b]);
// Pale tints need a lot of white to a little colour, so also try wide ratios.
for (const k of [10, 12, 15, 20]) COPRIME_PAIRS.push([k, 1], [1, k]);
const TRIPLES = [];
for (let a = 1; a <= 5; a++) for (let b = 1; b <= 5; b++) for (let c = 1; c <= 5; c++)
  if (gcd(gcd(a, b), c) === 1) TRIPLES.push([a, b, c]);

const cost = (dE, n, parts, clash) => dE + 1.2 * (n - 1) + 0.05 * parts + clash;
// Mixing two strongly opposite hues makes mud: possible, but a painter would reach for an earth tube.
function clashOf(items) {
  let c = 0;
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i][0].lch, b = items[j][0].lch;
    if (a.C > 25 && b.C > 25) {
      const d = Math.abs(a.h - b.h) % 360;
      if ((d > 180 ? 360 - d : d) > 120) c += 2;
    }
  }
  return c;
}

// Spending a bright, saturated tube to make a dark, dull colour works, but an earth tube is what a painter reaches for.
// Pale tints are exempt: they are white plus a little colour.
const waste = (target, items) => (target.lch.C < 20 && target.lch.L < 60 ? items.filter(([t]) => t.lch.C > 55).length * 0.8 : 0);

function evaluate(target, items, best) {
  const m = mixColour(items);
  const dE = deltaE2000(target.lab, m.lab);
  const parts = items.reduce((s, [, p]) => s + p, 0);
  const c = cost(dE, items.length, parts, clashOf(items) + waste(target, items));
  if (!best.v || c < best.v.cost) best.v = { items, hex: m.hex, dE, cost: c };
}

// target: any object with .lab and .lch (a paint or colour from generator.prepare)
export function findMix(target, tubes) {
  const best = { v: null };
  const T = target;
  if (target.kind === 'metallic') {
    const metals = tubes.filter(t => t.kind === 'metallic');
    const tints = tubes.filter(t => t.kind !== 'metallic');
    for (const m of metals) {
      evaluate(T, [[m, 1]], best);
      for (const t of tints) for (const [a, b] of [[4, 1], [3, 1], [2, 1], [3, 2]]) evaluate(T, [[m, a], [t, b]], best);
    }
    return best.v;
  }
  const pool = tubes.filter(t => t.kind !== 'metallic');
  // singles and every pair
  const pairs = [];
  for (let i = 0; i < pool.length; i++) {
    evaluate(T, [[pool[i], 1]], best);
    for (let j = i + 1; j < pool.length; j++) {
      const local = { v: null };
      for (const [a, b] of COPRIME_PAIRS) evaluate(T, [[pool[i], a], [pool[j], b]], local);
      pairs.push(local.v);
      if (!best.v || local.v.cost < best.v.cost) best.v = local.v;
    }
  }
  // triples among the tubes that showed up in the best pairs, plus the usual tone adjusters
  pairs.sort((a, b) => a.cost - b.cost);
  const cand = new Set();
  for (const p of pairs.slice(0, 8)) p.items.forEach(([t]) => cand.add(t));
  for (const name of ['Titanium White', 'Mars Black', 'Raw Umber', "Payne's Gray"]) {
    const t = pool.find(x => x.name === name);
    if (t) cand.add(t);
  }
  const C = [...cand];
  for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) for (let k = j + 1; k < C.length; k++)
    for (const [a, b, c] of TRIPLES) evaluate(T, [[C[i], a], [C[j], b], [C[k], c]], best);
  return best.v;
}

export function recipeText(mix, withCodes = false) {
  const items = mix.items.slice().sort((a, b) => b[1] - a[1]);
  if (items.length === 1) return `${items[0][0].name}${withCodes ? ` (${items[0][0].code})` : ''}, straight from the tube`;
  return items.map(([t, p]) => `${p} ${p === 1 ? 'part' : 'parts'} ${t.name}${withCodes ? ` (${t.code})` : ''}`).join(' + ');
}

export function mixNote(target, mix) {
  const notes = [];
  if (target.kind === 'fluoro') notes.push('Fluorescent paint: no mix of ordinary tubes glows, this is the nearest daylight colour.');
  if (target.kind === 'metallic') notes.push('Metallic: tint the Essentials metal, the sheen will be softer than the Fanatic paint.');
  if (target.kind === 'wash') notes.push('Wash: mix this, then thin with about 4 parts water (a drop of flow improver helps) so it runs into recesses.');
  if (target.kind === 'effect') notes.push('Effect paint: the mix gets the colour, not the texture or gloss.');
  if (mix.dE > 12) notes.push('Rough match, the range has no close tube for this colour.');
  return notes.join(' ');
}

export function mixQuality(dE) {
  if (dE <= 4) return 1;
  if (dE <= 8) return 2;
  if (dE <= 14) return 3;
  return 4;
}

