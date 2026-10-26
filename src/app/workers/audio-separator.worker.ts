/// <reference lib="webworker" />

// Helper: Create 16-bit PCM WAV file from Float32Array stereo channels
function encodeWAV(left: Float32Array, right: Float32Array, sampleRate: number): ArrayBuffer {
  const numChannels = 2;
  const numSamples = left.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;
  const headerSize = 44;
  const totalSize = headerSize + dataSize;

  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);

  // Write RIFF header
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(view, 8, 'WAVE');

  // Write fmt subchunk
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true);  // AudioFormat (1 for PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample (16 bits)

  // Write data subchunk
  writeString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // Interleave and write 16-bit PCM samples with soft clipping
  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    // Clamp Left
    let sL = Math.max(-1, Math.min(1, left[i]));
    view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7fff, true);
    offset += 2;

    // Clamp Right
    let sR = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7fff, true);
    offset += 2;
  }

  return buffer;
}

function writeString(view: DataView, offset: number, string: string): void {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

function applyGentleVocalGate(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  thresholdDb: number = -46.0
): void {
  const len = left.length;
  const linearThresh = Math.pow(10, thresholdDb / 20);
  const alphaAttack = Math.exp(-1.0 / (sampleRate * 0.01)); // 10ms
  const alphaRelease = Math.exp(-1.0 / (sampleRate * 0.08)); // 80ms

  let env = 0;
  for (let i = 0; i < len; i++) {
    const mono = Math.abs(left[i] + right[i]) * 0.5;
    if (mono > env) {
      env = alphaAttack * env + (1.0 - alphaAttack) * mono;
    } else {
      env = alphaRelease * env + (1.0 - alphaRelease) * mono;
    }
    const gainRatio = Math.min(1.0, Math.max(0.0, env / (linearThresh + 1e-7)));
    const gain = Math.pow(gainRatio, 1.5);
    left[i] *= gain;
    right[i] *= gain;
  }
}

function removeLongVocalGaps(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  thresholdDb: number = -42.0,
  minGapSec: number = 2.0,
  targetGapSec: number = 0.8
): { left: Float32Array; right: Float32Array; duration: number; hasTrimmed: boolean } {
  const totalSamples = left.length;
  const frameLen = Math.floor(0.04 * sampleRate); // 40ms
  const hopLen = Math.floor(0.02 * sampleRate);   // 20ms
  const numFrames = Math.floor((totalSamples - frameLen) / hopLen) + 1;

  if (numFrames < 10) {
    return { left, right, duration: totalSamples / sampleRate, hasTrimmed: false };
  }

  // Calculate RMS per frame
  const isSilent: boolean[] = new Array(numFrames);
  for (let i = 0; i < numFrames; i++) {
    const st = i * hopLen;
    let sumSq = 0;
    for (let j = 0; j < frameLen; j++) {
      const idx = st + j;
      const mono = 0.5 * (left[idx] + right[idx]);
      sumSq += mono * mono;
    }
    const rms = Math.sqrt(sumSq / frameLen + 1e-9);
    const db = 20.0 * Math.log10(rms);
    isSilent[i] = db < thresholdDb;
  }

  // Identify contiguous silent intervals
  const silentIntervals: [number, number][] = [];
  let inSilent = false;
  let startF = 0;
  for (let i = 0; i < numFrames; i++) {
    if (isSilent[i] && !inSilent) {
      inSilent = true;
      startF = i;
    } else if (!isSilent[i] && inSilent) {
      inSilent = false;
      silentIntervals.push([startF, i]);
    }
  }
  if (inSilent) {
    silentIntervals.push([startF, numFrames]);
  }

  const minFrames = Math.floor(minGapSec / (hopLen / sampleRate));
  const keepFrames = Math.floor(targetGapSec / (hopLen / sampleRate));

  const keepRegions: [number, number][] = [];
  let currentPos = 0;

  for (const [sStart, sEnd] of silentIntervals) {
    const gapFrames = sEnd - sStart;
    if (gapFrames >= minFrames) {
      const gapKeepStartFrame = sStart + Math.floor(keepFrames / 2);
      const gapCutEndFrame = sEnd - Math.floor(keepFrames / 2);

      const gapCutStartSample = gapKeepStartFrame * hopLen;
      const gapCutEndSample = Math.min(totalSamples, gapCutEndFrame * hopLen);

      if (gapCutStartSample > currentPos) {
        keepRegions.push([currentPos, gapCutStartSample]);
      }
      currentPos = gapCutEndSample;
    }
  }

  if (currentPos < totalSamples) {
    keepRegions.push([currentPos, totalSamples]);
  }

  if (keepRegions.length <= 1 && (!keepRegions[0] || keepRegions[0][1] === totalSamples)) {
    return { left, right, duration: totalSamples / sampleRate, hasTrimmed: false };
  }

  let trimmedLength = 0;
  for (const [st, en] of keepRegions) {
    trimmedLength += (en - st);
  }

  const outLeft = new Float32Array(trimmedLength);
  const outRight = new Float32Array(trimmedLength);
  const fadeLen = Math.floor(0.02 * sampleRate); // 20ms crossfade

  let writePos = 0;
  for (let idx = 0; idx < keepRegions.length; idx++) {
    const [st, en] = keepRegions[idx];
    const segLen = en - st;
    outLeft.set(left.subarray(st, en), writePos);
    outRight.set(right.subarray(st, en), writePos);

    if (segLen > fadeLen * 2) {
      // Fade in at start
      if (idx > 0) {
        for (let f = 0; f < fadeLen; f++) {
          const factor = 0.5 * (1.0 - Math.cos((f / fadeLen) * Math.PI));
          outLeft[writePos + f] *= factor;
          outRight[writePos + f] *= factor;
        }
      }
      // Fade out at end
      if (idx < keepRegions.length - 1) {
        for (let f = 0; f < fadeLen; f++) {
          const factor = 0.5 * (1.0 + Math.cos((f / fadeLen) * Math.PI));
          const targetIdx = writePos + segLen - fadeLen + f;
          outLeft[targetIdx] *= factor;
          outRight[targetIdx] *= factor;
        }
      }
    }

    writePos += segLen;
  }

  return {
    left: outLeft,
    right: outRight,
    duration: trimmedLength / sampleRate,
    hasTrimmed: true
  };
}

// Standard 2nd order Biquad IIR Filter for audio processing
class BiquadFilter {
  private b0 = 0; private b1 = 0; private b2 = 0;
  private a1 = 0; private a2 = 0;
  private x1 = 0; private x2 = 0;
  private y1 = 0; private y2 = 0;

  static createHighPass(sampleRate: number, cutoffHz: number, q: number = 0.707): BiquadFilter {
    const filter = new BiquadFilter();
    const w0 = 2 * Math.PI * cutoffHz / sampleRate;
    const cosW = Math.cos(w0);
    const sinW = Math.sin(w0);
    const alpha = sinW / (2 * q);

    const a0 = 1 + alpha;
    filter.b0 = ((1 + cosW) / 2) / a0;
    filter.b1 = (-(1 + cosW)) / a0;
    filter.b2 = ((1 + cosW) / 2) / a0;
    filter.a1 = (-2 * cosW) / a0;
    filter.a2 = (1 - alpha) / a0;
    return filter;
  }

  static createLowPass(sampleRate: number, cutoffHz: number, q: number = 0.707): BiquadFilter {
    const filter = new BiquadFilter();
    const w0 = 2 * Math.PI * cutoffHz / sampleRate;
    const cosW = Math.cos(w0);
    const sinW = Math.sin(w0);
    const alpha = sinW / (2 * q);

    const a0 = 1 + alpha;
    filter.b0 = ((1 - cosW) / 2) / a0;
    filter.b1 = (1 - cosW) / a0;
    filter.b2 = ((1 - cosW) / 2) / a0;
    filter.a1 = (-2 * cosW) / a0;
    filter.a2 = (1 - alpha) / a0;
    return filter;
  }

  process(sample: number): number {
    const y = this.b0 * sample + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = sample;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

// In-worker cancel flag
let isCancelled = false;

addEventListener('message', async (event: MessageEvent) => {
  const data = event.data;
  if (!data) return;

  if (data.action === 'cancel') {
    isCancelled = true;
    postMessage({ type: 'cancelled' });
    return;
  }

  if (data.action === 'separate') {
    isCancelled = false;
    const { leftChannel, rightChannel, sampleRate } = data;

    if (!leftChannel || leftChannel.length === 0) {
      postMessage({ type: 'error', error: 'Invalid or empty audio buffer' });
      return;
    }

    try {
      const length = leftChannel.length;
      postMessage({ type: 'progress', progress: 10, stage: 'Analyzing Audio Frequencies' });

      const vocalsLeft = new Float32Array(length);
      const vocalsRight = new Float32Array(length);
      const instLeft = new Float32Array(length);
      const instRight = new Float32Array(length);

      const hasRight = rightChannel && rightChannel.length === length;
      const right = hasRight ? rightChannel : leftChannel;

      // Vocal formant filters:
      // High-pass at 130 Hz strips kick drums, sub-bass, and low rumble from vocals
      const hpFilterL = BiquadFilter.createHighPass(sampleRate, 130, 0.707);
      const hpFilterR = BiquadFilter.createHighPass(sampleRate, 130, 0.707);

      // Low-pass at 5200 Hz strips cymbals, hi-hats, and synth sparkles from vocals
      const lpFilterL = BiquadFilter.createLowPass(sampleRate, 5200, 0.707);
      const lpFilterR = BiquadFilter.createLowPass(sampleRate, 5200, 0.707);

      const blockSize = 4096;
      const totalBlocks = Math.ceil(length / blockSize);

      postMessage({ type: 'progress', progress: 20, stage: 'Removing Music & Isolating Vocals' });

      for (let b = 0; b < totalBlocks; b++) {
        if (isCancelled) return;

        const start = b * blockSize;
        const end = Math.min(start + blockSize, length);

        for (let i = start; i < end; i++) {
          const l = leftChannel[i];
          const r = right[i];

          const mid = 0.5 * (l + r);
          const side = 0.5 * (l - r);

          // Center-Channel vocal correlation
          const diff = Math.abs(l - r);
          const sum = Math.abs(l + r) + 1e-6;
          const centerRatio = Math.max(0, 1.0 - (diff / sum));
          const vocalCoeff = Math.pow(centerRatio, 2.0);

          // Raw center vocal candidate
          const rawVocal = mid * vocalCoeff;

          // Bandpass filter to isolate human voice range (130Hz - 5200Hz)
          const filteredVocalL = lpFilterL.process(hpFilterL.process(rawVocal));
          const filteredVocalR = lpFilterR.process(hpFilterR.process(rawVocal));

          // Set isolated vocals
          vocalsLeft[i] = filteredVocalL * 1.15;
          vocalsRight[i] = filteredVocalR * 1.15;

          // Remove vocals to create pristine Instrumental accompaniment:
          // Subtract the filtered center vocal component from the original stereo signal
          instLeft[i] = l - filteredVocalL * 0.98;
          instRight[i] = r - filteredVocalR * 0.98;
        }

        if (b % 30 === 0 || b === totalBlocks - 1) {
          const pct = Math.min(75, Math.round(20 + (b / totalBlocks) * 55));
          postMessage({
            type: 'progress',
            progress: pct,
            stage: `Filtering Stems (${Math.round((b / totalBlocks) * 100)}%)`
          });
        }
      }

      if (isCancelled) return;

      postMessage({ type: 'progress', progress: 80, stage: 'Trimming Non-Vocal Breaks & Noise Bleed' });

      // Clean vocal stem with subtle noise gate to silence faint bleed during pauses
      applyGentleVocalGate(vocalsLeft, vocalsRight, sampleRate, -46.0);

      // Smart Vocal Gap Trimming: Shorten non-vocal instrumental pauses (>2s) to natural 0.8s breath pauses
      const trimmedResult = removeLongVocalGaps(vocalsLeft, vocalsRight, sampleRate, -42.0, 2.0, 0.8);

      postMessage({ type: 'progress', progress: 92, stage: 'Encoding Lossless PCM WAV Outputs' });

      const vocalsWavBuffer = encodeWAV(vocalsLeft, vocalsRight, sampleRate);
      const vocalsTrimmedWavBuffer = encodeWAV(trimmedResult.left, trimmedResult.right, sampleRate);
      const instWavBuffer = encodeWAV(instLeft, instRight, sampleRate);

      postMessage({
        type: 'completed',
        vocalsWav: vocalsWavBuffer,
        vocalsTrimmedWav: vocalsTrimmedWavBuffer,
        instrumentalWav: instWavBuffer,
        duration: length / sampleRate,
        trimmedDuration: trimmedResult.duration,
        hasTrimmedGaps: trimmedResult.hasTrimmed
      }, [vocalsWavBuffer, vocalsTrimmedWavBuffer, instWavBuffer]);

    } catch (err) {
      postMessage({ type: 'error', error: err instanceof Error ? err.message : String(err) });
    }
  }
});
