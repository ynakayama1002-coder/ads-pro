const WS_URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

const characterEl = document.getElementById("character");
const poseLabelEl = document.getElementById("poseLabel");
const connectBtn = document.getElementById("connectBtn");
const statusEl = document.getElementById("status");
const chatEl = document.getElementById("chat");

const POSES = new Set(["teach", "thumbsup", "clap"]);
const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

let socket = null;
let mediaStream = null;
let audioContext = null;
let processor = null;
let sourceNode = null;
let silentGain = null;
let nextPlayTime = 0;
let currentPose = "teach";
let mouthLevel = "closed";
let active = false;
let userBubble = null;
let botBubble = null;
let userTranscript = "";
let botTranscript = "";
let modelSpeaking = false;

function setStatus(text) {
  statusEl.textContent = text;
}

function setPose(pose) {
  if (!POSES.has(pose)) return;
  currentPose = pose;
  poseLabelEl.textContent = `pose: ${pose}`;
  updateCharacterImage();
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
  userBubble = null;
  botBubble = null;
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
  if (!audioContext) {
    audioContext = new AudioContext();
  }
  if (audioContext.state === "suspended") {
    await audioContext.resume();
  }
  return audioContext;
}

function playPcm16Base64(base64Audio) {
  if (!audioContext) return;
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
  source.onended = () => {
    if (audioContext.currentTime >= nextPlayTime - 0.05) {
      modelSpeaking = false;
      mouthLevel = "closed";
      updateCharacterImage();
    }
  };
}

function parsePoseArgs(fc) {
  let args = fc.args ?? fc.arguments ?? {};
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch {
      args = {};
    }
  }
  return args.pose;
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
              description:
                "返事の内容に合うキャラクターのポーズを選ぶ。必要なときだけ呼ぶ。",
              parameters: {
                type: "OBJECT",
                properties: {
                  pose: {
                    type: "STRING",
                    description: "teach / thumbsup / clap のいずれか",
                    enum: ["teach", "thumbsup", "clap"],
                  },
                },
                required: ["pose"],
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

async function handleToolCall(toolCall) {
  const functionResponses = [];
  for (const fc of toolCall.functionCalls || []) {
    if (fc.name === "set_pose") {
      const pose = parsePoseArgs(fc);
      if (pose) setPose(pose);
      functionResponses.push({
        id: fc.id,
        name: fc.name,
        response: { ok: true, pose: currentPose },
      });
    } else {
      functionResponses.push({
        id: fc.id,
        name: fc.name,
        response: { ok: false, error: "unknown tool" },
      });
    }
  }
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ toolResponse: { functionResponses } }));
  }
}

function handleServerMessage(message) {
  if (message.setupComplete) {
    setStatus("マイクに話しかけてください");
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
    modelSpeaking = false;
    nextPlayTime = 0;
  }

  if (sc.inputTranscription?.text) {
    const bubble = ensureUserBubble();
    userTranscript += sc.inputTranscription.text;
    bubble.textContent = userTranscript;
  }

  if (sc.outputTranscription?.text) {
    const bubble = ensureBotBubble();
    botTranscript += sc.outputTranscription.text;
    bubble.textContent = botTranscript;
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
  // ScriptProcessor はどこかへ接続しないと動かないが、
  // destination につなぐとスピーカー経由で自分の声が回り込みやすい。
  silentGain = ctx.createGain();
  silentGain.gain.value = 0;
  processor = ctx.createScriptProcessor(4096, 1, 1);
  processor.onaudioprocess = (event) => {
    if (!active || !socket || socket.readyState !== WebSocket.OPEN) return;
    // キャラが話している間は送らず、自分の再生音声で割り込みにくくする
    if (modelSpeaking) return;

    const input = event.inputBuffer.getChannelData(0);
    const down = downsampleTo16k(input, ctx.sampleRate);
    // ほぼ無音のチャンクは送らない（ノイズでの誤検出を減らす）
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
  setStatus("接続準備中…");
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
        handleServerMessage(JSON.parse(text));
      } catch (error) {
        console.error(error);
      }
    });

    ws.addEventListener("close", () => {
      active = false;
      modelSpeaking = false;
      stopMicrophone();
      connectBtn.disabled = false;
      connectBtn.classList.remove("connected");
      connectBtn.textContent = "はじめる";
      setStatus("切断しました。もう一度「はじめる」を押してください");
      socket = null;
    });

    await startMicrophone();
    active = true;
    connectBtn.disabled = false;
    connectBtn.classList.add("connected");
    connectBtn.textContent = "おわる";
    setStatus(`つながっています（${session.model}）。話しかけてください`);
  } catch (error) {
    console.error(error);
    active = false;
    modelSpeaking = false;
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
  modelSpeaking = false;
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

setPose("teach");
