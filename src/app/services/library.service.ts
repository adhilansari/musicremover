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

  readonly songCount = computed(() => this.songs().length);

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
   * Loads all saved songs from IndexedDB sorted newest first.
   */
  async loadSongs(): Promise<SavedSong[]> {
    try {
      const db = await this.openDB();
      const tx = db.transaction(this.storeName, 'readonly');
      const store = tx.objectStore(this.storeName);

      return new Promise<SavedSong[]>((resolve) => {
        const req = store.getAll();
        req.onsuccess = () => {
          const list = (req.result as SavedSong[]) || [];
          list.sort((a, b) => b.createdAt - a.createdAt);
          this.songs.set(list);
          resolve(list);
        };
        req.onerror = () => resolve([]);
      });
    } catch {
      return [];
    }
  }

  /**
   * Saves separated audio tracks permanently into the device's PureStem Library.
   */
  async saveSeparation(
    result: SeparationResult,
    customTitle?: string,
    thumbnailUrl?: string
  ): Promise<SavedSong> {
    const songId = `purestem-${Date.now()}`;
    const cleanTitle = (customTitle || result.sourceFilename).replace(/\.[^/.]+$/, '').trim();
    const format = result.vocals.format;

    const vocalsFilename = `${songId}_vocals.${format}`;
    const vocalsTrimmedFilename = result.vocalsTrimmed ? `${songId}_vocals_trimmed.${format}` : undefined;
    const instrumentalFilename = `${songId}_instrumental.${format}`;

    // Write audio blobs to OPFS (with IndexedDB fallback)
    await this.writeAudioFile(vocalsFilename, result.vocals.blob);
    if (result.vocalsTrimmed && vocalsTrimmedFilename) {
      await this.writeAudioFile(vocalsTrimmedFilename, result.vocalsTrimmed.blob);
    }
    await this.writeAudioFile(instrumentalFilename, result.instrumental.blob);

    const sizeBytes = result.vocals.blob.size +
      (result.vocalsTrimmed ? result.vocalsTrimmed.blob.size : 0) +
      result.instrumental.blob.size;

    const savedSong: SavedSong = {
      id: songId,
      title: cleanTitle,
      sourceType: result.sourceFilename.toLowerCase().includes('youtube') ? 'youtube' : 'file',
      thumbnailUrl,
      duration: result.duration,
      trimmedDuration: result.trimmedDuration,
      savedGapSeconds: result.savedGapSeconds,
      hasTrimmedGaps: result.hasTrimmedGaps,
      format,
      createdAt: Date.now(),
      sizeBytes,
      vocalsFilename,
      vocalsTrimmedFilename,
      instrumentalFilename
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
   * Exports an individual stem from a saved library song to the user's Downloads.
   */
  async exportStem(song: SavedSong, stemType: 'vocals' | 'vocals_trimmed' | 'instrumental'): Promise<void> {
    let filename = song.vocalsFilename;
    let label = 'Vocals (Original)';

    if (stemType === 'vocals_trimmed' && song.vocalsTrimmedFilename) {
      filename = song.vocalsTrimmedFilename;
      label = 'Vocals (Continuous)';
    } else if (stemType === 'instrumental') {
      filename = song.instrumentalFilename;
      label = 'Instrumental';
    }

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
   * Checks if a title is already saved in the library.
   */
  isAlreadySaved(title: string): boolean {
    const clean = title.replace(/\.[^/.]+$/, '').trim().toLowerCase();
    return this.songs().some(s => s.title.toLowerCase() === clean);
  }
}

