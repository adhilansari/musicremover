import { Component, inject, signal, ElementRef, viewChild, OnInit } from '@angular/core';
import { SessionService } from '../../services/session.service';
import { SourceValidationService } from '../../services/source-validation.service';
import { AudioEngineService } from '../../services/audio-engine.service';
import { PwaService } from '../../services/pwa.service';
import { AudioSource, OutputFormat, YouTubeMetadata } from '../../models/audio.models';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-upload',
  template: `
    <div class="w-full max-w-2xl mx-auto space-y-8 animate-fade-in">
      
      <!-- Hero Banner -->
      <div class="text-center space-y-3.5">
        <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/90 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/20 text-violet-700 dark:text-violet-300 text-xs font-semibold shadow-xs shadow-violet-950/5">
          <svg class="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          </svg>
          100% Instrument-Free • Pure Human Voice • Zero Tracking
        </div>
        <h1 class="font-display text-3xl sm:text-4xl md:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
          Love the Song.<br />
          <span class="text-transparent bg-clip-text bg-gradient-to-r from-violet-600 via-indigo-600 to-sky-500 dark:from-violet-400 dark:via-indigo-300 dark:to-purple-400">
            Silence Every Instrument.
          </span>
        </h1>
        <p class="text-sm sm:text-base text-slate-600 dark:text-zinc-400 max-w-xl mx-auto leading-relaxed">
          Listen to any song or YouTube track with zero background music. AI gently lifts away drums, guitars, and beats—leaving only peaceful, uninterrupted vocals.
        </p>
      </div>

      <!-- Main Workspace Card -->
      <div class="relative rounded-3xl bg-white/88 dark:bg-zinc-900/70 border border-violet-200/75 dark:border-zinc-800/80 p-5 sm:p-7 shadow-2xl shadow-violet-950/10 dark:shadow-black/50 backdrop-blur-xl space-y-6">
        
        <!-- Source Tab Selector -->
        <div class="flex p-1 bg-slate-100/90 dark:bg-zinc-950/80 border border-slate-200/80 dark:border-zinc-800/80 rounded-xl text-xs font-semibold gap-1">
          <button
            type="button"
            (click)="activeTab.set('upload')"
            class="flex-1 min-h-[42px] py-2 px-3 rounded-lg flex items-center justify-center gap-2 transition-all cursor-pointer"
            [class]="activeTab() === 'upload' ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm border border-slate-200/80 dark:border-transparent' : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'">
            <svg class="h-4 w-4 text-violet-600 dark:text-violet-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="17 8 12 3 7 8" />
              <line x1="12" y1="3" x2="12" y2="15" />
            </svg>
            <span class="sm:hidden">Upload Audio</span>
            <span class="hidden sm:inline">Direct Audio Upload</span>
          </button>
          <button
            type="button"
            (click)="activeTab.set('youtube')"
            class="flex-1 min-h-[42px] py-2 px-3 rounded-lg flex items-center justify-center gap-2 transition-all cursor-pointer"
            [class]="activeTab() === 'youtube' ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm border border-slate-200/80 dark:border-transparent' : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'">
            <svg class="h-4 w-4 text-red-500 dark:text-red-400" viewBox="0 0 24 24" fill="currentColor">
              <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
            </svg>
            <span>YouTube Link</span>
          </button>
        </div>

        <!-- TAB 1: Direct File Upload Area -->
        @if (activeTab() === 'upload') {
          @if (!sessionService.currentSource() || sessionService.currentSource()?.sourceType !== 'file') {
            <!-- Drag and Drop Box -->
            <div
              (dragover)="onDragOver($event)"
              (dragleave)="onDragLeave($event)"
              (drop)="onDrop($event)"
              (click)="triggerFileInput()"
              class="group relative flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-6 sm:p-12 text-center cursor-pointer transition-all duration-200"
              [class]="isDragging() ? 'border-violet-500 bg-violet-50 dark:bg-violet-500/10' : 'border-violet-200 dark:border-zinc-700/70 hover:border-violet-400 dark:hover:border-violet-500/60 bg-gradient-to-b from-violet-50/40 to-sky-50/30 dark:from-zinc-950/40 dark:to-zinc-950/40 hover:from-violet-50/80 hover:to-indigo-50/50 dark:hover:bg-zinc-950/70'">
              
              <input
                #fileInput
                type="file"
                (change)="onFileSelected($event)"
                accept="audio/*,.mp3,.wav,.flac,.m4a,.aac,.ogg,.opus"
                class="hidden" />

              <div class="h-14 w-14 sm:h-16 sm:w-16 mb-3 sm:mb-4 rounded-2xl bg-white dark:bg-zinc-900 border border-violet-200 dark:border-violet-500/30 flex items-center justify-center p-3 shadow-lg shadow-violet-500/10 group-hover:scale-110 transition-transform">
                <img src="favicon.svg" alt="PureStem" class="h-full w-full object-contain" />
              </div>

              <h3 class="text-sm sm:text-base font-semibold text-slate-900 dark:text-white group-hover:text-violet-700 dark:group-hover:text-violet-200 transition-colors">
                Drop any song to hear pure vocals, or <span class="text-violet-600 dark:text-violet-400 underline underline-offset-4">browse files</span>
              </h3>
              <p class="text-xs text-slate-500 dark:text-zinc-400 mt-1 max-w-sm">
                MP3, WAV, FLAC, M4A, AAC, OGG up to 150MB — privately processed with zero music left behind.
              </p>

              <div class="mt-4 flex flex-wrap justify-center gap-1.5 text-[10px] text-slate-600 dark:text-zinc-400 font-medium">
                <span class="px-2.5 py-0.5 rounded-full bg-white/90 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700/60">Lossless WAV</span>
                <span class="px-2.5 py-0.5 rounded-full bg-white/90 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700/60">MP3 320k</span>
                <span class="px-2.5 py-0.5 rounded-full bg-white/90 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700/60">FLAC</span>
                <span class="px-2.5 py-0.5 rounded-full bg-white/90 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700/60">M4A</span>
              </div>
            </div>
          } @else {
            <!-- Selected File Card -->
            <div class="rounded-2xl bg-violet-50/70 dark:bg-zinc-950/70 border border-violet-200 dark:border-violet-500/30 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div class="flex items-center gap-3.5 min-w-0">
                <div class="h-12 w-12 rounded-xl bg-white dark:bg-zinc-900 border border-violet-200 dark:border-violet-500/30 flex items-center justify-center p-2 shrink-0 shadow-sm">
                  <img src="favicon.svg" alt="PureStem" class="h-full w-full object-contain" />
                </div>
                <div class="overflow-hidden min-w-0">
                  <h4 class="text-sm font-semibold text-slate-900 dark:text-white truncate max-w-xs sm:max-w-md" [title]="sessionService.currentSource()?.metadata?.name">
                    {{ sessionService.currentSource()?.metadata?.name }}
                  </h4>
                  <div class="flex items-center gap-2 mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                    <span>{{ sessionService.currentSource()?.metadata?.formattedSize }}</span>
                    @if (sessionService.currentSource()?.metadata?.formattedDuration) {
                      <span>•</span>
                      <span>{{ sessionService.currentSource()?.metadata?.formattedDuration }}</span>
                    }
                    <span class="px-1.5 py-0.2 bg-white dark:bg-zinc-800 border border-slate-200 dark:border-transparent text-[10px] rounded text-slate-700 dark:text-zinc-300 font-medium">
                      {{ getFileExtension(sessionService.currentSource()?.metadata?.name || '') }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Actions: Replace / Remove -->
              <div class="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  (click)="triggerFileInput()"
                  class="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-zinc-800/80 hover:bg-slate-100 dark:hover:bg-zinc-800 border border-slate-200 dark:border-transparent rounded-lg transition-colors cursor-pointer">
                  Replace
                </button>
                <button
                  type="button"
                  (click)="removeSource()"
                  class="min-h-[38px] min-w-[38px] flex items-center justify-center p-2 text-slate-500 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                  title="Remove file">
                  <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                  </svg>
                </button>
              </div>

              <input
                #fileInput
                type="file"
                (change)="onFileSelected($event)"
                accept="audio/*,.mp3,.wav,.flac,.m4a,.aac,.ogg,.opus"
                class="hidden" />
            </div>
          }
        }

        <!-- TAB 2: YouTube URL Input Area -->
        @if (activeTab() === 'youtube') {
          <div class="space-y-4">
            <div class="flex flex-col sm:flex-row gap-2">
              <div class="relative flex-1">
                <input
                  type="url"
                  [value]="youtubeInputUrl()"
                  (input)="onYouTubeInput($event)"
                  (keydown.enter)="fetchYouTubeInfo()"
                  placeholder="Paste YouTube or Shorts URL (e.g. https://www.youtube.com/watch?v=...)"
                  class="w-full rounded-xl bg-white dark:bg-zinc-950/80 border border-slate-300 dark:border-zinc-700/80 px-4 py-3 text-xs sm:text-sm text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 min-h-[44px]" />
              </div>
              <button
                type="button"
                (click)="fetchYouTubeInfo()"
                [disabled]="isFetchingYt() || !youtubeInputUrl().trim()"
                class="w-full sm:w-auto px-5 py-3 rounded-xl bg-slate-900 dark:bg-zinc-800 hover:bg-slate-800 dark:hover:bg-zinc-700 disabled:opacity-50 text-white font-semibold text-xs sm:text-sm transition-colors shrink-0 min-h-[44px] flex items-center justify-center cursor-pointer">
                {{ isFetchingYt() ? 'Checking...' : 'Inspect' }}
              </button>
            </div>

            <!-- YouTube Video Metadata Preview Card -->
            @if (youtubeMetadata()) {
              <div class="rounded-2xl bg-slate-50/90 dark:bg-zinc-950/70 border border-slate-200 dark:border-zinc-800 p-4 space-y-3">
                <div class="flex items-start gap-3">
                  <img
                    [src]="youtubeMetadata()!.thumbnailUrl"
                    alt="YouTube Thumbnail"
                    class="h-16 w-24 object-cover rounded-lg border border-slate-200 dark:border-zinc-800 shrink-0" />
                  <div class="overflow-hidden min-w-0">
                    <h4 class="text-sm font-semibold text-slate-900 dark:text-white truncate">{{ youtubeMetadata()!.title }}</h4>
                    <p class="text-xs text-slate-600 dark:text-zinc-400 mt-0.5">{{ youtubeMetadata()!.authorName }}</p>
                    <span class="inline-block mt-1 text-[10px] text-slate-500 dark:text-zinc-400">ID: {{ youtubeMetadata()!.videoId }}</span>
                  </div>
                </div>

                <!-- Ready Status Notice -->
                <div class="rounded-xl bg-violet-50 dark:bg-violet-500/10 border border-violet-200 dark:border-violet-500/20 p-3.5 text-xs text-violet-900 dark:text-violet-300/90 space-y-1.5">
                  <div class="flex items-center gap-1.5 font-semibold text-violet-800 dark:text-violet-200">
                    <svg class="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="5 3 19 12 5 21 5 3"/>
                    </svg>
                    Ready for AI Separation
                  </div>
                  <p class="leading-relaxed text-slate-700 dark:text-zinc-300">
                    Audio stream will be normalized to 44.1kHz stereo and processed with the HTDemucs AI model. Click <strong>Separate Music</strong> below to begin.
                  </p>
                </div>
              </div>
            }
          </div>
        }

        <!-- Configuration Bar: Format & Engine -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200/80 dark:border-zinc-800/80 text-xs">
          
          <!-- Output Format Selection -->
          <div class="space-y-1.5">
            <label class="block font-semibold text-slate-700 dark:text-zinc-300">Export Audio Format</label>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                (click)="sessionService.setSelectedFormat('wav')"
                class="min-h-[42px] py-2 px-3 rounded-lg border text-center transition-all font-medium cursor-pointer"
                [class]="sessionService.selectedFormat() === 'wav' ? 'bg-violet-50 dark:bg-violet-600/20 border-violet-500 text-violet-700 dark:text-violet-300 font-semibold shadow-xs' : 'bg-slate-50/80 dark:bg-zinc-950/60 border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'">
                Lossless WAV (PCM)
              </button>
              <button
                type="button"
                (click)="sessionService.setSelectedFormat('mp3')"
                class="min-h-[42px] py-2 px-3 rounded-lg border text-center transition-all font-medium cursor-pointer"
                [class]="sessionService.selectedFormat() === 'mp3' ? 'bg-violet-50 dark:bg-violet-600/20 border-violet-500 text-violet-700 dark:text-violet-300 font-semibold shadow-xs' : 'bg-slate-50/80 dark:bg-zinc-950/60 border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'">
                MP3 (320 kbps)
              </button>
            </div>
          </div>

          <!-- Engine Mode Selection -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between">
              <label class="block font-semibold text-slate-700 dark:text-zinc-300">Processing Engine</label>
              <button
                type="button"
                (click)="toggleServerSettings()"
                class="text-[11px] font-medium text-violet-600 dark:text-violet-400 hover:text-violet-700 dark:hover:text-violet-300 flex items-center gap-1 cursor-pointer transition-colors"
                title="Configure backend server URL">
                <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>
                </svg>
                <span>Server URL</span>
              </button>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                (click)="selectEngine('local-ai')"
                class="min-h-[42px] py-2 px-3 rounded-lg border text-center transition-all font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                [class]="engineService.activeEngine() === 'local-ai' ? 'bg-violet-50 dark:bg-violet-600/20 border-violet-500 text-violet-700 dark:text-violet-300 font-semibold shadow-xs' : 'bg-slate-50/80 dark:bg-zinc-950/60 border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'">
                <span class="h-2 w-2 rounded-full" [class]="engineService.backendHealth().isAvailable ? 'bg-emerald-500 shadow-sm shadow-emerald-500/50' : 'bg-slate-400 dark:bg-zinc-500'"></span>
                Demucs AI
              </button>
              <button
                type="button"
                (click)="selectEngine('in-browser')"
                class="min-h-[42px] py-2 px-3 rounded-lg border text-center transition-all font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                [class]="engineService.activeEngine() === 'in-browser' ? 'bg-sky-50 dark:bg-violet-600/20 border-sky-500 dark:border-violet-500 text-sky-700 dark:text-violet-300 font-semibold shadow-xs' : 'bg-slate-50/80 dark:bg-zinc-950/60 border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'">
                <span class="h-2 w-2 rounded-full bg-sky-500 dark:bg-blue-400 shadow-sm shadow-sky-500/50"></span>
                In-Browser DSP
              </button>
            </div>
          </div>

        </div>

        @if (showServerSettings()) {
          <div class="rounded-2xl bg-slate-50/95 dark:bg-zinc-950/90 border border-violet-200 dark:border-violet-500/30 p-4 space-y-3 animate-fade-in text-xs shadow-lg">
            <div class="flex items-center justify-between">
              <span class="font-semibold text-slate-800 dark:text-zinc-200 flex items-center gap-1.5">
                <span class="h-2 w-2 rounded-full" [class]="engineService.backendHealth().isAvailable ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-zinc-500'"></span>
                Backend Server Config
              </span>
              <span class="text-[11px] font-mono px-2 py-0.5 rounded-full" [class]="engineService.backendHealth().isAvailable ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300' : 'bg-slate-200 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400'">
                {{ engineService.backendHealth().isAvailable ? '● Connected' : '○ Offline / Unreachable' }}
              </span>
            </div>
            <div class="flex items-center gap-2">
              <input
                type="url"
                [value]="backendUrlInput()"
                (input)="backendUrlInput.set($any($event.target).value)"
                placeholder="e.g. https://your-app.hf.space or http://127.0.0.1:8000"
                class="flex-1 px-3 py-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-zinc-500 text-xs focus:outline-none focus:border-violet-500 font-mono" />
              <button
                type="button"
                (click)="saveBackendUrl()"
                class="px-3.5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-semibold text-xs transition-colors shrink-0 cursor-pointer shadow-md">
                Connect
              </button>
              <button
                type="button"
                (click)="resetBackendUrl()"
                class="px-3 py-2.5 rounded-xl bg-slate-200 dark:bg-zinc-800 hover:bg-slate-300 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white text-xs transition-colors shrink-0 cursor-pointer"
                title="Reset to default URL">
                Reset
              </button>
            </div>
            <p class="text-[11px] text-slate-600 dark:text-zinc-400 leading-relaxed">
              When hosting on Vercel, connect to a free backend: <strong>Hugging Face Spaces</strong> (16GB RAM), <strong>Cloudflare Tunnel</strong>, or local <code class="text-violet-700 dark:text-violet-300">http://127.0.0.1:8000</code>.
            </p>
          </div>
        }

        <!-- Smart Vocal Gap Trimming Feature Callout -->
        <div class="rounded-xl bg-gradient-to-r from-violet-50 to-indigo-50/70 dark:from-violet-500/10 dark:to-violet-500/10 border border-violet-200/80 dark:border-violet-500/20 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
          <div class="flex items-center gap-2.5 text-slate-700 dark:text-zinc-300">
            <div class="h-7 w-7 rounded-lg bg-violet-100 dark:bg-violet-500/20 text-violet-600 dark:text-violet-300 flex items-center justify-center shrink-0">
              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
              </svg>
            </div>
            <div>
              <span class="font-semibold text-slate-900 dark:text-white">Breath-Flow Vocal Mode</span>
              <p class="text-[11px] text-slate-600 dark:text-zinc-400">Turns long silent instrument breaks into gentle 0.8s pauses—so voice-only songs flow like live acapella.</p>
            </div>
          </div>
          <span class="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold shrink-0">
            Voice-First
          </span>
        </div>

        <!-- Resumable Task Recovery Banner (e.g. after mobile disconnect/tab refresh) -->
        @if (engineService.resumableJob() && !(validationError() || sessionService.sessionError())) {
          <div class="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex items-start gap-2.5">
              <svg class="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
              </svg>
              <div>
                <p class="font-semibold text-amber-950 dark:text-amber-100">Previous task in progress: {{ engineService.resumableJob()!.title }}</p>
                <p class="text-[11px] text-amber-700 dark:text-amber-300/80">Reconnect to check if your stems finished processing on the server.</p>
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <button
                type="button"
                (click)="sessionService.resumeSeparation()"
                class="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-white dark:text-zinc-950 font-semibold text-xs transition-colors cursor-pointer">
                Resume Task
              </button>
              <button
                type="button"
                (click)="engineService.clearResumableJob()"
                class="px-2.5 py-2 rounded-lg bg-white dark:bg-zinc-800 hover:bg-slate-100 dark:hover:bg-zinc-700 border border-amber-200 dark:border-transparent text-slate-700 dark:text-zinc-300 text-xs transition-colors cursor-pointer">
                Dismiss
              </button>
            </div>
          </div>
        }

        <!-- Validation or Session Error Banner -->
        @if (validationError() || sessionService.sessionError()) {
          <div class="rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 p-3.5 text-xs text-red-700 dark:text-red-300 space-y-2.5">
            <div class="flex items-start gap-2.5">
              <svg class="h-4 w-4 shrink-0 text-red-600 dark:text-red-400 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              <span class="break-words min-w-0">{{ validationError() || sessionService.sessionError() }}</span>
            </div>
            @if (engineService.resumableJob() || hasValidSource()) {
              <div class="flex flex-wrap items-center gap-2 pl-6">
                @if (engineService.resumableJob()) {
                  <button
                    type="button"
                    (click)="sessionService.resumeSeparation()"
                    class="px-3 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-500/20 hover:bg-amber-200 dark:hover:bg-amber-500/30 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 font-semibold text-[11px] transition-colors cursor-pointer">
                    Resume Task
                  </button>
                }
                @if (hasValidSource()) {
                  <button
                    type="button"
                    (click)="onStartSeparation()"
                    class="px-3 py-1.5 rounded-lg bg-red-100 dark:bg-red-500/20 hover:bg-red-200 dark:hover:bg-red-500/30 border border-red-300 dark:border-red-500/40 text-red-800 dark:text-red-100 font-semibold text-[11px] transition-colors cursor-pointer">
                    Retry
                  </button>
                }
              </div>
            }
          </div>
        }

        <!-- Primary Separate Action Button -->
        <button
          type="button"
          (click)="onStartSeparation()"
          [disabled]="!hasValidSource() || sessionService.isProcessing()"
          class="w-full py-4 px-6 rounded-2xl font-bold text-sm sm:text-base transition-all duration-200 shadow-xl flex items-center justify-center gap-2.5"
          [class]="hasValidSource() && !sessionService.isProcessing() ? 'bg-gradient-to-r from-violet-600 via-indigo-600 to-purple-600 hover:from-violet-500 hover:to-purple-500 text-white shadow-violet-600/25 active:scale-[0.99] cursor-pointer' : 'bg-slate-200 dark:bg-zinc-800/80 text-slate-400 dark:text-zinc-500 border border-slate-300/60 dark:border-zinc-800 cursor-not-allowed shadow-none'">
          <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
          <span>Remove Music &amp; Keep Pure Voice</span>
        </button>

      </div>

      <!-- Own PureStem Locally (Windows Desktop App Installer) -->
      @if (!isDesktop) {
        <section aria-label="Own PureStem Locally" class="relative rounded-3xl bg-gradient-to-br from-white/90 via-violet-50/60 to-sky-50/75 dark:from-zinc-900/75 dark:via-violet-950/20 dark:to-zinc-900/75 border border-violet-200/80 dark:border-zinc-800/90 p-5 sm:p-6 shadow-xl shadow-violet-950/5 dark:shadow-black/40 backdrop-blur-xl overflow-hidden">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div class="flex items-start gap-3.5">
              <div class="h-12 w-12 rounded-2xl bg-white dark:bg-zinc-900 border border-violet-200 dark:border-violet-500/30 flex items-center justify-center p-2 shrink-0 shadow-md shadow-violet-500/15">
                <img src="icons/icon-192x192.png" alt="PureStem Windows App Icon" class="h-full w-full object-contain rounded-xl" />
              </div>
              <div class="space-y-1.5">
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                    Install PureStem Desktop App
                  </h2>
                  <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 text-sky-800 dark:text-sky-300 text-[10px] font-semibold">
                    Windows 10 / 11 (64-bit)
                  </span>
                </div>
                <p class="text-xs text-slate-600 dark:text-zinc-400 leading-relaxed max-w-xl">
                  Prefer unlimited offline speed on your own PC? Install the standalone <strong class="text-slate-700 dark:text-zinc-200">PureStem Desktop App</strong> with bundled AI weights, native window, desktop shortcut, and zero terminal clutter.
                </p>
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-zinc-400 pt-0.5">
                  <span>1. Run <strong class="text-slate-700 dark:text-zinc-200">{{ desktopDownloadFilename() }}</strong></span>
                  <span>•</span>
                  <span>2. Install in 1 click</span>
                  <span>•</span>
                  <span>3. Launch from Desktop or Start Menu</span>
                </div>
              </div>
            </div>

            <div class="flex flex-col sm:items-end gap-2 shrink-0">
              <a
                [href]="getDesktopDownloadUrl()"
                [attr.download]="desktopDownloadFilename()"
                class="w-full sm:w-auto px-4 py-3 rounded-xl bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-zinc-100 text-white dark:text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-slate-900/15 transition-all active:scale-95 cursor-pointer">
                <svg class="h-4 w-4 text-violet-300 dark:text-violet-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>
                  {{ desktopDownloadLabel() }}
                  @if (desktopBundleVersion()) {
                    <span class="opacity-80 font-mono font-normal">{{ desktopBundleVersion() }}</span>
                  }
                  @if (localBundleSizeLabel()) {
                    <span class="opacity-80 font-mono font-normal">({{ localBundleSizeLabel() }})</span>
                  }
                </span>
              </a>

              @if (pwaService.canInstall() && !pwaService.isInstalled()) {
                <button
                  type="button"
                  (click)="pwaService.promptInstall()"
                  class="w-full sm:w-auto px-3 py-1.5 rounded-lg bg-white/80 dark:bg-zinc-800/80 hover:bg-white dark:hover:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
                  <span>Or Install Cross-Platform Web App</span>
                </button>
              } @else {
                <a
                  [href]="desktopReleasesPageUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-[11px] font-medium text-violet-700 dark:text-violet-300 hover:underline text-center sm:text-right">
                  View Release Notes &amp; Portable ZIP →
                </a>
              }
            </div>
          </div>
        </section>
      }

    </div>
  `
})
export class UploadComponent implements OnInit {
  readonly sessionService = inject(SessionService);
  readonly validator = inject(SourceValidationService);
  readonly engineService = inject(AudioEngineService);
  readonly pwaService = inject(PwaService);

