# Audio assets

Recorded voiceovers and audio clips referenced from public HTML pages live here.

| File | Used by | Source script |
|---|---|---|
| `build-your-plan-voiceover.mp3` | `/build-your-plan` (button id `v3VoBtn`) | `references/voiceover-scripts/build-your-plan.md` |

## Adding a new voiceover

1. Write or update the script in `references/voiceover-scripts/`.
2. Record (ElevenLabs Adam or Charlotte, settings noted in each script's production notes).
3. Export 48 kHz, 320 kbps MP3, -16 LUFS integrated loudness.
4. Drop the MP3 in this folder using the exact filename the page expects.
5. Reload the page once. The button auto-detects the file on next load.

If a button references an MP3 that does not exist yet, the button gracefully greys out and shows "Coming soon" instead of throwing console errors. Safe to ship the button without the MP3.
