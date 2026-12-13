const RULES = [
  {
    kind: "rainbow",
    title: "にじ",
    pattern: /虹|にじ|ナニジ|七色|なないろ/,
    points: ["光がわかれる", "いろが見える"],
  },
  {
    kind: "rain",
    title: "あめ",
    pattern: /雨|あめ|アメ|くも|雲|(なに|なん|何故|なぜ).{0,10}(ふる|降る)/,
    points: ["くもの水がおちる", "あめになる"],
  },
  {
    kind: "sky_blue",
    title: "そらのいろ",
    pattern: /空|そら|青空|あおぞら|青い|あおい|青く|あおく/,
    points: ["青い光がちらばる", "空が青く見える"],
  },
  {
    kind: "plant",
    title: "しょくぶつ",
    pattern: /植物|しょくぶつ|草|お花|花が|花は|はなが|はなは|木が|きが育|そだつ|育つ|みずやり/,
    points: ["水と光がだいじ", "そだっていく"],
  },
  {
    kind: "sun",
    title: "たいよう",
    pattern: /太陽|たいよう|お日さま|おひさま|ひまわり|あたたかい|暖かい|暑い|あつい/,
    points: ["あたたかい光", "明るさの元"],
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
        note: "みてね",
        points: rule.points,
      };
    }
  }
  return null;
}
