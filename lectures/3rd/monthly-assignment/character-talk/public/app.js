import { takeSpeakableChunks, prepareSpeakText } from "./speech-text.js";
import { suggestPoseFromText } from "./pose.js";
import { FILLER_PHRASES, pickFillerPhrase } from "./fillers.js";
import {
  diagramAlongsideAnswer,
  needsSpokenAnswerNudge,
  spokenAnswerNudge,
} from "./reply-policy.js";

const WS_URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

const characterEl = document.getElementById("character");
const characterStageEl = document.getElementById("characterStage");
const connectBtn = document.getElementById("connectBtn");
const statusEl = document.getElementById("status");
const chatEl = document.getElementById("chat");
const diagramPanelEl = document.getElementById("diagramPanel");
const diagramHintEl = document.getElementById("diagramHint");

const POSES = new Set(["wave", "teach", "point", "thumbsup", "clap"]);
const INPUT_SAMPLE_RATE = 16000;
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
let modelTurnActive = false;
let greetingRequested = false;
let greetingInProgress = false;
let greetingDone = false;
let micStarted = false;
let lastCompletedBotText = "";
let speechBuffer = "";
let speakGeneration = 0;
let pendingSpeech = 0;
let speechQueue = Promise.resolve();
let poseSetThisTurn = false;
let fillerPlayedThisTurn = false;
let fillerTimer = null;
let lastFillerIndex = -1;
let interimUserText = "";
let voiceActive = false;
let quietMs = 0;
let activityOpen = false;
let answerSpeechStarted = false;
let diagramShownThisTurn = false;
let pendingDiagram = null;
let diagramGeneration = 0;
let lastUserQuestion = "";
let voiceNudgeSent = false;
let voiceNudgeTimer = null;
let turnAwaitingClose = false;
let waitingForSpokenAnswer = false;
let userTurnOpen = false;
const VOICE_NUDGE_WAIT_MS = 700;
let fillerToken = 0;
let pendingUserHiragana = null;
let pendingBotHiragana = null;
let micHold = false;
let micHoldTimer = null;
const FRAME_MS = 4096 / 48000 * 1000; // ScriptProcessor 想定の目安
const QUIET_END_MS = 700;
const VOICE_LEVEL = 0.004;
const fillerCache = new Map();
const activeSources = new Set();
const fillerSources = new Set();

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

async function applyHiragana(bubble, rawText) {
  if (!bubble?.isConnected) return;
  const hira = await toHiragana(rawText);
  if (bubble.isConnected) bubble.textContent = hira;
}

function queueHiraganaAfterSpeech(role, bubble, rawText) {
  if (!bubble || !String(rawText || "").trim()) return;
  const entry = { bubble, text: String(rawText) };
  if (role === "user") pendingUserHiragana = entry;
  else pendingBotHiragana = entry;
}

function flushPendingHiragana() {
  const jobs = [];
  if (pendingUserHiragana) {
    jobs.push(applyHiragana(pendingUserHiragana.bubble, pendingUserHiragana.text));
    pendingUserHiragana = null;
  }
  if (pendingBotHiragana) {
    jobs.push(applyHiragana(pendingBotHiragana.bubble, pendingBotHiragana.text));
    pendingBotHiragana = null;
  }
  if (jobs.length) void Promise.all(jobs);
}

function normalizeText(text) {
  return String(text || "")
    .replace(/\s+/g, "")
    .replace(/[、。！？!?\s「」『』・…]/g, "");
}

function setPose(pose, { animate = true } = {}) {
  if (!POSES.has(pose)) return;
  const changed = pose !== currentPose;
  currentPose = pose;
  poseSetThisTurn = true;
  characterStageEl.classList.remove("pop");
  characterStageEl.className = `stage character-stage pose-${pose}`;
  updateCharacterImage();
  if (!animate && !changed) return;
  // 同じポーズでも、もう一度選ばれたら動きを見せる
  void characterStageEl.offsetWidth;
  characterStageEl.classList.add("pop");
  window.setTimeout(() => {
    characterStageEl.classList.remove("pop");
  }, 600);
}

function ensurePoseForTurn(text) {
  if (poseSetThisTurn || greetingInProgress) return;
  setPose(suggestPoseFromText(text));
}

