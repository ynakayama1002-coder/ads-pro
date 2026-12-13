import test from "node:test";
import assert from "node:assert/strict";
import { suggestDiagramFromText } from "./public/diagram-fallback.js";

test("雨の話は rain 図を返す", () => {
  const hit = suggestDiagramFromText("なんで雨がふるの？");
  assert.equal(hit?.kind, "rain");
});

test("にじの話は rainbow 図を返す", () => {
  const hit = suggestDiagramFromText("にじはどうしてできるの");
  assert.equal(hit?.kind, "rainbow");
});

test("図にしにくい話は null", () => {
  assert.equal(suggestDiagramFromText("やさしくしてくれるのはなぜ？"), null);
  assert.equal(suggestDiagramFromText("きょうはなにがすき？"), null);
});

test("空の青も図になる", () => {
  assert.equal(suggestDiagramFromText("空はどうして青いの？")?.kind, "sky_blue");
});
