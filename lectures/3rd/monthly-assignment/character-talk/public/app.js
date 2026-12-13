const WS_URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

const characterEl = document.getElementById("character");
const characterStageEl = document.getElementById("characterStage");
const poseLabelEl = document.getElementById("poseLabel");
const connectBtn = document.getElementById("connectBtn");
const statusEl = document.getElementById("status");
const chatEl = document.getElementById("chat");
const diagramPanelEl = document.getElementById("diagramPanel");
const diagramHintEl = document.getElementById("diagramHint");

const POSES = new Set(["wave", "teach", "point", "thumbsup", "clap"]);
const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const GREETING_FALLBACK =
  "今日は何が気になったかな？「色々ななぜ」を聞いてね。";

let socket = null;
let mediaStream = null;
let audioContext = null;
let processor = null;
let sourceNode = null;
let silentGain = null;
let nextPlayTime = 0;
let currentPose = "wave";
let mouthLevel = "closed";
let active = false;
let userBubble = null;
let botBubble = null;
let userTranscript = "";
let botTranscript = "";
let modelSpeaking = false;
let greetingRequested = false;
let greetingInProgress = false;
let greetingDone = false;
let mouthTimer = null;
let micStarted = false;
let lastCompletedBotText = "";
let suppressAudioUntil = 0;
let hiraganaTimer = null;
const activeSources = new Set();

function setStatus(text) {
  statusEl.textContent = text;
}

async function toHiragana(text) {
  const value = String(text || "");
  if (!value.trim()) return value;
  try {
    const res = await fetch("/api/hiragana", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: value }),
    });
    const data = await res.json();
    if (!res.ok) return value;
    return data.hiragana || value;
  } catch {
    return value;
  }
}

function scheduleHiragana(bubble, rawText) {
  if (!bubble) return;
  window.clearTimeout(hiraganaTimer);
  hiraganaTimer = window.setTimeout(async () => {
    const hira = await toHiragana(rawText);
    if (bubble.isConnected) bubble.textContent = hira;
  }, 180);
}

function normalizeText(text) {
  return String(text || "")
    .replace(/\s+/g, "")
    .replace(/[、。！？!?\s「」『』・…]/g, "");
}

function setPose(pose) {
  if (!POSES.has(pose) || pose === currentPose) {
    if (POSES.has(pose)) {
      currentPose = pose;
      poseLabelEl.textContent = `pose: ${pose}`;
      updateCharacterImage();
    }
    return;
  }
  currentPose = pose;
  poseLabelEl.textContent = `pose: ${pose}`;
  characterStageEl.className = `stage character-stage pose-${pose} pop`;
  updateCharacterImage();
  window.setTimeout(() => {
    characterStageEl.classList.remove("pop");
  }, 450);
}

function mouthFromRms(rms) {
  if (rms > 0.045) return "open";
  if (rms > 0.018) return "half";
  return "closed";
}

function updateCharacterImage() {
  const suffix =
    mouthLevel === "open" ? "-open" : mouthLevel === "half" ? "-half" : "";
  characterEl.src = `/images/${currentPose}${suffix}.png`;
}

function appendBubble(role, text = "") {
  const el = document.createElement("div");
  el.className = `bubble ${role}`;
  el.textContent = text;
  chatEl.appendChild(el);
  chatEl.scrollTop = chatEl.scrollHeight;
  return el;
}

function ensureUserBubble() {
  if (!userBubble) {
    userBubble = appendBubble("user");
    userTranscript = "";
  }
  return userBubble;
}

function ensureBotBubble() {
  if (!botBubble) {
    botBubble = appendBubble("bot");
    botTranscript = "";
  }
  return botBubble;
}

function finishTurnBubbles() {
  const completed = botTranscript.trim();
  if (completed) {
    const normalized = normalizeText(completed);
    if (
      !greetingInProgress &&
      lastCompletedBotText &&
      (normalized === lastCompletedBotText ||
        normalized.startsWith(lastCompletedBotText) ||
        lastCompletedBotText.startsWith(normalized))
    ) {
      // 直前と同じ答えの再発話なら、後からできた吹き出しを消す
      if (botBubble) botBubble.remove();
    } else {
      lastCompletedBotText = normalized;
    }
  }
  if (greetingInProgress) {
    greetingInProgress = false;
    void ensureMicrophoneStarted();
  }
  userBubble = null;
  botBubble = null;
  userTranscript = "";
  botTranscript = "";
}

