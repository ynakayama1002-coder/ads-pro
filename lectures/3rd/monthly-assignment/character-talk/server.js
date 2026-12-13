import dotenv from "dotenv";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

dotenv.config({ path: ".env.local" });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5173);
const MODEL = process.env.GEMINI_LIVE_MODEL || "gemini-4-live";
const GREETING =
  "今日は何が気になったかな？「色々ななぜ」を聞いてね。";

const POSE_NAMES = ["wave", "teach", "point", "thumbsup", "clap"];

function requireGeminiKey() {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error(
      ".env.local の GEMINI_API_KEY が空です。キーを入れてから再起動してください。",
    );
  }
  return key;
}

function readCharacterMarkdown() {
  return fs.readFileSync(path.join(__dirname, "character.md"), "utf8");
}

function buildSystemInstruction(characterMd) {
  return `${characterMd}

## 追加の振る舞い
- 必ず日本語で話す。相手は小学1〜2年生。
- 返事は短く、たとえは1つまで。同じ説明を二度言わない。
- 先に声で答えを話し始める。ツール呼び出しのために沈黙しない。
- set_pose は必要なときだけ1回呼ぶ（NON_BLOCKING）。pose は wave / teach / point / thumbsup / clap。
- 図で見せるとわかりやすいときは show_diagram を1回呼ぶ（NON_BLOCKING）。話しながら図を出してよい。
- show_diagram の kind は sky_blue / rainbow / rain / plant / sun / custom から選ぶ。
- 起動直後はあいさつ文だけを一度話し、wave にする。質問への本編説明はまだしない。
`;
}

const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: MODEL,
  });
});

app.get("/api/session", async (_req, res) => {
  try {
    const apiKey = requireGeminiKey();
    const characterMd = readCharacterMarkdown();
    const systemInstruction = buildSystemInstruction(characterMd);
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1beta" },
    });
    const now = Date.now();
    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
        newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(),
      },
    });

    if (!token?.name) {
      throw new Error("一時トークンの取得に失敗しました。");
    }

    res.json({
      token: token.name,
      model: MODEL,
      systemInstruction,
      poses: POSE_NAMES,
      voiceName: "Kore",
      greeting: GREETING,
    });
  } catch (error) {
    console.error("[/api/session]", error);
    res.status(500).json({
      error: error?.message || "セッションの開始に失敗しました。",
    });
  }
});

app.use("/images", express.static(path.join(__dirname, "images")));
app.use(express.static(path.join(__dirname, "public")));

app.listen(PORT, () => {
  console.log(`Character talk: http://localhost:${PORT}`);
});
