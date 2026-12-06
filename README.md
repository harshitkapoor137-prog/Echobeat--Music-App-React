# EchoBeat — React edition

A Vite + React migration of the original EchoBeat music and podcast app. This branch preserves the original interface, original stylesheet, app markup, catalogue, authentication screens, playlists, search, recents, settings, sidebars, and queue behaviours. React owns the app entry point and the upgraded full-screen player.

## Run locally

```bash
npm install
npm run dev
```

Build and preview:

```bash
npm run build
npm run preview
```

## Full-screen player upgrades

- Elapsed time and total duration, with seeking.
- Previous, next, play/pause, shuffle and repeat.
- Volume control.
- Audio / video mode switch.
- Returning from video resumes audio when audio had been playing.
- Switching tracks while video mode is active returns to the audio view.
- Keyboard: Space toggles playback, left/right arrows seek five seconds, Escape closes the overlay.

## Audio, podcasts and video

The original `image/` and `music/` directories remain at the project root. The Vite build copies them into the `dist/` output so original relative asset paths continue working.

Podcast episodes are retained at `music/podcasts/*.mpeg`.

The song MP3 files are stored in Git LFS. **Enable Git LFS in the Vercel project before deploying this branch:** Vercel Dashboard → Project → Settings → Git → Git Large File Storage. Redeploy after enabling it. With LFS disabled, the files checked out for the build may be small pointer files, not playable MP3 audio. See [Vercel Git settings](https://vercel.com/docs/project-configuration/git-settings).

The original repository did not contain local music-video files. EchoBeat now uses a native HTML5 video element inside the React full-screen player; it does not open YouTube or an external browser.

### Add the first three video files

Place authorized 1080p MP4 files in `public/videos/` using these exact names:

- `starboy.mp4`
- `blinding-lights.mp4`
- `save-your-tears.mp4`

The mapping is maintained in `src/videoSources.js`. Vite automatically copies `public/videos/` into `dist/videos/` during the build, so the player loads each file from `/videos/<filename>`.

Recommended format: MP4 container, H.264 video, AAC audio, 1920×1080, 24–30 fps, and fast-start metadata. Keep files reasonably compressed: large video files increase clone time, Git LFS usage, build time, deployment size, and video delivery bandwidth.

### Git LFS upload workflow (PowerShell)

The repository's `.gitattributes` tracks `.mp4` and `.webm` files with Git LFS. From the repository root:

```powershell
# Install / initialise Git LFS once per machine
git lfs install

# Add the three licensed video files to public/videos/ first
git add .gitattributes public/videos src/videoSources.js
git lfs ls-files

# Commit and push the video assets and mapping
git commit -m "Add hosted EchoBeat music videos"
git push origin main
git lfs push origin --all
```

Confirm that `git lfs ls-files` lists each video. If the files were added before the LFS patterns existed, remove them from the Git index and re-add them after tracking is configured (do not delete the local video files).

**Vercel:** In the Vercel project, open Settings → Git → Git Large File Storage and enable LFS support, then redeploy. Vercel must fetch the actual LFS objects during the build; otherwise the deployed paths may contain LFS pointer text instead of playable media. Review your Vercel plan's current deployment/static asset limits before adding large files. GitHub Free currently includes 10 GiB each of LFS storage and monthly bandwidth; repeated playback / downloads consume bandwidth. See [GitHub LFS billing](https://docs.github.com/en/billing/concepts/product-billing/git-lfs) and [Vercel limits](https://vercel.com/docs/limits).

Only publish videos you own or have permission to distribute. Files in `public/` are publicly served by the deployed site.

## Vercel preview

Import the existing GitHub repository in Vercel (or use the existing Vercel project), then deploy the `react-migration` branch as a Preview deployment. The root-level Vercel configuration specifies:

- Build command: `npm run build`
- Output directory: `dist`
- Framework: Vite

The existing production branch remains unchanged.