function floatTo16BitPCM(float32Array) {
  const buffer = new ArrayBuffer(float32Array.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32Array.length; i += 1) {
    let sample = Math.max(-1, Math.min(1, float32Array[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return buffer;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function downsampleTo16k(float32Array, inputRate) {
  if (inputRate === INPUT_SAMPLE_RATE) return float32Array;
  const ratio = inputRate / INPUT_SAMPLE_RATE;
  const newLength = Math.floor(float32Array.length / ratio);
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i += 1) {
    result[i] = float32Array[Math.floor(i * ratio)] || 0;
  }
  return result;
}

function rmsOf(float32Array) {
  let sum = 0;
  for (let i = 0; i < float32Array.length; i += 1) {
    sum += float32Array[i] * float32Array[i];
  }
  return Math.sqrt(sum / Math.max(float32Array.length, 1));
}

async function ensureAudioContext() {
  if (!audioContext) audioContext = new AudioContext();
  if (audioContext.state === "suspended") await audioContext.resume();
  return audioContext;
}

function stopPlayback() {
  for (const source of activeSources) {
    try {
      source.stop();
    } catch {
      // already stopped
    }
  }
  activeSources.clear();
  nextPlayTime = 0;
  modelSpeaking = false;
  mouthLevel = "closed";
  updateCharacterImage();
}

function playPcm16Base64(base64Audio) {
  if (!audioContext) return;
  if (!greetingInProgress && Date.now() < suppressAudioUntil) return;

  modelSpeaking = true;
  const pcmBuffer = base64ToArrayBuffer(base64Audio);
  const view = new DataView(pcmBuffer);
  const sampleCount = Math.floor(pcmBuffer.byteLength / 2);
  if (sampleCount <= 0) return;

  const floatData = new Float32Array(sampleCount);
  let sumSquares = 0;
  for (let i = 0; i < sampleCount; i += 1) {
    const sample = view.getInt16(i * 2, true) / 0x8000;
    floatData[i] = sample;
    sumSquares += sample * sample;
  }
  const rms = Math.sqrt(sumSquares / Math.max(sampleCount, 1));
  mouthLevel = mouthFromRms(rms);
  updateCharacterImage();

  const audioBuffer = audioContext.createBuffer(
    1,
    floatData.length,
    OUTPUT_SAMPLE_RATE,
  );
  audioBuffer.copyToChannel(floatData, 0);
  const source = audioContext.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(audioContext.destination);
  const startAt = Math.max(audioContext.currentTime + 0.02, nextPlayTime);
  source.start(startAt);
  nextPlayTime = startAt + audioBuffer.duration;
  activeSources.add(source);
  source.onended = () => {
    activeSources.delete(source);
    if (activeSources.size === 0 && audioContext.currentTime >= nextPlayTime - 0.05) {
      modelSpeaking = false;
      mouthLevel = "closed";
      updateCharacterImage();
    }
  };
}

function parseArgs(fc) {
  let args = fc.args ?? fc.arguments ?? {};
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch {
      args = {};
    }
  }
  return args;
}

function svgSkyBlue() {
  return `
  <svg viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="空が青い図">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#7ec8ff"/>
        <stop offset="100%" stop-color="#d9f0ff"/>
      </linearGradient>
    </defs>
    <rect width="320" height="220" rx="18" fill="url(#sky)"/>
    <circle cx="250" cy="55" r="28" fill="#ffd166"/>
    <g stroke="#fff7c2" stroke-width="4">
      <line x1="250" y1="12" x2="250" y2="0"/>
      <line x1="286" y1="55" x2="300" y2="55"/>
      <line x1="214" y1="55" x2="200" y2="55"/>
      <line x1="276" y1="30" x2="288" y2="18"/>
      <line x1="224" y1="30" x2="212" y2="18"/>
    </g>
    <circle cx="90" cy="120" r="10" fill="#4aa3ff" opacity="0.85"/>
    <circle cx="130" cy="150" r="8" fill="#4aa3ff" opacity="0.7"/>
    <circle cx="160" cy="110" r="7" fill="#4aa3ff" opacity="0.65"/>
    <path d="M250 83 C210 120, 160 145, 110 165" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="6 6"/>
    <text x="24" y="40" fill="#1f3b57" font-size="16" font-family="sans-serif">お日さまの光</text>
    <text x="24" y="200" fill="#1f3b57" font-size="16" font-family="sans-serif">青い光がちらばる → 空が青く見える</text>
  </svg>`;
}

function svgRainbow() {
  return `
  <svg viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="にじの図">
    <rect width="320" height="220" rx="18" fill="#eaf7ff"/>
    <path d="M40 170 A120 120 0 0 1 280 170" fill="none" stroke="#ff5c5c" stroke-width="10"/>
    <path d="M50 170 A110 110 0 0 1 270 170" fill="none" stroke="#ff9f43" stroke-width="10"/>
    <path d="M60 170 A100 100 0 0 1 260 170" fill="none" stroke="#f6e58d" stroke-width="10"/>
    <path d="M70 170 A90 90 0 0 1 250 170" fill="none" stroke="#7bed9f" stroke-width="10"/>
    <path d="M80 170 A80 80 0 0 1 240 170" fill="none" stroke="#70a1ff" stroke-width="10"/>
    <path d="M90 170 A70 70 0 0 1 230 170" fill="none" stroke="#a55eea" stroke-width="10"/>
    <text x="70" y="205" fill="#1f3b57" font-size="16" font-family="sans-serif">光がわかれて、いろが見えるよ</text>
  </svg>`;
}

function svgRain() {
  return `
  <svg viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="雨の図">
    <rect width="320" height="220" rx="18" fill="#e8f1ff"/>
    <ellipse cx="160" cy="70" rx="78" ry="36" fill="#9bb7d4"/>
    <ellipse cx="120" cy="78" rx="46" ry="24" fill="#b7cbe0"/>
    <ellipse cx="200" cy="78" rx="50" ry="26" fill="#b7cbe0"/>
    <g stroke="#5dade2" stroke-width="4" stroke-linecap="round">
      <line x1="110" y1="120" x2="100" y2="150"/>
      <line x1="145" y1="125" x2="135" y2="160"/>
      <line x1="180" y1="120" x2="170" y2="155"/>
      <line x1="215" y1="128" x2="205" y2="162"/>
    </g>
    <text x="70" y="200" fill="#1f3b57" font-size="16" font-family="sans-serif">くもの水が、あめになっておちる</text>
  </svg>`;
}

function svgPlant() {
  return `
  <svg viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="植物の図">
    <rect width="320" height="220" rx="18" fill="#f3fff3"/>
    <rect x="145" y="110" width="12" height="70" rx="6" fill="#2ecc71"/>
    <ellipse cx="120" cy="120" rx="28" ry="16" fill="#58d68d"/>
    <ellipse cx="185" cy="115" rx="30" ry="16" fill="#58d68d"/>
    <circle cx="250" cy="50" r="24" fill="#f7dc6f"/>
    <rect x="40" y="178" width="240" height="18" rx="8" fill="#d5a36a"/>
    <text x="55" y="50" fill="#1f3b57" font-size="15" font-family="sans-serif">お日さま</text>
    <text x="55" y="205" fill="#1f3b57" font-size="15" font-family="sans-serif">水と光で、植物は育つよ</text>
  </svg>`;
}

function svgSun() {
  return `
  <svg viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="太陽の図">
    <rect width="320" height="220" rx="18" fill="#fff6df"/>
    <circle cx="160" cy="100" r="42" fill="#f6c945"/>
    <g stroke="#f39c12" stroke-width="6" stroke-linecap="round">
      <line x1="160" y1="30" x2="160" y2="12"/>
      <line x1="160" y1="188" x2="160" y2="206"/>
      <line x1="90" y1="100" x2="70" y2="100"/>
      <line x1="230" y1="100" x2="250" y2="100"/>
      <line x1="108" y1="48" x2="94" y2="34"/>
      <line x1="212" y1="48" x2="226" y2="34"/>
      <line x1="108" y1="152" x2="94" y2="166"/>
      <line x1="212" y1="152" x2="226" y2="166"/>
    </g>
    <text x="80" y="205" fill="#1f3b57" font-size="16" font-family="sans-serif">あたたかい光と明るさの元だよ</text>
  </svg>`;
}

async function renderDiagram({ title, kind, note, points }) {
  const map = {
    sky_blue: svgSkyBlue,
    rainbow: svgRainbow,
    rain: svgRain,
    plant: svgPlant,
    sun: svgSun,
  };
  const svg = map[kind] ? map[kind]() : "";
  const list = Array.isArray(points)
    ? points.filter(Boolean).slice(0, 4)
    : [];
  const [titleHira, noteHira, ...pointHira] = await Promise.all([
    toHiragana(title || "ずかい"),
    note ? toHiragana(note) : Promise.resolve(""),
    ...list.map((item) => toHiragana(item)),
  ]);

  diagramPanelEl.classList.remove("empty");
  diagramPanelEl.innerHTML = `
    <div class="diagram-card">
      <h3>${escapeHtml(titleHira || "ずかい")}</h3>
      ${svg}
      ${
        pointHira.length
          ? `<ul class="diagram-bullets">${pointHira
              .map((item) => `<li>${escapeHtml(item)}</li>`)
              .join("")}</ul>`
          : ""
      }
      ${noteHira ? `<p class="note">${escapeHtml(noteHira)}</p>` : ""}
    </div>
  `;
  diagramHintEl.textContent = "いまのせつめいのずだよ";
  setPose("point");
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildSetupMessage(session) {
  return {
    setup: {
      model: `models/${session.model}`,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: session.voiceName || "Kore",
            },
          },
        },
      },
      systemInstruction: {
        parts: [{ text: session.systemInstruction }],
      },
      tools: [
        {
          functionDeclarations: [
            {
              name: "set_pose",
              behavior: "NON_BLOCKING",
              description:
                "返事の内容に合うキャラクターのポーズを選ぶ。必要なときだけ呼ぶ。",
              parameters: {
                type: "OBJECT",
                properties: {
                  pose: {
                    type: "STRING",
                    enum: ["wave", "teach", "point", "thumbsup", "clap"],
                  },
                },
                required: ["pose"],
              },
            },
            {
              name: "show_diagram",
              behavior: "NON_BLOCKING",
              description:
                "小学低学年向けの図解を画面に出す。たとえ話と一緒に使う。",
              parameters: {
                type: "OBJECT",
                properties: {
                  title: { type: "STRING", description: "図のタイトル" },
                  kind: {
                    type: "STRING",
                    description: "図の種類",
                    enum: ["sky_blue", "rainbow", "rain", "plant", "sun", "custom"],
                  },
                  note: {
                    type: "STRING",
                    description: "一言メモ（やさしい日本語）",
                  },
                  points: {
                    type: "ARRAY",
                    items: { type: "STRING" },
                    description: "図の下に出す短いポイント（最大4）",
                  },
                },
                required: ["title", "kind"],
              },
            },
          ],
        },
      ],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    },
  };
}

