import test from "node:test";
import assert from "node:assert/strict";
import { comicForKind, DIAGRAM_COMICS } from "./public/diagrams.js";

test("雨の3コマにはくも・みず・あめがある", () => {
  const comic = comicForKind("rain");
  const svg = comic.svg();
  assert.match(comic.summary, /あめ/);
  assert.match(svg, /くも/);
  assert.match(svg, /みず/);
  assert.match(svg, /あめ/);
});

test("未知の kind は雨にフォールバック", () => {
  assert.equal(comicForKind("nope"), DIAGRAM_COMICS.rain);
});

test("5種類そろっている", () => {
  assert.deepEqual(Object.keys(DIAGRAM_COMICS).sort(), [
    "plant",
    "rain",
    "rainbow",
    "sky_blue",
    "sun",
  ]);
});
