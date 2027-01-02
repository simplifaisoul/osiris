'use client';

import { useState, useEffect, useRef, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ExternalLink, RefreshCw, MapPin, Camera, CameraOff, Maximize2, Minimize2, Expand, Shrink, PlayCircle } from 'lucide-react';
import Hls from 'hls.js';
import { isHostedOffPlatform, liveFeedAtSource, localEmbed, needsResolution, offPlatformView } from '@/lib/camera-feed';
import { registerVideo, showLook } from '@/lib/vision/store';
import { freshen, picturePeriod, refreshInterval, refreshWhileVisible } from '@/lib/camera-preview';
import { connectCorrioStream, corrioApiIdFromCamera } from '@/lib/corrio-player';
import CameraVision, { VisionReport } from './CameraVision';

interface CameraViewerProps {
  camera: any | null;
  onClose: () => void;
  onLocate?: (lat: number, lng: number) => void;
  /** The OI panel is open on the right: sit beside it, so OI Assist's conversation stays readable while it looks. */
  besideOi?: boolean;
}

/** One camera in a panel of its own. Several at once are a CameraWall. */
export default function CameraViewer({ camera, onClose, onLocate, besideOi = false }: CameraViewerProps) {
  const [fullscreen, setFullscreen] = useState(false);
  if (!camera) return null;
  return (
    <AnimatePresence>
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.3, type: "spring", bounce: 0 }}
          className={`fixed z-[500] ${
            fullscreen
              ? 'inset-2 md:inset-4'
              : `bottom-[70px] left-2 right-2 md:bottom-6 ${besideOi ? 'md:right-[500px]' : 'md:right-6'} md:left-auto md:w-[480px]`
          }`}
        >
          <CameraCard camera={camera} onClose={onClose} onLocate={onLocate} fullscreen={fullscreen} onFullscreen={() => setFullscreen(f => !f)} />
        </motion.div>
    </AnimatePresence>
  );
}

export interface CameraCardProps {
  /** A camera as the map gives it: the same record the viewer takes. */
  camera: NonNullable<CameraViewerProps['camera']>;
  onClose: () => void;
  onLocate?: (lat: number, lng: number) => void;
  fullscreen: boolean;
  onFullscreen?: () => void;
  /** A tile on the camera wall: its place there, shown on its header and its marker, and word of when its picture is up. */
  tile?: {
    slot: number;
    onReady?: (ready: boolean) => void;
    /** In the spotlight, or (`side`) beside another camera in it: a side tile keeps its picture and leaves its report to the spotlight. */
    spotlit?: boolean;
    side?: boolean;
    onSpotlight?: () => void;
  };
  /** A thumbnail on the minimized wall: the live picture alone. */
  mini?: boolean;
  /** In place of the fullscreen button on a lone camera's header: the wall's view switch. */
  controls?: ReactNode;
}

