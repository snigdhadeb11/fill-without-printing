import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { sample, constrain, validFile } from "./src/pdf.ts";
test("sample contains two static pages", async () => {
  const doc = await PDFDocument.load(await sample());
  assert.equal(doc.getPageCount(), 2);
  assert.equal(doc.getForm().getFields().length, 0);
});
test("accept both upper bounds", () => validFile(25 * 1024 ** 2, 100));
test("reject oversized files", () =>
  assert.throws(() => validFile(25 * 1024 ** 2 + 1, 1)));
test("reject empty documents", () => assert.throws(() => validFile(20, 0)));
test("cap page count", () => assert.throws(() => validFile(20, 101)));
const mark = { x: 10, y: 10, size: 10, text: "Example" };
test("preserve valid coordinates", () =>
  assert.deepEqual(constrain(mark, 200, 200, 50), mark));
test("clip top and left", () =>
  assert.deepEqual(constrain({ ...mark, x: -8, y: -30 }, 200, 200, 50), {
    ...mark,
    x: 0,
    y: 0,
  }));
test("respect ink width and line height", () =>
  assert.deepEqual(constrain({ ...mark, x: 198, y: 199 }, 200, 200, 50), {
    ...mark,
    x: 150,
    y: 186,
  }));
