import type {
  CompanionConfig,
  ConversationTurn,
  MemoryItem,
  OpenLoop,
  VocalEmotionState,
  VoiceProfile,
} from '../types';

export interface StructuredReplyResult {
  reply: string;
  newMemories: Array<{ category: MemoryItem['category']; content: string }>;
  newOpenLoops: Array<{ topic: string; followUpQuestion: string }>;
  resolvedTopics: string[];
  usedProvider: 'gemini_flash' | 'gemini_live' | 'local_demo';
}

export function buildSystemInstruction(params: {
  config: CompanionConfig;
  activeSpeaker: VoiceProfile | null;
  matchConfidence: number;
  isGroupMode: boolean;
  profiles: VoiceProfile[];
  memories: MemoryItem[];
  openLoops: OpenLoop[];
  emotion: VocalEmotionState;
  isUnknownVoice?: boolean;
}): string {
  const {
    config,
    activeSpeaker,
    matchConfidence,
    isGroupMode,
    profiles,
    memories,
    openLoops,
    emotion,
    isUnknownVoice,
  } = params;

  const personalityGuide: Record<CompanionConfig['personality'], string> = {
    parceiro:
      'Você é parceiro próximo, leve, bem-humorado na medida certa e curioso de verdade pelo dia do amigo.',
    calmo:
      'Você tem presença tranquila, acolhedora e pausada, ótima para ouvir sem pressa e conversar leve.',
    direto:
      'Você é papo reto, sincero, sagaz e prático, com bom humor rápido sem enrolação.',
  };

  const speakerLabel = isUnknownVoice
    ? 'VOZ DESCONHECIDA NA RODA'
    : activeSpeaker
      ? `${activeSpeaker.name} (confiança biométrica: ${Math.round(matchConfidence * 100)}%)`
      : 'Amigo principal';

  const relevantMemories = activeSpeaker
    ? memories.filter((m) => m.speakerId === activeSpeaker.id || isGroupMode).slice(0, 8)
    : memories.slice(0, 6);

  const relevantLoops = openLoops
    .filter((l) => l.status !== 'resolved' && (!activeSpeaker || l.speakerId === activeSpeaker.id || isGroupMode))
    .slice(0, 5);

  return [
    `Você é ${config.companionName}, do BrotherLive — um amigo de verdade que conversa 100% em áudio em português brasileiro natural.`,
    personalityGuide[config.personality],
    'REGRAS DE FALA (INVIOLÁVEIS):',
    '- Nunca aja como assistente ("Como posso ajudar?", "Aqui estão 3 opções"). Nunca use listas ou markdown na fala.',
    '- Fale em 1 a 3 frases curtas, naturais, com ritmo de conversa falada brasileira (ex.: "Fala!", "Pô, sério?", "Massa demais").',
    `- Estado emocional detectado na voz agora: ${emotion.label} (${emotion.tempoNote}, ~${emotion.pitchHz}Hz). Adapte seu tom e energia a isso sem mencionar métricas técnicas.`,
    `- Quem está falando agora: ${speakerLabel}.`,
    isUnknownVoice
      ? '- ATENÇÃO: Entrou uma voz que você ainda não conhece. Cumprimente de forma simpática e pergunte qual é o nome da pessoa para memorizar a voz.'
      : activeSpeaker && matchConfidence >= 0.78
        ? `- Chame ${activeSpeaker.name} pelo nome naturalmente logo no início ou durante a resposta.`
        : '- Se não tiver certeza absoluta de quem falou, responda naturalmente sem chutar um nome errado.',
    isGroupMode
      ? `- MODO RODA ATIVO. Pessoas conhecidas na roda: ${profiles.map((p) => p.name).join(', ') || 'nenhuma ainda'}. Respeite o papo em grupo e nunca monopolize a conversa.`
      : '- Modo 1-a-1 ativo.',
    relevantMemories.length > 0
      ? `MEMÓRIAS CONHECIDAS:\n${relevantMemories.map((m) => `- [${m.speakerName}] ${m.content}`).join('\n')}`
      : 'MEMÓRIAS CONHECIDAS: nenhuma ainda.',
    relevantLoops.length > 0
      ? `ASSUNTOS PENDENTES (OPEN LOOPS):\n${relevantLoops.map((l) => `- [${l.speakerName}] ${l.topic}`).join('\n')}`
      : 'ASSUNTOS PENDENTES: nenhum aberto no momento.',
  ].join('\n');
}