function frameEnergies(channel, sampleRate) {
  const size = Math.max(1, Math.floor(sampleRate * 0.05));
  const frames = [];
  for (let i = 0; i < channel.length; i += size) {
    let sum = 0;
    const end = Math.min(channel.length, i + size);
    for (let j = i; j < end; j += 1) sum += channel[j] * channel[j];
    frames.push(Math.sqrt(sum / (end - i)));
  }
  return frames;
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.floor(p * (sorted.length - 1))),
  );
  return sorted[index];
}

function mouthFromEnergy(energy, quiet, loud) {
  if (loud < 0.008) return "closed";
  if (energy >= loud) return "open";
  if (energy >= quiet) return "half";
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
  const userDone = userTranscript.trim();
  const userEl = userBubble;
  const botEl = botBubble;
  if (completed) ensurePoseForTurn(completed);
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
      pendingBotHiragana = null;
    } else {
      lastCompletedBotText = normalized;
      queueHiraganaAfterSpeech("bot", botEl, completed);
    }
  }
  if (userDone) {
    lastUserQuestion = userDone;
    queueHiraganaAfterSpeech("user", userEl, userDone);
  }
  if (completed) {
    showDiagramForAnswer({
      question: userDone || lastUserQuestion,
      answer: completed,
    });
  } else {
    pendingDiagram = null;
  }
  if (greetingInProgress) {
    greetingInProgress = false;
    void ensureMicrophoneStarted();
  }
  // 読み上げ中は漢字かな交じりのまま。ひらがな化は再生完了後。
  if (pendingSpeech === 0 && activeSources.size === 0) {
    flushPendingHiragana();
  }
  userBubble = null;
  botBubble = null;
  userTranscript = "";
  botTranscript = "";
  interimUserText = "";
  poseSetThisTurn = false;
  fillerPlayedThisTurn = false;
  answerSpeechStarted = false;
  waitingForSpokenAnswer = false;
  userTurnOpen = false;
  voiceActive = false;
  quietMs = 0;
  clearFillerTimer();
  // diagramShownThisTurn は次の beginUserTurn まで残し、描画中の図を消さない
}

function showDiagramForAnswer({ question, answer } = {}) {
  if (diagramShownThisTurn || greetingInProgress) return;
  const answerText = String(answer ?? botTranscript ?? "").trim();
  if (!answerText && !answerSpeechStarted) return;
  const questionText = String(
    question ?? userTranscript ?? lastUserQuestion ?? "",
  ).trim();
  const args =
    pendingDiagram || diagramAlongsideAnswer(questionText, answerText || "。");
  if (!args) return;
  pendingDiagram = null;
  diagramShownThisTurn = true;
  void renderDiagram(args, diagramGeneration);
}

function queueDiagram(args) {
  if (!args || greetingInProgress) return;
  pendingDiagram = {
    title: args.title,
    kind: args.kind,
    note: args.note,
    points: args.points,
  };
  if (diagramShownThisTurn) {
    // すでにフォールバック図が出ていても、ツール指定で上書きしてよい
    diagramShownThisTurn = false;
  }
  if (answerSpeechStarted || String(botTranscript || "").trim()) {
    showDiagramForAnswer();
  }
}

function clearVoiceNudgeTimer() {
  if (!voiceNudgeTimer) return;
  window.clearTimeout(voiceNudgeTimer);
  voiceNudgeTimer = null;
}

function isVoiceNudgeEcho(text) {
  const value = String(text || "");
  return value.includes("show_diagram") && value.includes("声で2文以内");
}

function beginUserTurn() {
  if (userTurnOpen) return;
  userTurnOpen = true;
  fillerPlayedThisTurn = false;
  answerSpeechStarted = false;
  clearFillerTimer();
  clearVoiceNudgeTimer();
  voiceNudgeSent = false;
  pendingDiagram = null;
  turnAwaitingClose = false;
  waitingForSpokenAnswer = false;
  lastUserQuestion = "";
  resetDiagramIdle("ずかいなし（ことばでせつめいちゅう）");
}

function sendSpokenAnswerNudge(question) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  voiceNudgeSent = true;
  waitingForSpokenAnswer = true;
  modelTurnActive = true;
  pauseListening();
  setStatus("へんじを用意中…");
  socket.send(
    JSON.stringify({
      clientContent: {
        turns: [
          {
            role: "user",
            parts: [{ text: spokenAnswerNudge(question) }],
          },
        ],
        turnComplete: true,
      },
    }),
  );
  return true;
}

