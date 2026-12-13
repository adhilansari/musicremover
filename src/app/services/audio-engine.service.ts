import { Injectable, signal, inject } from '@angular/core';
import {
  ProcessingEngineType,
  ProcessingStatus,
  OutputFormat,
  SeparationResult,
  EngineHealth,
  AudioTrackResult
} from '../models/audio.models';

import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class AudioEngineService {
  get backendApiUrl(): string {
    if (typeof window !== 'undefined') {
      const customUrl = localStorage.getItem('purestem_backend_url');
      if (customUrl && customUrl.trim()) {
        return customUrl.trim().replace(/\/+$/, '');
      }
    }
    return environment.apiUrl;
  }

  setCustomBackendUrl(url: string | null): void {
    if (typeof window !== 'undefined') {
      if (!url || !url.trim()) {
        localStorage.removeItem('purestem_backend_url');
      } else {
        localStorage.setItem('purestem_backend_url', url.trim().replace(/\/+$/, ''));
      }
      this.checkBackendHealth();
    }
  }

  private worker: Worker | null = null;
  private pollTimeoutId: number | null = null;
  private pollCancelled = false;
  private readonly resumableStorageKey = 'purestem_resumable_job';

  readonly activeEngine = signal<ProcessingEngineType>('local-ai');
  readonly backendHealth = signal<EngineHealth>({
    status: 'offline',
    engineName: 'Checking engine...',
    isAvailable: false
  });

  readonly processingStatus = signal<ProcessingStatus>('idle');
  readonly progressPercentage = signal<number>(0);
  readonly currentStage = signal<string>('');
  readonly errorMessage = signal<string | null>(null);
  readonly activeJobId = signal<string | null>(null);
  readonly resumableJob = signal<{ jobId: string; format: OutputFormat; title: string; backendUrl: string } | null>(null);

  constructor() {
    this.restoreResumableJob();
    this.checkBackendHealth();
    // Heartbeat every 5 seconds to automatically detect when backend becomes available
    if (typeof window !== 'undefined') {
      window.setInterval(() => {
        if (!this.backendHealth().isAvailable) {
          this.checkBackendHealth();
        }
      }, 5000);
    }
  }

  async checkBackendHealth(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(`${this.backendApiUrl}/api/health`, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        this.backendHealth.set({
          status: 'ready',
          engineName: data.engine || 'HTDemucs Transformer',
          device: data.device,
          torchVersion: data.torch_version,
          isAvailable: true
        });
        // Always prioritize the Demucs AI engine when backend is running
        this.activeEngine.set('local-ai');
        return true;
      }
    } catch {
      // Backend not running or unreachable
    }

    this.backendHealth.set({
      status: 'offline',
      engineName: 'In-Browser DSP Audio Engine',
      isAvailable: false
    });

    // Fallback active engine to in-browser if backend is offline
    if (this.activeEngine() === 'local-ai') {
      this.activeEngine.set('in-browser');
    }
    return false;
  }

  setEngine(engine: ProcessingEngineType): void {
    this.activeEngine.set(engine);
  }

  async separateAudio(file: File, format: OutputFormat = 'wav'): Promise<SeparationResult> {
    this.errorMessage.set(null);
    this.processingStatus.set('validating');
    this.progressPercentage.set(5);
    this.currentStage.set('Validating Audio Stream');

    const engineToUse = this.activeEngine();

    if (engineToUse === 'local-ai') {
      return this.separateWithBackend(file, format);
    } else {
      return this.separateWithBrowserWorker(file, format);
    }
  }

  async separateYouTube(url: string, format: OutputFormat = 'wav', songTitle?: string): Promise<SeparationResult> {
    this.errorMessage.set(null);
    this.processingStatus.set('validating');
    this.progressPercentage.set(5);
    this.currentStage.set('Connecting to YouTube Audio Stream');

    const res = await fetch(`${this.backendApiUrl}/api/jobs/youtube`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, format, title: songTitle })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed to initialize YouTube separation' }));
      throw new Error(err.detail || 'Could not process YouTube link.');
    }

    const { job_id } = await res.json();
    const title = songTitle || 'YouTube Song';
    this.saveResumableJob(job_id, format, title);
    this.activeJobId.set(job_id);
    this.processingStatus.set('processing');

    return this.pollJobCompletion(job_id, format, title);
  }

  async resumeJob(jobId: string, format: OutputFormat, fallbackName: string): Promise<SeparationResult> {
    this.errorMessage.set(null);
    this.activeJobId.set(jobId);
    this.processingStatus.set('processing');
    this.currentStage.set('Reconnecting to Backend Task');
    return this.pollJobCompletion(jobId, format, fallbackName);
  }

  clearResumableJob(): void {
    this.resumableJob.set(null);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(this.resumableStorageKey);
      } catch {}
    }
  }

  private saveResumableJob(jobId: string, format: OutputFormat, title: string): void {
    const info = { jobId, format, title, backendUrl: this.backendApiUrl };
    this.resumableJob.set(info);
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(this.resumableStorageKey, JSON.stringify(info));
      } catch {}
    }
  }

  private restoreResumableJob(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(this.resumableStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.jobId === 'string' && parsed.backendUrl === this.backendApiUrl) {
        this.resumableJob.set(parsed);
      }
    } catch {}
  }

  private async separateWithBackend(file: File, format: OutputFormat): Promise<SeparationResult> {
    const formData = new FormData();
    formData.append('file', file);

    this.processingStatus.set('loading-model');
    this.currentStage.set('Initializing AI Music Engine');
    this.progressPercentage.set(10);

    const uploadRes = await fetch(`${this.backendApiUrl}/api/jobs`, {
      method: 'POST',
      body: formData
    });

    if (!uploadRes.ok) {
      const err = await uploadRes.json().catch(() => ({ detail: 'Failed to upload audio' }));
      throw new Error(err.detail || 'Audio processing server rejected the request.');
    }

    const { job_id } = await uploadRes.json();
    this.saveResumableJob(job_id, format, file.name);
    this.activeJobId.set(job_id);
    this.processingStatus.set('processing');

    return this.pollJobCompletion(job_id, format, file.name);
  }

  private pollJobCompletion(job_id: string, format: OutputFormat, fallbackName: string): Promise<SeparationResult> {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      let transientErrors = 0;
      const maxTransientErrors = 12;
      this.pollCancelled = false;

      const scheduleNext = (delayMs: number) => {
        if (this.pollCancelled) return;
        this.pollTimeoutId = window.setTimeout(pollOnce, delayMs);
      };

      const onVisibilityChange = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible' && !this.pollCancelled) {
          transientErrors = 0;
          if (this.pollTimeoutId !== null) {
            clearTimeout(this.pollTimeoutId);
            this.pollTimeoutId = null;
          }
          scheduleNext(150);
        }
      };

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', onVisibilityChange);
      }

      const cleanupListeners = () => {
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', onVisibilityChange);
        }
      };

      const pollOnce = async () => {
        if (this.pollCancelled) {
          cleanupListeners();
          return;
        }
        try {
          const controller = new AbortController();
          const reqTimeout = window.setTimeout(() => controller.abort(), 8000);
          let statusRes: Response;
          try {
            statusRes = await fetch(`${this.backendApiUrl}/api/jobs/${job_id}`, {
              signal: controller.signal,
              cache: 'no-store'
            });
          } finally {
            clearTimeout(reqTimeout);
          }

          if (this.pollCancelled) {
            cleanupListeners();
            return;
          }

          if (statusRes.status === 404) {
            this.clearResumableJob();
            throw new Error(
              'Lost connection to processing task (server restarted or job expired). ' +
              'If using a 512 MB free cloud server, try a shorter track or run locally for full memory.'
            );
          }
          if (!statusRes.ok) {
            transientErrors += 1;
            if (transientErrors >= maxTransientErrors) {
              throw new Error(
                `Lost connection to processing task (HTTP ${statusRes.status} — server timed out or restarted from memory limits). ` +
                'Use a 16 GB backend (Hugging Face Spaces), switch to In-Browser DSP, or connect a local backend via Server URL.'
              );
            }
            scheduleNext(2000);
            return;
          }
          transientErrors = 0;

          const job = await statusRes.json();
          const rawProgress = Number(job.progress || 0);
          if (job.status !== 'completed') {
            // Reserve 92% -> 100% for downloading the separated stem files cleanly
            this.progressPercentage.set(Math.min(92, rawProgress));
            this.currentStage.set(job.stage || 'Processing');
          }

          if (job.status === 'completed') {
            this.clearPolling();
            this.progressPercentage.set(94);
            this.currentStage.set('Downloading Separated Stems (0/3)');

            const fetchStemBlob = async (url: string, required: boolean): Promise<Blob | undefined> => {
              const dlController = new AbortController();
              const dlTimeout = window.setTimeout(() => dlController.abort(), 90000);
              try {
                const res = await fetch(url, { signal: dlController.signal, cache: 'no-store' });
                if (!res.ok) {
                  if (required) {
                    throw new Error(`Failed to download stem (HTTP ${res.status}). Click Resume/Retry to recover your completed stems.`);
                  }
                  return undefined;
                }
                return await res.blob();
              } catch (err) {
                if (required) throw err;
                return undefined;
              } finally {
                clearTimeout(dlTimeout);
              }
            };

            let completedDownloads = 0;
            const markStemDone = <T>(promise: Promise<T>): Promise<T> =>
              promise.then((val) => {
                completedDownloads += 1;
                this.progressPercentage.set(Math.min(99, 94 + completedDownloads * 2));
                this.currentStage.set(`Downloading Separated Stems (${completedDownloads}/3)`);
                return val;
              });

            // Download only the selected format stems concurrently in parallel.
            // ZIP bundles are generated instantaneously client-side via JSZip, and Original audio
            // is fetched on-demand only if the user clicks "Download Original (Unedited)".
            const [vocalsBlob, vocalsTrimmedBlob, instBlob] = await Promise.all([
              markStemDone(fetchStemBlob(`${this.backendApiUrl}/api/jobs/${job_id}/stream/vocals?format=${format}`, true)),
              markStemDone(fetchStemBlob(`${this.backendApiUrl}/api/jobs/${job_id}/stream/vocals_trimmed?format=${format}`, false)),
              markStemDone(fetchStemBlob(`${this.backendApiUrl}/api/jobs/${job_id}/stream/instrumental?format=${format}`, true)),
            ]);

            if (!vocalsBlob || !instBlob) {
              throw new Error('Could not retrieve completed stems from server.');
            }

            this.progressPercentage.set(100);
            this.currentStage.set('Finalizing Workspace');

            const vocalsUrl = URL.createObjectURL(vocalsBlob);
            const vocalsTrimmedUrl = vocalsTrimmedBlob ? URL.createObjectURL(vocalsTrimmedBlob) : undefined;
            const instUrl = URL.createObjectURL(instBlob);

            const durationSec = job.duration || (Date.now() - startTime) / 1000;
            const trimmedDurationSec = job.trimmed_duration || durationSec;
            const hasTrimmedGaps = job.has_trimmed_gaps || (durationSec - trimmedDurationSec > 1.0);
            const savedGapSeconds = Math.max(0, Math.round(durationSec - trimmedDurationSec));
            const displayName = job.filename || fallbackName;

            const result: SeparationResult = {
              jobId: job_id,
              engine: 'local-ai',
              sourceFilename: displayName,
              duration: durationSec,
              trimmedDuration: trimmedDurationSec,
              savedGapSeconds,
              hasTrimmedGaps,
              vocals: {
                trackType: 'vocals',
                title: `${this.stripExtension(displayName)} — Vocals (Original Timing)`,
                blobUrl: vocalsUrl,
                blob: vocalsBlob,
                format,
                duration: durationSec
              },
              vocalsTrimmed: (vocalsTrimmedBlob && vocalsTrimmedUrl) ? {
                trackType: 'vocals_trimmed',
                title: `${this.stripExtension(displayName)} — Vocals (Gap-Trimmed)`,
                blobUrl: vocalsTrimmedUrl,
                blob: vocalsTrimmedBlob,
                format,
                duration: trimmedDurationSec
              } : undefined,
              instrumental: {
                trackType: 'instrumental',
                title: `${this.stripExtension(displayName)} — Instrumental`,
                blobUrl: instUrl,
                blob: instBlob,
                format,
                duration: durationSec
              },
              createdAt: Date.now()
            };

            this.clearResumableJob();
            cleanupListeners();
            this.processingStatus.set('completed');
            resolve(result);
          } else if (job.status === 'failed') {
            this.clearPolling();
            this.clearResumableJob();
            cleanupListeners();
            this.processingStatus.set('failed');
            this.errorMessage.set(job.error || 'Separation failed');
            reject(new Error(job.error || 'Audio separation failed.'));
          } else if (job.status === 'cancelled') {
            this.clearPolling();
            this.clearResumableJob();
            cleanupListeners();
            this.processingStatus.set('cancelled');
            reject(new Error('Job was cancelled.'));
          } else {
            scheduleNext(1500);
          }
        } catch (err) {
          const isAbortOrNetwork = err instanceof DOMException || err instanceof TypeError;
          if (isAbortOrNetwork && !this.pollCancelled) {
            transientErrors += 1;
            if (transientErrors < maxTransientErrors) {
              scheduleNext(2000);
              return;
            }
          }
          this.clearPolling();
          cleanupListeners();
          this.processingStatus.set('failed');
          const msg = err instanceof Error ? err.message : 'Separation error occurred';
          this.errorMessage.set(msg);
          reject(err);
        }
      };

      scheduleNext(700);
    });
  }

  private async separateWithBrowserWorker(file: File, format: OutputFormat): Promise<SeparationResult> {
    this.processingStatus.set('loading-model');
    this.currentStage.set('Decoding Audio Buffer with Web Audio');
    this.progressPercentage.set(10);

    // Decode audio in browser
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const arrayBuffer = await file.arrayBuffer();

    let audioBuffer: AudioBuffer;
    try {
      audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    } catch {
      await ctx.close();
      throw new Error('Browser was unable to decode this audio format. Please try WAV or MP3.');
    }

    const duration = audioBuffer.duration;
    const sampleRate = audioBuffer.sampleRate;
    const leftChannel = audioBuffer.getChannelData(0);
    const rightChannel = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : leftChannel;

    await ctx.close();

    this.processingStatus.set('processing');
    this.currentStage.set('Initializing Web Worker DSP');

    return new Promise((resolve, reject) => {
      try {
        this.worker = new Worker(new URL('../workers/audio-separator.worker', import.meta.url), {
          type: 'module'
        });

        this.worker.onmessage = (event: MessageEvent) => {
          const data = event.data;
          if (!data) return;

          if (data.type === 'progress') {
            this.progressPercentage.set(data.progress);
            this.currentStage.set(data.stage);
          } else if (data.type === 'completed') {
            const vocalsBlob = new Blob([data.vocalsWav], { type: 'audio/wav' });
            const vocalsTrimmedBlob = data.vocalsTrimmedWav ? new Blob([data.vocalsTrimmedWav], { type: 'audio/wav' }) : undefined;
            const instBlob = new Blob([data.instrumentalWav], { type: 'audio/wav' });

            const vocalsUrl = URL.createObjectURL(vocalsBlob);
            const vocalsTrimmedUrl = vocalsTrimmedBlob ? URL.createObjectURL(vocalsTrimmedBlob) : undefined;
            const instUrl = URL.createObjectURL(instBlob);

            const trimmedDur = data.trimmedDuration || duration;
            const hasTrimmed = data.hasTrimmedGaps || (duration - trimmedDur > 1.0);
            const savedSec = Math.max(0, Math.round(duration - trimmedDur));

            const result: SeparationResult = {
              jobId: `browser-${Date.now()}`,
              engine: 'in-browser',
              sourceFilename: file.name,
              duration: duration,
              trimmedDuration: trimmedDur,
              savedGapSeconds: savedSec,
              hasTrimmedGaps: hasTrimmed,
              vocals: {
                trackType: 'vocals',
                title: `${this.stripExtension(file.name)} — Vocals (Original Timing)`,
                blobUrl: vocalsUrl,
                blob: vocalsBlob,
                format: 'wav',
                duration
              },
              vocalsTrimmed: (vocalsTrimmedBlob && vocalsTrimmedUrl) ? {
                trackType: 'vocals_trimmed',
                title: `${this.stripExtension(file.name)} — Vocals (Gap-Trimmed)`,
                blobUrl: vocalsTrimmedUrl,
                blob: vocalsTrimmedBlob,
                format: 'wav',
                duration: trimmedDur
              } : undefined,
              instrumental: {
                trackType: 'instrumental',
                title: `${this.stripExtension(file.name)} — Instrumental`,
                blobUrl: instUrl,
                blob: instBlob,
                format: 'wav',
                duration
              },
              original: {
                trackType: 'original',
                title: `${this.stripExtension(file.name)} — Original Audio`,
                blobUrl: URL.createObjectURL(file),
                blob: file,
                format: (file.name.split('.').pop()?.toLowerCase() || 'wav') as OutputFormat,
                duration
              },
              createdAt: Date.now()
            };

            this.terminateWorker();
            this.processingStatus.set('completed');
            resolve(result);
          } else if (data.type === 'cancelled') {
            this.terminateWorker();
            this.processingStatus.set('cancelled');
            reject(new Error('Processing cancelled.'));
          } else if (data.type === 'error') {
            this.terminateWorker();
            this.processingStatus.set('failed');
            this.errorMessage.set(data.error);
            reject(new Error(data.error));
          }
        };

        this.worker.onerror = (err) => {
          this.terminateWorker();
          this.processingStatus.set('failed');
          this.errorMessage.set(err.message || 'Worker processing error');
          reject(err);
        };

        // Post audio channel arrays to worker
        this.worker.postMessage({
          action: 'separate',
          leftChannel,
          rightChannel,
          sampleRate
        });

      } catch (err) {
        this.terminateWorker();
        this.processingStatus.set('failed');
        reject(err);
      }
    });
  }

  async cancelCurrentJob(): Promise<void> {
    this.clearPolling();

    const jobId = this.activeJobId();
    if (jobId && this.activeEngine() === 'local-ai') {
      try {
        await fetch(`${this.backendApiUrl}/api/jobs/${jobId}`, { method: 'DELETE' });
      } catch {}
    }

    if (this.worker) {
      this.worker.postMessage({ action: 'cancel' });
      this.terminateWorker();
    }

    this.clearResumableJob();
    this.activeJobId.set(null);
    this.processingStatus.set('cancelled');
    this.currentStage.set('Processing Cancelled');
  }

  private clearPolling(): void {
    this.pollCancelled = true;
    if (this.pollTimeoutId !== null) {
      clearTimeout(this.pollTimeoutId);
      this.pollTimeoutId = null;
    }
  }

  private terminateWorker(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  private stripExtension(filename: string): string {
    const idx = filename.lastIndexOf('.');
    return idx !== -1 ? filename.substring(0, idx) : filename;
  }
}
