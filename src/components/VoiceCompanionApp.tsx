import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bell,
  Brain,
  CheckCircle2,
  Eye,
  EyeOff,
  Mic,
  MicOff,
  Radio,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { AcousticOrb, type OrbVisualState } from './AcousticOrb';
import {
  analyzeProsody,
  averageAndNormalizeEmbeddings,
  createAcousticAnalyzer,
  matchVoiceProfile,
  requestMicrophoneStream,
  updateCentroidEmbedding,
  type AcousticAnalyzerHandle,
} from '../services/audioBiometrics';
import {
  buildSystemInstruction,
  GeminiLiveSession,
  generateProactiveOpener,
  generateTurnWithGeminiFlash,
  speakInBrazilianPortuguese,
  type SpeechController,
} from '../services/geminiEngine';
import {
  loadConfig,
  loadHistory,
  loadMemories,
  loadOpenLoops,
  loadVoiceProfiles,
  restoreDemoSeed,
  saveConfig,
  saveHistory,
  saveMemories,
  saveOpenLoops,
  saveVoiceProfiles,
  wipeAllBiometricsAndMemories,
} from '../services/storage';
import type {
  CompanionConfig,
  ConversationTurn,
  MemoryItem,
  OpenLoop,
  VocalEmotionState,
  VoiceProfile,
} from '../types';

interface VoiceCompanionAppProps {
  onBackToLanding: () => void;
}

type ActiveDrawer = 'voices' | 'memories' | 'settings' | null;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const NEUTRAL_EMOTION: VocalEmotionState = {
  label: 'Neutro',
  energy: 0.25,
  pitchHz: 142,
  tempoNote: 'Aguardando fala',
};

