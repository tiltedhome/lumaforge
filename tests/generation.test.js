import test from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { DEFAULT_PROJECT } from "../src/state.js";

// Use the real worker and structured-clone boundary. The bootstrap only maps
// the Web Worker message API onto Node's test worker transport.
function generationWorker() {
  const moduleURL = new URL("../src/generation.worker.js", import.meta.url);
  const bootstrap = `
    import {parentPort, workerData} from 'node:worker_threads';
    globalThis.self = {postMessage: (value, transfer) => parentPort.postMessage(value, transfer)};
    await import(workerData);
    parentPort.on('message', data => self.onmessage({data}));
  `;
  return new Worker(
    new URL("data:text/javascript," + encodeURIComponent(bootstrap)),
    { workerData: moduleURL.href },
  );
}

function request(worker, precision, revision) {
  return new Promise((resolve, reject) => {
    const frames = [];
    function fail(error) {
      clear();
      reject(error);
    }
    function clear() {
      worker.off("message", onMessage);
      worker.off("error", fail);
    }
    function onMessage(frame) {
      if (frame.error) return fail(new Error(frame.error));
      frames.push(frame);
      if (!frame.intermediate) {
        clear();
        resolve(frames);
      }
    }
    worker.on("message", onMessage);
    worker.once("error", fail);
    worker.postMessage({ project: DEFAULT_PROJECT, precision, revision });
  });
}

test("precision publishes a real preview then refines the same solid, preserving its cache", async (t) => {
  const worker = generationWorker();
  t.after(() => worker.terminate());
  const [fast, refined] = await request(worker, true, 7);
  assert.deepEqual([fast.revision, refined.revision], [7, 7]);
  assert.deepEqual([fast.intermediate, refined.intermediate], [true, false]);
  assert.deepEqual(
    [fast.illumination.samples, refined.illumination.samples],
    [4, 16],
  );
  assert.deepEqual(
    [fast.illumination.width, refined.illumination.width],
    [512, 768],
  );
  assert.ok(fast.illumination.peak > 0 && refined.illumination.peak > 0);
  assert.deepEqual(
    fast.geometry.housing.positions,
    refined.geometry.housing.positions,
  );
  assert.deepEqual(
    fast.geometry.housing.indices,
    refined.geometry.housing.indices,
  );
  assert.equal(
    refined.illumination.data.buffer,
    refined.illumination.irradiance.buffer,
  );
  const [reused] = await request(worker, false, 8);
  assert.equal(reused.intermediate, false);
  assert.equal(reused.revision, 8);
  assert.deepEqual(fast.illumination.data, reused.illumination.data);
});