function finishGreeting() {
  if (greetingDone) return;
  greetingDone = true;
  greetingInProgress = false;
  if (mouthTimer) {
    window.clearInterval(mouthTimer);
    mouthTimer = null;
  }
  mouthLevel = "closed";
  updateCharacterImage();
  lastCompletedBotText = normalizeText(GREETING_FALLBACK);
  botBubble = null;
  botTranscript = "";
  if (active) void ensureMicrophoneStarted();
}

function speakGreetingNow() {
  if (greetingRequested) return;
  greetingRequested = true;
  greetingInProgress = true;
  greetingDone = false;
  setPose("wave");

  const line = GREETING_FALLBACK;
  const shown = "きょうはなにがきになったかな？「いろいろななぜ」をきいてね。";
  const bubble = appendBubble("bot", shown);
  botBubble = bubble;
  botTranscript = line;

  mouthTimer = window.setInterval(() => {
    mouthLevel = mouthLevel === "open" ? "half" : "open";
    updateCharacterImage();
  }, 160);

  const utter = new SpeechSynthesisUtterance(line);
  utter.lang = "ja-JP";
  utter.rate = 1;
  const voices = window.speechSynthesis?.getVoices?.() || [];
  const ja = voices.find((voice) =>
    String(voice.lang || "").toLowerCase().startsWith("ja"),
  );
  if (ja) utter.voice = ja;
  utter.onend = finishGreeting;
  utter.onerror = finishGreeting;

  try {
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  } catch (error) {
    console.error(error);
    finishGreeting();
  }

  window.setTimeout(finishGreeting, 9000);
}

