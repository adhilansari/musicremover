import { Component, inject, viewChild, ElementRef, AfterViewInit, signal, computed, output } from '@angular/core';
import { SessionService } from '../../services/session.service';
import { AudioPlayerService } from '../../services/audio-player.service';
import { DownloadService } from '../../services/download.service';
import { SourceValidationService } from '../../services/source-validation.service';
import { LibraryService } from '../../services/library.service';
import { AudioEngineService } from '../../services/audio-engine.service';

@Component({
  selector: 'app-results',
  template: `
    @if (sessionService.separationResult(); as result) {
      <div class="w-full max-w-5xl mx-auto space-y-8 animate-fade-in py-4">
        
        <!-- Results Header -->
        <div class="text-center space-y-2">
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold shadow-sm dark:shadow-none">
            <svg class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
            Separation Complete
          </span>
          <h2 class="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Your Stems are Ready
          </h2>
          <p class="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
            Source: <strong class="text-slate-900 dark:text-zinc-200">{{ result.sourceFilename }}</strong> • 
            Engine: <span class="text-violet-600 dark:text-violet-400 font-semibold">{{ result.engine === 'local-ai' ? 'HTDemucs Transformer' : 'In-Browser DSP' }}</span>
          </p>
        </div>

        <!-- Download Success & Cleanup Notification -->
        @if (downloadSuccessNotice()) {
          <div class="rounded-2xl bg-emerald-50/90 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 p-4 text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3 animate-fade-in shadow-md shadow-emerald-900/5 dark:shadow-emerald-500/10">
            <div class="flex items-center gap-3">
              <div class="h-9 w-9 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-200 dark:border-emerald-500/30">
                <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                  <polyline points="20 6 9 17 4 12"/>
                </svg>
              </div>
              <div class="overflow-hidden">
                <p class="font-semibold text-emerald-900 dark:text-emerald-200 truncate">
                  Downloaded: <span class="text-slate-900 dark:text-white font-mono">{{ downloadSuccessNotice() }}</span>
                </p>
                <p class="text-[11px] text-emerald-700/90 dark:text-emerald-400/80">
                  ✓ Automatically saved to Device Library • Unwanted temporary server files removed.
                </p>
              </div>
            </div>
            <button
              type="button"
              (click)="downloadSuccessNotice.set(null)"
              class="p-1.5 text-emerald-600 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-white rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-500/20 transition-colors shrink-0"
              aria-label="Dismiss notice">
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        }

        <!-- Library Saved Notification Banner -->
        @if (librarySaveNotice()) {
          <div class="rounded-2xl bg-violet-50/90 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/30 p-4 text-xs sm:text-sm text-violet-900 dark:text-violet-200 flex items-center justify-between gap-3 animate-fade-in shadow-md shadow-violet-900/5 dark:shadow-violet-500/10">
            <div class="flex items-center gap-3">
              <div class="h-9 w-9 rounded-xl bg-violet-100 dark:bg-violet-500/20 text-violet-600 dark:text-violet-300 flex items-center justify-center shrink-0 border border-violet-200 dark:border-violet-500/30">
                <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                </svg>
              </div>
              <div>
                <p class="font-semibold text-slate-900 dark:text-white">{{ librarySaveNotice() }}</p>
                <p class="text-[11px] text-slate-600 dark:text-zinc-400">Accessible anytime offline in your device library, even with no internet connection.</p>
              </div>
            </div>
            <button
              type="button"
              (click)="openLibrary.emit()"
              class="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-medium text-xs flex items-center gap-1.5 transition-colors shrink-0 shadow-md shadow-violet-600/20">
              <span>Go to Library</span>
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          </div>
        }

        <!-- Hidden Native Audio Elements for Web Audio API binding -->
        <audio #vocalsAudio [src]="activeVocalsTrack()?.blobUrl || result.vocals.blobUrl" preload="metadata"></audio>
        <audio #instrumentalAudio [src]="result.instrumental.blobUrl" preload="metadata"></audio>

        <!-- Stems Grid (Side by side on desktop, stacked on mobile) -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          <!-- CARD 1: Vocals Stem -->
          <div class="rounded-3xl bg-white/90 dark:bg-zinc-900/80 border border-violet-200/90 dark:border-violet-500/30 p-6 sm:p-7 shadow-xl shadow-violet-950/5 dark:shadow-xl backdrop-blur-xl space-y-5 relative overflow-hidden group">
            
            <div class="flex items-start justify-between gap-4">
              <div class="flex items-center gap-3.5">
                <div class="h-12 w-12 rounded-2xl bg-violet-100 dark:bg-violet-600/20 text-violet-600 dark:text-violet-400 border border-violet-200 dark:border-violet-500/40 flex items-center justify-center shrink-0 shadow-sm dark:shadow-lg dark:shadow-violet-600/10">
                  <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
                    <line x1="12" y1="19" x2="12" y2="22"/>
                  </svg>
                </div>
                <div>
                  <div class="flex items-center gap-2">
                    <h3 class="font-bold text-slate-900 dark:text-white text-base font-display">Isolated Vocals</h3>
                    <span class="px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-500/20 text-[10px] font-semibold text-violet-700 dark:text-violet-300 uppercase">
                      {{ result.vocals.format }}
                    </span>
                  </div>
                  <p class="text-xs text-slate-500 dark:text-zinc-400">Pure singing & spoken content</p>
                </div>
              </div>

              <!-- Mini Status Indicator -->
              @if (playerService.currentlyPlaying() === 'vocals') {
                <span class="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-100 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-xs font-medium animate-pulse">
                  <span class="h-1.5 w-1.5 rounded-full bg-violet-600 dark:bg-violet-400"></span>
                  Playing
                </span>
              }
            </div>

            <!-- Listening Mode Selector (Gap-Trimmed vs Original Timing) -->
            @if (result.vocalsTrimmed) {
              <div class="flex items-center p-1 bg-slate-100 dark:bg-zinc-950/80 rounded-xl border border-slate-200 dark:border-zinc-800 text-xs gap-1">
                <button
                  type="button"
                  (click)="setVocalsMode('trimmed')"
                  class="flex-1 min-h-[38px] py-1.5 px-2.5 rounded-lg font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  [class]="vocalsPlaybackMode() === 'trimmed' ? 'bg-violet-600 text-white shadow-sm font-semibold' : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'">
                  <svg class="h-3.5 w-3.5 shrink-0" [class]="vocalsPlaybackMode() === 'trimmed' ? 'text-amber-300' : 'text-amber-500 dark:text-amber-300'" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
                  </svg>
                  <span class="sm:hidden">⚡ Continuous</span>
                  <span class="hidden sm:inline">Continuous Vocal (Gaps Trimmed)</span>
                </button>
                <button
                  type="button"
                  (click)="setVocalsMode('original')"
                  class="flex-1 min-h-[38px] py-1.5 px-2.5 rounded-lg font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                  [class]="vocalsPlaybackMode() === 'original' ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm font-semibold border border-slate-200/80 dark:border-transparent' : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'">
                  <svg class="h-3.5 w-3.5 text-slate-500 dark:text-zinc-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                  </svg>
                  <span class="sm:hidden">⏱️ Original</span>
                  <span class="hidden sm:inline">Original Timing</span>
                </button>
              </div>
            }

            <!-- Gap Trimming Smart Notice -->
            @if (result.hasTrimmedGaps && vocalsPlaybackMode() === 'trimmed') {
              <div class="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 px-3.5 py-2 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300/90">
                <svg class="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>
                </svg>
                <span>
                  Trimmed <strong>{{ result.savedGapSeconds }}s</strong> of long non-vocal pauses for a tight acapella listening experience.
                </span>
              </div>
            }

            <!-- Interactive Player Controls -->
            <div class="space-y-3 bg-slate-50/90 dark:bg-zinc-950/60 p-4 rounded-2xl border border-slate-200/90 dark:border-zinc-800/80">
              
              <!-- Play / Pause & Time Bar -->
              <div class="flex items-center gap-3">
                <button
                  type="button"
                  (click)="playerService.togglePlay('vocals')"
                  class="h-11 w-11 rounded-xl bg-violet-600 hover:bg-violet-500 text-white flex items-center justify-center shrink-0 transition-transform active:scale-95 shadow-md shadow-violet-600/20 cursor-pointer"
                  [attr.aria-label]="playerService.currentlyPlaying() === 'vocals' ? 'Pause Vocals' : 'Play Vocals'">
                  @if (playerService.currentlyPlaying() === 'vocals') {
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

                <!-- Seek Slider with Time Display -->
                <div class="flex-1 space-y-1">
                  <input
                    type="range"
                    min="0"
                    [max]="playerService.vocalsDuration() || activeVocalsTrack()?.duration || result.duration"
                    [value]="playerService.vocalsCurrentTime()"
                    (input)="onSeek('vocals', $event)"
                    class="w-full"
                    aria-label="Vocals track seek bar" />
                  
                  <div class="flex justify-between text-[11px] font-mono text-slate-500 dark:text-zinc-400 px-0.5">
                    <span>{{ validator.formatDuration(playerService.vocalsCurrentTime()) }}</span>
                    <span>{{ validator.formatDuration(playerService.vocalsDuration() || activeVocalsTrack()?.duration || result.duration) }}</span>
                  </div>
                </div>
              </div>

              <!-- Native Volume Controls -->
              <div class="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-zinc-800/60 text-slate-500 dark:text-zinc-400 text-xs">
                <!-- Mute toggle -->
                <button
                  type="button"
                  (click)="toggleMute('vocals')"
                  class="p-1.5 rounded-lg hover:bg-slate-200/80 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  [attr.aria-label]="playerService.vocalsVolume() === 0 ? 'Unmute Vocals' : 'Mute Vocals'">
                  @if (playerService.vocalsVolume() === 0) {
                    <svg class="h-4 w-4 text-red-500 dark:text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                      <line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>
                    </svg>
                  } @else if (playerService.vocalsVolume() <= 0.45) {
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

                <!-- Step down -->
                <button
                  type="button"
                  (click)="volumeDown('vocals')"
                  class="h-7 w-7 rounded-lg bg-white dark:bg-zinc-800/90 hover:bg-slate-100 dark:hover:bg-zinc-700 border border-slate-200 dark:border-transparent text-slate-700 dark:text-zinc-200 font-bold flex items-center justify-center transition-colors text-xs active:scale-95 cursor-pointer shadow-xs dark:shadow-none"
                  title="Volume Down">
                  -
                </button>

                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  [value]="playerService.vocalsVolume()"
                  (input)="onVolumeChange('vocals', $event)"
                  class="w-20 sm:w-28 cursor-pointer"
                  aria-label="Vocals volume" />

                <!-- Step up -->
                <button
                  type="button"
                  (click)="volumeUp('vocals')"
                  class="h-7 w-7 rounded-lg bg-white dark:bg-zinc-800/90 hover:bg-slate-100 dark:hover:bg-zinc-700 border border-slate-200 dark:border-transparent text-slate-700 dark:text-zinc-200 font-bold flex items-center justify-center transition-colors text-xs active:scale-95 cursor-pointer shadow-xs dark:shadow-none"
                  title="Volume Up">
                  +
                </button>

                <span class="text-[11px] font-mono text-slate-600 dark:text-zinc-300 min-w-8">
                  {{ Math.round(playerService.vocalsVolume() * 100) }}%
                </span>
              </div>

            </div>

            <!-- Single Track Download Actions -->
            <div class="space-y-2">
              <button
                type="button"
                (click)="downloadActiveVocals()"
                class="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all border border-violet-500/40 shadow-md shadow-violet-600/20 cursor-pointer">
                <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>
                  Download {{ (vocalsPlaybackMode() === 'trimmed' && result.vocalsTrimmed) ? 'Continuous Vocals' : 'Original Vocals' }} ({{ result.vocals.format.toUpperCase() }})
                </span>
              </button>

              @if (result.vocalsTrimmed) {
                <button
                  type="button"
                  (click)="downloadAlternateVocals()"
                  class="w-full py-2 px-3 rounded-lg text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200 hover:bg-slate-100/80 dark:hover:bg-zinc-800/40 text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
                  <span>
                    Also download {{ (vocalsPlaybackMode() === 'trimmed') ? 'Original Timing track' : 'Gap-Trimmed Continuous track' }}
                  </span>
                </button>
              }
            </div>

          </div>

          <!-- CARD 2: Instrumental Stem -->
          <div class="rounded-3xl bg-white/90 dark:bg-zinc-900/80 border border-sky-200/90 dark:border-indigo-500/30 p-6 sm:p-7 shadow-xl shadow-sky-950/5 dark:shadow-xl backdrop-blur-xl space-y-6 relative overflow-hidden group">
            
            <div class="flex items-start justify-between gap-4">
              <div class="flex items-center gap-3.5">
                <div class="h-12 w-12 rounded-2xl bg-sky-50 dark:bg-zinc-900 border border-sky-200 dark:border-indigo-500/40 flex items-center justify-center p-2 shrink-0 shadow-sm dark:shadow-lg dark:shadow-indigo-600/10">
                  <img src="favicon.svg" alt="PureStem" class="h-full w-full object-contain" />
                </div>
                <div>
                  <div class="flex items-center gap-2">
                    <h3 class="font-bold text-slate-900 dark:text-white text-base font-display">Instrumental</h3>
                    <span class="px-2 py-0.5 rounded-full bg-sky-100 dark:bg-indigo-500/20 text-[10px] font-semibold text-sky-700 dark:text-indigo-300 uppercase">
                      {{ result.instrumental.format }}
                    </span>
                  </div>
                  <p class="text-xs text-slate-500 dark:text-zinc-400">Accompaniment without vocals</p>
                </div>
              </div>

              <!-- Mini Status Indicator -->
              @if (playerService.currentlyPlaying() === 'instrumental') {
                <span class="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-100 dark:bg-indigo-500/20 text-sky-700 dark:text-indigo-300 text-xs font-medium animate-pulse">
                  <span class="h-1.5 w-1.5 rounded-full bg-sky-600 dark:bg-indigo-400"></span>
                  Playing
                </span>
              }
            </div>

            <!-- Interactive Player Controls -->
            <div class="space-y-3 bg-slate-50/90 dark:bg-zinc-950/60 p-4 rounded-2xl border border-slate-200/90 dark:border-zinc-800/80">
              
              <!-- Play / Pause & Time Bar -->
              <div class="flex items-center gap-3">
                <button
                  type="button"
                  (click)="playerService.togglePlay('instrumental')"
                  class="h-11 w-11 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center shrink-0 transition-transform active:scale-95 shadow-md shadow-indigo-600/20 cursor-pointer"
                  [attr.aria-label]="playerService.currentlyPlaying() === 'instrumental' ? 'Pause Instrumental' : 'Play Instrumental'">
                  @if (playerService.currentlyPlaying() === 'instrumental') {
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

                <!-- Seek Slider with Time Display -->
                <div class="flex-1 space-y-1">
                  <input
                    type="range"
                    min="0"
                    [max]="playerService.instrumentalDuration() || result.duration"
                    [value]="playerService.instrumentalCurrentTime()"
                    (input)="onSeek('instrumental', $event)"
                    class="w-full"
                    aria-label="Instrumental track seek bar" />
                  
                  <div class="flex justify-between text-[11px] font-mono text-slate-500 dark:text-zinc-400 px-0.5">
                    <span>{{ validator.formatDuration(playerService.instrumentalCurrentTime()) }}</span>
                    <span>{{ validator.formatDuration(playerService.instrumentalDuration() || result.duration) }}</span>
                  </div>
                </div>
              </div>

              <!-- Native Volume Controls -->
              <div class="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-zinc-800/60 text-slate-500 dark:text-zinc-400 text-xs">
                <!-- Mute toggle -->
                <button
                  type="button"
                  (click)="toggleMute('instrumental')"
                  class="p-1.5 rounded-lg hover:bg-slate-200/80 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  [attr.aria-label]="playerService.instrumentalVolume() === 0 ? 'Unmute Instrumental' : 'Mute Instrumental'">
                  @if (playerService.instrumentalVolume() === 0) {
                    <svg class="h-4 w-4 text-red-500 dark:text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                      <line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>
                    </svg>
                  } @else if (playerService.instrumentalVolume() <= 0.45) {
                    <svg class="h-4 w-4 text-slate-600 dark:text-zinc-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                      <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
                    </svg>
                  } @else {
                    <svg class="h-4 w-4 text-indigo-600 dark:text-indigo-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                      <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>
                    </svg>
                  }
                </button>

                <!-- Step down -->
                <button
                  type="button"
                  (click)="volumeDown('instrumental')"
                  class="h-7 w-7 rounded-lg bg-white dark:bg-zinc-800/90 hover:bg-slate-100 dark:hover:bg-zinc-700 border border-slate-200 dark:border-transparent text-slate-700 dark:text-zinc-200 font-bold flex items-center justify-center transition-colors text-xs active:scale-95 cursor-pointer shadow-xs dark:shadow-none"
                  title="Volume Down">
                  -
                </button>

                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  [value]="playerService.instrumentalVolume()"
                  (input)="onVolumeChange('instrumental', $event)"
                  class="w-20 sm:w-28 cursor-pointer"
                  aria-label="Instrumental volume" />

                <!-- Step up -->
                <button
                  type="button"
                  (click)="volumeUp('instrumental')"
                  class="h-7 w-7 rounded-lg bg-white dark:bg-zinc-800/90 hover:bg-slate-100 dark:hover:bg-zinc-700 border border-slate-200 dark:border-transparent text-slate-700 dark:text-zinc-200 font-bold flex items-center justify-center transition-colors text-xs active:scale-95 cursor-pointer shadow-xs dark:shadow-none"
                  title="Volume Up">
                  +
                </button>

                <span class="text-[11px] font-mono text-slate-600 dark:text-zinc-300 min-w-8">
                  {{ Math.round(playerService.instrumentalVolume() * 100) }}%
                </span>
              </div>

            </div>

            <!-- Single Track Download Button -->
            <button
              type="button"
              (click)="downloadInstrumental()"
              class="w-full py-3 px-4 rounded-xl bg-slate-900 dark:bg-zinc-800 hover:bg-slate-800 dark:hover:bg-zinc-700 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all border border-slate-800 dark:border-zinc-700 hover:border-indigo-500/50 shadow-sm cursor-pointer">
              <svg class="h-4 w-4 text-sky-400 dark:text-indigo-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Download Instrumental ({{ result.instrumental.format.toUpperCase() }})</span>
            </button>

          </div>

        </div>

        <!-- Master Actions Bar -->
        <div class="rounded-3xl bg-white/85 dark:bg-zinc-900/60 border border-slate-200/90 dark:border-zinc-800/80 p-5 sm:p-6 flex flex-col md:flex-row items-center justify-between gap-4 shadow-lg shadow-slate-900/5 dark:shadow-none backdrop-blur-xl">
          
          <div class="flex flex-wrap items-center gap-3 w-full md:w-auto">
            <!-- Download Both as ZIP Button -->
            <button
              type="button"
              (click)="downloadBothZip()"
              class="flex-1 sm:flex-initial py-3.5 px-6 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 font-bold text-white text-xs sm:text-sm shadow-lg shadow-violet-600/25 flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer">
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
                <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
                <line x1="12" y1="22.08" x2="12" y2="12"/>
              </svg>
              <span>Download Both Tracks (.ZIP)</span>
            </button>

            <!-- Download Original (Unedited) File Button -->
            <button
              type="button"
              (click)="downloadOriginalAudio()"
              class="flex-1 sm:flex-initial py-3.5 px-5 rounded-xl bg-amber-50 dark:bg-zinc-800 hover:bg-amber-100 dark:hover:bg-zinc-700 border border-amber-200 dark:border-amber-500/30 hover:border-amber-300 dark:hover:border-amber-500/60 text-amber-800 dark:text-amber-200 dark:hover:text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer shadow-sm dark:shadow-md"
              title="Download original audio file as uploaded or extracted without any AI editing">
              <svg class="h-4 w-4 text-amber-600 dark:text-amber-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Download Original (Unedited)</span>
            </button>

            <!-- Save to Device Library Button -->
            @if (!isSavedToLibrary()) {
              <button
                type="button"
                (click)="saveToDeviceLibrary()"
                [disabled]="isSavingToLibrary()"
                class="flex-1 sm:flex-initial py-3.5 px-5 rounded-xl bg-white dark:bg-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-700 border border-slate-200 dark:border-zinc-700 hover:border-violet-300 dark:hover:border-violet-500/50 text-slate-800 dark:text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all active:scale-95 shadow-xs dark:shadow-none cursor-pointer">
                @if (isSavingToLibrary()) {
                  <svg class="animate-spin h-4 w-4 text-violet-600 dark:text-violet-400" viewBox="0 0 24 24" fill="none"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path></svg>
                  <span>Saving to Device...</span>
                } @else {
                  <svg class="h-4 w-4 text-emerald-600 dark:text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
                    <polyline points="17 21 17 13 7 13 7 21"/>
                    <polyline points="7 3 7 8 15 8"/>
                  </svg>
                  <span>Save to Device Library</span>
                }
              </button>
            } @else {
              <div class="flex items-center gap-2">
                <span class="inline-flex items-center gap-1.5 py-3 px-4 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                  <svg class="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                  Saved in Library
                </span>
                <button
                  type="button"
                  (click)="openLibrary.emit()"
                  class="py-3 px-3.5 rounded-xl bg-violet-100 dark:bg-violet-600/30 hover:bg-violet-200 dark:hover:bg-violet-600/50 border border-violet-200 dark:border-violet-500/40 text-violet-700 dark:text-violet-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer">
                  <span>Open</span>
                  <svg class="h-3.5 w-3.5 text-violet-600 dark:text-violet-300" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
                </button>
              </div>
            }
          </div>

          <!-- Clean Session & New Song Buttons -->
          <div class="flex items-center gap-3 w-full md:w-auto justify-end">
            <button
              type="button"
              (click)="clearSession()"
              class="w-full sm:w-auto py-3.5 px-5 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50/70 dark:bg-transparent hover:bg-red-100 dark:hover:bg-red-500/10 text-red-700 dark:text-red-300 font-semibold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer">
              <svg class="h-4 w-4 text-red-600 dark:text-red-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M3 6h18"/>
                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
              </svg>
              <span>Clear Session</span>
            </button>
          </div>

        </div>

      </div>
    }
  `
})
export class ResultsComponent implements AfterViewInit {
  readonly sessionService = inject(SessionService);
  readonly playerService = inject(AudioPlayerService);
  readonly downloadService = inject(DownloadService);
  readonly validator = inject(SourceValidationService);
  readonly libraryService = inject(LibraryService);
  readonly audioEngine = inject(AudioEngineService);

