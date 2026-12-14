import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './FullscreenPlayer.css';

const EMPTY = {
  track: null, isPlaying: false, currentTime: 0, duration: 0,
  volume: 1, muted: false, shuffle: false, repeat: 'off',
  relatedTracks: [], upcomingTracks: []
};


function parseLrc(value) {
  if (!value) return [];
  const lines = [];
  const timestampPattern = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  for (const rawLine of value.split(/\r?\n/)) {
    const matches = [...rawLine.matchAll(timestampPattern)];
    const text = rawLine.replace(timestampPattern, '').trim();
    if (!text || !matches.length) continue;
    for (const match of matches) {
      const fraction = match[3] ? Number(`0.${match[3]}`) : 0;
      lines.push({
        time: Number(match[1]) * 60 + Number(match[2]) + fraction,
        text
      });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

function normalizeLyricsResult(result) {
  if (!result) return { lines: [], plain: '' };
  const synced = parseLrc(result.syncedLyrics);
  return { lines: synced, plain: result.plainLyrics || '' };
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
  const [lyrics, setLyrics] = useState({ lines: [], plain: '' });
  const [lyricsStatus, setLyricsStatus] = useState('idle');
  const [lyricsHovered, setLyricsHovered] = useState(false);
  const lyricsWindowRef = useRef(null);
  const videoRef = useRef(null);
  const requestVideoFullscreen = useRef(false);
  const resumeAudioAfterVideo = useRef(false);
  const lastTrackKey = useRef(null);

  const sync = useCallback((event) => {
    setPlayer(event?.detail || window.EchoBeatPlayer?.getState?.() || EMPTY);
  }, []);

  useEffect(() => {
    const onOpen = () => {
      sync();
      resumeAudioAfterVideo.current = false;
      setMode('audio');
      setVideoError(false);
      setOpen(true);
    };
    const onOpenVideo = () => {
      const current = window.EchoBeatPlayer?.getState?.() || EMPTY;
      setPlayer(current);
      resumeAudioAfterVideo.current = Boolean(current.isPlaying);
      requestVideoFullscreen.current = true;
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
  const artists = String(track?.artist || '').split(',').map((name) => name.trim()).filter(Boolean);
  const relatedTracks = Array.isArray(player.relatedTracks) ? player.relatedTracks : [];
  const upcomingTracks = Array.isArray(player.upcomingTracks) ? player.upcomingTracks : [];
  const videoUrl = track?.video || null;
  const hasVideo = Boolean(videoUrl);
  const trackKey = track ? track.title + '::' + track.artist : null;

  useEffect(() => {
    if (!open || !track?.title || !track?.artist || track.audio?.includes('/podcasts/')) {
      setLyrics({ lines: [], plain: '' });
      setLyricsStatus('idle');
      return;
    }

    const controller = new AbortController();
    const loadLyrics = async () => {
      setLyrics({ lines: [], plain: '' });
      setLyricsStatus('loading');
      const params = new URLSearchParams({
        track_name: track.title,
        artist_name: track.artist
      });
      if (Number.isFinite(player.duration) && player.duration > 0) {
        params.set('duration', String(Math.round(player.duration)));
      }

      try {
        let result = null;
        const exactResponse = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
          signal: controller.signal,
          headers: { Accept: 'application/json' }
        });
        if (exactResponse.ok) result = await exactResponse.json();

        if (!result || (!result.syncedLyrics && !result.plainLyrics)) {
          const searchResponse = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
            signal: controller.signal,
            headers: { Accept: 'application/json' }
          });
          if (searchResponse.ok) {
            const matches = await searchResponse.json();
            const title = track.title.trim().toLowerCase();
            const artist = track.artist.trim().toLowerCase();
            result = matches.find((item) =>
              item.trackName?.trim().toLowerCase() === title &&
              item.artistName?.trim().toLowerCase() === artist
            ) || matches[0] || null;
          }
        }

        if (controller.signal.aborted) return;
        const normalized = normalizeLyricsResult(result);
        setLyrics(normalized);
        setLyricsStatus(normalized.lines.length || normalized.plain ? 'ready' : 'not-found');
      } catch (error) {
        if (error.name !== 'AbortError') {
          setLyricsStatus('error');
        }
      }
    };

    loadLyrics();
    return () => controller.abort();
  }, [open, mode, trackKey, track?.audio, player.duration]);

  const activeLyricIndex = useMemo(() => {
    let active = -1;
    for (let i = 0; i < lyrics.lines.length; i += 1) {
      if (lyrics.lines[i].time <= (player.currentTime || 0)) active = i;
      else break;
    }
    return active;
  }, [lyrics.lines, player.currentTime]);

  // Follow the current lyric only while the user is hovering over the lyrics panel.
  // Entering the panel immediately brings the currently active line into view;
  // subsequent playback updates keep it centered until the pointer leaves.
  useEffect(() => {
    const container = lyricsWindowRef.current;
    if (!lyricsHovered || activeLyricIndex < 0 || !container) return;

    const activeLine = container.querySelector(`[data-lyric-index="${activeLyricIndex}"]`);
    if (!activeLine) return;

    const containerRect = container.getBoundingClientRect();
    const activeRect = activeLine.getBoundingClientRect();
    const targetTop = container.scrollTop + activeRect.top - containerRect.top
      - (container.clientHeight / 2) + (activeRect.height / 2);
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth'
    });
  }, [lyricsHovered, activeLyricIndex]);

  useEffect(() => {
    if (lastTrackKey.current && trackKey && lastTrackKey.current !== trackKey && mode === 'video') {
      if (videoRef.current) videoRef.current.pause();
      resumeAudioAfterVideo.current = false;
      setMode('audio');
    }
    lastTrackKey.current = trackKey;
  }, [trackKey, mode]);

  useEffect(() => {
    if (mode !== 'video' || !hasVideo) return;
    window.EchoBeatPlayer?.pause?.();
    setVideoError(false);
    const video = videoRef.current;
    if (!video) return;

    const startVideo = () => {
      const targetTime = Math.max(0, Number(player.currentTime) || 0);
      if (Number.isFinite(video.duration) && video.duration > 0) {
        try { video.currentTime = Math.min(targetTime, video.duration); } catch {}
      }
      video.play().catch(() => setVideoError(true));

      // Fullscreen the video element itself, never the React app/player shell.
      if (requestVideoFullscreen.current && window.matchMedia('(max-width: 700px)').matches) {
        requestVideoFullscreen.current = false;
        if (typeof video.webkitEnterFullscreen === 'function') {
          try { video.webkitEnterFullscreen(); } catch {}
        } else if (typeof video.requestFullscreen === 'function') {
          video.requestFullscreen().catch(() => {});
        }
      }
    };

    if (video.readyState >= 1) startVideo();
    else video.addEventListener('loadedmetadata', startVideo, { once: true });
    return () => video.removeEventListener('loadedmetadata', startVideo);
  }, [mode, hasVideo, videoUrl]);

  const close = () => {
    if (mode === 'video' && videoRef.current) {
      videoRef.current.pause();
      if (document.fullscreenElement === videoRef.current) document.exitFullscreen?.().catch?.(() => {});
    }
    if (mode === 'video' && resumeAudioAfterVideo.current) window.EchoBeatPlayer?.play?.();
    resumeAudioAfterVideo.current = false;
    setMode('audio');
    setOpen(false);
  };

  const toggleVideo = () => {
    if (mode === 'audio') {
      resumeAudioAfterVideo.current = Boolean(player.isPlaying);
      window.EchoBeatPlayer?.pause?.();
      setPlayer((current) => ({ ...current, isPlaying: false }));

      requestVideoFullscreen.current = true;
      setVideoError(false);
      setMode('video');
    } else {
      const video = videoRef.current;
      const currentTime = Number(video?.currentTime ?? player.currentTime) || 0;
      const wasPlaying = Boolean(video && !video.paused && !video.ended);
      if (video) video.pause();
      window.EchoBeatPlayer?.seek?.(currentTime);
      setPlayer((current) => ({ ...current, currentTime, isPlaying: false }));
      setMode('audio');
      if (wasPlaying || resumeAudioAfterVideo.current) window.EchoBeatPlayer?.play?.();
      resumeAudioAfterVideo.current = false;
      if (document.fullscreenElement === video) document.exitFullscreen?.().catch?.(() => {});
    }
  };

  if (!open) return null;

  return (
    <div className="echo-react-fullscreen" data-mode={mode} role="dialog" aria-modal="true" aria-label="Now playing">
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
                  onLoadedMetadata={(event) => {
                    const video = event.currentTarget;
                    const target = Math.max(0, Number(player.currentTime) || 0);
                    if (target > 0 && Number.isFinite(video.duration)) {
                      try { video.currentTime = Math.min(target, video.duration); } catch {}
                    }
                    video.play().catch(() => setVideoError(true));
                  }}
                  onTimeUpdate={(event) => {
                    const video = event.currentTarget;
                    setPlayer((current) => ({
                      ...current,
                      currentTime: Number.isFinite(video.currentTime) ? video.currentTime : 0,
                      duration: Number.isFinite(video.duration) ? video.duration : current.duration,
                      isPlaying: !video.paused && !video.ended
                    }));
                  }}
                  onPlay={() => setPlayer((current) => ({ ...current, isPlaying: true }))}
                  onPause={() => {
                    resumeAudioAfterVideo.current = false;
                    setPlayer((current) => ({ ...current, isPlaying: false }));
                  }}
                  onEnded={() => setPlayer((current) => ({ ...current, isPlaying: false }))}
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
                <h2>No video file added yet</h2>
                <p>Add the licensed video file for this track to <code>public/videos/</code>, then push it to GitHub and redeploy.</p>
              </div>
            )}
          </section>

          <section className="echo-fs-details">
            <div className="echo-fs-track-copy" style={{ "--echo-track-cover": `url("${track.cover}")` }}>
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
                  const seconds = Number(event.target.value);
                  if (mode === 'video' && videoRef.current) {
                    videoRef.current.currentTime = seconds;
                    setPlayer((current) => ({ ...current, currentTime: seconds }));
                  } else {
                    window.EchoBeatPlayer?.seek?.(seconds);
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
                <button type="button" className="echo-fs-play" aria-label={player.isPlaying ? 'Pause' : 'Play'} onClick={() => {
                    if (mode === 'video' && videoRef.current) {
                      const video = videoRef.current;
                      if (video.paused) video.play().catch(() => setVideoError(true));
                      else video.pause();
                    } else {
                      window.EchoBeatPlayer?.toggle?.();
                    }
                  }}>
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

            {(mode === 'audio' || mode === 'video') && (
              <section className="echo-fs-lyrics" aria-label="Lyrics">
                <div className="echo-fs-lyrics-heading">
                  <span>LYRICS</span>
                  <small>{lyricsStatus === 'loading' ? 'FINDING LYRICS' : 'NOW PLAYING'}</small>
                </div>
                <div
                  className="echo-fs-lyrics-window"
                  ref={lyricsWindowRef}
                  onMouseEnter={() => setLyricsHovered(true)}
                  onMouseLeave={() => setLyricsHovered(false)}
                >
                  {lyricsStatus === 'loading' ? (
                    <p className="echo-fs-lyrics-message">Finding synchronized lyrics…</p>
                  ) : lyrics.lines.length ? (
                    lyrics.lines.map((line, index) => (
                      <button
                        type="button"
                        key={`${line.time}-${index}`}
                        data-lyric-index={index}
                        className={`echo-lyric-line${index === activeLyricIndex ? ' is-active' : ''}${index < activeLyricIndex ? ' is-past' : ''}`}
                        onClick={() => {
                          if (mode === 'video' && videoRef.current) {
                            videoRef.current.currentTime = line.time;
                            setPlayer((current) => ({ ...current, currentTime: line.time }));
                          } else {
                            window.EchoBeatPlayer?.seek?.(line.time);
                          }
                        }}
                        aria-current={index === activeLyricIndex ? 'true' : undefined}
                      >
                        {line.text}
                      </button>
                    ))
                  ) : lyrics.plain ? (
                    lyrics.plain.split(/\r?\n/).filter(Boolean).map((line, index) => (
                      <p className="echo-lyric-line is-plain" key={index}>{line}</p>
                    ))
                  ) : (
                    <p className="echo-fs-lyrics-message">
                      {lyricsStatus === 'error' ? 'Lyrics could not be loaded. Check your connection and try again.' : 'Lyrics aren’t available for this track yet.'}
                    </p>
                  )}
                </div>
              </section>
            )}
          </section>

          <section className="echo-fs-library-panels" aria-label="Track information and recommendations">
            <article className="echo-fs-panel echo-fs-artist-panel">
              <div className="echo-fs-panel-heading">
                <span className="echo-fs-panel-eyebrow">ARTIST</span>
                <h2>About the artist</h2>
              </div>
              <div className="echo-fs-artist-content">
                <img src={track.cover || 'image/EchoBeat.png'} alt="" />
                <div>
                  {artists.length ? artists.map((artist) => <h3 key={artist}>{artist}</h3>) : <h3>Artist information unavailable</h3>}
                  <p>{artists.length > 1 ? 'Artists featured on this track' : 'Artist credited on this track'}</p>
                </div>
              </div>
            </article>

            <article className="echo-fs-panel">
              <div className="echo-fs-panel-heading">
                <span className="echo-fs-panel-eyebrow">TRACK DETAILS</span>
                <h2>Credits</h2>
              </div>
              {artists.length ? (
                <div className="echo-fs-credit-list">
                  {artists.map((artist, index) => (
                    <div className="echo-fs-credit-row" key={artist}>
                      <span><strong>{artist}</strong><small>{artists.length > 1 ? 'Performing artist' : 'Primary artist'}</small></span>
                      <span className="echo-fs-credit-role">{index === 0 ? 'Artist' : 'Featured'}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="echo-fs-panel-empty">Artist credits are unavailable for this track.</p>}
            </article>

            <article className="echo-fs-panel">
              <div className="echo-fs-panel-heading">
                <span className="echo-fs-panel-eyebrow">BASED ON THIS TRACK</span>
                <h2>Related music videos</h2>
              </div>
              {relatedTracks.length ? (
                <div className="echo-fs-related-grid">
                  {relatedTracks.map((item, index) => (
                    <button className="echo-fs-list-item" type="button" key={`${item.title}-${item.artist}`}
                      onClick={() => { window.EchoBeatPlayer?.playTrack?.(item); setMode('audio'); }}
                      title={`Play ${item.title} by ${item.artist}`}>
                      <span className="echo-fs-list-index">{String(index + 1).padStart(2, '0')}</span>
                      <img src={item.cover || 'image/EchoBeat.png'} alt="" loading="lazy"
                        onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = 'image/EchoBeat.png'; }} />
                      <span className="echo-fs-list-copy"><strong>{item.title}</strong><small>{item.artist}</small></span>
                      <span className="echo-fs-list-action"><i className="fa-solid fa-play" /></span>
                    </button>
                  ))}
                </div>
              ) : <p className="echo-fs-panel-empty">More related songs will appear as your music library grows.</p>}
            </article>

            <article className="echo-fs-panel">
              <div className="echo-fs-panel-heading">
                <span className="echo-fs-panel-eyebrow">UP NEXT</span>
                <h2>Next in queue</h2>
              </div>
              {upcomingTracks.length ? (
                <div className="echo-fs-queue-list">
                  {upcomingTracks.map((item, index) => (
                    <button className="echo-fs-list-item" type="button" key={`${item.title}-${item.artist}-${item.queueIndex}`}
                      onClick={() => { window.EchoBeatPlayer?.playQueueTrack?.(item.queueIndex); setMode('audio'); }}
                      title={`Play ${item.title} by ${item.artist}`}>
                      <span className="echo-fs-list-index">{String(index + 1).padStart(2, '0')}</span>
                      <img src={item.cover || 'image/EchoBeat.png'} alt="" loading="lazy"
                        onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = 'image/EchoBeat.png'; }} />
                      <span className="echo-fs-list-copy"><strong>{item.title}</strong><small>{item.artist}</small></span>
                      <span className="echo-fs-list-action"><i className="fa-solid fa-play" /></span>
                    </button>
                  ))}
                </div>
              ) : <p className="echo-fs-panel-empty">No upcoming songs in the queue.</p>}
            </article>
          </section>

        </div>
      )}
    </div>
  );
}
