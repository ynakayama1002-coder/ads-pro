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

test("読点のあとに十分な長さがあれば先に読む", () => {
  const soft = takeSpeakableChunks("たとえばね、光がわかれるんだよ", {
    flush: false,
  });
  assert.deepEqual(soft.sentences, ["たとえばね、"]);
  assert.equal(soft.rest, "光がわかれるんだよ");
});

test("eager なら区切り前でも最初のひと息を読む", () => {
  const eager = takeSpeakableChunks("たとえば光がわかれるんだよ", {
    flush: false,
    eager: true,
  });
  assert.deepEqual(eager.sentences, ["たとえば光がわかれるんだよ。"]);
  assert.equal(eager.rest, "");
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
