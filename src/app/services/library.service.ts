import { Injectable, signal, computed, inject } from '@angular/core';
import { SavedSong, SeparationResult, OutputFormat } from '../models/audio.models';
import { DownloadService } from './download.service';

@Injectable({
  providedIn: 'root'
})
export class LibraryService {
  private readonly downloadService = inject(DownloadService);

  private readonly dbName = 'purestem_db';
  private readonly storeName = 'saved_songs';
  private readonly dbVersion = 2;

  readonly songs = signal<SavedSong[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly selectedSongForPlayback = signal<SavedSong | null>(null);

  // Global Background Audio Playback Engine State
  private audioInstance: HTMLAudioElement | null = null;
  private activeBlobUrl: string | null = null;
  private prevVolume = 1;

  readonly activeSong = signal<SavedSong | null>(null);
  readonly activeStem = signal<'vocals' | 'instrumental'>('vocals');
  readonly isPlaying = signal<boolean>(false);
  readonly currentTime = signal<number>(0);
  readonly trackDuration = signal<number>(0);

  readonly isShuffle = signal<boolean>(false);
  readonly repeatMode = signal<'none' | 'all' | 'one'>('all');

  // Persistent volume settings (keeps sound volume setting across tracks and reloads)
  private getSavedVolume(): number {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const val = localStorage.getItem('purestem_player_volume');
        if (val !== null) {
          const num = parseFloat(val);
          if (!isNaN(num) && num >= 0 && num <= 1) return num;
        }
      } catch {}
    }
    return 0.8;
  }

  private getSavedMuted(): boolean {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        return localStorage.getItem('purestem_player_muted') === 'true';
      } catch {}
    }
    return false;
  }

  readonly volume = signal<number>(this.getSavedVolume());
  readonly isMuted = signal<boolean>(this.getSavedMuted());

  readonly songCount = computed(() => this.songs().length);

  readonly currentTrackIndex = computed(() => {
    const song = this.activeSong();
    if (!song) return -1;
    return this.songs().findIndex(s => s.id === song.id);
  });

  readonly currentTrackNumber = computed(() => {
    const idx = this.currentTrackIndex();
    return idx >= 0 ? idx + 1 : 1;
  });

  readonly totalStorageFormatted = computed(() => {
    const bytes = this.songs().reduce((acc, s) => acc + (s.sizeBytes || 0), 0);
    if (bytes === 0) return '0 MB';
    const mb = bytes / (1024 * 1024);
    if (mb < 1000) return `${mb.toFixed(1)} MB`;
    return `${(mb / 1024).toFixed(2)} GB`;
  });

  constructor() {
    this.initAndLoad();
  }

  private async initAndLoad(): Promise<void> {
    try {
      this.isLoading.set(true);
      await this.initOPFSDirectory();
      await this.loadSongs();
    } catch (err) {
      console.warn('[PureStem Library] Init warning:', err);
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Initializes or gets the persistent OPFS "purestem_library" directory.
   */
  private async initOPFSDirectory(): Promise<FileSystemDirectoryHandle | null> {
    if (typeof navigator !== 'undefined' && 'storage' in navigator && 'getDirectory' in navigator.storage) {
      try {
        const root = await navigator.storage.getDirectory();
        return await root.getDirectoryHandle('purestem_library', { create: true });
      } catch (e) {
        console.warn('[PureStem Library] OPFS not available, using IndexedDB fallback', e);
      }
    }
    return null;
  }

  /**
   * Opens native IndexedDB database.
   */
  private openDB(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || !window.indexedDB) {
        return reject(new Error('IndexedDB not supported in this environment'));
      }
      const req = window.indexedDB.open(this.dbName, this.dbVersion);

      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('audio_blobs')) {
          db.createObjectStore('audio_blobs');
        }
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  /**
   * Loads all saved songs from IndexedDB sorted newest first,
   * automatically deduplicating any duplicate entries.
   */
  async loadSongs(): Promise<SavedSong[]> {
    try {
      const db = await this.openDB();
      const tx = db.transaction(this.storeName, 'readwrite');
      const store = tx.objectStore(this.storeName);

      return new Promise<SavedSong[]>((resolve) => {
        const req = store.getAll();
        req.onsuccess = () => {
          const rawList = (req.result as SavedSong[]) || [];
          rawList.sort((a, b) => b.createdAt - a.createdAt);

          // Deduplicate songs by (jobId or normalized title)
          const seenKeys = new Set<string>();
          const uniqueList: SavedSong[] = [];
          const duplicateIdsToDelete: string[] = [];

          for (const song of rawList) {
            const cleanTitle = song.title.trim().toLowerCase();
            const jobKey = song.jobId ? `job:${song.jobId}` : null;
            const titleKey = `title:${cleanTitle}`;

            if ((jobKey && seenKeys.has(jobKey)) || seenKeys.has(titleKey)) {
              // Duplicate found! Queue deletion from database
              duplicateIdsToDelete.push(song.id);
            } else {
              if (jobKey) seenKeys.add(jobKey);
              seenKeys.add(titleKey);
              uniqueList.push(song);
            }
          }

          // Clean up duplicate records from database
          if (duplicateIdsToDelete.length > 0) {
            for (const dupId of duplicateIdsToDelete) {
              try { store.delete(dupId); } catch {}
            }
          }

          this.songs.set(uniqueList);
          resolve(uniqueList);
        };
        req.onerror = () => resolve([]);
      });
    } catch {
      return [];
    }
  }

  /**
   * Saves separated audio tracks permanently into the device's PureStem Library.
   * Guaranteed idempotent: will never save duplicates for the same separation or title.
   */
  async saveSeparation(
    result: SeparationResult,
    customTitle?: string,
    thumbnailUrl?: string
  ): Promise<SavedSong> {
    const cleanTitle = (customTitle || result.sourceFilename).replace(/\.[^/.]+$/, '').trim();

    // Deduplication check: if this separation job or title is already saved in the library, NEVER duplicate it!
    const existing = this.findSavedSong(result.jobId, cleanTitle);
    if (existing) {
      if ((thumbnailUrl && !existing.thumbnailUrl) || (result.jobId && !existing.jobId)) {
        existing.thumbnailUrl = existing.thumbnailUrl || thumbnailUrl;
        existing.jobId = existing.jobId || result.jobId;
        try {
          const db = await this.openDB();
          const tx = db.transaction(this.storeName, 'readwrite');
          tx.objectStore(this.storeName).put(existing);
        } catch {}
      }
      return existing;
    }

    const songId = `purestem-${Date.now()}`;
    const format = result.vocals.format;

    // Keep ONLY the final updated tight vocal audio (no music file stored)
    const primaryVocalsBlob = result.vocalsTrimmed ? result.vocalsTrimmed.blob : result.vocals.blob;
    const vocalsFilename = `${songId}_tight_vocals.${format}`;

    // Write ONLY the tight vocal audio blob to device storage
    await this.writeAudioFile(vocalsFilename, primaryVocalsBlob);

    const sizeBytes = primaryVocalsBlob.size;

    const savedSong: SavedSong = {
      id: songId,
      jobId: result.jobId,
      title: cleanTitle,
      sourceType: result.sourceFilename.toLowerCase().includes('youtube') ? 'youtube' : 'file',
      thumbnailUrl,
      duration: (result.hasTrimmedGaps && result.trimmedDuration !== undefined) ? result.trimmedDuration : result.duration,
      trimmedDuration: result.trimmedDuration,
      savedGapSeconds: result.savedGapSeconds,
      hasTrimmedGaps: result.hasTrimmedGaps,
      format,
      createdAt: Date.now(),
      sizeBytes,
      vocalsFilename
    };

    // Save record to IndexedDB
    const db = await this.openDB();
    const tx = db.transaction(this.storeName, 'readwrite');
    tx.objectStore(this.storeName).put(savedSong);

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    // Refresh memory signal
    await this.loadSongs();
    return savedSong;
  }

  /**
   * Writes an audio file either to OPFS or to the IndexedDB blob fallback store.
   */
  private async writeAudioFile(filename: string, blob: Blob): Promise<void> {
    const dir = await this.initOPFSDirectory();
    if (dir) {
      try {
        const fileHandle = await dir.getFileHandle(filename, { create: true });
        const writable = await (fileHandle as unknown as { createWritable: () => Promise<FileSystemWritableFileStream> }).createWritable();
        await writable.write(blob);
        await writable.close();
        return;
      } catch (err) {
        console.warn('[PureStem Library] OPFS write failed, falling back to IDB:', err);
      }
    }

    // Fallback: save blob in IndexedDB
    const db = await this.openDB();
    const tx = db.transaction('audio_blobs', 'readwrite');
    tx.objectStore('audio_blobs').put(blob, filename);
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /**
   * Reads an audio Blob from the persistent library.
   */
  async getAudioBlob(filename: string): Promise<Blob | null> {
    const dir = await this.initOPFSDirectory();
    if (dir) {
      try {
        const fileHandle = await dir.getFileHandle(filename);
        return await fileHandle.getFile();
      } catch {
        // Fallback to IndexedDB check
      }
    }

    try {
      const db = await this.openDB();
      const tx = db.transaction('audio_blobs', 'readonly');
      return new Promise<Blob | null>((resolve) => {
        const req = tx.objectStore('audio_blobs').get(filename);
        req.onsuccess = () => resolve((req.result as Blob) || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  /**
   * Deletes a song and its audio files from the device.
   */
  async deleteSong(id: string): Promise<void> {
    const song = this.songs().find(s => s.id === id);
    if (!song) return;

    // Optimistically update memory signals immediately
    this.songs.update(list => list.filter(s => s.id !== id));
    if (this.selectedSongForPlayback()?.id === id) {
      this.selectedSongForPlayback.set(null);
    }
    if (this.activeSong()?.id === id) {
      this.closePlayer();
    }

    // Delete files from OPFS
    try {
      const dir = await this.initOPFSDirectory();
      if (dir) {
        if (song.vocalsFilename) {
          try { await dir.removeEntry(song.vocalsFilename); } catch {}
        }
        if (song.vocalsTrimmedFilename) {
          try { await dir.removeEntry(song.vocalsTrimmedFilename); } catch {}
        }
        if (song.instrumentalFilename && song.instrumentalFilename !== song.vocalsFilename) {
          try { await dir.removeEntry(song.instrumentalFilename); } catch {}
        }
      }
    } catch (err) {
      console.warn('[PureStem Library] OPFS deletion warning:', err);
    }

    // Delete from IDB fallback store and metadata store
    try {
      const db = await this.openDB();
      const availableStores = [this.storeName];
      if (db.objectStoreNames.contains('audio_blobs')) {
        availableStores.push('audio_blobs');
      }

      const tx = db.transaction(availableStores, 'readwrite');
      tx.objectStore(this.storeName).delete(id);

      if (db.objectStoreNames.contains('audio_blobs')) {
        const blobsStore = tx.objectStore('audio_blobs');
        if (song.vocalsFilename) blobsStore.delete(song.vocalsFilename);
        if (song.vocalsTrimmedFilename) blobsStore.delete(song.vocalsTrimmedFilename);
        if (song.instrumentalFilename) blobsStore.delete(song.instrumentalFilename);
      }

      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } catch (err) {
      console.error('[PureStem Library] IDB deletion error:', err);
    }

    // Sync persisted state
    await this.loadSongs();
  }

  /**
   * Exports the tight vocal audio track from a saved library song to the user's Downloads.
   */
  async exportStem(song: SavedSong, stemType: 'vocals' | 'instrumental' = 'vocals'): Promise<void> {
    const filename = (stemType === 'instrumental' && song.instrumentalFilename)
      ? song.instrumentalFilename
      : (song.vocalsTrimmedFilename || song.vocalsFilename);
    const label = song.hasTrimmedGaps ? 'Tight Voice' : 'Voice';

    const blob = await this.getAudioBlob(filename);
    if (!blob) {
      alert('Could not retrieve audio track from device storage.');
      return;
    }

    const exportName = `${song.title} — ${label}.${song.format}`;
    await this.downloadService.downloadBlob(blob, exportName);
  }

  /**
   * Imports an audio file directly from device storage into PureStem Library.
   */
  async importFromDevice(file: File): Promise<SavedSong> {
    const songId = `purestem-import-${Date.now()}`;
    const cleanTitle = file.name.replace(/\.[^/.]+$/, '').trim();
    const ext = (file.name.split('.').pop() || 'wav').toLowerCase() as OutputFormat;
    const format = (['wav', 'mp3', 'flac', 'm4a', 'aac', 'ogg', 'opus'].includes(ext)) ? ext : 'wav';
    const filename = `${songId}_original.${format}`;

    await this.writeAudioFile(filename, file);

    // Decode duration if possible
    let duration = 0;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const arrayBuf = await file.arrayBuffer();
      const buf = await ctx.decodeAudioData(arrayBuf);
      duration = buf.duration;
      await ctx.close();
    } catch {
      duration = 0;
    }

    const savedSong: SavedSong = {
      id: songId,
      title: cleanTitle,
      sourceType: 'file',
      duration,
      format,
      createdAt: Date.now(),
      sizeBytes: file.size,
      vocalsFilename: filename,
      instrumentalFilename: filename
    };

    const db = await this.openDB();
    const tx = db.transaction(this.storeName, 'readwrite');
    tx.objectStore(this.storeName).put(savedSong);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    await this.loadSongs();
    return savedSong;
  }

  /**
   * Explicitly rescans and fetches all songs from device storage.
   */
  async refreshStorage(): Promise<SavedSong[]> {
    this.isLoading.set(true);
    try {
      return await this.loadSongs();
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Finds an existing saved song matching either jobId or normalized title.
   */
  findSavedSong(jobId?: string, title?: string): SavedSong | undefined {
    const list = this.songs();
    if (jobId) {
      const byJob = list.find(s => s.jobId === jobId);
      if (byJob) return byJob;
    }
    if (title) {
      const clean = title.replace(/\.[^/.]+$/, '').trim().toLowerCase();
      if (clean) {
        return list.find(s => s.title.toLowerCase() === clean);
      }
    }
    return undefined;
  }

  /**
   * Checks if a title or jobId is already saved in the library.
   */
  isAlreadySaved(titleOrJobId: string): boolean {
    return !!this.findSavedSong(titleOrJobId, titleOrJobId);
  }

  // ==========================================
  // Audio Playback Engine Methods (Background Capable)
  // ==========================================

  private getAudio(): HTMLAudioElement | null {
    if (!this.audioInstance && typeof window !== 'undefined') {
      this.audioInstance = new Audio();
      this.audioInstance.addEventListener('timeupdate', () => {
        this.currentTime.set(this.audioInstance?.currentTime || 0);
      });
      this.audioInstance.addEventListener('loadedmetadata', () => {
        this.trackDuration.set(this.audioInstance?.duration || 0);
      });
      this.audioInstance.addEventListener('ended', () => {
        this.playNextTrack(true);
      });
      this.audioInstance.addEventListener('play', () => {
        this.isPlaying.set(true);
      });
      this.audioInstance.addEventListener('pause', () => {
        this.isPlaying.set(false);
      });
    }
    return this.audioInstance;
  }

  async playSong(song: SavedSong, stem: 'vocals' | 'instrumental' = 'vocals'): Promise<void> {
    this.activeSong.set(song);
    this.activeStem.set(stem);
    await this.loadAndPlayCurrentStem();
  }

  async switchActiveStem(stem: 'vocals' | 'instrumental'): Promise<void> {
    this.activeStem.set(stem);
    await this.loadAndPlayCurrentStem();
  }

  private async loadAndPlayCurrentStem(): Promise<void> {
    const song = this.activeSong();
    if (!song) return;

    // Use tight voice (vocals)
    const filename = (this.activeStem() === 'instrumental' && song.instrumentalFilename)
      ? song.instrumentalFilename
      : (song.vocalsTrimmedFilename || song.vocalsFilename);

    const blob = await this.getAudioBlob(filename);
    if (!blob) {
      alert('Could not load audio track from device storage.');
      return;
    }

    if (this.activeBlobUrl) {
      URL.revokeObjectURL(this.activeBlobUrl);
    }
    this.activeBlobUrl = URL.createObjectURL(blob);

    const audio = this.getAudio();
    if (audio) {
      audio.src = this.activeBlobUrl;
      // Maintain persistent volume setting (never auto reset to 100%)
      const targetVol = this.isMuted() ? 0 : this.volume();
      audio.volume = targetVol;
      audio.load();
      audio.play().then(() => {
        this.isPlaying.set(true);
      }).catch(err => {
        console.warn('[PureStem Audio] Playback prevented:', err);
        this.isPlaying.set(false);
      });
    }
  }

  togglePlay(): void {
    const audio = this.getAudio();
    if (!audio || !this.activeSong()) return;

    if (this.isPlaying()) {
      audio.pause();
      this.isPlaying.set(false);
    } else {
      audio.play().then(() => {
        this.isPlaying.set(true);
      }).catch(() => {
        this.isPlaying.set(false);
      });
    }
  }

  seek(val: number): void {
    const audio = this.getAudio();
    if (audio) {
      audio.currentTime = val;
      this.currentTime.set(val);
    }
  }

  setVolume(val: number): void {
    const clamped = Math.max(0, Math.min(1, Math.round(val * 100) / 100));
    this.volume.set(clamped);
    this.isMuted.set(clamped === 0);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        localStorage.setItem('purestem_player_volume', clamped.toString());
        localStorage.setItem('purestem_player_muted', (clamped === 0).toString());
      } catch {}
    }
    const audio = this.getAudio();
    if (audio) {
      audio.volume = clamped;
    }
  }

  toggleMute(): void {
    const audio = this.getAudio();
    if (this.isMuted()) {
      this.isMuted.set(false);
      const restore = this.prevVolume || 0.8;
      this.volume.set(restore);
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          localStorage.setItem('purestem_player_muted', 'false');
          localStorage.setItem('purestem_player_volume', restore.toString());
        } catch {}
      }
      if (audio) audio.volume = restore;
    } else {
      this.prevVolume = this.volume();
      this.isMuted.set(true);
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          localStorage.setItem('purestem_player_muted', 'true');
        } catch {}
      }
      if (audio) audio.volume = 0;
    }
  }

  volumeUp(): void {
    const next = Math.min(1, Math.round((this.volume() + 0.1) * 100) / 100);
    this.setVolume(next);
  }

  volumeDown(): void {
    const next = Math.max(0, Math.round((this.volume() - 0.1) * 100) / 100);
    this.setVolume(next);
  }

  toggleShuffle(): void {
    this.isShuffle.update(v => !v);
  }

  cycleRepeatMode(): void {
    const current = this.repeatMode();
    if (current === 'all') {
      this.repeatMode.set('one');
    } else if (current === 'one') {
      this.repeatMode.set('none');
    } else {
      this.repeatMode.set('all');
    }
  }

  async playPreviousTrack(): Promise<void> {
    const list = this.songs();
    if (list.length === 0) return;

    const audio = this.getAudio();
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      this.currentTime.set(0);
      return;
    }

    const currentIdx = this.currentTrackIndex();
    if (this.isShuffle() && list.length > 1) {
      let randomIdx = Math.floor(Math.random() * list.length);
      if (randomIdx === currentIdx) {
        randomIdx = (currentIdx - 1 + list.length) % list.length;
      }
      await this.playSong(list[randomIdx], this.activeStem());
    } else {
      const prevIdx = (currentIdx - 1 + list.length) % list.length;
      await this.playSong(list[prevIdx], this.activeStem());
    }
  }

  async playNextTrack(autoAdvance = false): Promise<void> {
    const list = this.songs();
    if (list.length === 0) return;

    if (this.repeatMode() === 'one' && autoAdvance) {
      const audio = this.getAudio();
      if (audio) {
        audio.currentTime = 0;
        this.currentTime.set(0);
        audio.play().catch(() => {});
        this.isPlaying.set(true);
      }
      return;
    }

    const currentIdx = this.currentTrackIndex();
    if (this.isShuffle() && list.length > 1) {
      let randomIdx = Math.floor(Math.random() * list.length);
      if (randomIdx === currentIdx) {
        randomIdx = (currentIdx + 1) % list.length;
      }
      await this.playSong(list[randomIdx], this.activeStem());
    } else {
      const nextIdx = currentIdx + 1;
      if (nextIdx >= list.length) {
        if (this.repeatMode() === 'all') {
          await this.playSong(list[0], this.activeStem());
        } else {
          this.isPlaying.set(false);
          this.currentTime.set(0);
        }
      } else {
        await this.playSong(list[nextIdx], this.activeStem());
      }
    }
  }

  closePlayer(): void {
    if (this.audioInstance) {
      this.audioInstance.pause();
      this.audioInstance.src = '';
    }
    if (this.activeBlobUrl) {
      URL.revokeObjectURL(this.activeBlobUrl);
      this.activeBlobUrl = null;
    }
    this.activeSong.set(null);
    this.isPlaying.set(false);
  }
}