export function VoiceCompanionApp({ onBackToLanding }: VoiceCompanionAppProps) {
  const [config, setConfig] = useState<CompanionConfig>(() => loadConfig());
  const [profiles, setProfiles] = useState<VoiceProfile[]>(() => loadVoiceProfiles());
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemories());
  const [openLoops, setOpenLoops] = useState<OpenLoop[]>(() => loadOpenLoops());
  const [history, setHistory] = useState<ConversationTurn[]>(() => loadHistory());

  const [isGroupMode, setIsGroupMode] = useState(true);
  const [orbState, setOrbState] = useState<OrbVisualState>('idle');
  const [audioLevel, setAudioLevel] = useState(0);
  const [spectrumBands, setSpectrumBands] = useState<number[]>([]);
  const [wakeWordActive, setWakeWordActive] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [showCaptions, setShowCaptions] = useState(true);

  const [activeSpeaker, setActiveSpeaker] = useState<VoiceProfile | null>(
    () => loadVoiceProfiles()[0] || null
  );
  const [matchConfidence, setMatchConfidence] = useState<number>(0.92);
  const [isUnknownVoice, setIsUnknownVoice] = useState(false);
  const [unknownPendingEmbedding, setUnknownPendingEmbedding] = useState<number[] | null>(null);
  const [unknownQuickName, setUnknownQuickName] = useState('');

  const [emotion, setEmotion] = useState<VocalEmotionState>(NEUTRAL_EMOTION);
  const [lastCaption, setLastCaption] = useState<{ speaker: string; text: string }>({
    speaker: config.companionName,
    text: `Tô por aqui! Fala "${config.wakePhrase}" ou toca na esfera quando quiser trocar ideia.`,
  });
  const [statusNotice, setStatusNotice] = useState<string>('');
  const [quickInput, setQuickInput] = useState('');
  const [liveStatus, setLiveStatus] = useState<'off' | 'connecting' | 'connected' | 'error'>('off');

  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>(null);

  // Voice enrollment state
  const [enrollName, setEnrollName] = useState('');
  const [enrollRelation, setEnrollRelation] = useState('Amigo da roda');
  const [enrollConsent, setEnrollConsent] = useState(true);
  const [isRecordingEnroll, setIsRecordingEnroll] = useState(false);
  const [enrollProgress, setEnrollProgress] = useState(0);

  // New open loop manual form
  const [newLoopTopic, setNewLoopTopic] = useState('');
  const [newLoopSpeakerId, setNewLoopSpeakerId] = useState<string>(profiles[0]?.id || '');

  // Refs for audio loops & cancellation
  const streamRef = useRef<MediaStream | null>(null);
  const analyzerRef = useRef<AcousticAnalyzerHandle | null>(null);
  const rafRef = useRef<number>(0);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const speechCtrlRef = useRef<SpeechController | null>(null);
  const liveSessionRef = useRef<GeminiLiveSession | null>(null);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void> } | null>(null);

  const energySamplesRef = useRef<number[]>([]);
  const pitchSamplesRef = useRef<number[]>([]);
  const frameEmbeddingsRef = useRef<number[][]>([]);
  const turnStartTimeRef = useRef<number>(0);

  const orbStateRef = useRef(orbState);
  const wakeWordActiveRef = useRef(wakeWordActive);

  useEffect(() => {
    orbStateRef.current = orbState;
  }, [orbState]);

  useEffect(() => {
    wakeWordActiveRef.current = wakeWordActive;
  }, [wakeWordActive]);

  useEffect(() => {
    saveConfig(config);
  }, [config]);

  useEffect(() => {
    saveVoiceProfiles(profiles);
  }, [profiles]);

  useEffect(() => {
    saveMemories(memories);
  }, [memories]);

  useEffect(() => {
    saveOpenLoops(openLoops);
  }, [openLoops]);

  useEffect(() => {
    saveHistory(history);
  }, [history]);

  const stopSpeechOutput = useCallback(() => {
    speechCtrlRef.current?.cancel();
    speechCtrlRef.current = null;
    liveSessionRef.current?.interrupt();
  }, []);

  const speakResponse = useCallback(
    (text: string, emotionSnapshot: VocalEmotionState) => {
      stopSpeechOutput();
      setLastCaption({ speaker: config.companionName, text });
      speechCtrlRef.current = speakInBrazilianPortuguese(text, config, emotionSnapshot, {
        onStart: () => {
          setOrbState('speaking');
          setAudioLevel(0.68);
        },
        onEnd: () => {
          setAudioLevel(0.12);
          setOrbState(wakeWordActiveRef.current ? 'standby' : 'idle');
        },
      });
    },
    [config, stopSpeechOutput]
  );

  const applyExtractedKnowledge = useCallback(
    (
      speaker: VoiceProfile | null,
      newMems: Array<{ category: MemoryItem['category']; content: string }>,
      newLoops: Array<{ topic: string; followUpQuestion: string }>,
      resolvedTopics: string[]
    ) => {
      const targetId = speaker?.id || profiles[0]?.id || 'owner';
      const targetName = speaker?.name || 'Amigo';

      if (newMems.length > 0) {
        setMemories((prev) => [
          ...newMems.map((m, idx) => ({
            id: `mem-${Date.now()}-${idx}`,
            speakerId: targetId,
            speakerName: targetName,
            category: m.category || 'interesse',
            content: m.content,
            createdAt: new Date().toISOString(),
          })),
          ...prev,
        ]);
      }

      if (newLoops.length > 0 || resolvedTopics.length > 0) {
        setOpenLoops((prev) => {
          const updated = prev.map((loop) => {
            const wasResolved = resolvedTopics.some(
              (rt) =>
                loop.topic.toLowerCase().includes(rt.toLowerCase()) ||
                rt.toLowerCase().includes(loop.topic.toLowerCase())
            );
            return wasResolved ? { ...loop, status: 'resolved' as const } : loop;
          });

          const created: OpenLoop[] = newLoops.map((l, idx) => ({
            id: `loop-${Date.now()}-${idx}`,
            speakerId: targetId,
            speakerName: targetName,
            topic: l.topic,
            followUpQuestion: l.followUpQuestion,
            status: 'pending',
            createdAt: new Date().toISOString(),
          }));

          return [...created, ...updated];
        });
      }
    },
    [profiles]
  );

  const handleProcessUtterance = useCallback(
    async (
      rawText: string,
      opts?: {
        forcedSpeaker?: VoiceProfile | null;
        forceUnknown?: boolean;
        prosodyOverride?: VocalEmotionState;
        confidenceOverride?: number;
      }
    ) => {
      const cleanText = rawText.trim();
      if (!cleanText) return;

      const currentEmotion = opts?.prosodyOverride || emotion;
      const speaker = opts?.forceUnknown ? null : opts?.forcedSpeaker ?? activeSpeaker;
      const isUnknown = Boolean(opts?.forceUnknown);
      const confidence = opts?.confidenceOverride ?? (isUnknown ? 0.42 : matchConfidence);

      setOrbState('thinking');

      const userTurn: ConversationTurn = {
        id: `turn-u-${Date.now()}`,
        role: 'user',
        speakerName: isUnknown ? 'Voz desconhecida' : speaker?.name || 'Amigo',
        text: cleanText,
        emotionLabel: currentEmotion.label,
        timestamp: new Date().toISOString(),
      };
      setHistory((prev) => [...prev.slice(-38), userTurn]);

      if (liveSessionRef.current && liveStatus === 'connected') {
        const speakerHint = isUnknown
          ? '[Voz desconhecida na roda — pergunte o nome dela]'
          : `[Falante: ${speaker?.name || 'Amigo'} (${Math.round(confidence * 100)}%) • Tom: ${currentEmotion.label}]`;
        liveSessionRef.current.sendTextTurn(`${speakerHint} ${cleanText}`);
        return;
      }

      const result = await generateTurnWithGeminiFlash({
        userText: cleanText,
        config,
        activeSpeaker: speaker,
        matchConfidence: confidence,
        isGroupMode,
        profiles,
        memories,
        openLoops,
        emotion: currentEmotion,
        history,
        isUnknownVoice: isUnknown,
      });

      applyExtractedKnowledge(
        speaker,
        result.newMemories,
        result.newOpenLoops,
        result.resolvedTopics
      );

      const aiTurn: ConversationTurn = {
        id: `turn-a-${Date.now()}`,
        role: 'assistant',
        speakerName: config.companionName,
        text: result.reply,
        timestamp: new Date().toISOString(),
      };
      setHistory((prev) => [...prev.slice(-38), aiTurn]);

      speakResponse(result.reply, currentEmotion);
    },
    [
      activeSpeaker,
      applyExtractedKnowledge,
      config,
      emotion,
      history,
      isGroupMode,
      liveStatus,
      matchConfidence,
      memories,
      openLoops,
      profiles,
      speakResponse,
    ]
  );

  const handleTriggerProactive = useCallback(
    async (specificLoop?: OpenLoop) => {
      stopSpeechOutput();
      setOrbState('thinking');

      let text = specificLoop?.followUpQuestion;
      let loopId = specificLoop?.id;

      if (!text) {
        const proactive = await generateProactiveOpener({
          config,
          openLoops,
          memories,
          targetSpeaker: isGroupMode ? null : activeSpeaker,
        });
        text = proactive.text;
        loopId = proactive.matchedLoopId;
      }

      if (loopId) {
        setOpenLoops((prev) =>
          prev.map((l) => (l.id === loopId ? { ...l, status: 'asked' } : l))
        );
      }

      const aiTurn: ConversationTurn = {
        id: `turn-p-${Date.now()}`,
        role: 'assistant',
        speakerName: config.companionName,
        text,
        timestamp: new Date().toISOString(),
      };
      setHistory((prev) => [...prev.slice(-38), aiTurn]);

      speakResponse(text, emotion);
    },
    [
      activeSpeaker,
      config,
      emotion,
      isGroupMode,
      memories,
      openLoops,
      speakResponse,
      stopSpeechOutput,
    ]
  );

  const proactiveTriggeredRef = useRef(false);
  useEffect(() => {
    if (proactiveTriggeredRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('proactive') === '1') {
      proactiveTriggeredRef.current = true;
      const timer = window.setTimeout(() => {
        void handleTriggerProactive();
      }, 650);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [handleTriggerProactive]);

  const acquireWakeLock = async () => {
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock) {
        wakeLockSentinelRef.current = await nav.wakeLock.request('screen');
        setWakeLockActive(true);
      }
    } catch {
      setWakeLockActive(false);
    }
  };

  const releaseWakeLock = async () => {
    try {
      await wakeLockSentinelRef.current?.release();
    } catch {
      // Ignore
    }
    wakeLockSentinelRef.current = null;
    setWakeLockActive(false);
  };

  const ensureMicAnalyzer = async (): Promise<AcousticAnalyzerHandle> => {
    if (analyzerRef.current && streamRef.current) {
      return analyzerRef.current;
    }
    const stream = await requestMicrophoneStream();
    streamRef.current = stream;
    const analyzer = createAcousticAnalyzer(stream);
    analyzerRef.current = analyzer;

    const loop = () => {
      if (!analyzerRef.current) return;
      const rms = analyzerRef.current.getRmsEnergy();
      const bands = analyzerRef.current.getSpectrumBands(48);

      if (orbStateRef.current !== 'speaking') {
        setAudioLevel(Math.min(1, rms * 8.5));
        setSpectrumBands(bands);
      }

      if (orbStateRef.current === 'listening' && rms > 0.018) {
        energySamplesRef.current.push(rms);
        const pitch = analyzerRef.current.estimatePitchHz();
        if (pitch > 0) pitchSamplesRef.current.push(pitch);
        frameEmbeddingsRef.current.push(analyzerRef.current.extractFrameFeatureVector());
      }

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return analyzer;
  };

  const stopMicHardware = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }
    recognitionRef.current = null;
    analyzerRef.current?.cleanup();
    analyzerRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    void releaseWakeLock();
  }, []);

  useEffect(() => {
    return () => {
      stopSpeechOutput();
      liveSessionRef.current?.close();
      stopMicHardware();
    };
  }, [stopMicHardware, stopSpeechOutput]);

  const finalizeCapturedVoiceTurn = (transcriptText: string) => {
    const durationSec = Math.max(1, (performance.now() - turnStartTimeRef.current) / 1000);
    const prosody = analyzeProsody(
      energySamplesRef.current,
      pitchSamplesRef.current,
      durationSec
    );
    setEmotion(prosody);

    let matchedProfile = activeSpeaker;
    let confidence = matchConfidence;
    let unknownVoice = false;

    if (frameEmbeddingsRef.current.length >= 6) {
      const averaged = averageAndNormalizeEmbeddings(frameEmbeddingsRef.current);
      const matchResult = matchVoiceProfile(averaged, profiles, false);

      if (matchResult.status === 'matched' && matchResult.profile) {
        matchedProfile = matchResult.profile;
        confidence = matchResult.similarity;
        setActiveSpeaker(matchResult.profile);
        setMatchConfidence(matchResult.similarity);
        setIsUnknownVoice(false);
        setUnknownPendingEmbedding(null);

        if (matchResult.similarity >= 0.88) {
          const calibrated = updateCentroidEmbedding(matchResult.profile.embedding, averaged);
          setProfiles((prev) =>
            prev.map((p) =>
              p.id === matchResult.profile?.id
                ? {
                    ...p,
                    embedding: calibrated,
                    sampleCount: p.sampleCount + 1,
                    lastSeenAt: new Date().toISOString(),
                  }
                : p
            )
          );
        }
      } else if (matchResult.status === 'unknown' || matchResult.status === 'no_profiles') {
        unknownVoice = true;
        confidence = matchResult.similarity;
        setIsUnknownVoice(true);
        setUnknownPendingEmbedding(averaged);
      } else if (matchResult.profile) {
        confidence = matchResult.similarity;
        setMatchConfidence(matchResult.similarity);
        setIsUnknownVoice(false);
      }
    }

    energySamplesRef.current = [];
    pitchSamplesRef.current = [];
    frameEmbeddingsRef.current = [];

    if (transcriptText.trim()) {
      void handleProcessUtterance(transcriptText, {
        forcedSpeaker: matchedProfile,
        forceUnknown: unknownVoice,
        prosodyOverride: prosody,
        confidenceOverride: confidence,
      });
    } else {
      setOrbState(wakeWordActiveRef.current ? 'standby' : 'idle');
    }
  };

  const startSpeechRecognizer = (mode: 'wakeword' | 'single_turn') => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setStatusNotice(
        'Reconhecimento de fala contínuo indisponível neste navegador — use a esfera, o campo rápido abaixo ou conecte o Gemini Live.'
      );
      return;
    }

    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }

    const rec = new SpeechRec();
    rec.lang = 'pt-BR';
    rec.continuous = mode === 'wakeword';
    rec.interimResults = true;
    let accumulatedTurn = '';

    const wakeTarget = config.wakePhrase
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\w\s]/g, '');
    const wakeShort = config.companionName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    rec.onresult = (ev) => {
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const raw = res[0]?.transcript || '';
        const normalized = raw
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');

        if (mode === 'wakeword') {
          if (res.isFinal) {
            const heardWake =
              normalized.includes(wakeTarget) ||
              normalized.includes(`ei ${wakeShort}`) ||
              normalized.includes(`fala ${wakeShort}`) ||
              normalized.includes(wakeShort);

            if (heardWake) {
              stopSpeechOutput();
              setStatusNotice(`Nome "${config.companionName}" reconhecido!`);
              const cleanedAfterWake = raw
                .replace(new RegExp(config.wakePhrase, 'ig'), '')
                .replace(new RegExp(config.companionName, 'ig'), '')
                .trim();

              if (cleanedAfterWake.length > 3) {
                finalizeCapturedVoiceTurn(cleanedAfterWake);
              } else {
                setOrbState('listening');
                speakResponse(`Tô ouvindo! Manda ver.`, emotion);
              }
            }
          }
        } else {
          if (res.isFinal) {
            accumulatedTurn += ` ${raw}`;
          }
        }
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed') {
        setStatusNotice('Permissão de microfone bloqueada. Libere o microfone no navegador.');
        setWakeWordActive(false);
        setOrbState('idle');
      }
    };

    rec.onend = () => {
      if (mode === 'wakeword' && wakeWordActiveRef.current) {
        try {
          rec.start();
        } catch {
          // Ignore rapid restart race
        }
      } else if (mode === 'single_turn' && orbStateRef.current === 'listening') {
        finalizeCapturedVoiceTurn(accumulatedTurn);
      }
    };

    recognitionRef.current = rec;
    rec.start();
  };

  const handleToggleWakeWord = async () => {
    if (wakeWordActive) {
      setWakeWordActive(false);
      setOrbState('idle');
      stopMicHardware();
      setStatusNotice('Escuta por nome pausada.');
      return;
    }

    try {
      setStatusNotice('Ativando microfone e stand-by local...');
      await ensureMicAnalyzer();
      await acquireWakeLock();
      setWakeWordActive(true);
      setOrbState('standby');
      energySamplesRef.current = [];
      pitchSamplesRef.current = [];
      frameEmbeddingsRef.current = [];
      turnStartTimeRef.current = performance.now();
      startSpeechRecognizer('wakeword');
      setStatusNotice(`Escuta ativa! Diga "${config.wakePhrase}" para chamar.`);
    } catch (err) {
      setWakeWordActive(false);
      setOrbState('idle');
      setStatusNotice(
        err instanceof Error
          ? err.message
          : 'Não foi possível acessar o microfone. Use os controles de simulação abaixo.'
      );
    }
  };

  const handleOrbTap = async () => {
    if (orbState === 'speaking') {
      stopSpeechOutput();
      setOrbState(wakeWordActive ? 'standby' : 'idle');
      setStatusNotice('Interrompido (barge-in).');
      return;
    }

    if (orbState === 'listening') {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setOrbState(wakeWordActive ? 'standby' : 'idle');
      return;
    }

    try {
      await ensureMicAnalyzer();
      await acquireWakeLock();
      energySamplesRef.current = [];
      pitchSamplesRef.current = [];
      frameEmbeddingsRef.current = [];
      turnStartTimeRef.current = performance.now();
      setOrbState('listening');
      setStatusNotice('Ouvindo você falar agora...');
      startSpeechRecognizer('single_turn');
    } catch {
      setStatusNotice('Microfone indisponível — digite abaixo ou use a simulação rápida de voz.');
    }
  };

  const handleQuickUtteranceSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickInput.trim()) return;
    const text = quickInput;
    setQuickInput('');
    await handleProcessUtterance(text, {
      forcedSpeaker: activeSpeaker,
      forceUnknown: isUnknownVoice,
    });
  };

  const handleSaveUnknownSpeakerName = (e: FormEvent) => {
    e.preventDefault();
    const clean = unknownQuickName.trim();
    if (!clean) return;

    const newProfile: VoiceProfile = {
      id: `voice-${Date.now()}`,
      name: clean,
      relationship: 'Convidado na roda',
      isOwner: false,
      consentGranted: true,
      embedding: unknownPendingEmbedding || Array.from({ length: 32 }, () => 0.17),
      sampleCount: 1,
      isDemoSeed: !unknownPendingEmbedding,
      lastSeenAt: new Date().toISOString(),
    };

    setProfiles((prev) => [newProfile, ...prev]);
    setActiveSpeaker(newProfile);
    setMatchConfidence(0.95);
    setIsUnknownVoice(false);
    setUnknownPendingEmbedding(null);
    setUnknownQuickName('');
    speakResponse(
      `Prazer, ${clean}! Já memorizei sua voz por aqui. Pode mandar ver na conversa!`,
      emotion
    );
  };

  const handleEnrollVoiceRecord = async () => {
    const cleanName = enrollName.trim();
    if (!cleanName || !enrollConsent || isRecordingEnroll) return;

    try {
      const analyzer = await ensureMicAnalyzer();
      setIsRecordingEnroll(true);
      setEnrollProgress(0);
      const capturedFrames: number[][] = [];
      const started = performance.now();
      const durationMs = 4500;

      const timer = window.setInterval(() => {
        const elapsed = performance.now() - started;
        setEnrollProgress(Math.min(100, Math.round((elapsed / durationMs) * 100)));
        const rms = analyzer.getRmsEnergy();
        if (rms > 0.012) {
          capturedFrames.push(analyzer.extractFrameFeatureVector());
        }

        if (elapsed >= durationMs) {
          window.clearInterval(timer);
          setIsRecordingEnroll(false);
          setEnrollProgress(100);

          const embedding =
            capturedFrames.length > 0
              ? averageAndNormalizeEmbeddings(capturedFrames)
              : Array.from({ length: 32 }, () => 0.18);

          const profile: VoiceProfile = {
            id: `voice-${Date.now()}`,
            name: cleanName,
            relationship: enrollRelation.trim() || 'Amigo da roda',
            isOwner: profiles.length === 0,
            consentGranted: true,
            embedding,
            sampleCount: Math.max(1, capturedFrames.length),
            isDemoSeed: capturedFrames.length === 0,
            lastSeenAt: new Date().toISOString(),
          };

          setProfiles((prev) => [profile, ...prev]);
          setActiveSpeaker(profile);
          setMatchConfidence(0.96);
          setIsUnknownVoice(false);
          setEnrollName('');
          setStatusNotice(`Voz de ${cleanName} memorizada com sucesso!`);
        }
      }, 90);
    } catch {
      setIsRecordingEnroll(false);
      setStatusNotice('Microfone necessário para gravar biometria vocal real.');
    }
  };

  const handleConnectGeminiLive = async () => {
    if (liveStatus === 'connected') {
      liveSessionRef.current?.close();
      liveSessionRef.current = null;
      setLiveStatus('off');
      setStatusNotice('Sessão Gemini Live encerrada.');
      return;
    }

    if (!config.geminiApiKey.trim()) {
      setStatusNotice('Cole sua Gemini API Key nos Ajustes antes de abrir o WebSocket Live.');
      setActiveDrawer('settings');
      return;
    }

    try {
      const stream = streamRef.current || (await requestMicrophoneStream());
      streamRef.current = stream;
      await ensureMicAnalyzer();
      await acquireWakeLock();

      const session = new GeminiLiveSession({
        onStatusChange: (status, detail) => {
          setLiveStatus(
            status === 'connecting'
              ? 'connecting'
              : status === 'connected'
                ? 'connected'
                : status === 'error'
                  ? 'error'
                  : 'off'
          );
          if (detail) setStatusNotice(detail);
        },
        onModelAudioLevel: (lvl) => setAudioLevel(lvl),
        onModelSpeakingChange: (speaking) => {
          setOrbState(speaking ? 'speaking' : wakeWordActiveRef.current ? 'standby' : 'idle');
        },
        onTranscript: (role, text) => {
          setLastCaption({
            speaker: role === 'assistant' ? config.companionName : activeSpeaker?.name || 'Você',
            text,
          });
          setHistory((prev) => [
            ...prev.slice(-38),
            {
              id: `turn-live-${Date.now()}`,
              role,
              speakerName:
                role === 'assistant' ? config.companionName : activeSpeaker?.name || 'Você',
              text,
              timestamp: new Date().toISOString(),
            },
          ]);
        },
      });

      liveSessionRef.current = session;
      const instruction = buildSystemInstruction({
        config,
        activeSpeaker,
        matchConfidence,
        isGroupMode,
        profiles,
        memories,
        openLoops,
        emotion,
        isUnknownVoice,
      });

      await session.connect({
        apiKey: config.geminiApiKey,
        modelName: config.liveModelName,
        voiceName: config.voiceName,
        systemInstruction: instruction,
        micStream: stream,
      });
      setStatusNotice('Gemini Multimodal Live conectado em tempo real!');
    } catch (err) {
      setLiveStatus('error');
      setStatusNotice(
        err instanceof Error
          ? `${err.message} (usando modo Gemini Flash / local automaticamente)`
          : 'Erro ao conectar Gemini Live.'
      );
    }
  };

  const handleTestPushNotification = async () => {
    if (!('Notification' in window)) {
      setStatusNotice('Este navegador não suporta Web Push Notifications.');
      return;
    }

    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      setStatusNotice('Permissão de notificação negada.');
      return;
    }

    const loop = openLoops.find((l) => l.status !== 'resolved');
    const body =
      loop?.followUpQuestion ||
      `Ei! Lembrei da nossa conversa e vim puxar papo com você.`;

    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg && 'showNotification' in reg) {
      await reg.showNotification(`${config.companionName} lembrou de algo`, {
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
      });
    } else {
      new Notification(`${config.companionName} lembrou de algo`, {
        body,
        icon: '/icon-192.png',
      });
    }
    setStatusNotice('Notificação proativa de teste disparada!');
  };

  const pendingLoopCount = openLoops.filter((l) => l.status !== 'resolved').length;
  const activeProviderLabel =
    liveStatus === 'connected'
      ? 'Gemini Live WS'
      : config.geminiApiKey.trim()
        ? 'Gemini 2.5 Flash'
        : 'Modo Demo PT-BR';

  return (
    <div className="pwa-shell">
      {/* Top Bar */}
      <header className="pwa-topbar">
        <div className="pwa-topbar-left">
          <button
            id="btn-back-landing"
            type="button"
            className="icon-btn"
            onClick={onBackToLanding}
            title="Voltar à página inicial"
            aria-label="Voltar à página inicial"
          >
            <ArrowLeft size={18} />
          </button>

          <div className="pwa-title-group">
            <h1>{config.companionName}</h1>
            <div className="pwa-status-line">
              <span>{activeProviderLabel}</span>
              <span>•</span>
              <span>{wakeLockActive ? 'Tela Ativa' : 'Modo Ambiente'}</span>
            </div>
          </div>
        </div>

        <div className="pwa-topbar-right">
          <div className="mode-switch" id="btn-toggle-group-mode" role="group" aria-label="Modo de conversa">
            <button
              id="btn-mode-solo"
              type="button"
              className={!isGroupMode ? 'is-selected' : ''}
              onClick={() => setIsGroupMode(false)}
            >
              1-a-1
            </button>
            <button
              id="btn-mode-group"
              type="button"
              className={isGroupMode ? 'is-selected' : ''}
              onClick={() => setIsGroupMode(true)}
            >
              Modo Roda
            </button>
          </div>

          <button
            id="btn-drawer-voices"
            type="button"
            className="icon-btn"
            onClick={() => setActiveDrawer('voices')}
            aria-label="Roda de vozes"
            title="Roda de vozes e biometria"
          >
            <Users size={18} />
            <span className="icon-btn-count">{profiles.length}</span>
          </button>

          <button
            id="btn-drawer-memories"
            type="button"
            className="icon-btn"
            onClick={() => setActiveDrawer('memories')}
            aria-label="Memórias e assuntos pendentes"
            title="Memórias e assuntos pendentes"
          >
            <Brain size={18} />
            {pendingLoopCount > 0 && <span className="icon-btn-count">{pendingLoopCount}</span>}
          </button>

          <button
            id="btn-drawer-settings"
            type="button"
            className="icon-btn"
            onClick={() => setActiveDrawer('settings')}
            aria-label="Ajustes e Gemini"
            title="Ajustes e chave Gemini"
          >
            <Settings size={18} />
          </button>
        </div>
      </header>

      {/* Center Stage */}
      <main className="pwa-stage">
        <div className="telemetry-strip">
          <span className={`telemetry-tag ${isUnknownVoice ? 'is-unknown' : 'is-recognized'}`}>
            {isUnknownVoice
              ? 'Voz nova detectada — apresente abaixo'
              : activeSpeaker
                ? `Falando: ${activeSpeaker.name} (${Math.round(matchConfidence * 100)}%)`
                : 'Sem voz selecionada'}
          </span>

          <span className="telemetry-tag">
            Tom: {emotion.label} {emotion.pitchHz > 0 ? `• ${emotion.pitchHz}Hz` : ''}
          </span>

          <button
            id="btn-toggle-captions"
            type="button"
            className="telemetry-tag"
            onClick={() => setShowCaptions((v) => !v)}
            title="Mostrar ou ocultar legenda"
          >
            {showCaptions ? <Eye size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} /> : <EyeOff size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />}
            {showCaptions ? 'Legenda visível' : '100% Áudio'}
          </button>
        </div>

        <AcousticOrb
          id="btn-orb-main"
          state={orbState}
          level={audioLevel}
          bands={spectrumBands}
          size={268}
          onClick={handleOrbTap}
          ariaLabel={
            orbState === 'speaking'
              ? 'Interromper fala do amigo'
              : orbState === 'listening'
                ? 'Parar de ouvir e responder'
                : 'Tocar para falar com o BrotherLive'
          }
        />

        {showCaptions && (
          <div className="voice-caption-card" aria-live="polite">
            <div className="voice-caption-speaker">
              {lastCaption.speaker} •{' '}
              {orbState === 'standby'
                ? `Aguardando "${config.wakePhrase}"`
                : orbState === 'listening'
                  ? 'Ouvindo você...'
                  : orbState === 'thinking'
                    ? 'Pensando...'
                    : orbState === 'speaking'
                      ? 'Falando'
                      : 'Pronto'}
            </div>
            <p className="voice-caption-text" id="voice-caption-text">
              {lastCaption.text}
            </p>

            {isUnknownVoice && (
              <form className="voice-unknown-prompt" onSubmit={handleSaveUnknownSpeakerName}>
                <input
                  id="unknown-speaker-name-input"
                  type="text"
                  className="input-control"
                  style={{ maxWidth: 210, padding: '8px 12px', fontSize: '0.85rem' }}
                  placeholder="Qual o nome dessa pessoa?"
                  value={unknownQuickName}
                  onChange={(e) => setUnknownQuickName(e.target.value)}
                />
                <button id="btn-save-unknown-speaker" type="submit" className="btn btn-primary btn-sm">
                  Memorizar Voz
                </button>
              </form>
            )}
          </div>
        )}

        {statusNotice && (
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.76rem',
              color: 'var(--text-secondary)',
              textAlign: 'center',
            }}
          >
            {statusNotice}
          </div>
        )}
      </main>

      {/* Tactile Bottom Controls */}
      <footer className="pwa-controls">
        <div className="controls-primary-row">
          <button
            id="btn-toggle-wakeword"
            type="button"
            className={`btn btn-secondary control-toggle ${wakeWordActive ? 'is-on' : ''}`}
            onClick={handleToggleWakeWord}
          >
            <Radio size={17} />
            {wakeWordActive
              ? `Ouvindo "${config.wakePhrase}"`
              : `Ativar "${config.wakePhrase}"`}
          </button>

          <button
            id="btn-talk-orb"
            type="button"
            className="btn btn-primary"
            onClick={handleOrbTap}
          >
            {orbState === 'listening' ? <MicOff size={17} /> : <Mic size={17} />}
            {orbState === 'listening'
              ? 'Enviar Fala'
              : orbState === 'speaking'
                ? 'Interromper'
                : 'Falar Agora'}
          </button>

          <button
            id="btn-trigger-proactive"
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleTriggerProactive()}
          >
            <Sparkles size={17} />
            Iniciativa Própria
          </button>
        </div>

        {/* Quick Group Speaker Switcher & Text Fallback for testing without mic */}
        {isGroupMode && (
          <div className="group-sim-strip">
            <span className="group-sim-label">Na roda agora:</span>
            {profiles.map((p) => (
              <button
                key={p.id}
                id={`chip-speaker-${p.id}`}
                type="button"
                className={`speaker-chip ${!isUnknownVoice && activeSpeaker?.id === p.id ? 'is-active' : ''}`}
                onClick={() => {
                  setIsUnknownVoice(false);
                  setActiveSpeaker(p);
                  setMatchConfidence(0.93);
                  if (liveSessionRef.current && liveStatus === 'connected') {
                    liveSessionRef.current.injectContextHint(
                      `[Sistema: Quem vai falar agora é ${p.name} (93% confiança).]`
                    );
                  }
                }}
              >
                {p.name}
              </button>
            ))}
            <button
              id="chip-speaker-unknown"
              type="button"
              className={`speaker-chip ${isUnknownVoice ? 'is-active' : ''}`}
              onClick={() => {
                setIsUnknownVoice(true);
                setMatchConfidence(0.42);
              }}
            >
              + Voz Nova
            </button>
          </div>
        )}

        <form className="quick-utterance-form" onSubmit={handleQuickUtteranceSubmit}>
          <input
            id="quick-utterance-input"
            type="text"
            className="input-control"
            placeholder={
              isUnknownVoice
                ? 'Simular voz desconhecida falando (ex: Oi galera, cheguei!)'
                : `Simular fala de ${activeSpeaker?.name || 'Amigo'} (ex: Amanhã vou fechar um projeto)...`
            }
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
          />
          <button id="btn-send-utterance" type="submit" className="icon-btn" aria-label="Enviar fala">
            <Send size={16} />
          </button>
        </form>
      </footer>

      {/* Drawer 1: Roda de Vozes (Speaker ID & LGPD) */}
      {activeDrawer === 'voices' && (
        <div className="drawer-backdrop" onClick={() => setActiveDrawer(null)}>
          <aside className="drawer-panel" onClick={(e) => e.stopPropagation()} aria-label="Roda de Vozes">
            <div className="drawer-header">
              <h2>Roda de Vozes (Biometria)</h2>
              <button type="button" className="icon-btn" onClick={() => setActiveDrawer(null)} aria-label="Fechar">
                <X size={18} />
              </button>
            </div>

            <div className="drawer-body">
              <div className="notice-box">
                Privacidade LGPD: o áudio bruto nunca é salvo. Extraímos apenas um vetor matemático
                de 32 bandas espectrais para reconhecer quem fala pelo nome.
              </div>

              <div className="drawer-section">
                <h3 className="drawer-section-title">Memorizar nova voz (5s no microfone)</h3>
                <input
                  id="new-voice-name"
                  type="text"
                  className="input-control"
                  placeholder="Nome da pessoa (ex: Ana)"
                  value={enrollName}
                  onChange={(e) => setEnrollName(e.target.value)}
                />
                <input
                  id="new-voice-relation"
                  type="text"
                  className="input-control"
                  placeholder="Relação (ex: Irmã, Sócio, Amigo)"
                  value={enrollRelation}
                  onChange={(e) => setEnrollRelation(e.target.value)}
                />
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  <input
                    id="new-voice-consent"
                    type="checkbox"
                    checked={enrollConsent}
                    onChange={(e) => setEnrollConsent(e.target.checked)}
                  />
                  A pessoa concordou em memorizar sua assinatura vocal.
                </label>

                {isRecordingEnroll && (
                  <div className="record-progress-bar">
                    <div className="record-progress-fill" style={{ width: `${enrollProgress}%` }} />
                  </div>
                )}

                <button
                  id="btn-record-voiceprint"
                  type="button"
                  className="btn btn-primary"
                  disabled={!enrollName.trim() || !enrollConsent || isRecordingEnroll}
                  onClick={handleEnrollVoiceRecord}
                >
                  <Mic size={16} />
                  {isRecordingEnroll ? `Gravando amostra (${enrollProgress}%)...` : 'Gravar Voz (5s)'}
                </button>
              </div>

              <div className="drawer-section">
                <h3 className="drawer-section-title">Vozes conhecidas ({profiles.length})</h3>
                {profiles.map((p) => (
                  <div key={p.id} className="list-item-row">
                    <div>
                      <span className="list-item-title">
                        {p.name} {p.isOwner ? '(Você)' : ''}
                      </span>
                      <span className="list-item-sub">
                        {p.relationship} • {p.isDemoSeed ? 'Perfil demo' : `${p.sampleCount} amostras reais`}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => {
                        setProfiles((prev) => prev.filter((item) => item.id !== p.id));
                        if (activeSpeaker?.id === p.id) setActiveSpeaker(null);
                      }}
                      aria-label={`Remover voz de ${p.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Drawer 2: Memórias & Assuntos Pendentes */}
      {activeDrawer === 'memories' && (
        <div className="drawer-backdrop" onClick={() => setActiveDrawer(null)}>
          <aside
            className="drawer-panel"
            onClick={(e) => e.stopPropagation()}
            aria-label="Memórias e Assuntos Pendentes"
          >
            <div className="drawer-header">
              <h2>Memórias &amp; Pendências</h2>
              <button type="button" className="icon-btn" onClick={() => setActiveDrawer(null)} aria-label="Fechar">
                <X size={18} />
              </button>
            </div>

            <div className="drawer-body">
              <div className="drawer-section">
                <h3 className="drawer-section-title">Adicionar assunto pendente (Open Loop)</h3>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    className="input-control"
                    style={{ maxWidth: 140 }}
                    value={newLoopSpeakerId}
                    onChange={(e) => setNewLoopSpeakerId(e.target.value)}
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    id="new-loop-topic"
                    type="text"
                    className="input-control"
                    placeholder="Ex: Entrevista na quinta"
                    value={newLoopTopic}
                    onChange={(e) => setNewLoopTopic(e.target.value)}
                  />
                </div>
                <button
                  id="btn-add-loop"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    if (!newLoopTopic.trim()) return;
                    const target = profiles.find((p) => p.id === newLoopSpeakerId) || profiles[0];
                    const item: OpenLoop = {
                      id: `loop-${Date.now()}`,
                      speakerId: target?.id || 'owner',
                      speakerName: target?.name || 'Amigo',
                      topic: newLoopTopic.trim(),
                      followUpQuestion: `E aí, ${target?.name || 'parceiro'}! Como rolou aquilo de "${newLoopTopic.trim()}"?`,
                      status: 'pending',
                      createdAt: new Date().toISOString(),
                    };
                    setOpenLoops((prev) => [item, ...prev]);
                    setNewLoopTopic('');
                  }}
                >
                  Salvar Assunto Pendente
                </button>
              </div>

              <div className="drawer-section">
                <h3 className="drawer-section-title">Assuntos pendentes ({openLoops.length})</h3>
                {openLoops.map((loop) => (
                  <div key={loop.id} className="list-item-row">
                    <div>
                      <span className="list-item-title">
                        [{loop.speakerName}] {loop.topic}
                      </span>
                      <span className="list-item-sub">
                        Status: {loop.status === 'pending' ? 'Aguardando momento' : loop.status === 'asked' ? 'Já cobrado' : 'Resolvido'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        title="Puxar esse assunto agora em voz"
                        onClick={() => {
                          setActiveDrawer(null);
                          void handleTriggerProactive(loop);
                        }}
                      >
                        Cobrar
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        title="Marcar resolvido"
                        onClick={() =>
                          setOpenLoops((prev) =>
                            prev.map((l) => (l.id === loop.id ? { ...l, status: 'resolved' } : l))
                          )
                        }
                      >
                        <CheckCircle2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="drawer-section">
                <h3 className="drawer-section-title">Fatos &amp; gostos memorizados ({memories.length})</h3>
                {memories.map((m) => (
                  <div key={m.id} className="list-item-row">
                    <div>
                      <span className="list-item-title">
                        {m.speakerName} • {m.category}
                      </span>
                      <span className="list-item-sub">{m.content}</span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => setMemories((prev) => prev.filter((item) => item.id !== m.id))}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="drawer-section">
                <button
                  id="btn-lgpd-wipe"
                  type="button"
                  className="btn btn-danger-ghost"
                  onClick={() => {
                    wipeAllBiometricsAndMemories();
                    setProfiles([]);
                    setMemories([]);
                    setOpenLoops([]);
                    setHistory([]);
                    setActiveSpeaker(null);
                    setStatusNotice('Todas as vozes e memórias foram apagadas (LGPD).');
                  }}
                >
                  <ShieldAlert size={16} />
                  Apagar Todas as Vozes e Memórias (LGPD)
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    const demo = restoreDemoSeed();
                    setProfiles(demo.voices);
                    setMemories(demo.memories);
                    setOpenLoops(demo.openLoops);
                    setActiveSpeaker(demo.voices[0] || null);
                    setIsUnknownVoice(false);
                  }}
                >
                  Restaurar Dados de Demonstração
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Drawer 3: Ajustes, Personalidade & Google Gemini */}
      {activeDrawer === 'settings' && (
        <div className="drawer-backdrop" onClick={() => setActiveDrawer(null)}>
          <aside className="drawer-panel" onClick={(e) => e.stopPropagation()} aria-label="Ajustes e Gemini">
            <div className="drawer-header">
              <h2>Personalidade &amp; Google Gemini</h2>
              <button type="button" className="icon-btn" onClick={() => setActiveDrawer(null)} aria-label="Fechar">
                <X size={18} />
              </button>
            </div>

            <div className="drawer-body">
              <div className="drawer-section">
                <h3 className="drawer-section-title">Identidade do Amigo</h3>
                <div className="field-group">
                  <label className="field-label" htmlFor="cfg-companion-name">
                    Nome do amigo de IA
                  </label>
                  <input
                    id="cfg-companion-name"
                    type="text"
                    className="input-control"
                    value={config.companionName}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, companionName: e.target.value || 'Brother' }))
                    }
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="cfg-wake-phrase">
                    Palavra de ativação (Wake Word)
                  </label>
                  <input
                    id="cfg-wake-phrase"
                    type="text"
                    className="input-control"
                    value={config.wakePhrase}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, wakePhrase: e.target.value || 'Ei, Brother' }))
                    }
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="cfg-personality">
                    Estilo de personalidade
                  </label>
                  <select
                    id="cfg-personality"
                    className="input-control"
                    value={config.personality}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        personality: e.target.value as CompanionConfig['personality'],
                      }))
                    }
                  >
                    <option value="parceiro">Parceiro descontraído</option>
                    <option value="calmo">Calmo e acolhedor</option>
                    <option value="direto">Papo reto e ágil</option>
                  </select>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="cfg-voice">
                    Voz Gemini
                  </label>
                  <select
                    id="cfg-voice"
                    className="input-control"
                    value={config.voiceName}
                    onChange={(e) =>
                      setConfig((c) => ({
                        ...c,
                        voiceName: e.target.value as CompanionConfig['voiceName'],
                      }))
                    }
                  >
                    <option value="Puck">Puck (espontâneo)</option>
                    <option value="Aoede">Aoede (leve e expressiva)</option>
                    <option value="Charon">Charon (grave e firme)</option>
                    <option value="Kore">Kore (serena)</option>
                  </select>
                </div>
              </div>

              <div className="drawer-section">
                <h3 className="drawer-section-title">Google Gemini API (Live Audio &amp; Flash)</h3>
                <div className="field-group">
                  <label className="field-label" htmlFor="cfg-gemini-key">
                    Chave API Google Gemini (salva só no seu aparelho)
                  </label>
                  <input
                    id="cfg-gemini-key"
                    type="password"
                    className="input-control"
                    placeholder="AIza..."
                    value={config.geminiApiKey}
                    onChange={(e) => setConfig((c) => ({ ...c, geminiApiKey: e.target.value }))}
                  />
                </div>

                <button
                  id="btn-connect-gemini-live"
                  type="button"
                  className="btn btn-primary"
                  onClick={handleConnectGeminiLive}
                >
                  {liveStatus === 'connected'
                    ? 'Desconectar Gemini Live WebSocket'
                    : liveStatus === 'connecting'
                      ? 'Conectando...'
                      : 'Conectar Gemini Live (Áudio Nativo)'}
                </button>

                <button
                  id="btn-test-push"
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleTestPushNotification}
                >
                  <Bell size={16} />
                  Testar Notificação Proativa Push
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
