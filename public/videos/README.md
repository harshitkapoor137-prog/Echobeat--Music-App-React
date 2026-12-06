# EchoBeat hosted videos

Place the three authorized video files in this folder using these exact names:

- `starboy.mp4`
- `blinding-lights.mp4`
- `save-your-tears.mp4`

The React player reads them from `/videos/<filename>`. Vite automatically copies this `public/` directory into `dist/` during production builds.

Recommended encoding:
- MP4 container with H.264 video and AAC audio for broad browser support.
- 1920x1080 (1080p), 24–30 fps.
- Use a sensible bitrate / file size; avoid unnecessarily huge source files.
- Enable fast-start (move the MP4 `moov` atom to the beginning) so playback can begin before the entire file downloads.

Add large `.mp4` / `.webm` assets with Git LFS (the repository's `.gitattributes` is configured for both extensions). After adding files, run `git lfs ls-files` to confirm they are LFS-tracked, then commit and push. Ensure Git LFS is enabled in the Vercel project settings so the build receives the actual media files rather than LFS pointer text.

Only add video files you own or are licensed to distribute. Repository-hosted video is public to anyone who can access the deployed site; do not put private or restricted media here.