  readonly isDesktop = environment.isDesktop;
  readonly desktopReleasesPageUrl = environment.desktopReleasesPageUrl;
  readonly localBundleAvailable = signal<boolean>(false);
  readonly localBundleSizeLabel = signal<string>('');
  readonly remoteReleaseUrl = signal<string | null>(null);
  readonly desktopBundleVersion = signal<string>('');
  readonly desktopDownloadFilename = signal<string>('PureStem-Setup-win64.exe');
  readonly desktopDownloadLabel = signal<string>('Download Windows Installer (.EXE)');

  ngOnInit(): void {
    if (!this.isDesktop) {
      this.probeDesktopBundleAvailability();
    }
  }

  private async probeDesktopBundleAvailability(): Promise<void> {
    if (typeof fetch === 'undefined') return;
    // Probe local backend and GitHub latest release metadata in parallel to show version/size badge
    const checkLocal = async () => {
      try {
        const controller = new AbortController();
        const tid = window.setTimeout(() => controller.abort(), 2500);
        const res = await fetch(`${this.engineService.backendApiUrl}/api/desktop/info`, { signal: controller.signal });
        clearTimeout(tid);
        if (res.ok) {
          const info = await res.json();
          if (info?.available) {
            this.localBundleAvailable.set(true);
            if (info.filename) {
              this.desktopDownloadFilename.set(info.filename);
              this.desktopDownloadLabel.set(
                info.kind === 'zip' ? 'Download Windows App (.ZIP)' : 'Download Windows Installer (.EXE)'
              );
            }
            if (info.size_bytes > 0) {
              const mb = Math.round(info.size_bytes / (1024 * 1024));
              this.localBundleSizeLabel.set(`${mb} MB`);
            }
          }
        }
      } catch {}
    };

    const checkGitHubRelease = async () => {
      try {
        const controller = new AbortController();
        const tid = window.setTimeout(() => controller.abort(), 3500);
        const ghRes = await fetch('https://api.github.com/repos/adhilansari/musicremover/releases/latest', {
          signal: controller.signal,
          headers: { Accept: 'application/vnd.github+json' }
        });
        clearTimeout(tid);
        if (ghRes.ok) {
          const release = await ghRes.json();
          const assets = Array.isArray(release?.assets) ? release.assets : [];
          const exeAsset = assets.find((a: { name?: string }) =>
            typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.exe')
          );
          const zipAsset = assets.find((a: { name?: string }) =>
            typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.zip')
          );
          const preferredAsset = exeAsset || zipAsset;
          if (preferredAsset?.browser_download_url) {
            this.remoteReleaseUrl.set(preferredAsset.browser_download_url);
            if (release?.tag_name) {
              this.desktopBundleVersion.set(release.tag_name);
            }
            if (!this.localBundleAvailable()) {
              if (preferredAsset.name) {
                this.desktopDownloadFilename.set(preferredAsset.name);
                this.desktopDownloadLabel.set(
                  preferredAsset.name.toLowerCase().endsWith('.zip')
                    ? 'Download Windows App (.ZIP)'
                    : 'Download Windows Installer (.EXE)'
                );
              }
              if (preferredAsset.size > 0) {
                const mb = Math.round(preferredAsset.size / (1024 * 1024));
                this.localBundleSizeLabel.set(`${mb} MB`);
              }
            }
          }
        }
      } catch {}
    };

    await Promise.all([checkLocal(), checkGitHubRelease()]);
  }