async function handleToolCall(toolCall) {
  const functionResponses = [];
  for (const fc of toolCall.functionCalls || []) {
    const args = parseArgs(fc);
    if (fc.name === "set_pose") {
      if (args.pose) setPose(args.pose);
      functionResponses.push({
        id: fc.id,
        name: fc.name,
        response: { ok: true, pose: currentPose },
        scheduling: "SILENT",
      });
    } else if (fc.name === "show_diagram") {
      void renderDiagram(args);
      functionResponses.push({
        id: fc.id,
        name: fc.name,
        response: { ok: true, shown: true },
        scheduling: "SILENT",
      });
    } else {
      functionResponses.push({
        id: fc.id,
        name: fc.name,
        response: { ok: false, error: "unknown tool" },
        scheduling: "SILENT",
      });
    }
  }
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ toolResponse: { functionResponses } }));
  }
}

function handleServerMessage(message, session) {
  if (message.setupComplete) {
    setStatus(greetingDone ? "マイクに話しかけてください" : "あいさつ中…");
    if (greetingDone) void ensureMicrophoneStarted();
    return;
  }

  if (message.toolCall) {
    void handleToolCall(message.toolCall);
  }

  if (message.error) {
    console.error("Gemini error", message.error);
    setStatus(message.error.message || "Gemini からエラーが返りました");
    return;
  }

  const sc = message.serverContent;
  if (!sc) return;

  if (sc.interrupted) {
    // 起動あいさつ中の割り込みは無視して再生を続けさせる
    if (!greetingInProgress) {
      stopPlayback();
      suppressAudioUntil = Date.now() + 250;
    }
  }

  if (sc.inputTranscription?.text) {
    const bubble = ensureUserBubble();
    userTranscript += sc.inputTranscription.text;
    bubble.textContent = userTranscript;
    scheduleHiragana(bubble, userTranscript);
  }

  if (sc.outputTranscription?.text) {
    const incoming = sc.outputTranscription.text;
    const maybeFull = `${botTranscript}${incoming}`;
    const normalizedIncoming = normalizeText(maybeFull);

    // ツール後などに同じ答えがもう一度始まったら、二回目の吹き出しを作らない
    // ただし起動あいさつ中は抑制しない
    if (
      !greetingInProgress &&
      !botBubble &&
      lastCompletedBotText &&
      (normalizedIncoming === lastCompletedBotText ||
        normalizedIncoming.startsWith(lastCompletedBotText) ||
        lastCompletedBotText.startsWith(normalizedIncoming))
    ) {
      suppressAudioUntil = Date.now() + 1500;
      return;
    }

    const bubble = ensureBotBubble();
    botTranscript += incoming;
    bubble.textContent = botTranscript;
    scheduleHiragana(bubble, botTranscript);
  }

  const parts = sc.modelTurn?.parts || [];
  for (const part of parts) {
    const inline = part.inlineData;
    if (!inline?.data) continue;
    const mime = String(inline.mimeType || "audio/pcm");
    if (mime.includes("audio") || !inline.mimeType) {
      playPcm16Base64(inline.data);
    }
  }

  if (sc.turnComplete) {
    finishTurnBubbles();
    modelSpeaking = false;
    mouthLevel = "closed";
    updateCharacterImage();
  }
}

