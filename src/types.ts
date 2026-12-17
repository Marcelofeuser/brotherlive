export type GeminiVoiceId = 'Puck' | 'Aoede' | 'Charon' | 'Kore';
export type PersonalityPreset = 'parceiro' | 'calmo' | 'direto';
export type ProactivityLevel = 'discreto' | 'normal' | 'tagarela';
export type EngineMode = 'auto' | 'live_ws' | 'flash_hybrid';

export interface CompanionConfig {
  companionName: string;
  wakePhrase: string;
  voiceName: GeminiVoiceId;
  personality: PersonalityPreset;
  proactivityLevel: ProactivityLevel;
  quietStart: string;
  quietEnd: string;
  geminiApiKey: string;
  engineMode: EngineMode;
  liveModelName: string;
}

export interface VoiceProfile {
  id: string;
  name: string;
  relationship: string;
  isOwner: boolean;
  consentGranted: boolean;
  embedding: number[];
  sampleCount: number;
  isDemoSeed?: boolean;
  lastSeenAt: string;
}

export type MemoryCategory = 'interesse' | 'historia' | 'rotina' | 'preferencia';

export interface MemoryItem {
  id: string;
  speakerId: string;
  speakerName: string;
  category: MemoryCategory;
  content: string;
  createdAt: string;
}

export type OpenLoopStatus = 'pending' | 'asked' | 'resolved';

export interface OpenLoop {
  id: string;
  speakerId: string;
  speakerName: string;
  topic: string;
  followUpQuestion: string;
  status: OpenLoopStatus;
  createdAt: string;
}

export type EmotionLabel = 'Animado' | 'Calmo' | 'Cansado' | 'Acelerado' | 'Neutro';

export interface VocalEmotionState {
  label: EmotionLabel;
  energy: number;
  pitchHz: number;
  tempoNote: string;
}

export interface SpeakerMatchResult {
  status: 'matched' | 'uncertain' | 'unknown' | 'no_profiles';
  profile: VoiceProfile | null;
  similarity: number;
}

export interface ConversationTurn {
  id: string;
  role: 'user' | 'assistant';
  speakerName: string;
  text: string;
  emotionLabel?: EmotionLabel;
  timestamp: string;
}

export interface WaitlistEntry {
  name: string;
  email: string;
  createdAt: string;
}