  getDesktopDownloadUrl(): string {
    if (this.localBundleAvailable()) {
      return `${this.engineService.backendApiUrl}/api/desktop/download`;
    }
    return this.remoteReleaseUrl() || environment.desktopReleaseUrl;
  }

  readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');

  readonly activeTab = signal<'upload' | 'youtube'>('upload');
  readonly isDragging = signal<boolean>(false);
  readonly validationError = signal<string | null>(null);

  // Backend server configuration
  readonly showServerSettings = signal<boolean>(false);
  readonly backendUrlInput = signal<string>(this.engineService.backendApiUrl);

  // YouTube source state
  readonly youtubeInputUrl = signal<string>('');
  readonly isFetchingYt = signal<boolean>(false);
  readonly youtubeMetadata = signal<YouTubeMetadata | null>(null);

  triggerFileInput(): void {
    this.fileInput().nativeElement.click();
  }

  hasValidAudioFile(): boolean {
    const source = this.sessionService.currentSource();
    return !!(source && source.file && source.sourceType === 'file');
  }

  hasValidSource(): boolean {
    if (this.activeTab() === 'upload') {
      return this.hasValidAudioFile();
    }
    return !!(this.youtubeMetadata() || this.youtubeInputUrl().trim().length > 10);
  }

  onDragOver(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.isDragging.set(true);
  }

