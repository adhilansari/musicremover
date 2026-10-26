import { Component, inject, signal, computed, ElementRef, viewChild, OnDestroy } from '@angular/core';
import { LibraryService } from '../../services/library.service';
import { SavedSong } from '../../models/audio.models';
import { SourceValidationService } from '../../services/source-validation.service';
import { AudioPlayerService } from '../../services/audio-player.service';

@Component({
  selector: 'app-library',
  template: `
    <div class="w-full max-w-4xl mx-auto space-y-8 animate-fade-in py-4">
      
      <!-- Library Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-zinc-800/80">
        <div>
          <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-300 text-xs font-semibold mb-2">
            <svg class="h-3.5 w-3.5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
            </svg>
            Device PureStem Storage
          </div>
          <h2 class="font-display text-2xl sm:text-3xl font-extrabold text-white">
            My PureStem Library
          </h2>
          <p class="text-xs sm:text-sm text-zinc-400 mt-1">
            Offline stem library stored permanently in your device's private storage.
          </p>
        </div>

        <!-- Library Stats Pill -->
        <div class="flex items-center gap-3">
          <div class="px-4 py-2 rounded-2xl bg-zinc-900/80 border border-zinc-800 text-right">
            <span class="block text-xs text-zinc-400">Library Storage</span>
            <span class="font-bold text-white text-sm font-mono">
              {{ libraryService.songCount() }} tracks • {{ libraryService.totalStorageFormatted() }}
            </span>
          </div>
        </div>
      </div>

      <!-- Hidden Native Audio for Library Player -->
      <audio #libraryAudio (timeupdate)="onTimeUpdate()" (loadedmetadata)="onLoadedMetadata()" (ended)="onPlaybackEnded()"></audio>

      <!-- Active In-Library Player Card (When a song is selected) -->
      @if (activeSong(); as song) {
        <div class="rounded-3xl bg-gradient-to-r from-zinc-900/90 via-violet-950/30 to-zinc-900/90 border border-violet-500/40 p-5 sm:p-6 shadow-2xl backdrop-blur-xl space-y-4 animate-fade-in relative overflow-hidden">
          
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="flex items-center gap-3.5">
              @if (song.thumbnailUrl) {
                <img [src]="song.thumbnailUrl" alt="Thumbnail" class="h-14 w-14 rounded-2xl object-cover border border-violet-500/30 shrink-0 shadow-lg" />
              } @else {
                <div class="h-14 w-14 rounded-2xl bg-violet-600/20 text-violet-400 border border-violet-500/30 flex items-center justify-center shrink-0 shadow-lg">
                  <svg class="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/>
                  </svg>
                </div>
              }
              <div class="overflow-hidden">
                <div class="flex items-center gap-2">
                  <span class="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-semibold uppercase">
                    Playing: {{ activeStem() === 'vocals_trimmed' ? 'Continuous Vocals' : activeStem() === 'vocals' ? 'Original Vocals' : 'Instrumental' }}
                  </span>
                </div>
                <h3 class="font-bold text-white text-base sm:text-lg truncate max-w-sm sm:max-w-md font-display mt-0.5">
                  {{ song.title }}
                </h3>
                <p class="text-xs text-zinc-400">
                  Total duration: {{ validator.formatDuration(song.duration) }}
                  @if (song.hasTrimmedGaps && activeStem() === 'vocals_trimmed') {
                    • <span class="text-amber-300 font-medium">Trimmed by {{ song.savedGapSeconds }}s for continuous listening</span>
                  }
                </p>
              </div>
            </div>

            <!-- Stem Switcher Pills -->
            <div class="flex p-1 bg-zinc-950/80 rounded-xl border border-zinc-800 text-xs">
              @if (song.vocalsTrimmedFilename) {
                <button
                  type="button"
                  (click)="switchActiveStem('vocals_trimmed')"
                  class="py-1.5 px-3 rounded-lg font-medium transition-all"
                  [class]="activeStem() === 'vocals_trimmed' ? 'bg-violet-600 text-white shadow-sm font-semibold' : 'text-zinc-400 hover:text-zinc-200'">
                  ⚡ Tight Vocal
                </button>
              }
              <button
                type="button"
                (click)="switchActiveStem('vocals')"
                class="py-1.5 px-3 rounded-lg font-medium transition-all"
                [class]="activeStem() === 'vocals' ? 'bg-violet-600 text-white shadow-sm font-semibold' : 'text-zinc-400 hover:text-zinc-200'">
                ⏱️ Original
              </button>
              <button
                type="button"
                (click)="switchActiveStem('instrumental')"
                class="py-1.5 px-3 rounded-lg font-medium transition-all"
                [class]="activeStem() === 'instrumental' ? 'bg-indigo-600 text-white shadow-sm font-semibold' : 'text-zinc-400 hover:text-zinc-200'">
                🎸 Instrumental
              </button>
            </div>
          </div>

          <!-- Controls Bar -->
          <div class="bg-zinc-950/70 p-4 rounded-2xl border border-zinc-800/80 space-y-3">
            <div class="flex items-center gap-3">
              <button
                type="button"
                (click)="togglePlay()"
                class="h-11 w-11 rounded-xl bg-violet-600 hover:bg-violet-500 text-white flex items-center justify-center shrink-0 shadow-lg shadow-violet-600/30 transition-transform active:scale-95"
                [attr.aria-label]="isPlaying() ? 'Pause' : 'Play'">
                @if (isPlaying()) {
                  <svg class="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="6" y="4" width="4" height="16" rx="1"/>
                    <rect x="14" y="4" width="4" height="16" rx="1"/>
                  </svg>
                } @else {
                  <svg class="h-5 w-5 ml-0.5" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5 3 19 12 5 21 5 3"/>
                  </svg>
                }
              </button>

              <!-- Progress Bar -->
              <div class="flex-1 space-y-1">
                <input
                  type="range"
                  min="0"
                  [max]="trackDuration() || 100"
                  [value]="currentTime()"
                  (input)="onSeek($event)"
                  class="w-full"
                  aria-label="Seek track" />
                <div class="flex justify-between text-[11px] font-mono text-zinc-400 px-0.5">
                  <span>{{ validator.formatDuration(currentTime()) }}</span>
                  <span>{{ validator.formatDuration(trackDuration()) }}</span>
                </div>
              </div>

              <!-- Close player button -->
              <button
                type="button"
                (click)="closePlayer()"
                class="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
                title="Close Player">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            </div>
          </div>

        </div>
      }

      <!-- Search Filter Bar -->
      @if (libraryService.songCount() > 0) {
        <div class="relative">
          <input
            type="text"
            [value]="searchQuery()"
            (input)="onSearchInput($event)"
            placeholder="Search saved songs by title..."
            class="w-full rounded-2xl bg-zinc-900/70 border border-zinc-800 px-4 py-3 pl-11 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500" />
          <svg class="h-4 w-4 text-zinc-500 absolute left-4 top-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
        </div>
      }

      <!-- Songs List -->
      @if (filteredSongs().length > 0) {
        <div class="space-y-3">
          @for (song of filteredSongs(); track song.id) {
            <div class="rounded-2xl bg-zinc-900/60 hover:bg-zinc-900/90 border border-zinc-800/80 hover:border-violet-500/40 p-4 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group">
              
              <!-- Song Details -->
              <div class="flex items-center gap-3.5 overflow-hidden">
                @if (song.thumbnailUrl) {
                  <img [src]="song.thumbnailUrl" alt="Thumb" class="h-12 w-12 rounded-xl object-cover border border-zinc-800 shrink-0" />
                } @else {
                  <div class="h-12 w-12 rounded-xl bg-zinc-800 text-zinc-400 border border-zinc-700/60 flex items-center justify-center shrink-0 group-hover:text-violet-400 transition-colors">
                    <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
                    </svg>
                  </div>
                }
                <div class="overflow-hidden">
                  <h4 class="text-sm font-semibold text-white truncate max-w-xs sm:max-w-md" [title]="song.title">
                    {{ song.title }}
                  </h4>
                  <div class="flex flex-wrap items-center gap-2 text-xs text-zinc-400 mt-0.5">
                    <span class="font-mono text-[11px]">{{ validator.formatDuration(song.duration) }}</span>
                    <span>•</span>
                    <span class="text-[10px] uppercase font-semibold text-zinc-300 bg-zinc-800 px-1.5 py-0.2 rounded">
                      {{ song.format }}
                    </span>
                    @if (song.hasTrimmedGaps) {
                      <span>•</span>
                      <span class="text-[10px] text-amber-300 font-medium">Gaps Trimmed (-{{ song.savedGapSeconds }}s)</span>
                    }
                  </div>
                </div>
              </div>

              <!-- Action Buttons -->
              <div class="flex items-center gap-2 justify-end shrink-0">
                
                <!-- Play in Library Player -->
                <button
                  type="button"
                  (click)="playSong(song, 'vocals_trimmed')"
                  class="py-2 px-3 rounded-xl bg-violet-600/80 hover:bg-violet-600 text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-md">
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5 3 19 12 5 21 5 3"/>
                  </svg>
                  <span>Play</span>
                </button>

                <!-- Stem Export Dropdown / Buttons -->
                <div class="flex items-center bg-zinc-800/80 border border-zinc-700/60 rounded-xl p-0.5 text-xs">
                  @if (song.vocalsTrimmedFilename) {
                    <button
                      type="button"
                      (click)="libraryService.exportStem(song, 'vocals_trimmed')"
                      class="px-2 py-1.5 text-zinc-300 hover:text-white hover:bg-zinc-700/60 rounded-lg transition-colors"
                      title="Download Tight Vocals">
                      Tight
                    </button>
                  }
                  <button
                    type="button"
                    (click)="libraryService.exportStem(song, 'vocals')"
                    class="px-2 py-1.5 text-zinc-300 hover:text-white hover:bg-zinc-700/60 rounded-lg transition-colors"
                    title="Download Original Vocals">
                    Vocals
                  </button>
                  <button
                    type="button"
                    (click)="libraryService.exportStem(song, 'instrumental')"
                    class="px-2 py-1.5 text-zinc-300 hover:text-white hover:bg-zinc-700/60 rounded-lg transition-colors"
                    title="Download Instrumental">
                    Music
                  </button>
                </div>

                <!-- Delete Song -->
                <button
                  type="button"
                  (click)="confirmDelete(song)"
                  class="p-2 text-zinc-500 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-colors"
                  title="Remove from Library">
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M3 6h18"/>
                    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
                    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
                  </svg>
                </button>

              </div>

            </div>
          }
        </div>
      } @else if (libraryService.songCount() === 0) {
        <!-- Empty Library State -->
        <div class="rounded-3xl bg-zinc-900/40 border border-dashed border-zinc-800 p-10 sm:p-14 text-center space-y-4">
          <div class="h-16 w-16 mx-auto rounded-2xl bg-violet-600/10 border border-violet-500/20 text-violet-400 flex items-center justify-center">
            <svg class="h-8 w-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
            </svg>
          </div>
          <div>
            <h3 class="font-display text-lg font-bold text-white">Your PureStem Library is Empty</h3>
            <p class="text-xs sm:text-sm text-zinc-400 max-w-md mx-auto mt-1">
              When you separate music or YouTube videos, click <strong>"Save to Device Library"</strong> on the results page to keep them permanently here for offline listening!
            </p>
          </div>
        </div>
      }

    </div>
  `
})
export class LibraryComponent implements OnDestroy {
  readonly libraryService = inject(LibraryService);
  readonly validator = inject(SourceValidationService);
  readonly playerService = inject(AudioPlayerService);

