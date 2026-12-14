---
title: PureStem Audio Engine
emoji: 🎵
colorFrom: purple
colorTo: indigo
sdk: gradio
app_file: app.py
pinned: false
---

# PureStem AI Vocal Isolation API

This Space hosts the HTDemucs AI backend for the **PureStem** instrument-free audio player & vocal isolator ([purestem.infivva.com](https://purestem.infivva.com/)).

- **Health Check**: `/api/health`
- **API Docs (Swagger)**: `/docs`
- **Available Streams**: `vocals`, `vocals_trimmed`, `original`, and on-demand `zip` (`wav` / `mp3`)

> Configure optional YouTube credentials (`YOUTUBE_COOKIES`, `YOUTUBE_PROXY`, `HF_TOKEN`) strictly under **Space Settings → Variables and secrets** — never commit cookie files or tokens into repository files.
