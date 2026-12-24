import { measuredRuntime } from "@/lib/viewing";
import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, Bookmark, Cast, ChevronDown, ChevronUp, Download, Expand, Info, Pause, Play, SkipBack, SkipForward, SlidersHorizontal, Subtitles, Volume2, VolumeX, X } from "lucide-react";
import { titleById, useCinevo } from "@/lib/cinevo-store";
import { coverFor, mediaUrl, sourceForTitle } from "@/lib/library";
import { isPreviewId, previewStream } from "@/lib/preview-house";
import { needsBrowserCopy } from "@/lib/convert";
import { reconnectFolders } from "@/lib/folder-handles";
import { bumpWatch } from "@/lib/sharing";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import type { RemoteCommand } from "@/lib/remote-protocol";
import { issuePlayback } from "@/lib/playback";
import { isLoopbackUrl, nextPlaybackFit, type PlaybackFit } from "@/lib/playback-urls";
import { nodePlayUrl } from "@/lib/node-client";
import { type WirelessVideo } from "@/lib/cast";
import { openCast } from "./cast-sheet";
import { gateGain, noiseLevel, shapedMix } from "@/lib/house-mix";
import { nextEpisode } from "@/lib/plex-shelf";
import { BrandWatermark } from "./logo";

type HouseAudio = {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  comp: DynamicsCompressorNode;
  presence: BiquadFilterNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  hpf: BiquadFilterNode;
  lpf: BiquadFilterNode;
  gate: GainNode;
  gain: GainNode;
  meter: AnalyserNode;
};

