import { Injectable, signal } from '@angular/core';

export type AppTheme = 'light' | 'dark';

@Injectable({
  providedIn: 'root'
})
export class ThemeService {
  private readonly storageKey = 'purestem_theme';
  readonly theme = signal<AppTheme>('light');

  constructor() {
    this.initTheme();
  }

  private initTheme(): void {
    if (typeof window === 'undefined') return;
    let initial: AppTheme = 'light';
    try {
      const saved = localStorage.getItem(this.storageKey);
      if (saved === 'dark' || saved === 'light') {
        initial = saved;
      }
    } catch {}
    this.applyTheme(initial, false);
  }

  toggleTheme(): void {
    const next: AppTheme = this.theme() === 'light' ? 'dark' : 'light';
    this.applyTheme(next, true);
  }

  setTheme(mode: AppTheme): void {
    this.applyTheme(mode, true);
  }

  private applyTheme(mode: AppTheme, persist: boolean): void {
    this.theme.set(mode);
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      root.classList.toggle('dark', mode === 'dark');
      root.style.colorScheme = mode;

      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', mode === 'dark' ? '#07090e' : '#f8f7fc');
      }
    }
    if (persist && typeof window !== 'undefined') {
      try {
        localStorage.setItem(this.storageKey, mode);
      } catch {}
    }
  }
}
