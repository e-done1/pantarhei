import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { decodeQrFromImageBlob } from "../src/utils/qrScanner.ts";

test("decodeQrFromImageBlob safely returns null for empty blobs in headless environment", async () => {
  const emptyBlob = new Blob([], { type: "image/png" });
  const result = await decodeQrFromImageBlob(emptyBlob);
  assert.equal(result, null);

  const nonEmptyBlob = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
  const headlessResult = await decodeQrFromImageBlob(nonEmptyBlob);
  assert.equal(headlessResult, null);
});

test("QrScannerModal uses camera-only capture fallback without error banner copy", () => {
  const modalPath = path.join(process.cwd(), "src/components/QrScannerModal.tsx");
  const src = fs.readFileSync(modalPath, "utf8");

  assert.equal(src.includes('accept="image/*"'), true);
  assert.equal(src.includes("capture={facingMode}"), true);
  assert.equal(src.includes("Open Camera"), true);
  assert.equal(src.includes("decodeQrFromImageBlob"), true);

  assert.equal(/Camera Unavailable/i.test(src), false);
  assert.equal(/Permission denied/i.test(src), false);
});