function scheduleSpokenAnswerNudge() {
  if (voiceNudgeTimer || voiceNudgeSent) return;
  const snapshot = () =>
    needsSpokenAnswerNudge({
      userText: userTranscript,
      answerText: botTranscript,
      answerStarted: answerSpeechStarted || pendingSpeech > 0,
      alreadyNudged: voiceNudgeSent,
      greeting: greetingInProgress,
    });
  if (!snapshot()) return;
  const question = userTranscript.trim();
  turnAwaitingClose = true;
  waitingForSpokenAnswer = true;
  pauseListening();
  voiceNudgeTimer = window.setTimeout(() => {
    voiceNudgeTimer = null;
    if (snapshot()) {
      turnAwaitingClose = false;
      if (!sendSpokenAnswerNudge(question)) {
        waitingForSpokenAnswer = false;
        closeModelTurn();
      }
      return;
    }
    if (turnAwaitingClose) {
      turnAwaitingClose = false;
      waitingForSpokenAnswer = false;
      closeModelTurn();
    }
  }, VOICE_NUDGE_WAIT_MS);
}

function closeModelTurn() {
  const keepMicClosed = waitingForSpokenAnswer;
  finishTurnBubbles();
  modelTurnActive = false;
  if (!diagramShownThisTurn && diagramPanelEl.classList.contains("empty") && !greetingInProgress) {
    diagramHintEl.textContent = "ずかいなし（ことばでせつめいちゅう）";
  }
  if (
    pendingSpeech === 0 &&
    activeSources.size === 0 &&
    !greetingInProgress &&
    !keepMicClosed
  ) {
    resumeListening();
  }
}

function resetDiagramIdle(message = "ずかいなし（ことばでせつめいちゅう）") {
  diagramGeneration += 1;
  diagramShownThisTurn = false;
  diagramPanelEl.classList.remove("reveal");
  diagramPanelEl.classList.add("empty");
  diagramPanelEl.innerHTML = `
    <div class="diagram-placeholder">
      <span>いまはことばでせつめいちゅう</span>
      <small>空・にじ・雨・植物・太陽の話だと、ここに絵が出るよ</small>
    </div>
  `;
  diagramHintEl.textContent = message;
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
  fillerToken += 1;
  for (const source of activeSources) {
    try {
      source.stop();
    } catch {
      // already stopped
    }
  }
  activeSources.clear();
  fillerSources.clear();
  nextPlayTime = 0;
  mouthLevel = "closed";
  updateCharacterImage();
}

function playBufferWithMouth(audioBuffer, { asFiller = false } = {}) {
  return new Promise((resolve) => {
    const ctx = audioContext;
    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);
    // 相槌は本編キューと独立してすぐ鳴らす
    const startAt = asFiller
      ? ctx.currentTime + 0.02
      : Math.max(ctx.currentTime + 0.05, nextPlayTime);
    source.start(startAt);
    if (!asFiller) nextPlayTime = startAt + audioBuffer.duration;
    activeSources.add(source);
    if (asFiller) fillerSources.add(source);

    const channel = audioBuffer.getChannelData(0);
    const frames = frameEnergies(channel, audioBuffer.sampleRate);
    const quiet = percentile(frames, 0.38);
    const loud = percentile(frames, 0.72);
    let raf = 0;
    const tick = () => {
      if (!activeSources.has(source)) return;
      const elapsed = ctx.currentTime - startAt;
      if (elapsed >= 0 && frames.length) {
        const index = Math.min(frames.length - 1, Math.floor(elapsed / 0.05));
        const level = mouthFromEnergy(frames[index] || 0, quiet, loud);
        if (level !== mouthLevel) {
          mouthLevel = level;
          updateCharacterImage();
        }
      }
      if (ctx.currentTime < startAt + audioBuffer.duration) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);

    source.onended = () => {
      cancelAnimationFrame(raf);
      activeSources.delete(source);
      fillerSources.delete(source);
      if (activeSources.size === 0) {
        mouthLevel = "closed";
        updateCharacterImage();
      }
      resolve();
    };
  });
}

function cancelSpeech() {
  speakGeneration += 1;
  pendingSpeech = 0;
  speechBuffer = "";
  speechQueue = Promise.resolve();
  modelSpeaking = false;
  stopPlayback();
}

