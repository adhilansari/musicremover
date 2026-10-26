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

  it('should save separation saving ONLY tight voice and music stems', async () => {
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

    // Verify only 2 files were written (vocals with tight audio, and instrumental)
    expect(writeSpy).toHaveBeenCalledTimes(2);
    expect(writeSpy.mock.calls[0][0]).toContain('_vocals.wav');
    expect(writeSpy.mock.calls[0][1]).toBe(fakeVocalBlob); // tight voice blob used!
    expect(writeSpy.mock.calls[1][0]).toContain('_instrumental.wav');
    expect(writeSpy.mock.calls[1][1]).toBe(fakeMusicBlob); // music blob used!
  });
});
