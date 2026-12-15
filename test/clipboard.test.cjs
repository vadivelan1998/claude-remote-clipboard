const assert = require("node:assert/strict");
const { test } = require("node:test");
const { validatePng } = require("../out/clipboard.js");

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jPZsAAAAASUVORK5CYII=",
  "base64",
);

test("accepts PNG clipboard bytes", () => {
  assert.doesNotThrow(() => validatePng(png));
});

test("rejects text and an incomplete PNG", () => {
  assert.throws(() => validatePng(Buffer.from("dictated text")), /complete PNG/);
  assert.throws(() => validatePng(png.subarray(0, -1)), /complete PNG/);
});

test("rejects images beyond the byte and pixel limits", () => {
  assert.throws(() => validatePng(Buffer.alloc(16 * 1024 * 1024 + 1)), /16 MiB/);
  const huge = Buffer.from(png);
  huge.writeUInt32BE(10_000, 16);
  huge.writeUInt32BE(10_000, 20);
  assert.throws(() => validatePng(huge), /40 megapixels/);
});