function sendActivityStart() {
  if (!socket || socket.readyState !== WebSocket.OPEN || activityOpen) return;
  activityOpen = true;
  socket.send(JSON.stringify({ realtimeInput: { activityStart: {} } }));
}

function sendActivityEnd() {
  if (!socket || socket.readyState !== WebSocket.OPEN || !activityOpen) return;
  activityOpen = false;
  socket.send(JSON.stringify({ realtimeInput: { activityEnd: {} } }));
}

/** @param {{ endUtterance?: boolean }} [opts] endUtterance=true のとき activityEnd を送る */
function pauseListening({ endUtterance = false } = {}) {
  micHold = true;
  voiceActive = false;
  quietMs = 0;
  if (endUtterance) sendActivityEnd();
  window.clearTimeout(micHoldTimer);
  // 返事の音声が始まらないまま長く閉じたときは、もう一度話せるようにする
  micHoldTimer = window.setTimeout(() => {
    if (!active || greetingInProgress) return;
    if (pendingSpeech > 0 || activeSources.size > 0) return;
    waitingForSpokenAnswer = false;
    modelTurnActive = false;
    resumeListening();
  }, 18000);
}

function resumeListening() {
  window.clearTimeout(micHoldTimer);
  micHoldTimer = null;
  if (!active || greetingInProgress) return;
  micHold = false;
  voiceActive = false;
  quietMs = 0;
  if (greetingDone) setStatus("マイクに話しかけてください");
}

function settleSpeech() {
  if (pendingSpeech === 0 && activeSources.size === 0) {
    modelSpeaking = false;
    mouthLevel = "closed";
    updateCharacterImage();
    flushPendingHiragana();
    // 読み上げが終わるまでマイクを閉じたまま → 相槌/返答中の重なりを防ぐ
    // あいさつ中は finishGreeting 側で再開する（ここでは greetingInProgress がまだ true）
    if (!modelTurnActive && !greetingInProgress && !waitingForSpokenAnswer) {
      resumeListening();
    }
  }
}

async function fetchSpeechBuffer(text) {
  const res = await fetch("/api/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    let message = "読み上げに失敗しました";
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // エラー本文が JSON でないときは定型文のまま
    }
    throw new Error(message);
  }
  const bytes = await res.arrayBuffer();
  const ctx = await ensureAudioContext();
  return ctx.decodeAudioData(bytes.slice(0));
}

async function playElevenLabs(text, generation) {
  let audioBuffer = fillerCache.get(text) || null;
  if (!audioBuffer) {
    audioBuffer = await fetchSpeechBuffer(text);
    if (generation !== speakGeneration) return;
    // 短い定型だけキャッシュ（本編の長い文は溜めない）
    if (text.length <= 20) fillerCache.set(text, audioBuffer);
  } else if (generation !== speakGeneration) {
    return;
  }
  // 本編の再生直前に相槌を止める（キューで待たせない）
  stopFillerPlayback();
  if (generation !== speakGeneration) return;
  modelSpeaking = true;
  setStatus("へんじ中…");
  await playBufferWithMouth(audioBuffer);
}

function enqueueSpeech(text) {
  const generation = speakGeneration;
  const line = prepareSpeakText(text);
  if (!line) return Promise.resolve();
  pendingSpeech += 1;
  modelSpeaking = true;
  pauseListening();
  // 前の読み上げ失敗でキューが止まらないようにする
  const job = speechQueue
    .catch(() => {})
    .then(() => {
      if (generation !== speakGeneration) return;
      return playElevenLabs(line, generation);
    })
    .catch((error) => {
      console.error(error);
      if (generation === speakGeneration) {
        setStatus(error?.message || "読み上げに失敗しました");
      }
    });
  speechQueue = job.finally(() => {
    if (generation !== speakGeneration) return;
    pendingSpeech = Math.max(0, pendingSpeech - 1);
    settleSpeech();
  });
  return job;
}

async function prefetchFillers() {
  // 一度にたくさん呼ぶと ElevenLabs が 429 になりやすいので、1つずつ用意する
  await ensureAudioContext();
  for (const text of FILLER_PHRASES) {
    if (fillerCache.has(text)) continue;
    try {
      const buffer = await fetchSpeechBuffer(text);
      fillerCache.set(text, buffer);
    } catch (error) {
      console.error("filler prefetch", text, error);
      // 残りは会話中に都度作る
      break;
    }
  }
}