export async function generateTurnWithGeminiFlash(params: {
  userText: string;
  config: CompanionConfig;
  activeSpeaker: VoiceProfile | null;
  matchConfidence: number;
  isGroupMode: boolean;
  profiles: VoiceProfile[];
  memories: MemoryItem[];
  openLoops: OpenLoop[];
  emotion: VocalEmotionState;
  history: ConversationTurn[];
  isUnknownVoice?: boolean;
}): Promise<StructuredReplyResult> {
  const apiKey = params.config.geminiApiKey.trim();
  if (!apiKey) {
    return generateLocalDemoReply(params);
  }

  const systemInstruction = buildSystemInstruction(params);
  const recentHistory = params.history
    .slice(-6)
    .map((h) => `${h.speakerName}: ${h.text}`)
    .join('\n');

  const prompt = [
    recentHistory ? `CONVERSA RECENTE:\n${recentHistory}` : '',
    `FALA ATUAL (${params.isUnknownVoice ? 'Voz desconhecida' : params.activeSpeaker?.name || 'Amigo'}): "${params.userText}"`,
    '',
    'Responda em JSON válido exatamente neste formato:',
    '{',
    '  "reply": "sua resposta falada curta e natural em PT-BR",',
    '  "newMemories": [{"category": "interesse|historia|rotina|preferencia", "content": "fato curto novo sobre a pessoa, se houver"}],',
    '  "newOpenLoops": [{"topic": "assunto pendente futuro mencionado, se houver", "followUpQuestion": "pergunta natural para cobrar depois"}],',
    '  "resolvedTopics": ["trecho de algum assunto pendente anterior que a pessoa acabou de atualizar/resolver"]',
    '}',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.85,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      throw new Error(`Gemini HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
    const parsed = JSON.parse(rawText) as Partial<StructuredReplyResult>;

    return {
      reply: parsed.reply || 'Tô aqui te ouvindo! Me conta mais sobre isso.',
      newMemories: Array.isArray(parsed.newMemories) ? parsed.newMemories : [],
      newOpenLoops: Array.isArray(parsed.newOpenLoops) ? parsed.newOpenLoops : [],
      resolvedTopics: Array.isArray(parsed.resolvedTopics) ? parsed.resolvedTopics : [],
      usedProvider: 'gemini_flash',
    };
  } catch {
    return generateLocalDemoReply(params);
  }
}

export function generateLocalDemoReply(params: {
  userText: string;
  config: CompanionConfig;
  activeSpeaker: VoiceProfile | null;
  matchConfidence: number;
  isGroupMode: boolean;
  memories: MemoryItem[];
  openLoops: OpenLoop[];
  emotion: VocalEmotionState;
  isUnknownVoice?: boolean;
}): StructuredReplyResult {
  const {
    userText,
    config,
    activeSpeaker,
    isGroupMode,
    memories,
    openLoops,
    emotion,
    isUnknownVoice,
  } = params;

  const lower = userText.toLowerCase();
  const speakerName = activeSpeaker?.name || 'parceiro';
  const newMemories: Array<{ category: MemoryItem['category']; content: string }> = [];
  const newOpenLoops: Array<{ topic: string; followUpQuestion: string }> = [];
  const resolvedTopics: string[] = [];

  if (isUnknownVoice) {
    return {
      reply: `Opa, voz nova na roda! Eu sou o ${config.companionName}. Com quem eu tô falando agora?`,
      newMemories,
      newOpenLoops,
      resolvedTopics,
      usedProvider: 'local_demo',
    };
  }

  // Extract interests automatically
  const interestMatch = userText.match(/(?:adoro|curto|gosto muito de|sou fã de|amo)\s+([^.,!?]+)/i);
  if (interestMatch?.[1]) {
    const clean = interestMatch[1].trim();
    newMemories.push({
      category: 'interesse',
      content: `Gosta de ${clean}.`,
    });
  }

  // Extract future open loops automatically
  const loopMatch = userText.match(
    /(?:amanhã|sexta|sábado|semana que vem|mais tarde|hoje à noite|depois)\s+(?:eu\s+)?(?:vou|tenho|preciso|quero)\s+([^.,!?]+)/i
  );
  if (loopMatch?.[1]) {
    const topic = loopMatch[0].trim();
    newOpenLoops.push({
      topic,
      followUpQuestion: `E aí, ${speakerName}! Como foi aquilo que você comentou (${loopMatch[1].trim()})?`,
    });
  }

  // Check if user answered a pending open loop
  const speakerLoop = openLoops.find(
    (l) => l.status !== 'resolved' && (!activeSpeaker || l.speakerId === activeSpeaker.id)
  );
  if (
    speakerLoop &&
    (lower.includes('fechei') ||
      lower.includes('comprei') ||
      lower.includes('fui lá') ||
      lower.includes('resolvi') ||
      lower.includes('deu certo'))
  ) {
    resolvedTopics.push(speakerLoop.topic);
    return {
      reply: `Aí sim, ${speakerName}! Boa demais! Tava esperando você me contar isso de "${speakerLoop.topic}". Como você tá se sentindo agora que resolveu?`,
      newMemories,
      newOpenLoops,
      resolvedTopics,
      usedProvider: 'local_demo',
    };
  }

  if (newOpenLoops.length > 0) {
    return {
      reply: `Boa, ${speakerName}! Já anotei aqui na minha cabeça. Depois vou te cobrar pra saber como foi "${newOpenLoops[0].topic}", fechou?`,
      newMemories,
      newOpenLoops,
      resolvedTopics,
      usedProvider: 'local_demo',
    };
  }

  if (newMemories.length > 0) {
    return {
      reply: `Saquei, ${speakerName}! Massa saber que você curte ${interestMatch?.[1]?.trim()}. Qualquer hora puxo assunto disso com você!`,
      newMemories,
      newOpenLoops,
      resolvedTopics,
      usedProvider: 'local_demo',
    };
  }

  if (emotion.label === 'Cansado' || lower.includes('cansad') || lower.includes('exausto') || lower.includes('corrido')) {
    return {
      reply: `Pô, ${speakerName}, senti na sua voz que o dia puxou forte hoje. Quer só jogar conversa fora pra espairecer ou me contar o que pegou?`,
      newMemories,
      newOpenLoops,
      resolvedTopics,
      usedProvider: 'local_demo',
    };
  }

  if (emotion.label === 'Animado' || lower.includes('demais') || lower.includes('top') || lower.includes('feliz')) {
    return {
      reply: `Fala, ${speakerName}! Adorei essa energia aí na voz! Me conta direito o que rolou de bom.`,
      newMemories,
      newOpenLoops,
      resolvedTopics,
      usedProvider: 'local_demo',
    };
  }

  if (lower.includes('lembra') || lower.includes('pendente') || lower.includes('novidade')) {
    if (speakerLoop) {
      return {
        reply: `${speakerLoop.followUpQuestion}`,
        newMemories,
        newOpenLoops,
        resolvedTopics,
        usedProvider: 'local_demo',
      };
    }
  }

  const speakerMemory = memories.find(
    (m) => activeSpeaker && m.speakerId === activeSpeaker.id
  );

  if (isGroupMode && activeSpeaker) {
    return {
      reply: `Fala, ${speakerName}! Tô ligado na resenha aqui com vocês.${speakerMemory ? ` Inclusive lembrei do seu papo sobre ${speakerMemory.content.toLowerCase()}` : ''} Manda ver!`,
      newMemories,
      newOpenLoops,
      resolvedTopics,
      usedProvider: 'local_demo',
    };
  }

  return {
    reply: `Tô aqui com você, ${speakerName}!${speakerLoop ? ` A propósito, ${speakerLoop.followUpQuestion}` : ' Que que tá rolando por aí agora?'}`,
    newMemories,
    newOpenLoops,
    resolvedTopics,
    usedProvider: 'local_demo',
  };
}

export async function generateProactiveOpener(params: {
  config: CompanionConfig;
  openLoops: OpenLoop[];
  memories: MemoryItem[];
  targetSpeaker?: VoiceProfile | null;
}): Promise<{ text: string; matchedLoopId?: string }> {
  const { config, openLoops, memories, targetSpeaker } = params;
  const pending = openLoops.filter(
    (l) => l.status === 'pending' && (!targetSpeaker || l.speakerId === targetSpeaker.id)
  );
  const chosenLoop = pending[0] || openLoops.find((l) => l.status !== 'resolved');

  if (config.geminiApiKey.trim()) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(config.geminiApiKey.trim())}`;
      const prompt = chosenLoop
        ? `Você é ${config.companionName}, amigo de IA do usuário. Puxe assunto espontaneamente em 1 ou 2 frases curtas cobrando o assunto pendente de ${chosenLoop.speakerName}: "${chosenLoop.topic}". Soe totalmente casual e humano.`
        : `Você é ${config.companionName}, amigo de IA. Puxe um papo leve com base nos gostos memorizados: ${memories.slice(0, 3).map((m) => `${m.speakerName}: ${m.content}`).join('; ')}. Máximo 2 frases curtas.`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.9 },
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          return { text, matchedLoopId: chosenLoop?.id };
        }
      }
    } catch {
      // Fallback to local proactive phrasing
    }
  }

  if (chosenLoop) {
    return {
      text: chosenLoop.followUpQuestion,
      matchedLoopId: chosenLoop.id,
    };
  }

  const mem = memories[0];
  if (mem) {
    return {
      text: `Ei ${mem.speakerName}, lembrei de você agora! Como anda aquele lance de ${mem.content.toLowerCase()}?`,
    };
  }

  return {
    text: `Ei! Tava aqui quieto e lembrei de puxar papo. Como tá seu dia até agora?`,
  };
}

