import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { LibraryService } from './library.service';
import { DownloadService } from './download.service';
import { SeparationResult } from '../models/audio.models';

describe('LibraryService', () => {
  let service: LibraryService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        LibraryService,
        { provide: DownloadService, useValue: { downloadBlob: vi.fn() } }
      ]
    });
    service = TestBed.inject(LibraryService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should initialize with persistent volume from localStorage or default to 0.8', () => {
    expect(service.volume()).toBe(0.8);
    expect(service.isMuted()).toBe(false);
  });

  it('should update and persist volume setting across tracks without resetting to 100%', () => {
    service.setVolume(0.45);
    expect(service.volume()).toBe(0.45);
    expect(localStorage.getItem('purestem_player_volume')).toBe('0.45');

    // Increasing or decreasing volume works with persistence
    service.volumeUp();
    expect(service.volume()).toBe(0.55);
    expect(localStorage.getItem('purestem_player_volume')).toBe('0.55');

    service.volumeDown();
    expect(service.volume()).toBe(0.45);
  });

  it('should handle mute toggling and remember prior volume', () => {
    service.setVolume(0.6);
    service.toggleMute();
    expect(service.isMuted()).toBe(true);

    service.toggleMute();
    expect(service.isMuted()).toBe(false);
    expect(service.volume()).toBe(0.6);
  });

  it('should save separation saving ONLY the final updated tight vocal audio (no music file)', async () => {
    const fakeVocalBlob = new Blob(['trimmed-vocal-audio'], { type: 'audio/wav' });
    const fakeMusicBlob = new Blob(['music-audio'], { type: 'audio/wav' });

    const fakeResult: SeparationResult = {
      jobId: 'job-123',
      engine: 'in-browser',
      sourceFilename: 'HitSong.mp3',
      duration: 120,
      trimmedDuration: 90,
      savedGapSeconds: 30,
      hasTrimmedGaps: true,
      createdAt: Date.now(),
      vocals: {
        trackType: 'vocals',
        title: 'Original Vocals',
        blobUrl: 'blob:orig',
        blob: new Blob(['original-vocal']),
        format: 'wav',
        duration: 120
      },
      vocalsTrimmed: {
        trackType: 'vocals_trimmed',
        title: 'Tight Voice',
        blobUrl: 'blob:trimmed',
        blob: fakeVocalBlob,
        format: 'wav',
        duration: 90
      },
      instrumental: {
        trackType: 'instrumental',
        title: 'Music',
        blobUrl: 'blob:music',
        blob: fakeMusicBlob,
        format: 'wav',
        duration: 120
      }
    };

    // Spy on internal writeAudioFile and openDB
    const writeSpy = vi.spyOn<any, any>(service, 'writeAudioFile').mockResolvedValue(undefined);
    vi.spyOn<any, any>(service, 'openDB').mockRejectedValue(new Error('Test DB bypass'));

    try {
      await service.saveSeparation(fakeResult, 'HitSong');
    } catch {
      // Expected DB reject in node env
    }

    // Verify ONLY 1 file was written (the final tight vocal audio, no music file)
    expect(writeSpy).toHaveBeenCalledTimes(1);
    expect(writeSpy.mock.calls[0][0]).toContain('_tight_vocals.wav');
    expect(writeSpy.mock.calls[0][1]).toBe(fakeVocalBlob); // tight voice blob used!
  });

  it('should NEVER save duplicate files or entries when song is already saved', async () => {
    // Seed existing song in memory signal
    service.songs.set([{
      id: 'purestem-existing-1',
      jobId: 'job-repeat-999',
      title: 'Amazing Song',
      sourceType: 'youtube',
      duration: 150,
      format: 'wav',
      createdAt: 1000,
      sizeBytes: 1000,
      vocalsFilename: 'v.wav',
      instrumentalFilename: 'i.wav'
    }]);

    const fakeResult: SeparationResult = {
      jobId: 'job-repeat-999',
      engine: 'in-browser',
      sourceFilename: 'Amazing Song.mp3',
      duration: 150,
      createdAt: Date.now(),
      vocals: {
        trackType: 'vocals',
        title: 'Vocals',
        blobUrl: 'blob:v',
        blob: new Blob(['v']),
        format: 'wav',
        duration: 150
      },
      instrumental: {
        trackType: 'instrumental',
        title: 'Music',
        blobUrl: 'blob:i',
        blob: new Blob(['i']),
        format: 'wav',
        duration: 150
      }
    };

    const writeSpy = vi.spyOn<any, any>(service, 'writeAudioFile');

    // Attempt to save the same separation again (e.g. from clicking download)
    const returnedSong = await service.saveSeparation(fakeResult, 'Amazing Song');

    // Must return the existing song and NOT write new audio files
    expect(returnedSong.id).toBe('purestem-existing-1');
    expect(writeSpy).not.toHaveBeenCalled();
    expect(service.songs().length).toBe(1);
  });

  it('should findSavedSong by jobId or normalized title', () => {
    service.songs.set([{
      id: 'song-abc',
      jobId: 'job-abc',
      title: 'Golden Hour (Remix)',
      sourceType: 'file',
      duration: 200,
      format: 'mp3',
      createdAt: 2000,
      sizeBytes: 500,
      vocalsFilename: 'v.mp3',
      instrumentalFilename: 'i.mp3'
    }]);

    expect(service.findSavedSong('job-abc')).toBeDefined();
    expect(service.findSavedSong(undefined, 'Golden Hour (Remix)')).toBeDefined();
    expect(service.findSavedSong(undefined, 'golden hour (remix).mp3')).toBeDefined();
    expect(service.isAlreadySaved('Golden Hour (Remix)')).toBe(true);
    expect(service.isAlreadySaved('Different Song')).toBe(false);
  });
});
