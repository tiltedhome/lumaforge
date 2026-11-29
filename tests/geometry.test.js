import test from 'node:test';
import assert from 'node:assert/strict';
import {rayAtPlane} from '../src/geometry.js';

test('finite-thickness tapered square transmits its analytic 4x wall footprint', () => {
  let union = 0, intersection = 0;
  for (let y = -49.5; y < 50; y++) for (let x = -49.5; x < 50; x++) {
    const expected = x > -32 && x < 32 && y > -20 && y < 20;
    const actual = [[24,8,5],[22,10,6.25]].every(([z,w,h]) => {
      const hit = rayAtPlane([0,0,32],[x,y,0],z);
      return Math.abs(hit[0]) < w && Math.abs(hit[1]) < h;
    });
    if (actual || expected) union++;
    if (actual && expected) intersection++;
  }
  assert.equal(union, 2560);
  assert.equal(intersection / union, 1);
  assert.equal(rayAtPlane([0,0,32],[1,1,32],24), null);
});