  readonly openLibrary = output<void>();

  readonly vocalsAudioRef = viewChild<ElementRef<HTMLAudioElement>>('vocalsAudio');
  readonly instrumentalAudioRef = viewChild<ElementRef<HTMLAudioElement>>('instrumentalAudio');

  readonly Math = Math;

  readonly vocalsPlaybackMode = signal<'trimmed' | 'original'>('trimmed');
  readonly downloadSuccessNotice = signal<string | null>(null);
  readonly isSavingToLibrary = signal<boolean>(false);
  readonly librarySaveNotice = signal<string | null>(null);

  readonly isSavedToLibrary = computed(() => {
    const res = this.sessionService.separationResult();
    if (!res) return false;
    return !!this.libraryService.findSavedSong(res.jobId, this.getBaseFilename());
  });

  readonly activeVocalsTrack = computed(() => {
    const res = this.sessionService.separationResult();
    if (!res) return null;
    if (this.vocalsPlaybackMode() === 'trimmed' && res.vocalsTrimmed) {
      return res.vocalsTrimmed;
    }
    return res.vocals;
  });

  ngAfterViewInit(): void {
    const vAudio = this.vocalsAudioRef()?.nativeElement;
    const iAudio = this.instrumentalAudioRef()?.nativeElement;

    if (vAudio) {
      this.playerService.registerPlayer('vocals', vAudio);
    }
    if (iAudio) {
      this.playerService.registerPlayer('instrumental', iAudio);
    }
  }

