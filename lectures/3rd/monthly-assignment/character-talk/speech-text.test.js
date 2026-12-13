import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { takeSpeakableChunks } from "./public/speech-text.js";

test("文の区切りまで溜め、区切りで分ける", () => {
  const partial = takeSpeakableChunks("空が青いのは", { flush: false });
  assert.deepEqual(partial.sentences, []);
  assert.equal(partial.rest, "空が青いのは");

  const done = takeSpeakableChunks(`${partial.rest}ね。光がちらばるからだよ`, {
    flush: false,
  });
  assert.deepEqual(done.sentences, ["空が青いのはね。"]);
  assert.equal(done.rest, "光がちらばるからだよ");
});

test("読点だけではまだ読まない（精度優先）", () => {
  const soft = takeSpeakableChunks("たとえばね、光がわかれるんだよ", {
    flush: false,
  });
  assert.deepEqual(soft.sentences, []);
  assert.equal(soft.rest, "たとえばね、光がわかれるんだよ");
});

test("読み上げ用テキストは引用符を外す", async () => {
  const { prepareSpeakText } = await import("./public/speech-text.js");
  assert.equal(prepareSpeakText("『いろいろなぜ』を聞いてね。"), "いろいろなぜを聞いてね。");
});

test("返事の終わりでは残りの文も読む", () => {
  const flushed = takeSpeakableChunks("わかったかな？", { flush: true });
  assert.deepEqual(flushed.sentences, ["わかったかな？"]);
  assert.equal(flushed.rest, "");
});

test("連続する記号は1つの区切りにする", () => {
  const result = takeSpeakableChunks("すごいね！！つぎは雨だよ。", {
    flush: false,
  });
  assert.deepEqual(result.sentences, ["すごいね！！", "つぎは雨だよ。"]);
  assert.equal(result.rest, "");
});

test("記号だけの断片は読まない", () => {
  const result = takeSpeakableChunks("。。。", { flush: true });
  assert.deepEqual(result.sentences, []);
});

test("読み上げは手元のサーバー経由で、ブラウザは ElevenLabs を直接呼ばない", () => {
  const browserFiles = ["public/index.html", "public/app.js", "public/speech-text.js"]
    .map((file) => fs.readFileSync(file, "utf8"))
    .join("\n");
  assert.equal(browserFiles.includes("xi-api-key"), false);
  assert.equal(browserFiles.includes("api.elevenlabs.io"), false);
  assert.match(browserFiles, /\/api\/speak/);
});
