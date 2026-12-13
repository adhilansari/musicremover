import { Component, inject, signal, computed, ElementRef, viewChild, output } from '@angular/core';
import { LibraryService } from '../../services/library.service';
import { SavedSong, AudioSource } from '../../models/audio.models';
import { SourceValidationService } from '../../services/source-validation.service';
import { AudioPlayerService } from '../../services/audio-player.service';
import { SessionService } from '../../services/session.service';
import { AudioEngineService } from '../../services/audio-engine.service';

@Component({
  selector: 'app-library',
  template: `
    <div class="w-full max-w-4xl mx-auto space-y-8 animate-fade-in py-4">
      
      <!-- Hidden Native File Input for importing from device storage -->
      <input
        #deviceFileInput
        type="file"
        (change)="onDeviceFileSelected($event)"
        accept="audio/*,.mp3,.wav,.flac,.m4a,.aac,.ogg,.opus"
        class="hidden" />

      <!-- Library Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-200/80 dark:border-zinc-800/80">
        <div>
          <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/20 text-violet-700 dark:text-violet-300 text-xs font-semibold mb-2 shadow-xs dark:shadow-none">
            <svg class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
            </svg>
            Device PureStem Storage
          </div>
          <h2 class="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            My PureStem Library
          </h2>
          <p class="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 mt-1">
            Offline stem library stored permanently in your device's private storage.
          </p>
        </div>

        <!-- Library Header Actions & Stats -->
        <div class="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
          <div class="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:items-center">
            <!-- Fetch / Rescan from Device Storage -->
            <button
              type="button"
              (click)="fetchFromDeviceStorage()"
              [disabled]="isRefreshing()"
              class="w-full sm:w-auto min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/90 dark:bg-zinc-800/90 hover:bg-slate-50 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors border border-slate-200 dark:border-zinc-700 shadow-sm active:scale-95 cursor-pointer"
              title="Rescan and fetch audio from device storage">
              <svg class="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" [class.animate-spin]="isRefreshing()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/>
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
              </svg>
              <span>{{ isRefreshing() ? 'Fetching...' : 'Fetch Storage' }}</span>
            </button>

            <!-- Add / Import Audio from Device -->
            <button
              type="button"
              (click)="triggerDeviceImport()"
              [disabled]="isImporting()"
              class="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-md shadow-violet-600/20 active:scale-95 cursor-pointer">
              @if (isImporting()) {
                <svg class="animate-spin h-3.5 w-3.5 text-white" viewBox="0 0 24 24" fill="none"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg>
                <span>Importing...</span>
              } @else {
                <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
                <span>Add Audio</span>
              }
            </button>
          </div>

          <!-- Stats Pill -->
          <div class="px-3.5 py-1.5 rounded-xl bg-white/85 dark:bg-zinc-900/80 border border-slate-200 dark:border-zinc-800 text-center sm:text-right w-full sm:w-auto shadow-xs dark:shadow-none">
            <span class="font-bold text-slate-800 dark:text-white text-xs font-mono">
              {{ libraryService.songCount() }} tracks • {{ libraryService.totalStorageFormatted() }}
            </span>
          </div>
        </div>
      </div>

      <!-- Background AI Separation Live Progress Card -->
      @if (sessionService.isProcessing()) {
        <div class="rounded-2xl bg-gradient-to-r from-violet-50 via-white to-indigo-50 dark:from-violet-950/80 dark:via-zinc-900/90 dark:to-violet-950/80 border border-violet-200 dark:border-violet-500/50 p-4 text-xs text-violet-900 dark:text-violet-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in shadow-lg shadow-violet-900/5 dark:shadow-violet-600/15">
          <div class="flex items-center gap-3.5 min-w-0">
            <div class="h-10 w-10 rounded-xl bg-violet-100 dark:bg-violet-600/25 text-violet-600 dark:text-violet-300 border border-violet-200 dark:border-violet-500/40 flex items-center justify-center shrink-0">
              <svg class="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
              </svg>
            </div>
            <div class="overflow-hidden min-w-0">
              <div class="flex items-center gap-2">
                <span class="font-bold text-slate-900 dark:text-white text-sm truncate">AI Separation Running in Background</span>
                <span class="px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 font-mono text-[11px] font-bold border border-violet-200 dark:border-violet-500/30">
                  {{ audioEngine.progressPercentage() }}%
                </span>
              </div>
              <p class="text-xs text-slate-600 dark:text-zinc-300 truncate mt-0.5">
                {{ sessionService.currentSource()?.metadata?.name || 'Processing Audio Track' }} • {{ audioEngine.currentStage() }}
              </p>
            </div>
          </div>
          <button
            type="button"
            (click)="openSeparator.emit()"
            class="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shrink-0 shadow-md transition-all active:scale-95 cursor-pointer">
            <span>View Progress</span>
            <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>
      }

      <!-- Background Separation Completed Celebration Banner -->
      @if (sessionService.backgroundCompletedSongTitle(); as compTitle) {
        <div class="rounded-2xl bg-gradient-to-r from-emerald-50 via-white to-teal-50 dark:from-emerald-950/80 dark:via-zinc-900/90 dark:to-emerald-950/80 border border-emerald-200 dark:border-emerald-500/50 p-4 text-xs text-emerald-900 dark:text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in shadow-lg shadow-emerald-900/5 dark:shadow-emerald-600/15">
          <div class="flex items-center gap-3.5 min-w-0">
            <div class="h-10 w-10 rounded-xl bg-emerald-100 dark:bg-emerald-600/25 text-emerald-600 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40 flex items-center justify-center shrink-0">
              <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <div class="overflow-hidden min-w-0">
              <div class="flex items-center gap-2">
                <span class="font-bold text-slate-900 dark:text-white text-sm truncate">🎉 Track Separation Complete!</span>
                <span class="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold border border-emerald-200 dark:border-emerald-500/30">
                  Ready in Library
                </span>
              </div>
              <p class="text-xs text-slate-600 dark:text-zinc-300 truncate mt-0.5">
                <strong class="text-emerald-700 dark:text-emerald-200">{{ compTitle }}</strong> was saved with Tight Voice & Music stems.
              </p>
            </div>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button
              type="button"
              (click)="openSeparator.emit()"
              class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer">
              <span>View Stems</span>
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
            <button
              type="button"
              (click)="sessionService.backgroundCompletedSongTitle.set(null)"
              class="p-2 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              aria-label="Dismiss banner">
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        </div>
      }

      <!-- Active In-Library Player Card (When a song is selected) -->
      @if (activeSong(); as song) {
        <div class="rounded-3xl bg-gradient-to-r from-white/95 via-violet-50/75 to-white/95 dark:from-zinc-900/90 dark:via-violet-950/30 dark:to-zinc-900/90 border border-violet-200 dark:border-violet-500/40 p-4 sm:p-6 shadow-xl shadow-violet-950/5 dark:shadow-2xl backdrop-blur-xl space-y-4 animate-fade-in relative overflow-hidden">
          
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div class="flex items-center gap-3 sm:gap-3.5 min-w-0">
              @if (song.thumbnailUrl) {
                <img [src]="song.thumbnailUrl" alt="Thumbnail" class="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl object-cover border border-violet-200 dark:border-violet-500/30 shrink-0 shadow-md" />
              } @else {
                <div class="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl bg-violet-50 dark:bg-zinc-900 border border-violet-200 dark:border-violet-500/30 flex items-center justify-center p-2.5 shrink-0 shadow-sm dark:shadow-lg">
                  <img src="favicon.svg" alt="PureStem" class="h-full w-full object-contain" />
                </div>
              }
              <div class="overflow-hidden min-w-0">
                <div class="flex items-center gap-2">
                </div>
                <h3 class="font-bold text-slate-900 dark:text-white text-sm sm:text-base md:text-lg truncate max-w-xs sm:max-w-md font-display mt-0.5">
                  {{ song.title }}
                </h3>
                <p class="text-xs text-slate-500 dark:text-zinc-400 truncate">
                  Duration: {{ validator.formatDuration(song.duration) }}
                  @if (song.hasTrimmedGaps) {
                    • <span class="text-amber-600 dark:text-amber-300 font-medium">Gaps Trimmed (-{{ song.savedGapSeconds }}s)</span>
                  }
                </p>
              </div>
            </div>

            <!-- Track Mode Badge: Tight Vocal Only -->
            <div class="w-full sm:w-auto flex items-center justify-end">
              <span class="px-3 py-1.5 rounded-xl bg-violet-100/80 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-500/30 text-violet-700 dark:text-violet-200 text-xs font-semibold flex items-center gap-1.5 shadow-xs dark:shadow-sm">
                <span class="h-1.5 w-1.5 rounded-full bg-violet-600 dark:bg-violet-400 animate-ping"></span>
                <span>Final Tight Vocal Only</span>
              </span>
            </div>
          </div>

          <!-- Controls Bar -->
          <div class="bg-slate-50/90 dark:bg-zinc-950/70 p-4 rounded-2xl border border-slate-200/90 dark:border-zinc-800/80 space-y-3">
            
            <!-- Progress Bar & Queue Indicator -->
            <div class="space-y-1">
              <input
                type="range"
                min="0"
                [max]="trackDuration() || 100"
                [value]="currentTime()"
                (input)="onSeek($event)"
                class="w-full"
                aria-label="Seek track" />
              <div class="flex justify-between items-center text-[11px] font-mono text-slate-500 dark:text-zinc-400 px-0.5">
                <span>{{ validator.formatDuration(currentTime()) }}</span>
                <span class="text-[10px] text-slate-500 dark:text-zinc-400 font-sans flex items-center gap-1.5 font-medium">
                  <span>Track {{ currentTrackNumber() }} of {{ filteredSongs().length }}</span>
                  @if (isShuffle()) {
                    <span class="text-violet-600 dark:text-violet-400 font-semibold">• 🔀 Shuffle</span>
                  }
                  @if (repeatMode() === 'one') {
                    <span class="text-amber-600 dark:text-amber-400 font-semibold">• 🔂 Repeat 1</span>
                  }
                </span>
                <span>{{ validator.formatDuration(trackDuration()) }}</span>
              </div>
            </div>

            <!-- Native Music App Transport Row -->
            <div class="flex items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-zinc-800/60">
              
              <!-- Left: Shuffle Toggle -->
              <button
                type="button"
                (click)="toggleShuffle()"
                class="p-2.5 rounded-xl transition-all flex items-center justify-center cursor-pointer active:scale-90"
                [class]="isShuffle() ? 'text-violet-700 dark:text-violet-300 bg-violet-100 dark:bg-violet-600/25 border border-violet-300 dark:border-violet-500/40 shadow-xs' : 'text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-300 hover:bg-slate-200/60 dark:hover:bg-zinc-800/60'"
                title="Shuffle Order (play in random sequence)">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="16 3 21 3 21 8"/>
                  <line x1="4" y1="20" x2="21" y2="3"/>
                  <polyline points="21 16 21 21 16 21"/>
                  <line x1="15" y1="15" x2="21" y2="21"/>
                  <line x1="4" y1="4" x2="9" y2="9"/>
                </svg>
              </button>

              <!-- Center: Previous | Play/Pause | Next -->
              <div class="flex items-center gap-2 sm:gap-3">
                <!-- Previous Track -->
                <button
                  type="button"
                  (click)="playPreviousTrack()"
                  class="h-10 w-10 rounded-xl bg-white dark:bg-zinc-800/90 hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 flex items-center justify-center transition-all active:scale-95 cursor-pointer shadow-xs border border-slate-200 dark:border-zinc-700/60"
                  title="Previous Track">
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="19 20 9 12 19 4 19 20"/>
                    <line x1="5" y1="19" x2="5" y2="5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
                  </svg>
                </button>

                <!-- Play / Pause Button -->
                <button
                  type="button"
                  (click)="togglePlay()"
                  class="h-12 w-12 rounded-2xl bg-gradient-to-tr from-violet-600 to-indigo-500 hover:from-violet-500 hover:to-indigo-400 text-white flex items-center justify-center shadow-lg shadow-violet-600/30 transition-transform active:scale-95 cursor-pointer"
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

                <!-- Next Track -->
                <button
                  type="button"
                  (click)="playNextTrack(false)"
                  class="h-10 w-10 rounded-xl bg-white dark:bg-zinc-800/90 hover:bg-slate-100 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-200 flex items-center justify-center transition-all active:scale-95 cursor-pointer shadow-xs border border-slate-200 dark:border-zinc-700/60"
                  title="Next Track">
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="5 4 15 12 5 20 5 4"/>
                    <line x1="19" y1="5" x2="19" y2="19" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
                  </svg>
                </button>
              </div>

              <!-- Right: Repeat Mode & Close -->
              <div class="flex items-center gap-1">
                <!-- Repeat Mode Toggle -->
                <button
                  type="button"
                  (click)="cycleRepeatMode()"
                  class="relative p-2.5 rounded-xl transition-all flex items-center justify-center cursor-pointer active:scale-90"
                  [class]="repeatMode() !== 'none' ? 'text-violet-700 dark:text-violet-300 bg-violet-100 dark:bg-violet-600/25 border border-violet-300 dark:border-violet-500/40 shadow-xs' : 'text-slate-400 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-300 hover:bg-slate-200/60 dark:hover:bg-zinc-800/60'"
                  [title]="repeatMode() === 'one' ? 'Repeat One (loop current song)' : repeatMode() === 'all' ? 'Repeat All (loop entire library)' : 'Repeat Off'">
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polyline points="17 1 21 5 17 9"/>
                    <path d="M3 11V9a4 4 0 0 1 4-4h14"/>
                    <polyline points="7 23 3 19 7 15"/>
                    <path d="M21 13v2a4 4 0 0 1-4 4H3"/>
                  </svg>
                  @if (repeatMode() === 'one') {
                    <span class="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-violet-600 text-[9px] font-bold text-white shadow-sm">1</span>
                  }
                </button>

                <!-- Close Player -->
                <button
                  type="button"
                  (click)="closePlayer()"
                  class="p-2 text-slate-400 dark:text-zinc-500 hover:text-slate-900 dark:hover:text-white rounded-xl hover:bg-slate-200/70 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                  title="Close Player">
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                  </svg>
                </button>
              </div>

            </div>

            <!-- Native Volume Controls Row -->
            <div class="flex items-center justify-between pt-2.5 border-t border-slate-200 dark:border-zinc-800/60 text-xs">
              
              <!-- Native Volume Adjuster -->
              <div class="flex items-center gap-2">
                <!-- Mute / Unmute Button -->
                <button
                  type="button"
                  (click)="toggleMute()"
                  class="p-1.5 rounded-lg hover:bg-slate-200/80 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  [attr.aria-label]="isMuted() ? 'Unmute' : 'Mute'">
                  @if (isMuted() || volume() === 0) {
                    <svg class="h-4 w-4 text-red-500 dark:text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                      <line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>
                    </svg>
                  } @else if (volume() <= 0.45) {
                    <svg class="h-4 w-4 text-slate-600 dark:text-zinc-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
                    </svg>
                  } @else {
                    <svg class="h-4 w-4 text-violet-600 dark:text-violet-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                      <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>
                    </svg>
                  }
                </button>

                <!-- Volume Down (-) -->
                <button
                  type="button"
                  (click)="volumeDown()"
                  class="h-7 w-7 rounded-lg bg-white dark:bg-zinc-800/90 hover:bg-slate-100 dark:hover:bg-zinc-700 border border-slate-200 dark:border-transparent text-slate-700 dark:text-zinc-200 font-bold flex items-center justify-center transition-colors text-xs active:scale-95 cursor-pointer shadow-xs dark:shadow-none"
                  title="Volume Down">
                  -
                </button>

                <!-- Volume Slider -->
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  [value]="isMuted() ? 0 : volume()"
                  (input)="onVolumeChange($event)"
                  class="w-20 sm:w-28 cursor-pointer"
                  aria-label="Volume slider" />

                <!-- Volume Up (+) -->
                <button
                  type="button"
                  (click)="volumeUp()"
                  class="h-7 w-7 rounded-lg bg-white dark:bg-zinc-800/90 hover:bg-slate-100 dark:hover:bg-zinc-700 border border-slate-200 dark:border-transparent text-slate-700 dark:text-zinc-200 font-bold flex items-center justify-center transition-colors text-xs active:scale-95 cursor-pointer shadow-xs dark:shadow-none"
                  title="Volume Up">
                  +
                </button>

                <!-- Percentage Label -->
                <span class="text-[11px] font-mono text-slate-600 dark:text-zinc-300 min-w-8">
                  {{ isMuted() ? 0 : Math.round(volume() * 100) }}%
                </span>
              </div>

              <!-- Quality Badge -->
              <div class="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                <span class="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400"></span>
                <span>Native High-Fidelity Audio</span>
              </div>

            </div>

          </div>

        </div>
      }

      <!-- Delete Success Notification -->
      @if (deleteSuccessNotice(); as notice) {
        <div class="rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 p-3.5 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3 animate-fade-in shadow-sm dark:shadow-md">
          <div class="flex items-center gap-2.5">
            <svg class="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
            <span>{{ notice }}</span>
          </div>
          <button type="button" (click)="deleteSuccessNotice.set(null)" class="text-emerald-600 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-white p-1 rounded-lg cursor-pointer">✕</button>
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
            class="w-full rounded-2xl bg-white/90 dark:bg-zinc-900/70 border border-slate-200 dark:border-zinc-800 px-4 py-3 pl-11 text-xs sm:text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 shadow-xs dark:shadow-none" />
          <svg class="h-4 w-4 text-slate-400 dark:text-zinc-500 absolute left-4 top-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
        </div>
      }

      <!-- Songs List -->
      @if (filteredSongs().length > 0) {
        <div class="space-y-3">
          @for (song of filteredSongs(); track song.id) {
            <div class="rounded-2xl border p-4 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group backdrop-blur-md"
              [class]="activeSong()?.id === song.id ? 'bg-violet-50/90 dark:bg-violet-950/25 border-violet-300 dark:border-violet-500/50 shadow-lg shadow-violet-500/10' : 'bg-white/88 dark:bg-zinc-900/60 hover:bg-white dark:hover:bg-zinc-900/90 border-slate-200/90 dark:border-zinc-800/80 hover:border-violet-300 dark:hover:border-violet-500/40 shadow-sm dark:shadow-none'">
              
              <!-- Song Details -->
              <div class="flex items-center gap-3.5 overflow-hidden">
                @if (song.thumbnailUrl) {
                  <img [src]="song.thumbnailUrl" alt="Thumb" class="h-12 w-12 rounded-xl object-cover border border-slate-200 dark:border-zinc-800 shrink-0 shadow-xs" />
                } @else {
                  <div class="h-12 w-12 rounded-xl bg-slate-100 dark:bg-zinc-900 text-slate-500 dark:text-zinc-400 border border-slate-200 dark:border-zinc-700/60 flex items-center justify-center shrink-0 p-2 group-hover:border-violet-300 dark:group-hover:border-violet-500/40 transition-colors">
                    <img src="favicon.svg" alt="PureStem" class="h-full w-full object-contain" />
                  </div>
                }
                <div class="overflow-hidden">
                  <div class="flex items-center gap-2">
                    <h4 class="text-sm font-semibold text-slate-900 dark:text-white truncate max-w-xs sm:max-w-md" [title]="song.title">
                      {{ song.title }}
                    </h4>
                    @if (activeSong()?.id === song.id && isPlaying()) {
                      <span class="flex items-center gap-1 text-[10px] text-violet-700 dark:text-violet-400 font-semibold px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-500/20 border border-violet-200 dark:border-violet-500/30">
                        <span class="h-1.5 w-1.5 rounded-full bg-violet-600 dark:bg-violet-400 animate-ping"></span>
                        Playing
                      </span>
                    }
                  </div>
                  <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                    @if (song.duration) {
                      <span class="font-mono text-[11px]">{{ validator.formatDuration(song.duration) }}</span>
                      <span>•</span>
                    }
                    <span class="text-[10px] uppercase font-semibold text-slate-700 dark:text-zinc-300 bg-slate-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded border border-slate-200/70 dark:border-transparent">
                      {{ song.format }}
                    </span>
                    @if (song.hasTrimmedGaps) {
                      <span>•</span>
                      <span class="text-[10px] text-amber-700 dark:text-amber-300 font-medium">Gaps Trimmed (-{{ song.savedGapSeconds }}s)</span>
                    }
                    @if (song.id.includes('import')) {
                      <span>•</span>
                      <span class="text-[10px] text-violet-700 dark:text-violet-300 font-medium">Device Imported</span>
                    }
                  </div>
                </div>
              </div>

              <!-- Action Buttons -->
              <div class="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-2 pt-3 sm:pt-0 border-t border-slate-200/80 dark:border-zinc-800/60 sm:border-t-0 shrink-0">
                
                <!-- Play in Library Player -->
                <button
                  type="button"
                  (click)="activeSong()?.id === song.id ? togglePlay() : playSong(song, 'vocals')"
                  class="min-h-[38px] py-2 px-3.5 rounded-xl text-white text-xs font-semibold flex items-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer"
                  [class]="activeSong()?.id === song.id ? 'bg-violet-600 dark:bg-violet-500 hover:bg-violet-500 dark:hover:bg-violet-400 ring-2 ring-violet-400/40' : 'bg-violet-600 hover:bg-violet-500'">
                  @if (activeSong()?.id === song.id && isPlaying()) {
                    <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                      <rect x="6" y="4" width="4" height="16" rx="1"/>
                      <rect x="14" y="4" width="4" height="16" rx="1"/>
                    </svg>
                    <span>Pause</span>
                  } @else {
                    <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                      <polygon points="5 3 19 12 5 21 5 3"/>
                    </svg>
                    <span>{{ activeSong()?.id === song.id ? 'Resume' : 'Play' }}</span>
                  }
                </button>

                <div class="flex items-center gap-1.5">
                  <!-- Separate with AI button (if imported or unseparated) -->
                  @if (song.id.includes('import')) {
                    <button
                      type="button"
                      (click)="separateImportedSong(song)"
                      class="min-h-[38px] py-2 px-3 rounded-xl bg-violet-50 dark:bg-zinc-800 hover:bg-violet-100 dark:hover:bg-zinc-700 text-violet-700 dark:text-violet-300 text-xs font-medium flex items-center gap-1 border border-violet-200 dark:border-violet-500/30 transition-colors cursor-pointer"
                      title="Separate Vocals & Music with AI">
                      <svg class="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
                      </svg>
                      <span>Separate</span>
                    </button>
                    <!-- Download Tight Vocal Button -->
                    <button
                      type="button"
                      (click)="libraryService.exportStem(song, 'vocals')"
                      class="min-h-[38px] px-3 py-2 rounded-xl bg-white dark:bg-zinc-800/80 hover:bg-slate-50 dark:hover:bg-zinc-700/80 border border-slate-200 dark:border-zinc-700/60 text-slate-700 dark:text-zinc-200 hover:text-slate-900 dark:hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs dark:shadow-none"
                      [title]="song.hasTrimmedGaps ? 'Download Final Tight Vocal' : 'Download Vocal'">
                      <svg class="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                        <polyline points="7 10 12 15 17 10"/>
                        <line x1="12" y1="15" x2="12" y2="3"/>
                      </svg>
                      <span>{{ song.hasTrimmedGaps ? 'Tight Vocal' : 'Vocal' }}</span>
                    </button>
                  }

                  <!-- Delete Song -->
                  <button
                    type="button"
                    (click)="promptDelete(song)"
                    class="min-h-[38px] min-w-[38px] flex items-center justify-center p-2 text-slate-400 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-xl transition-colors cursor-pointer"
                    title="Remove from Library">
                    <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M3 6h18"/>
                      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
                      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
                    </svg>
                  </button>
                </div>

              </div>

            </div>
          }
        </div>
      } @else if (libraryService.songCount() === 0) {
        <!-- Empty Library State -->
        <div class="rounded-3xl bg-white/80 dark:bg-zinc-900/40 border border-dashed border-slate-300 dark:border-zinc-800 p-10 sm:p-14 text-center space-y-4 backdrop-blur-md">
          <div class="h-16 w-16 mx-auto rounded-2xl bg-violet-50 dark:bg-zinc-900 border border-violet-200 dark:border-violet-500/30 flex items-center justify-center p-3 shadow-md shadow-violet-500/10">
            <img src="favicon.svg" alt="PureStem" class="h-full w-full object-contain" />
          </div>
          <div>
            <h3 class="font-display text-lg font-bold text-slate-900 dark:text-white">Your PureStem Library is Empty</h3>
            <p class="text-xs sm:text-sm text-slate-600 dark:text-zinc-400 max-w-md mx-auto mt-1">
              When you download separated songs, they are automatically stored in your device's private storage. You can also import songs directly from your device!
            </p>
          </div>
          <div class="pt-2 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              (click)="triggerDeviceImport()"
              class="px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold text-xs flex items-center gap-1.5 transition-all shadow-md cursor-pointer">
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              <span>Add Audio File from Device</span>
            </button>
            <button
              type="button"
              (click)="fetchFromDeviceStorage()"
              class="px-4 py-2.5 rounded-xl bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-300 font-semibold text-xs flex items-center gap-1.5 transition-colors border border-slate-200 dark:border-zinc-700 shadow-xs dark:shadow-none cursor-pointer">
              <svg class="h-4 w-4 text-violet-600 dark:text-violet-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/>
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>
              </svg>
              <span>Fetch from Device Storage</span>
            </button>
          </div>
        </div>
      }

      <!-- Remove Song Confirmation Modal (Non-blocking & 100% PWA reliable) -->
      @if (songToDelete(); as song) {
        <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-black/80 backdrop-blur-sm animate-fade-in" role="dialog" aria-modal="true">
          <div class="w-full max-w-sm rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 p-6 space-y-4 shadow-2xl">
            <div class="flex items-center gap-3">
              <div class="h-10 w-10 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
                </svg>
              </div>
              <div class="overflow-hidden">
                <h3 class="font-bold text-slate-900 dark:text-white text-base">Remove Song</h3>
                <p class="text-xs text-slate-500 dark:text-zinc-400">From Device Storage</p>
              </div>
            </div>
            <p class="text-xs text-slate-600 dark:text-zinc-300 leading-relaxed">
              Are you sure you want to remove <span class="font-semibold text-slate-900 dark:text-white">"{{ song.title }}"</span>? This will permanently delete the saved stems and audio files from this device's storage.
            </p>
            <div class="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-zinc-800">
              <button
                type="button"
                (click)="songToDelete.set(null)"
                class="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer">
                Cancel
              </button>
              <button
                type="button"
                (click)="executeDelete()"
                class="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-red-600 hover:bg-red-500 shadow-md shadow-red-600/30 transition-all cursor-pointer">
                Remove Song
              </button>
            </div>
          </div>
        </div>
      }

    </div>
  `
})
export class LibraryComponent {
  readonly libraryService = inject(LibraryService);
  readonly validator = inject(SourceValidationService);
  readonly playerService = inject(AudioPlayerService);
  readonly sessionService = inject(SessionService);
  readonly audioEngine = inject(AudioEngineService);