  readonly libraryAudioRef = viewChild<ElementRef<HTMLAudioElement>>('libraryAudio');

  readonly searchQuery = signal<string>('');
  readonly activeSong = signal<SavedSong | null>(null);
  readonly activeStem = signal<'vocals' | 'vocals_trimmed' | 'instrumental'>('vocals_trimmed');
  readonly isPlaying = signal<boolean>(false);
  readonly currentTime = signal<number>(0);
  readonly trackDuration = signal<number>(0);

  private activeBlobUrl: string | null = null;

  readonly filteredSongs = computed(() => {
    const q = this.searchQuery().toLowerCase().trim();
    const all = this.libraryService.songs();
    if (!q) return all;
    return all.filter(s => s.title.toLowerCase().includes(q));
  });

  onSearchInput(e: Event): void {
    const val = (e.target as HTMLInputElement).value;
    this.searchQuery.set(val);
  }

  async playSong(song: SavedSong, stem: 'vocals' | 'vocals_trimmed' | 'instrumental'): Promise<void> {
    this.playerService.stopAll();
    this.activeSong.set(song);
    // If song doesn't have trimmed vocals, fallback to vocals
    const chosenStem = (stem === 'vocals_trimmed' && !song.vocalsTrimmedFilename) ? 'vocals' : stem;
    this.activeStem.set(chosenStem);
    await this.loadAndPlayCurrentStem();
  }

