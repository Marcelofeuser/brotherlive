import type {
  CompanionConfig,
  ConversationTurn,
  MemoryItem,
  OpenLoop,
  VoiceProfile,
  WaitlistEntry,
} from '../types';

const KEYS = {
  config: 'brotherlive_v1_config',
  voices: 'brotherlive_v1_voices',
  memories: 'brotherlive_v1_memories',
  openLoops: 'brotherlive_v1_open_loops',
  history: 'brotherlive_v1_history',
  waitlist: 'brotherlive_v1_waitlist',
} as const;

export const DEFAULT_CONFIG: CompanionConfig = {
  companionName: 'Brother',
  wakePhrase: 'Ei, Brother',
  voiceName: 'Puck',
  personality: 'parceiro',
  proactivityLevel: 'normal',
  quietStart: '22:30',
  quietEnd: '08:30',
  geminiApiKey: '',
  engineMode: 'auto',
  liveModelName: 'models/gemini-2.5-flash-native-audio-preview-12-2025',
};

function makeSeedEmbedding(seedOffset: number): number[] {
  const vec = Array.from({ length: 32 }, (_, idx) => {
    const angle = (idx + 1) * (seedOffset * 0.73 + 0.41);
    return Math.abs(Math.sin(angle)) + 0.12;
  });
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
}

const nowIso = () => new Date().toISOString();

export const SEED_VOICE_PROFILES: VoiceProfile[] = [
  {
    id: 'voice-marcelo',
    name: 'Marcelo',
    relationship: 'Dono da conta',
    isOwner: true,
    consentGranted: true,
    embedding: makeSeedEmbedding(1.2),
    sampleCount: 4,
    isDemoSeed: true,
    lastSeenAt: nowIso(),
  },
  {
    id: 'voice-lucas',
    name: 'Lucas',
    relationship: 'Amigo da roda',
    isOwner: false,
    consentGranted: true,
    embedding: makeSeedEmbedding(3.7),
    sampleCount: 3,
    isDemoSeed: true,
    lastSeenAt: nowIso(),
  },
  {
    id: 'voice-mariana',
    name: 'Mariana',
    relationship: 'Amiga da roda',
    isOwner: false,
    consentGranted: true,
    embedding: makeSeedEmbedding(6.4),
    sampleCount: 2,
    isDemoSeed: true,
    lastSeenAt: nowIso(),
  },
];

export const SEED_MEMORIES: MemoryItem[] = [
  {
    id: 'mem-1',
    speakerId: 'voice-marcelo',
    speakerName: 'Marcelo',
    category: 'interesse',
    content: 'Curte café coado de manhã, projetos de tecnologia e IA em voz.',
    createdAt: nowIso(),
  },
  {
    id: 'mem-2',
    speakerId: 'voice-lucas',
    speakerName: 'Lucas',
    category: 'interesse',
    content: 'Trabalha com design de produto e é fã de futebol e churrasco no fim de semana.',
    createdAt: nowIso(),
  },
  {
    id: 'mem-3',
    speakerId: 'voice-mariana',
    speakerName: 'Mariana',
    category: 'historia',
    content: 'Adora cinema indie e voltou recentemente de uma viagem para o litoral.',
    createdAt: nowIso(),
  },
];

export const SEED_OPEN_LOOPS: OpenLoop[] = [
  {
    id: 'loop-1',
    speakerId: 'voice-marcelo',
    speakerName: 'Marcelo',
    topic: 'Lançamento do BrotherLive em brotherlive.app',
    followUpQuestion: 'E aí, Marcelo! Como tá andando o lançamento do BrotherLive hoje?',
    status: 'pending',
    createdAt: nowIso(),
  },
  {
    id: 'loop-2',
    speakerId: 'voice-lucas',
    speakerName: 'Lucas',
    topic: 'Visita para olhar o carro seminovo na sexta',
    followUpQuestion: 'Fala, Lucas! Você chegou a ir ver aquele carro seminovo que comentou semana passada?',
    status: 'pending',
    createdAt: nowIso(),
  },
  {
    id: 'loop-3',
    speakerId: 'voice-mariana',
    speakerName: 'Mariana',
    topic: 'Nome do filme que ficou de indicar pra galera',
    followUpQuestion: 'Mariana, lembrei agora: qual era mesmo o nome daquele filme que você ia indicar pra gente?',
    status: 'pending',
    createdAt: nowIso(),
  },
];

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors in restricted browsing contexts
  }
}

export function loadConfig(): CompanionConfig {
  const saved = readJson<Partial<CompanionConfig>>(KEYS.config, {});
  return { ...DEFAULT_CONFIG, ...saved };
}

export function saveConfig(config: CompanionConfig): void {
  writeJson(KEYS.config, config);
}

export function loadVoiceProfiles(): VoiceProfile[] {
  const stored = readJson<VoiceProfile[] | null>(KEYS.voices, null);
  if (stored === null) {
    writeJson(KEYS.voices, SEED_VOICE_PROFILES);
    return SEED_VOICE_PROFILES;
  }
  return stored;
}

export function saveVoiceProfiles(profiles: VoiceProfile[]): void {
  writeJson(KEYS.voices, profiles);
}

export function loadMemories(): MemoryItem[] {
  const stored = readJson<MemoryItem[] | null>(KEYS.memories, null);
  if (stored === null) {
    writeJson(KEYS.memories, SEED_MEMORIES);
    return SEED_MEMORIES;
  }
  return stored;
}

export function saveMemories(memories: MemoryItem[]): void {
  writeJson(KEYS.memories, memories);
}

export function loadOpenLoops(): OpenLoop[] {
  const stored = readJson<OpenLoop[] | null>(KEYS.openLoops, null);
  if (stored === null) {
    writeJson(KEYS.openLoops, SEED_OPEN_LOOPS);
    return SEED_OPEN_LOOPS;
  }
  return stored;
}

export function saveOpenLoops(loops: OpenLoop[]): void {
  writeJson(KEYS.openLoops, loops);
}

export function loadHistory(): ConversationTurn[] {
  return readJson<ConversationTurn[]>(KEYS.history, []);
}

export function saveHistory(turns: ConversationTurn[]): void {
  writeJson(KEYS.history, turns.slice(-40));
}

export function wipeAllBiometricsAndMemories(): void {
  writeJson(KEYS.voices, []);
  writeJson(KEYS.memories, []);
  writeJson(KEYS.openLoops, []);
  writeJson(KEYS.history, []);
}

export function restoreDemoSeed(): {
  voices: VoiceProfile[];
  memories: MemoryItem[];
  openLoops: OpenLoop[];
} {
  writeJson(KEYS.voices, SEED_VOICE_PROFILES);
  writeJson(KEYS.memories, SEED_MEMORIES);
  writeJson(KEYS.openLoops, SEED_OPEN_LOOPS);
  return {
    voices: SEED_VOICE_PROFILES,
    memories: SEED_MEMORIES,
    openLoops: SEED_OPEN_LOOPS,
  };
}

export function saveWaitlistLocal(entry: WaitlistEntry): WaitlistEntry[] {
  const current = readJson<WaitlistEntry[]>(KEYS.waitlist, []);
  const filtered = current.filter((item) => item.email.toLowerCase() !== entry.email.toLowerCase());
  const next = [entry, ...filtered];
  writeJson(KEYS.waitlist, next);
  return next;
}