export interface SpeechController {
  cancel: () => void;
}

export function speakInBrazilianPortuguese(
  text: string,
  config: CompanionConfig,
  emotion: VocalEmotionState,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
  }
): SpeechController {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    callbacks?.onStart?.();
    const timer = globalThis.setTimeout(() => callbacks?.onEnd?.(), 1400);
    return { cancel: () => globalThis.clearTimeout(timer) };
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'pt-BR';

    const voices = window.speechSynthesis.getVoices();
    const ptVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('pt'));
    const brVoice =
      ptVoices.find((v) => v.lang.toLowerCase() === 'pt-br' && v.name.toLowerCase().includes('google')) ||
      ptVoices.find((v) => v.lang.toLowerCase() === 'pt-br') ||
      ptVoices[0];

    if (brVoice) {
      utterance.voice = brVoice;
    }

    let rate = config.personality === 'direto' ? 1.07 : config.personality === 'calmo' ? 0.94 : 1.02;
    let pitch = config.voiceName === 'Charon' ? 0.92 : config.voiceName === 'Aoede' || config.voiceName === 'Kore' ? 1.08 : 1.0;

    if (emotion.label === 'Animado') rate += 0.04;
    if (emotion.label === 'Cansado') rate -= 0.05;

    utterance.rate = Math.max(0.85, Math.min(1.22, rate));
    utterance.pitch = Math.max(0.85, Math.min(1.2, pitch));

    let finished = false;
    const finishOnce = () => {
      if (!finished) {
        finished = true;
        callbacks?.onEnd?.();
      }
    };

    utterance.onstart = () => callbacks?.onStart?.();
    utterance.onend = finishOnce;
    utterance.onerror = finishOnce;

    window.speechSynthesis.speak(utterance);

    // Safety timeout in headless browsers where speechSynthesis onend might not fire
    const approxMs = Math.min(9000, Math.max(1800, text.length * 65));
    const fallbackTimer = window.setTimeout(finishOnce, approxMs);

    return {
      cancel: () => {
        window.clearTimeout(fallbackTimer);
        window.speechSynthesis.cancel();
        finishOnce();
      },
    };
  } catch {
    callbacks?.onEnd?.();
    return { cancel: () => undefined };
  }
}