function clearFillerTimer() {
  if (fillerTimer) {
    window.clearTimeout(fillerTimer);
    fillerTimer = null;
  }
}

function stopFillerPlayback() {
  fillerToken += 1;
  for (const source of [...fillerSources]) {
    try {
      source.stop();
    } catch {
      // already stopped
    }
    fillerSources.delete(source);
    activeSources.delete(source);
  }
  if (activeSources.size === 0) {
    mouthLevel = "closed";
    updateCharacterImage();
  }
}

function playFillerNow() {
  if (
    !active ||
    !greetingDone ||
    greetingInProgress ||
    fillerPlayedThisTurn ||
    modelTurnActive ||
    answerSpeechStarted
  ) {
    return;
  }
  fillerPlayedThisTurn = true;
  clearFillerTimer();
  const picked = pickFillerPhrase(FILLER_PHRASES, lastFillerIndex);
  if (!picked.text) return;
  lastFillerIndex = picked.index;
  setPose("teach", { animate: currentPose !== "teach" });
  const cached = fillerCache.get(picked.text);
  if (!cached) return; // 未キャッシュなら鳴らさず、本編を優先

  const token = fillerToken;
  void (async () => {
    try {
      if (token !== fillerToken || answerSpeechStarted || modelTurnActive) return;
      await playBufferWithMouth(cached, { asFiller: true });
    } catch (error) {
      console.error(error);
    }
  })();
}

function pushSpeechText(delta) {
  speechBuffer += delta;
  const taken = takeSpeakableChunks(speechBuffer, { flush: false });
  speechBuffer = taken.rest;
  let spoke = false;
  for (const sentence of taken.sentences) {
    answerSpeechStarted = true;
    fillerPlayedThisTurn = true;
    pauseListening();
    stopFillerPlayback();
    void enqueueSpeech(sentence);
    spoke = true;
  }
  if (spoke) showDiagramForAnswer();
}

function flushSpeechText() {
  const taken = takeSpeakableChunks(speechBuffer, { flush: true });
  speechBuffer = taken.rest;
  let spoke = false;
  for (const sentence of taken.sentences) {
    answerSpeechStarted = true;
    pauseListening();
    stopFillerPlayback();
    void enqueueSpeech(sentence);
    spoke = true;
  }
  if (spoke) showDiagramForAnswer();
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

function paintDiagramCard({ title, kind, note, points }) {
  const map = {
    sky_blue: svgSkyBlue,
    rainbow: svgRainbow,
    rain: svgRain,
    plant: svgPlant,
    sun: svgSun,
  };
  const svg = map[kind] ? map[kind]() : svgRain();
  const list = Array.isArray(points)
    ? points.filter(Boolean).slice(0, 4)
    : [];
  setPose("point", { animate: true });
  diagramPanelEl.classList.remove("empty");
  diagramPanelEl.classList.remove("reveal");
  void diagramPanelEl.offsetWidth;
  diagramPanelEl.classList.add("reveal");
  diagramPanelEl.innerHTML = `
    <div class="diagram-card">
      <p class="diagram-badge">ずかいあり</p>
      <h3>${escapeHtml(title || "ずかい")}</h3>
      ${svg}
      ${
        list.length
          ? `<ul class="diagram-bullets">${list
              .map((item) => `<li>${escapeHtml(item)}</li>`)
              .join("")}</ul>`
          : ""
      }
      ${note ? `<p class="note">${escapeHtml(note)}</p>` : ""}
    </div>
  `;
  diagramHintEl.textContent = `ずかいあり：${title || "せつめいのず"}`;
}

async function renderDiagram({ title, kind, note, points }, generation = diagramGeneration) {
  const list = Array.isArray(points)
    ? points.filter(Boolean).slice(0, 4)
    : [];
  // ひらがな変換を待たず、先に図を出す（変換待ちで図が消えるのを防ぐ）
  paintDiagramCard({
    title: title || "ずかい",
    kind,
    note: note || "",
    points: list,
  });
  diagramShownThisTurn = true;

  try {
    const [titleHira, noteHira, ...pointHira] = await Promise.all([
      toHiragana(title || "ずかい"),
      note ? toHiragana(note) : Promise.resolve(""),
      ...list.map((item) => toHiragana(item)),
    ]);
    if (generation !== diagramGeneration) return;
    paintDiagramCard({
      title: titleHira || title || "ずかい",
      kind,
      note: noteHira || note || "",
      points: pointHira.length ? pointHira : list,
    });
  } catch (error) {
    console.error(error);
  }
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
              name: "show_diagram",
              behavior: "NON_BLOCKING",
              description:
                "空・にじ・雨・植物・太陽の話では、声の答えと一緒に必ず1回呼ぶ。図は返事の代わりにしない。気持ちなど抽象的な話では呼ばない。",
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
      // 発話終了はクライアントが audioStreamEnd で伝える（自動検知と二重にしない）
      realtimeInputConfig: {
        automaticActivityDetection: {
          disabled: true,
        },
      },
    },
  };
}

