import test from "node:test";
import assert from "node:assert/strict";
import { FILLER_PHRASES, pickFillerPhrase } from "./public/fillers.js";

test("相槌の定型は短く用意されている", () => {
  assert.ok(FILLER_PHRASES.length >= 3);
  for (const line of FILLER_PHRASES) {
    assert.ok(line.length <= 20);
    assert.match(line, /[。！？!?]$/);
  }
});

test("直前と同じ相槌は連続で選ばない", () => {
  const first = pickFillerPhrase(FILLER_PHRASES, -1);
  for (let i = 0; i < 20; i += 1) {
    const next = pickFillerPhrase(FILLER_PHRASES, first.index);
    assert.notEqual(next.index, first.index);
  }
});
