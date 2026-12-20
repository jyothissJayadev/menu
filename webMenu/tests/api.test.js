import test from "node:test";
import assert from "node:assert/strict";
import { apiFetch } from "../src/api.js";

function stalledRequest(t) {
  t.mock.method(globalThis, "fetch", (_, { signal }) => new Promise((resolve, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }));
}

test("a photo request with a caller signal still times out", async t => {
  stalledRequest(t);
  const controller = new AbortController();
  let expire;
  t.mock.method(globalThis, "setTimeout", (callback, delay) => {
    assert.equal(delay, 10);
    expire = callback;
  });
  const pending = apiFetch("/menu/identify", { signal: controller.signal }, 10);
  expire();
  await assert.rejects(pending, { isNetworkError: true });
  assert.equal(controller.signal.aborted, false);
});

test("closing camera cancels search without reporting a connection failure", async t => {
  stalledRequest(t);
  const controller = new AbortController();
  const pending = apiFetch("/menu/identify", { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: "AbortError" });
});

test("a non-JSON stock conflict preserves the HTTP status", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("Out of stock", { status: 409 }));
  await assert.rejects(apiFetch("/orders"), { status: 409 });
});
