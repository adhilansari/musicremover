import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { SessionService } from './session.service';
import { AudioSource } from '../models/audio.models';

describe('SessionService', () => {
  let service: SessionService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(SessionService);
  });

  it('should initialize with empty state', () => {
    expect(service.currentSource()).toBeNull();
    expect(service.separationResult()).toBeNull();
    expect(service.isProcessing()).toBe(false);
    expect(service.selectedFormat()).toBe('wav');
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
  });
});
