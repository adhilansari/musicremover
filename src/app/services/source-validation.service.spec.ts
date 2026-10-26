import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { SourceValidationService } from './source-validation.service';

describe('SourceValidationService', () => {
  let service: SourceValidationService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(SourceValidationService);
  });

  it('should validate supported audio extensions', () => {
    const validFile = new File(['dummy'], 'song.mp3', { type: 'audio/mpeg' });
    expect(service.validateAudioFile(validFile).isValid).toBe(true);

    const validWav = new File(['dummy'], 'acoustic.wav', { type: 'audio/wav' });
    expect(service.validateAudioFile(validWav).isValid).toBe(true);

    const validFlac = new File(['dummy'], 'master.flac', { type: 'audio/flac' });
    expect(service.validateAudioFile(validFlac).isValid).toBe(true);
  });

  it('should reject unsupported file types', () => {
    const invalidFile = new File(['dummy'], 'video.mp4', { type: 'video/mp4' });
    const res = service.validateAudioFile(invalidFile);
    expect(res.isValid).toBe(false);
    expect(res.error).toContain('Unsupported file format');
  });

  it('should reject oversized files (>150MB)', () => {
    // 160MB mock file
    const oversizedFile = {
      name: 'large.mp3',
      size: 160 * 1024 * 1024,
      type: 'audio/mpeg'
    } as unknown as File;

    const res = service.validateAudioFile(oversizedFile);
    expect(res.isValid).toBe(false);
    expect(res.error).toContain('too large');
  });

  it('should validate valid YouTube URLs', () => {
    // Standard watch URL
    const res1 = service.validateYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(res1.isValid).toBe(true);
    expect(res1.videoId).toBe('dQw4w9WgXcQ');

    // youtu.be short URL
    const res2 = service.validateYouTubeUrl('https://youtu.be/dQw4w9WgXcQ');
    expect(res2.isValid).toBe(true);
    expect(res2.videoId).toBe('dQw4w9WgXcQ');

    // Shorts URL
    const res3 = service.validateYouTubeUrl('https://youtube.com/shorts/dQw4w9WgXcQ');
    expect(res3.isValid).toBe(true);
    expect(res3.videoId).toBe('dQw4w9WgXcQ');

    // youtu.be link with tracking parameters (?si=...)
    const res4 = service.validateYouTubeUrl('https://youtu.be/10iV-krF-6g?si=4JlEGCMv1DWzmGZf');
    expect(res4.isValid).toBe(true);
    expect(res4.videoId).toBe('10iV-krF-6g');
  });

  it('should reject malformed or unrelated URLs', () => {
    const res1 = service.validateYouTubeUrl('https://vimeo.com/123456789');
    expect(res1.isValid).toBe(false);

    const res2 = service.validateYouTubeUrl('random string not a url');
    expect(res2.isValid).toBe(false);
  });

  it('should format bytes and durations properly', () => {
    expect(service.formatBytes(1048576)).toBe('1 MB');
    expect(service.formatBytes(5242880)).toBe('5 MB');
    expect(service.formatDuration(125)).toBe('2:05');
    expect(service.formatDuration(9)).toBe('0:09');
  });
});
