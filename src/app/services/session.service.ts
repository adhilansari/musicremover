import { Injectable, signal, inject } from '@angular/core';
import {
  AudioSource,
  SeparationResult,
  OutputFormat,
  ProcessingStatus
} from '../models/audio.models';
import { AudioEngineService } from './audio-engine.service';
import { AudioPlayerService } from './audio-player.service';
import { LibraryService } from './library.service';

@Injectable({
  providedIn: 'root'
})
export class SessionService {
  private readonly audioEngine = inject(AudioEngineService);
  private readonly audioPlayer = inject(AudioPlayerService);
  private readonly libraryService = inject(LibraryService);

  // Active Session State
  readonly currentSource = signal<AudioSource | null>(null);
  readonly selectedFormat = signal<OutputFormat>('wav');
  readonly separationResult = signal<SeparationResult | null>(null);
  readonly isProcessing = signal<boolean>(false);
  readonly sessionError = signal<string | null>(null);
  readonly backgroundCompletedSongTitle = signal<string | null>(null);

  constructor() {
    // Register beforeunload handler to trigger cleanup if user navigates away or refreshes
    if (typeof window !== 'undefined') {
      window.addEventListener('beforeunload', () => {
        this.clearSession(true);
      });
    }
  }

  setAudioSource(source: AudioSource | null): void {
    this.sessionError.set(null);
    this.currentSource.set(source);
  }

  setSelectedFormat(format: OutputFormat): void {
    this.selectedFormat.set(format);
  }

  async startSeparation(): Promise<void> {
    const source = this.currentSource();
    if (!source) {
      this.sessionError.set('Please select an audio file or enter a YouTube link first.');
      return;
    }

    if (source.sourceType === 'file' && !source.file) {
      this.sessionError.set('Please select or upload a valid audio file.');
      return;
    }

    if (source.sourceType === 'youtube' && !source.youtubeUrl) {
      this.sessionError.set('Please enter a valid YouTube link.');
      return;
    }

    this.isProcessing.set(true);
    this.sessionError.set(null);
    this.backgroundCompletedSongTitle.set(null);

    try {
      let result: SeparationResult;
      if (source.sourceType === 'youtube' && source.youtubeUrl) {
        result = await this.audioEngine.separateYouTube(
          source.youtubeUrl,
          this.selectedFormat(),
          source.metadata.name
        );
      } else {
        result = await this.audioEngine.separateAudio(source.file!, this.selectedFormat());
      }
      this.separationResult.set(result);

      // Automatically persist separated stems (Tight Voice & Music) to Library
      try {
        const cleanTitle = (source.sourceType === 'youtube' && source.youtubeMetadata?.title)
          ? source.youtubeMetadata.title
          : (source.metadata?.name || result.sourceFilename);
        const thumb = source.youtubeMetadata?.thumbnailUrl;
        await this.libraryService.saveSeparation(result, cleanTitle, thumb);
        this.backgroundCompletedSongTitle.set(cleanTitle);
      } catch (saveErr) {
        console.warn('[PureStem] Auto-save to library notice:', saveErr);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Separation failed';
      this.sessionError.set(message);
    } finally {
      this.isProcessing.set(false);
    }
  }

  async resumeSeparation(): Promise<void> {
    const job = this.audioEngine.resumableJob();
    if (!job) {
      this.sessionError.set('No previous processing task is available to resume.');
      return;
    }

    this.isProcessing.set(true);
    this.sessionError.set(null);
    this.backgroundCompletedSongTitle.set(null);

    try {
      const result = await this.audioEngine.resumeJob(job.jobId, job.format, job.title);
      this.separationResult.set(result);

      const source = this.currentSource();
      try {
        const cleanTitle = (source?.sourceType === 'youtube' && source?.youtubeMetadata?.title)
          ? source.youtubeMetadata.title
          : (result.sourceFilename || job.title);
        const thumb = source?.youtubeMetadata?.thumbnailUrl;
        await this.libraryService.saveSeparation(result, cleanTitle, thumb);
        this.backgroundCompletedSongTitle.set(cleanTitle);
      } catch (saveErr) {
        console.warn('[PureStem] Auto-save to library notice:', saveErr);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not resume processing task';
      this.sessionError.set(message);
    } finally {
      this.isProcessing.set(false);
    }
  }

  async cancelProcessing(): Promise<void> {
    await this.audioEngine.cancelCurrentJob();
    this.isProcessing.set(false);
  }

  /**
   * Purges unwanted server files immediately following a successful download,
   * keeping the in-browser audio blobs active so playback and repeat downloads remain smooth.
   */
  async purgeServerJob(): Promise<void> {
    const currentResult = this.separationResult();
    if (currentResult && currentResult.engine === 'local-ai' && currentResult.jobId) {
      try {
        await fetch(`${this.audioEngine.backendApiUrl}/api/jobs/${currentResult.jobId}/cleanup`, {
          method: 'POST',
          keepalive: true
        });
      } catch {}
    }
  }

  /**
   * Complete Session Purge:
   * 1. Stops audio playback
   * 2. Cancels any running jobs / workers
   * 3. Releases all generated audio buffers & revokes all Blob URLs
   * 4. Closes Web Audio contexts
   * 5. Instructs backend to purge transient directory
   * 6. Clears all component signals
   */
  async clearSession(isUnloading: boolean = false): Promise<void> {
    if (!isUnloading) {
      this.audioEngine.clearResumableJob();
    }
    // 1. Stop audio playback and release contexts
    this.audioPlayer.releaseAll();

    // 2. Cancel active job if currently processing
    if (this.isProcessing()) {
      await this.audioEngine.cancelCurrentJob();
    }

    // 3. Revoke Blob URLs
    const currentResult = this.separationResult();
    if (currentResult) {
      if (currentResult.vocals?.blobUrl) {
        URL.revokeObjectURL(currentResult.vocals.blobUrl);
      }
      if (currentResult.vocalsTrimmed?.blobUrl) {
        URL.revokeObjectURL(currentResult.vocalsTrimmed.blobUrl);
      }
      if (currentResult.instrumental?.blobUrl) {
        URL.revokeObjectURL(currentResult.instrumental.blobUrl);
      }
      if (currentResult.zipBlobUrl) {
        URL.revokeObjectURL(currentResult.zipBlobUrl);
      }
      // Request backend cleanup if was processed on server
      if (currentResult.engine === 'local-ai' && currentResult.jobId && !isUnloading) {
        fetch(`${this.audioEngine.backendApiUrl}/api/jobs/${currentResult.jobId}`, {
          method: 'DELETE',
          keepalive: true
        }).catch(() => {});
      }
    }

    // 4. Reset Signals to clean initial state
    this.separationResult.set(null);
    this.currentSource.set(null);
    this.isProcessing.set(false);
    this.sessionError.set(null);
    this.backgroundCompletedSongTitle.set(null);
    this.audioEngine.processingStatus.set('idle');
    this.audioEngine.progressPercentage.set(0);
    this.audioEngine.currentStage.set('');
  }
}
