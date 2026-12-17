import test from "node:test";
import assert from "node:assert/strict";
import { SIZE, trackCake } from "../src/components/cakeTracking.js";

const cake = { center: [0.5, 0.5], outlines: [[[0.3, 0.3], [0.7, 0.7]]] };

function frame(dx, dy) {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 20; y < 44; y++) {
    for (let x = 20; x < 44; x++) {
      const index = ((y + dy) * SIZE + x + dx) * 4;
      pixels.fill((x * 77 + y * 31 + x * y) % 256, index, index + 3);
    }
  }
  return pixels;
}

test("follows a moving cake without accumulating drift", () => {
  const source = frame(0, 0);
  let offset = [0, 0];
  for (const expected of [[0, 0], [3, -2], [6, -3], [3, -1], [0, 0]]) {
    offset = trackCake(source, frame(...expected), cake, offset).offset;
    assert.deepEqual(offset, expected);
  }
});

test("rejects a removed cake and handles movement during detection", () => {
  const source = frame(0, 0);
  assert.equal(trackCake(source, new Uint8ClampedArray(source.length), cake), null);
  assert.deepEqual(trackCake(source, frame(7, 2), cake, undefined, 9).offset, [7, 2]);
});
