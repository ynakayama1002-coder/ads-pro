const SPEAKABLE = /[0-9A-Za-z\u3040-\u30ff\u4e00-\u9fff]/;
const HARD_BOUNDARY = /[。！？!?\n]+/;
const SOFT_MIN = 5;

export function takeSpeakableChunks(buffer, { flush = false } = {}) {
  const sentences = [];
  let rest = String(buffer || "");

  while (rest.length > 0) {
    const match = HARD_BOUNDARY.exec(rest);
    if (!match) break;
    const sentence = rest.slice(0, match.index + match[0].length).trim();
    rest = rest.slice(match.index + match[0].length);
    if (sentence && SPEAKABLE.test(sentence)) sentences.push(sentence);
  }

  // 「、」のあとに十分な長さがあれば先に読む（最初の一声を早める）
  if (!flush) {
    const soft = rest.lastIndexOf("、");
    if (soft >= SOFT_MIN - 1) {
      const sentence = rest.slice(0, soft + 1).trim();
      rest = rest.slice(soft + 1);
      if (sentence && SPEAKABLE.test(sentence)) sentences.push(sentence);
    }
  }

  if (flush) {
    const tail = rest.trim();
    rest = "";
    if (tail && SPEAKABLE.test(tail)) sentences.push(tail);
  }

  return { sentences, rest };
}