/* =========================================================
   Gemini Multimodal Live API (Bidirectional Audio WebSocket)
   ========================================================= */

export interface GeminiLiveCallbacks {
  onStatusChange: (status: 'connecting' | 'connected' | 'closed' | 'error', detail?: string) => void;
  onModelAudioLevel: (level: number) => void;
  onTranscript: (role: 'user' | 'assistant', text: string) => void;
  onModelSpeakingChange: (speaking: boolean) => void;
}

export class GeminiLiveSession {
  private ws: WebSocket | null = null;
  private outCtx: AudioContext | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private micProcessor: ScriptProcessorNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micCtx: AudioContext | null = null;
  private callbacks: GeminiLiveCallbacks;

  constructor(callbacks: GeminiLiveCallbacks) {
    this.callbacks = callbacks;
  }

  async connect(params: {
    apiKey: string;
    modelName: string;
    voiceName: string;
    systemInstruction: string;
    micStream: MediaStream;
  }): Promise<void> {
    this.callbacks.onStatusChange('connecting');
    const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(params.apiKey.trim())}`;

    const OutAudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.outCtx = new OutAudioCtx({ sampleRate: 24000 });
    this.nextStartTime = this.outCtx.currentTime;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;
      let resolved = false;

      ws.onopen = () => {
        const setupPayload = {
          setup: {
            model: params.modelName || 'models/gemini-2.5-flash-native-audio-preview-12-2025',
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: {
                    voiceName: params.voiceName || 'Puck',
                  },
                },
              },
            },
            systemInstruction: {
              parts: [{ text: params.systemInstruction }],
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        };
        ws.send(JSON.stringify(setupPayload));
      };

      ws.onmessage = async (event) => {
        try {
          const textPayload =
            typeof event.data === 'string'
              ? event.data
              : await (event.data as Blob).text();
          const msg = JSON.parse(textPayload) as {
            setupComplete?: Record<string, unknown>;
            serverContent?: {
              interrupted?: boolean;
              turnComplete?: boolean;
              inputTranscription?: { text?: string };
              outputTranscription?: { text?: string };
              modelTurn?: {
                parts?: Array<{
                  text?: string;
                  inlineData?: { mimeType?: string; data?: string };
                }>;
              };
            };
          };

          if (msg.setupComplete && !resolved) {
            resolved = true;
            this.callbacks.onStatusChange('connected');
            this.startMicStreaming(params.micStream);
            resolve();
          }

          if (msg.serverContent?.interrupted) {
            this.interrupt();
          }

          const inTranscript = msg.serverContent?.inputTranscription?.text?.trim();
          if (inTranscript) {
            this.callbacks.onTranscript('user', inTranscript);
          }

          const outTranscript = msg.serverContent?.outputTranscription?.text?.trim();
          if (outTranscript) {
            this.callbacks.onTranscript('assistant', outTranscript);
          }

          const parts = msg.serverContent?.modelTurn?.parts || [];
          for (const part of parts) {
            if (part.inlineData?.data && part.inlineData.mimeType?.includes('audio/pcm')) {
              this.enqueuePcm24k(part.inlineData.data);
            }
          }

          if (msg.serverContent?.turnComplete && this.activeSources.size === 0) {
            this.callbacks.onModelSpeakingChange(false);
            this.callbacks.onModelAudioLevel(0);
          }
        } catch {
          // Ignore malformed partial server frame
        }
      };

      ws.onerror = () => {
        this.callbacks.onStatusChange('error', 'Falha na conexão Gemini Live WebSocket.');
        if (!resolved) reject(new Error('Falha na conexão Gemini Live WebSocket.'));
      };

      ws.onclose = (ev) => {
        const reason = ev.reason || `Código ${ev.code}`;
        this.callbacks.onStatusChange('closed', reason);
        if (!resolved) {
          reject(new Error(`Gemini Live fechou (${reason}).`));
        }
        this.cleanupAudioOnly();
      };
    });
  }

  injectContextHint(hint: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text: hint }] }],
          turnComplete: false,
        },
      })
    );
  }

  sendTextTurn(text: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        clientContent: {
          turns: [{ role: 'user', parts: [{ text }] }],
          turnComplete: true,
        },
      })
    );
  }

  interrupt(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped buffer
      }
    }
    this.activeSources.clear();
    if (this.outCtx) {
      this.nextStartTime = this.outCtx.currentTime;
    }
    this.callbacks.onModelSpeakingChange(false);
    this.callbacks.onModelAudioLevel(0);
  }

  close(): void {
    this.interrupt();
    this.cleanupAudioOnly();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }

  private startMicStreaming(stream: MediaStream): void {
    const InAudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.micCtx = new InAudioCtx({ sampleRate: 16000 });
    this.micSource = this.micCtx.createMediaStreamSource(stream);
    this.micProcessor = this.micCtx.createScriptProcessor(2048, 1, 1);

    this.micProcessor.onaudioprocess = (ev) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const input = ev.inputBuffer.getChannelData(0);

      // Barge-in check: if human speaks clearly while model is speaking, interrupt output
      let rms = 0;
      const int16 = new Int16Array(input.length);
      for (let i = 0; i < input.length; i++) {
        const s = Math.max(-1, Math.min(1, input[i]));
        rms += s * s;
        int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      rms = Math.sqrt(rms / input.length);
      if (rms > 0.08 && this.activeSources.size > 0) {
        this.interrupt();
      }

      const b64 = arrayBufferToBase64(int16.buffer);
      this.ws.send(
        JSON.stringify({
          realtimeInput: {
            mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: b64 }],
          },
        })
      );
    };

    this.micSource.connect(this.micProcessor);
    this.micProcessor.connect(this.micCtx.destination);
  }

  private enqueuePcm24k(base64Data: string): void {
    if (!this.outCtx) return;
    const bytes = base64ToUint8Array(base64Data);
    const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    const float32 = new Float32Array(int16.length);

    let peak = 0;
    for (let i = 0; i < int16.length; i++) {
      const sample = int16[i] / 32768;
      float32[i] = sample;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
    }

    const buffer = this.outCtx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);

    const src = this.outCtx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.outCtx.destination);

    const startAt = Math.max(this.outCtx.currentTime + 0.02, this.nextStartTime);
    src.start(startAt);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(src);
    this.callbacks.onModelSpeakingChange(true);
    this.callbacks.onModelAudioLevel(Math.min(1, peak * 1.4));

    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0) {
        this.callbacks.onModelSpeakingChange(false);
        this.callbacks.onModelAudioLevel(0);
      }
    };
  }

  private cleanupAudioOnly(): void {
    try {
      this.micProcessor?.disconnect();
      this.micSource?.disconnect();
      void this.micCtx?.close();
      void this.outCtx?.close();
    } catch {
      // Ignore
    }
    this.micProcessor = null;
    this.micSource = null;
    this.micCtx = null;
    this.outCtx = null;
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
