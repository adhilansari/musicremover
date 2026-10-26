import { Injectable } from '@angular/core';
import JSZip from 'jszip';
import { AudioTrackResult } from '../models/audio.models';

@Injectable({
  providedIn: 'root'
})
export class DownloadService {
  /**
   * Downloads a single Blob with native browser download.
   * Returns true on successful trigger, false if aborted.
   */
  async downloadBlob(blob: Blob, filename: string): Promise<boolean> {
    const cleanFilename = filename.replace(/[\\/*?:"<>|]/g, '_').trim();

    // Try modern File System Access API if user supports it and it's a direct user interaction
    if ('showSaveFilePicker' in window) {
      try {
        const pickerOpts = {
          suggestedName: cleanFilename,
          types: [{
            description: 'Audio Track',
            accept: { [blob.type || 'audio/wav']: [`.${cleanFilename.split('.').pop()}`] },
          }],
        };
        const handle = await (window as unknown as { showSaveFilePicker: (opts: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker(pickerOpts);
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return true;
      } catch (err) {
        // User cancelled
        if (err instanceof Error && err.name === 'AbortError') {
          return false;
        }
      }
    }

    // Standard fallback download via anchor element
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = cleanFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
  }

  /**
   * Bundles vocals and instrumental tracks into a ZIP archive and triggers download.
   */
  async downloadZip(
    vocals: AudioTrackResult,
    instrumental: AudioTrackResult,
    baseName: string,
    existingZipBlob?: Blob,
    vocalsTrimmed?: AudioTrackResult
  ): Promise<boolean> {
    const cleanBase = baseName.replace(/[\\/*?:"<>|]/g, '_').trim();

    if (existingZipBlob) {
      return this.downloadBlob(existingZipBlob, `${cleanBase} — Separated Stems.zip`);
    }

    // Create client-side zip with JSZip
    const zip = new JSZip();
    zip.file(`${cleanBase} — Vocals (Original).${vocals.format}`, vocals.blob);
    if (vocalsTrimmed) {
      zip.file(`${cleanBase} — Vocals (Continuous).${vocalsTrimmed.format}`, vocalsTrimmed.blob);
    }
    zip.file(`${cleanBase} — Instrumental.${instrumental.format}`, instrumental.blob);
    zip.file(
      `README_${cleanBase}.txt`,
      `PureStem Audio Separation & Smart Gap Trimming\n` +
      `Source: ${cleanBase}\n` +
      `----------------------------------------------\n` +
      `Separated into pristine Vocals and Instrumental stems.\n\n` +
      `- Vocals (Original): Original timing preserved.\n` +
      `- Vocals (Continuous): Long non-vocal pauses (>2s) trimmed to 0.8s breath pauses for seamless vocal listening.\n` +
      `- Instrumental: Accompaniment with vocals removed.\n\n` +
      `Privacy Assurance: Audio processed temporarily. Never stored on server or cloud.\n`
    );

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    return this.downloadBlob(zipBlob, `${cleanBase} — Separated Stems.zip`);
  }
}