async function startMicrophone() {
  mediaStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });
  const ctx = await ensureAudioContext();
  sourceNode = ctx.createMediaStreamSource(mediaStream);
  silentGain = ctx.createGain();
  silentGain.gain.value = 0;
  processor = ctx.createScriptProcessor(4096, 1, 1);
  processor.onaudioprocess = (event) => {
    if (!active || !socket || socket.readyState !== WebSocket.OPEN) return;
    if (greetingInProgress || modelSpeaking) return;

    const input = event.inputBuffer.getChannelData(0);
    const down = downsampleTo16k(input, ctx.sampleRate);
    if (rmsOf(down) < 0.008) return;

    const pcm = floatTo16BitPCM(down);
    socket.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            data: arrayBufferToBase64(pcm),
            mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}`,
          },
        },
      }),
    );
  };
  sourceNode.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(ctx.destination);
}

async function ensureMicrophoneStarted() {
  if (micStarted || !active) return;
  micStarted = true;
  await startMicrophone();
  setStatus("マイクに話しかけてください");
}

function stopMicrophone() {
  processor?.disconnect();
  sourceNode?.disconnect();
  silentGain?.disconnect();
  processor = null;
  sourceNode = null;
  silentGain = null;
  mediaStream?.getTracks().forEach((track) => track.stop());
  mediaStream = null;
}

async function connect() {
  connectBtn.disabled = true;
  setStatus("あいさつしています…");
  greetingRequested = false;
  greetingInProgress = false;
  greetingDone = false;
  micStarted = false;
  lastCompletedBotText = "";
  // クリック直後に読まないと、ブラウザが音声を止める
  speakGreetingNow();
  try {
    await ensureAudioContext();
    const res = await fetch("/api/session");
    const session = await res.json();
    if (!res.ok) throw new Error(session.error || "セッション取得に失敗");

    const ws = new WebSocket(
      `${WS_URL}?access_token=${encodeURIComponent(session.token)}`,
    );
    socket = ws;

    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener(
        "error",
        () => reject(new Error("WebSocket 接続に失敗しました")),
        { once: true },
      );
    });

    ws.send(JSON.stringify(buildSetupMessage(session)));

    ws.addEventListener("message", async (event) => {
      try {
        const text =
          typeof event.data === "string"
            ? event.data
            : await event.data.text();
        handleServerMessage(JSON.parse(text), session);
      } catch (error) {
        console.error(error);
      }
    });

    ws.addEventListener("close", () => {
      active = false;
      modelSpeaking = false;
      greetingInProgress = false;
      micStarted = false;
      stopMicrophone();
      stopPlayback();
      connectBtn.disabled = false;
      connectBtn.classList.remove("connected");
      connectBtn.textContent = "はじめる";
      setStatus("切断しました。もう一度「はじめる」を押してください");
      socket = null;
    });

    active = true;
    connectBtn.disabled = false;
    connectBtn.classList.add("connected");
    connectBtn.textContent = "おわる";
    setStatus(
      greetingDone
        ? "マイクに話しかけてください"
        : "あいさつ中…終わったら話しかけてください",
    );
    if (greetingDone) void ensureMicrophoneStarted();
  } catch (error) {
    console.error(error);
    active = false;
    modelSpeaking = false;
    greetingInProgress = false;
    micStarted = false;
    stopMicrophone();
    stopPlayback();
    socket?.close();
    socket = null;
    connectBtn.disabled = false;
    connectBtn.classList.remove("connected");
    connectBtn.textContent = "はじめる";
    setStatus(error.message || "接続に失敗しました");
  }
}

function disconnect() {
  active = false;
  modelSpeaking = false;
  greetingInProgress = false;
  greetingDone = true;
  micStarted = false;
  if (mouthTimer) {
    window.clearInterval(mouthTimer);
    mouthTimer = null;
  }
  window.speechSynthesis?.cancel();
  stopMicrophone();
  stopPlayback();
  socket?.close();
  socket = null;
  connectBtn.classList.remove("connected");
  connectBtn.textContent = "はじめる";
  setStatus("切断しました");
}

connectBtn.addEventListener("click", () => {
  if (active) disconnect();
  else void connect();
});

setPose("wave");
