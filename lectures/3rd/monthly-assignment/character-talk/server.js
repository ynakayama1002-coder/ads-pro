import dotenv from "dotenv";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";
import Kuroshiro from "kuroshiro";
import KuromojiAnalyzer from "kuroshiro-analyzer-kuromoji";
import { getIdentity } from "./cursor/identity.js";
import { takeRateLimit } from "./rate-limit.js";

if (!process.env.VERCEL) {
  dotenv.config({ path: ".env.local" });
}

const RATE = {
  session: { limit: 12, windowMs: 60_000 },
  speak: { limit: 40, windowMs: 60_000 },
  hiragana: { limit: 60, windowMs: 60_000 },
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5173);
const MODEL = process.env.GEMINI_LIVE_MODEL || "gemini-4-live";
const ELEVEN_MODEL = "eleven_flash_v2_5";
const ELEVEN_VOICE_ID_PATTERN = /^[A-Za-z0-9]{10,80}$/;
const GREETING =
  "今日は何が気になったかな？「色々ななぜ」を聞いてね。";

const POSE_NAMES = ["wave", "teach", "point", "thumbsup", "clap"];

const KuroshiroCtor = Kuroshiro.default || Kuroshiro;
const kuroshiro = new KuroshiroCtor();
let hiraganaReady = false;
let hiraganaInit = null;

async function initHiragana() {
  if (hiraganaReady) return;
  if (!hiraganaInit) {
    hiraganaInit = kuroshiro
      .init(new KuromojiAnalyzer())
      .then(() => {
        hiraganaReady = true;
      })
      .catch((error) => {
        hiraganaInit = null;
        throw error;
      });
  }
  await hiraganaInit;
}

async function toHiragana(text) {
  if (!text) return "";
  await initHiragana();
  if (!hiraganaReady) return text;
  return kuroshiro.convert(text, { to: "hiragana", mode: "normal" });
}

function envHint() {
  return process.env.VERCEL
    ? "Vercel の Environment Variables"
    : ".env.local";
}

function requireGeminiKey() {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error(
      `${envHint()} の GEMINI_API_KEY が空です。キーを入れてから再起動してください。`,
    );
  }
  return key;
}

function elevenLabsSettings() {
  return {
    apiKey: process.env.ELEVENLABS_API_KEY?.trim() || "",
    voiceId: process.env.ELEVENLABS_VOICE_ID?.trim() || "",
  };
}