  setVocalsMode(mode: 'trimmed' | 'original'): void {
    this.vocalsPlaybackMode.set(mode);
    const track = this.activeVocalsTrack();
    if (track) {
      this.playerService.switchTrackSource('vocals', track.blobUrl);
    }
  }

  onSeek(type: 'vocals' | 'instrumental', e: Event): void {
    const val = parseFloat((e.target as HTMLInputElement).value);
    this.playerService.seek(type, val);
  }

  onVolumeChange(type: 'vocals' | 'instrumental', e: Event): void {
    const val = parseFloat((e.target as HTMLInputElement).value);
    this.playerService.setVolume(type, val);
  }

  private prevVocalsVol = 1;
  private prevInstVol = 1;

  toggleMute(type: 'vocals' | 'instrumental'): void {
    if (type === 'vocals') {
      const current = this.playerService.vocalsVolume();
      if (current === 0) {
        this.playerService.setVolume('vocals', this.prevVocalsVol || 0.8);
      } else {
        this.prevVocalsVol = current;
        this.playerService.setVolume('vocals', 0);
      }
    } else {
      const current = this.playerService.instrumentalVolume();
      if (current === 0) {
        this.playerService.setVolume('instrumental', this.prevInstVol || 0.8);
      } else {
        this.prevInstVol = current;
        this.playerService.setVolume('instrumental', 0);
      }
    }
  }

