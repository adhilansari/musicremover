import { Injectable, signal } from '@angular/core';

export type ActivePlayerType = 'vocals' | 'instrumental' | null;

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
  readonly instrumentalCurrentTime = signal<number>(0);
  readonly vocalsDuration = signal<number>(0);
  readonly instrumentalDuration = signal<number>(0);
  readonly vocalsVolume = signal<number>(1);
  readonly instrumentalVolume = signal<number>(1);
  readonly isMuted = signal<{ vocals: boolean; instrumental: boolean }>({ vocals: false, instrumental: false });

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

  registerPlayer(type: 'vocals' | 'instrumental', audioElement: HTMLAudioElement): void {
    // Release previous if any
    const existing = this.audioElements.get(type);
    if (existing) {
      existing.pause();
      existing.src = '';
    }

    this.audioElements.set(type, audioElement);

    audioElement.addEventListener('timeupdate', () => {
      if (type === 'vocals') {
        this.vocalsCurrentTime.set(audioElement.currentTime);
      } else {
        this.instrumentalCurrentTime.set(audioElement.currentTime);
      }
    });

    audioElement.addEventListener('loadedmetadata', () => {
      if (type === 'vocals') {
        this.vocalsDuration.set(audioElement.duration || 0);
      } else {
        this.instrumentalDuration.set(audioElement.duration || 0);
      }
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

  switchTrackSource(type: 'vocals' | 'instrumental', newSrc: string): void {
    const audio = this.audioElements.get(type);
    if (!audio) return;
    const wasPlaying = this.currentlyPlaying() === type;
    audio.pause();
    audio.src = newSrc;
    audio.currentTime = 0;
    if (type === 'vocals') {
      this.vocalsCurrentTime.set(0);
    } else {
      this.instrumentalCurrentTime.set(0);
    }
    audio.load();
    if (wasPlaying) {
      audio.play().then(() => {
        this.currentlyPlaying.set(type);
      }).catch(() => {
        this.currentlyPlaying.set(null);
      });
    }
  }

  togglePlay(type: 'vocals' | 'instrumental'): void {
    const audio = this.audioElements.get(type);
    if (!audio) return;

    if (this.currentlyPlaying() === type) {
      audio.pause();
      this.currentlyPlaying.set(null);
      return;
    }

    // Stop other player first (Mutual exclusion)
    const otherType: 'vocals' | 'instrumental' = type === 'vocals' ? 'instrumental' : 'vocals';
    const otherAudio = this.audioElements.get(otherType);
    if (otherAudio && !otherAudio.paused) {
      otherAudio.pause();
    }

    this.initAudioContext();

    audio.play().then(() => {
      this.currentlyPlaying.set(type);
    }).catch(err => {
      console.warn('Playback error:', err);
      this.currentlyPlaying.set(null);
    });
  }

  seek(type: 'vocals' | 'instrumental', seconds: number): void {
    const audio = this.audioElements.get(type);
    if (!audio) return;
    audio.currentTime = Math.max(0, Math.min(seconds, audio.duration || 0));
    if (type === 'vocals') {
      this.vocalsCurrentTime.set(audio.currentTime);
    } else {
      this.instrumentalCurrentTime.set(audio.currentTime);
    }
  }

  setVolume(type: 'vocals' | 'instrumental', volume: number): void {
    const audio = this.audioElements.get(type);
    const clamped = Math.max(0, Math.min(1, volume));
    if (audio) {
      audio.volume = clamped;
    }
    if (type === 'vocals') {
      this.vocalsVolume.set(clamped);
    } else {
      this.instrumentalVolume.set(clamped);
    }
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
    this.instrumentalCurrentTime.set(0);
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
