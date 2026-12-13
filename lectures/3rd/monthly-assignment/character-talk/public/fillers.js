export const FILLER_PHRASES = [
  "うん。",
  "なるほど。",
  "そうだね。",
];

export function pickFillerPhrase(phrases, lastIndex = -1) {
  const list = Array.isArray(phrases) ? phrases.filter(Boolean) : [];
  if (!list.length) return { text: "", index: -1 };
  if (list.length === 1) return { text: list[0], index: 0 };

  let index = Math.floor(Math.random() * list.length);
  if (index === lastIndex) {
    index = (index + 1) % list.length;
  }
  return { text: list[index], index };
}