function cleanSpeakText(value) {
  return String(value || "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .trim();
}

function readCharacterMarkdown() {
  return fs.readFileSync(path.join(__dirname, "character.md"), "utf8");
}

function buildSystemInstruction(characterMd) {
  return `${characterMd}

## 追加の振る舞い
- 必ず日本語で話す。相手は小学1〜2年生。
- 質問には必ず声で答える。図解は答えの代わりにしない。図だけ出して黙らない。
- 返事は短く（2〜3文）、たとえは1つまで。同じ説明を二度言わない。
- 文の終わりは「。」「？」「！」にする。最初の一文をすぐ出す。ツールの前に沈黙しない。
- 相槌（うん、そうだね、なるほど等）はアプリが先に流す。返事の一言目は本編から始める。
- ポーズ用ツールは呼ばない（アプリ側で切り替える）。
- 空・にじ・雨・あめ・くも・植物・太陽の話では、声の返事と一緒に show_diagram を必ず1回呼ぶ。
- 雨・あめの話は kind を rain にする。にじは rainbow、空の青は sky_blue。
- 気持ち・言葉など絵にしにくい話では show_diagram を呼ばない。
- 返事テキストは漢字かな交じりの自然な日本語。全部ひらがなにはしない。
- 起動直後はあいさつ文だけを一度話す。質問への本編説明はまだしない。
`;
}

const app = express();
app.use(express.json({ limit: "1mb" }));

async function requireCaller(req, res, routeKey, rate) {
  const identity = await getIdentity(req);
  if (!identity.verified) {
    res
      .status(401)
      .set("Cache-Control", "private, no-store")
      .json({ error: "サインインが必要です。", reason: identity.reason });
    return null;
  }
  if (identity.kind === "key") {
    res
      .status(403)
      .set("Cache-Control", "private, no-store")
      .json({ error: "この操作はブラウザからサインインした人だけが使えます。" });
    return null;
  }
  const limited = takeRateLimit(`${routeKey}:${identity.sub}`, rate);
  if (!limited.ok) {
    res
      .status(429)
      .set({
        "Cache-Control": "private, no-store",
        "Retry-After": String(limited.retryAfterSec),
      })
      .json({ error: "しばらくしてからもう一度試してください。" });
    return null;
  }
  return identity;
}

app.get("/api/health", async (_req, res) => {
  try {
    await initHiragana();
  } catch (error) {
    console.error("[/api/health] hiragana", error?.name || "error");
  }
  const { apiKey, voiceId } = elevenLabsSettings();
  res.set("Cache-Control", "private, no-store");
  res.json({
    ok: true,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    hasElevenLabsKey: Boolean(apiKey),
    hasVoiceId: Boolean(voiceId),
    ttsModel: ELEVEN_MODEL,
    model: MODEL,
    hiraganaReady,
  });
});

app.post("/api/speak", async (req, res) => {
  try {
    const identity = await requireCaller(req, res, "speak", RATE.speak);
    if (!identity) return;

    const text = cleanSpeakText(req.body?.text);
    if (!text) {
      res.status(400).json({ error: "読み上げる文字がありません。" });
      return;
    }
    if (text.length > 1000) {
      res.status(400).json({ error: "読み上げる文が長すぎます。" });
      return;
    }

    const { apiKey, voiceId } = elevenLabsSettings();
    if (!apiKey || !voiceId) {
      res.status(400).json({
        error: `${envHint()} に ELEVENLABS_API_KEY と ELEVENLABS_VOICE_ID を入れてください。`,
      });
      return;
    }
    if (!ELEVEN_VOICE_ID_PATTERN.test(voiceId)) {
      res.status(400).json({
        error: "ELEVENLABS_VOICE_ID は ElevenLabs の声のIDだけを入れてください。",
      });
      return;
    }

    // 品質優先: 低遅延最適化は外し、日本語の読み正規化を有効にする
    const elevenRes = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: ELEVEN_MODEL,
          language_code: "ja",
          apply_language_text_normalization: true,
          voice_settings: {
            stability: 0.55,
            similarity_boost: 0.8,
            style: 0.0,
            use_speaker_boost: true,
          },
        }),
        signal: AbortSignal.timeout(25000),
      },
    );

    if (!elevenRes.ok) {
      console.error("[/api/speak] ElevenLabs status", elevenRes.status);
      res.status(502).json({ error: "ElevenLabs の読み上げに失敗しました。" });
      return;
    }

    const audio = Buffer.from(await elevenRes.arrayBuffer());
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "private, no-store");
    res.send(audio);
  } catch (error) {
    console.error("[/api/speak]", error?.name || "error");
    res.status(500).json({ error: "読み上げに失敗しました。" });
  }
});

app.post("/api/hiragana", async (req, res) => {
  try {
    const identity = await requireCaller(req, res, "hiragana", RATE.hiragana);
    if (!identity) return;

    const text = String(req.body?.text || "");
    if (text.length > 2000) {
      res.status(400).json({ error: "変換する文が長すぎます。" });
      return;
    }
    const hiragana = await toHiragana(text);
    res.set("Cache-Control", "private, no-store");
    res.json({ hiragana });
  } catch (error) {
    console.error("[/api/hiragana]", error);
    res.status(500).json({ error: "ひらがな変換に失敗しました。" });
  }
});

app.get("/api/session", async (req, res) => {
  try {
    const identity = await requireCaller(req, res, "session", RATE.session);
    if (!identity) return;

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

    const greetingHiragana = await toHiragana(GREETING);

    res.set("Cache-Control", "private, no-store");
    res.json({
      token: token.name,
      model: MODEL,
      systemInstruction,
      poses: POSE_NAMES,
      voiceName: "Kore",
      greeting: GREETING,
      greetingHiragana,
    });
  } catch (error) {
    console.error("[/api/session]", error);
    res.status(500).json({
      error: error?.message || "セッションの開始に失敗しました。",
    });
  }
});

app.use(express.static(path.join(__dirname, "public")));

export default app;

if (!process.env.VERCEL) {
  await initHiragana();
  app.listen(PORT, () => {
    console.log(`Character talk: http://localhost:${PORT}`);
  });
}
