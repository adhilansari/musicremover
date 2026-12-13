import { Component } from '@angular/core';

@Component({
  selector: 'app-footer',
  template: `
    <footer class="w-full border-t border-slate-200/80 dark:border-zinc-800/60 bg-white/70 dark:bg-[#06080c]/90 backdrop-blur-md py-10 px-4 sm:px-6 text-slate-600 dark:text-zinc-400 text-xs transition-colors">
      <div class="mx-auto max-w-6xl space-y-8">
        
        <!-- Top Pillars -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6 pb-6 border-b border-slate-200/70 dark:border-zinc-800/40">
          
          <div class="space-y-2">
            <div class="flex items-center gap-2 text-slate-900 dark:text-zinc-200 font-semibold text-sm">
              <span class="flex h-5 w-5 items-center justify-center rounded-md bg-emerald-100 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
              </span>
              Strict Privacy by Design
            </div>
            <p class="text-slate-600 dark:text-zinc-400 leading-relaxed">
              No account creation, login, or cloud music library. Audio stays in transient memory or your local device and is purged immediately upon session completion.
            </p>
          </div>

          <div class="space-y-2">
            <div class="flex items-center gap-2 text-slate-900 dark:text-zinc-200 font-semibold text-sm">
              <span class="flex h-5 w-5 items-center justify-center rounded-md bg-violet-100 dark:bg-violet-500/10 text-violet-600 dark:text-violet-400">
                <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg>
              </span>
              Wide Audio Format Support
            </div>
            <p class="text-slate-600 dark:text-zinc-400 leading-relaxed">
              Accepts MP3, WAV, FLAC, M4A, AAC, OGG, and OPUS files. Exports to Lossless 16-bit WAV, high-definition 320kbps MP3, and dual-track ZIP archives.
            </p>
          </div>

          <div class="space-y-2">
            <div class="flex items-center gap-2 text-slate-900 dark:text-zinc-200 font-semibold text-sm">
              <span class="flex h-5 w-5 items-center justify-center rounded-md bg-indigo-100 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
              </span>
              Real AI Source Separation
            </div>
            <p class="text-slate-600 dark:text-zinc-400 leading-relaxed">
              Powered by Meta's HTDemucs Hybrid Transformer and browser Web Audio DSP. Does not use fake volume suppression or simple center filters.
            </p>
          </div>

        </div>

        <!-- Bottom Attribution & Copyright -->
        <div class="flex flex-col sm:flex-row items-center justify-between gap-4 text-slate-500 dark:text-zinc-400 text-[11px]">
          <div>
            PureStem Progressive Web App • Designed with Angular & Tailwind CSS. Zero analytics.
          </div>
          <div class="flex items-center gap-4">
            <span>Model: HTDemucs / Meta AI</span>
            <span>•</span>
            <span>Direct Device Downloads</span>
          </div>
        </div>

      </div>
    </footer>
  `
})
export class FooterComponent {}