  volumeUp(type: 'vocals' | 'instrumental'): void {
    const cur = type === 'vocals' ? this.playerService.vocalsVolume() : this.playerService.instrumentalVolume();
    const next = Math.min(1, Math.round((cur + 0.1) * 100) / 100);
    this.playerService.setVolume(type, next);
  }

  volumeDown(type: 'vocals' | 'instrumental'): void {
    const cur = type === 'vocals' ? this.playerService.vocalsVolume() : this.playerService.instrumentalVolume();
    const next = Math.max(0, Math.round((cur - 0.1) * 100) / 100);
    this.playerService.setVolume(type, next);
  }

  private async handleSuccessfulDownload(filename: string): Promise<void> {
    // Only after a successful download, immediately purge unwanted temporary server files
    this.sessionService.purgeServerJob();
    this.downloadSuccessNotice.set(filename);

    // If not already in library, save to device library (guaranteed deduplication)
    if (!this.isSavedToLibrary()) {
      try {
        const res = this.sessionService.separationResult();
        if (res) {
          const thumb = this.sessionService.currentSource()?.youtubeMetadata?.thumbnailUrl;
          await this.libraryService.saveSeparation(res, this.getBaseFilename(), thumb);
        }
      } catch (err) {
        console.warn('Auto-save to library notice:', err);
      }
    }

    setTimeout(() => {
      if (this.downloadSuccessNotice() === filename) {
        this.downloadSuccessNotice.set(null);
      }
    }, 8000);
  }

