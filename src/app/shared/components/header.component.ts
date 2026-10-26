import { Component, inject, input, output } from '@angular/core';
import { PwaService } from '../../services/pwa.service';
import { AudioEngineService } from '../../services/audio-engine.service';
import { LibraryService } from '../../services/library.service';
import { SessionService } from '../../services/session.service';

@Component({
  selector: 'app-header',
  template: `
    <!-- Top Sticky Header -->
    <header class="sticky top-0 z-40 w-full border-b border-zinc-800/80 bg-[#07090e]/95 backdrop-blur-xl transition-all">
      <div class="mx-auto flex h-16 max-w-6xl items-center justify-between px-3 sm:px-6 gap-2">
        
        <!-- Brand Logo -->
        <div class="flex items-center gap-2 sm:gap-4 shrink-0">
          <a href="#" (click)="$event.preventDefault(); tabChange.emit('separator')" class="flex items-center gap-2 sm:gap-2.5 group focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 rounded-xl shrink-0">
            <div class="relative flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-xl overflow-hidden shadow-md shadow-violet-500/25 group-hover:scale-105 transition-transform shrink-0 border border-violet-500/30">
              <img src="favicon.svg" alt="PureStem Logo" class="h-full w-full object-contain p-0.5" />
            </div>
            <div>
              <div class="flex items-center gap-1.5">
                <span class="font-display text-lg sm:text-xl font-bold tracking-tight text-white group-hover:text-violet-200 transition-colors">
                  Pure<span class="text-violet-400">Stem</span>
                </span>
                <span class="hidden sm:inline-flex items-center rounded-full bg-violet-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-violet-300 border border-violet-500/20">
                  PWA
                </span>
              </div>
            </div>
          </a>

          <!-- App Navigation Tabs (Visible on Tablet & Desktop) -->
          <nav class="hidden sm:flex items-center p-1 bg-zinc-900/90 rounded-xl border border-zinc-800/80 shadow-inner">
            <button
              type="button"
              (click)="tabChange.emit('separator')"
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer"
              [class]="currentTab() === 'separator' ? 'bg-violet-600 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'">
              <svg class="h-3.5 w-3.5" [class.animate-spin]="sessionService.isProcessing()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
              </svg>
              <span>Separate</span>
              @if (sessionService.isProcessing()) {
                <span class="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-violet-400/20 text-violet-300 border border-violet-400/30 animate-pulse">
                  {{ engineService.progressPercentage() }}%
                </span>
              }
            </button>

            <button
              type="button"
              (click)="tabChange.emit('library')"
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all relative whitespace-nowrap cursor-pointer"
              [class]="currentTab() === 'library' ? 'bg-violet-600 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'">
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
              </svg>
              <span>Library</span>
              @if (libraryService.songCount() > 0) {
                <span class="ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-violet-400/20 text-violet-300 border border-violet-400/30">
                  {{ libraryService.songCount() }}
                </span>
              }
            </button>
          </nav>
        </div>

        <!-- Middle Engine Badge (Visible on Desktop) -->
        <div class="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full bg-zinc-900/90 border border-zinc-800 text-xs">
          <span class="flex h-2 w-2 rounded-full" [class]="engineService.backendHealth().isAvailable ? 'bg-emerald-400 shadow-sm shadow-emerald-500/50' : 'bg-amber-400'"></span>
          <span class="text-zinc-300 font-medium">
            {{ engineService.activeEngine() === 'local-ai' ? 'HTDemucs Transformer (AI)' : 'Browser DSP Engine' }}
          </span>
          <button 
            type="button"
            (click)="toggleEngine()"
            class="ml-1 text-[11px] text-violet-400 hover:text-violet-300 hover:underline focus:outline-none cursor-pointer"
            title="Switch Engine">
            (switch)
          </button>
        </div>

        <!-- Navigation & Actions (Both Desktop & Mobile) -->
        <div class="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          
          <!-- Mobile Engine Indicator Pill -->
          <button
            type="button"
            (click)="toggleEngine()"
            class="lg:hidden flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-900/80 border border-zinc-800 text-[11px] font-medium text-zinc-300 hover:text-white"
            title="Click to toggle separation engine">
            <span class="flex h-2 w-2 rounded-full" [class]="engineService.backendHealth().isAvailable ? 'bg-emerald-400' : 'bg-amber-400'"></span>
            <span>{{ engineService.activeEngine() === 'local-ai' ? 'AI' : 'DSP' }}</span>
          </button>

          <!-- How It Works (Icon on Mobile, Text on Desktop) -->
          <button
            type="button"
            (click)="openHowItWorks.emit()"
            class="p-2 sm:px-2.5 sm:py-1.5 text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-800/60 rounded-lg transition-colors focus:outline-none flex items-center gap-1"
            title="How It Works"
            aria-label="How It Works">
            <svg class="h-4 w-4 text-violet-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/>
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/>
              <line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
            <span class="hidden md:inline">How It Works</span>
          </button>

          <!-- Privacy Button (Icon on Mobile, Text on Desktop) -->
          <button
            type="button"
            (click)="openPrivacy.emit()"
            class="p-2 sm:px-2.5 sm:py-1.5 text-xs font-medium text-zinc-400 hover:text-white hover:bg-zinc-800/60 rounded-lg transition-colors focus:outline-none flex items-center gap-1"
            title="Privacy Policy"
            aria-label="Privacy Policy">
            <svg class="h-4 w-4 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            </svg>
            <span class="hidden md:inline">Privacy</span>
          </button>

          <!-- Install App Button (Only when installable, or show Installed status if already installed) -->
          @if (pwaService.isInstalled()) {
            <span class="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg">
              <svg class="h-3.5 w-3.5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
              <span class="hidden sm:inline">Installed</span>
            </span>
          } @else if (pwaService.canInstall()) {
            <button
              type="button"
              (click)="installPwa()"
              class="flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 active:scale-95 rounded-lg shadow-sm shadow-violet-600/30 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 whitespace-nowrap cursor-pointer"
              title="Install PureStem PWA"
              aria-label="Install PureStem App">
              <svg class="h-4 w-4 sm:h-3.5 sm:w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span class="hidden sm:inline">Install</span>
            </button>
          }
        </div>

      </div>
    </header>

    <!-- Mobile Fixed Bottom Navigation Bar (< sm) -->
    <nav class="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#07090e]/95 backdrop-blur-xl border-t border-zinc-800/80 px-3 py-2 flex items-center justify-around gap-2 shadow-2xl safe-area-bottom">
      <button
        type="button"
        (click)="tabChange.emit('separator')"
        class="flex-1 min-h-[46px] rounded-xl flex items-center justify-center gap-2 font-semibold text-xs transition-all active:scale-98 cursor-pointer"
        [class]="currentTab() === 'separator' ? 'bg-violet-600 text-white shadow-md shadow-violet-600/30 font-bold' : 'text-zinc-400 hover:text-zinc-200 bg-zinc-900/60 border border-zinc-800/60'">
        <svg class="h-4 w-4" [class.animate-spin]="sessionService.isProcessing()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
        </svg>
        <span>Separate Music</span>
        @if (sessionService.isProcessing()) {
          <span class="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-violet-400/30 text-violet-200 animate-pulse">
            {{ engineService.progressPercentage() }}%
          </span>
        }
      </button>

      <button
        type="button"
        (click)="tabChange.emit('library')"
        class="flex-1 min-h-[46px] rounded-xl flex items-center justify-center gap-2 font-semibold text-xs transition-all active:scale-98 relative cursor-pointer"
        [class]="currentTab() === 'library' ? 'bg-violet-600 text-white shadow-md shadow-violet-600/30 font-bold' : 'text-zinc-400 hover:text-zinc-200 bg-zinc-900/60 border border-zinc-800/60'">
        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
        </svg>
        <span>Device Library</span>
        @if (libraryService.songCount() > 0) {
          <span class="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-violet-400/20 text-violet-300 border border-violet-400/30">
            {{ libraryService.songCount() }}
          </span>
        }
      </button>
    </nav>
  `
})
export class HeaderComponent {
  readonly pwaService = inject(PwaService);
  readonly engineService = inject(AudioEngineService);
  readonly libraryService = inject(LibraryService);
  readonly sessionService = inject(SessionService);

  readonly currentTab = input<'separator' | 'library'>('separator');
  readonly tabChange = output<'separator' | 'library'>();

  readonly openHowItWorks = output<void>();
  readonly openPrivacy = output<void>();

  toggleEngine(): void {
    const current = this.engineService.activeEngine();
    if (current === 'local-ai') {
      this.engineService.setEngine('in-browser');
    } else {
      if (this.engineService.backendHealth().isAvailable) {
        this.engineService.setEngine('local-ai');
      } else {
        alert('Local Demucs service is offline. To enable studio AI separation, start "python backend/app.py". Currently running in Browser DSP mode.');
      }
    }
  }

  installPwa(): void {
    this.pwaService.promptInstall();
  }
}
