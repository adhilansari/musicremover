import { Component, inject, input, output } from '@angular/core';
import { PwaService } from '../../services/pwa.service';
import { AudioEngineService } from '../../services/audio-engine.service';
import { LibraryService } from '../../services/library.service';

@Component({
  selector: 'app-header',
  template: `
    <header class="sticky top-0 z-40 w-full border-b border-zinc-800/80 bg-[#07090e]/85 backdrop-blur-md transition-all">
      <div class="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        
        <!-- Brand Logo & Navigation -->
        <div class="flex items-center gap-4 sm:gap-6">
          <a href="#" (click)="$event.preventDefault(); tabChange.emit('separator')" class="flex items-center gap-3 group focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 rounded-lg">
            <div class="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-violet-600 to-indigo-500 shadow-lg shadow-violet-500/20 group-hover:scale-105 transition-transform">
              <svg class="h-5 w-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
              </svg>
            </div>
            <div>
              <div class="flex items-center gap-2">
                <span class="font-display text-xl font-bold tracking-tight text-white group-hover:text-violet-200 transition-colors">
                  Pure<span class="text-violet-400">Stem</span>
                </span>
                <span class="hidden sm:inline-flex items-center rounded-full bg-violet-500/10 px-2 py-0.5 text-[10px] font-medium text-violet-300 border border-violet-500/20">
                  PWA
                </span>
              </div>
              <p class="hidden sm:block text-[11px] text-zinc-400">Privacy-First AI Vocal Remover</p>
            </div>
          </a>

          <!-- App Navigation Tabs (Separate vs Device Library) -->
          <nav class="flex items-center p-1 bg-zinc-900/90 rounded-xl border border-zinc-800">
            <button
              type="button"
              (click)="tabChange.emit('separator')"
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
              [class]="currentTab() === 'separator' ? 'bg-violet-600 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'">
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
              </svg>
              <span>Separate</span>
            </button>

            <button
              type="button"
              (click)="tabChange.emit('library')"
              class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all relative"
              [class]="currentTab() === 'library' ? 'bg-violet-600 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'">
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
              </svg>
              <span>Library</span>
              @if (libraryService.songCount() > 0) {
                <span class="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-violet-400/20 text-violet-300 border border-violet-400/30">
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
            class="ml-1 text-[11px] text-violet-400 hover:text-violet-300 hover:underline focus:outline-none"
            title="Switch Engine">
            (switch)
          </button>
        </div>

        <!-- Navigation & Actions -->
        <div class="flex items-center gap-2 sm:gap-3">
          <!-- How It Works Button -->
          <button
            type="button"
            (click)="openHowItWorks.emit()"
            class="hidden md:inline-flex px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800/60 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
            How It Works
          </button>

          <!-- Privacy Button -->
          <button
            type="button"
            (click)="openPrivacy.emit()"
            class="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800/60 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">
            <svg class="h-3.5 w-3.5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            </svg>
            Privacy
          </button>

          <!-- Install App Button (Only when installable, or show Installed status if already installed) -->
          @if (pwaService.isInstalled()) {
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-lg">
              <svg class="h-3.5 w-3.5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
              <span class="hidden sm:inline">App Installed</span>
            </span>
          } @else if (pwaService.canInstall()) {
            <button
              type="button"
              (click)="installPwa()"
              class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 active:scale-95 rounded-lg shadow-sm shadow-violet-600/30 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400">
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Install App</span>
            </button>
          }
        </div>

      </div>
    </header>
  `
})
export class HeaderComponent {
  readonly pwaService = inject(PwaService);
  readonly engineService = inject(AudioEngineService);
  readonly libraryService = inject(LibraryService);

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
