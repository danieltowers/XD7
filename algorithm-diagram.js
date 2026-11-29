// The Edit drawer's picture of an algorithm, drawn from algorithms.js's
// tables rather than stored as 32 images, so it agrees with the engine (the
// tables are tested against it) and takes its colours from style.css.
// Carriers sit on the bottom row joined by the output line; each operator's
// modulators sit side by side above it, the operator centred under them; a
// modulator feeding more than one operator sits centred over them, a row
// above the highest. Every algorithm is drawn in the same square, six
// columns wide and four rows high, so the picture keeps its size as the
// algorithm changes. Pure: it returns SVG text, index 0 to 31 for
// algorithms 1 to 32.

import { CARRIERS, FEEDBACK_LOOPS, MODULATORS } from "./algorithms.js";

const BOX_W = 22;
const BOX_H = 17;
const COLUMN = 34;
const ROW = 48;
const PAD = 12;
const TOP = 14;
export const SIDE = PAD * 2 + 6 * COLUMN;

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

// Each operator's column (x, may be a half) and row (y, 0 for the carriers),
// and how many columns the algorithm takes.
export function algorithmLayout(index) {
  const modulators = MODULATORS[index];
  const targets = {};
  for (const [target, sources] of Object.entries(modulators)) {
    for (const source of sources) (targets[source] ??= []).push(Number(target));
  }
  const shared = new Set(Object.keys(targets).filter((op) => targets[op].length > 1).map(Number));
  const at = {};
  let columns = 0;
  function place(op, row) {
    const above = (modulators[op] ?? []).filter((m) => !shared.has(m));
    for (const m of above) place(m, row + 1);
    at[op] = { x: above.length ? mean(above.map((m) => at[m].x)) : columns++, y: row };
  }
  for (const carrier of CARRIERS[index]) place(carrier, 0);
  for (const op of shared) {
    at[op] = { x: mean(targets[op].map((t) => at[t].x)), y: Math.max(...targets[op].map((t) => at[t].y)) + 1 };
  }
  return { at, columns };
}

export function algorithmSvg(index) {
  const carriers = CARRIERS[index];
  const modulators = MODULATORS[index];
  const { at, columns } = algorithmLayout(index);
  const rows = Math.max(...Object.values(at).map((p) => p.y)) + 1;
  const busY = TOP + rows * ROW;
  const dx = (SIDE - (PAD * 2 + columns * COLUMN)) / 2;
  const dy = (SIDE - (busY + 6)) / 2;
  const cx = (op) => PAD + at[op].x * COLUMN + COLUMN / 2;
  const top = (op) => TOP + (rows - 1 - at[op].y) * ROW + (ROW - BOX_H) / 2;
  const bottom = (op) => top(op) + BOX_H;
  const parts = [];

  // A modulator to the operator it modulates: straight down, or down, across and down.
  for (const [target, sources] of Object.entries(modulators)) {
    const t = Number(target);
    for (const m of sources) {
      const turn = top(t) - (ROW - BOX_H) / 2;
      parts.push(cx(m) === cx(t)
        ? `<path class="wire" d="M${cx(m)} ${bottom(m)} V${top(t)}"/>`
        : `<path class="wire" d="M${cx(m)} ${bottom(m)} V${turn} H${cx(t)} V${top(t)}"/>`);
    }
  }
  // Two or more carriers join on the output line below them; a lone carrier needs none.
  if (carriers.length > 1) {
    const xs = carriers.map(cx);
    for (const c of carriers) parts.push(`<path class="bus" d="M${cx(c)} ${bottom(c)} V${busY}"/>`);
    parts.push(`<path class="bus" d="M${Math.min(...xs)} ${busY} H${Math.max(...xs)}"/>`);
  }
  // Feedback: from below the operator fed back, out to the right, up past the receiver, in at its top.
  const loop = FEEDBACK_LOOPS[index];
  const receiver = loop[0];
  const source = loop[loop.length - 1];
  const side = Math.max(cx(receiver), cx(source)) + BOX_W / 2 + 6;
  parts.push(`<path class="feedback" d="M${cx(source)} ${bottom(source)} V${bottom(source) + 4} H${side} V${top(receiver) - 6} H${cx(receiver)} V${top(receiver)}"/>`);
  // The operators last, over the wires.
  for (const op of Object.keys(at).map(Number).sort()) {
    const role = carriers.includes(op) ? "carrier" : "modulator";
    parts.push(`<g class="op ${role}"><rect x="${cx(op) - BOX_W / 2}" y="${top(op)}" width="${BOX_W}" height="${BOX_H}" rx="2"/>` +
      `<text x="${cx(op)}" y="${top(op) + BOX_H / 2 + 0.5}">${op}</text></g>`);
  }
  const heard = carriers.length === 1 ? `operator ${carriers[0]} heard` : `operators ${carriers.join(", ")} heard`;
  return `<svg class="algorithm" viewBox="0 0 ${SIDE} ${SIDE}" role="img" aria-label="Algorithm ${index + 1}: ${heard}">` +
    `<g transform="translate(${dx} ${dy})">${parts.join("")}</g></svg>`;
}