  onDragLeave(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.isDragging.set(false);
  }

  onDrop(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    this.isDragging.set(false);
    if (e.dataTransfer && e.dataTransfer.files.length > 0) {
      this.handleFile(e.dataTransfer.files[0]);
    }
  }

  onFileSelected(e: Event): void {
    const target = e.target as HTMLInputElement;
    if (target.files && target.files.length > 0) {
      this.handleFile(target.files[0]);
    }
  }

  async handleFile(file: File): Promise<void> {
    this.validationError.set(null);
    const validation = this.validator.validateAudioFile(file);

    if (!validation.isValid) {
      this.validationError.set(validation.error || 'Invalid audio file.');
      return;
    }

    const metadata = await this.validator.extractFileMetadata(file);

    const source: AudioSource = {
      id: `file-${Date.now()}`,
      sourceType: 'file',
      file,
      metadata
    };

    this.sessionService.setAudioSource(source);
  }

  removeSource(): void {
    this.sessionService.setAudioSource(null);
    this.validationError.set(null);
  }

  onYouTubeInput(e: Event): void {
    const val = (e.target as HTMLInputElement).value;
    this.youtubeInputUrl.set(val);
  }

  async fetchYouTubeInfo(): Promise<void> {
    const url = this.youtubeInputUrl().trim();
    this.validationError.set(null);

    const check = this.validator.validateYouTubeUrl(url);
    if (!check.isValid || !check.videoId) {
      this.validationError.set(check.error || 'Invalid YouTube URL');
      return;
    }

    this.isFetchingYt.set(true);
    try {
      const meta = await this.validator.fetchYouTubeMetadata(url, check.videoId);
      this.youtubeMetadata.set(meta);
    } catch {
      this.validationError.set('Could not fetch YouTube video information.');
    } finally {
      this.isFetchingYt.set(false);
    }
  }

