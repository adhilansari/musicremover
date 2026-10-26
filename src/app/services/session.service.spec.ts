import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { SessionService } from './session.service';
import { AudioEngineService } from './audio-engine.service';
import { LibraryService } from './library.service';
import { AudioSource, SeparationResult } from '../models/audio.models';

describe('SessionService', () => {
  let service: SessionService;
  let audioEngine: AudioEngineService;
  let libraryService: LibraryService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(SessionService);
    audioEngine = TestBed.inject(AudioEngineService);
    libraryService = TestBed.inject(LibraryService);
  });

  it('should initialize with empty state', () => {
    expect(service.currentSource()).toBeNull();
    expect(service.separationResult()).toBeNull();
    expect(service.isProcessing()).toBe(false);
    expect(service.selectedFormat()).toBe('wav');
    expect(service.backgroundCompletedSongTitle()).toBeNull();
  });

  it('should set audio source correctly', () => {
    const mockFile = new File(['mock'], 'test.mp3', { type: 'audio/mpeg' });
    const source: AudioSource = {
      id: 'test-1',
      sourceType: 'file',
      file: mockFile,
      metadata: {
        name: 'test.mp3',
        size: 1000,
        type: 'audio/mpeg',
        formattedSize: '1 KB'
      }
    };

    service.setAudioSource(source);
    expect(service.currentSource()).toEqual(source);
  });

  it('should complete background separation and auto-save stems to library', async () => {
    const fakeResult: SeparationResult = {
      jobId: 'test-job',
      engine: 'local-ai',
      sourceFilename: 'SummerSong.mp3',
      duration: 180,
      trimmedDuration: 120,
      savedGapSeconds: 60,
      hasTrimmedGaps: true,
      createdAt: Date.now(),
      vocals: {
        trackType: 'vocals',
        title: 'Original Vocals',
        blobUrl: 'blob:v',
        blob: new Blob(['v']),
        format: 'wav',
        duration: 180
      },
      vocalsTrimmed: {
        trackType: 'vocals_trimmed',
        title: 'Tight Voice',
        blobUrl: 'blob:vt',
        blob: new Blob(['vt']),
        format: 'wav',
        duration: 120
      },
      instrumental: {
        trackType: 'instrumental',
        title: 'Music',
        blobUrl: 'blob:i',
        blob: new Blob(['i']),
        format: 'wav',
        duration: 180
      }
    };

    vi.spyOn(audioEngine, 'separateYouTube').mockResolvedValue(fakeResult);
    const saveSpy = vi.spyOn(libraryService, 'saveSeparation').mockResolvedValue({
      id: 'purestem-test',
      title: 'SummerSong',
      sourceType: 'youtube',
      duration: 120,
      format: 'wav',
      createdAt: Date.now(),
      sizeBytes: 200,
      vocalsFilename: 'vocals.wav',
      instrumentalFilename: 'inst.wav'
    });

    service.setAudioSource({
      id: 'yt-1',
      sourceType: 'youtube',
      youtubeUrl: 'https://youtube.com/watch?v=123',
      metadata: {
        name: 'SummerSong',
        size: 0,
        type: 'audio/youtube',
        formattedSize: 'Online'
      },
      youtubeMetadata: {
        videoId: '123',
        title: 'SummerSong',
        authorName: 'Artist',
        thumbnailUrl: 'https://img.youtube.com/vi/123/hqdefault.jpg',
        isAuthorizedForExtraction: true,
        statusMessage: 'Ready'
      }
    });

    await service.startSeparation();

    expect(service.separationResult()).toEqual(fakeResult);
    expect(service.isProcessing()).toBe(false);
    expect(saveSpy).toHaveBeenCalledWith(fakeResult, 'SummerSong', 'https://img.youtube.com/vi/123/hqdefault.jpg');
    expect(service.backgroundCompletedSongTitle()).toBe('SummerSong');
  });

  it('should clear session completely', async () => {
    const mockFile = new File(['mock'], 'test.mp3', { type: 'audio/mpeg' });
    service.setAudioSource({
      id: 'test-1',
      sourceType: 'file',
      file: mockFile,
      metadata: {
        name: 'test.mp3',
        size: 1000,
        type: 'audio/mpeg',
        formattedSize: '1 KB'
      }
    });

    await service.clearSession();

    expect(service.currentSource()).toBeNull();
    expect(service.separationResult()).toBeNull();
    expect(service.isProcessing()).toBe(false);
    expect(service.sessionError()).toBeNull();
    expect(service.backgroundCompletedSongTitle()).toBeNull();
  });
});
