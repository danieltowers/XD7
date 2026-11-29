// The DX7's 32 algorithms, operators numbered 1 to 6 as on the panel, index
// a - 1 for algorithm a. Taken from the Python core's algorithm table
// (src/dx7/engine.py, ALGORITHMS and feedback_loop), not from memory;
// tests/test_app_algorithms.py checks that they agree for all 32. Pure.
//
//   CARRIERS        the operators heard; every other operator is a modulator
//   MODULATORS      { operator: the operators modulating it }
//   FEEDBACK_LOOPS  the operators in the feedback loop, receiver first and the
//                   operator fed back last: one operator feeding itself, except
//                   in algorithms 4 and 6

const freezeAll = (rows) => Object.freeze(rows.map((row) => Object.freeze(row)));

export const CARRIERS = freezeAll([
  [1, 3], [1, 3], [1, 4], [1, 4], [1, 3, 5], [1, 3, 5], [1, 3], [1, 3],
  [1, 3], [1, 4], [1, 4], [1, 3], [1, 3], [1, 3], [1, 3], [1],
  [1], [1], [1, 4, 5], [1, 2, 4], [1, 2, 4, 5], [1, 3, 4, 5], [1, 2, 4, 5], [1, 2, 3, 4, 5],
  [1, 2, 3, 4, 5], [1, 2, 4], [1, 2, 4], [1, 3, 6], [1, 2, 3, 5], [1, 2, 3, 6], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6],
]);

export const MODULATORS = freezeAll([
  { 1: [2], 3: [4], 4: [5], 5: [6] }, { 1: [2], 3: [4], 4: [5], 5: [6] }, { 1: [2], 2: [3], 4: [5], 5: [6] }, { 1: [2], 2: [3], 4: [5], 5: [6] },
  { 1: [2], 3: [4], 5: [6] }, { 1: [2], 3: [4], 5: [6] }, { 1: [2], 3: [4, 5], 5: [6] }, { 1: [2], 3: [4, 5], 5: [6] },
  { 1: [2], 3: [4, 5], 5: [6] }, { 1: [2], 2: [3], 4: [5, 6] }, { 1: [2], 2: [3], 4: [5, 6] }, { 1: [2], 3: [4, 5, 6] },
  { 1: [2], 3: [4, 5, 6] }, { 1: [2], 3: [4], 4: [5, 6] }, { 1: [2], 3: [4], 4: [5, 6] }, { 1: [2, 3, 5], 3: [4], 5: [6] },
  { 1: [2, 3, 5], 3: [4], 5: [6] }, { 1: [2, 3, 4], 4: [5], 5: [6] }, { 1: [2], 2: [3], 4: [6], 5: [6] }, { 1: [3], 2: [3], 4: [5, 6] },
  { 1: [3], 2: [3], 4: [6], 5: [6] }, { 1: [2], 3: [6], 4: [6], 5: [6] }, { 2: [3], 4: [6], 5: [6] }, { 3: [6], 4: [6], 5: [6] },
  { 4: [6], 5: [6] }, { 2: [3], 4: [5, 6] }, { 2: [3], 4: [5, 6] }, { 1: [2], 3: [4], 4: [5] },
  { 3: [4], 5: [6] }, { 3: [4], 4: [5] }, { 5: [6] }, {},
]);

export const FEEDBACK_LOOPS = freezeAll([
  [6], [2], [6], [6, 5, 4], [6], [6, 5], [6], [4], [2], [3], [6], [2], [6], [6], [2], [6],
  [2], [3], [6], [3], [3], [6], [6], [6], [6], [6], [3], [5], [6], [5], [6], [6],
]);
