import { Injectable, signal } from '@angular/core';

export type ActivePlayerType = 'vocals' | null;

@Injectable({
  providedIn: 'root'
})
export class AudioPlayerService {
  private audioElements = new Map<string, HTMLAudioElement>();
  private audioContext: AudioContext | null = null;
  private analyserNode: AnalyserNode | null = null;
  private mediaSources = new Map<string, MediaElementAudioSourceNode>();

  readonly currentlyPlaying = signal<ActivePlayerType>(null);
  readonly vocalsCurrentTime = signal<number>(0);
  readonly vocalsDuration = signal<number>(0);
  readonly vocalsVolume = signal<number>(1);
  readonly isMuted = signal<{ vocals: boolean }>({ vocals: false });

  // Frequency analysis data for canvas waveform visualization
  private frequencyData = new Uint8Array(64);

  getAnalyserData(): Uint8Array {
    if (this.analyserNode && this.currentlyPlaying()) {
      this.analyserNode.getByteFrequencyData(this.frequencyData);
    } else {
      this.frequencyData.fill(0);
    }
    return this.frequencyData;
  }

  private initAudioContext(): AudioContext {
    if (!this.audioContext || this.audioContext.state === 'closed') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioContext = new AudioCtx();
      this.analyserNode = this.audioContext.createAnalyser();
      this.analyserNode.fftSize = 128;
      this.analyserNode.connect(this.audioContext.destination);
    }
    if (this.audioContext.state === 'suspended') {
      this.audioContext.resume();
    }
    return this.audioContext;
  }

  registerPlayer(type: 'vocals', audioElement: HTMLAudioElement): void {
    // Release previous if any
    const existing = this.audioElements.get(type);
    if (existing) {
      existing.pause();
      existing.src = '';
    }

    this.audioElements.set(type, audioElement);

    audioElement.addEventListener('timeupdate', () => {
      this.vocalsCurrentTime.set(audioElement.currentTime);
    });

    audioElement.addEventListener('loadedmetadata', () => {
      this.vocalsDuration.set(audioElement.duration || 0);
    });

    audioElement.addEventListener('ended', () => {
      if (this.currentlyPlaying() === type) {
        this.currentlyPlaying.set(null);
      }
    });

    audioElement.addEventListener('pause', () => {
      if (this.currentlyPlaying() === type) {
        this.currentlyPlaying.set(null);
      }
    });

    // Hook to Web Audio Analyser
    try {
      const ctx = this.initAudioContext();
      if (!this.mediaSources.has(type) && this.analyserNode) {
        const source = ctx.createMediaElementSource(audioElement);
        source.connect(this.analyserNode);
        this.mediaSources.set(type, source);
      }
    } catch {
      // Direct element playback fallback
    }
  }

  switchTrackSource(type: 'vocals', newSrc: string): void {
    const audio = this.audioElements.get(type);
    if (!audio) return;
    const wasPlaying = this.currentlyPlaying() === type;
    audio.pause();
    audio.src = newSrc;
    audio.currentTime = 0;
    this.vocalsCurrentTime.set(0);
    audio.load();
    if (wasPlaying) {
      audio.play().then(() => {
        this.currentlyPlaying.set(type);
      }).catch(() => {
        this.currentlyPlaying.set(null);
      });
    }
  }

  togglePlay(type: 'vocals'): void {
    const audio = this.audioElements.get(type);
    if (!audio) return;

    if (this.currentlyPlaying() === type) {
      audio.pause();
      this.currentlyPlaying.set(null);
      return;
    }

    this.initAudioContext();

    audio.play().then(() => {
      this.currentlyPlaying.set(type);
    }).catch(err => {
      console.warn('Playback error:', err);
      this.currentlyPlaying.set(null);
    });
  }

  seek(type: 'vocals', seconds: number): void {
    const audio = this.audioElements.get(type);
    if (!audio) return;
    audio.currentTime = Math.max(0, Math.min(seconds, audio.duration || 0));
    this.vocalsCurrentTime.set(audio.currentTime);
  }

  setVolume(type: 'vocals', volume: number): void {
    const audio = this.audioElements.get(type);
    const clamped = Math.max(0, Math.min(1, volume));
    if (audio) {
      audio.volume = clamped;
    }
    this.vocalsVolume.set(clamped);
  }

  stopAll(): void {
    for (const audio of this.audioElements.values()) {
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {}
    }
    this.currentlyPlaying.set(null);
    this.vocalsCurrentTime.set(0);
  }

  releaseAll(): void {
    this.stopAll();
    for (const audio of this.audioElements.values()) {
      try {
        audio.removeAttribute('src');
        audio.load();
      } catch {}
    }
    this.audioElements.clear();
    this.mediaSources.clear();

    if (this.audioContext && this.audioContext.state !== 'closed') {
      try {
        this.audioContext.close();
      } catch {}
      this.audioContext = null;
      this.analyserNode = null;
    }
  }
}
