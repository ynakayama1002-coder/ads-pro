# なんでトーク（第3回キャラクタートーク）

小学1〜2年生向けに、「なぜ？」へやさしく答える会話アプリです。
起動時にあいさつし、必要に応じて右の図解パネルへ絵を出します。

## 起動

```bash
cd lectures/3rd/monthly-assignment/character-talk
npm install
npm start
```

ブラウザで `http://localhost:5173` を開き、「はじめる」を押してマイクを許可してください。

## 必要なもの

`.env.local` に次の3行を書く。このファイルは Commit しない。

```text
GEMINI_API_KEY=
ELEVENLABS_API_KEY=
ELEVENLABS_VOICE_ID=
```

- `GEMINI_API_KEY` は Google AI Studio のキー
- `ELEVENLABS_API_KEY` は ElevenLabs の API キー
- `ELEVENLABS_VOICE_ID` は作った声の ID（API キーとは別）

声は ElevenLabs の `eleven_flash_v2_5` で読む。Gemini Live の声は再生しない。API キーと声の ID はサーバーだけが使い、ブラウザには渡さない。
