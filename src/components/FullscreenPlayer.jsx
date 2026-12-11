import React, { useCallback, useEffect, useRef, useState } from 'react';
import './FullscreenPlayer.css';

const EMPTY = {
  track: null, isPlaying: false, currentTime: 0, duration: 0,
  volume: 1, muted: false, shuffle: false, repeat: 'off'
};


// LRCLIB lyrics are line-timed LRC records. Cache successful lookups per track
// so switching between Audio and Video does not trigger duplicate requests.
const lyricsCache = new Map();

function parseSyncedLyrics(raw) {
  if (!raw) return [];
  const parsed = [];
  for (const sourceLine of raw.split(/\r?\n/)) {
    const stamps = [...sourceLine.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const text = sourceLine.replace(/\[(?:\d{1,2}:\d{2})(?:\.\d{1,3})?\]/g, '').trim();
    for (const stamp of stamps) {
      const fraction = stamp[3] ? Number('0.' + stamp[3]) : 0;
      const time = Number(stamp[1]) * 60 + Number(stamp[2]) + fraction;
      parsed.push({ time, text });
    }
  }
  return parsed.sort((a, b) => a.time - b.time);
}

async function fetchTrackLyrics(track, duration, signal) {
  const cacheKey = [track.title, track.artist, Math.round(duration || 0)].join('::');
  if (lyricsCache.has(cacheKey)) return lyricsCache.get(cacheKey);

  const params = new URLSearchParams({
    track_name: track.title,
    artist_name: track.artist
  });
  if (duration > 0 && duration <= 3600) params.set('duration', String(Math.round(duration)));

  const requestOptions = {
    signal,
    headers: { 'Lrclib-Client': 'EchoBeat/1.0.0 (https://github.com/harshitkapoor137-prog/Echobeat--Music-App-React)' }
  };

  let record = null;
  const exactResponse = await fetch('https://lrclib.net/api/get?' + params.toString(), requestOptions);
  if (exactResponse.ok) {
    record = await exactResponse.json();
  } else if (exactResponse.status !== 404) {
    throw new Error(exactResponse.status === 429
      ? 'Lyrics service is temporarily rate-limited. Try again shortly.'
      : 'Lyrics service could not be reached.');
  }

  // Exact signature lookup can miss when a local file has a slightly different
  // duration or metadata. Search is a fallback; accept only a close title/artist match.
  if (!record?.syncedLyrics) {
    const searchParams = new URLSearchParams({
      track_name: track.title,
      artist_name: track.artist
    });
    const searchResponse = await fetch('https://lrclib.net/api/search?' + searchParams.toString(), requestOptions);
    if (searchResponse.ok) {
      const results = await searchResponse.json();
      const normalizedTitle = track.title.toLocaleLowerCase().trim();
      const normalizedArtist = track.artist.toLocaleLowerCase().trim();
      record = results.find((item) =>
        item.syncedLyrics &&
        item.trackName?.toLocaleLowerCase().trim() === normalizedTitle &&
        (item.artistName?.toLocaleLowerCase().includes(normalizedArtist) ||
          normalizedArtist.includes(item.artistName?.toLocaleLowerCase() || '\\0'))
      ) || null;
    } else if (searchResponse.status !== 404) {
      throw new Error(searchResponse.status === 429
        ? 'Lyrics service is temporarily rate-limited. Try again shortly.'
        : 'Lyrics service could not be reached.');
    }
  }

  const lines = parseSyncedLyrics(record?.syncedLyrics);
  const result = lines.length ? lines : [];
  if (result.length) lyricsCache.set(cacheKey, result);
  return result;
}

function findActiveLyric(lines, currentTime) {
  let low = 0;
  let high = lines.length - 1;
  let active = -1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (lines[middle].time <= currentTime) {
      active = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return active;
}

function formatTime(value) {
  if (!Number.isFinite(value) || value < 0) return '0:00';
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, '0');
  return minutes + ':' + seconds;
}

export default function FullscreenPlayer({ legacyReady }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState('audio');
  const [player, setPlayer] = useState(EMPTY);
  const [videoError, setVideoError] = useState(false);
  const [lyrics, setLyrics] = useState([]);
  const [lyricsStatus, setLyricsStatus] = useState('idle');
  const [lyricsError, setLyricsError] = useState('');
  const lyricsListRef = useRef(null);
  const videoRef = useRef(null);
  const resumeAudioAfterVideo = useRef(false);
  const lastTrackKey = useRef(null);
  const pendingVideoTime = useRef(0);

  const sync = useCallback((event) => {
    setPlayer(event?.detail || window.EchoBeatPlayer?.getState?.() || EMPTY);
  }, []);

  useEffect(() => {
    const onOpen = () => {
      sync();
      resumeAudioAfterVideo.current = false;
      pendingVideoTime.current = 0;
      setMode('audio');
      setVideoError(false);
      setOpen(true);
    };
    const onOpenVideo = () => {
      const current = window.EchoBeatPlayer?.getState?.() || EMPTY;
      setPlayer(current);
      resumeAudioAfterVideo.current = true;
      pendingVideoTime.current = Number(current.currentTime) || 0;
      setVideoError(false);
      setMode('video');
      setOpen(true);
    };
    window.addEventListener('echobeat:open-fullscreen', onOpen);
    window.addEventListener('echobeat:open-fullscreen-video', onOpenVideo);
    window.addEventListener('echobeat:player-state', sync);
    if (window.EchoBeatPlayer) sync();
    return () => {
      window.removeEventListener('echobeat:open-fullscreen', onOpen);
      window.removeEventListener('echobeat:open-fullscreen-video', onOpenVideo);
      window.removeEventListener('echobeat:player-state', sync);
    };
  }, [sync, legacyReady]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event) => {
      if (event.key === 'Escape') close();
      if (event.code === 'Space' && !['INPUT', 'VIDEO', 'BUTTON'].includes(event.target?.tagName)) {
        event.preventDefault();
        if (mode === 'video' && videoRef.current) {
          if (videoRef.current.paused) videoRef.current.play().catch(() => setVideoError(true));
          else videoRef.current.pause();
        } else {
          window.EchoBeatPlayer?.toggle?.();
        }
      }
      if (mode === 'audio' && event.key === 'ArrowRight') window.EchoBeatPlayer?.seek?.((player.currentTime || 0) + 5);
      if (mode === 'audio' && event.key === 'ArrowLeft') window.EchoBeatPlayer?.seek?.((player.currentTime || 0) - 5);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, mode, player.currentTime]);

  const track = player.track;
  const videoUrl = track?.video || null;
  const activeLyricIndex = findActiveLyric(lyrics, player.currentTime || 0);

  useEffect(() => {
    if (!track?.title || !track?.artist) {
      setLyrics([]);
      setLyricsStatus('idle');
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    setLyrics([]);
    setLyricsError('');
    setLyricsStatus('loading');

    fetchTrackLyrics(track, player.duration, controller.signal)
      .then((lines) => {
        if (cancelled) return;
        setLyrics(lines);
        setLyricsStatus(lines.length ? 'ready' : 'unavailable');
      })
      .catch((error) => {
        if (cancelled || error.name === 'AbortError') return;
        setLyrics([]);
        setLyricsError(error.message || 'Could not load lyrics.');
        setLyricsStatus('error');
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [track?.title, track?.artist, Math.round(player.duration || 0)]);

  useEffect(() => {
    if (activeLyricIndex < 0 || !lyricsListRef.current) return;
    const activeLine = lyricsListRef.current.querySelector('.echo-lyric-line.is-active');
    activeLine?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeLyricIndex, lyricsStatus]);

  const hasVideo = Boolean(videoUrl);
  const trackKey = track ? track.title + '::' + track.artist : null;

  useEffect(() => {
    if (lastTrackKey.current && trackKey && lastTrackKey.current !== trackKey && mode === 'video') {
      if (videoRef.current) videoRef.current.pause();
      resumeAudioAfterVideo.current = false;
      setMode('audio');
    }
    lastTrackKey.current = trackKey;
  }, [trackKey, mode]);

  // Keep exactly one media element audible. On entering video mode, transfer
  // the MP3 playhead to the video before allowing the video to play.
  useEffect(() => {
    if (mode !== 'video' || !hasVideo) return;

    window.EchoBeatPlayer?.pause?.();
    setVideoError(false);

    const video = videoRef.current;
    if (!video) return;

    const startVideo = () => {
      const target = Math.max(0, pendingVideoTime.current || 0);
      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = Math.min(target, video.duration);
      } else {
        video.currentTime = target;
      }
      video.play().catch(() => setVideoError(true));
    };

    if (video.readyState >= 1) {
      startVideo();
    } else {
      video.addEventListener('loadedmetadata', startVideo, { once: true });
      return () => video.removeEventListener('loadedmetadata', startVideo);
    }
  }, [mode, hasVideo, videoUrl]);

  const switchToAudio = () => {
    const video = videoRef.current;
    const resumeAt = video ? (Number(video.currentTime) || 0) : (Number(player.currentTime) || 0);

    if (video) video.pause();

    // The legacy MP3 element is the audio-mode clock/source.
    window.EchoBeatPlayer?.seek?.(resumeAt);
    setPlayer((previous) => ({ ...previous, currentTime: resumeAt }));
    setMode('audio');

    if (resumeAudioAfterVideo.current) {
      window.EchoBeatPlayer?.play?.();
    }
    resumeAudioAfterVideo.current = false;
  };

  const close = () => {
    if (mode === 'video') {
      switchToAudio();
    } else {
      resumeAudioAfterVideo.current = false;
    }
    setOpen(false);
  };

  const toggleVideo = () => {
    if (mode === 'audio') {
      const current = window.EchoBeatPlayer?.getState?.() || player;
      pendingVideoTime.current = Number(current.currentTime) || 0;
      resumeAudioAfterVideo.current = true;
      window.EchoBeatPlayer?.pause?.();
      setVideoError(false);
      setMode('video');
    } else {
      switchToAudio();
    }
  };

  if (!open) return null;

  return (
    <div className="echo-react-fullscreen" role="dialog" aria-modal="true" aria-label="Now playing">
      <div className="echo-fs-topbar">
        <div className="echo-fs-brand"><span className="echo-fs-mark">E</span><span>EchoBeat</span></div>
        <div className="echo-fs-live-label">NOW PLAYING</div>
        <button className="echo-fs-close" type="button" aria-label="Close full-screen player" onClick={close}>
          <i className="fa-solid fa-xmark" />
        </button>
      </div>

      {!track ? (
        <div className="echo-fs-empty">Choose a song or podcast to start listening.</div>
      ) : (
        <div className="echo-fs-layout">
          <section className="echo-fs-stage">
            {mode === 'audio' ? (
              <img className="echo-fs-cover" src={track.cover} alt={track.title + ' cover'} />
            ) : hasVideo ? (
              <div className="echo-fs-video-shell">
                <video
                  key={videoUrl}
                  ref={videoRef}
                  className="echo-fs-video"
                  src={videoUrl}
                  poster={track.cover}
                  controls
                  playsInline
                  preload="metadata"
                  onError={() => setVideoError(true)}
                  onCanPlay={() => setVideoError(false)}
                  onTimeUpdate={(event) => {
                    const video = event.currentTarget;
                    pendingVideoTime.current = video.currentTime;
                    setPlayer((previous) => ({
                      ...previous,
                      currentTime: video.currentTime,
                      duration: Number.isFinite(video.duration) ? video.duration : previous.duration,
                      isPlaying: !video.paused
                    }));
                  }}
                  onPlay={() => setPlayer((previous) => ({ ...previous, isPlaying: true }))}
                  onPause={() => setPlayer((previous) => ({ ...previous, isPlaying: false }))}
                >
                  Your browser does not support HTML5 video.
                </video>
                {videoError && (
                  <p className="echo-fs-video-error">
                    This video could not be loaded. Confirm the file exists at <code>{videoUrl}</code> and is included in the deployment.
                  </p>
                )}
              </div>
            ) : (
              <div className="echo-fs-video-empty">
                <i className="fa-solid fa-video-slash" />
                <h2>Video for this song unavailable</h2>
              </div>
            )}
          </section>

          <section className="echo-fs-details">
            <div className="echo-fs-track-copy">
              <span className="echo-fs-kicker">{track.audio?.includes('/podcasts/') ? 'PODCAST EPISODE' : 'YOUR SOUNDTRACK'}</span>
              <h1>{track.title}</h1>
              <p>{track.artist}</p>
            </div>

            <div className="echo-fs-mode-switch" aria-label="Playback mode">
              <button type="button" className={mode === 'audio' ? 'active' : ''} onClick={() => { if (mode !== 'audio') toggleVideo(); }}>
                <i className="fa-solid fa-music" /> Audio
              </button>
              <button type="button" className={mode === 'video' ? 'active' : ''} onClick={() => { if (mode !== 'video') toggleVideo(); }}>
                <i className="fa-solid fa-circle-play" /> Video
              </button>
            </div>

            <div className="echo-fs-transport">
              <div className="echo-fs-time-row">
                <span>{mode === 'video' ? 'VIDEO MODE' : 'TRACK TIME'}</span>
                <strong>{formatTime(player.currentTime)} <span>/</span> {formatTime(player.duration)}</strong>
              </div>
              <input
                className="echo-fs-seek"
                type="range"
                min="0"
                max={Math.max(1, player.duration || 1)}
                step="0.1"
                value={Math.min(player.currentTime || 0, player.duration || 1)}
                onChange={(event) => {
                  const nextTime = Number(event.target.value);
                  if (mode === 'video' && videoRef.current) {
                    videoRef.current.currentTime = nextTime;
                    pendingVideoTime.current = nextTime;
                  } else {
                    window.EchoBeatPlayer?.seek?.(nextTime);
                  }
                }}
                aria-label="Seek through current track"
                disabled={!player.duration}
              />
              <div className="echo-fs-controls">
                <button type="button" className={player.shuffle ? 'selected' : ''} aria-label="Toggle shuffle" title="Shuffle" onClick={() => window.EchoBeatPlayer?.toggleShuffle?.()}>
                  <i className="fa-solid fa-shuffle" />
                </button>
                <button type="button" aria-label="Previous track" title="Previous track" onClick={() => window.EchoBeatPlayer?.previous?.()}>
                  <i className="fa-solid fa-backward-step" />
                </button>
                <button type="button" className="echo-fs-play" aria-label={player.isPlaying ? 'Pause' : 'Play'} onClick={() => window.EchoBeatPlayer?.toggle?.()} disabled={mode === 'video' && hasVideo}>
                  <i className={'fa-solid ' + (player.isPlaying ? 'fa-pause' : 'fa-play')} />
                </button>
                <button type="button" aria-label="Next track" title="Next track" onClick={() => window.EchoBeatPlayer?.next?.()}>
                  <i className="fa-solid fa-forward-step" />
                </button>
                <button type="button" className={player.repeat !== 'off' ? 'selected' : ''} aria-label={'Repeat ' + player.repeat} title={'Repeat ' + player.repeat} onClick={() => window.EchoBeatPlayer?.cycleRepeat?.()}>
                  <i className="fa-solid fa-repeat" />
                  {player.repeat === 'one' && <small>1</small>}
                </button>
              </div>
              <div className="echo-fs-volume">
                <i className="fa-solid fa-volume-low" />
                <input type="range" min="0" max="1" step="0.01" value={player.volume ?? 1} onChange={(event) => window.EchoBeatPlayer?.setVolume?.(Number(event.target.value))} aria-label="Volume" />
                <i className="fa-solid fa-volume-high" />
              </div>
              <p className="echo-fs-shortcuts">SPACE play/pause <span>·</span> ← / → seek 5 seconds <span>·</span> ESC close</p>
            </div>

            <section className="echo-fs-lyrics" aria-label="Synchronized lyrics">
              <div className="echo-fs-lyrics-heading">
                <span>LYRICS</span>
                {lyricsStatus === 'ready' && <small>SYNCED</small>}
              </div>
              <div className="echo-fs-lyrics-window" ref={lyricsListRef} aria-live="off">
                {lyricsStatus === 'loading' && <p className="echo-fs-lyrics-message">Finding synchronized lyrics…</p>}
                {lyricsStatus === 'unavailable' && <p className="echo-fs-lyrics-message">Synchronized lyrics are not available for this track.</p>}
                {lyricsStatus === 'error' && <p className="echo-fs-lyrics-message">{lyricsError}</p>}
                {lyricsStatus === 'ready' && lyrics.map((line, index) => (
                  <button
                    type="button"
                    key={line.time + '-' + index}
                    className={'echo-lyric-line' + (index === activeLyricIndex ? ' is-active' : '') + (index < activeLyricIndex ? ' is-past' : '')}
                    onClick={() => {
                      if (mode === 'video' && videoRef.current) {
                        videoRef.current.currentTime = line.time;
                        pendingVideoTime.current = line.time;
                      } else {
                        window.EchoBeatPlayer?.seek?.(line.time);
                      }
                    }}
                    aria-current={index === activeLyricIndex ? 'true' : undefined}
                    title={'Jump to ' + formatTime(line.time)}
                  >
                    {line.text || '♪'}
                  </button>
                ))}
              </div>
            </section>
          </section>
        </div>
      )}
    </div>
  );
}
