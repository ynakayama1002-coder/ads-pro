const RULES = [
  {
    kind: "rainbow",
    title: "にじ",
    summary: "光がわかれて、いろいろな色に見える",
    pattern: /虹|にじ|ナニジ|七色|なないろ/,
    points: ["ひかり", "わかれる", "にじ"],
  },
  {
    kind: "rain",
    title: "あめ",
    summary: "くもの水がおちて、あめになる",
    pattern: /雨|あめ|アメ|くも|雲|(なに|なん|何故|なぜ).{0,10}(ふる|降る)/,
    points: ["くも", "みず", "あめ"],
  },
  {
    kind: "sky_blue",
    title: "そらのいろ",
    summary: "青い光がちらばって、空が青く見える",
    pattern: /空|そら|青空|あおぞら|青い|あおい|青く|あおく/,
    points: ["お日さま", "ちらばる", "青い空"],
  },
  {
    kind: "plant",
    title: "しょくぶつ",
    summary: "水と光で、植物は育つ",
    pattern: /植物|しょくぶつ|草|お花|花が|花は|はなが|はなは|木が|きが育|そだつ|育つ|みずやり/,
    points: ["みず", "ひかり", "そだつ"],
  },
  {
    kind: "sun",
    title: "たいよう",
    summary: "あたたかい光と明るさの元だよ",
    pattern: /太陽|たいよう|お日さま|おひさま|ひまわり|あたたかい|暖かい|暑い|あつい/,
    points: ["たいよう", "あたたかい", "あかるい"],
  },
];

export function suggestDiagramFromText(text) {
  const value = String(text || "");
  if (!value.trim()) return null;
  for (const rule of RULES) {
    if (rule.pattern.test(value)) {
      return {
        kind: rule.kind,
        title: rule.title,
        summary: rule.summary,
        note: "みてね",
        points: rule.points,
      };
    }
  }
  return null;
}
