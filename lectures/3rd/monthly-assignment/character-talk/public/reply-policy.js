import { suggestDiagramFromText } from "./diagram-fallback.js";

/** 声の答えがあるときだけ図を出す。質問文だけでは図にしない。 */
export function diagramAlongsideAnswer(questionText, answerText) {
  const answer = String(answerText || "").trim();
  if (!answer) return null;
  return suggestDiagramFromText(`${questionText || ""}\n${answer}`);
}

/** 質問に声の返事が無いとき、一度だけ声での答えを頼む。 */
export function needsSpokenAnswerNudge({
  userText = "",
  answerText = "",
  answerStarted = false,
  alreadyNudged = false,
  greeting = false,
} = {}) {
  if (greeting || alreadyNudged || answerStarted) return false;
  if (String(answerText || "").trim()) return false;
  return Boolean(String(userText || "").trim());
}

export function spokenAnswerNudge(questionText) {
  const question = String(questionText || "").trim();
  return `「${question}」について、声で2文以内のやさしい日本語で答えて。空・にじ・雨・植物・太陽の話なら show_diagram も1回呼んで。`;
}
