# EchoBeat — React Edition

EchoBeat is a browser-based music listening application built with **React** and **Vite**. It brings music discovery, playlists and playback controls together in a dark, music-first interface.

This repository contains the React migration of the original EchoBeat application. The original catalogue, app markup, styles and media assets are retained, while React powers the application entry point and the enhanced full-screen player.

## Features

- Music catalogue, search and playlist-oriented navigation.
- Recommended artist radio stations and popular-hit collections.
- Liked songs, saved tracks and recently played items.
- Persistent mini-player and an enhanced full-screen player.
- Playback queue, previous/next, play/pause, seeking, shuffle and repeat.
- Volume control and keyboard shortcuts.
- **Audio and video modes** with playback-position handoff between modes.
- **Synchronized lyrics preview** in the full-screen player, with the active lyric line highlighted as the track plays.
- Podcast catalogue and episode playback.
- Client-side profile, preferences and library interactions.

Lyrics are shown for tracks that have lyric data available. Tracks without lyric data cannot display synchronized lines.

## Technology

- React
- Vite
- JavaScript
- HTML and CSS
- HTML5 audio and video
- Git LFS for large media assets

## Run locally

From the project root:

```bash
npm install
npm run dev
```

Vite prints the local development URL in the terminal (usually `http://localhost:5173/`).

Create and test a production build:

```bash
npm run build
npm run preview
```

The preview server usually runs at `http://localhost:4173/`.

## Project structure

```text
EchoBeat---Music-App/
├── image/                  # Artwork and image assets
├── music/                  # Audio tracks and podcast audio
├── public/
│   └── videos/             # Locally hosted music videos
├── src/
│   ├── components/          # React player components
│   ├── App.jsx              # React application wrapper
│   ├── legacy.html          # Original application markup
│   ├── legacy.js            # Original application behaviour
│   ├── main.jsx             # React entry point
│   └── videoSources.js      # Track-to-video filename mapping
├── index.html
├── package.json
├── vite.config.js
└── vercel.json
```

The Vite configuration copies the root-level `image/` and `music/` folders into `dist/` during a production build. Files in `public/` are copied to the build output as well.

## Responsive design

The interface includes responsive layouts for desktop, tablet landscape, tablet portrait and mobile phones. On touch-sized screens, navigation moves to a bottom bar, the mini-player becomes compact and stays above navigation, and the fullscreen player and synchronized lyrics stack vertically. Landscape phone layouts use a compact side-by-side player when sufficient height is available. Test portrait and landscape orientations on real devices because browser safe areas, address bars and media controls vary by platform.

## Audio, artwork and video assets

Keep the original `image/` and `music/` folder structure intact so the app's relative asset paths continue to resolve.

**Asset filenames must match their references exactly, including letter case.** This is especially important on Vercel, which builds on Linux and uses case-sensitive paths. For example, `Pop.jpg` and `pop.jpg` are different filenames.

Podcast audio is stored under `music/podcasts/`.

### Music videos

Place authorized MP4 video files in `public/videos/`. Add each track's exact title-to-file mapping in `src/videoSources.js`. The player requests videos from `/videos/<filename>`; Vite copies the contents of `public/videos/` into `dist/videos/` during the build.

Recommended encoding: MP4 container, H.264 video and AAC audio. Large video files increase Git LFS usage, build time and media delivery bandwidth.

Only add media that you own or have permission to distribute. Files placed in `public/` are publicly accessible from the deployed website.

## Git LFS

Large audio and video assets are tracked with Git LFS. Install and initialise Git LFS on a development machine:

```bash
git lfs install
git lfs ls-files
```

Check that the expected media files appear in the LFS listing before pushing. If a media file was committed before its LFS tracking rule was configured, it may need to be re-added to the Git index after the appropriate pattern is added to `.gitattributes`.

For Vercel deployments, enable Git LFS support in the project's Git settings if the build needs to download LFS-managed media. Verify the current limits and billing terms for your GitHub and Vercel plans before adding large media libraries.

References:
- [GitHub Git LFS documentation](https://docs.github.com/en/repositories/working-with-files/managing-large-files)
- [Vercel Git settings](https://vercel.com/docs/project-configuration/git-settings)

## Vercel deployment

The project is configured for Vite. The expected deployment settings are:

- **Framework preset:** Vite
- **Build command:** `npm run build`
- **Output directory:** `dist`
- **Root directory:** repository root

Connect the repository to Vercel and deploy the intended production branch. After each deployment, test the live site and verify that artwork, audio, videos and lyrics load correctly.

## Notes

- The application is primarily a client-side project; browser storage is not a substitute for a server-side database or secure multi-user authentication.
- Browser autoplay policies, network conditions, media codecs and missing assets can affect playback.
- Test media paths on the deployed site, not only on the local development server.
