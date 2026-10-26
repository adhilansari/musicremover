import { Injectable, inject } from '@angular/core';
import { AudioMetadata, YouTubeMetadata } from '../models/audio.models';
import { AudioEngineService } from './audio-engine.service';

@Injectable({
  providedIn: 'root'
})
export class SourceValidationService {
  private readonly audioEngine = inject(AudioEngineService);
  private readonly supportedExtensions = ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus'];
  private readonly maxFileSizeBytes = 150 * 1024 * 1024; // 150 MB

  validateAudioFile(file: File): { isValid: boolean; error?: string } {
    if (!file) {
      return { isValid: false, error: 'No file provided.' };
    }

    const nameParts = file.name.split('.');
    const ext = nameParts.length > 1 ? nameParts[nameParts.length - 1].toLowerCase() : '';

    if (!this.supportedExtensions.includes(ext)) {
      return {
        isValid: false,
        error: `Unsupported file format (.${ext || 'unknown'}). Supported formats: ${this.supportedExtensions.join(', ').toUpperCase()}`
      };
    }

    if (file.size > this.maxFileSizeBytes) {
      return {
        isValid: false,
        error: `File is too large (${this.formatBytes(file.size)}). Maximum supported file size is 150 MB.`
      };
    }

    return { isValid: true };
  }

  async extractFileMetadata(file: File): Promise<AudioMetadata> {
    const formattedSize = this.formatBytes(file.size);
    let duration: number | undefined;
    let sampleRate: number | undefined;
    let channels: number | undefined;

    // Read audio duration using Web Audio API safely
    try {
      if (typeof window !== 'undefined' && (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const arrayBuffer = await file.slice(0, 10 * 1024 * 1024).arrayBuffer(); // Slice first 10MB to read header
        try {
          const buffer = await ctx.decodeAudioData(arrayBuffer);
          duration = buffer.duration;
          sampleRate = buffer.sampleRate;
          channels = buffer.numberOfChannels;
        } catch {
          // If partial slice decode fails, ignore; browser will decode full file on separation
        } finally {
          await ctx.close();
        }
      }
    } catch {
      // Graceful fallback
    }

    return {
      name: file.name,
      size: file.size,
      type: file.type || 'audio/*',
      duration,
      sampleRate,
      channels,
      formattedSize,
      formattedDuration: duration ? this.formatDuration(duration) : undefined
    };
  }

  validateYouTubeUrl(url: string): { isValid: boolean; videoId?: string; error?: string } {
    if (!url || typeof url !== 'string') {
      return { isValid: false, error: 'Please enter a valid YouTube URL.' };
    }

    const trimmed = url.trim();
    let videoId: string | null = null;

    try {
      const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
      if (parsed.hostname === 'youtu.be') {
        const id = parsed.pathname.slice(1).split('/')[0];
        if (id && id.length === 11) videoId = id;
      } else if (parsed.hostname.includes('youtube.com')) {
        if (parsed.pathname.startsWith('/shorts/')) {
          const id = parsed.pathname.replace('/shorts/', '').split('/')[0];
          if (id && id.length === 11) videoId = id;
        } else {
          const v = parsed.searchParams.get('v');
          if (v && v.length === 11) videoId = v;
        }
      }
    } catch {
      // Fallback regex
    }

    if (!videoId) {
      const match = trimmed.match(/(?:v=|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
      if (match && match[1]) {
        videoId = match[1];
      }
    }

    if (!videoId) {
      return {
        isValid: false,
        error: 'Invalid YouTube link. Please provide a standard YouTube, youtu.be, or YouTube Shorts URL.'
      };
    }

    return {
      isValid: true,
      videoId
    };
  }

  async fetchYouTubeMetadata(url: string, videoId: string): Promise<YouTubeMetadata> {
    // 1. Try querying backend inspect endpoint first (avoids browser CORS restrictions on YouTube oEmbed)
    try {
      const backendUrl = `${this.audioEngine.backendApiUrl}/api/youtube/inspect?url=${encodeURIComponent(url)}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(backendUrl, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        return await res.json();
      }
    } catch {
      // Backend unreachable or offline, continue to direct client attempt
    }

    // 2. Direct client oEmbed attempt
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
      const res = await fetch(oembedUrl);

      if (res.ok) {
        const data = await res.json();
        return {
          videoId,
          title: data.title || 'YouTube Video',
          authorName: data.author_name || 'Creator',
          thumbnailUrl: data.thumbnail_url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
          isAuthorizedForExtraction: false,
          statusMessage: "We couldn't access an authorized audio source for this video. Upload an audio file you have permission to process."
        };
      }
    } catch {
      // Fallback
    }

    // 3. Guaranteed graceful fallback with official YouTube thumbnail
    return {
      videoId,
      title: `YouTube Video (${videoId})`,
      authorName: 'YouTube Creator',
      thumbnailUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
      isAuthorizedForExtraction: false,
      statusMessage: "We couldn't access an authorized audio source for this video. Upload an audio file you have permission to process."
    };
  }

  formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  }

  formatDuration(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }
}
