const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const cache = path.join(root, 'terraform/.terraform/phase6a-player-test');
const dependencies = path.join(cache, 'node_modules');
const { chromium } = require(path.join(dependencies, 'playwright-core'));
const fixtures = path.join(cache, 'fixtures');
const ffmpeg = path.join(dependencies, '@ffmpeg-installer/win32-x64/ffmpeg.exe');
const bundle = path.join(dependencies, 'hls.js/dist/hls.min.js');
for (const [name, source, encode] of [
  ['480', 'testsrc2=size=854x480:rate=30', ['-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '60', '-sc_threshold', '0', '-b:v', '1000k', '-minrate', '1000k', '-maxrate', '1000k', '-bufsize', '2000k', '-x264-params', 'nal-hrd=cbr']],
  ['720', 'testsrc2=size=1280x720:rate=30', ['-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '60', '-sc_threshold', '0', '-b:v', '2000k', '-minrate', '2000k', '-maxrate', '2000k', '-bufsize', '4000k', '-x264-params', 'nal-hrd=cbr']],
  ['audio', 'sine=frequency=440:sample_rate=48000', ['-vn', '-c:a', 'aac', '-b:a', '128k', '-ac', '2']],
]) {
  const dir = path.join(fixtures, name);
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(path.join(dir, 'seg-058.m4s'))) {
    execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', source, ...encode, '-t', '120', '-f', 'hls',
      '-hls_time', '2', '-hls_list_size', '0', '-hls_segment_type', 'fmp4', '-hls_fmp4_init_filename', 'init.mp4',
      '-hls_segment_filename', 'seg-%03d.m4s', 'index.m3u8'], { cwd: dir });
  }
  assert.ok(fs.existsSync(path.join(dir, 'init.mp4')));
}
const master = [
  '#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-INDEPENDENT-SEGMENTS',
  '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="stereo",NAME="Stereo",DEFAULT=YES,AUTOSELECT=YES,URI="audio/index.m3u8"',
  '#EXT-X-STREAM-INF:BANDWIDTH=1140000,AVERAGE-BANDWIDTH=1128000,RESOLUTION=854x480,CODECS="avc1.42c01f,mp4a.40.2",AUDIO="stereo"',
  '480/index.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=2150000,AVERAGE-BANDWIDTH=2128000,RESOLUTION=1280x720,CODECS="avc1.42c01f,mp4a.40.2",AUDIO="stereo"',
  '720/index.m3u8', '',
].join('\n');

const runs = new Map();
const head = state => state.freeze ?? Math.min(58, 10 + Math.floor((Date.now() - state.start) / 2000));
function mediaPlaylist(state) {
  const last = head(state);
  const first = last - 7;
  return ['#EXTM3U', '#EXT-X-VERSION:7', '#EXT-X-TARGETDURATION:2', '#EXT-X-INDEPENDENT-SEGMENTS',
    '#EXT-X-MEDIA-SEQUENCE:' + first, '#EXT-X-MAP:URI="init.mp4"',
    ...Array.from({ length: 8 }, (_, i) => '#EXTINF:2.000,\nseg-' + String(first + i).padStart(3, '0') + '.m4s'), '',
  ].join('\n');
}
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.m3u8': 'application/vnd.apple.mpegurl', '.m4s': 'video/iso.segment', '.mp4': 'video/mp4' };
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  function send(status, type, body = '') {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
  }
  if (['/', '/player.js', '/styles.css'].includes(url)) {
    const file = url === '/' ? 'index.html' : url.slice(1);
    return send(200, types[path.extname(file)], fs.readFileSync(path.join(root, 'player', file)));
  }
  const match = /^\/run\/([a-z-]+)\/(master\.m3u8|(480|720|audio)\/(index\.m3u8|init\.mp4|seg-\d{3}\.m4s))$/.exec(url);
  if (!match || !runs.has(match[1])) return send(404, 'text/plain');
  const [, name, location, track, file] = match;
  const state = runs.get(name);
  const request = { location, at: Date.now(), status: 200 };
  state.requests.push(request);
  if (location === 'master.m3u8') {
    if (state.masterFailure) return send(request.status = state.masterFailure, 'text/plain', 'synthetic failure');
    return send(200, types['.m3u8'], master);
  }
  if (file === 'index.m3u8') {
    if (state.playlistFailure) return send(request.status = state.playlistFailure, 'text/plain', 'synthetic denial');
    return send(200, types['.m3u8'], mediaPlaylist(state));
  }
  if (file.endsWith('.m4s') && state.segmentFailure) return send(request.status = 503, 'text/plain', 'synthetic segment outage');
  return send(200, types[path.extname(file)], fs.readFileSync(path.join(fixtures, track, file)));
});
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
  const browser = await chromium.launch({ executablePath: fs.existsSync(chrome) ? chrome : edge, headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'] });
  async function scenario(name, test) {
    const state = { start: Date.now(), requests: [] };
    runs.set(name, state);
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(30000);
    await page.route('https://cdn.jsdelivr.net/npm/hls.js@1.7.4/dist/hls.min.js', route => route.fulfill({ path: bundle, contentType: 'text/javascript' }));
    await page.goto(base);
    const attempt = () => page.locator('#attempts').textContent().then(Number);
    const waitForCount = count => page.waitForFunction(number => +document.querySelector('#attempts').textContent >= number, count);
    const load = async () => {
      await page.locator('#manifest').fill(base + '/run/' + name + '/master.m3u8');
      await page.getByRole('button', { name: 'Load stream' }).click();
    };
    const play = () => page.locator('video').evaluate(video => {
      video.play().catch(() => {});
    });
    const playing = (timeout = 30000) => page.waitForFunction(() => {
      const media = document.querySelector('video');
      return media.currentTime > 0 && media.videoHeight > 0 && !media.paused && media.readyState >= 3;
    }, null, { timeout });
    const recovered = (timeout = 30000) => page.waitForFunction(
      () => ['Recovered', 'Live'].includes(document.querySelector('#status').textContent), null, { timeout }
    );
    try {
      await test({ page, state, load, play, playing, attempt, waitForCount, recovered });
      assert.deepEqual(errors, []);
      console.log('PASS ' + name);
      return true;
    } catch (error) {
      console.log('FAIL ' + name + ': ' + error.message);
      console.log(await page.evaluate(() => {
        const video = document.querySelector('video');
        return { status: document.querySelector('#status').textContent, attempts: document.querySelector('#attempts').textContent,
          error: document.querySelector('#last-error').textContent, time: video.currentTime, paused: video.paused, height: video.videoHeight,
          bandwidth: document.querySelector('#bandwidth').textContent, buffer: document.querySelector('#buffer').textContent };
      }).catch(() => ({})));
      console.log('Last local requests: ' + JSON.stringify(state.requests.slice(-10)));
      return false;
    } finally {
      await context.close();
    }
  }
  try {
    const results = await Promise.all([
      scenario('manifest-outage', async ({ page, state, load, waitForCount, play, playing }) => {
        state.masterFailure = 503;
        await load();
        await page.waitForFunction(() => document.querySelector('#last-error').textContent.includes('HTTP 503'));
        state.masterFailure = 0;
        await waitForCount(1);
        await page.waitForFunction(() => document.querySelector('#quality').options.length === 3);
        await play();
        await playing();
      }),
      scenario('temporary-forbidden', async ({ page, state, load, play, playing, attempt, waitForCount, recovered }) => {
        await load(); await play(); await playing();
        state.playlistFailure = 403;
        const prior = await attempt();
        await page.waitForFunction(() => document.querySelector('#last-error').textContent.includes('HTTP 403'));
        await waitForCount(prior + 1);
        state.playlistFailure = 0;
        await playing(); await recovered();
      }),
      scenario('segment-interruption', async ({ page, state, load, play, playing, waitForCount, recovered }) => {
        await load(); await play(); await playing();
        const manual = await page.locator('#quality option').filter({ hasText: '480p' }).getAttribute('value');
        await page.selectOption('#quality', manual);
        await page.waitForFunction(() => document.querySelector('video').videoHeight === 480);
        state.segmentFailure = true;
        await page.waitForFunction(() => document.querySelector('#last-error').textContent.includes('frag'));
        await waitForCount(1);
        state.segmentFailure = false;
        await playing(); await recovered();
        assert.equal(await page.inputValue('#quality'), manual);
        await page.waitForFunction(() => document.querySelector('video').videoHeight === 480);
        assert.ok(state.requests.some(request => request.status === 503 && request.location.endsWith('.m4s')));
      }),
      scenario('frozen-sequence', async ({ page, state, load, play, playing, waitForCount, recovered }) => {
        await load(); await play(); await playing();
        state.freeze = head(state);
        await page.waitForFunction(() => document.querySelector('#last-error').textContent.includes('sequence stopped advancing'));
        assert.ok(Number(await page.locator('#rebuffers').textContent()) >= 1);
        await waitForCount(1);
        state.freeze = null;
        await playing(); await recovered();
      }),
      scenario('retry-exhaustion', async ({ page, state, load, play, playing, attempt }) => {
        state.masterFailure = 403;
        await load();
        await page.waitForFunction(() => document.querySelector('#status').dataset.state === 'error', null, { timeout: 370000 });
        const exhaustedAt = Date.now();
        const attempts = await attempt();
        const failures = state.requests.filter(item => item.location === 'master.m3u8');
        const timeToExhaustion = exhaustedAt - failures[0].at;
        assert.ok(timeToExhaustion >= 359900 && timeToExhaustion <= 365000, String(timeToExhaustion));
        assert.ok(attempts > 10);
        assert.equal(failures.length, attempts + 1);
        const gaps = failures.slice(1).map((item, i) => item.at - failures[i].at);
        gaps.forEach((gap, i) => {
          const delay = Math.min(1000 * 2 ** i, 30000);
          assert.ok(gap >= delay - 120 && gap <= delay + 2500, String(gap));
        });
        assert.ok(failures.at(-1).at - failures[0].at < 360000);
        await sleep(3500);
        assert.equal(state.requests.filter(item => item.location === 'master.m3u8').length, failures.length);
        const reconnectButton = page.getByRole('button', { name: 'Reconnect', exact: true });
        await reconnectButton.click();
        await page.waitForFunction(count => +document.querySelector('#attempts').textContent === count &&
          document.querySelector('#status').dataset.state === 'error', attempts + 1);
        await sleep(3500);
        assert.equal(state.requests.filter(item => item.location === 'master.m3u8').length, failures.length + 1);
        state.masterFailure = 0;
        state.start = Date.now();
        await reconnectButton.click();
        await page.waitForFunction(() => document.querySelector('#quality').options.length === 3);
        await play(); await playing();
        assert.equal(await attempt(), attempts + 2);
        console.log('  Six-minute exhaustion: ' + timeToExhaustion + ' ms, ' + attempts + ' automatic reconnects');
      }),
      scenario('adaptive-playback', async ({ page, load, play, playing, attempt }) => {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 50, downloadThroughput: 185000, uploadThroughput: -1 });
        await load(); await play(); await playing();
        assert.equal(await page.inputValue('#quality'), '-1');
        await page.waitForFunction(() => document.querySelector('video').videoHeight === 480);
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
        await page.waitForFunction(() => document.querySelector('video').videoHeight === 720, null, { timeout: 35000 });
        assert.equal(await page.inputValue('#quality'), '-1');
        const option = page.locator('#quality option').filter({ hasText: '480p' });
        await page.selectOption('#quality', await option.getAttribute('value'));
        await page.waitForFunction(() => document.querySelector('video').videoHeight === 480);
        await page.selectOption('#quality', '-1');
        await page.waitForFunction(() => document.querySelector('video').videoHeight === 720);
        assert.ok(await page.locator('video').evaluate(video => video.webkitAudioDecodedByteCount > 0));
        assert.equal(await attempt(), 0);
        for (const id of ['resolution', 'bandwidth', 'buffer', 'latency', 'last-segment']) {
          assert.notEqual(await page.locator('#' + id).textContent(), '—');
        }
      }),
      scenario('manual-reconnect-while-paused', async ({ page, load, play, playing, attempt }) => {
        await load(); await play(); await playing();
        await page.locator('video').evaluate(video => video.pause());
        await page.waitForFunction(() => document.querySelector('#status').textContent.includes('paused'));
        await page.getByRole('button', { name: 'Reconnect', exact: true }).click();
        await page.waitForFunction(() => document.querySelector('#status').textContent === 'Recovered');
        assert.ok(await page.locator('video').evaluate(video => video.paused));
        assert.equal(await attempt(), 1);
      }),
      scenario('prolonged-outage', async ({ page, state, load, play, playing, attempt, recovered }) => {
        await load(); await play(); await playing();
        await page.waitForFunction(() => document.querySelector('video').webkitAudioDecodedByteCount > 0);
        state.freeze = head(state);
        state.masterFailure = state.playlistFailure = 503;
        state.segmentFailure = true;
        const injectedAt = Date.now();
        await sleep(240000);
        const prior = await attempt();
        assert.ok(prior > 5);
        assert.equal(await page.locator('#status').getAttribute('data-state'), 'reconnecting');
        const decodedBefore = await page.locator('video').evaluate(video => video.webkitAudioDecodedByteCount);
        const restoredAt = Date.now();
        state.start = restoredAt - (state.freeze + 4 - 10) * 2000;
        state.freeze = null;
        state.masterFailure = state.playlistFailure = 0;
        state.segmentFailure = false;
        await playing(50000);
        await recovered(50000);
        await page.waitForFunction(count => document.querySelector('video').webkitAudioDecodedByteCount > count,
          decodedBefore, { timeout: 15000 });
        for (const track of [/^(480|720)\/seg-/, /^audio\/seg-/]) {
          assert.ok(state.requests.some(request => request.at >= restoredAt && request.status === 200 && track.test(request.location)));
        }
        assert.ok(restoredAt - injectedAt >= 240000);
        assert.equal(await page.inputValue('#quality'), '-1');
        console.log('  Prolonged outage: ' + (restoredAt - injectedAt) + ' ms interrupted, ' +
          (Date.now() - restoredAt) + ' ms to verified video and audio, ' + await attempt() + ' automatic reconnects');
      }),
    ]);
    if (!results.every(Boolean)) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}
run().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