  toggleServerSettings(): void {
    this.backendUrlInput.set(this.engineService.backendApiUrl);
    this.showServerSettings.update(v => !v);
  }

  saveBackendUrl(): void {
    const url = this.backendUrlInput().trim();
    this.engineService.setCustomBackendUrl(url || null);
    this.engineService.checkBackendHealth();
  }

  resetBackendUrl(): void {
    this.engineService.setCustomBackendUrl(null);
    this.backendUrlInput.set(this.engineService.backendApiUrl);
    this.engineService.checkBackendHealth();
  }

  selectEngine(engine: 'local-ai' | 'in-browser'): void {
    if (engine === 'local-ai' && !this.engineService.backendHealth().isAvailable) {
      this.showServerSettings.set(true);
      return;
    }
    this.engineService.setEngine(engine);
  }

  separateYouTubeSource(): void {
    const url = this.youtubeInputUrl().trim();
    if (!url) {
      this.validationError.set('Please enter a YouTube URL.');
      return;
    }
    const check = this.validator.validateYouTubeUrl(url);
    if (!check.isValid) {
      this.validationError.set(check.error || 'Invalid YouTube URL');
      return;
    }

    const meta = this.youtubeMetadata();
    const source: AudioSource = {
      id: `yt-${Date.now()}`,
      sourceType: 'youtube',
      youtubeUrl: url,
      youtubeMetadata: meta ?? undefined,
      metadata: {
        name: meta?.title || 'YouTube Track',
        size: 0,
        type: 'audio/youtube',
        formattedSize: 'Online Stream'
      }
    };

    this.validationError.set(null);
    this.sessionService.setAudioSource(source);
    this.sessionService.startSeparation();
  }

  onStartSeparation(): void {
    this.validationError.set(null);
    if (this.activeTab() === 'youtube') {
      this.separateYouTubeSource();
    } else {
      this.sessionService.startSeparation();
    }
  }

  getFileExtension(name: string): string {
    const parts = name.split('.');
    return parts.length > 1 ? parts[parts.length - 1].toUpperCase() : 'AUDIO';
  }
}