  readonly openSeparator = output<void>();

  readonly deviceFileInputRef = viewChild<ElementRef<HTMLInputElement>>('deviceFileInput');

  readonly Math = Math;

  readonly searchQuery = signal<string>('');

  // Forward playback signals from LibraryService
  readonly activeSong = this.libraryService.activeSong;
  readonly activeStem = this.libraryService.activeStem;
  readonly isPlaying = this.libraryService.isPlaying;
  readonly currentTime = this.libraryService.currentTime;
  readonly trackDuration = this.libraryService.trackDuration;
  readonly isShuffle = this.libraryService.isShuffle;
  readonly repeatMode = this.libraryService.repeatMode;
  readonly volume = this.libraryService.volume;
  readonly isMuted = this.libraryService.isMuted;
  readonly currentTrackNumber = this.libraryService.currentTrackNumber;

  // Device import & fetch state
  readonly isImporting = signal<boolean>(false);
  readonly isRefreshing = signal<boolean>(false);

  // Deletion modal & feedback state
  readonly songToDelete = signal<SavedSong | null>(null);
  readonly deleteSuccessNotice = signal<string | null>(null);

  readonly filteredSongs = computed(() => {
    const q = this.searchQuery().toLowerCase().trim();
    const all = this.libraryService.songs();
    if (!q) return all;
    return all.filter(s => s.title.toLowerCase().includes(q));
  });

