// Run: node --experimental-strip-types src/app/pages/mushaf/highlight-shape.check.ts
import assert from 'node:assert';
// @ts-ignore Node needs the extension; this file is not part of the app build
import { highlightPath } from './highlight-shape.ts';

const corners = (path: string) => path.split('Q').length - 1;
const shapes = (path: string) => path.split('Z').length - 1;

const one = highlightPath([{ x0: 0, y0: 0, x1: 100, y1: 40 }], 10);
assert.equal(one, 'M90.0,0.0Q100.0,0.0 100.0,10.0L100.0,30.0Q100.0,40.0 90.0,40.0L10.0,40.0Q0.0,40.0 0.0,30.0L0.0,10.0Q0.0,0.0 10.0,0.0Z');
// Verse 22:27: two lines, stepped on both sides
const two = highlightPath([{ x0: 5, y0: 265, x1: 272, y1: 310 }, { x0: 90, y0: 310, x1: 353, y1: 354 }]);
assert.deepEqual([shapes(two), corners(two)], [1, 8]);
// Lines with the same edges are one box; lines that do not overlap are two
assert.equal(corners(highlightPath([{ x0: 0, y0: 0, x1: 300, y1: 40 }, { x0: 9, y0: 40, x1: 292, y1: 80 }])), 4);
assert.equal(shapes(highlightPath([{ x0: 0, y0: 0, x1: 50, y1: 40 }, { x0: 200, y0: 40, x1: 300, y1: 80 }])), 2);
assert.equal(highlightPath([]), '');
assert.ok(!two.includes('NaN'));
console.log('highlight ok');
