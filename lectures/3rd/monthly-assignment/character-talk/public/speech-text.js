const SPEAKABLE = /[0-9A-Za-z\u3040-\u30ff\u4e00-\u9fff]/;
const HARD_BOUNDARY = /[。！？!?\n]+/;
const SOFT_MIN = 5;
const EAGER_MIN = 8;

export function takeSpeakableChunks(buffer, { flush = false, eager = false } = {}) {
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

  // まだ区切りが無くても、最初のひと息だけ先に読む
  if (eager && !flush && sentences.length === 0 && rest.length >= EAGER_MIN) {
    const match = rest.match(
      /^([\s\S]{5,28}?(?:だよ|だね|かな|よね|んだよ|んだね|よ|ね))(?=[、。！？!?\n]|$)/,
    );
    if (match) {
      const endMark = rest[match[0].length];
      const mark = /[、。！？!?\n]/.test(endMark || "") ? endMark : "。";
      const sentence = `${match[1]}${mark}`.trim();
      rest = rest.slice(match[0].length + (/[、。！？!?\n]/.test(endMark || "") ? 1 : 0));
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