function sendPcmChunk(float32Array) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  sendActivityStart();
  const pcm = floatTo16BitPCM(float32Array);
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
}

function askByText(rawText) {
  const text = String(rawText || "").trim();
  if (!text || !active || !socket || socket.readyState !== WebSocket.OPEN) return false;
  if (greetingInProgress || modelTurnActive || waitingForSpokenAnswer) return false;

  beginUserTurn();
  ensureUserBubble();
  userTranscript = text;
  lastUserQuestion = text;
  interimUserText = "";
  renderUserBubble();
  pauseListening();
  setPose("teach", { animate: currentPose !== "teach" });
  setStatus("考えています…");
  playFillerNow();
  socket.send(
    JSON.stringify({
      clientContent: {
        turns: [{ role: "user", parts: [{ text }] }],
        turnComplete: true,
      },
    }),
  );
  return true;
}

function showListeningPlaceholder() {
  if (greetingInProgress || modelTurnActive || waitingForSpokenAnswer) return;
  beginUserTurn();
  const bubble = ensureUserBubble();
  if (!userTranscript.trim() && !interimUserText.trim()) {
    bubble.textContent = "（きいています…）";
    bubble.classList.add("listening");
    setStatus("きいています…");
  }
}

function renderUserBubble() {
  if (!userBubble) return;
  const finalText = userTranscript.trim();
  const interim = interimUserText.trim();
  const raw = `${finalText}${interim}` || "（きいています…）";
  userBubble.textContent = raw;
  if (interim || !finalText) userBubble.classList.add("listening");
  else userBubble.classList.remove("listening");
}

function finishGreeting() {
  if (greetingDone) return;
  greetingDone = true;
  greetingInProgress = false;
  mouthLevel = "closed";
  updateCharacterImage();
  lastCompletedBotText = normalizeText(GREETING_FALLBACK);
  botBubble = null;
  botTranscript = "";
  // あいさつの読み上げ中に pauseListening したまま残ると、質問の音声が送れない
  if (active) {
    resumeListening();
    void ensureMicrophoneStarted();
  }
}

async function speakGreetingNow() {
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

  try {
    await enqueueSpeech(line);
  } catch (error) {
    console.error(error);
    setStatus(error.message || "あいさつの読み上げに失敗しました");
  } finally {
    finishGreeting();
  }
}

