export type ProcessingEngineType = 'local-ai' | 'in-browser';

export type ProcessingStatus =
  | 'idle'
  | 'validating'
  | 'loading-model'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type OutputFormat = 'wav' | 'mp3';

export interface AudioMetadata {
  name: string;
  size: number;
  type: string;
  duration?: number;
  sampleRate?: number;
  channels?: number;
  formattedSize: string;
  formattedDuration?: string;
}

export interface AudioSource {
  id: string;
  sourceType: 'file' | 'youtube';
  file?: File;
  metadata: AudioMetadata;
  youtubeUrl?: string;
  youtubeMetadata?: YouTubeMetadata;
}

export interface YouTubeMetadata {
  videoId: string;
  title: string;
  authorName: string;
  thumbnailUrl: string;
  isAuthorizedForExtraction: boolean;
  statusMessage: string;
}

export interface AudioTrackResult {
  trackType: 'vocals' | 'vocals_trimmed' | 'instrumental' | 'original';
  title: string;
  blobUrl: string;
  blob: Blob;
  format: OutputFormat;
  duration: number;
}

export interface SeparationResult {
  jobId: string;
  engine: ProcessingEngineType;
  sourceFilename: string;
  duration: number;
  trimmedDuration?: number;
  savedGapSeconds?: number;
  hasTrimmedGaps?: boolean;
  vocals: AudioTrackResult;
  vocalsTrimmed?: AudioTrackResult;
  instrumental: AudioTrackResult;
  original?: AudioTrackResult;
  zipBlobUrl?: string;
  zipBlob?: Blob;
  createdAt: number;
}

export interface EngineHealth {
  status: 'ready' | 'offline' | 'error';
  engineName: string;
  device?: string;
  torchVersion?: string;
  isAvailable: boolean;
}

export interface SavedSong {
  id: string;
  jobId?: string;
  title: string;
  sourceType: 'file' | 'youtube';
  thumbnailUrl?: string;
  duration: number;
  trimmedDuration?: number;
  savedGapSeconds?: number;
  hasTrimmedGaps?: boolean;
  format: OutputFormat;
  createdAt: number;
  sizeBytes: number;
  vocalsFilename: string;
  vocalsTrimmedFilename?: string;
  instrumentalFilename?: string;
}
