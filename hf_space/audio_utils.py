"""
PureStem Audio DSP Utilities
- Vocal Gap Shortening: Detects long instrumental/silent breaks in isolated vocals and tightens them.
- Vocal Noise Gating: Silences residual bleed in quiet pauses.
- Smooth Crossfading: Prevents clicks or pops during splice joins.
"""

import math
import torch
import numpy as np

def apply_gentle_vocal_gate(
    audio: torch.Tensor,
    sample_rate: int = 44100,
    threshold_db: float = -46.0,
    attack_ms: float = 10.0,
    release_ms: float = 80.0
) -> torch.Tensor:
    """
    Applies an adaptive downward expander/noise gate to eliminate residual
    instrumental bleed or hiss during silent intervals of the isolated vocal track.
    """
    if audio.ndim != 2:
        return audio

    channels, total_samples = audio.shape
    mono = audio.mean(dim=0).abs().cpu().numpy()

    # Frame-wise envelope
    alpha_attack = math.exp(-1.0 / (sample_rate * (attack_ms / 1000.0)))
    alpha_release = math.exp(-1.0 / (sample_rate * (release_ms / 1000.0)))

    linear_thresh = 10.0 ** (threshold_db / 20.0)

    envelope = np.zeros(total_samples, dtype=np.float32)
    env = 0.0
    for i in range(total_samples):
        x = mono[i]
        if x > env:
            env = alpha_attack * env + (1.0 - alpha_attack) * x
        else:
            env = alpha_release * env + (1.0 - alpha_release) * x
        envelope[i] = env

    # Gain curve: 1.0 above threshold, gentle attenuation below
    gain = np.clip((envelope / (linear_thresh + 1e-7)) ** 1.5, 0.0, 1.0)
    # Smooth gain
    gain_tensor = torch.from_numpy(gain).unsqueeze(0).to(audio.device)
    return audio * gain_tensor

def remove_long_vocal_gaps(
    audio_tensor: torch.Tensor,
    sample_rate: int = 44100,
    threshold_db: float = -42.0,
    min_gap_sec: float = 2.0,
    target_gap_sec: float = 0.8
) -> torch.Tensor:
    """
    Finds non-vocal sections (such as long instrumental intros, solos, interlude pauses)
    where the vocalist is not singing for > min_gap_sec, and trims them down to target_gap_sec.
    Ensures seamless equal-power cosine crossfades at cut boundaries.
    """
    if audio_tensor.ndim != 2:
        return audio_tensor

    channels, total_samples = audio_tensor.shape
    audio_np = audio_tensor.cpu().numpy()
    mono = np.mean(audio_np, axis=0)

    # Frame analysis parameters
    frame_len = int(0.04 * sample_rate)  # 40ms
    hop_len = int(0.02 * sample_rate)    # 20ms
    num_frames = (total_samples - frame_len) // hop_len + 1

    if num_frames < 10:
        return audio_tensor

    # Compute short-term RMS
    frame_rms = []
    for i in range(num_frames):
        st = i * hop_len
        f = mono[st:st + frame_len]
        rms = np.sqrt(np.mean(f ** 2) + 1e-9)
        frame_rms.append(20.0 * np.log10(rms))

    rms_arr = np.array(frame_rms)
    is_silent = rms_arr < threshold_db

    # Identify contiguous silent intervals
    silent_intervals = []
    in_silent = False
    start_f = 0

    for idx, silent in enumerate(is_silent):
        if silent and not in_silent:
            in_silent = True
            start_f = idx
        elif not silent and in_silent:
            in_silent = False
            silent_intervals.append((start_f, idx))
    if in_silent:
        silent_intervals.append((start_f, len(is_silent)))

    min_frames = int(min_gap_sec / (hop_len / sample_rate))
    keep_frames = int(target_gap_sec / (hop_len / sample_rate))

    # Identify sample segments to keep
    keep_regions = []
    current_pos = 0

    for s_start, s_end in silent_intervals:
        gap_duration_frames = s_end - s_start
        if gap_duration_frames >= min_frames:
            # We preserve silence up to s_start + keep_frames//2
            gap_keep_start_frame = s_start + (keep_frames // 2)
            gap_cut_end_frame = s_end - (keep_frames // 2)

            gap_cut_start_sample = gap_keep_start_frame * hop_len
            gap_cut_end_sample = min(total_samples, gap_cut_end_frame * hop_len)

            if gap_cut_start_sample > current_pos:
                keep_regions.append((current_pos, gap_cut_start_sample))
            current_pos = gap_cut_end_sample

    if current_pos < total_samples:
        keep_regions.append((current_pos, total_samples))

    if not keep_regions or len(keep_regions) == 1 and keep_regions[0] == (0, total_samples):
        # No long gaps detected
        return audio_tensor

    # Splice together kept regions with crossfades
    fade_len = int(0.02 * sample_rate) # 20ms crossfade
    segments = []

    for idx, (st, en) in enumerate(keep_regions):
        seg = audio_np[:, st:en].copy()
        if seg.shape[1] <= fade_len * 2:
            segments.append(seg)
            continue

        # Fade in at start (except very beginning of track)
        if idx > 0:
            fade_in = 0.5 * (1.0 - np.cos(np.linspace(0, np.pi, fade_len)))
            seg[:, :fade_len] *= fade_in

        # Fade out at end (except very end of track)
        if idx < len(keep_regions) - 1:
            fade_out = 0.5 * (1.0 + np.cos(np.linspace(0, np.pi, fade_len)))
            seg[:, -fade_len:] *= fade_out

        segments.append(seg)

    trimmed_np = np.concatenate(segments, axis=1)
    return torch.from_numpy(trimmed_np).to(audio_tensor.device)
