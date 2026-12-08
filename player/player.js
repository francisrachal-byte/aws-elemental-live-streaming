'use strict';

const video = document.querySelector('#video');
const form = document.querySelector('#source-form');
const manifest = document.querySelector('#manifest');
const quality = document.querySelector('#quality');
const qualityNote = document.querySelector('#quality-note');
const reconnect = document.querySelector('#reconnect');
const status = document.querySelector('#status');
const error = document.querySelector('#error');
const metrics = Object.fromEntries(
  ['resolution', 'bandwidth', 'buffer', 'latency', 'rebuffers', 'attempts', 'last-error', 'last-segment']
    .map(id => [id, document.getElementById(id)])
);
const Hls = window.Hls;
const RECOVERY_WINDOW = 6 * 60 * 1000;
const MAX_DELAY = 30000;
const STARTUP_LIMIT = 16000;
const STALL_LIMIT = 12000;
const HEALTHY_INTERVAL = 20000;
const EMPTY = '—';

let url = null;
let hls = null;
let mode = null;
let live = null;
let ready = false;
let wantsPlayback = false;
let played = false;
let buffering = false;
let preferredLevel = null;
let retryTimer = null;
let deadlineTimer = null;
let retryDeadline = null;
let manualAttempt = false;
let recovering = false;
let failed = false;
let autoplayBlocked = false;
let startedAt = 0;
let progressAt = 0;
let lastPosition = 0;
let healthySince = null;
let recoveredUntil = 0;
let playlist = null;
let playlistAdvanced = false;
let measured = false;
let lastSegmentAt = null;
let lastError = null;
let rebufferCount = 0;
let recoveryCount = 0;
let attemptsUsed = 0;

function setStatus(label, state) {
  if (status.textContent !== label) status.textContent = label;
  status.dataset.state = state;
}

function reportError(message) {
  lastError = message;
}

function bufferAhead() {
  for (let index = 0; index < video.buffered.length; index++) {
    if (video.buffered.start(index) <= video.currentTime && video.currentTime <= video.buffered.end(index)) {
      return video.buffered.end(index) - video.currentTime;
    }
  }
  return 0;
}

function updateMetrics(now) {
  metrics.resolution.textContent = video.videoWidth ? video.videoWidth + ' × ' + video.videoHeight : EMPTY;
  const estimate = hls?.bandwidthEstimate;
  metrics.bandwidth.textContent = measured && Number.isFinite(estimate) ? (estimate / 1e6).toFixed(2) + ' Mbps' : EMPTY;
  metrics.buffer.textContent = video.readyState ? bufferAhead().toFixed(1) + ' s' : EMPTY;
  let latency = live ? hls?.latency : null;
  if (mode === 'native' && video.duration === Infinity && video.seekable.length) {
    latency = video.seekable.end(video.seekable.length - 1) - video.currentTime;
  }
  metrics.latency.textContent = Number.isFinite(latency) && latency > 0 ? latency.toFixed(1) + ' s' : EMPTY;
  metrics.rebuffers.textContent = String(rebufferCount);
  metrics.attempts.textContent = String(recoveryCount);
  metrics['last-error'].textContent = lastError ?? EMPTY;
  metrics['last-segment'].textContent = lastSegmentAt === null ? EMPTY : Math.floor((now - lastSegmentAt) / 1000) + ' s ago';
}

function updateStatus(now) {
  if (!url || failed || retryTimer !== null) return;
  if (autoplayBlocked) return setStatus('Ready · press Play', 'ready');
  if (recovering) {
    const label = 'Reconnecting · attempt ' + recoveryCount;
    return setStatus(label, 'reconnecting');
  }
  if (now < recoveredUntil) return setStatus('Recovered', 'live');
  if (!ready) return setStatus('Loading', 'loading');
  if (buffering && wantsPlayback) return setStatus('Buffering', 'loading');
  if (live === true) return setStatus(video.paused ? 'Live · paused' : 'Live', 'live');
  if (live === false) return setStatus(video.ended ? 'Ended' : video.paused ? 'Paused' : 'On demand', 'ready');
  if (mode === 'native') return setStatus(video.paused ? 'Native HLS · paused' : 'Native HLS', 'ready');
  setStatus(wantsPlayback ? 'Buffering' : 'Ready · press Play', 'ready');
}

function disconnect() {
  const previous = hls;
  hls = null;
  mode = null;
  previous?.destroy();
  video.pause();
  video.removeAttribute('src');
  video.load();
  quality.disabled = true;
  qualityNote.hidden = true;
  live = null;
  ready = false;
  measured = false;
  playlist = null;
  playlistAdvanced = false;
}

function clearBudget() {
  clearTimeout(deadlineTimer);
  deadlineTimer = null;
  retryDeadline = null;
  attemptsUsed = 0;
}

function exhaustRecovery() {
  clearTimeout(retryTimer);
  retryTimer = null;
  failed = true;
  recovering = false;
  manualAttempt = false;
  disconnect();
  error.textContent = 'The automatic reconnect window expired. Use Reconnect to try again.';
  error.hidden = false;
  setStatus('Unrecoverable error', 'error');
  updateMetrics(performance.now());
}

