// The EG graph's geometry: an envelope generator's four rates and four
// levels as a line with four nodes, one per stage, and what a drag of a node
// sets. Pure and free of the page; the drawer (drawer.js) draws it.
//
// The graph reads left to right as time. The line starts at level 4, where
// the envelope rests. Each stage runs to its node, at the stage's level: the
// faster its rate, the shorter the run, so a node sits further right the
// slower its stage. After node 3 the line holds at level 3 while the key is
// down, as far as key off; stage 4 then runs to node 4, back at level 4.
// Each stage starts where the last ended, so a slower stage moves the nodes
// after it to the right.
//
// The widths are drawn, not measured: a stage's width falls evenly from rate
// 0 to rate 99, where the DX7's times fall far faster. The graph shows the
// envelope's shape and which stages are slow, not how long they last.

// The picture's size, in its own units (the SVG's viewBox).
export const GRAPH_WIDTH = 320;
export const GRAPH_HEIGHT = 150;

const LEFT = 12; // where the line starts
const RIGHT = GRAPH_WIDTH - LEFT; // where it ends, with every stage at rate 0
const TOP = 22; // level 99, leaving room above for a node's number
const BOTTOM = 124; // level 0, leaving room below for "key off"
const SLOWEST = 62; // a stage's width at rate 0
const FASTEST = 6; // and at rate 99, so its node still stands clear of the last
const HELD = 48; // the hold at level 3, from node 3 to key off

const MAX = 99; // the highest rate and the highest level

// Where a level sits: 99 at the top, 0 at the bottom.
export function levelY(level) {
  return TOP + ((MAX - level) / MAX) * (BOTTOM - TOP);
}

function stageWidth(rate) {
  return FASTEST + ((MAX - rate) / MAX) * (SLOWEST - FASTEST);
}

// The graph of an EG, rates and levels each four values in stage order:
// { nodes, keyOff, line }. nodes are the four stages' { x, y }; keyOff is
// where the hold ends; line is the whole envelope's points, [x, y] each:
// the start, nodes 1 to 3, key off, node 4, and the right edge.
export function egShape(rates, levels) {
  const nodes = [];
  let x = LEFT;
  for (const i of [0, 1, 2]) {
    x += stageWidth(rates[i]);
    nodes.push({ x, y: levelY(levels[i]) });
  }
  const keyOff = x + HELD;
  nodes.push({ x: keyOff + stageWidth(rates[3]), y: levelY(levels[3]) });
  const rest = levelY(levels[3]);
  const line = [
    [LEFT, rest],
    ...nodes.slice(0, 3).map(({ x, y }) => [x, y]),
    [keyOff, nodes[2].y],
    [nodes[3].x, rest],
    [RIGHT, rest],
  ];
  return { nodes, keyOff, line };
}

// The rate and level a drag gives a stage that began at rate and level:
// dx and dy are how far the finger has gone, in the picture's units. Right
// is slower, so a lower rate; up is a higher level. Whole numbers, kept
// within 0 to 99.
export function dragged(rate, level, dx, dy) {
  const within = (value) => Math.max(0, Math.min(MAX, Math.round(value)));
  return {
    rate: within(rate - (dx / (SLOWEST - FASTEST)) * MAX),
    level: within(level - (dy / (BOTTOM - TOP)) * MAX),
  };
}
