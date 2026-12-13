import { Component, inject, output } from '@angular/core';
import { SessionService } from '../../services/session.service';
import { AudioEngineService } from '../../services/audio-engine.service';

@Component({
  selector: 'app-processing',
  template: `
    <div class="w-full max-w-xl mx-auto space-y-8 animate-fade-in py-8">
      
      <!-- Processing Card -->
      <div class="rounded-3xl bg-white/88 dark:bg-zinc-900/80 border border-violet-200/80 dark:border-zinc-800 p-6 sm:p-10 shadow-2xl shadow-violet-950/10 dark:shadow-black/50 backdrop-blur-xl text-center space-y-8">
        
        <!-- Track Header -->
        <div class="space-y-2">
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-100 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/20 text-violet-700 dark:text-violet-300 text-xs font-semibold">
            <span class="h-2 w-2 rounded-full bg-violet-600 dark:bg-violet-400 animate-ping"></span>
            AI Audio Separation in Progress
          </span>
          <h2 class="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white font-display truncate max-w-md mx-auto" [title]="sessionService.currentSource()?.metadata?.name">
            {{ sessionService.currentSource()?.metadata?.name }}
          </h2>
          <p class="text-xs text-slate-500 dark:text-zinc-400">
            Engine: {{ audioEngine.activeEngine() === 'local-ai' ? 'HTDemucs Transformer' : 'In-Browser DSP' }}
          </p>
        </div>

        <!-- Animated Waveform Visualizer Graphic -->
        <div class="flex items-center justify-center gap-1.5 h-20 px-4">
          <div class="w-1.5 h-10 bg-violet-500/70 rounded-full animate-wave-1"></div>
          <div class="w-1.5 h-16 bg-violet-600 dark:bg-violet-400 rounded-full animate-wave-2"></div>
          <div class="w-1.5 h-8 bg-indigo-400/70 rounded-full animate-wave-3"></div>
          <div class="w-1.5 h-14 bg-indigo-500 dark:bg-indigo-400 rounded-full animate-wave-4"></div>
          <div class="w-1.5 h-20 bg-purple-600 dark:bg-purple-500 rounded-full animate-wave-1"></div>
          <div class="w-1.5 h-12 bg-violet-400 dark:bg-violet-300 rounded-full animate-wave-2"></div>
          <div class="w-1.5 h-16 bg-violet-600 dark:bg-violet-500 rounded-full animate-wave-3"></div>
          <div class="w-1.5 h-6 bg-sky-500/80 dark:bg-indigo-400/70 rounded-full animate-wave-4"></div>
          <div class="w-1.5 h-14 bg-purple-500 dark:bg-purple-400 rounded-full animate-wave-1"></div>
          <div class="w-1.5 h-10 bg-violet-600 rounded-full animate-wave-2"></div>
        </div>

        <!-- Real Progress Bar & Stage -->
        <div class="space-y-3">
          <div class="flex justify-between items-center text-xs font-medium px-1">
            <span class="text-slate-700 dark:text-zinc-300 font-semibold flex items-center gap-2">
              <svg class="h-4 w-4 text-violet-600 dark:text-violet-400 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 12a9 9 0 1 1-6.219-8.56" />
              </svg>
              {{ audioEngine.currentStage() || 'Separating Audio Tracks...' }}
            </span>
            <span class="text-violet-700 dark:text-violet-400 font-mono font-bold text-sm">
              {{ audioEngine.progressPercentage() }}%
            </span>
          </div>

          <div class="h-2.5 w-full bg-slate-100 dark:bg-zinc-950 rounded-full overflow-hidden border border-slate-200 dark:border-zinc-800 p-0.5">
            <div
              class="h-full bg-gradient-to-r from-violet-600 via-indigo-500 to-sky-500 rounded-full transition-all duration-300 ease-out shadow-sm shadow-violet-500/40"
              [style.width.%]="audioEngine.progressPercentage()">
            </div>
          </div>
        </div>

        <!-- Action Buttons (Background Operation Support) -->
        <div class="pt-4 border-t border-slate-200/80 dark:border-zinc-800/80 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            (click)="openLibrary.emit()"
            class="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold shadow-lg shadow-violet-600/25 flex items-center gap-2 transition-all cursor-pointer">
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M9 18V5l12-2v13"/>
              <circle cx="6" cy="18" r="3"/>
              <circle cx="18" cy="16" r="3"/>
            </svg>
            <span>Listen to Library in Background →</span>
          </button>
          <button
            type="button"
            (click)="sessionService.cancelProcessing()"
            class="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-zinc-700 hover:border-red-400 dark:hover:border-red-500/50 hover:bg-red-50 dark:hover:bg-red-500/10 text-slate-700 dark:text-zinc-300 hover:text-red-700 dark:hover:text-red-300 text-xs font-semibold transition-all cursor-pointer">
            Cancel Processing
          </button>
        </div>

      </div>

    </div>
  `
})
export class ProcessingComponent {
  readonly sessionService = inject(SessionService);
  readonly audioEngine = inject(AudioEngineService);
  readonly openLibrary = output<void>();
}