  readonly currentTrackIndex = computed(() => {
    const song = this.activeSong();
    if (!song) return -1;
    return this.filteredSongs().findIndex(s => s.id === song.id);
  });

  triggerDeviceImport(): void {
    this.deviceFileInputRef()?.nativeElement.click();
  }

  async onDeviceFileSelected(e: Event): Promise<void> {
    const target = e.target as HTMLInputElement;
    if (target.files && target.files.length > 0) {
      const file = target.files[0];
      this.isImporting.set(true);
      try {
        await this.libraryService.importFromDevice(file);
      } catch (err) {
        console.error('Import failed:', err);
        alert('Could not import audio file into device library.');
      } finally {
        this.isImporting.set(false);
        target.value = '';
      }
    }
  }

  async fetchFromDeviceStorage(): Promise<void> {
    this.isRefreshing.set(true);
    try {
      await this.libraryService.refreshStorage();
    } finally {
      setTimeout(() => this.isRefreshing.set(false), 500);
    }
  }

  async separateImportedSong(song: SavedSong): Promise<void> {
    const blob = await this.libraryService.getAudioBlob(song.vocalsFilename);
    if (!blob) {
      alert('Could not read audio file from device storage.');
      return;
    }
    const file = new File([blob], `${song.title}.${song.format}`, { type: `audio/${song.format}` });
    const meta = await this.validator.extractFileMetadata(file);

    const source: AudioSource = {
      id: `file-${Date.now()}`,
      sourceType: 'file',
      file,
      metadata: meta
    };

    this.sessionService.setAudioSource(source);
    this.openSeparator.emit();
  }

