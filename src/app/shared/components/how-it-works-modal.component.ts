import { Component, input, output, HostListener } from '@angular/core';

@Component({
  selector: 'app-how-it-works-modal',
  template: `
    @if (isOpen()) {
      <div 
        (click)="close.emit()"
        class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/45 dark:bg-black/80 backdrop-blur-md animate-fade-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="how-it-works-title">
        
        <div 
          (click)="$event.stopPropagation()"
          class="relative w-full max-w-xl rounded-2xl sm:rounded-3xl bg-white/95 dark:bg-zinc-900/95 border border-slate-200 dark:border-zinc-800 p-5 sm:p-8 shadow-2xl space-y-6 text-slate-700 dark:text-zinc-300 max-h-[85vh] overflow-y-auto">
          
          <!-- Close button -->
          <button 
            type="button"
            (click)="close.emit()"
            class="absolute top-4 right-4 sm:top-5 sm:right-5 p-2 rounded-xl text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
            aria-label="Close dialog">
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>

          <!-- Header -->
          <div class="flex items-center gap-3 pr-8">
            <div class="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-violet-100 dark:bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-200 dark:border-violet-500/20 shrink-0">
              <svg class="h-5 w-5 sm:h-6 sm:w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/>
                <line x1="12" y1="17" x2="12.01" y2="17"/>
              </svg>
            </div>
            <div>
              <h3 id="how-it-works-title" class="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-display">How PureStem Works</h3>
              <p class="text-xs text-slate-500 dark:text-zinc-400">Deep learning audio stem separation made simple.</p>
            </div>
          </div>

          <!-- Steps -->
          <div class="space-y-4 text-xs sm:text-sm text-slate-700 dark:text-zinc-300">
            <div class="flex gap-3">
              <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 dark:bg-violet-600/30 text-violet-700 dark:text-violet-300 font-bold text-xs">1</span>
              <div>
                <h4 class="font-semibold text-slate-900 dark:text-white">Audio Ingestion & Preprocessing</h4>
                <p class="text-slate-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  Your audio file is decoded into multi-channel floating-point PCM audio buffers. Sample rates and channels are normalized to 44.1kHz stereo.
                </p>
              </div>
            </div>

            <div class="flex gap-3">
              <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 dark:bg-violet-600/30 text-violet-700 dark:text-violet-300 font-bold text-xs">2</span>
              <div>
                <h4 class="font-semibold text-slate-900 dark:text-white">Hybrid Transformer Separation (HTDemucs)</h4>
                <p class="text-slate-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  The AI model splits audio into time-frequency spectrogram representations and uses self-attention layers to identify vocal resonances, formant patterns, and accompaniment stems (drums, bass, guitars, synths).
                </p>
              </div>
            </div>

            <div class="flex gap-3">
              <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 dark:bg-violet-600/30 text-violet-700 dark:text-violet-300 font-bold text-xs">3</span>
              <div>
                <h4 class="font-semibold text-slate-900 dark:text-white">Vocal Isolation & Gap Trimming</h4>
                <p class="text-slate-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  Vocals are isolated cleanly while removing background instruments, with optional smart trimming to shorten long silent pauses for continuous listening.
                </p>
              </div>
            </div>

            <div class="flex gap-3">
              <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-100 dark:bg-violet-600/30 text-violet-700 dark:text-violet-300 font-bold text-xs">4</span>
              <div>
                <h4 class="font-semibold text-slate-900 dark:text-white">Instant Player & Direct Download</h4>
                <p class="text-slate-600 dark:text-zinc-400 mt-0.5 leading-relaxed">
                  Preview Continuous or Original timing vocals right away, save to your offline Device Library, or download lossless WAV, 320kbps MP3, or ZIP.
                </p>
              </div>
            </div>
          </div>

          <!-- Action -->
          <div class="pt-2">
            <button
              type="button"
              (click)="close.emit()"
              class="w-full py-3 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 font-semibold text-white text-xs sm:text-sm transition-all shadow-md shadow-violet-600/20 active:scale-98 cursor-pointer">
              Back to PureStem
            </button>
          </div>

        </div>
      </div>
    }
  `
})
export class HowItWorksModalComponent {
  readonly isOpen = input<boolean>(false);
  readonly close = output<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen()) {
      this.close.emit();
    }
  }
}
