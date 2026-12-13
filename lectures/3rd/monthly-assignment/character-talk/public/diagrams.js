/** 小学低学年向け：原因→結果が追える3コマ図 */

const FONT =
  "Hiragino Maru Gothic ProN, Yu Gothic, Segoe UI, sans-serif";

function panel(x, num, label) {
  return `
    <rect x="${x}" y="18" width="132" height="140" rx="16" fill="#fffef8" stroke="#d7c6a4" stroke-width="2"/>
    <circle cx="${x + 22}" cy="40" r="14" fill="#ff8a4c"/>
    <text x="${x + 22}" y="45" text-anchor="middle" fill="#fff" font-size="14" font-weight="700" font-family="${FONT}">${num}</text>
    <text x="${x + 66}" y="148" text-anchor="middle" fill="#243247" font-size="15" font-weight="700" font-family="${FONT}">${label}</text>
  `;
}

function arrow(x) {
  return `
    <path d="M${x} 88 H${x + 22}" stroke="#ff8a4c" stroke-width="4" stroke-linecap="round"/>
    <path d="M${x + 14} 78 L${x + 26} 88 L${x + 14} 98" fill="none" stroke="#ff8a4c" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  `;
}

export const DIAGRAM_COMICS = {
  rain: {
    defaultTitle: "あめ",
    summary: "くもの水がおちて、あめになる",
    svg() {
      return `
      <svg viewBox="0 0 480 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="あめの3コマ">
        <rect width="480" height="200" rx="20" fill="#e8f1ff"/>
        ${panel(24, "1", "くも")}
        <ellipse cx="90" cy="78" rx="40" ry="20" fill="#9bb7d4"/>
        <ellipse cx="70" cy="84" rx="22" ry="12" fill="#b7cbe0"/>
        <ellipse cx="110" cy="84" rx="24" ry="13" fill="#b7cbe0"/>
        ${arrow(160)}
        ${panel(188, "2", "みず")}
        <g stroke="#5dade2" stroke-width="4" stroke-linecap="round">
          <line x1="234" y1="58" x2="228" y2="92"/>
          <line x1="254" y1="62" x2="248" y2="98"/>
          <line x1="274" y1="58" x2="268" y2="94"/>
        </g>
        ${arrow(324)}
        ${panel(352, "3", "あめ")}
        <ellipse cx="418" cy="62" rx="28" ry="14" fill="#9bb7d4"/>
        <g stroke="#5dade2" stroke-width="4" stroke-linecap="round">
          <line x1="400" y1="84" x2="392" y2="118"/>
          <line x1="418" y1="88" x2="410" y2="122"/>
          <line x1="436" y1="84" x2="428" y2="118"/>
        </g>
      </svg>`;
    },
  },
  sky_blue: {
    defaultTitle: "そらのいろ",
    summary: "青い光がちらばって、空が青く見える",
    svg() {
      return `
      <svg viewBox="0 0 480 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="そらのいろの3コマ">
        <rect width="480" height="200" rx="20" fill="#eaf6ff"/>
        ${panel(24, "1", "お日さま")}
        <circle cx="90" cy="82" r="26" fill="#ffd166"/>
        <g stroke="#ffe08a" stroke-width="4" stroke-linecap="round">
          <line x1="90" y1="46" x2="90" y2="36"/>
          <line x1="122" y1="82" x2="132" y2="82"/>
          <line x1="58" y1="82" x2="48" y2="82"/>
        </g>
        ${arrow(160)}
        ${panel(188, "2", "ちらばる")}
        <circle cx="230" cy="70" r="7" fill="#4aa3ff"/>
        <circle cx="252" cy="92" r="6" fill="#4aa3ff" opacity="0.85"/>
        <circle cx="274" cy="68" r="5" fill="#4aa3ff" opacity="0.7"/>
        <circle cx="248" cy="58" r="4" fill="#4aa3ff" opacity="0.6"/>
        ${arrow(324)}
        ${panel(352, "3", "青い空")}
        <rect x="368" y="52" width="100" height="70" rx="12" fill="#7ec8ff"/>
        <circle cx="440" cy="70" r="14" fill="#ffd166"/>
      </svg>`;
    },
  },
  rainbow: {
    defaultTitle: "にじ",
    summary: "光がわかれて、いろいろな色に見える",
    svg() {
      return `
      <svg viewBox="0 0 480 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="にじの3コマ">
        <rect width="480" height="200" rx="20" fill="#f3f7ff"/>
        ${panel(24, "1", "ひかり")}
        <circle cx="90" cy="78" r="22" fill="#ffd166"/>
        <path d="M90 100 L90 128" stroke="#ffe08a" stroke-width="6" stroke-linecap="round"/>
        ${arrow(160)}
        ${panel(188, "2", "わかれる")}
        <g stroke-width="5" stroke-linecap="round">
          <line x1="220" y1="70" x2="250" y2="55" stroke="#ff5c5c"/>
          <line x1="220" y1="78" x2="254" y2="78" stroke="#f6e58d"/>
          <line x1="220" y1="86" x2="250" y2="101" stroke="#70a1ff"/>
        </g>
        ${arrow(324)}
        ${panel(352, "3", "にじ")}
        <path d="M372 120 A48 48 0 0 1 460 120" fill="none" stroke="#ff5c5c" stroke-width="6"/>
        <path d="M378 120 A42 42 0 0 1 454 120" fill="none" stroke="#ff9f43" stroke-width="6"/>
        <path d="M384 120 A36 36 0 0 1 448 120" fill="none" stroke="#f6e58d" stroke-width="6"/>
        <path d="M390 120 A30 30 0 0 1 442 120" fill="none" stroke="#7bed9f" stroke-width="6"/>
        <path d="M396 120 A24 24 0 0 1 436 120" fill="none" stroke="#70a1ff" stroke-width="6"/>
      </svg>`;
    },
  },
  plant: {
    defaultTitle: "しょくぶつ",
    summary: "水と光で、植物は育つ",
    svg() {
      return `
      <svg viewBox="0 0 480 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="しょくぶつの3コマ">
        <rect width="480" height="200" rx="20" fill="#f3fff3"/>
        ${panel(24, "1", "みず")}
        <path d="M78 58 C78 58 58 86 78 110 C98 86 78 58 78 58Z" fill="#5dade2"/>
        <path d="M102 66 C102 66 88 88 102 108 C116 88 102 66 102 66Z" fill="#85c1e9"/>
        ${arrow(160)}
        ${panel(188, "2", "ひかり")}
        <circle cx="254" cy="78" r="24" fill="#f6c945"/>
        <g stroke="#f39c12" stroke-width="4" stroke-linecap="round">
          <line x1="254" y1="44" x2="254" y2="34"/>
          <line x1="286" y1="78" x2="296" y2="78"/>
          <line x1="222" y1="78" x2="212" y2="78"/>
        </g>
        ${arrow(324)}
        ${panel(352, "3", "そだつ")}
        <rect x="412" y="88" width="10" height="42" rx="4" fill="#2ecc71"/>
        <ellipse cx="398" cy="92" rx="16" ry="10" fill="#58d68d"/>
        <ellipse cx="436" cy="90" rx="16" ry="10" fill="#58d68d"/>
        <rect x="372" y="128" width="88" height="12" rx="6" fill="#d5a36a"/>
      </svg>`;
    },
  },
  sun: {
    defaultTitle: "たいよう",
    summary: "あたたかい光と明るさの元だよ",
    svg() {
      return `
      <svg viewBox="0 0 480 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="たいようの3コマ">
        <rect width="480" height="200" rx="20" fill="#fff6df"/>
        ${panel(24, "1", "たいよう")}
        <circle cx="90" cy="82" r="28" fill="#f6c945"/>
        ${arrow(160)}
        ${panel(188, "2", "あたたかい")}
        <circle cx="254" cy="82" r="20" fill="#f6c945"/>
        <g fill="none" stroke="#f39c12" stroke-width="3" stroke-linecap="round">
          <path d="M220 82 Q236 60 254 82"/>
          <path d="M220 92 Q236 114 254 92"/>
          <path d="M288 82 Q272 60 254 82"/>
          <path d="M288 92 Q272 114 254 92"/>
        </g>
        ${arrow(324)}
        ${panel(352, "3", "あかるい")}
        <rect x="372" y="56" width="100" height="64" rx="12" fill="#ffe9a8"/>
        <circle cx="422" cy="88" r="22" fill="#f6c945"/>
      </svg>`;
    },
  },
};

export function comicForKind(kind) {
  return DIAGRAM_COMICS[kind] || DIAGRAM_COMICS.rain;
}
