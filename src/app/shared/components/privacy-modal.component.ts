import { Component, input, output, HostListener } from '@angular/core';

@Component({
  selector: 'app-privacy-modal',
  template: `
    @if (isOpen()) {
      <div 
        (click)="close.emit()"
        class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/45 dark:bg-black/80 backdrop-blur-md animate-fade-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-modal-title">
        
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
            <div class="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20 shrink-0">
              <svg class="h-5 w-5 sm:h-6 sm:w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            </div>
            <div>
              <h3 id="privacy-modal-title" class="text-base sm:text-lg font-bold text-slate-900 dark:text-white font-display">Privacy-First Architecture</h3>
              <p class="text-xs text-slate-500 dark:text-zinc-400">PureStem is built from the ground up to respect your audio privacy.</p>
            </div>
          </div>

          <!-- Body -->
          <div class="space-y-4 text-xs sm:text-sm text-slate-700 dark:text-zinc-300 leading-relaxed">
            <div class="rounded-xl bg-slate-50 dark:bg-zinc-950/60 p-4 border border-slate-200/80 dark:border-zinc-800/80 space-y-1.5">
              <h4 class="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <span class="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400"></span>
                In-Browser Processing Mode
              </h4>
              <p class="text-slate-600 dark:text-zinc-400">
                When using browser-based DSP mode, your audio never leaves your computer or phone. Processing runs 100% inside client-side Web Workers in RAM.
              </p>
            </div>

            <div class="rounded-xl bg-slate-50 dark:bg-zinc-950/60 p-4 border border-slate-200/80 dark:border-zinc-800/80 space-y-1.5">
              <h4 class="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <span class="h-1.5 w-1.5 rounded-full bg-violet-500 dark:bg-violet-400"></span>
                AI Processing Service Mode
              </h4>
              <p class="text-slate-600 dark:text-zinc-400">
                When using the local or self-hosted HTDemucs AI service, audio files are temporarily stored in a private transient directory. They are never saved to databases or cloud buckets. Files are immediately deleted upon session clearance, cancellation, or via an automated 10-minute expiry daemon.
              </p>
            </div>

            <div class="space-y-2">
              <h4 class="font-semibold text-slate-900 dark:text-white">What we DO NOT do:</h4>
              <ul class="list-disc list-inside space-y-1 text-slate-600 dark:text-zinc-400 pl-1">
                <li>No account registration, passwords, or emails</li>
                <li>No user tracking, advertising cookies, or analytics</li>
                <li>No persistent storage of converted tracks or original audio</li>
                <li>No indexing of music in any public or private library</li>
              </ul>
            </div>
          </div>

          <!-- Action -->
          <div class="pt-2">
            <button
              type="button"
              (click)="close.emit()"
              class="w-full py-3 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 font-semibold text-white text-xs sm:text-sm transition-all shadow-md shadow-violet-600/20 active:scale-98 cursor-pointer">
              Got it, keep my audio private
            </button>
          </div>

        </div>
      </div>
    }
  `
})
export class PrivacyModalComponent {
  readonly isOpen = input<boolean>(false);
  readonly close = output<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isOpen()) {
      this.close.emit();
    }
  }
}
