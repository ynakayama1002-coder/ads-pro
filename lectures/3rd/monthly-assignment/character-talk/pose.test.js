import test from "node:test";
import assert from "node:assert/strict";
import { suggestPoseFromText } from "./public/pose.js";

test("ほめ言葉は thumbsup", () => {
  assert.equal(suggestPoseFromText("いい質問だね。空が青いのはね。"), "thumbsup");
});

test("大喜びは clap", () => {
  assert.equal(suggestPoseFromText("すごいね！その気づきすてきだよ。"), "clap");
});

test("図解の誘導は point", () => {
  assert.equal(suggestPoseFromText("みて。たとえばね、光がちらばるんだよ。"), "point");
});

test("ふつうの説明は teach", () => {
  assert.equal(suggestPoseFromText("空が青いのは、光のせいだよ。"), "teach");
});
