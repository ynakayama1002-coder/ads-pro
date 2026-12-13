import test from "node:test";
import assert from "node:assert/strict";
import {
  diagramAlongsideAnswer,
  needsSpokenAnswerNudge,
  spokenAnswerNudge,
} from "./public/reply-policy.js";

test("質問文だけでは図を出さない", () => {
  assert.equal(diagramAlongsideAnswer("なんで雨がふるの？", ""), null);
  assert.equal(diagramAlongsideAnswer("にじはどうしてできるの", "   "), null);
});

test("声の答えがあるときだけ図を添える", () => {
  const hit = diagramAlongsideAnswer(
    "なんで雨がふるの？",
    "雲の水が落ちて雨になるよ。",
  );
  assert.equal(hit?.kind, "rain");
  assert.match(hit?.summary || "", /あめ/);
});

test("絵にしにくい答えには図を添えない", () => {
  assert.equal(
    diagramAlongsideAnswer("やさしくしてくれるのはなぜ？", "うれしい気持ちになるからだよ。"),
    null,
  );
});

test("声の返事が無い質問は、一度だけ声での答えを頼む", () => {
  assert.equal(
    needsSpokenAnswerNudge({ userText: "なんで雨がふるの？", answerText: "" }),
    true,
  );
  assert.equal(
    needsSpokenAnswerNudge({
      userText: "なんで雨がふるの？",
      answerText: "",
      alreadyNudged: true,
    }),
    false,
  );
  assert.equal(
    needsSpokenAnswerNudge({
      userText: "なんで雨がふるの？",
      answerText: "雲の水が落ちるよ。",
    }),
    false,
  );
  assert.equal(
    needsSpokenAnswerNudge({
      userText: "なんで雨がふるの？",
      answerStarted: true,
    }),
    false,
  );
  assert.equal(
    needsSpokenAnswerNudge({ userText: "空はなぜ青いの？", greeting: true }),
    false,
  );
});

test("追い質問は、元の質問を声で答えるよう頼む", () => {
  const line = spokenAnswerNudge("なんで雨がふるの？");
  assert.match(line, /なんで雨がふるの？/);
  assert.match(line, /声で2文以内/);
  assert.match(line, /show_diagram/);
});
