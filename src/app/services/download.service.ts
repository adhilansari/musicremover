import { Injectable } from '@angular/core';
import JSZip from 'jszip';
import { AudioTrackResult } from '../models/audio.models';

@Injectable({
  providedIn: 'root'
})
export class DownloadService {
  /**
   * Downloads a single Blob with native browser download.
   */
  async downloadBlob(blob: Blob, filename: string): Promise<void> {
    // Try modern File System Access API if user supports it and it's a direct user interaction
    if ('showSaveFilePicker' in window) {
      try {
        const pickerOpts = {
          suggestedName: filename,
          types: [{
            description: 'Audio Track',
            accept: { [blob.type || 'audio/wav']: [`.${filename.split('.').pop()}`] },
          }],
        };
        const handle = await (window as unknown as { showSaveFilePicker: (opts: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker(pickerOpts);
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return;
      } catch (err) {
        // User cancelled or unsupported browser, fallback to standard anchor download
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    // Standard fallback download via anchor element
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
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
  ): Promise<Blob> {
    if (existingZipBlob) {
      await this.downloadBlob(existingZipBlob, `${baseName}-separated-tracks.zip`);
      return existingZipBlob;
    }

    // Create client-side zip with JSZip
    const zip = new JSZip();
    zip.file(`${baseName}-vocals-original.${vocals.format}`, vocals.blob);
    if (vocalsTrimmed) {
      zip.file(`${baseName}-vocals-continuous-listening.${vocalsTrimmed.format}`, vocalsTrimmed.blob);
    }
    zip.file(`${baseName}-instrumental.${instrumental.format}`, instrumental.blob);
    zip.file(
      'PURESTEM_INFO.txt',
      `PureStem Audio Separation & Smart Gap Trimming\n` +
      `Source: ${baseName}\n` +
      `Separated into pristine Vocals and Instrumental stems.\n\n` +
      `- vocals-original: Original timing preserved.\n` +
      `- vocals-continuous-listening: Long instrumental breaks trimmed for seamless vocal listening.\n` +
      `- instrumental: Accompaniment with vocals removed.\n\n` +
      `Privacy Assurance: Audio processed temporarily. Never stored on server or cloud.\n`
    );

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    await this.downloadBlob(zipBlob, `${baseName}-separated-tracks.zip`);
    return zipBlob;
  }
}
