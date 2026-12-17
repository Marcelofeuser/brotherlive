import type {
  EmotionLabel,
  SpeakerMatchResult,
  VocalEmotionState,
  VoiceProfile,
} from '../types';

export interface AcousticAnalyzerHandle {
  audioContext: AudioContext;
  analyser: AnalyserNode;
  getSpectrumBands: (bandCount?: number) => number[];
  getRmsEnergy: () => number;
  estimatePitchHz: () => number;
  extractFrameFeatureVector: () => number[];
  cleanup: () => void;
}

export async function requestMicrophoneStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Microfone não disponível neste navegador.');
  }
  return navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
  });
}

export function createAcousticAnalyzer(stream: MediaStream): AcousticAnalyzerHandle {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioContext = new AudioCtx();
  const source = audioContext.createMediaStreamSource(stream);
  const analyser = audioContext.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.72;
  source.connect(analyser);

  const freqData = new Uint8Array(analyser.frequencyBinCount);
  const timeData = new Float32Array(analyser.fftSize);

  const getSpectrumBands = (bandCount = 48): number[] => {
    analyser.getByteFrequencyData(freqData);
    const usefulBins = Math.min(freqData.length, 320);
    const step = Math.max(1, Math.floor(usefulBins / bandCount));
    const bands: number[] = [];
    for (let i = 0; i < bandCount; i++) {
      let sum = 0;
      for (let j = 0; j < step; j++) {
        sum += freqData[i * step + j] || 0;
      }
      bands.push(sum / (step * 255));
    }
    return bands;
  };

  const getRmsEnergy = (): number => {
    analyser.getFloatTimeDomainData(timeData);
    let sumSq = 0;
    for (let i = 0; i < timeData.length; i++) {
      const sample = timeData[i];
      sumSq += sample * sample;
    }
    return Math.sqrt(sumSq / timeData.length);
  };

  const estimatePitchHz = (): number => {
    analyser.getFloatTimeDomainData(timeData);
    const sampleRate = audioContext.sampleRate;
    const minLag = Math.floor(sampleRate / 380);
    const maxLag = Math.floor(sampleRate / 75);

    let rms = 0;
    for (let i = 0; i < timeData.length; i++) {
      rms += timeData[i] * timeData[i];
    }
    rms = Math.sqrt(rms / timeData.length);
    if (rms < 0.014) return 0;

    let bestLag = -1;
    let bestCorr = 0;

    for (let lag = minLag; lag <= maxLag; lag++) {
      let corr = 0;
      let energyA = 0;
      let energyB = 0;
      const limit = timeData.length - lag;
      for (let i = 0; i < limit; i++) {
        const a = timeData[i];
        const b = timeData[i + lag];
        corr += a * b;
        energyA += a * a;
        energyB += b * b;
      }
      const denom = Math.sqrt(energyA * energyB);
      const normCorr = denom > 0 ? corr / denom : 0;
      if (normCorr > bestCorr) {
        bestCorr = normCorr;
        bestLag = lag;
      }
    }

    if (bestCorr > 0.42 && bestLag > 0) {
      return Math.round(sampleRate / bestLag);
    }
    return 0;
  };

  const extractFrameFeatureVector = (): number[] => {
    analyser.getByteFrequencyData(freqData);
    const sampleRate = audioContext.sampleRate;
    const binHz = sampleRate / analyser.fftSize;

    // 28 perceptual log-spaced bands from 85Hz to 5800Hz
    const bandCount = 28;
    const minHz = 85;
    const maxHz = 5800;
    const logMin = Math.log(minHz);
    const logMax = Math.log(maxHz);
    const rawBands: number[] = [];

    let weightedFreqSum = 0;
    let totalMag = 0;
    let lowEnergy = 0;
    let midEnergy = 0;
    let highEnergy = 0;

    for (let b = 0; b < bandCount; b++) {
      const fStart = Math.exp(logMin + ((logMax - logMin) * b) / bandCount);
      const fEnd = Math.exp(logMin + ((logMax - logMin) * (b + 1)) / bandCount);
      const binStart = Math.max(1, Math.floor(fStart / binHz));
      const binEnd = Math.min(freqData.length - 1, Math.ceil(fEnd / binHz));

      let sum = 0;
      let count = 0;
      for (let bin = binStart; bin <= binEnd; bin++) {
        const val = freqData[bin] / 255;
        sum += val;
        count++;
        weightedFreqSum += val * (bin * binHz);
        totalMag += val;
      }
      const avg = count > 0 ? Math.log1p((sum / count) * 12) : 0;
      rawBands.push(avg);

      if (b < 8) lowEnergy += avg;
      else if (b < 20) midEnergy += avg;
      else highEnergy += avg;
    }

    const centroidNorm = totalMag > 0 ? Math.min(1.5, weightedFreqSum / totalMag / 2200) : 0.4;
    const lowMidRatio = midEnergy > 0.01 ? Math.min(2, lowEnergy / midEnergy) : 1;
    const tilt = totalMag > 0 ? Math.min(1.5, (highEnergy + 0.01) / (lowEnergy + 0.2)) : 0.4;
    const pitch = estimatePitchHz();
    const pitchNorm = pitch > 0 ? Math.min(1.6, pitch / 180) : 0.85;

    const full = [...rawBands, centroidNorm, lowMidRatio, tilt, pitchNorm];
    return l2Normalize(full);
  };

  const cleanup = () => {
    try {
      source.disconnect();
      analyser.disconnect();
      void audioContext.close();
    } catch {
      // Ignore already-closed AudioContext
    }
  };

  return {
    audioContext,
    analyser,
    getSpectrumBands,
    getRmsEnergy,
    estimatePitchHz,
    extractFrameFeatureVector,
    cleanup,
  };
}