  getBaseFilename(): string {
    const source = this.sessionService.currentSource();
    if (source?.youtubeMetadata?.title) {
      return source.youtubeMetadata.title.replace(/[\\/*?:"<>|]/g, '_').replace(/\s+/g, ' ').trim();
    }
    const original = this.sessionService.separationResult()?.sourceFilename || 'PureStem Track';
    const idx = original.lastIndexOf('.');
    const base = idx !== -1 ? original.substring(0, idx) : original;
    return base.replace(/[\\/*?:"<>|]/g, '_').replace(/\s+/g, ' ').trim() || 'PureStem Track';
  }

  async saveToDeviceLibrary(): Promise<void> {
    const res = this.sessionService.separationResult();
    if (!res || this.isSavingToLibrary()) return;

    if (this.isSavedToLibrary()) {
      this.librarySaveNotice.set(`"${this.getBaseFilename()}" is already saved in your device library!`);
      setTimeout(() => this.librarySaveNotice.set(null), 5000);
      return;
    }

    this.isSavingToLibrary.set(true);
    try {
      const thumb = this.sessionService.currentSource()?.youtubeMetadata?.thumbnailUrl;
      await this.libraryService.saveSeparation(res, this.getBaseFilename(), thumb);
      this.librarySaveNotice.set(`"${this.getBaseFilename()}" is stored permanently on your device!`);
      setTimeout(() => {
        this.librarySaveNotice.set(null);
      }, 7000);
    } catch (err) {
      console.error('Failed to save to device library:', err);
      alert('Could not save to device storage. Please check browser storage permissions.');
    } finally {
      this.isSavingToLibrary.set(false);
    }
  }

  async downloadActiveVocals(): Promise<void> {
    const res = this.sessionService.separationResult();
    if (!res) return;
    const track = this.activeVocalsTrack() || res.vocals;
    const isTrimmed = this.vocalsPlaybackMode() === 'trimmed' && !!res.vocalsTrimmed;
    const label = isTrimmed ? 'Vocals (Continuous)' : 'Vocals (Original)';
    const filename = `${this.getBaseFilename()} — ${label}.${track.format}`;
    const success = await this.downloadService.downloadBlob(track.blob, filename);
    if (success) {
      this.handleSuccessfulDownload(filename);
    }
  }

  async downloadAlternateVocals(): Promise<void> {
    const res = this.sessionService.separationResult();
    if (!res || !res.vocalsTrimmed) return;
    const isCurrentlyTrimmed = this.vocalsPlaybackMode() === 'trimmed';
    const label = isCurrentlyTrimmed ? 'Vocals (Original)' : 'Vocals (Continuous)';
    const track = isCurrentlyTrimmed ? res.vocals : res.vocalsTrimmed;
    const filename = `${this.getBaseFilename()} — ${label}.${track.format}`;
    const success = await this.downloadService.downloadBlob(track.blob, filename);
    if (success) {
      this.handleSuccessfulDownload(filename);
    }
  }

  async downloadInstrumental(): Promise<void> {
    const res = this.sessionService.separationResult();
    if (!res) return;
    const filename = `${this.getBaseFilename()} — Instrumental.${res.instrumental.format}`;
    const success = await this.downloadService.downloadBlob(res.instrumental.blob, filename);
    if (success) {
      this.handleSuccessfulDownload(filename);
    }
  }

  async downloadBothZip(): Promise<void> {
    const res = this.sessionService.separationResult();
    if (!res) return;
    const zipName = `${this.getBaseFilename()} — Separated Stems.zip`;
    const success = await this.downloadService.downloadZip(
      res.vocals,
      res.instrumental,
      this.getBaseFilename(),
      res.zipBlob,
      res.vocalsTrimmed
    );
    if (success) {
      this.handleSuccessfulDownload(zipName);
    }
  }

  async downloadOriginalAudio(): Promise<void> {
    const res = this.sessionService.separationResult();
    const source = this.sessionService.currentSource();

    // 1. If user uploaded a local audio file, download the exact source file
    if (source?.file) {
      const origName = source.file.name;
      const success = await this.downloadService.downloadBlob(source.file, origName);
      if (success) {
        this.handleSuccessfulDownload(origName);
      }
      return;
    }

    // 2. If original track is already packaged in separation result
    if (res?.original?.blob) {
      const origName = `${this.getBaseFilename()} — Original.${res.original.format}`;
      const success = await this.downloadService.downloadBlob(res.original.blob, origName);
      if (success) {
        this.handleSuccessfulDownload(origName);
      }
      return;
    }

    // 3. If extracted from YouTube via backend, fetch pristine original input stream
    if (res?.jobId && res.engine === 'local-ai') {
      try {
        const streamRes = await fetch(`${this.audioEngine.backendApiUrl}/api/jobs/${res.jobId}/stream/original`);
        if (streamRes.ok) {
          const blob = await streamRes.blob();
          const origName = `${this.getBaseFilename()} — Original.wav`;
          const success = await this.downloadService.downloadBlob(blob, origName);
          if (success) {
            this.handleSuccessfulDownload(origName);
          }
          return;
        }
      } catch (err) {
        console.warn('Backend original stream retrieval failed:', err);
      }
    }

    alert('Original unedited audio stream is not available for this session.');
  }

  clearSession(): void {
    this.sessionService.clearSession();
  }
}

