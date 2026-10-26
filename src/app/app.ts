import { Component, inject, signal } from '@angular/core';
import { HeaderComponent } from './shared/components/header.component';
import { FooterComponent } from './shared/components/footer.component';
import { UploadComponent } from './features/separator/upload.component';
import { ProcessingComponent } from './features/separator/processing.component';
import { ResultsComponent } from './features/results/results.component';
import { LibraryComponent } from './features/library/library.component';
import { PrivacyModalComponent } from './shared/components/privacy-modal.component';
import { HowItWorksModalComponent } from './shared/components/how-it-works-modal.component';
import { SessionService } from './services/session.service';
import { PwaService } from './services/pwa.service';
import { LibraryService } from './services/library.service';

@Component({
  selector: 'app-root',
  imports: [
    HeaderComponent,
    FooterComponent,
    UploadComponent,
    ProcessingComponent,
    ResultsComponent,
    LibraryComponent,
    PrivacyModalComponent,
    HowItWorksModalComponent
  ],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  readonly sessionService = inject(SessionService);
  readonly pwaService = inject(PwaService);
  readonly libraryService = inject(LibraryService);

  readonly activeTab = signal<'separator' | 'library'>('separator');
  readonly showPrivacyModal = signal<boolean>(false);
  readonly showHowItWorksModal = signal<boolean>(false);

  setTab(tab: 'separator' | 'library'): void {
    this.activeTab.set(tab);
  }
}