export function l2Normalize(vec: number[]): number[] {
  const norm = Math.sqrt(vec.reduce((sum, val) => sum + val * val, 0)) || 1;
  return vec.map((val) => val / norm);
}

export function averageAndNormalizeEmbeddings(frames: number[][]): number[] {
  if (frames.length === 0) return [];
  const dims = frames[0].length;
  const accum = new Array<number>(dims).fill(0);
  for (const frame of frames) {
    for (let i = 0; i < dims; i++) {
      accum[i] += frame[i] || 0;
    }
  }
  return l2Normalize(accum);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA * normB);
  return denom > 0 ? Math.max(0, Math.min(1, dot / denom)) : 0;
}

export function matchVoiceProfile(
  embedding: number[],
  profiles: VoiceProfile[],
  includeDemoSeeds = false
): SpeakerMatchResult {
  const candidates = includeDemoSeeds
    ? profiles
    : profiles.filter((p) => !p.isDemoSeed && p.embedding.length === embedding.length);

  if (candidates.length === 0) {
    return { status: 'no_profiles', profile: null, similarity: 0 };
  }

  let bestProfile: VoiceProfile | null = null;
  let bestSim = 0;

  for (const profile of candidates) {
    const sim = cosineSimilarity(embedding, profile.embedding);
    if (sim > bestSim) {
      bestSim = sim;
      bestProfile = profile;
    }
  }

  if (bestProfile && bestSim >= 0.8) {
    return { status: 'matched', profile: bestProfile, similarity: bestSim };
  }
  if (bestProfile && bestSim >= 0.66) {
    return { status: 'uncertain', profile: bestProfile, similarity: bestSim };
  }
  return { status: 'unknown', profile: bestProfile, similarity: bestSim };
}

export function updateCentroidEmbedding(
  existing: number[],
  incoming: number[],
  weight = 0.14
): number[] {
  if (existing.length !== incoming.length) return incoming;
  const blended = existing.map((val, idx) => val * (1 - weight) + incoming[idx] * weight);
  return l2Normalize(blended);
}

export function analyzeProsody(
  energySamples: number[],
  pitchSamples: number[],
  durationSec: number
): VocalEmotionState {
  const avgEnergy =
    energySamples.length > 0
      ? energySamples.reduce((a, b) => a + b, 0) / energySamples.length
      : 0.04;

  const validPitches = pitchSamples.filter((p) => p > 70 && p < 380);
  const avgPitch =
    validPitches.length > 0
      ? Math.round(validPitches.reduce((a, b) => a + b, 0) / validPitches.length)
      : 145;

  let pitchSpread = 0;
  if (validPitches.length > 2) {
    const variance =
      validPitches.reduce((acc, p) => acc + (p - avgPitch) ** 2, 0) / validPitches.length;
    pitchSpread = Math.sqrt(variance);
  }

  let label: EmotionLabel = 'Neutro';
  let tempoNote = 'Cadência equilibrada';

  if (avgEnergy > 0.095 && pitchSpread > 22) {
    label = 'Animado';
    tempoNote = 'Energia alta e entonação expressiva';
  } else if (avgEnergy > 0.078 && durationSec > 0 && energySamples.length / durationSec > 12) {
    label = 'Acelerado';
    tempoNote = 'Ritmo rápido e intenso';
  } else if (avgEnergy < 0.035 && pitchSpread < 14) {
    label = 'Cansado';
    tempoNote = 'Voz baixa e cadência lenta';
  } else if (avgEnergy >= 0.035 && avgEnergy <= 0.075 && pitchSpread <= 20) {
    label = 'Calmo';
    tempoNote = 'Tom sereno e estável';
  }

  return {
    label,
    energy: Math.min(1, Number((avgEnergy * 6.5).toFixed(2))),
    pitchHz: avgPitch,
    tempoNote,
  };
}