async function handleToolCall(toolCall) {
  const functionResponses = [];
  for (const fc of toolCall.functionCalls || []) {
    const args = parseArgs(fc);
    if (fc.name === "show_diagram") {
      queueDiagram(args);
      functionResponses.push({
        id: fc.id,
        name: fc.name,
        response: { ok: true, shown: true },
        scheduling: "SILENT",
      });
    } else if (fc.name === "set_pose") {
      // 旧セッション互換。ポーズはクライアント側で決める
      if (args.pose) setPose(args.pose);
      functionResponses.push({
        id: fc.id,
        name: fc.name,
        response: { ok: true, pose: currentPose },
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
    // ツール呼び出しが来た時点で本編待ちなので、相槌を先に鳴らす
    if (!greetingInProgress) playFillerNow();
  }

  if (message.error) {
    console.error("Gemini error", message.error);
    setStatus(message.error.message || "Gemini からエラーが返りました");
    return;
  }

  const sc = message.serverContent;
  if (!sc) return;

  if (sc.interimInputTranscription?.text) {
    if (isVoiceNudgeEcho(sc.interimInputTranscription.text)) {
      // 声で答え直すための内部の問いかけは、質問者の発言として出さない
    } else {
      const startingUserTurn = !userBubble;
      ensureUserBubble();
      if (startingUserTurn) beginUserTurn();
      interimUserText = sc.interimInputTranscription.text;
      renderUserBubble();
      if (!modelTurnActive && !greetingInProgress) {
        setPose("teach", { animate: currentPose !== "teach" });
        setStatus("きいています…");
      }
    }
  }

  if (sc.inputTranscription?.text) {
    if (isVoiceNudgeEcho(sc.inputTranscription.text)) {
      // 声で答え直すための内部の問いかけは、質問者の発言として出さない
    } else {
      const startingUserTurn = !userBubble;
      ensureUserBubble();
      if (startingUserTurn) beginUserTurn();
      userTranscript += sc.inputTranscription.text;
      lastUserQuestion = userTranscript.trim();
      interimUserText = "";
      renderUserBubble();
      if (!modelTurnActive && !greetingInProgress) {
        // 考え中〜返答中はマイク送信を止め、相槌や環境音の重なりを防ぐ
        pauseListening();
        setPose("teach", { animate: currentPose !== "teach" });
        setStatus("考えています…");
        playFillerNow();
      }
    }
  }

  if (sc.outputTranscription?.text) {
    const incoming = sc.outputTranscription.text;
    const maybeFull = `${botTranscript}${incoming}`;
    const normalizedIncoming = normalizeText(maybeFull);

    // ツール後などに同じ答えがもう一度始まったら、二回目の吹き出しを作らない
    // ただし起動あいさつ中は抑制しない
    const duplicate =
      !greetingInProgress &&
      !botBubble &&
      lastCompletedBotText &&
      (normalizedIncoming === lastCompletedBotText ||
        normalizedIncoming.startsWith(lastCompletedBotText) ||
        lastCompletedBotText.startsWith(normalizedIncoming));

    if (duplicate) {
      speechBuffer = "";
    } else {
      clearFillerTimer();
      fillerPlayedThisTurn = true;
      if (!modelTurnActive) {
        poseSetThisTurn = false;
        pauseListening();
        stopFillerPlayback();
        setStatus("へんじを用意中…");
      }
      modelTurnActive = true;
      const bubble = ensureBotBubble();
      botTranscript += incoming;
      // 読み上げ中は原文のまま表示（ひらがな化は再生完了後）
      bubble.textContent = botTranscript;
      ensurePoseForTurn(botTranscript);
      pushSpeechText(incoming);
      if (answerSpeechStarted || botTranscript.trim()) {
        clearVoiceNudgeTimer();
        waitingForSpokenAnswer = false;
        if (turnAwaitingClose && !sc.turnComplete) {
          flushSpeechText();
          turnAwaitingClose = false;
          closeModelTurn();
        }
      }
    }
  }

  // Gemini Live の音声データは捨てる。文字だけを ElevenLabs で読む。
  if (sc.interrupted && !greetingInProgress) {
    const speaking = answerSpeechStarted || pendingSpeech > 0 || activeSources.size > 0;
    if (speaking) {
      // 読み上げ中／用意中の interrupted では、音声の返事を消さない
    } else if (micHold && userTranscript.trim()) {
      // 話し終わり通知の直後。質問は残し、返事待ちを続ける
      pendingDiagram = null;
      speechBuffer = "";
    } else {
      clearFillerTimer();
      clearVoiceNudgeTimer();
      turnAwaitingClose = false;
      waitingForSpokenAnswer = false;
      pendingDiagram = null;
      cancelSpeech();
      modelTurnActive = false;
      resumeListening();
    }
  } else if (sc.generationComplete || sc.turnComplete) {
    flushSpeechText();
  }

  if (sc.turnComplete) {
    const needsNudge = needsSpokenAnswerNudge({
      userText: userTranscript,
      answerText: botTranscript,
      answerStarted: answerSpeechStarted || pendingSpeech > 0,
      alreadyNudged: voiceNudgeSent,
      greeting: greetingInProgress,
    });
    if (needsNudge) {
      scheduleSpokenAnswerNudge();
      modelTurnActive = false;
      return;
    }
    clearVoiceNudgeTimer();
    turnAwaitingClose = false;
    closeModelTurn();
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
    if (greetingInProgress || modelTurnActive || micHold) return;

    const input = event.inputBuffer.getChannelData(0);
    const down = downsampleTo16k(input, ctx.sampleRate);
    const level = rmsOf(down);
    const frameMs = (down.length / INPUT_SAMPLE_RATE) * 1000 || FRAME_MS;

    if (level >= VOICE_LEVEL) {
      if (!voiceActive) {
        voiceActive = true;
        showListeningPlaceholder();
        setStatus("きいています…");
      }
      quietMs = 0;
      sendPcmChunk(down);
      return;
    }

    // 無音が続いたら activityEnd で話し終わりを伝え、質問を確定させる
    if (voiceActive) {
      quietMs += frameMs;
      sendPcmChunk(down);
      if (quietMs >= QUIET_END_MS) {
        voiceActive = false;
        quietMs = 0;
        pauseListening({ endUtterance: true });
        setStatus("考えています…");
      }
    }
  };
  sourceNode.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(ctx.destination);
}

function micErrorMessage(error) {
  const name = String(error?.name || "");
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "マイクが見つかりません。この環境にはマイクが無いことがあります。Mac のブラウザで試してください。";
  }
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "マイクが許可されていません。ブラウザのサイト設定でマイクを許可してください。";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "マイクを開けませんでした。ほかのアプリが使っていないか確認してください。";
  }
  return error?.message || "マイクの開始に失敗しました。";
}

async function ensureMicrophoneStarted() {
  if (micStarted || !active) return;
  micStarted = true;
  try {
    await startMicrophone();
    setStatus("マイクに話しかけてください");
  } catch (error) {
    console.error(error);
    micStarted = false;
    stopMicrophone();
    setStatus(micErrorMessage(error));
  }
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
  setStatus("準備しています…");
  greetingRequested = false;
  greetingInProgress = false;
  greetingDone = false;
  micStarted = false;
  micHold = false;
  activityOpen = false;
  waitingForSpokenAnswer = false;
  turnAwaitingClose = false;
  userTurnOpen = false;
  voiceNudgeSent = false;
  pendingDiagram = null;
  lastCompletedBotText = "";
  speechBuffer = "";
  clearVoiceNudgeTimer();
  window.clearTimeout(micHoldTimer);
  micHoldTimer = null;
  try {
    await ensureAudioContext();
    const healthRes = await fetch("/api/health");
    const health = await healthRes.json();
    const missing = [];
    if (!health.hasGeminiKey) missing.push("GEMINI_API_KEY");
    if (!health.hasElevenLabsKey) missing.push("ELEVENLABS_API_KEY");
    if (!health.hasVoiceId) missing.push("ELEVENLABS_VOICE_ID");
    if (missing.length) {
      throw new Error(
        `設定に ${missing.join(" と ")} を入れて、起動し直してください。手元は .env.local、Vercel は Environment Variables です。`,
      );
    }
    setStatus("あいさつしています…");
    void prefetchFillers();
    void speakGreetingNow();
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
      const wasActive = active;
      active = false;
      greetingDone = true;
      greetingInProgress = false;
      modelTurnActive = false;
      micStarted = false;
      clearFillerTimer();
      cancelSpeech();
      stopMicrophone();
      connectBtn.disabled = false;
      connectBtn.classList.remove("connected");
      connectBtn.textContent = "はじめる";
      if (wasActive) {
        setStatus("切断しました。もう一度「はじめる」を押してください");
      }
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
    greetingDone = true;
    greetingInProgress = false;
    modelTurnActive = false;
    micStarted = false;
    cancelSpeech();
    stopMicrophone();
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
  micHold = false;
  waitingForSpokenAnswer = false;
  turnAwaitingClose = false;
  userTurnOpen = false;
  window.clearTimeout(micHoldTimer);
  micHoldTimer = null;
  clearVoiceNudgeTimer();
  modelTurnActive = false;
  greetingInProgress = false;
  greetingDone = true;
  micStarted = false;
  clearFillerTimer();
  cancelSpeech();
  stopMicrophone();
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

const textAskForm = document.getElementById("textAskForm");
const textAskInput = document.getElementById("textAskInput");
textAskForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const value = textAskInput?.value || "";
  if (!askByText(value)) {
    setStatus(
      active
        ? "いまは質問を受け付けていません。返事が終わってから送ってね"
        : "先に「はじめる」を押してください",
    );
    return;
  }
  if (textAskInput) textAskInput.value = "";
});

setPose("wave");