function scheduleRecovery(reason) {
  if (!url || failed || retryTimer !== null) return;
  const now = performance.now();
  reportError(reason);
  healthySince = null;
  recoveredUntil = 0;
  manualAttempt = false;
  retryDeadline ??= now + RECOVERY_WINDOW;
  if (now >= retryDeadline) return exhaustRecovery();
  if (deadlineTimer === null) {
    deadlineTimer = setTimeout(() => {
      deadlineTimer = null;
      if (recovering && !manualAttempt) exhaustRecovery();
    }, retryDeadline - now);
  }
  disconnect();
  recovering = true;
  const delay = Math.min(1000 * 2 ** attemptsUsed, MAX_DELAY);
  if (now + delay >= retryDeadline) {
    setStatus('Reconnecting · waiting for deadline', 'reconnecting');
    return;
  }
  setStatus('Reconnecting · next attempt in ' + delay / 1000 + ' s', 'reconnecting');
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (performance.now() >= retryDeadline) return exhaustRecovery();
    attemptsUsed++;
    recoveryCount++;
    connect();
  }, delay);
  updateMetrics(performance.now());
}

function resumeIfRequested() {
  if (!wantsPlayback) return;
  const current = hls;
  const currentStart = startedAt;
  video.play().catch(reason => {
    if (current !== hls || currentStart !== startedAt || !mode || reason.name !== 'NotAllowedError') return;
    wantsPlayback = false;
    autoplayBlocked = true;
    reportError('Browser requires Play to resume');
    updateStatus(performance.now());
  });
}

function onPlaylist(level, details) {
  live = details.live;
  const now = performance.now();
  if (!live) {
    playlist = null;
  } else if (!playlist || playlist.level !== level) {
    playlist = { level, last: details.endSN, advancedAt: now, target: details.targetduration };
  } else if (details.endSN > playlist.last) {
    playlist.last = details.endSN;
    playlist.advancedAt = now;
    playlistAdvanced = true;
  }
}

function levelKey(level) {
  return [level.width, level.height, level.bitrate].join('/');
}

function loadPolicy(config, name, retryCount) {
  const defaults = config[name].default;
  const retry = settings => settings && retryCount ? { ...settings, maxNumRetry: retryCount } : null;
  return { default: { ...defaults, maxTimeToFirstByteMs: 7000, maxLoadTimeMs: 10000,
    timeoutRetry: retry(defaults.timeoutRetry), errorRetry: retry(defaults.errorRetry) } };
}

function connect() {
  startedAt = performance.now();
  progressAt = startedAt;
  lastPosition = 0;
  autoplayBlocked = false;
  if (Hls?.isSupported()) {
    mode = 'hls.js';
    const config = Hls.DefaultConfig;
    const player = new Hls({
      lowLatencyMode: false,
      autoStartLoad: false,
      manifestLoadPolicy: loadPolicy(config, 'manifestLoadPolicy', 0),
      playlistLoadPolicy: loadPolicy(config, 'playlistLoadPolicy', 1),
      fragLoadPolicy: loadPolicy(config, 'fragLoadPolicy', 1),
    });
    hls = player;
    player.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
      if (hls !== player) return;
      quality.replaceChildren(new Option('Auto', '-1'));
      data.levels.forEach((level, index) => {
        const label = level.height ? level.height + 'p' : 'Level ' + (index + 1);
        const rate = level.bitrate ? ' · ' + (level.bitrate / 1e6).toFixed(2) + ' Mbps' : '';
        quality.add(new Option(label + rate, String(index)));
      });
      const manual = data.levels.findIndex(level => levelKey(level) === preferredLevel);
      quality.value = String(manual);
      quality.disabled = data.levels.length < 2;
      if (manual >= 0) {
        player.startLevel = manual;
        player.loadLevel = manual;
      }
      ready = true;
      player.startLoad();
      resumeIfRequested();
    });
    player.on(Hls.Events.LEVEL_LOADED, (_, data) => {
      if (hls === player) onPlaylist(data.level, data.details);
    });
    player.on(Hls.Events.FRAG_LOADED, (_, data) => {
      if (hls !== player || typeof data.frag.sn !== 'number') return;
      measured = true;
      lastSegmentAt = performance.now();
    });
    player.on(Hls.Events.ERROR, (_, data) => {
      if (hls !== player || data.details === 'aborted') return;
      const http = data.response?.code ? ' (HTTP ' + data.response.code + ')' : '';
      const message = data.details + http;
      if (data.fatal) scheduleRecovery(message);
      else reportError(message);
    });
    player.loadSource(url);
    player.attachMedia(video);
  } else if (video.canPlayType('application/vnd.apple.mpegurl') || video.canPlayType('application/x-mpegURL')) {
    mode = 'native';
    qualityNote.textContent = 'Your browser selects quality automatically. Bandwidth and segment timing are unavailable.';
    qualityNote.hidden = false;
    video.src = url;
    resumeIfRequested();
  } else {
    failed = true;
    error.textContent = 'HLS playback is unavailable. Check that HLS.js loaded and your browser supports HLS.';
    error.hidden = false;
    setStatus('Unrecoverable error', 'error');
  }
  updateMetrics(startedAt);
  updateStatus(startedAt);
}