  async switchActiveStem(stem: 'vocals' | 'vocals_trimmed' | 'instrumental'): Promise<void> {
    this.activeStem.set(stem);
    await this.loadAndPlayCurrentStem();
  }

  private async loadAndPlayCurrentStem(): Promise<void> {
    const song = this.activeSong();
    if (!song) return;

    let filename = song.vocalsFilename;
    if (this.activeStem() === 'vocals_trimmed' && song.vocalsTrimmedFilename) {
      filename = song.vocalsTrimmedFilename;
    } else if (this.activeStem() === 'instrumental') {
      filename = song.instrumentalFilename;
    }

    const blob = await this.libraryService.getAudioBlob(filename);
    if (!blob) {
      alert('Could not load audio from device storage.');
      return;
    }

    if (this.activeBlobUrl) {
      URL.revokeObjectURL(this.activeBlobUrl);
    }

    this.activeBlobUrl = URL.createObjectURL(blob);
    const audio = this.libraryAudioRef()?.nativeElement;
    if (audio) {
      audio.src = this.activeBlobUrl;
      audio.load();
      audio.play().then(() => {
        this.isPlaying.set(true);
      }).catch(err => {
        console.warn('Playback error:', err);
        this.isPlaying.set(false);
      });
    }
  }

  togglePlay(): void {
    const audio = this.libraryAudioRef()?.nativeElement;
    if (!audio) return;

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

  onSeek(e: Event): void {
    const val = parseFloat((e.target as HTMLInputElement).value);
    const audio = this.libraryAudioRef()?.nativeElement;
    if (audio) {
      audio.currentTime = val;
      this.currentTime.set(val);
    }
  }

  onTimeUpdate(): void {
    const audio = this.libraryAudioRef()?.nativeElement;
    if (audio) {
      this.currentTime.set(audio.currentTime);
    }
  }

  onLoadedMetadata(): void {
    const audio = this.libraryAudioRef()?.nativeElement;
    if (audio) {
      this.trackDuration.set(audio.duration || 0);
    }
  }

  onPlaybackEnded(): void {
    this.isPlaying.set(false);
    this.currentTime.set(0);
  }

  closePlayer(): void {
    const audio = this.libraryAudioRef()?.nativeElement;
    if (audio) {
      audio.pause();
      audio.src = '';
    }
    if (this.activeBlobUrl) {
      URL.revokeObjectURL(this.activeBlobUrl);
      this.activeBlobUrl = null;
    }
    this.activeSong.set(null);
    this.isPlaying.set(false);
  }

  async confirmDelete(song: SavedSong): Promise<void> {
    if (confirm(`Remove "${song.title}" from your device library?`)) {
      if (this.activeSong()?.id === song.id) {
        this.closePlayer();
      }
      await this.libraryService.deleteSong(song.id);
    }
  }

  ngOnDestroy(): void {
    this.closePlayer();
  }
}
