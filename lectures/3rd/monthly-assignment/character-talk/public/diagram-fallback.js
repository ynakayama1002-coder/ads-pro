const RULES = [
  {
    kind: "rainbow",
    title: "にじ",
    pattern: /虹|にじ/,
    points: ["光がわかれる", "いろが見える"],
  },
  {
    kind: "rain",
    title: "あめ",
    pattern: /雨|あめ|アメ|くも|雲/,
    points: ["くもの水がおちる", "あめになる"],
  },
  {
    kind: "sky_blue",
    title: "そらのいろ",
    pattern: /空が青|空.*青|なぜ空|そらはなぜ|青空/,
    points: ["青い光がちらばる", "空が青く見える"],
  },
  {
    kind: "plant",
    title: "しょくぶつ",
    pattern: /植物|草|お花|花が|花は|はなが|木が育|そだつ|育つ/,
    points: ["水と光がだいじ", "そだっていく"],
  },
  {
    kind: "sun",
    title: "たいよう",
    pattern: /太陽|たいよう|お日さま|ひまわり|あたたかい光/,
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
