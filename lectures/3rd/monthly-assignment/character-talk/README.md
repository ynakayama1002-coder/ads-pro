# なんでトーク（第3回キャラクタートーク）

小学1〜2年生向けに、「なぜ？」へやさしく答える会話アプリです。
起動時にあいさつし、必要に応じて図解パネルへ絵を出します。
声は ElevenLabs、聞き取りと返事の文字は Gemini Live です。

## ローカル起動

```bash
cd lectures/3rd/monthly-assignment/character-talk
npm install
npm start
```

ブラウザで `http://localhost:5173` を開き、「はじめる」を押してマイクを許可してください。

## 必要な環境変数

手元では `.env.local` に書きます。このファイルは Commit しません。

```text
GEMINI_API_KEY=
ELEVENLABS_API_KEY=
ELEVENLABS_VOICE_ID=
```

- `GEMINI_API_KEY` は Google AI Studio のキー
- `ELEVENLABS_API_KEY` は ElevenLabs の API キー
- `ELEVENLABS_VOICE_ID` は作った声の ID（API キーとは別）

声は ElevenLabs の `eleven_flash_v2_5` で読む。Gemini Live の声は再生しない。API キーと声の ID はサーバーだけが使い、ブラウザには渡さない。

返事が来るまでの間は、「うんうん。」「いい質問だね。」などの短い相槌を先に流す。相槌の音声は起動時に用意しておく。

## Vercel で公開する

1. Vercel で New Project し、この GitHub リポジトリを選ぶ
2. **Root Directory** を `lectures/3rd/monthly-assignment/character-talk` にする
3. Environment Variables に次を入れる（Production / Preview 両方）
   - `GEMINI_API_KEY`
   - `ELEVENLABS_API_KEY`
   - `ELEVENLABS_VOICE_ID`
4. Deploy する

キーは GitHub に書かず、Vercel の Environment Variables だけに置きます。変数を変えたあとは Redeploy してください。

公開 URL を開いて「はじめる」→ マイク許可、の流れはローカルと同じです。ブラウザから Gemini Live と ElevenLabs（サーバー経由）へ外向き通信します。