function restart() {
  clearTimeout(retryTimer);
  retryTimer = null;
  healthySince = null;
  recoveredUntil = 0;
  failed = false;
  error.hidden = true;
  disconnect();
  connect();
}

function reconnectManually() {
  if (!url) return;
  // Within the window this replaces a pending attempt. After expiry it is one explicit try.
  manualAttempt = retryDeadline === null || performance.now() >= retryDeadline;
  recovering = true;
  recoveryCount++;
  restart();
}

form.addEventListener('submit', event => {
  event.preventDefault();
  let source;
  try {
    source = new URL(manifest.value.trim());
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(source.hostname);
    if (source.username || source.password || (source.protocol !== 'https:' && !(loopback && source.protocol === 'http:'))) throw new Error();
  } catch {
    error.textContent = 'Enter an HTTPS manifest URL or an HTTP URL on this workstation.';
    error.hidden = false;
    return;
  }
  if (url === source.href) return reconnectManually();
  clearBudget();
  url = source.href;
  reconnect.disabled = false;
  wantsPlayback = false;
  played = false;
  buffering = false;
  recovering = false;
  manualAttempt = false;
  preferredLevel = null;
  lastError = null;
  lastSegmentAt = null;
  rebufferCount = 0;
  recoveryCount = 0;
  quality.replaceChildren(new Option('Auto', '-1'));
  restart();
});

reconnect.addEventListener('click', reconnectManually);

quality.addEventListener('change', () => {
  if (!hls) return;
  const level = Number(quality.value);
  preferredLevel = level === -1 ? null : levelKey(hls.levels[level]);
  if (level === -1) hls.loadLevel = -1;
  else hls.currentLevel = level;
});

video.addEventListener('play', () => {
  if (!mode) return;
  wantsPlayback = true;
  autoplayBlocked = false;
  progressAt = performance.now();
});
video.addEventListener('pause', () => {
  if (!mode || !video.paused || !video.readyState) return;
  wantsPlayback = false;
  buffering = false;
  healthySince = null;
});
video.addEventListener('waiting', () => {
  if (!mode || !wantsPlayback || video.seeking || video.paused || buffering) return;
  if (played) rebufferCount++;
  buffering = true;
  healthySince = null;
});
video.addEventListener('loadedmetadata', () => {
  if (mode === 'native') ready = true;
});
video.addEventListener('seeked', () => {
  lastPosition = video.currentTime;
  progressAt = performance.now();
});
video.addEventListener('ended', () => {
  wantsPlayback = false;
  buffering = false;
});
video.addEventListener('error', () => {
  if (mode && video.error) scheduleRecovery('Media error ' + video.error.code);
});

function monitor() {
  const now = performance.now();
  if (recovering && !manualAttempt && retryDeadline !== null && now >= retryDeadline) {
    exhaustRecovery();
    return;
  }
  if (mode && !failed && retryTimer === null) {
    const position = video.currentTime;
    const moving = !video.paused && !video.seeking && position > lastPosition + 0.05;
    lastPosition = position;
    if (moving) {
      progressAt = now;
      played = true;
      buffering = false;
    }
    // A live reconnect must see a fresh playlist as well as a moving playhead.
    const fresh = live !== true || (playlistAdvanced && playlist &&
      now - playlist.advancedAt < Math.max(4500, 2200 * (playlist.target || 4)));
    const healthy = moving && fresh;
    const pausedConnectionReady = ready && !wantsPlayback && !autoplayBlocked && (mode === 'native' || live !== null);
    if (recovering && (healthy || pausedConnectionReady)) {
      recovering = false;
      manualAttempt = false;
      recoveredUntil = now + 4000;
    }
    if (healthy) {
      healthySince ??= now;
      if (retryDeadline !== null && now - healthySince >= HEALTHY_INTERVAL) clearBudget();
    } else if (!fresh || now - progressAt > 2500) {
      healthySince = null;
    }
    const stalePlaylist = playlist && now - playlist.advancedAt > Math.max(STALL_LIMIT, 3000 * (playlist.target || 4) + 2000);
    if (!ready && now - startedAt > STARTUP_LIMIT) {
      scheduleRecovery('Manifest or media did not become ready');
    } else if (wantsPlayback && !video.ended && !video.seeking && !autoplayBlocked) {
      if (stalePlaylist) scheduleRecovery('Live media sequence stopped advancing');
      else if (!moving && now - progressAt > STALL_LIMIT) scheduleRecovery('Playback stalled');
    } else {
      progressAt = now;
    }
  }
  updateMetrics(now);
  updateStatus(now);
}

setInterval(monitor, 750);
monitor();
