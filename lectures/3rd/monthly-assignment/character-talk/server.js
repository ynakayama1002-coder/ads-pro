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

const POSE_NAMES = ["teach", "thumbsup", "clap"];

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
- 必ず日本語で話す。
- 返事は短く、子どもにわかりやすく。先に声で答えを話し始める。
- 返事の内容に合うときだけ set_pose を1回呼ぶ。pose は teach / thumbsup / clap。
- 教えているときは teach、ほめるときは thumbsup、すごいねと喜ぶときは clap。
- ポーズが決まらないときは teach のままでよい。ツール呼び出しのために沈黙しない。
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