function formatClock(current: number, duration: number) {
  const stamp = (n: number) => {
    if (!Number.isFinite(n) || n < 0) return "0:00";
    const m = Math.floor(n / 60);
    const s = Math.floor(n % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };
  return `${stamp(current)} / ${stamp(duration)}`;
}

function streamPath(file?: string, source?: string) {
  if (!file) return "No stream";
  if (file.startsWith("blob:")) return "Direct play · this browser";
  if (file.includes("/api/stream")) {
    if (source === "plex") return "CINEVO proxy · Plex";
    if (source === "jellyfin") return "CINEVO proxy · Jellyfin";
    if (source === "folder") return "CINEVO proxy · Node";
    return "CINEVO proxy";
  }
  if (file.includes("/v1/play")) return "Node on this computer";
  return "CINEVO proxy";
}

function captionTracks(video: HTMLVideoElement) {
  const tracks: TextTrack[] = [];
  for (let i = 0; i < video.textTracks.length; i++) {
    const track = video.textTracks[i];
    if (track.kind === "subtitles" || track.kind === "captions") tracks.push(track);
  }
  return tracks;
}

function shiftCueTimes(
  video: HTMLVideoElement,
  offset: number,
  bases: WeakMap<TextTrackCue, { start: number; end: number }>,
) {
  let cues = 0;
  for (const track of captionTracks(video)) {
    const list = track.cues;
    if (!list) continue;
    for (let i = 0; i < list.length; i++) {
      const cue = list[i];
      if (!("startTime" in cue) || !("endTime" in cue)) continue;
      let base = bases.get(cue);
      if (!base) {
        base = { start: cue.startTime, end: cue.endTime };
        bases.set(cue, base);
      }
      const start = Math.max(0, base.start + offset);
      cue.startTime = start;
      cue.endTime = Math.max(start + 0.05, base.end + offset);
      cues += 1;
    }
  }
  return cues;
}

export function Player() {
  const playingId = useCinevo((s) => s.playingId);
  const playing = useCinevo((s) => s.playing);
  const progress = useCinevo((s) => (s.playingId ? s.progress[s.playingId] ?? 0 : 0));
  const focusMode = useCinevo((s) => s.prefs.focusMode);
  const denoise = useCinevo((s) => s.prefs.denoise);
  const eqLow = useCinevo((s) => s.prefs.eqLow);
  const eqMid = useCinevo((s) => s.prefs.eqMid);
  const eqHigh = useCinevo((s) => s.prefs.eqHigh);
  const patchPrefs = useCinevo((s) => s.patchPrefs);
  const play = useCinevo((s) => s.play);
  const togglePlay = useCinevo((s) => s.togglePlay);
  const stopPlay = useCinevo((s) => s.stopPlay);
  const setProgress = useCinevo((s) => s.setProgress);
  const flash = useCinevo((s) => s.flash);
  const introSkip = useCinevo((s) => s.prefs.introSkip);
  const subtitleOffset = useCinevo((s) => s.prefs.subtitleOffset);
  const subtitleSize = useCinevo((s) => s.prefs.subtitleSize);
  const subtitleColor = useCinevo((s) => s.prefs.subtitleColor);
  const subtitleBg = useCinevo((s) => s.prefs.subtitleBg);
  const notePlaybackError = useCinevo((s) => s.notePlaybackError);
  const markers = useCinevo((s) => s.markers);
  const addMarker = useCinevo((s) => s.addMarker);
  const removeMarker = useCinevo((s) => s.removeMarker);
  const sources = useCinevo((s) => s.sources);
  const nodeUrl = useCinevo((s) => s.nodeUrl);
  const nodeToken = useCinevo((s) => s.nodeToken);
  const plexToken = useCinevo((s) => s.plexToken);
  const plexClient = useCinevo((s) => s.plexClientId);
  const user = useCurrentUser();
  const localTitles = useCinevo((s) => s.localTitles);
  const remoteTitles = useCinevo((s) => s.remoteTitles);
  const title = titleById(playingId);
  const upcoming = useMemo(
    () => (title ? nextEpisode(title, [...localTitles, ...remoteTitles]) : null),
    [title, localTitles, remoteTitles],
  );
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<HTMLInputElement>(null);
  const percentRef = useRef<HTMLSpanElement>(null);
  const audioRef = useRef<HouseAudio | null>(null);
  const [muted, setMuted] = useState(true);
  const [chrome, setChrome] = useState(true);
  const dock = useCinevo(s=>s.playerDock);
  const setDock = (playerDock:"full"|"mini")=>useCinevo.setState({playerDock,selectedId:null});
  const [more, setMore] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [nerd, setNerd] = useState<{ output: string; dropped: string; buffered: string; clock: string; path: string } | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [remoteSrc, setRemoteSrc] = useState<string>();
  const [remoteErr, setRemoteErr] = useState("");
  const [remotePending, setRemotePending] = useState(false);
  const [playbackFailed, setPlaybackFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [fit, setFit] = useState<PlaybackFit>("original");
  const [fitTitle, setFitTitle] = useState<string | null | undefined>(playingId);
  if (fitTitle !== playingId) {
    setFitTitle(playingId);
    const disk = title?.source === "folder" && !mediaUrl(title.id);
    setFit(disk && needsBrowserCopy(title?.path || title?.title || "") ? "compatible" : "original");
  }
  const [onTv, setOnTv] = useState(false);
  const blob = title ? mediaUrl(title.id) : undefined;
  const previewUrl = isPreviewId(title?.id) ? previewStream(title?.id) : undefined;
  const file = playbackFailed ? undefined : blob || previewUrl || remoteSrc;
  const converting = Boolean(file && fit === "compatible" && title?.source === "folder" && !blob && !previewUrl);
  const cueBase = useRef(new WeakMap<TextTrackCue, { start: number; end: number }>());
  const primed = useRef("");
  const stepping = useRef(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !file || !converting) return;
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = file;
      return () => {
        video.removeAttribute("src");
        video.load();
      };
    }
    let closed = false;
    let player: { destroy: () => void } | null = null;
    void import("hls.js").then(({ default: Hls }) => {
      const node = videoRef.current;
      if (closed || !node) return;
      if (!Hls.isSupported()) {
        setRemoteErr("This browser cannot play a converted stream.");
        return;
      }
      const hls = new Hls({ enableWorker: true, maxBufferLength: 30 });
      player = hls;
      hls.loadSource(file);
      hls.attachMedia(node);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (useCinevo.getState().playing) void videoRef.current?.play().catch(() => undefined);
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal || closed) return;
        setPlaybackFailed(true);
        setRemoteErr("CINEVO could not convert this file. Install ffmpeg on the computer running CINEVO Node, then play it again.");
        closed = true;
        hls.destroy();
      });
    });
    return () => {
      closed = true;
      player?.destroy();
    };
  }, [file, converting]);

  useEffect(() => {
    const video = videoRef.current as WirelessVideo | null;
    if (!video || !file) {
      setOnTv(false);
      return;
    }
    video.disableRemotePlayback = false;
    video.setAttribute("x-webkit-airplay", "allow");
    const remote = video.remote;
    if (!remote) return;
    const mark = () => setOnTv(remote.state === "connected");
    remote.addEventListener("connect", mark);
    remote.addEventListener("connecting", mark);
    remote.addEventListener("disconnect", mark);
    mark();
    return () => {
      remote.removeEventListener("connect", mark);
      remote.removeEventListener("connecting", mark);
      remote.removeEventListener("disconnect", mark);
    };
  }, [file]);

  // Resolve streams only when playback identity or provider settings change. Updating
  // local artwork or measured duration must not reset the current media element.
  const playbackId=title?.id;
  useEffect(() => {
    const title = playbackId ? titleById(playbackId) : undefined;
    let cancelled = false;
    stepping.current = false;
    setRemoteSrc(undefined);
    setRemoteErr("");
    setRemotePending(false);
    setPlaybackFailed(false);
    setStatsOpen(false);
    setInfoOpen(false);
    primed.current = "";
    cueBase.current = new WeakMap();
    if (!title || mediaUrl(title.id) || isPreviewId(title.id)) return;
    const source =
      sourceForTitle(title, sources) ||
      sources.find((item) => item.kind === title.source && item.baseUrl && (item.accessToken || item.kind === "folder" || (item.kind === "plex" && plexToken)));
    const openProxy = (
      provider: "plex" | "jellyfin" | "node",
      uri: string,
      key: string,
      token: string,
      clientId?: string,
    ) => {
      setRemotePending(true);
      void issuePlayback({ data: { provider, uri, key, token, clientId, fit } })
        .then((res) => {
          if (cancelled) return;
          if (res.ok) {
            setRemoteSrc(res.src);
            return;
          }
          const next = nextPlaybackFit(fit, title.source);
          if (next) {
            setFit(next);
            return;
          }
          setRemoteErr(res.error);
        })
        .catch(() => {
          if (cancelled) return;
          const next = nextPlaybackFit(fit, title.source);
          if (next) {
            setFit(next);
            return;
          }
          setRemoteErr("Could not open a playback stream through CINEVO.");
        })
        .finally(() => {
          if (!cancelled) setRemotePending(false);
        });
    };
    if (title.source === "folder" && source?.baseUrl && title.path && nodeToken) {
      const base = source.baseUrl || nodeUrl;
      if (isLoopbackUrl(base)) {
        setRemoteSrc(nodePlayUrl(base, nodeToken, title.path, title.id, fit));
        return;
      }
      openProxy("node", base, title.path, nodeToken, title.id);
      return () => {
        cancelled = true;
      };
    }
    if ((title.source === "plex" || title.source === "jellyfin") && title.path && source?.baseUrl) {
      const token = source.accessToken || (title.source === "plex" ? plexToken : "");
      if (token) openProxy(title.source, source.baseUrl, title.path, token, plexClient || undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [playbackId, title?.path, title?.source, title?.sourceLabel, nodeToken, nodeUrl, plexClient, plexToken, sources, fit, attempt]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !file) return;
    video.muted = muted;
    if (playing && video.paused) {
      void video.play().catch(() => {
        if (!converting) useCinevo.setState({ playing: false });
      });
    } else if (!playing && !video.paused) {
      video.pause();
    }
  }, [playing, file, playingId, muted, converting]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !file) return;
    const Ctx = window.AudioContext;
    if (!Ctx) return;
    let graph = audioRef.current;
    if (!graph || graph.source.mediaElement !== video || !graph.hpf) {
      try {
      const ctx = new Ctx();
      const source = ctx.createMediaElementSource(video);
      const hpf = ctx.createBiquadFilter();
      hpf.type = "highpass";
      const gate = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      const low = ctx.createBiquadFilter();
      low.type = "lowshelf";
      low.frequency.value = 140;
      const mid = ctx.createBiquadFilter();
      mid.type = "peaking";
      mid.frequency.value = 800;
      mid.Q.value = 0.8;
      const presence = ctx.createBiquadFilter();
      presence.type = "peaking";
      presence.frequency.value = 2800;
      presence.Q.value = 0.7;
      const high = ctx.createBiquadFilter();
      high.type = "highshelf";
      high.frequency.value = 8000;
      const lpf = ctx.createBiquadFilter();
      lpf.type = "lowpass";
      const gain = ctx.createGain();
      const meter = ctx.createAnalyser();
      meter.fftSize = 1024;
      source.connect(hpf);
      hpf.connect(gate);
      gate.connect(comp);
      comp.connect(low);
      low.connect(mid);
      mid.connect(presence);
      presence.connect(high);
      high.connect(lpf);
      lpf.connect(gain);
      gain.connect(ctx.destination);
      source.connect(meter);
      graph = { ctx, source, comp, presence, low, mid, high, hpf, lpf, gate, gain, meter };
      audioRef.current = graph;
      } catch {
        return;
      }
    }
    if (!graph) return;
    const settings = shapedMix("premiere", { low: eqLow, mid: eqMid, high: eqHigh }, denoise);
    const now = graph.ctx.currentTime;
    const glide = 0.08;
    graph.comp.threshold.setTargetAtTime(settings.threshold, now, glide);
    graph.comp.knee.setTargetAtTime(settings.knee, now, glide);
    graph.comp.ratio.setTargetAtTime(settings.ratio, now, glide);
    graph.comp.attack.setTargetAtTime(settings.attack, now, glide);
    graph.comp.release.setTargetAtTime(settings.release, now, glide);
    graph.presence.gain.setTargetAtTime(settings.presence, now, glide);
    graph.low.gain.setTargetAtTime(settings.low, now, glide);
    graph.mid.gain.setTargetAtTime(settings.mid, now, glide);
    graph.high.gain.setTargetAtTime(settings.high, now, glide);
    graph.hpf.frequency.setTargetAtTime(settings.hpf, now, glide);
    graph.lpf.frequency.setTargetAtTime(settings.lpf, now, glide);
    graph.gain.gain.setTargetAtTime(settings.makeup, now, glide);
    if (!denoise) graph.gate.gain.setTargetAtTime(1, now, glide);
    if (graph.ctx.state === "suspended") void graph.ctx.resume().catch(() => undefined);
    if (!denoise) return;
    const samples = new Float32Array(graph.meter.fftSize);
    const timer = window.setInterval(() => {
      const live = audioRef.current;
      if (!live) return;
      live.meter.getFloatTimeDomainData(samples);
      const next = gateGain(noiseLevel(samples), settings.gate);
      live.gate.gain.setTargetAtTime(next, live.ctx.currentTime, 0.05);
    }, 80);
    return () => window.clearInterval(timer);
  }, [file, denoise, eqLow, eqMid, eqHigh]);

  useEffect(() => {
    return () => {
      void audioRef.current?.ctx.close();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !file) return;
    const on = captionTracks(video).some((track) => track.mode === "showing");
    if (on) shiftCueTimes(video, subtitleOffset, cueBase.current);
  }, [subtitleOffset, file, playingId]);

  useEffect(() => {
    if (!playing || !file || more) {
      setChrome(true);
      return;
    }
    let timer = window.setTimeout(() => setChrome(false), 2200);
    let last = 0;
    const bump = () => {
      const now = performance.now();
      if (now - last < 200) return;
      last = now;
      setChrome((on) => (on ? on : true));
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setChrome(false), 2200);
    };
    window.addEventListener("mousemove", bump);
    window.addEventListener("touchstart", bump);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("mousemove", bump);
      window.removeEventListener("touchstart", bump);
    };
  }, [playing, file, more]);

  useEffect(() => {
    if (playbackFailed && playingId) notePlaybackError(playingId);
  }, [playbackFailed, playingId, notePlaybackError]);

  useEffect(() => {
    const node = document.getElementById("cinevo-cue-style") || document.createElement("style");
    node.id = "cinevo-cue-style";
    const bg = Math.round(subtitleBg * 255).toString(16).padStart(2, "0");
    node.textContent = `video.player-video::cue { font-size: ${subtitleSize}%; color: ${subtitleColor}; background-color: #000000${bg}; }`;
    document.head.appendChild(node);
  }, [subtitleSize, subtitleColor, subtitleBg]);

  useEffect(() => {
    if (!playingId || !user || user.isDevFallback) return;
    void bumpWatch().catch(() => undefined);
  }, [playingId, user]);

  useEffect(() => {
    if (!statsOpen) return;
    const tick = () => {
      const v = videoRef.current;
      const path = streamPath(file, title?.source);
      if (!v) {
        setNerd({ output: "—", dropped: "—", buffered: "—", clock: "—", path });
        return;
      }
      const quality = v.getVideoPlaybackQuality?.();
      const buffered = v.buffered?.length ? v.buffered.end(v.buffered.length - 1) : 0;
      setNerd({
        output: v.videoWidth ? `${v.videoWidth}×${v.videoHeight}` : "—",
        dropped: quality ? `${quality.droppedVideoFrames} / ${quality.totalVideoFrames}` : "—",
        buffered: buffered ? `${Math.round(buffered)}s` : "—",
        clock: formatClock(v.currentTime, v.duration),
        path,
      });
    };
    tick();
    const id = window.setInterval(tick, 400);
    return () => window.clearInterval(id);
  }, [statsOpen, file, title?.source]);

  const seek = (value: number) => {
    if (!title) return;
    setProgress(title.id, value);
    const video = videoRef.current;
    if (video && Number.isFinite(video.duration) && video.duration > 0) {
      video.currentTime = (value / 100) * video.duration;
    }
  };

  const skipBy = (seconds: number) => {
    const video = videoRef.current;
    if (!title || !video || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const next = Math.min(Math.max(0, video.currentTime + seconds), Math.max(0, video.duration - 0.2));
    video.currentTime = next;
    setProgress(title.id, (next / video.duration) * 100);
  };

  useEffect(() => {
    if (!playingId) return;
    document.documentElement.dataset.player = dock;
    return () => {
      delete document.documentElement.dataset.player;
    };
  }, [dock, playingId]);

  const onToggle = () => {
    if (!title) return;
    const video = videoRef.current;
    if ((progress >= 100 || video?.ended) && video && file) {
      video.currentTime = 0;
      setProgress(title.id, 0);
      useCinevo.setState({ playing: true });
      void video.play().catch(() => useCinevo.setState({ playing: false }));
      return;
    }
    if (video && file) {
      if (video.paused) {
        useCinevo.setState({ playing: true });
        void video.play().catch(() => useCinevo.setState({ playing: false }));
      } else {
        video.pause();
        useCinevo.setState({ playing: false });
        if (Number.isFinite(video.duration) && video.duration > 0) {
          setProgress(title.id, (video.currentTime / video.duration) * 100);
        }
      }
      return;
    }
    if (progress >= 100) play(title.id);
    else togglePlay();
  };

  const remoteApi = useRef({ play, stopPlay, onToggle, setProgress, seek, setMuted });
  remoteApi.current = { play, stopPlay, onToggle, setProgress, seek, setMuted };

  useEffect(() => {
    const onRemote = (event: Event) => {
      const command = (event as CustomEvent<RemoteCommand>).detail;
      if (!command) return;
      const api = remoteApi.current;
      const video = videoRef.current;
      const current = titleById(useCinevo.getState().playingId);
      if (command.type === "playTitle") {
        api.play(command.titleId);
        return;
      }
      if (!current) return;
      if (command.type === "stop") {
        api.stopPlay();
        return;
      }
      if (command.type === "toggle") {
        api.onToggle();
        return;
      }
      if (command.type === "play") {
        useCinevo.setState({ playing: true });
        if (video) void video.play().catch(() => useCinevo.setState({ playing: false }));
        return;
      }
      if (command.type === "pause") {
        if (video) video.pause();
        useCinevo.setState({ playing: false });
        if (video && Number.isFinite(video.duration) && video.duration > 0) {
          api.setProgress(current.id, (video.currentTime / video.duration) * 100);
        }
        return;
      }
      if (command.type === "volume") {
        if (!video) return;
        video.volume = command.value;
        video.muted = command.value <= 0;
        api.setMuted(command.value <= 0);
        return;
      }
      if (command.type === "seek" && video && Number.isFinite(video.duration) && video.duration > 0) {
        if (typeof command.by === "number") {
          video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + command.by));
        } else if (typeof command.to === "number") {
          video.currentTime = (command.to / 100) * video.duration;
        }
        api.setProgress(current.id, (video.currentTime / video.duration) * 100);
      } else if (command.type === "seek" && typeof command.to === "number") {
        api.seek(command.to);
      }
    };
    window.addEventListener("cinevo-remote", onRemote);
    return () => window.removeEventListener("cinevo-remote", onRemote);
  }, []);

  useEffect(() => {
    if (!title || dock==="mini") return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || tag==="SELECT" || tag==="BUTTON" || tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "i" || e.key === "I") {
        e.preventDefault();
        setStatsOpen((open) => !open);
        return;
      }
      if (e.key !== " ") return;
      e.preventDefault();
      onToggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // onToggle closes over current video/progress
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, file, progress, playing,dock]);

  if (!title) return playingId ? <div className="fixed inset-0 z-50 grid place-content-center gap-5 bg-cine-bg text-center" role="alert">
    <h2>Title unavailable</h2>
    <button className="house-btn house-btn--play" onClick={stopPlay}>Back to library</button>
  </div> : null;

  const missing = remotePending
    ? fit === "compatible"
      ? "This file will not play as-is. CINEVO is making a browser-friendly copy…"
      : "Opening a private stream through CINEVO…"
    : remoteErr
      ? remoteErr
      : title.source === "folder"
        ? "Folder playback needs a folder picked in this browser, or a paired CINEVO Node for a disk path."
        : title.source === "shared"
          ? "Shared libraries are an index only. Playback stays on the original Plex or Jellyfin server."
          : title.source === "plex" || title.source === "jellyfin"
            ? "Reconnect this library so CINEVO can proxy playback from your server."
            : "No playable file on this device.";

  return (
    <div
      ref={stageRef}
      className={dock === "mini" ? "player-dock" : "fixed inset-0 z-50 bg-cine-bg text-cine-text"}
      data-cinevo-stage="" role={dock==="mini"?"region":"dialog"}
      aria-modal={dock==="mini"?undefined:true}
      aria-label={`${title.title} player`}
    >
      {file ? (
        <video
          ref={videoRef}
          data-cinevo-player=""
          src={file && !converting ? file : undefined}
          className={dock === "mini" ? "player-dock__video" : "player-video absolute inset-0 h-full w-full bg-cine-bg object-contain"}
          controls={dock !== "mini"}
          playsInline
          preload="auto"
          autoPlay
          disableRemotePlayback={false}
          muted={muted}
          onLoadedData={(e) => {
            const v = e.currentTarget;
            v.muted = muted;
            if (primed.current !== title.id) {
              primed.current = title.id;
              if(title.source==="folder"){
                const runtime=measuredRuntime(v.duration);
                if(runtime && runtime!==title.runtime) useCinevo.getState().patchArtwork([{id:title.id,runtime}]);
              }
              const skip = useCinevo.getState().prefs.introSkip;
              if (progress > 0 && progress < 100 && Number.isFinite(v.duration)) {
                v.currentTime = (progress / 100) * v.duration;
              } else if (skip > 0 && Number.isFinite(v.duration) && v.duration > skip + 1) {
                v.currentTime = skip;
                setProgress(title.id, (skip / v.duration) * 100);
                flash(`Skipped the first ${skip}s`);
              }
            }
            if (playing) void v.play().catch(() => useCinevo.setState({ playing: false }));
          }}
          onTimeUpdate={(e) => {
            const v = e.currentTarget;
            if (!v.duration) return;
            const value = (v.currentTime / v.duration) * 100;
            if (timelineRef.current && document.activeElement !== timelineRef.current) {
              timelineRef.current.value = String(value);
            }
            if (percentRef.current) percentRef.current.textContent = `${Math.round(value)}%`;
            setProgress(title.id, value);
          }}
          onPlay={() => {
            if (!useCinevo.getState().playing) useCinevo.setState({ playing: true });
          }}
          onPause={() => {
            const v = videoRef.current;
            if (v?.ended) return;
            if (useCinevo.getState().playing) useCinevo.setState({ playing: false });
          }}
          onVolumeChange={(e) => {
            const next = e.currentTarget.muted || e.currentTarget.volume === 0;
            setMuted((was) => (was === next ? was : next));
          }}
          onError={() => {
            if (stepping.current) return;
            if (!blob && !remoteSrc && !previewUrl) return;
            const next = !blob && !previewUrl ? nextPlaybackFit(fit, title.source) : null;
            if (next) {
              stepping.current = true;
              setFit(next);
              setPlaybackFailed(false);
              setRemoteErr("");
              return;
            }
            setPlaybackFailed(true);
            if (previewUrl) setRemoteErr("This preview file did not start.");
            else if (blob) setRemoteErr("This file could not be played in the browser.");
            else if (remoteSrc?.includes("/v1/play")) setRemoteErr("Could not play this file from Node on this computer.");
            else if (fit === "compatible" && title.source === "folder") setRemoteErr("CINEVO could not convert this file. Install ffmpeg on the computer running CINEVO Node, then try again.");
            else if (fit === "compatible") setRemoteErr("Your server could not make a browser-friendly copy of this file.");
            else setRemoteErr("CINEVO could not play this file through the proxy. The server has to be reachable from here.");
          }}
          onEnded={() => {
            setProgress(title.id, 100);
            if (upcoming) {
              play(upcoming.id);
              return;
            }
            useCinevo.setState({ playing: false });
            setChrome(true);
          }}
        />
      ) : dock === "mini" ? (
        <img src={coverFor(title.title, title.accent, title.poster)} alt="" className="player-dock__video" />
      ) : (
        <img src={coverFor(title.title, title.accent, title.still || title.poster)} alt="" className="absolute inset-0 h-full w-full object-cover" />
      )}
      {dock === "mini" ? (
        <div className="player-dock__body">
          <button type="button" className="player-dock__title" onClick={() => setDock("full")}>
            <strong>{title.title}</strong>
            <small>{title.runtime || "Playing"}</small>
          </button>
          <div className="player-dock__controls">
            {file ? (
              <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={onToggle}>
                {playing ? <Pause size={18} /> : <Play size={18} fill="currentColor" />}
              </button>
            ) : null}
            <button type="button" aria-label="Show player" onClick={() => setDock("full")}>
              <ChevronUp size={18} />
            </button>
            <button type="button" aria-label="Close player" onClick={stopPlay}>
              <X size={18} />
            </button>
          </div>
        </div>
      ) : null}
      {dock === "full" ? (
      <>
      <BrandWatermark
        className={`absolute left-4 top-4 z-10 transition-opacity ${
          file && playing && !chrome ? focusMode ? "opacity-0" : "opacity-40" : "opacity-90"
        }`}
      />
      {statsOpen ? (
        <dl className="nerd-stats" onClick={(e) => e.stopPropagation()}>
          <div>
            <dt>Title</dt>
            <dd>{title.title}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>{title.sourceLabel || title.source}</dd>
          </div>
          <div>
            <dt>Decision</dt>
            <dd>{nerd?.path ?? streamPath(file, title.source)}</dd>
          </div>
          <div>
            <dt>Quality</dt>
            <dd>
              {fit === "compatible" && title.source === "folder"
                ? "CINEVO conversion · H.264"
                : fit === "compatible"
                ? "Browser copy · your server"
                : file?.startsWith("/api/stream")
                  ? "Original · proxied"
                  : file
                    ? "Original on this device"
                    : "—"}
            </dd>
          </div>
          <div>
            <dt>Output</dt>
            <dd>{nerd?.output ?? "—"}</dd>
          </div>
          <div>
            <dt>Dropped frames</dt>
            <dd>{nerd?.dropped ?? "—"}</dd>
          </div>
          <div>
            <dt>Buffered</dt>
            <dd>{nerd?.buffered ?? "—"}</dd>
          </div>
          <div>
            <dt>Clock</dt>
            <dd>{nerd?.clock ?? "—"}</dd>
          </div>
          <div>
            <dt>Intro skip</dt>
            <dd>{introSkip > 0 ? `${introSkip}s from the start` : "Off"}</dd>
          </div>
          <div>
            <dt>Subtitle offset</dt>
            <dd>{subtitleOffset ? `${subtitleOffset > 0 ? "+" : ""}${subtitleOffset}s` : "0s"}</dd>
          </div>
          <div>
            <dt>Text track</dt>
            <dd>{videoRef.current ? (captionTracks(videoRef.current).length ? "Present" : "None on this file") : "—"}</dd>
          </div>
        </dl>
      ) : null}
      {infoOpen ? (
        <aside className="player-info" onClick={(e) => e.stopPropagation()}>
          <p className="player-info__kicker">On this file</p>
          <h2>{title.title}</h2>
          <p>
            {[title.year, title.runtime, title.genre].filter(Boolean).join(" · ")}
          </p>
          {title.director ? <p>Directed by {title.director}</p> : null}
          {title.cast?.length ? <p>{title.cast.slice(0, 6).join(", ")}</p> : null}
          {title.synopsis ? <p>{title.synopsis}</p> : null}
          <p className="player-info__note">
            {title.sourceLabel || title.source || "This house"} · CINEVO does not add a public filmography.
          </p>
        </aside>
      ) : null}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-4 bg-linear-to-t from-cine-bg to-transparent transition-opacity ${
          file || !chrome ? "opacity-0" : "opacity-100"
        }`}
      />
      <div className="player-corner">
        {file && upcoming ? (
          <button type="button" aria-label={`Play next, ${upcoming.title}`} onClick={() => play(upcoming.id)}>
            <SkipForward size={16} />
          </button>
        ) : null}
        {file ? (
          <button type="button" aria-label={onTv ? "Playing on a TV" : "Cast"} aria-pressed={onTv} onClick={() => openCast({ titleId: title.id })}>
            <Cast size={16} />
          </button>
        ) : null}
        <button type="button" aria-label="Minimise player" onClick={() => setDock("mini")}>
          <ChevronDown size={16} />
        </button>
        <button
          type="button"
          aria-label="Close player"
          onClick={() => {
            const v = videoRef.current;
            const at = v && v.duration ? (v.currentTime / v.duration) * 100 : null;
            stopPlay();
            if (at != null) setProgress(title.id, at);
          }}
        >
          <X size={16} />
        </button>
      </div>
      <div
        className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 transition-opacity ${
          file ? "hidden" : "opacity-100"
        }`}
      >
        {file ? (
          <span className="flex size-16 items-center justify-center rounded-full bg-cine-text text-cine-bg">
            {playing ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" />}
          </span>
        ) : (
          <div className="pointer-events-auto max-w-md text-center">
            <p className="font-ui text-sm text-cine-muted">{missing}</p>
            {remoteErr && !remotePending ? (
              <button
                type="button"
                className="house-btn house-btn--play mt-4"
                onClick={(e) => {
                  e.stopPropagation();
                  setRemoteErr("");
                  setPlaybackFailed(false);
                  setRemoteSrc(undefined);
                  if (fit !== "original") setFit("original");
                  setAttempt((n) => n + 1);
                }}
              >
                Retry
              </button>
            ) : null}
            {title.source === "folder" && !remotePending ? (
              <button
                type="button"
                className="house-btn house-btn--play mt-4"
                onClick={async (e) => {
                  e.stopPropagation();
                  const n = await reconnectFolders();
                  if (n) {
                    useCinevo.setState({ localTitles: [...useCinevo.getState().localTitles] });
                    flash(`Reconnected ${n} files`);
                  } else {
                    flash("Re-select the folder in Library");
                    useCinevo.getState().setRoom("sidebar");
                    stopPlay();
                  }
                }}
              >
                Reconnect folder
              </button>
            ) : null}
          </div>
        )}
        {file && muted && playing ? (
          <p className="font-ui text-xs font-medium uppercase tracking-[0.08em] text-cine-muted">Sound off · unmute in the bar</p>
        ) : null}
      </div>
      {!file ? (
      <section
        className="player-bar hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="font-ui text-xs font-medium tracking-[0.08em] text-cine-muted">
          {previewUrl
            ? "Preview file · direct play · not your library"
            : converting
              ? "Converting · browser copy · software path unless Node reports hardware"
              : file
                ? "Direct play · original file"
                : "Waiting"}
          {progress >= 100 ? " · Finished" : ""}
        </p>
        {more && file ? (
          <div className="player-marks">
            {introSkip > 0 ? (
              <button
                type="button"
                onClick={() => {
                  const v = videoRef.current;
                  if (!v || !Number.isFinite(v.duration) || v.duration <= introSkip) {
                    flash("This file is shorter than the skip");
                    return;
                  }
                  v.currentTime = introSkip;
                  setProgress(title.id, (introSkip / v.duration) * 100);
                }}
              >
                Skip {introSkip}s
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                const v = videoRef.current;
                const at = v && v.duration ? (v.currentTime / v.duration) * 100 : progress;
                const stamp = v && Number.isFinite(v.currentTime) ? formatClock(v.currentTime, v.duration).split(" / ")[0] : "";
                addMarker(title.id, at, stamp ? `Mark ${stamp}` : "Marker");
              }}
            >
              <Bookmark size={14} /> Mark
            </button>
            {markers
              .filter((marker) => marker.titleId === title.id)
              .map((marker) => (
                <span key={marker.id} className="player-mark">
                  <button type="button" onClick={() => seek(marker.at)}>
                    {marker.label}
                  </button>
                  <button type="button" aria-label={`Remove ${marker.label}`} onClick={() => removeMarker(marker.id)}>
                    <X size={12} />
                  </button>
                </span>
              ))}
          </div>
        ) : null}
        {more && file ? (
          <div className="player-mix" role="group" aria-label="Sound mix">
            <button type="button" className={denoise ? "is-on" : undefined} aria-pressed={denoise} onClick={() => patchPrefs({ denoise: !denoise })}>
              Denoise
            </button>
          </div>
        ) : null}
        {more && file ? (
          <div className="player-eq" role="group" aria-label="Equalizer">
            {(
              [
                ["eqLow", "Low", eqLow],
                ["eqMid", "Mid", eqMid],
                ["eqHigh", "Air", eqHigh],
              ] as const
            ).map(([key, label, value]) => (
              <label key={key}>
                <span>
                  {label} {value > 0 ? `+${value}` : value}
                </span>
                <input
                  type="range"
                  min={-6}
                  max={6}
                  step={0.5}
                  value={value}
                  aria-label={`${label} equalizer`}
                  onChange={(e) => patchPrefs({ [key]: Number(e.target.value) })}
                />
              </label>
            ))}
          </div>
        ) : null}
        <div className="player-bar__tools">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {file ? (
              <button
                type="button"
                onClick={onToggle}
                aria-label={playing ? "Pause" : "Play"}
                className="flex size-11 items-center justify-center"
              >
                {playing ? <Pause size={18} /> : <Play size={18} />}
              </button>
            ) : null}
            {file ? (
              <button type="button" aria-label="Back 10 seconds" className="flex size-11 items-center justify-center" onClick={() => skipBy(-10)}>
                <SkipBack size={18} />
              </button>
            ) : null}
            {upcoming ? (
              <button
                type="button"
                onClick={() => play(upcoming.id)}
                aria-label={`Play next episode, ${upcoming.title}`}
                className="flex h-11 items-center gap-1 px-2 font-ui text-sm text-cine-text"
              >
                <SkipForward size={18} />
              </button>
            ) : file ? (
              <button type="button" aria-label="Forward 10 seconds" className="flex size-11 items-center justify-center" onClick={() => skipBy(10)}>
                <SkipForward size={18} />
              </button>
            ) : null}
            <strong className="max-w-[5.5rem] truncate font-ui">{title.title}</strong>
          </div>
          {file ? (
            <input
              ref={timelineRef}
              key={title.id}
              aria-label="Timeline"
              type="range"
              min={0}
              max={100}
              defaultValue={progress}
              onChange={(e) => seek(Number(e.target.value))}
              className="player-bar__time"
            />
          ) : null}
          <span ref={percentRef} className="sr-only">{Math.round(progress)}%</span>
          <div className="player-transport text-cine-muted">
            {file ? (
              <>
                <button
                  type="button"
                  aria-label={muted ? "Unmute" : "Mute"}
                  className="flex size-11 items-center justify-center"
                  onClick={() => {
                    const next = !muted;
                    setMuted(next);
                    if (videoRef.current) videoRef.current.muted = next;
                    if (!next) void audioRef.current?.ctx.resume().catch(() => undefined);
                  }}
                >
                  {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
                <button
                  type="button"
                  aria-label="Subtitles"
                  aria-pressed={Boolean(videoRef.current && captionTracks(videoRef.current).some((track) => track.mode === "showing"))}
                  className="flex size-11 items-center justify-center"
                  onClick={() => {
                    const video = videoRef.current;
                    if (!video) {
                      flash("No subtitles on this file");
                      return;
                    }
                    const tracks = captionTracks(video);
                    if (!tracks.length) {
                      flash("No subtitles on this file");
                      return;
                    }
                    const showing = tracks.some((track) => track.mode === "showing");
                    if (showing) {
                      for (const track of tracks) track.mode = "hidden";
                      flash("Subtitles off");
                      return;
                    }
                    for (const track of tracks) track.mode = "showing";
                    const offset = useCinevo.getState().prefs.subtitleOffset;
                    const cues = shiftCueTimes(video, offset, cueBase.current);
                    if (offset !== 0 && cues === 0) {
                      flash("Track on. Cue times are not exposed yet, so the offset cannot move them.");
                    } else if (offset !== 0) {
                      flash(`Subtitles on · ${offset > 0 ? "+" : ""}${offset}s`);
                    } else {
                      flash("Subtitles on");
                    }
                  }}
                >
                  <Subtitles size={18} />
                </button>
                <button
                  type="button"
                  className="px-2 font-ui text-xs"
                  onClick={() => {
                    const offset = useCinevo.getState().prefs.subtitleOffset;
                    const next = Math.max(-15, Math.min(15, offset + 0.5));
                    useCinevo.getState().patchPrefs({ subtitleOffset: next });
                    flash(`Subtitle offset ${next > 0 ? "+" : ""}${next}s`);
                  }}
                >
                  Sync +
                </button>
                <button
                  type="button"
                  className="px-2 font-ui text-xs"
                  onClick={() => useCinevo.getState().patchPrefs({ subtitleSize: Math.min(180, useCinevo.getState().prefs.subtitleSize + 10) })}
                >
                  Type
                </button>
                <button
                  type="button"
                  aria-pressed={infoOpen}
                  aria-label={infoOpen ? "Hide file info" : "File info"}
                  className="flex size-11 items-center justify-center"
                  onClick={() => setInfoOpen((open) => !open)}
                >
                  <Info size={18} />
                </button>
                <button
                  type="button"
                  aria-pressed={statsOpen}
                  aria-label={statsOpen ? "Hide nerd stats" : "Show nerd stats"}
                  className="flex size-11 items-center justify-center"
                  onClick={() => setStatsOpen((open) => !open)}
                >
                  <Activity size={18} />
                </button>
                <button
                  type="button"
                  aria-label="Download original"
                  className="flex size-11 items-center justify-center"
                  onClick={() => {
                    if (!file.startsWith("/api/stream")) {
                      flash("This file plays from the browser. Use the folder if you need the original.");
                      return;
                    }
                    const href = `${file}${file.includes("?") ? "&" : "?"}download=1`;
                    const link = document.createElement("a");
                    link.href = href;
                    link.download = `${title.title}.mp4`;
                    document.body.appendChild(link);
                    link.click();
                    link.remove();
                  }}
                >
                  <Download size={18} />
                </button>
                <button
                  type="button"
                  aria-pressed={more}
                  aria-label={more ? "Hide sound and tools" : "Sound and tools"}
                  className="flex size-11 items-center justify-center"
                  onClick={() => setMore((open) => !open)}
                >
                  <SlidersHorizontal size={18} />
                </button>
                <button
                  type="button"
                  aria-label="Minimise player"
                  className="flex size-11 items-center justify-center"
                  onClick={() => setDock("mini")}
                >
                  <ChevronDown size={18} />
                </button>
                <button
                  type="button"
                  aria-label="Fullscreen"
                  className="flex size-11 items-center justify-center"
                  onClick={() => {
                    const node = stageRef.current;
                    if (!node) return;
                    if (document.fullscreenElement) void document.exitFullscreen();
                    else void node.requestFullscreen();
                  }}
                >
                  <Expand size={18} />
                </button>
              </>
            ) : null}
            <button
              type="button"
              aria-pressed={onTv}
              aria-label={onTv ? "Playing on a TV" : "Cast"}
              className={`flex size-11 items-center justify-center ${onTv ? "text-cine-cyan" : ""}`}
              onClick={() => openCast({ titleId: title.id })}
            >
              <Cast size={18} />
            </button>
            <button type="button" className="flex size-8 items-center justify-center text-cine-cyan" aria-label="Close player" onClick={stopPlay}>
              <X size={16} />
            </button>
          </div>
        </div>
      </section>
      ) : null}
      </>
      ) : null}
    </div>
  );
}
