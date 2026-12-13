const SPEAKABLE = /[0-9A-Za-z\u3040-\u30ff\u4e00-\u9fff]/;
const BOUNDARY = /[。！？!?\n]+/;

export function takeSpeakableChunks(buffer, { flush = false } = {}) {
  const sentences = [];
  let rest = String(buffer || "");

  while (rest.length > 0) {
    const match = BOUNDARY.exec(rest);
    if (!match) break;
    const sentence = rest.slice(0, match.index + match[0].length).trim();
    rest = rest.slice(match.index + match[0].length);
    if (sentence && SPEAKABLE.test(sentence)) sentences.push(sentence);
  }

  if (flush) {
    const tail = rest.trim();
    rest = "";
    if (tail && SPEAKABLE.test(tail)) sentences.push(tail);
  }

  return { sentences, rest };
}