/** A camera: its picture, its analysis, and its controls. Positioned by whoever holds it. */
export function CameraCard({ camera, onClose, onLocate, fullscreen, onFullscreen, tile, mini = false, controls }: CameraCardProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  /** The still last loaded: its link is not always new, and an unchanged one fires no load event. */
  const loadedImage = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  /* A camera that failed leaves the error panel up and its <video> unmounted.
     Clear that in the same render another camera is chosen, so the next live
     camera's <video> is mounted by the time its stream is attached; otherwise
     the effect below finds no video and the new camera stays blank. */
  const [shownCamera, setShownCamera] = useState(camera);
  if (camera !== shownCamera) {
    setShownCamera(camera);
    setError(false);
  }
  const [currentTime, setCurrentTime] = useState<string>('');

  useEffect(() => {
    const iv = setInterval(() => {
      const now = new Date();
      setCurrentTime(now.toISOString().split('T')[1].slice(0, 8) + 'Z');
    }, 1000);
    return () => clearInterval(iv);
  }, []);

  const camId = camera ? `CAM-${Math.abs(camera.lat * 10000).toFixed(0).padStart(4, '0').slice(-4)}-${Math.abs(camera.lng * 10000).toFixed(0).padStart(4, '0').slice(-4)}` : 'UNKNOWN';

  
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);

  const externalFeedUrl = camera?.external_url || camera?.feed_url;
  const hostedOffPlatform = isHostedOffPlatform(camera);

  /**
   * A SkylineWebcams page is usually a wrapper around a public YouTube
   * livestream published by the camera's actual operator, so it can play here
   * rather than sending the viewer off-platform. Resolved live rather than
   * baked into the camera data: a livestream that restarts comes back under a
   * new video id, and a baked id would work until it silently didn't.
   *
   * The answer is stored against the URL it belongs to. Keying it that way is
   * what makes switching cameras safe: a reply that arrives late carries the
   * previous key, so it is simply not read rather than painting the last
   * camera's stream into the current one. It also means neither `resolving`
   * nor the reset needs to be written back into state — both fall out of the
   * key comparison at render.
   */
  // A link that already names the video needs no lookup at all.
  const directEmbed = localEmbed(camera);
  // Snapshot cameras are checked too, in the background: the picture shows
  // immediately and is withdrawn only if the source says the camera is gone.
  const resolveKey: string | null =
    (needsResolution(camera) ? camera.external_url : null) ?? liveFeedAtSource(camera);
  const [resolution, setResolution] = useState<{ key: string; embed: string | null; offline: boolean; kind?: string } | null>(null);
  const resolvedEmbed = directEmbed ?? (resolution && resolution.key === resolveKey ? resolution.embed : null);
  const resolving = Boolean(resolveKey) && resolution?.key !== resolveKey;
  const offline = resolution?.key === resolveKey && resolution.offline;
  const gone = resolution?.key === resolveKey && resolution.kind === 'missing';

  // Live video exists at the source but cannot be replayed here, so offer the
  // way through to it and stop calling the still image a live feed.
  const watchLiveUrl = liveFeedAtSource(camera);

  useEffect(() => {
    if (!resolveKey) return;
    let live = true;
    fetch(`/api/cctv/resolve?url=${encodeURIComponent(resolveKey)}`)
      .then(r => r.json())
      .then(d => { if (live) setResolution({ key: resolveKey, embed: d?.embeddable ? d.embedUrl : null, offline: d?.kind === 'offline' || d?.kind === 'missing', kind: d?.kind }); })
      // A resolver failure is not a broken camera — it falls back to the link.
      .catch(() => { if (live) setResolution({ key: resolveKey, embed: null, offline: false }); });
    return () => { live = false; };
  }, [resolveKey]);

  const streamType = resolvedEmbed ? 'iframe' : (camera?.stream_type || 'jpg');
  const streamUrl: string | undefined = resolvedEmbed || camera?.stream_url;
  const corrioApiId = corrioApiIdFromCamera(camera);

  /* An MP4 camera's operator overwrites one short clip at the same URL every few
     minutes (TfL: ~10 s, about every 5 min). Looping the copy first loaded would
     replay old footage for as long as the viewer is open, so once the map tiles'
     refresh interval has passed, the end of a play-through fetches the clip again
     instead of replaying it: the picture never jumps mid-clip. Kept per URL, so a
     newly chosen camera starts from its plain URL. */
  const [clip, setClip] = useState<{ url?: string; src?: string }>({});
  const clipLoadedAt = useRef(0);
  const clipSrc: string | undefined = clip.url === camera?.stream_url && clip.src ? clip.src : camera?.stream_url;
  const clipEnded = (video: HTMLVideoElement) => {
    if (Date.now() - clipLoadedAt.current >= refreshInterval('mp4')) {
      setClip({ url: camera.stream_url, src: freshen(camera.stream_url) });
    } else {
      video.currentTime = 0;
      video.play().catch(() => {});
    }
  };
  const view = offPlatformView({ hostedOffPlatform, resolving, resolvedEmbed, offline });
  const externalOnly = view !== 'inline';

  useEffect(() => {
    if (!camera) return;
    setLoading(true);
    setError(false);
    setImageUrl(null);

    // Cleanup previous HLS instance
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    if (externalOnly) {
      setLoading(false);
      return;
    }

    if (streamType === 'webrtc' && corrioApiId && videoRef.current) {
      return connectCorrioStream(corrioApiId, videoRef.current, {
        onPlaying: () => setLoading(false),
        onError: () => { setLoading(false); setError(true); },
      });
    }

    if (streamType === 'hls' && camera.stream_url) {
      if (Hls.isSupported() && videoRef.current) {
        const hls = new Hls({ enableWorker: false });
        hlsRef.current = hls;
        hls.loadSource(camera.stream_url);
        hls.attachMedia(videoRef.current);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setLoading(false);
          videoRef.current?.play().catch(() => {});
        });
        hls.on(Hls.Events.ERROR, (event, data) => {
          if (data.fatal) setError(true);
        });
      } else if (videoRef.current?.canPlayType('application/vnd.apple.mpegurl')) {
        videoRef.current.src = camera.stream_url;
        videoRef.current.addEventListener('loadedmetadata', () => {
          setLoading(false);
          videoRef.current?.play().catch(() => {});
        });
      }
      return;
    }

    if (streamType === 'mjpeg' && camera.stream_url) {
      setLoading(false);
      return;
    }

    if ((streamType === 'iframe' || streamType === 'mp4') && streamUrl) {
      setLoading(false);
      return;
    }

    // JPG fallback
    const targetUrl = camera.feed_url || camera.stream_url;
    if (targetUrl) {
      const url = freshen(targetUrl);
      setImageUrl(url);
      if (loadedImage.current === url) setLoading(false);
    } else {
      setError(true);
      setLoading(false);
    }
  }, [camera, streamType, streamUrl, externalOnly, retryCount, corrioApiId]);

  // Auto-refresh for JPGs
  useEffect(() => {
    if (streamType !== 'jpg' || (!camera?.feed_url && !camera?.stream_url)) return;
    const targetUrl = camera.feed_url || camera.stream_url;
    if (!targetUrl) return;

    const refreshImage = () => setImageUrl(freshen(targetUrl));
    // As often as the operator posts a new picture, where that is known.
    const period = picturePeriod(targetUrl);
    if (period) return refreshWhileVisible(refreshImage, period);

    const iv = setInterval(refreshImage, 5000); // 5s refresh for JPG
    return () => clearInterval(iv);
  }, [camera, streamType]);

  // The detector reads a stream camera's frames from the <video> playing it.
  const cameraId: string | undefined = camera?.id;
  useEffect(() => {
    if (!cameraId || streamType !== 'hls') return;
    registerVideo(cameraId, videoRef.current);
    return () => registerVideo(cameraId, null);
    // A retry after an error mounts a new <video>: register that one.
  }, [cameraId, streamType, error, retryCount]);

  // A look belongs to the camera on screen: switching cameras or closing it ends it.
  useEffect(() => (cameraId ? showLook(cameraId) : undefined), [cameraId]);

  // The wall offers Analyze All for the tiles whose picture is up.
  const ready = !loading && !error && !externalOnly;
  const onReady = tile?.onReady;
  useEffect(() => { onReady?.(ready); }, [onReady, ready]);

  const refresh = () => {
    const targetUrl = camera.feed_url || camera.stream_url;
    if (targetUrl) {
      setImageUrl(freshen(targetUrl));
    }
  };
  return (
          <div className={tile
              ? 'relative overflow-hidden h-full min-h-0 flex flex-col bg-black border border-white/10'
              : 'overflow-hidden h-full flex flex-col bg-black/85 backdrop-blur-xl border border-[var(--border-primary)]'}
            style={tile ? undefined : { boxShadow: '0 20px 50px rgba(0,0,0,0.9), inset 0 0 30px rgba(0,0,0,0.8)' }}>

            {/* Tactical Grid Overlay on background */}
            <div className="absolute inset-0 pointer-events-none opacity-20" style={{
              backgroundImage: 'linear-gradient(var(--border-secondary) 1px, transparent 1px), linear-gradient(90deg, var(--border-secondary) 1px, transparent 1px)',
              backgroundSize: '20px 20px'
            }} />

            {mini ? null : tile ? (
              /* A tile's header: its number on the wall, the camera, and its own controls. */
              <div className="flex items-center gap-2 px-2 py-1.5 border-b border-[var(--border-primary)] bg-black/60 relative z-10">
                <span className="flex-shrink-0 min-w-4 h-4 px-1 flex items-center justify-center text-[9px] font-mono font-bold text-black bg-[var(--gold-primary)]">{tile.slot}</span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[10px] font-mono font-bold tracking-widest truncate text-white uppercase" title={camera.name}>{camera.name}</h3>
                  <p className="text-[8px] font-mono text-[var(--gold-primary)] uppercase tracking-wider opacity-80 truncate">{[camera.city, camera.country].filter(Boolean).join(', ')}{camera.source ? ` • ${camera.source}` : ''}</p>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {streamType === 'jpg' && (
                    <button onClick={refresh} className="p-1 rounded-sm bg-white/5 border border-white/10 hover:bg-[var(--gold-primary)]/20 hover:border-[var(--gold-primary)] transition-all" title="Refresh feed">
                      <RefreshCw className="w-2.5 h-2.5 text-[var(--text-secondary)]" />
                    </button>
                  )}
                  {camera.lat && camera.lng && (
                    <button onClick={() => onLocate?.(camera.lat, camera.lng)} className="p-1 rounded-sm bg-white/5 border border-white/10 hover:bg-[var(--gold-primary)]/20 hover:border-[var(--gold-primary)] transition-all" title="Fly to location">
                      <MapPin className="w-2.5 h-2.5 text-[var(--text-secondary)]" />
                    </button>
                  )}
                  {tile.onSpotlight && (
                    <button onClick={tile.onSpotlight} aria-pressed={!!tile.spotlit} aria-label={tile.spotlit ? 'Back to the grid' : `Show ${camera.name ?? 'this camera'} large`}
                      className={`hidden md:block p-1 rounded-sm border transition-all ${tile.spotlit ? 'bg-[var(--gold-primary)]/20 border-[var(--gold-primary)]' : 'bg-white/5 border-white/10 hover:bg-[var(--gold-primary)]/20 hover:border-[var(--gold-primary)]'}`}
                      title={tile.spotlit ? 'Back to the grid' : 'Show this camera large'}>
                      {tile.spotlit ? <Shrink className="w-2.5 h-2.5 text-[var(--gold-primary)]" /> : <Expand className="w-2.5 h-2.5 text-[var(--text-secondary)]" />}
                    </button>
                  )}
                  <button onClick={onClose} aria-label={`Close ${camera.name ?? 'camera'}`} className="p-1 rounded-sm bg-red-900/30 border border-red-500/30 hover:bg-red-500/30 hover:border-red-500 transition-all" title="Close this camera">
                    <X className="w-2.5 h-2.5 text-red-400" />
                  </button>
                </div>
              </div>
            ) : (
            /* Tactical Header */
            <div className="flex flex-col border-b border-[var(--border-primary)] bg-black/60 relative z-10">
              {/* Top Meta Bar */}
              <div className="flex items-center justify-between px-3 py-1 border-b border-white/5 text-[9px] font-mono tracking-[0.2em] text-[var(--text-muted)] bg-[var(--hover-accent)]">
                <div className="flex items-center gap-3">
                  <span className="text-[var(--gold-primary)] font-bold">{camId}</span>
                  <span>{camera.lat?.toFixed(4)}, {camera.lng?.toFixed(4)}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span>{currentTime}</span>
                  <span className="text-[var(--gold-primary)]">SECURE UPLINK</span>
                </div>
              </div>

              {/* Main Title Bar */}
              <div className="flex items-center justify-between px-3 md:px-4 py-2 md:py-3">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="relative flex items-center justify-center w-6 h-6 border border-[var(--gold-primary)] bg-[var(--gold-primary)]/10 rounded-sm">
                    <Camera className="w-3.5 h-3.5 text-[var(--gold-primary)]" />
                    <div className="absolute top-0 left-0 w-1 h-1 border-t border-l border-[var(--gold-primary)]" />
                    <div className="absolute bottom-0 right-0 w-1 h-1 border-b border-r border-[var(--gold-primary)]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[11px] md:text-[12px] font-mono font-bold tracking-widest truncate text-white uppercase" style={{ textShadow: '0 0 10px rgba(255,255,255,0.3)' }}>{camera.name}</h3>
                    <p className="text-[9px] md:text-[9px] font-mono text-[var(--gold-primary)] uppercase tracking-wider opacity-80">{camera.city}, {camera.country} • SOURCE: {camera.source}</p>
                  </div>
                </div>
                
                {/* Controls */}
                <div className="flex items-center gap-1 flex-shrink-0 ml-3">
                  {streamType === 'jpg' && (
                    <button
                      onClick={refresh}
                      className="p-1.5 rounded-sm bg-white/5 border border-white/10 hover:bg-[var(--gold-primary)]/20 hover:border-[var(--gold-primary)] transition-all" title="Refresh feed"
                    >
                      <RefreshCw className="w-3 h-3 text-[var(--text-secondary)] hover:text-[var(--gold-primary)]" />
                    </button>
                  )}
                  {camera.lat && camera.lng && (
                    <button onClick={() => onLocate?.(camera.lat, camera.lng)} className="p-1.5 rounded-sm bg-white/5 border border-white/10 hover:bg-[var(--gold-primary)]/20 hover:border-[var(--gold-primary)] transition-all" title="Fly to location">
                      <MapPin className="w-3 h-3 text-[var(--text-secondary)] hover:text-[var(--gold-primary)]" />
                    </button>
                  )}
                  {controls ?? (
                    <button onClick={onFullscreen} aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} className="hidden md:block p-1.5 rounded-sm bg-white/5 border border-white/10 hover:bg-[var(--text-primary)]/20 hover:border-[var(--text-primary)] transition-all" title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
                      {fullscreen
                        ? <Minimize2 className="w-3 h-3 text-[var(--text-secondary)] hover:text-[var(--text-primary)]" />
                        : <Maximize2 className="w-3 h-3 text-[var(--text-secondary)] hover:text-[var(--text-primary)]" />}
                    </button>
                  )}
                  <button onClick={onClose} aria-label="Close camera" title="Close camera" className="p-1.5 rounded-sm bg-red-900/30 border border-red-500/30 hover:bg-red-500/30 hover:border-red-500 transition-all ml-2">
                    <X className="w-4 h-4 md:w-3 md:h-3 text-red-400 hover:text-red-200" />
                  </button>
                </div>
              </div>
            </div>
            )}

          {/* Camera Feed */}
          <div className={`@container relative bg-[#020202] ${fullscreen ? 'flex-1 min-h-0 overflow-hidden' : tile ? 'aspect-video' : 'aspect-video max-h-[35vh] md:max-h-none'}`}>
            {/* Tactical CRT Overlay */}
            <div className="absolute inset-0 pointer-events-none z-20" style={{
              backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 1px, rgba(255,255,255,0.02) 2px, rgba(255,255,255,0.02) 2px)',
              backgroundSize: '100% 4px',
            }} />
            <div className="absolute inset-0 pointer-events-none z-20 shadow-[inset_0_0_50px_rgba(0,0,0,0.8)]" />

            {loading && !error && !externalOnly && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/90 z-30 backdrop-blur-sm">
                <div className="text-center">
                  <div className={`${mini ? 'w-4 h-4' : 'w-6 h-6 mb-3'} border-2 border-t-transparent rounded-full animate-spin mx-auto`} style={{ borderColor: 'var(--gold-dim)', borderTopColor: 'transparent' }} />
                  {!mini && <span className="text-[10px] font-mono tracking-[0.25em]" style={{ color: 'var(--gold-primary)' }}>DECRYPTING FEED...</span>}
                </div>
              </div>
            )}

            {mini && view !== 'inline' ? (
              /* A thumbnail has no room for the panels below: its state in a word. */
              <div className="absolute inset-0 flex items-center justify-center bg-black/90 z-30 text-[8px] font-mono tracking-[0.2em] text-[var(--text-muted)]">
                {view === 'resolving' ? 'CONNECTING' : view === 'offline' ? 'OFFLINE' : 'EXTERNAL'}
              </div>
            ) : mini && error ? (
              <div className="absolute inset-0 flex items-center justify-center bg-black/90 z-30 text-[8px] font-mono tracking-[0.2em] text-red-400">UNAVAILABLE</div>
            ) : view === 'resolving' ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/90 z-30 backdrop-blur-sm p-4 text-center">
                <div className="w-6 h-6 border-2 border-t-transparent rounded-full animate-spin mb-3" style={{ borderColor: 'var(--gold-dim)', borderTopColor: 'transparent' }} />
                <p className="text-[11px] font-mono uppercase tracking-widest" style={{ color: 'var(--gold-primary)' }}>ACQUIRING UPLINK</p>
                <p className="text-[9px] font-mono text-[var(--text-muted)] mt-2 uppercase">Locating a direct feed</p>
              </div>
            ) : view === 'offline' ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/90 z-30 backdrop-blur-sm p-4 text-center">
                <CameraOff className="w-6 h-6 mb-3 opacity-50 text-[var(--text-muted)]" />
                <p className="text-[11px] font-mono uppercase tracking-widest text-[var(--text-secondary)]">{gone ? 'CAMERA WITHDRAWN' : 'CAMERA OFFLINE'}</p>
                <p className="text-[9px] font-mono text-[var(--text-muted)] mt-2 max-w-[80%] uppercase">{gone ? 'No longer published at source' : 'The operator has this feed off air'}</p>
                {/* No ACCESS TERMINAL button: the page it would open is either
                    showing the same 'offline' banner we just read, or a 404. */}
              </div>
            ) : view === 'external' ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/90 z-30 backdrop-blur-sm p-4 text-center">
                <ExternalLink className="w-6 h-6 mb-3 opacity-50" style={{ color: 'var(--gold-primary)' }} />
                <p className="text-[11px] font-mono uppercase tracking-widest" style={{ color: 'var(--gold-primary)' }}>SECURE FEED ENCRYPTED</p>
                <p className="text-[9px] font-mono text-[var(--text-muted)] mt-2 max-w-[80%] uppercase">This feed requires external clearance</p>
                <a 
                  href={externalFeedUrl} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="mt-4 px-4 py-2 rounded text-[10px] font-mono font-bold tracking-widest transition-all hover:bg-white/10"
                  style={{ border: '1px solid var(--border-primary)', color: 'var(--gold-primary)' }}
                >
                  ACCESS TERMINAL
                </a>
              </div>
            ) : error ? (
              <div className="absolute inset-0 flex items-center justify-center bg-black/90">
                <div className="text-center">
                  <div className="w-8 h-8 rounded-full bg-red-500/20 flex items-center justify-center mb-2 mx-auto"><Camera className="w-4 h-4 text-red-400" /></div>
                  <span className="text-[10px] font-mono text-red-400 tracking-widest block mb-1">FEED UNAVAILABLE</span>
                  <span className="text-[9px] font-mono text-[var(--text-muted)]">Camera may be offline or restricted</span>
                  <button onClick={() => { setError(false); setRetryCount(c => c + 1); }} className="block mx-auto mt-3 px-3 py-1 text-[9px] font-mono text-[#7E57C2] border border-[#7E57C2]/30 rounded hover:bg-[#7E57C2]/10 transition-colors tracking-wider">
                    RETRY
                  </button>
                </div>
              </div>
            ) : streamType === 'hls' || streamType === 'webrtc' ? (
              <video
                ref={videoRef}
                className={`w-full h-full ${fullscreen ? 'object-contain' : 'object-cover'}`}
                autoPlay
                muted
                playsInline
              />
            ) : streamType === 'mjpeg' && camera.stream_url ? (
              <img
                src={camera.stream_url}
                alt={camera.name}
                className={`w-full h-full ${fullscreen ? 'object-contain' : 'object-cover'}`}
                onLoad={() => setLoading(false)}
                onError={() => { setLoading(false); setError(true); }}
              />
            ) : streamType === 'mp4' && camera.stream_url ? (
              <video
                src={clipSrc}
                // A still of the clip's moment, where the camera has one (TfL), while it loads.
                poster={camera.feed_url || undefined}
                className={`w-full h-full ${fullscreen ? 'object-contain' : 'object-cover'}`}
                autoPlay
                muted
                playsInline
                onLoadedData={() => { clipLoadedAt.current = Date.now(); }}
                onEnded={e => clipEnded(e.currentTarget)}
                // A clip that will not load is FEED UNAVAILABLE, never its still in its place.
                onError={() => setError(true)}
              />
            ) : streamType === 'iframe' && streamUrl ? (
              <iframe
                src={streamUrl}
                className="w-full h-full border-0"
                allow="autoplay; fullscreen"
                allowFullScreen
              />
            ) : imageUrl ? (
              <img
                src={imageUrl}
                alt={camera.name}
                className={`w-full h-full ${fullscreen ? 'object-contain' : 'object-cover'}`}
                onLoad={() => { loadedImage.current = imageUrl; setLoading(false); }}
                onError={() => { setLoading(false); setError(true); }}
              />
            ) : null}

            {/* Built-in analysis: counted on the reader's device, and what OI Assist sees. */}
            <CameraVision camera={camera} fit={fullscreen ? 'contain' : 'cover'} ready={ready} mini={mini} />

            {/* Live indicator */}
            {!mini && !error && !loading && !externalOnly && (
              /* On a narrow tile, such as a phone's wall, the dot alone. */
              <div className="absolute top-1.5 left-1.5 @[240px]:top-3 @[240px]:left-3 flex items-center gap-2 bg-black/80 border border-[var(--gold-primary)]/50 p-1 @[240px]:px-2 @[240px]:py-1 shadow-[0_0_10px_rgba(0,0,0,0.8)]">
                <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse shadow-[0_0_8px_#ef4444]" />
                <span className="hidden @[240px]:inline text-[9px] font-mono text-white tracking-[0.2em]">
                  {watchLiveUrl ? 'SNAPSHOT' : streamType === 'jpg' ? 'LIVE SAT-LINK' : 'LIVE FEED'}
                </span>
              </div>
            )}

            {/* Live video is on the operator's own page; this is the way to it. */}
            {!mini && watchLiveUrl && !error && !externalOnly && (
              <a
                href={watchLiveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute bottom-3 right-3 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-sm border text-[10px] font-mono font-bold tracking-widest transition-all hover:bg-[var(--gold-primary)]/25"
                style={{ borderColor: 'var(--gold-primary)', color: 'var(--gold-primary)', background: 'rgba(0,0,0,0.75)' }}
                title="Live video is hosted by the camera operator — opens their page"
                aria-label="Watch live at the source"
              >
                {/* A tile has room for Analyze and Watch beside it, not for the words too. */}
                <PlayCircle className="w-3 h-3" />{!tile && ' WATCH LIVE'}
              </a>
            )}

            {/* Tactical Crosshairs */}
            {!mini && <div className="absolute inset-0 pointer-events-none z-10 flex items-center justify-center">
              <div className="w-[80%] h-[1px] bg-white/5 absolute top-1/2 -translate-y-1/2" />
              <div className="h-[80%] w-[1px] bg-white/5 absolute left-1/2 -translate-x-1/2" />
              <div className="w-16 h-16 border border-white/10 rounded-full" />
              <div className="w-1 h-1 bg-[var(--gold-primary)]/50 absolute" />
            </div>}
          </div>

          {/* What AI Analyze found, below the picture so that it covers none of it. */}
          {!mini && !tile?.side && <VisionReport camera={camera} compact={!!tile} />}

          {/* Advanced Tactical Footer */}
          {!tile && <div className="bg-black border-t border-[var(--border-primary)] relative z-10">
            <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/5">
              <div className="flex gap-4">
                <div className="flex flex-col">
                  <span className="text-[9px] text-[var(--text-muted)] font-mono tracking-widest">FEED TYPE</span>
                  <span className="text-[9px] text-white font-mono tracking-widest uppercase">
                    {view === 'offline' ? (gone ? 'WITHDRAWN' : 'OFFLINE') : watchLiveUrl ? 'SNAPSHOT' : externalOnly ? 'EXTERNAL' : resolvedEmbed ? 'YOUTUBE LIVE' : streamType === 'webrtc' ? 'WEBRTC' : streamType}
                  </span>
                </div>
                <div className="flex flex-col border-l border-white/10 pl-4">
                  <span className="text-[9px] text-[var(--text-muted)] font-mono tracking-widest">STATUS</span>
                  {/* Nothing is being received locally for an external feed — don't claim otherwise. */}
                  <span className={`text-[9px] font-mono tracking-widest ${externalOnly ? 'text-[var(--gold-primary)]' : 'text-[var(--alert-green)]'}`}>
                    {view === 'offline' ? (gone ? 'REMOVED BY SOURCE' : 'OFF AIR AT SOURCE') : watchLiveUrl ? 'LIVE VIDEO AT SOURCE' : externalOnly ? 'HOSTED OFF-PLATFORM' : 'ACTIVE / RECORDING'}
                  </span>
                </div>
              </div>
              <div className="flex gap-3">
                {/* A withdrawn camera's page is a 404 — the big button is already
                    hidden for it, and this link would lead to the same dead page. */}
                {!gone && (camera.feed_url || camera.external_url || (streamType === 'iframe' && camera.stream_url)) && (
                  <a href={camera.external_url || camera.feed_url || (streamType === 'iframe' ? camera.stream_url : undefined)} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-2 py-1 bg-white/5 hover:bg-white/10 border border-white/10 transition-colors text-[9px] font-mono text-[var(--gold-primary)] tracking-widest">
                    <ExternalLink className="w-2.5 h-2.5" /> RAW FEED
                  </a>
                )}
                <a href={`https://www.google.com/maps/@${camera.lat},${camera.lng},17z`} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-2 py-1 bg-white/5 hover:bg-white/10 border border-white/10 transition-colors text-[9px] font-mono text-[var(--cyan-primary)] tracking-widest">
                  <MapPin className="w-2.5 h-2.5" /> MAP TARGET
                </a>
              </div>
            </div>
            {/* Animated data stream bar */}
            <div className="h-[2px] w-full bg-[var(--border-primary)] overflow-hidden relative">
              <div className="absolute top-0 bottom-0 left-0 bg-[var(--gold-primary)] shadow-[0_0_8px_var(--gold-primary)] w-1/3 animate-pulse" style={{ animation: 'progress-glow-slide 2s cubic-bezier(0.4, 0, 0.2, 1) infinite' }} />
            </div>
          </div>}
        </div>
  );
}