  onSearchInput(e: Event): void {
    const val = (e.target as HTMLInputElement).value;
    this.searchQuery.set(val);
  }

  async playSong(song: SavedSong, stem: 'vocals' | 'instrumental' = 'vocals'): Promise<void> {
    this.playerService.stopAll();
    await this.libraryService.playSong(song, stem);
  }

  async switchActiveStem(stem: 'vocals' | 'instrumental'): Promise<void> {
    await this.libraryService.switchActiveStem(stem);
  }

  togglePlay(): void {
    this.libraryService.togglePlay();
  }

  onSeek(e: Event): void {
    const val = parseFloat((e.target as HTMLInputElement).value);
    this.libraryService.seek(val);
  }

  onVolumeChange(e: Event): void {
    const val = parseFloat((e.target as HTMLInputElement).value);
    this.libraryService.setVolume(val);
  }

  toggleMute(): void {
    this.libraryService.toggleMute();
  }

  volumeUp(): void {
    this.libraryService.volumeUp();
  }

  volumeDown(): void {
    this.libraryService.volumeDown();
  }

  toggleShuffle(): void {
    this.libraryService.toggleShuffle();
  }

  cycleRepeatMode(): void {
    this.libraryService.cycleRepeatMode();
  }

  async playPreviousTrack(): Promise<void> {
    await this.libraryService.playPreviousTrack();
  }

  async playNextTrack(autoAdvance = false): Promise<void> {
    await this.libraryService.playNextTrack(autoAdvance);
  }

  closePlayer(): void {
    this.libraryService.closePlayer();
  }

  promptDelete(song: SavedSong): void {
    this.songToDelete.set(song);
  }

  async executeDelete(): Promise<void> {
    const song = this.songToDelete();
    if (!song) return;

    this.songToDelete.set(null);
    const title = song.title;

    await this.libraryService.deleteSong(song.id);

    this.deleteSuccessNotice.set(`Removed "${title}" from your device library.`);
    setTimeout(() => {
      this.deleteSuccessNotice.set(null);
    }, 4000);
  }
}
