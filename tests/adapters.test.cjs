const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
function load(file, additions = {}) {
  const context = vm.createContext({ console: { log() {}, warn() {}, error() {} }, URL, URLSearchParams, Buffer, atob, btoa,
    TextDecoder, TextEncoder, setTimeout, clearTimeout, module: { exports: {} },
    Widget: { http: { async get() { return { status: 200, statusCode: 200, data: '<html><body></body></html>' }; } }, storage: { get() { return null; } } }, ...additions });
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file, timeout: 2000 });
  return context;
}
function plain(value) { return JSON.parse(JSON.stringify(value)); }
function acceleratedTimers(scale) {
  const realStart = Date.now();
  let logicalNow = realStart;
  const now = () => Math.max(logicalNow, realStart + (Date.now() - realStart) * scale);
  return { setTimeout: (fn, ms) => {
    const due = now() + ms;
    return setTimeout(() => { logicalNow = Math.max(logicalNow, due); fn(); }, ms / scale);
  }, Date: class extends Date { static now() { return now(); } } };
}
const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1920x1080\n1080.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=1280x720\n720.m3u8\n';
const media = '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\nsegment.ts\n';

for (const file of ['123av-mini-library.js', 'girigirilove-mini-library.js', 'xxxfollow-mini-library 5.js']) {
  test(`${file}: object and JSON-string search contexts request the same page`, async () => {
    const c = load(file); const requests = [];
    c.Widget.http.get = async (url) => { requests.push(url); return { status: 200, data: '<html><body></body></html>' }; };
    c.Widget.http.post = async (url, body) => { requests.push(url + '|' + body); return { status: 200, data: '<html><body></body></html>' }; };
    const input = { query: 'A&B #tag', page: 2 };
    await c.search(input).catch(() => {}); const objectRequests = requests.splice(0);
    await c.search(JSON.stringify(input)).catch(() => {});
    assert.ok(objectRequests.length > 0); assert.deepEqual(requests, objectRequests);
  });
}

test('Jable home waits for one category; all remaining categories load lazily', async () => {
  const c = load('jable.media-library.js'); let calls = 0;
  c.loadPosterWall = async () => { calls++; return [{ id: 'fresh', title: 'Fresh', poster: 'https://img.test/fresh.jpg' }]; };
  const home = await c.getHome({});
  assert.equal(calls, 1); assert.equal(home.hero.length, 1);
  assert.ok(home.sections.filter(s => s.lazy).length > 20);
  const section = await c.getHomeSection({ sectionId: 'hot' });
  assert.equal(section.lazy, false); assert.equal(section.items.length, 1); assert.equal(calls, 2);
});
test('Jable refreshes a saved detail playback action even when it contains an old URL', async () => {
  const c = load('jable.media-library.js'); let calls = 0;
  c.getDetail = async () => { calls++; return { id: 'https://jable.tv/videos/a/', link: 'https://jable.tv/videos/a/', videoUrl: 'https://cdn.test/fresh.m3u8' }; };
  const result = await c.resolvePlayback({ itemId: 'https://jable.tv/videos/a/', versionId: 'https://jable.tv/videos/a/#hls', url: 'https://cdn.test/expired.m3u8' });
  assert.equal(result.url, 'https://cdn.test/fresh.m3u8'); assert.equal(calls, 1);
});
test('591AV fails an incomplete two-page batch and keeps its page available for retry', async () => {
  const c = load('591av-mini-library.js'); let calls = 0;
  c.fetchText = async () => { if (++calls === 1) throw new Error('temporary failure'); return '<html></html>'; };
  const result = await c.getCategory({ pageId: 'new', page: 1 });
  assert.ok(result.error); assert.equal(result.nextPage, 1); assert.equal(result.hasMore, true); assert.equal(result.items.length, 0);
});
test('591AV recovers the same batch without skipping source page one', async () => {
  const c = load('591av-mini-library.js'); const requests = [];
  c.fetchText = async (ctx, url) => { requests.push(url); return url; };
  c.parseCards = html => [{ id: new URL(html).searchParams.get('from') === '2' ? 'source-two' : 'source-one', title: 'Video' }];
  const first = await c.getCategory({ pageId: 'new', page: 1 });
  const retry = await c.getCategory({ pageId: 'new', page: 1 });
  assert.deepEqual(plain(retry.items), plain(first.items)); assert.equal(requests[0], requests[2]); assert.equal(requests[1], requests[3]);
  assert.deepEqual(plain(first.items.map(item => item.id)), ['source-one', 'source-two']);
});
test('591AV home does not wait for six category previews', async () => {
  const c = load('591av-mini-library.js'); let calls = 0;
  c.fetchText = async () => { calls++; return 'latest'; }; c.parseCards = () => [{ id: 'latest', poster: 'https://img.test/a.jpg' }];
  const home = await c.getHome({}); assert.equal(calls, 1); assert.equal(home.sections[0].lazy, true);
});

for (const file of ['madou8-domestic-mini-library.js']) {
  for (const requested of [1080, 0, 2160]) {
    test(`${file}: lower first line does not hide the later 1080P line (${requested})`, async () => {
      const c = load(file); const requestedURLs = [];
      c.fetchHlsText = async (ctx, url) => { requestedURLs.push(url); return media; };
      const result = await c.chooseStream({}, [{ url: 'https://cdn.test/720p/stream.m3u8' }, { url: 'https://cdn.test/1080p/stream.m3u8' }], requested, 'https://madou8.pw/detail');
      assert.equal(result.height, 1080); assert.equal(requestedURLs.length, 2);
    });
  }
  test(`${file}: master-discovered lower fallback still explores another line`, async () => {
    const c = load(file);
    c.fetchHlsText = async (ctx, url) => url.includes('master720') ? master.replace(/1920x1080/g, '1280x720').replace(/1080\.m3u8/g, '720.m3u8') : media;
    const result = await c.chooseStream({}, [{ url: 'https://cdn.test/master720.m3u8' }, { url: 'https://cdn.test/1080p/stream.m3u8' }], 1080, 'https://madou8.pw/detail');
    assert.equal(result.height, 1080);
  });
}
test('1808 network failure is labeled historical and cannot generate playable lines', async () => {
  const c = load('1808-mini-library.js'); c.Widget.http.get = async () => { throw new Error('offline'); };
  const home = await c.getHome({}); assert.ok(home.sections[0].error); assert.match(home.sections[0].title, /历史/); assert.match(home.hero[0].subtitle, /历史/);
  await assert.rejects(c.getDetail({ itemId: '/movies/new_slug.html' }), /offline/);
  await assert.rejects(c.resolvePlayback({ itemId: '/movies/new_slug.html' }), /offline/);
  assert.equal(c.syntheticPlaybackLines, undefined);
});
test('1808 defaults to the highest real source line and validates the current HLS', async () => {
  const c = load('1808-mini-library.js');
  c.fetchText = async (ctx, url) => url.includes('.m3u8') ? media : '<html>current</html>';
  c.parseDetailPage = () => ({ title: 'Film', poster: '', overview: '', actorText: '', related: [], referer: 'https://1808.online/movies/a.html', urls: [
    { title: '360P', url: 'https://cdn.test/360/a.m3u8' }, { title: '720P', url: 'https://cdn.test/720/a.m3u8' }] });
  const detail = await c.getDetail({ itemId: '/movies/a.html' }); assert.equal(detail.resourceGroups[0].versions[0].name, '720P');
  const result = await c.resolvePlayback({ itemId: '/movies/a.html' }); assert.equal(result.url, 'https://cdn.test/720/a.m3u8');
});
test('Giri excludes history links, bounds episode groups and preserves parent item IDs', async () => {
  const c = load('girigirilove-mini-library.js');
  const history = '<a href="/play/999-1-1/">2026</a>';
  assert.equal(c.parseDetail({}, history, 'film').episodes.length, 0);
  const html = '<h1>Series</h1><span class="slide-info-remarks">更新至1集</span><div class="anthology-list-box"><div><a x-effect="visible => show()" href="/play/123-1-1/">1</a></div></div>' + history;
  c.fetchText = async () => html;
  const result = await c.getDetail({ itemId: 'series' }); assert.equal(result.type, 'series'); assert.equal(result.seasons[0].episodes.length, 1);
  const action = result.seasons[0].episodes[0].action;
  assert.equal(c.decodePayload(action.itemId).id, 'series'); assert.equal(c.decodePayload(action.episodeId).id, 'play/123-1-1');
  c.fetchText = async () => '<h1>Film</h1><div class="anthology-list-box"><a href="/play/456-1-1/">正片</a></div>';
  const film = await c.getDetail({ itemId: 'film' }); assert.equal(film.type, 'movie'); assert.equal(film.seasons.length, 0); assert.equal(film.resourceGroups.length, 1);
});
test('Giri parses quoted > in card attributes and never caches HTTP errors', async () => {
  const c = load('girigirilove-mini-library.js');
  const html = '<a x-effect="visible => show()" class="public-list-exp" href="/video/123/" title="Good"><img src="https://img.test/a.jpg"></a>';
  assert.equal(c.parseCards({}, html).length, 1);
  c.Widget.http.get = async () => ({ status: 503, data: '<html><title>Service Unavailable</title></html>' });
  await assert.rejects(c.fetchText({}, 'https://girigirilove.com/video/123/'), /503/);
  c.Widget.http.get = async () => ({ status: 200, data: html });
  assert.equal(await c.fetchText({}, 'https://girigirilove.com/video/123/'), html);
});
for (const file of ['novipnoad-mini-library.js']) {
  test(`${file}: a hung resolver has one overall deadline`, async () => {
    const c = load(file, { setTimeout: (fn) => setTimeout(fn, 15) });
    c.resolvePlaybackWithinBudget = async () => new Promise(() => {});
    const start = Date.now(); await assert.rejects(c.resolvePlayback({}), /total-deadline/); assert.ok(Date.now() - start < 500);
  });
}
test('XXXFollow refreshes a saved payload instead of trusting its expired cached URL', async () => {
  const c = load('xxxfollow-mini-library 5.js');
  const old = c.makePlaybackPayload('fresh', 'https://cdn.test/old.mp4', '', 'Saved');
  c.findById = () => ({ id: 'fresh', videoUrl: 'https://cdn.test/new.mp4', title: 'New' });
  const result = await c.resolvePlayback({ itemId: old, url: 'https://cdn.test/old.mp4' }); assert.equal(result.url, 'https://cdn.test/new.mp4');
});
test('4KVM retains the historical version ID without claiming every captured stream is 1080P', async () => {
  const c = load('4kvm-dreamby-mini-library.js');
  assert.equal(c.kvmVersions('1')[0].id, 'public-1080'); assert.match(c.kvmVersions('1')[0].name, /自动/);
  c.Widget.browser = { async fetch() { return { mediaSources: [{ url: 'https://cdn.test/360.mp4' }] }; } };
  assert.equal((await c.resolvePlayback({ itemId: '1' })).url, 'https://cdn.test/360.mp4');
  c.Widget.browser.fetch = async () => ({ mediaSources: [{ url: 'https://cdn.test/ads/1080.mp4' }, { url: 'https://cdn.test/main/360.mp4' }] });
  assert.equal((await c.resolvePlayback({ itemId: '1' })).url, 'https://cdn.test/main/360.mp4');
});
test('Pornhub sorts by actual quality and marks only the highest as default', () => {
  const c = load('pornhub.media-library.js');
  const result = c.sortMediaSources([{ id: '360', quality: 360, default: true }, { id: '1080', quality: 1080, default: false }]);
  assert.deepEqual(plain(result.map(x => x.quality)), [1080, 360]); assert.equal(result.filter(x => x.default).length, 1);
});
test('Manko keeps successful navigation cards when one category fails', async () => {
  const c = load('manko-fun-mini-library.js'); let active = 0, max = 0;
  c.primaryNavCard = async definition => { active++; max = Math.max(max, active); await Promise.resolve(); active--; if (definition[0] === 'new') throw new Error('offline'); return { id: definition[0], poster: 'https://img.test/a.jpg' }; };
  const section = await c.getHomeSection({ sectionId: 'primary-nav' }); assert.ok(section.items.length > 0); assert.ok(max <= 2);
});
test('ASMRLIB retains direct media compatibility without requiring a browser', async () => {
  const c = load('asmrlib-mini-library.js');
  assert.equal((await c.resolvePlayback({ url: 'https://cdn.test/legacy.mp4' })).url, 'https://cdn.test/legacy.mp4');
});
test('Jable Forward adds sorting and page parameters once', async () => {
  const c = load('jable.js'); let captured;
  c.Widget.http.get = async url => { captured = new URL(url); throw new Error('fixture stop'); };
  await assert.rejects(c.search({ keyword: 'A&B #tag', sort_by: 'video_viewed', from: 2 }), /fixture stop/);
  assert.deepEqual(captured.searchParams.getAll('sort_by'), ['video_viewed']); assert.deepEqual(captured.searchParams.getAll('from'), ['2']);
  assert.equal(captured.searchParams.get('q'), 'A&B #tag');
});

for (const keyword of ['中文 空格', 'A&B #tag', 'C++ 100%', '"quoted"']) {
  test(`Forward search retains special characters: ${keyword}`, async () => {
    const c91 = load('91porny_int.js'); let url91;
    vm.runInContext('widgetAPI.getHtml = async function(url) { globalThis.capturedSearchURL = url; throw new Error("stop"); }', c91);
    await c91.search({ keyword, page: 2 }); url91 = new URL(c91.capturedSearchURL);
    assert.equal(url91.searchParams.get('keywords'), keyword); assert.equal(url91.searchParams.get('page'), '2'); assert.equal(url91.hash, '');
    const cPH = load('pornhub_int.js'); let urlPH;
    cPH.Widget.http.get = async url => { urlPH = new URL(url); throw new Error('stop'); };
    await assert.rejects(cPH.getSearchResults({ search_query: keyword, page: 2 }), /stop/);
    assert.equal(urlPH.searchParams.get('search'), keyword.trim().toLowerCase().replace(/[\s\-]+/g, ' '));
    assert.equal(urlPH.searchParams.get('page'), '2'); assert.equal(urlPH.hash, '');
  });
}

test('Giri selected episode keeps its version and resolves its own play page', async () => {
  const c = load('girigirilove-mini-library.js');
  const parent = c.encodePayload({id:'GV123'}); const selected = c.encodePayload({id:'play/123-1-2',episodeTitle:'第2集'});
  const groups = await c.getResourceVersions({itemId:parent, episodeId:selected});
  assert.equal(groups[0].versions.length, 1); assert.equal(c.decodePayload(groups[0].versions[0].id).id,'play/123-1-2');
  const pages = []; c.resolvePlayPage = async (ctx,id) => {pages.push(id);return {url:'https://cdn.test/episode2.m3u8'};};
  const result = await c.resolvePlayback({itemId:parent, episodeId:selected,versionId:groups[0].versions[0].id});
  assert.equal(result.url,'https://cdn.test/episode2.m3u8'); assert.deepEqual(pages,['play/123-1-2']);
});

for (const mode of ['expired', 'rejected']) {
  test(`MissAV Forward refreshes a ${mode} URL and can recover after failure`, async () => {
    const c = load('MissAV 3.0.js'); const requests = [];
    c.Widget.html = { load: () => selector => ({length: selector === '#videodetails' ? 1 : 0,attr: () => 'https://missav.ai/cn/ABP-123'}) };
    c.extractVideoUrlFromHtml = () => 'https://cdn.test/new.m3u8';
    vm.runInContext(`VIDEO_URL_CACHE['ABP-123'] = {url:'https://cdn.test/old.m3u8',timestamp:Date.now()-${mode === 'expired' ? 61000 : 1000},referer:'https://missav.ai/cn/ABP-123'}`,c);
    c.Widget.http.get = async url => {requests.push(url);return url.includes('old.m3u8') ? {statusCode:403,data:''} : {statusCode:200,data:'<html>detail</html>'};};
    const result = await c.loadResource({code:'ABP-123'});
    assert.equal(result[0].url,'https://cdn.test/new.m3u8'); assert.ok(requests.some(url => url.includes('/cn/search/')));
    assert.equal(requests.some(url => url.includes('old.m3u8')),mode === 'rejected');
    c.Widget.http.get = async () => {throw new Error('temporary');};
    assert.equal((await c.loadResource({code:'ABP-123'})).length,0);
    c.Widget.http.get = async () => ({statusCode:200,data:'<html>detail</html>'});
    assert.equal((await c.loadResource({code:'ABP-123'}))[0].url,'https://cdn.test/new.m3u8');
  });
}

test('Novip playback awaits native browser media and caps both HTTP and browser stages', async () => {
  const c = load('novipnoad-mini-library.js'); const calls=[];
  c.parsePlayInfo = () => ({vid:'video123',pkey:'key'}); c.parseEpisodes = () => [];
  c.Widget.http.get = async (url,options) => {calls.push(options);return {status:200,data:'<html>detail</html>'};};
  c.Widget.browser = {async fetch(url,options){calls.push(options);return {mediaSources:['https://cdn.test/final.m3u8']};}};
  const result = await c.resolvePlayback({itemId:'/movie/123.html'});
  assert.equal(result.url,'https://cdn.test/final.m3u8'); assert.equal(calls.length,2);
  assert.ok(calls[0].timeout <= 6 && calls[1].timeout <= 12);
});

test('Context normalization keeps user parameter precedence and distinct content/episode IDs', async () => {
  const c = load('girigirilove-mini-library.js'); const requests=[];
  c.Widget.http.get = async url => {requests.push(url);return {status:200,data:'<html></html>'};};
  await c.getCategory(JSON.stringify({pageId:'latest',parameters:JSON.stringify({page:2}),params:{baseURL:'https://custom.test'},config:{baseURL:'https://ignored.test'}}));
  assert.ok(requests.length > 0); assert.ok(requests.every(url=>url.startsWith('https://custom.test/')));
  const parent=c.encodePayload({id:'GV123'}); const episode=c.encodePayload({id:'play/123-1-2'});
  c.resolvePlayPage = async (ctx,id) => ({url:'https://cdn.test/'+id.split('-').pop()+'.m3u8'});
  assert.equal((await c.resolvePlayback(JSON.stringify({itemId:parent,episodeId:episode}))).url,'https://cdn.test/2.m3u8');
});

test('XVideos attaches the configured session token without printing it', async () => {
  const logs=[]; const token='fixture-session-secret';
  const c=load('xvideos_int.js',{console:{log:(...args)=>logs.push(args.join(' ')),error:(...args)=>logs.push(args.join(' '))},setTimeout:()=>0});
  c.Widget.storage.getItem=async()=>token;
  const options=await vm.runInContext('widgetAPI.getDefaultOptions()',c);
  assert.equal(options.headers.Cookie,'session_token='+token); assert.ok(logs.every(line=>!line.includes(token)));
});

// These entrypoints restore the online snapshot before the 2026-10-03 task.
// Preserve the original hashes. Reverse only the explicitly allowed metadata edits before comparing.
const restoration = JSON.parse(fs.readFileSync(path.join(root, 'tools/library-restoration.json'), 'utf8'));
assert.equal(restoration.cutoff, '2026-10-03T00:00:00+08:00');
assert.match(restoration.baselineCommit, /^[0-9a-f]{40}$/);
const restoredIds = {
  'missav-mini-library.js': 'missav-mini-library',
  'madou8-mini-library 5.js': 'madou8-mini-library',
  'missav-mini-library-CloudFlare.js': 'missav-mini-library',
};
assert.deepEqual(Object.keys(restoration.files).sort(), Object.keys(restoredIds).sort());
const metadataVersions = {
  'madou8-mini-library 5.js': '1.1.3',
};
for (const [file, original] of Object.entries(restoration.files)) {
  const version = metadataVersions[file] || original.version;
  test(file + ': restored code matches the original snapshot except for release metadata', () => {
    let source = fs.readFileSync(path.join(root, file), 'utf8');
    if (metadataVersions[file]) {
      const name = load(file).getManifest().name;
      assert.ok(name.endsWith('-Alan'));
      for (const field of ['name', 'title']) {
        source = source.replaceAll(field + ": '" + name + "'", field + ": '" + name.slice(0, -5) + "'");
      }
      source = source.replace("version: '" + version + "'", "version: '" + original.version + "'");
    }
    assert.equal(crypto.createHash('sha256').update(source).digest('hex'), original.sha256);
  });
  test(file + ': restored public entrypoints retain the pre-task contract', () => {
    const c = load(file);
    const manifest = c.getManifest();
    assert.equal(manifest.id, restoredIds[file]);
    assert.equal(manifest.version, version);
    assert.ok(manifest.name && manifest.title);
    assert.equal(manifest.aggregation.search, true);
    for (const entry of ['getHome', 'getHomeSection', 'getCategory', 'getDetail', 'getResourceVersions', 'resolvePlayback', 'search']) {
      assert.equal(typeof c[entry], 'function', entry);
    }
  });
}
test('MissAV pre-task entrypoints preserve their distinct implementations and working alias', () => {
  const canonical = fs.readFileSync(path.join(root, 'missav-mini-library.js'));
  const cloudflare = fs.readFileSync(path.join(root, 'missav-mini-library-CloudFlare.js'));
  const working = fs.readFileSync(path.join(root, 'missav-mini-library-download-working.js'));
  assert.notDeepEqual(canonical, cloudflare);
  assert.notDeepEqual(canonical, working);
  assert.deepEqual(fs.readFileSync(path.join(root, 'missav-mini-library-download-working 6.js')), working);
});
test('MissAV pre-task snapshot retains direct HLS playback and its detail identifier', async () => {
  const c = load('missav-mini-library.js'); let requests = 0;
  c.Widget.http.get = async () => { requests++; throw new Error('direct playback should not fetch detail'); };
  const itemId = c.makeItemId('https://missav.ws/cn/sample', 'Sample', '');
  assert.equal(c.detailUrlFromContext({ itemId }), 'https://missav.ws/cn/sample');
  const playback = await c.resolvePlayback({ itemId, url: 'https://cdn.test/original.m3u8' });
  assert.equal(playback.url, 'https://cdn.test/original.m3u8');
  assert.equal(playback.container, 'm3u8'); assert.equal(requests, 0);
});
function stubAsmrLineChoice(c) {
  const calls = [];
  c.Widget.http.get = async url => {
    calls.push(url);
    const line = url.split('/').pop();
    return {status:200,data:'ok',headers:{'Set-Cookie':[
      'playerServer=site-issued-' + line + '; Path=/; HttpOnly',
      'laravel_session=do-not-forward; Path=/'
    ]}};
  };
  return calls;
}
test('ASMRLIB exposes AB by default and BI as a selectable backup, retaining old IDs', async () => {
  const c = load('asmrlib-mini-library.js');
  const post = 'becd2651e7d56ca656d27766d036dcee';
  c.Widget.http.get = async () => ({ data: '<h1>Sample</h1><div id="players"><button data-url="https://bysetayico.com/e/sample">BI</button><button data-url="https://abyssplayer.com/sample">AB</button></div><div id="downloads"></div>' });
  const detail = await c.getDetail({ itemId: 'asmrlib://post/' + post });
  const groups = await c.getResourceVersions({ itemId: 'asmrlib://post/' + post });
  assert.deepEqual(plain(groups), plain(detail.resourceGroups));
  const versions = groups[0].versions;
  assert.equal(versions.length, 2);
  assert.equal(versions[0].name, 'AB 线路'); assert.equal(versions[1].name, 'BI 线路');
  assert.equal(c.asmrVersionPlayerURL(versions[0].action), 'https://abyssplayer.com/sample');
  assert.equal(versions[0].default, true);
  assert.equal(c.asmrVersionPlayerURL({versionId: 'asmrlib-line://BI/' + encodeURIComponent('https://bysetayico.com/e/sample')}), 'https://bysetayico.com/e/sample');
  assert.equal(versions[1].default, false);
  assert.equal(c.asmrVersionPlayerURL({versionId:'asmrlib-page://post/' + post}), 'https://asmrlib.com/posts/' + post);
  assert.equal(c.getManifest().version, '1.2.7');
  assert.equal(restoration.supersededFiles['asmrlib-mini-library.js'].replacementVersion, '1.2.7');
});

test('ASMRLIB reads capturedRequests and preserves the actual media request headers', async () => {
  const c = load('asmrlib-mini-library.js'); const calls = []; const post = 'becd2651e7d56ca656d27766d036dcee';
  const choices = stubAsmrLineChoice(c);
  c.Widget.browser = { async fetch(url, options) { calls.push({url, options}); return {
    capturedRequests: [{url: 'https://cdn.test/master.m3u8', requestHeaders: {referer: 'https://abyssplayer.com/', 'user-agent': 'DeviceUA'}}]
  }; } };
  const result = await c.resolvePlayback(JSON.stringify({itemId: 'asmrlib://post/' + post, versionId: 'asmrlib-line://AB/' + encodeURIComponent('https://abyssplayer.com/sample')}));
  assert.equal(result.url, 'https://cdn.test/master.m3u8'); assert.equal(result.headers.Referer, 'https://abyssplayer.com/');
  assert.equal(result.headers['User-Agent'], 'DeviceUA'); assert.equal(result.headers.Origin, undefined);
  assert.equal(calls.length, 1); assert.equal(calls[0].url, 'https://asmrlib.com/posts/' + post);
  assert.equal(calls[0].options.visible, true); assert.equal(calls[0].options.waitForMediaSource, true);
  assert.deepEqual(choices,['https://asmrlib.com/server/choose/abyss']);
  assert.equal(calls[0].options.headers.Cookie,'playerServer=site-issued-abyss');
  assert.equal(result.headers.Cookie,undefined);
});
test('ASMRLIB nested JSON capture supports page-version-only playback', async () => {
  const c = load('asmrlib-mini-library.js'); const post = 'becd2651e7d56ca656d27766d036dcee';
  const choices = stubAsmrLineChoice(c);
  c.Widget.browser = {async fetch(){return JSON.stringify({data:{result:{mediaSources:['https://cdn.test/current.mp4']}}});}};
  const result = await c.resolvePlayback({versionId:'asmrlib-page://post/' + post});
  assert.equal(result.url,'https://cdn.test/current.mp4'); assert.deepEqual(plain(result.headers),{});
  assert.deepEqual(choices,['https://asmrlib.com/server/choose/abyss']);
});
test('ASMRLIB opens one visible capture directly even when hidden loading would hang', async () => {
  const c = load('asmrlib-mini-library.js',acceleratedTimers(1000)); const calls = [];
  stubAsmrLineChoice(c);
  c.Widget.browser = {fetch(url,options){calls.push(options);return options.visible ? Promise.resolve({mediaSources:['https://cdn.test/current.mp4']}) : new Promise(()=>{});}};
  const result = await c.resolvePlayback({itemId:'asmrlib://post/becd2651e7d56ca656d27766d036dcee'});
  assert.equal(result.url,'https://cdn.test/current.mp4');
  assert.equal(calls.length,1); assert.equal(calls[0].visible,true); assert.equal(calls[0].waitForMediaSource,true);
});
test('ASMRLIB rejects blobs and does not scrape ad media from arbitrary HTML', async () => {
  const c=load('asmrlib-mini-library.js'); let calls=0;
  stubAsmrLineChoice(c);
  c.Widget.browser={async fetch(){calls++;return {mediaSources:['blob:https://player.test/123'],html:'<script>var ad="https://cdn.test/advert.mp4"</script>'};}};
  await assert.rejects(c.resolvePlayback({itemId:'asmrlib://post/becd2651e7d56ca656d27766d036dcee'}),/stage=blob-only/); assert.equal(calls,1);
});
test('ASMRLIB hanging host is bounded and never starts an overlapping fallback', async () => {
  const c=load('asmrlib-mini-library.js',acceleratedTimers(1000));let calls=0;
  stubAsmrLineChoice(c);
  c.Widget.browser={fetch(){calls++;return new Promise(()=>{});}};
  await assert.rejects(c.resolvePlayback({itemId:'asmrlib://post/becd2651e7d56ca656d27766d036dcee'}),/stage=visible-capture/);assert.equal(calls,1);
});
test('ASMRLIB hidden preference fails explicitly and a later attempt can succeed', async () => {
  const c=load('asmrlib-mini-library.js');let available=false;const calls=[];
  stubAsmrLineChoice(c);
  c.Widget.browser={async fetch(url,options){calls.push(options);return available?{mediaSources:['https://cdn.test/retry.mp4']}:{html:'点击播放按钮以验证你是真人'};}};
  const input={itemId:'asmrlib://post/becd2651e7d56ca656d27766d036dcee',params:{browserVisible:false}};
  await assert.rejects(c.resolvePlayback(input),/stage=verification-required/);assert.equal(calls.length,1);available=true;
  assert.equal((await c.resolvePlayback(input)).url,'https://cdn.test/retry.mp4');assert.ok(calls.every(x=>x.visible===false));
});
test('ASMRLIB BI selection preserves the original page and never starts another browser', async () => {
  const c=load('asmrlib-mini-library.js'); const choices=stubAsmrLineChoice(c); const calls=[];
  c.Widget.browser={async fetch(url,options){calls.push({url,options});return {mediaSources:['https://cdn.test/bi.mp4']};}};
  await c.resolvePlayback({itemId:'asmrlib://post/becd2651e7d56ca656d27766d036dcee',versionId:'asmrlib-line://BI/'+encodeURIComponent('https://bysetayico.com/e/sample')});
  assert.deepEqual(choices,['https://asmrlib.com/server/choose/byse']); assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://asmrlib.com/posts/becd2651e7d56ca656d27766d036dcee');
  assert.equal(calls[0].options.headers.Cookie,'playerServer=site-issued-byse');
});
test('ASMRLIB missing preference cookie fails before opening a misleading default player, then retries', async () => {
  const c=load('asmrlib-mini-library.js'); let calls=0;
  c.Widget.http.get=async()=>({status:200,data:'ok',headers:{}});
  c.Widget.browser={async fetch(){calls++;return {mediaSources:['https://cdn.test/ab.mp4']};}};
  const input={itemId:'asmrlib://post/becd2651e7d56ca656d27766d036dcee'};
  await assert.rejects(c.resolvePlayback(input),/stage=line-selection-cookie/); assert.equal(calls,0);
  stubAsmrLineChoice(c); assert.equal((await c.resolvePlayback(input)).url,'https://cdn.test/ab.mp4'); assert.equal(calls,1);
});
test('ASMRLIB preference request has its own deadline without starting a hidden browser', async () => {
  const c=load('asmrlib-mini-library.js',acceleratedTimers(1000));let calls=0;
  c.Widget.http.get=()=>new Promise(()=>{}); c.Widget.browser={fetch(){calls++;return {};}};
  await assert.rejects(c.resolvePlayback({itemId:'asmrlib://post/becd2651e7d56ca656d27766d036dcee'}),/stage=line-selection/);assert.equal(calls,0);
});
test('ASMRLIB reports source encoding queue separately from media-capture failure', async () => {
  const c=load('asmrlib-mini-library.js');stubAsmrLineChoice(c);
  c.Widget.browser={async fetch(){return {html:'Processing is still in progress. Waiting for available encoder'};}};
  await assert.rejects(c.resolvePlayback({itemId:'asmrlib://post/becd2651e7d56ca656d27766d036dcee'}),/stage=source-processing/);
});
test('KBJ object search retains the configured domain and page', async () => {
  const c = load('kbjfan-mini-library.js'); const requests = [];
  c.Widget.http.get = async url => { requests.push(url); return { data: '<html></html>' }; };
  const result = await c.search({ query: 'A&B #tag', page: 2, params: { baseURL: 'https://kbj.test' } });
  assert.deepEqual(requests, ['https://kbj.test/?s=A%26B%20%23tag&paged=2']);
  assert.equal(result.pageType, 'search'); assert.equal(result.page, 2);
});
test('KBJ JSON search and categories preserve page, special characters and site settings', async () => {
  const c = load('kbjfan-mini-library.js');
  const manifest = c.getManifest();
  assert.equal(manifest.version, restoration.supersededFiles['kbjfan-mini-library.js'].replacementVersion);
  assert.equal(manifest.id, 'kbjfan-mini-library');
  const requests = [];
  c.Widget.http.get = async url => {
    requests.push(url);
    return { text: async () => '<a rel="next" href="?paged=3">next</a>' };
  };
  const input = { keyword: 'A&B #tag', params: JSON.stringify({baseURL: 'https://kbj.test'}), pagination: {page: 2} };
  const r = await c.search(JSON.stringify(input));
  assert.equal(r.page, 2);
  assert.equal(r.hasMore, true);
  const category = await c.getCategory(JSON.stringify({...input, pageId: 'nude'}));
  assert.equal(category.id, 'nude');
  assert.deepEqual(requests, ['https://kbj.test/?s=A%26B%20%23tag&paged=2', 'https://kbj.test/koreanbjnude/page/2/']);
  c.Widget.http.get = async () => ({status: 503, data: '<html/>'});
  await assert.rejects(c.search(input), /HTTP 503/);
});
test('KBJ object and JSON input produce identical direct playback descriptions', async () => {
  const c = load('kbjfan-mini-library.js');
  const input = { itemId: 'https://kbj.test/item/', url: 'https://cdn.test/sample.mp4' };
  const expected = await c.resolvePlayback(input);
  assert.equal(expected.url, input.url);
  assert.deepEqual(plain(await c.resolvePlayback(JSON.stringify(input))), plain(expected));
  assert.deepEqual(plain(await c.resolvePlayback({action: input})), plain(expected));
});

function taoluPage(id, source) {
  return '<script>const video_id = "99"; const source = "https://cdn.test/other.mp4";</script>' +
    '<video data-src="https://cdn.test/snapshots/42.mp4"></video>' +
    '<script>const video_id = "' + id + '"; const source = ' + JSON.stringify(source).replaceAll('/', '\\/') + ';</script>';
}
test('Taolu matches the current player, decodes JSON HLS URLs and refreshes at each play', async () => {
  const c = load('taolusm-mini-library.js');
  const m = c.getManifest();
  assert.equal(m.name, '套路SM-Alan');
  assert.equal(m.version, restoration.supersededFiles['taolusm-mini-library.js'].replacementVersion);
  let requests = 0;
  c.Widget.http.get = async url => {
    assert.ok(!url.includes('/download/'));
    if (url.includes('.m3u8')) return { data: media };
    assert.equal(url, 'https://taolusm.com/v/42');
    return { text: async () => taoluPage('42', 'https://cdn.test/media.m3u8?round=' + (++requests)) };
  };
  const detail = await c.getDetail('{"itemId":"42"}');
  const groups = await c.getResourceVersions({ versionId: 'download-42' });
  assert.deepEqual(plain(groups), plain(detail.resourceGroups));
  const version = groups[0].versions[0];
  assert.equal(version.id, 'source-42');
  assert.equal(version.default, true);
  assert.equal(version.url, undefined);
  for (const ctx of [JSON.stringify(version.action), { action: version.action }, { url: 'https://taolusm.com/download/42' }]) {
    const play = await c.resolvePlayback(ctx);
    assert.equal(play.url, 'https://cdn.test/media.m3u8?round=' + requests);
    assert.equal(play.streamKind, 'hls');
    assert.equal(play.headers.Referer, 'https://taolusm.com/');
  }
  assert.equal(requests, 5);
});
test('Taolu identifies preview MP4 and never silently downgrades full versions', async () => {
  const c = load('taolusm-mini-library.js');
  c.Widget.http.get = async () => ({ data: taoluPage(42, 'https://cdn.test/preview_mp4/sample.mp4') });
  const version = (await c.getResourceVersions({ itemId: '42' }))[0].versions[0];
  assert.match(version.name, /预览/);
  assert.equal((await c.resolvePlayback(version.action)).container, 'mp4');
  for (const ctx of [{id: 'download-42'}, {versionId: 'source-42'}, {url: '/download/42'}]) {
    await assert.rejects(c.resolvePlayback(ctx), /仅提供预览/);
  }
});
test('Taolu rejects thumbnails, unrelated players, login redirects and invalid HLS', async () => {
  const c = load('taolusm-mini-library.js');
  for (const data of [taoluPage(99, 'https://cdn.test/video.mp4'), taoluPage(42, 'https://cdn.test/snapshots/42.mp4')]) {
    c.Widget.http.get = async () => ({ data });
    await assert.rejects(c.resolvePlayback({itemId: '42'}), /未提供媒体地址/);
  }
  c.Widget.http.get = async () => ({ finalURL: 'https://taolusm.com/login', data: 'sign in' });
  await assert.rejects(c.resolvePlayback({itemId: '42'}), /登录/);
  c.Widget.http.get = async url => ({ data: url.endsWith('.m3u8') ? '<html/>' : taoluPage(42, 'https://cdn.test/video.m3u8') });
  await assert.rejects(c.resolvePlayback({itemId: '42'}), /有效 HLS/);
});

test('Taolu skips non-paginated repeats and accepts paginated sections with early host timers', async () => {
  const c = load('taolusm-mini-library.js', { setTimeout(fn) { fn(); return 0; } });
  const urls = [];
  c.Widget.http.get = async url => { urls.push(url); return { data: '<a href="/v/42" title="test"></a><a href="?page=3">3</a>' }; };
  for (const pageId of ['free', 'latest']) {
    const result = await c.getCategory({ pageId, page: 2 });
    assert.equal(result.items.length, 0);
    assert.equal(result.hasMore, false);
  }
  const later = await c.getCategory(JSON.stringify({ pageId: 'zhibo', pagination: { page: 2 } }));
  assert.deepEqual(urls, ['https://taolusm.com/zhibo?page=2']);
  assert.equal(later.items[0].id, '42');
  assert.equal(later.hasMore, true);
});

function javggListHTML(slugs, next, origin = 'https://javgg.net') {
  return '<html><body><div class="items">' + slugs.map(slug =>
    '<article class="item movies"><div class="poster"><img data-src="https://img.test/' + slug + '.jpg"></div>' +
    '<div class="data"><h3><a href="' + origin + '/jav/' + slug + '/">Video ' + slug + '</a></h3></div></article>'
  ).join('') + '</div>' + (next ? '<a class="next" href="' + next + '">Next</a>' : '') + '</body></html>';
}
function javggDetail(lines = ['VH', 'playmate', 'luluvdoo', 'SW']) {
  return '<div id="dooplay_player_content"><ul>' + lines.map((line, i) =>
    `<li data-nume="${i + 1}" data-post="579441" class="dooplay_player_option"><span class="title">Server</span><span class="server">${line}</span></li>`).join('') + '</ul>' + lines.map((line, i) =>
    `<div class="source-box" id="source-player-${i + 1}"><div class="pframe"><iframe src="https://player${i + 1}.test/e/film"></iframe></div></div>`).join('') + '</div>';
}
function packedJavgg(host = 'cdn', file = 'master', signature = 'fresh') {
  return `eval(function(p,a,c,k,e,d){return p;}('0({1:[{2:"3://4.5/6.7?8=9"}]});',36,10,'setup|sources|file|https|${host}|test|${file}|m3u8|sign|${signature}'.split('|'),0,{}))`;
}

for (const [id, sort] of [['popular-today','today'],['popular-weekly','weekly']]) {
  test(`JAVGG ${sort} falls back from a timed-out mirror and returns original ranked posters`, async () => {
    const c=load('javgg-mini-library.js');let calls=0;
    c.Widget.http.get=async(url,options)=>{
      assert.equal(url,`https://javgg.${calls===0?'co':'net'}/trending/?sort=${sort}`);
      assert.equal(options.timeout,calls===0?18:8);assert.equal(options.timeoutSeconds,options.timeout);
      assert.equal(options.headers.Referer,`https://javgg.${calls===0?'co':'net'}/`);
      assert.equal(options.browserFallback,false);
      if(++calls===1) throw Error('请求超时');
      return {status:200,body:Promise.resolve(javggListHTML([sort+'-a',sort+'-b']))};
    };
    c.Widget.browser={async fetch(){assert.fail('ordinary ranking must not open a browser');}};
    const section=await c.getHomeSection(JSON.stringify({sectionId:id}));
    assert.equal(calls,2);assert.deepEqual(plain(section.items.map(x=>x.rank)),[1,2]);
    assert.ok(!section.title.includes('JAVGG.CO'));
    assert.ok(section.items.every(x=>x.poster.includes(sort)&&x.imageHeaders.Referer&&x.action.itemId));
    const category=await c.getCategory({pageId:id});assert.equal(calls,2);
    assert.deepEqual(plain(category.items.map(x=>x.id)),plain(section.items.map(x=>x.id)));
  });
  test(`JAVGG ${sort} mirror returns labeled real rankings and preserves original detail/playback identities`, async () => {
    const c=load('javgg-mini-library.js');const urls=[];
    c.Widget.http.get=async(url,options)=>{
      urls.push(url);assert.equal(url,`https://javgg.co/trending/?sort=${sort}`);
      assert.equal(options.headers.Referer,'https://javgg.co/');
      return {status:200,body:Promise.resolve(javggListHTML([sort+'-a',sort+'-b'],null,'https://javgg.co'))};
    };
    c.Widget.browser={async fetch(){assert.fail('public mirror lists must not open a browser');}};
    const section=await c.getHomeSection({sectionId:id});
    assert.equal(urls.length,1);assert.equal(section.title,`${id==='popular-today'?'今日热门':'本周热门'} · JAVGG.CO榜单`);
    assert.deepEqual(plain(section.items.map(x=>x.rank)),[1,2]);
    for(const item of section.items){
      assert.ok(item.badges.includes('JAVGG.CO榜单'));assert.equal(item.type,'movie');
      assert.match(item.imageHeaders.Referer,/^https:\/\/javgg\.co\/jav\//);
      assert.match(c.decodePayload(item.id).detailUrl,/^https:\/\/javgg\.net\/jav\//);
      assert.equal(item.id,item.action.itemId);assert.match(item.poster,/https:\/\/img\.test\//);
    }
    const category=await c.getCategory({pageId:id,title:section.moreAction.title});
    assert.equal(urls.length,1);assert.equal(category.title,section.title);
    assert.deepEqual(plain(category.items.map(x=>x.id)),plain(section.items.map(x=>x.id)));
    c.Widget.http.get=async url=>{urls.push(url);return {data:javggDetail(['VH','SW'])};};
    const detail=await c.getDetail({itemId:section.items[0].action.itemId});
    assert.equal(urls[1],`https://javgg.net/jav/${sort}-a/`);
    assert.deepEqual(plain(detail.resourceGroups.map(x=>x.title)),['VH 线路','SW 线路']);
  });
}

for(const [name,response] of [['challenge',{status:403,data:'JAVGG | Checking Browser'}],['empty',{status:200,data:'<html>No movies</html>'}]]){
  test(`JAVGG ${name} mirror response falls back once without caching invalid HTML`,async()=>{
    const c=load('javgg-mini-library.js');const urls=[];
    c.Widget.http.get=async url=>{urls.push(url);return urls.length===1?response:{status:200,data:javggListHTML(['original'])};};
    const section=await c.getHomeSection({sectionId:'popular-today'});
    assert.deepEqual(urls,['https://javgg.co/trending/?sort=today','https://javgg.net/trending/?sort=today']);
    assert.equal(section.items[0].title,'Video original');assert.ok(!section.title.includes('JAVGG.CO'));
    await c.getCategory({pageId:'popular-today'});assert.equal(urls.length,2);
  });
}

test('JAVGG custom trending domain is not silently replaced by the default mirror',async()=>{
  const c=load('javgg-mini-library.js');const urls=[];
  c.Widget.http.get=async url=>{urls.push(url);if(urls.length===1)throw Error('请求超时');return {data:javggListHTML(['custom'],null,'https://custom.test')};};
  const section=await c.getHomeSection({sectionId:'popular-today',params:{baseUrl:'https://custom.test/'}});
  assert.deepEqual(urls,['https://custom.test/trending/?sort=today','https://custom.test/trending/?sort=today']);
  assert.equal(c.decodePayload(section.items[0].id).detailUrl,'https://custom.test/jav/custom/');
  assert.ok(!section.title.includes('JAVGG.CO'));
});

for(const mirror of [true,false]){
  test(`JAVGG page two retains the ${mirror?'mirror':'original fallback'} ranking source`,async()=>{
    const c=load('javgg-mini-library.js');const urls=[];let pageTwoCalls=0;
    c.Widget.http.get=async url=>{
      urls.push(url);
      if(!mirror&&url.includes('javgg.co'))return {status:403,data:'Checking Browser'};
      if(url.includes('/page/2/')&&++pageTwoCalls===1)throw Error('请求超时');
      return {data:javggListHTML([url.includes('/page/2/')?'second':'first'],null,new URL(url).origin)};
    };
    const first=await c.getCategory({pageId:'popular-today'});
    const second=await c.getCategory({pageId:'popular-today',page:2,title:first.title});
    const origin=mirror?'https://javgg.co':'https://javgg.net';
    assert.deepEqual(urls.slice(-2),[origin+'/trending/page/2/?sort=today',origin+'/trending/page/2/?sort=today']);
    assert.equal(second.items[0].title,'Video second');assert.notEqual(first.items[0].id,second.items[0].id);
    assert.equal(second.title,first.title);assert.equal(second.title.includes('JAVGG.CO'),mirror);
    assert.equal(c.decodePayload(second.items[0].id).detailUrl,'https://javgg.net/jav/second/');
    assert.equal(c.trendingTitle('今日热门 · JAVGG.CO榜单','<html></html>'),'今日热门');
    // Evict the first HTML page without losing the selected site's ranking.
    for(let page=3;page<=11;page++)await c.getCategory({pageId:'popular-today',page});
    assert.equal(urls.at(-1),origin+'/trending/page/11/?sort=today');
  });
}

test('JAVGG trending keeps daily, weekly, domain and page-two caches distinct and merges duplicate loads', async () => {
  const c=load('javgg-mini-library.js');const urls=[];
  c.Widget.http.get=async url=>{
    urls.push(url);await new Promise(resolve=>setTimeout(resolve,5));
    return {status:200,data:javggListHTML([url.includes('/page/2/')?'p2':url.includes('weekly')?'week':'day'],url.includes('/page/2/')?'https://javgg.co/trending/page/3/?sort=today':'https://javgg.co/trending/page/2/?sort=today',new URL(url).origin)};
  };
  const sections=await Promise.all([c.getHomeSection({sectionId:'popular-today'}),c.getHomeSection({sectionId:'popular-today'})]);
  assert.equal(urls.length,1);assert.deepEqual(plain(sections[0]),plain(sections[1]));
  assert.equal((await c.getCategory({pageId:'popular-today'})).hasMore,true);
  const second=await c.getCategory({pageId:'popular-today',page:2});
  const weekly=await c.getHomeSection({sectionId:'popular-weekly'});
  await c.getHomeSection({sectionId:'popular-today',params:{baseUrl:'https://custom.test'}});
  assert.deepEqual(urls,['https://javgg.co/trending/?sort=today','https://javgg.co/trending/page/2/?sort=today','https://javgg.co/trending/?sort=weekly','https://custom.test/trending/?sort=today']);
  assert.equal(second.hasMore,true);assert.match(second.title,/JAVGG.CO榜单/);
  assert.equal(c.decodePayload(second.items[0].id).detailUrl,'https://javgg.net/jav/p2/');
  assert.notEqual(second.items[0].id,sections[0].items[0].id);assert.notEqual(weekly.items[0].id,sections[0].items[0].id);
});

test('JAVGG trending never caches failed or challenged lists and retrying can recover', async () => {
  const c=load('javgg-mini-library.js');let calls=0,available=false;
  c.Widget.http.get=async()=>{calls++;if(!available)throw Error('请求超时');return {data:javggListHTML(['recovered'])};};
  const failed=await c.getHomeSection({sectionId:'popular-today'});
  assert.match(failed.items[0].subtitle,/请求超时/);assert.equal(calls,2);
  available=true;assert.equal((await c.getHomeSection({sectionId:'popular-today'})).items[0].title,'Video recovered');assert.equal(calls,3);
  c.Widget.http.get=async()=>{calls++;return {status:403,data:'Just a moment'};};
  const challenge=await c.getHomeSection({sectionId:'popular-weekly'});
  assert.match(challenge.items[0].subtitle,/403/);assert.equal(calls,5);
  c.Widget.http.get=async()=>{calls++;return {data:javggListHTML(['week-recovered'],null,'https://javgg.co')};};
  assert.equal((await c.getHomeSection({sectionId:'popular-weekly'})).items[0].title,'Video week-recovered');assert.equal(calls,6);
});

test('JAVGG trending permanently hung requests stop after two bounded attempts', async () => {
  const c=load('javgg-mini-library.js',acceleratedTimers(100));let calls=0;
  c.Widget.http.get=async()=>{calls++;return new Promise(()=>{});};
  const result=await c.getHomeSection({sectionId:'popular-weekly'});
  assert.equal(calls,2);assert.match(result.items[0].subtitle,/trending-http-timeout/);
});

test('JAVGG default detail and versions reuse real servers without external probes', async () => {
  const c=load('javgg-mini-library.js'); const requests=[];
  c.Widget.http.get=async url=>{
    requests.push(url);
    assert.ok(url.includes('/jav/'), 'resource listing must not request external players');
    return {status:200,data:javggDetail(['VH','SW'])};
  };
  c.Widget.browser={async fetch(){assert.fail('resource listing must not open a browser');}};
  const detail=await c.getDetail(JSON.stringify({detailUrl:'https://javgg.net/jav/a/'}));
  assert.deepEqual(plain(detail.resourceGroups.map(x=>x.title)),['VH 线路','SW 线路']);
  const groups=await c.getResourceVersions(JSON.stringify({itemId:detail.id}));
  assert.deepEqual(plain(groups),plain(detail.resourceGroups));
  assert.equal(requests.length,1);
  for(const group of groups){
    assert.equal(group.versions.length,1);
    assert.equal(group.versions[0].name,'自动画质');
    const payload=c.decodePayload(group.versions[0].id);
    assert.equal(payload.height,0); assert.ok(payload.playerUrl); assert.ok(!payload.url);
  }
  const old=await c.getResourceVersions({itemId:c.encodePayload({kind:'detail',detailUrl:'https://javgg.net/jav/a/'})});
  assert.equal(old.length,2); assert.equal(requests.length,2);
});

test('JAVGG manual-quality flags support JSON and nested parameter shapes', () => {
  const c=load('javgg-mini-library.js');
  for(const container of ['params','config','settings','parameters']){
    for(const value of [true,'true',1,'1']) assert.equal(c.manualQualityEnabled(c.normalizeContext(JSON.stringify({[container]:{manualQuality:value}}))),true);
    for(const value of [false,'false',0,'0']) assert.equal(c.manualQualityEnabled(c.normalizeContext({[container]:{manualQuality:value}})),false);
  }
  assert.equal(c.manualQualityEnabled({}),false);
});

for (const mode of ['synchronous', 'microtask']) {
  test(`JAVGG ignores premature ${mode} timers without falsely rejecting playback`, async () => {
    let callbacks=0;
    const c=load('javgg-mini-library.js',{setTimeout:fn=>{
      callbacks++;if(mode==='synchronous') fn();else queueMicrotask(fn);return callbacks;
    },clearTimeout(){}});
    c.Widget.http.get=async url=>{
      await new Promise(resolve=>setTimeout(resolve,5));
      if(url.includes('/jav/')) return {status:200,data:javggDetail(['SW'])};
      return {status:200,data:url.includes('player1')?packedJavgg():master};
    };
    const result=await c.resolvePlayback({detailUrl:'https://javgg.net/jav/a/'});
    assert.equal(result.url,'https://cdn.test/1080.m3u8');assert.equal(callbacks,4);
    assert.equal((await c.getResourceVersions({detailUrl:'https://javgg.net/jav/a/'})).length,1);
  });
}

test('JAVGG default direct play prefers SW without probing unrelated servers', async () => {
  const c=load('javgg-mini-library.js');const requests=[];
  c.Widget.http.get=async url=>{
    requests.push(url);
    if(url.includes('/jav/')) return {status:200,data:javggDetail(['VH','SW'])};
    assert.ok(!url.includes('player1'), 'unselected line must not delay startup');
    return {status:200,data:url.includes('player2')?packedJavgg():master};
  };
  const result=await c.resolvePlayback({itemId:c.encodePayload({kind:'detail',detailUrl:'https://javgg.net/jav/a/'})});
  assert.equal(result.url,'https://cdn.test/1080.m3u8');assert.equal(requests.length,3);
});

test('JAVGG saved VH server action refreshes renamed host and resolves highest quality', async () => {
  const c=load('javgg-mini-library.js');const requests=[];
  const old=c.serverGroups('https://javgg.net/jav/a/','A',[{line:'VH',lineId:'1',url:'https://retired.test/embed/a'}])[0].versions[0].action;
  c.Widget.http.get=async url=>{
    requests.push(url);assert.ok(!url.includes('retired.test'));
    if(url.includes('/jav/')) return {status:200,data:javggDetail(['Streamwish','Vidhide'])};
    assert.ok(!url.includes('player1'), 'selected VH must map by name, not changed line number');
    return {status:200,data:url.includes('player2')?packedJavgg():master};
  };
  const result=await c.resolvePlayback(old);
  assert.equal(result.url,'https://cdn.test/1080.m3u8');assert.equal(requests.length,3);
});

test('JAVGG default server-list and playback calls retain overall deadlines', async () => {
  const c=load('javgg-mini-library.js',acceleratedTimers(1000));
  c.getServerVersions=async()=>new Promise(()=>{});
  await assert.rejects(c.getResourceVersions({}),/线路加载超时.*total-deadline/);
  c.resolvePlaybackWithinBudget=async()=>new Promise(()=>{});
  await assert.rejects(c.resolvePlayback({}),/播放解析超时.*total-deadline/);
});

test('JAVGG maps real server labels to numbered frames, despite missing/reordered frames', () => {
  const c = load('javgg-mini-library.js');
  const source = javggDetail().replace(/<div class="source-box" id="source-player-1">[\s\S]*?<\/div><\/div>/, '');
  const players = c.parsePlayers(source);
  assert.deepEqual(plain(players.map(x => [x.lineId, x.line])), [['2','playmate'],['3','luluvdoo'],['4','SW']]);
  assert.equal(players[0].url, 'https://player2.test/e/film');
  const groups = players.map(x => c.qualityGroup('https://javgg.net/jav/a/', 'A', x, [{name:'720p',height:720}]));
  assert.equal(new Set(groups.map(x => x.id)).size, 3);
});

test('JAVGG discovers packed HLS qualities while hung and empty players fail independently', async () => {
  const c = load('javgg-mini-library.js', acceleratedTimers(100));
  let active = 0, max = 0, browsers = 0;
  c.Widget.browser = { async fetch() { browsers++; throw new Error('should not be needed'); } };
  c.Widget.http.get = async url => {
    if (url.includes('/jav/')) return {statusCode:200,data:javggDetail()};
    if (url.includes('player1')) return new Promise(() => {});
    active++; max = Math.max(active, max); await Promise.resolve(); active--;
    if (url.includes('player2')) return {statusCode:200,data:'<html>dynamic player</html>'};
    if (url.includes('player3')) return {statusCode:200,data:packedJavgg('lulu')};
    if (url.includes('player4')) return {statusCode:200,data:packedJavgg('sw')};
    return {statusCode:200,data:url.includes('lulu') ? master.split('#EXT-X-STREAM-INF:BANDWIDTH=900000')[0] : master};
  };
  const groups = await c.getResourceVersions(JSON.stringify({detailUrl:'https://javgg.net/jav/a/',params:{manualQuality:true}}));
  assert.deepEqual(plain(groups.map(x => x.title)), ['luluvdoo 线路','SW 线路']);
  assert.deepEqual(plain(groups[1].versions.map(x => x.name)), ['1080p','720p']);
  assert.equal(groups[1].versions.filter(x => x.default).length, 1);
  assert.equal(browsers, 0); assert.ok(max <= 2);
  const payload = c.decodePayload(groups[1].versions[1].id);
  assert.equal(payload.height,720); assert.equal(payload.lineId,'4'); assert.equal(payload.playerUrl,'https://player4.test/e/film');
  assert.ok(!groups[1].versions[0].id.includes('sign'));
});

test('JAVGG refreshes signed packed URLs and selects highest / requested / missing quality', async () => {
  const c = load('javgg-mini-library.js'); let refreshes = 0;
  c.Widget.http.get = async url => url.includes('/jav/') ? {status:200,data:javggDetail(['Server']).replace('player1.test','player.test')} : url.includes('player.test') ? {status:200,data:packedJavgg('cdn','master','fresh'+(++refreshes))} : {status:200,data:master};
  for (const height of [0,720,2160,1080]) {
    const result = await c.resolvePlayback({versionId:c.encodePayload({kind:'play',detailUrl:'https://javgg.net/jav/a/',playerUrl:'https://player.test/e/a',line:'Server',height})});
    assert.equal(result.url, 'https://cdn.test/' + (height === 720 ? '720' : '1080') + '.m3u8');
  }
  assert.equal(refreshes,4);
});

test('JAVGG does not execute packed scripts or accept unbounded packing dictionaries', () => {
  const c = load('javgg-mini-library.js');
  assert.equal(c.extractPlayableURL(packedJavgg()),'https://cdn.test/master.m3u8?sign=fresh');
  assert.equal(c.extractPlayableURL(packedJavgg().replace('return p;', 'globalThis.compromised=true;return p;')),'https://cdn.test/master.m3u8?sign=fresh');
  assert.equal(c.compromised,undefined);
  assert.equal(c.extractPlayableURL(packedJavgg().replace(',36,10,', ',36,200000,')), '');
});

test('JAVGG rejects expired 404 manifests, retries fresh discovery, and leaves detail resources empty', async () => {
  const c = load('javgg-mini-library.js'); let available = false;
  c.Widget.http.get = async url => url.includes('/jav/') ? {status:200,data:javggDetail(['SW'])} : url.includes('player1') ? {status:200,data:packedJavgg()} : {statusCode:available ? 200 : 404,data:available ? media : '<html>Not Found</html>'};
  const ctx={detailUrl:'https://javgg.net/jav/a/',params:{manualQuality:true}};
  assert.equal((await c.getDetail(ctx)).resourceGroups.length,0);
  await assert.rejects(c.getResourceVersions(ctx), /manifest-http-404/);
  available=true;
  const groups=await c.getResourceVersions(ctx);assert.equal(groups[0].versions[0].name,'HLS 原始画质');
});

test('JAVGG captures real browser request headers once, then resolves a lower quality', async () => {
  const c=load('javgg-mini-library.js'); let browsers=0; const manifestHeaders=[];
  c.Widget.http.get=async (url, options)=>{
    if(url.includes('/jav/')) return {status:200,data:javggDetail(['playmate'])};
    if(url.includes('player1')) return {status:200,data:'<html>dynamic</html>'};
    manifestHeaders.push(options.headers);return {status:200,data:master};
  };
  c.Widget.browser={async fetch(url,options){browsers++;assert.equal(options.visible,false);assert.equal(options.waitForAny,undefined);assert.ok(options.timeout<=10);return {capturedRequests:[{url:'https://cdn.test/master.m3u8?fresh=1',requestHeaders:{referer:'https://actual-player.test/',origin:'https://actual-player.test','user-agent':'Actual Agent',cookie:'fixture-only','Authorization':'must-not-forward'}}]};}};
  const groups=await c.getResourceVersions({detailUrl:'https://javgg.net/jav/a/',params:{manualQuality:true}});
  const result=await c.resolvePlayback(groups[0].versions[1].action);
  assert.equal(result.url,'https://cdn.test/720.m3u8');assert.equal(browsers,2);
  assert.deepEqual(plain(result.headers),{'User-Agent':'Actual Agent',Referer:'https://actual-player.test/',Origin:'https://actual-player.test',Cookie:'fixture-only'});
  assert.ok(manifestHeaders.every(h=>h.Referer==='https://actual-player.test/'));
});

test('JAVGG bounds a hung native browser and identifies capture failure without exposing tokens', async () => {
  const c=load('javgg-mini-library.js',acceleratedTimers(100));let browsers=0;
  c.Widget.http.get=async url=>({status:200,data:url.includes('/jav/')?javggDetail(): '<html>dynamic</html>'});
  c.Widget.browser={async fetch(){browsers++;return new Promise(()=>{});}};
  const start=Date.now();await assert.rejects(c.getResourceVersions({detailUrl:'https://javgg.net/jav/a/',params:{manualQuality:true}}),/browser-media-timeout/);
  assert.equal(browsers,1);assert.ok(Date.now()-start<500);
  c.Widget.browser.fetch=async()=>({mediaSources:['blob:https://player.test/id'],secret:'must-not-leak'});
  await assert.rejects(c.resolvePlayback({playerUrl:'https://player.test/e/a'}),e=>/browser-.*media|browser-blob/.test(e.message)&&!e.message.includes('must-not-leak'));
});

test('JAVGG quality discovery itself has an overall deadline', async () => {
  const c=load('javgg-mini-library.js',acceleratedTimers(1000));
  c.discoverResourceVersions=async()=>new Promise(()=>{});
  await assert.rejects(c.getResourceVersions({params:{manualQuality:true}}),/画质发现超时.*total-deadline/);
});

test('JAVGG direct detail Play explores later lines and selects the highest real quality', async () => {
  const c=load('javgg-mini-library.js');
  c.Widget.http.get=async url=>{
    if(url.includes('/jav/')) return {status:200,data:javggDetail(['luluvdoo','SW'])};
    if(url.includes('player1')) return {status:200,data:packedJavgg('low')};
    if(url.includes('player2')) return {status:200,data:packedJavgg('high')};
    return {status:200,data:url.includes('low')?master.replace(/1920x1080/g,'1280x720').replace(/1080.m3u8/g,'720.m3u8'):master};
  };
  const result=await c.resolvePlayback({itemId:c.encodePayload({kind:'detail',detailUrl:'https://javgg.net/jav/a/'}),params:{manualQuality:true}});
  assert.equal(result.url,'https://high.test/1080.m3u8');
});

test('JAVGG playback fails explicitly when a fresh manifest is permanently unavailable', async () => {
  const c=load('javgg-mini-library.js');
  c.Widget.http.get=async url=>url.includes('player.test')?{status:200,data:packedJavgg()}:{statusCode:404,data:'Not Found'};
  await assert.rejects(c.resolvePlayback({playerUrl:'https://player.test/e/a'}),/manifest-http-404/);
});

test('JAVGG uses observed luluvdoo headers and does not invent headers for other players', () => {
  const c=load('javgg-mini-library.js');
  const known=c.playbackHeaders('https://luluvdoo.com/e/film');
  assert.equal(known.Referer,'https://luluvdoo.com/');assert.equal(known.Origin,'https://luluvdoo.com');
  const other=c.playbackHeaders('https://javstreamhq.xyz/e/film');
  assert.equal(other.Origin,undefined);assert.equal(other.Referer,undefined);
});

test('JAVGG current release keeps imported identity, parameters and the historical restoration record', () => {
  const c = load('javgg-mini-library.js');
  assert.equal(c.getManifest().id, 'javgg-mini-library');
  assert.equal(c.getManifest().version, '1.0.12');
  assert.deepEqual(plain(c.getManifest().parameters.map(x => x.name)), ['baseUrl','manualQuality']);
  assert.equal(c.getManifest().parameters.find(x => x.name === 'manualQuality').defaultValue, false);
  assert.equal(restoration.supersededFiles['javgg-mini-library.js'].replacementVersion, '1.0.4');
});
test('JAVGG working home keeps its original HTTP options, real cards and lazy sections', async () => {
  const c=load('javgg-mini-library.js');let http=0,browser=0;
  c.Widget.http.get=async(url,options)=>{
    http++;assert.equal(url,'https://javgg.net/new-post/');
    assert.equal(options.useBrowserCookie,false);assert.equal(options.browserFallback,false);
    assert.equal(options.timeout,undefined);assert.equal(options.timeoutSeconds,undefined);
    return {data:javggListHTML(['a','b','c'])};
  };
  c.Widget.browser={async fetch(){browser++;throw Error('list must stay on working path');}};
  const home=await c.getHome('{}');
  assert.equal(http,1);assert.equal(browser,0);assert.equal(home.hero.length,3);
  assert.equal(home.sections[1].items[0].poster,'https://img.test/a.jpg');
  assert.equal(c.detailURLFromId(home.hero[0].action.itemId),'https://javgg.net/jav/a/');
  assert.equal(home.sections.filter(s=>s.lazy).length,9);
});
test('JAVGG trending mirror pagination keeps distinct detail IDs while search stays on the original site', async () => {
  const c=load('javgg-mini-library.js');const urls=[];
  c.Widget.http.get=async url=>{
    urls.push(url);return {data:javggListHTML([url.includes('/page/2/')?'two':'one'],url.includes('/page/2/')?'':'/page/2/')};
  };
  const first=await c.getCategory({pageId:'popular-weekly',page:1});
  const second=await c.getCategory(JSON.stringify({pageId:'popular-weekly',page:2}));
  assert.notEqual(first.items[0].id,second.items[0].id);
  assert.equal(first.hasMore,true);assert.equal(second.hasMore,false);
  await c.search({query:'A&B #tag',page:2});
  assert.deepEqual(urls,['https://javgg.co/trending/?sort=weekly','https://javgg.co/trending/page/2/?sort=weekly','https://javgg.net/page/2/?s=A%26B%20%23tag']);
});
test('JAVGG five current server labels stay associated when a container has no iframe', () => {
  const c=load('javgg-mini-library.js');
  const html=javggDetail(['vidhide','f4scom','streamwish','playmate','luluvdoo'])
    .replace('<iframe src="https://player2.test/e/film"></iframe>','');
  const players=c.parsePlayers(html);
  assert.deepEqual(plain(players.map(p=>[p.lineId,p.line])),[['1','vidhide'],['3','streamwish'],['4','playmate'],['5','luluvdoo']]);
});
test('JAVGG playback awaits asynchronous response bodies while list HTTP stays separate', async () => {
  const c=load('javgg-mini-library.js');
  c.Widget.http.get=async url=>url.includes('player.test') ? {statusCode:200,body:Promise.resolve(JSON.stringify({data:{html:packedJavgg()}}))} : {status:200,async text(){return master;}};
  const result=await c.resolvePlayback({versionId:c.encodePayload({playerUrl:'https://player.test/e/abc',height:720})});
  assert.match(result.url,/720\.m3u8$/);assert.equal(result.container,'m3u8');
});
test('JAVGG a hanging HTTP body times out and permits only one captured-media fallback', async () => {
  const c=load('javgg-mini-library.js',acceleratedTimers(100));let browser=0;
  c.Widget.http.get=async url=>url.includes('player.test') ? {text(){return new Promise(()=>{});}} : {data:media};
  c.Widget.browser={async fetch(url,options){browser++;assert.ok(options.timeoutSeconds<=10);assert.equal(options.waitForAny,undefined);
    return {capturedRequests:[{url:'https://cdn.test/fresh.m3u8',requestHeaders:{Referer:'https://player.test/'}}]};}};
  const result=await c.resolvePlayback({versionId:c.encodePayload({playerUrl:'https://player.test/e/abc'})});
  assert.equal(browser,1);assert.equal(result.url,'https://cdn.test/fresh.m3u8');
  assert.equal(result.headers.Referer,'https://player.test/');
});
test('JAVGG a hanging browser body fails within its capture stage', async () => {
  const c=load('javgg-mini-library.js',acceleratedTimers(100));let browser=0;
  c.Widget.http.get=async()=>({data:'<html>dynamic player</html>'});
  c.Widget.browser={async fetch(){browser++;return {text(){return new Promise(()=>{});}};}};
  await assert.rejects(c.resolvePlayback({versionId:c.encodePayload({playerUrl:'https://player.test/e/abc'})}),/stage=browser-media-timeout/);
  assert.equal(browser,1);
});
test('JAVGG browser blob-only output reports a capability failure without fake media', async () => {
  const c=load('javgg-mini-library.js');
  c.Widget.http.get=async()=>({data:'<html>dynamic player</html>'});
  c.Widget.browser={async fetch(){return {mediaSources:['blob:https://player.test/example'],html:'<video src="blob:https://player.test/example">'};}};
  await assert.rejects(c.resolvePlayback({versionId:c.encodePayload({playerUrl:'https://player.test/e/abc'})}),/stage=browser-blob-only/);
});

test('123AV searches by keyword and follows the actual pager for 12, 24 and 48 cards', async () => {
  const c = load('123av-mini-library.js');
  const requests = [];
  c.Widget.http.get = async url => {
    requests.push(url);
    const page = Number(new URL(url).searchParams.get('page'));
    const size = [0, 12, 24, 48][page];
    const cards = Array.from({length: size}, (_, i) =>
      '<div class="card"><a href="/en/v/' + page + '-' + i + '"><img src="/thumb.jpg" alt="sample"></a></div>').join('');
    const next = page === 1 ? '<a href="/en/search?keyword=test&amp;page=2">2</a>' :
      page === 2 ? '<a href="/more" rel="next">More</a>' : '<a href="/en/search?page=40">40</a>';
    return { status: 200, data: cards + '<nav>' + next + '</nav>' };
  };
  for (const [page, count] of [[1, 12], [2, 24], [3, 48]]) {
    const result = await c.search(JSON.stringify({ keyword: 'A&B #tag', pagination: { page } }));
    assert.equal(requests.at(-1), 'https://123av.com/en/search?keyword=A%26B%20%23tag&page=' + page);
    assert.equal(result.hasMore, page < 3);
    assert.equal(result.items.length, count);
    assert.equal(new Set(result.items.map(item => item.id)).size, count);
    assert.equal(c.detailURLFromItem(result.items.at(-1)), 'https://123av.com/en/v/' + page + '-' + (count - 1));
  }
});

test('XXXFollow lists all posts and tags and stops at the last page even with a previous link', async () => {
  const c = load('xxxfollow-mini-library 5.js');
  const tags = Array.from({length: 50}, (_, i) => ({ tag: 'tag-' + i }));
  const list = Array.from({length: 25}, (_, i) => ({ post: { id: i + 1, media: [{ url: 'https://cdn.test/' + i + '.mp4' }] } }));
  c.Widget.http.get = async url => ({data: '__PRELOAD_STATE__=' + JSON.stringify({
    'list-home': { tags, list }, 'pagination-test': url.endsWith('page=2') ? { prev: '?page=1', next: null } : { next: '?page=2' }
  })});
  const home = await c.getHome({});
  assert.equal(home.sections[0].items.length, 25);
  assert.equal(home.sections[1].items.length, 50);
  assert.equal(home.sections[1].items[49].action.pageId, 'tag:tag-49');
  assert.equal((await c.getCategory({})).hasMore, true);
  assert.equal((await c.getCategory({page:2})).hasMore, false);
  assert.equal((await c.search({query:'example'})).hasMore, true);
});
test('XXXFollow restores the original tag page and quality in a fresh runtime', async () => {
  const file = 'xxxfollow-mini-library 5.js';
  const c = load(file);
  const source = round => async url => {
    assert.equal(url, 'https://www.xxxfollow.com/tag/demo?page=2');
    const path = 'https://cdn.test/' + round;
    const media = [{ uhd_url: path + '/u.mp4', fhd_url: path + '/f.mp4', url: path + '/f.mp4', sd_url: path + '/s.mp4' }];
    return {data: '__PRELOAD_STATE__=' + JSON.stringify({ feed: {list:[{ post: {slug:'sample', media} }]}})};
  };
  c.Widget.http.get = source(1);
  const item = (await c.getCategory({pageId:'tag:demo',page:2})).items[0];
  const detail = await c.getDetail(item.action);
  const groups = await c.getResourceVersions(item.action);
  assert.deepEqual(plain(detail.resourceGroups),plain(groups));
  const versions = groups[0].versions;
  assert.deepEqual(plain(versions.map(v => v.default)), [true,false,false]);
  const replay = load(file);
  replay.Widget.http.get = source(2);
  const play = await replay.resolvePlayback(JSON.stringify({itemId:item.id,versionId:versions[2].id}));
  assert.equal(play.url, 'https://cdn.test/2/s.mp4');
  assert.equal((await replay.resolvePlayback(item.action)).url,'https://cdn.test/2/u.mp4');
});

test('TwiIdol paginates a single 50-person snapshot as 24 + 24 + 2 and preserves order', async () => {
  const c = load('twiidol-mini-library.js');
  let calls = 0;
  const items = Array.from({length:50}, (_, i) => ({userId:String(i+1),userName:'name'+i}));
  c.Widget.http.get = async () => { calls++; return { data:{items} }; };
  const pages = [];
  for (const page of [1,2,3]) {
    const result = await c.getCategory(JSON.stringify({ pageId:'popular-users', pagination:{page} }));
    assert.equal(result.hasMore, page < 3);
    assert.equal(result.items.length, page < 3 ? 24 : 2);
    pages.push(...result.items.map(user => user.action.pageId));
  }
  assert.equal(calls, 1);
  assert.deepEqual(pages,items.map(item => 'user:' + item.userName));
  assert.equal((await c.getCategory({pageId:'popular-users',page:4})).items.length,0);
});
test('TwiIdol can open page two directly and does not cache a forbidden response', async () => {
  const c = load('twiidol-mini-library.js');
  c.Widget.http.get = async () => ({status:403,data:'<html></html>'});
  await assert.rejects(c.getCategory({pageId:'popular-users'}),/403/);
  c.Widget.http.get = async () => ({data:{items:Array.from({length:48},(_,i)=>({userName:'n'+i}))}});
  const page = await c.getCategory({pageId:'popular-users',page:2});
  assert.equal(page.items.length,24);
  assert.equal(page.hasMore,false);
  assert.equal(page.items[0].id,'user:n24');
});
test('TwiIdol expanded people shelf contains all 50 users instead of the three-user preview', async () => {
  const c = load('twiidol-mini-library.js');
  const items = Array.from({length:50}, (_, i) => ({userId:String(i+1), userName:'sample'+i}));
  c.Widget.http.get = async url => ({data: url.includes('/api/users/popular') ? {items} : {popularUsers:items.slice(0,3)}});
  const shelf = await c.getHomeSection({sectionId:'popular-users'});
  assert.equal(shelf.items.length,50);
  assert.equal(shelf.style,'discover.annualCategories');
  assert.equal(shelf.items[49].action.pageId,'user:sample49');
});

test('Bad News keeps complete shelves and uses navigation rather than item count for paging', async () => {
  const c = load('bad-news-mini-library.js');
  c.loadCategory = async id => ({ html: '', items: Array.from({ length: id === 'dm' ? 30 : 25 }, (_, id) => ({ id })) });
  const h = await c.getHome();
  assert.deepEqual(plain(h.sections.map(x => x.items.length)), [25, 25, 30]);
  assert.equal((await c.getHomeSection({ sectionId: 'dm' })).items.length, 30);
  assert.equal((await c.getCategory({ page: 1 })).hasMore, false);
  c.loadCategory = async () => ({ html: '<a class="next-page">下一页</a>', items: [{ id: 'a' }] });
  assert.equal((await c.getCategory({ page: 2 })).nextPage, 3);
  c.loadCategory = async () => { throw Error('offline'); };
  assert.equal((await c.getCategory({ page: 1 })).hasMore, false);
});

test('Bad News category links do not pin the first page when the host advances', async () => {
  const c = load('bad-news-mini-library.js');
  const pages = [];
  c.loadCategory = async (id, page) => {
    pages.push(page);
    return { html: '<a href="/page-8" class="last-page">Last</a>', items: [{ id: String(page) }] };
  };
  const action = (await c.getHome()).sections[0].moreAction;
  assert.equal(action.page, undefined);
  assert.equal((await c.getHomeSection({ sectionId: 'porn' })).moreAction.page, undefined);
  const result = await c.getCategory(JSON.stringify({ ...action, page: 1, pagination: { page: 2 } }));
  assert.equal(result.page, 2);
  assert.equal(pages.at(-1), 2);
});

for (const file of ['missav-mini-library-download-working 6.js', 'missav-mini-library-download-working.js']) {
  test(file + ': complete shelves, independent headings and preserved public API', async () => {
    const c = load(file);
    const manifest = c.getManifest();
    assert.equal(manifest.id, 'missav-mini-library');
    assert.equal(manifest.version, restoration.supersededFiles[file].replacementVersion);
    assert.ok(manifest.name.endsWith('-Alan') && manifest.aggregation.search);
    for (const key of ['getHome', 'getHomeSection', 'getCategory', 'getDetail', 'getResourceVersions', 'resolvePlayback', 'search']) {
      assert.equal(typeof c[key], 'function');
    }
    const sample = n => Array.from({length:n}, (_,i) => '<article><a href="/cn/demo-'+(100+i)+'" title="Demo '+i+'"><img src="https://example.org/'+i+'.jpg">Demo '+i+'</a></article>').join('');
    const html = '<h2><a>最近更新</a></h2>' + sample(48) + '<h2>新作上市</h2>' + sample(24);
    const shelves = c.parseHomeSections({}, html);
    assert.deepEqual(plain(shelves.map(x => [x.id, x.items.length])), [['new-release', 24], ['latest', 48]]);
    c.fetchText = async () => sample(48);
    const shelf = await c.getHomeSection({ sectionId: 'latest' });
    assert.equal(shelf.items.length, 48);
    const page = await c.getCategory({ pageId: 'latest', page: 1 });
    assert.deepEqual(plain(shelf.items.map(x => x.id)), plain(page.items.map(x => x.id)));
    c.browserHTML = async () => '<h2>推荐给你</h2>' + sample(24);
    assert.equal((await c.getHomeSection({ sectionId: 'recommended' })).items.length, 24);
  });
}

test('Hanime1 full shelves and real navigation for encoded search URLs', async () => {
  const c = load('hanime1-mini-library.js');
  const html = Array.from({ length: 59 }, (_, n) =>
    '<a href="/watch?v=' + (n + 1) + '" class="video-link"><img src="/cover.jpg" alt="Demo"></a>').join('');
  c.fetchText = async () => html;
  const h = await c.getHome({});
  assert.equal(h.sections[1].items.length, 59);
  assert.equal((await c.getHomeSection({ sectionId: 'latest-upload' })).items.length, 59);
  assert.equal((await c.getCategory({ pageId: 'latest-release' })).hasMore, false);
  assert.ok(c.hasNext('<a href="?sort=x&amp;page=2">2</a>', 1, [{}]));
  assert.ok(c.hasNext('<link rel="next" href="/next">', 1, [{}]));
  assert.equal(c.hasNext('<a href="?page=21">21</a>', 1, [{}]), false);
  const path = c.searchURL({}, 'sort=最新上市&genre=Motion Anime&query=a%2Bb%26c', 2);
  assert.ok(!/[^\x21-\x7E]/.test(path));
  assert.equal(new URL(path).searchParams.get('query'), 'a+b&c');
  assert.equal(new URL(path).searchParams.get('sort'), '最新上市');
});

test('Hanime1 keeps category links available if artwork fails', async () => {
  const c = load('hanime1-mini-library.js');
  c.fetchText = async () => { throw Error('offline'); };
  const h = await c.getHome({});
  assert.equal(h.sections[0].items.length, h.sections.length - 1);
  assert.deepEqual(plain(h.sections[0].items.map(x => x.action.pageId)), plain(h.sections.slice(1).map(x => x.id)));
  assert.equal(h.sections[1].items.length, 0);
});

test('Olevod uses live shelves and the full 48-item navigation listing', async () => {
  const c = load('olevod-mini-library.js');
  const rows = n => Array.from({ length: n }, (_, id) => ({ typeId1: 1, id: id+1, name: 'Demo' }));
  c.homeList = async id => rows(id === 14 ? 8 : 12);
  const h = await c.getHome();
  assert.deepEqual(plain(h.sections.map(s => s.items.length)), [12,8,12,12,12,12]);
  let request;
  c.browserPage = async url => {
    assert.match(decodeURIComponent(url), /nav\/电影\/.*最新\.html$/);
    return { requests: ['https://example.org/v1/pub/vod/list/a/1/0/0/b/1/8', 'https://example.org/v1/pub/vod/list/a/1/0/0/b/1/48'] };
  };
  c.httpGet = async url => { request = url; return { list: rows(48), page: 2, total: 96 }; };
  const p = await c.getCategory({ pageId: '1', page: 2 });
  assert.match(request, /\/2\/48$/);
  assert.equal(p.items.length, 48);
  assert.equal(p.hasMore, false);
  c.browserPage = async () => ({});
  const fallback = await c.getCategory({ pageId: '1' });
  assert.match(fallback.subtitle, /推荐/);
  assert.equal(fallback.hasMore, false);
});

test('Olevod mobile tries the same category tab on missing or short navigation responses', async () => {
  const c = load('olevod-mini-library.js');
  const seen = [];
  c.browserPage = async url => {
    seen.push(url);
    return { requests: ['https://example.org/v1/pub/vod/list/a/2/0/0/b/1/8',
      'https://example.org/v1/pub/vod/list/a/1/0/0/b/1/8'] };
  };
  c.httpGet = async url => {
    assert.match(url, /\/1\/0\/0\/b\/1\/48$/);
    const n = seen.length === 1 ? 12 : 48;
    return { list: Array.from({ length: n }, (_, i) => ({ id:i+1, typeId1:1 })), total: 115 };
  };
  const list = await c.getCategory({ pageId: '1' });
  assert.match(seen[1], /tabs-1\.html/);
  assert.equal(list.items.length, 48);
  assert.equal(list.nextPage, 2);
});

test('EPORNER home uses 24 live results and unavailable videos report their actual status', async () => {
  const c = load('eporner-mini-library 2.js');
  const videos = Array.from({length:24}, (_, i) => ({ id: String(100000000+i), title: '4K demo' }));
  c.Widget.http.get = async url => {
    const api = url.includes('/api/');
    if (api) assert.equal(new URL(url).searchParams.get('per_page'), '24');
    return { status: 200, text: async () => api ? JSON.stringify({videos,page:1,total_pages:2}) : 'This video is no longer available.' };
  };
  const h = await c.getHome();
  assert.deepEqual(plain(h.sections[0].items.map(x => x.id)), videos.map(x => x.id));
  assert.equal(h.hero[0].id, videos[0].id);
  assert.equal((await c.getCategory({pageId:'latest-4k'})).hasMore, true);
  await assert.rejects(c.getSignedSources(videos[0].id), /已下架/);
});

test('Stripchat only uses a configured backup after failure and does not forward site headers', async () => {
  const c = load('forward.stripchat.dreamby-mini-library.js');
  const origin = 'https://example.workers.dev';
  const ctx = { itemId: 'sc|123|sample|girls', versionId: 'scv:123:grow-live:480p', config: { liveBackupOrigin: origin } };
  const calls = [];
  c.httpGet = async (url, headers) => {
    assert.deepEqual(plain(headers), {});
    calls.push(url);
    return url.endsWith('index.json') ? { variants: [960,480].map(height => ({
      url: origin + '/play/123/' + height + 'p.m3u8', height, name: height + 'p'
    })) } : '#EXTM3U\n#EXTINF:2,\nseg.ts';
  };
  c.resolveDirectPlayback = async () => ({ url: 'direct' });
  assert.equal((await c.resolvePlayback(ctx)).url, 'direct');
  assert.equal(calls.length, 0);
  c.resolveDirectPlayback = async () => { throw Error('HTTP 404'); };
  await assert.rejects(c.resolvePlayback({itemId:ctx.itemId}), /404/);
  assert.equal(calls.length, 0);
  const result = await c.resolvePlayback(JSON.stringify(ctx));
  assert.deepEqual(plain(result.headers), {});
  assert.equal(result.url, origin + '/play/123/480p.m3u8');
  assert.equal(result.isLive, true);
  c.httpGet = async () => ({ variants:[{url:'https://elsewhere.invalid/test.m3u8'}] });
  await assert.rejects(c.resolvePlayback(ctx), /没有可用/);
});

test('PimpBunny renders full new card grids and old cards, and reads public player sources', async () => {
  const c = load('pimpbunny-mini-library.js');
  const cards = Array.from({length:32}, (_, i) => '<a href="/videos/demo-'+i+'/" class="_link_f5do2_7 b6m-video"><img src="/cover.jpg" alt="Demo"></a>').join('');
  c.Widget.http.get = async () => ({ status:403, data:'Establishing a secure connection' });
  c.Widget.browser = { fetch: async () => ({ html:cards + '<a href="/videos/2/">Next</a>' }) };
  const h = await c.getHome({});
  assert.equal(h.sections[0].items.length, 32);
  const first = await c.getCategory({ pageId:'latest', page:1 });
  assert.equal(first.hasMore, true);
  assert.equal(first.items.length, 32);
  assert.equal((await c.getHomeSection({ sectionId:'viewed' })).items.length, 32);
  assert.equal(c.parseList({}, cards.replaceAll('_link_f5do2_7 b6m-video','ui-card-link')).length, 32);
  const props = { isPremium:[0,false],sources:[1,['2K','1080p','720p'].map(name=>[0,{name:[0,name],src:[0,'https://example.org/'+name+'.mp4/']}])] };
  const player = () => '<astro-island props="'+JSON.stringify(props).replaceAll('"','&quot;')+'"></astro-island>';
  assert.deepEqual(plain(c.parseQualities(player()).map(x=>x.title)), ['2K','1080p','720p']);
  props.isPremium[1] = true;
  assert.equal(c.parseQualities(player()).length,0);
});

test('IYF keeps ranking rows without art, requests the selected category page and separates short playback', async () => {
  const c = load('iyf-tv-mini-library.js');
  const rankList = Array.from({ length:10 }, (_,i) => ({ title:'Movie '+i, link:'video'+i }));
  c.iyfHomeData = async () => ({ main:{},upload:{},banners:[],ranks:[{cid:'0,1,3',rankList}] });
  const rank = (await c.getHome()).sections[0];
  assert.equal(rank.items.length,10);
  assert.equal(rank.moreAction.pageId,'movie-rank');
  let endpoint;
  c.iyfJSON = async url => { endpoint = new URL(url); return [{recordcount:37,result:[{key:'short-video',title:'Sample'}]}]; };
  const list = await c.getCategory({page:2,pageId:'news'});
  assert.equal(endpoint.pathname,'/api/list/Search');
  assert.equal(endpoint.searchParams.get('page'),'2');
  assert.equal(endpoint.searchParams.get('cid'),'news');
  assert.equal(list.hasMore,false);
  let page;
  c.Widget.browser = { fetch: async url => { page=url;return {requests:['https://example.org/empty2.mp4','https://example.org/video.m3u8']}; } };
  const r = await c.resolvePlayback({itemId:list.items[0].id});
  assert.equal(page,'https://www.iyf.tv/watch?v=short-video');
  assert.equal(r.url,'https://example.org/video.m3u8');
});

test('IYF search uses the paginated 36-result list instead of autocomplete', async () => {
  const c = load('iyf-tv-mini-library.js');
  c.iyfJSON = async url => {
    const q = new URL(url).searchParams;
    assert.equal(q.get('page'), '2');
    assert.equal(q.get('size'), '36');
    assert.equal(q.has('istitle'), false);
    return [{ recordcount:72, result: Array.from({length:36}, (_, i) => ({contxt:'k'+i,title:'Demo'})) }];
  };
  const list = await c.search({query:'q',page:2});
  assert.equal(list.items.length,36);
  assert.equal(list.hasMore,false);
});

test('IYF selects the anonymous 576p entry, respects restrictions and resolves short video paths', async () => {
  const c = load('iyf-tv-mini-library.js');
  const video = {uniqueID: 123, videoType:0, isVip:false, charge:0};
  const list = [{resolution:1080,isVip:true,mediaUrl:'https://example.org/vip.m3u8'},
    {resolution:'576',isVip:false,isLimit:false,mediaUrl:'https://example.org/standard.m3u8'}];
  c.Widget.http.request = async ({url}) => ({data: {ret:200, data: url.includes('videodetails') ? {detailInfo:video} : {list}}});
  assert.equal(await c.iyfPublicStream('movie',false),'https://example.org/standard.m3u8');
  list[1].isLimit = true;
  assert.equal(await c.iyfPublicStream('movie',false),'');
  c.iyfJSON = async () => [{ charge:0, flvPathList:[{result:'https://example.org/short.m3u8'}] }];
  assert.equal(await c.iyfPublicStream('short',true),'https://example.org/short.m3u8');
});

test('Manko keeps the full 24-item latest page on initial load and reload', async () => {
  const c = load('manko-fun-mini-library.js');
  const items = Array.from({ length:24 }, (_, id) => ({ id:String(id) }));
  c.getCategory = async () => ({ items });
  assert.deepEqual(plain((await c.getHome()).sections[0].items), items);
  assert.deepEqual(plain((await c.getHomeSection({ sectionId:'new' })).items), items);
});

test('Manko refreshes player origin per film without sending the embed query', async () => {
  const c = load('manko-fun-mini-library.js');
  c.apiGet = async () => ({wasabi_embed_url:'https://embed.example.org/player?movie=demo',wasabi_url_1:'https://example.org/live.m3u8'});
  const r = await c.resolvePlayback({itemId:'film'});
  assert.deepEqual(plain(r.headers), {Origin:'https://embed.example.org',Referer:'https://embed.example.org/'});
});

test('TTDM renders the current JavaScript page and keeps all 40 titles', async () => {
  const c = load('ttdm-mini-library (1).js');
  c.Widget.http.get = async () => ({data:'<title>Security Check</title>'});
  const html = Array.from({length:40},(_,i)=>'<a class="module-poster-item module-item" title="Demo" href="/vod/'+(i+1)+'/"><img src="/image.png"></a>').join('');
  c.Widget.browser = {fetch: async () => ({html:html+'<a title="下一页" href="/vod-show/1--------2---/">Next</a>'})};
  const list = await c.getCategory({pageId:'1', page:1});
  assert.equal(list.items.length,40);
  assert.equal((await c.getHome({})).sections[0].items.length,40);
  assert.equal(list.hasMore,true);
});

test('SpankBang full shelves accept reordered attributes and retry an empty first shelf', async () => {
  const c = load('spankbang-mini-library.js');
  c.httpGet = async () => ({ text: async () => '' });
  assert.equal((await c.getHome({})).sections[0].lazy,true);
  const html = Array.from({length:64},(_,i)=>'<div data-id="'+i+'" data-testid="video-item"><a href="/'+i+'/video/demo"><img src="/x.jpg" alt="Demo"></a></div>').join('');
  c.httpGet = async () => ({ text: async () => html });
  assert.equal((await c.getHome({})).sections[0].items.length,64);
  assert.equal((await c.getHomeSection({sectionId:'trending'})).items.length,64);
});

test('domestic Madou retries a single transient playlist failure only at play time', async () => {
  const c = load('madou8-domestic-mini-library.js');
  const ctx = { itemId: 'https://madou8.pw/video/vid/101', videoUid: 'sample' };
  const url = 'https://cdn.test/720p/sample.m3u8';
  c.fetchStreamInfo = async () => ({ playlist: [{ url }] });
  let calls = 0;
  c.fetchHlsText = async () => ++calls === 1 ? '#EXTM3U\n' : media;
  assert.equal((await c.resolvePlayback(ctx)).url, url);
  assert.equal(calls, 2);
  calls = 0;
  c.fetchHlsText = async () => { calls++; throw Error('502'); };
  await assert.rejects(c.resolvePlayback(ctx), /播放线路检查失败/);
  assert.equal(calls, 2);
  calls = 0;
  c.fetchHlsText = async () => { calls++; return media; };
  await c.resolvePlayback(ctx);
  assert.equal(calls, 1);
});

test('Madou resolves relative variants against the redirected master and returns the final media URL', async () => {
  const c = load('madou8-domestic-mini-library.js');
  const calls = [];
  c.Widget.http.get = async url => {
    calls.push(url);
    return calls.length === 1
      ? { finalURL: 'https://cdn.test/path/index.png', data: '#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=1280x720\n720.m3u8' }
      : { responseURL: 'https://cdn.test/path/stream.m3u8', data: media };
  };
  const result = await c.chooseStream({}, [{url:'https://example.test/api/hls/v'}], 0, 'https://example.test/');
  assert.equal(calls[1], 'https://cdn.test/path/720.m3u8');
  assert.equal(result.url, 'https://cdn.test/path/stream.m3u8');
});

test('Madou backup is opt-in, direct first, limited to the original gateway and never forwards site headers', async () => {
  const c = load('madou8-domestic-mini-library.js');
  const ctx = { itemId: 'https://madou8.pw/video/vid/101', videoUid:'test' };
  let line = 'https://rou666.net/api/hls/abcdef1234567?other=unused';
  c.fetchStreamInfo = async () => ({ playlist: [{ url: line }] });
  let calls = 0;
  c.Widget.http.get = async (url, opts) => {
    calls++;
    assert.equal(url, 'https://example.test/hls/abcdef1234567/index.m3u8');
    assert.deepEqual(Object.keys(opts.headers), ['Accept']);
    return {data: media};
  };
  c.fetchHlsText = async () => { throw Error('502'); };
  await assert.rejects(c.resolvePlayback(ctx));
  ctx.rouBackupOrigin = 'https://example.test/';
  const result = await c.resolvePlayback(ctx);
  assert.deepEqual(plain(result.headers), {});
  c.fetchHlsText = async () => media;
  assert.equal((await c.resolvePlayback(ctx)).url, line);
  c.fetchHlsText = async () => { throw Error('502'); };
  line = line.replace('rou666.net', 'other.test');
  await assert.rejects(c.resolvePlayback(ctx));
  assert.equal(calls, 1);
});

test('Madou limits direct checks when a single gateway has a configured alternative', async () => {
  const c = load('madou8-domestic-mini-library.js');
  const ctx = { itemId:'https://madou8.pw/video/vid/101', videoUid:'sample', rouBackupOrigin:'https://example.test' };
  c.fetchStreamInfo = async () => ({playlist:[{url:'https://rou666.net/api/hls/abcde12345678'}]});
  const timeouts = [];
  c.Widget.http.get = async (url, opts) => {
    timeouts.push(opts.timeoutSeconds);
    if (url.includes('rou666.net')) throw Error('timeout');
    return {data: media};
  };
  await c.resolvePlayback(ctx);
  assert.deepEqual(timeouts, [5, 10]);
});

test('PB365 retains all 24 home and weekly items and a short final ranking page uses the full offset', async () => {
  const c = load('pb365-mini-library.js');
  c.fetchHTML = async () => Array.from({length:24}, (_, i) => '<div class="thumbnail"><a href="/video-' + (101+i) + '.htm"><img src="/a.jpg"></a><h3><a>Item ' + i + '</a></h3></div>').join('') + '<nav></nav>';
  assert.equal((await c.getHome({})).sections[0].items.length, 24);
  assert.equal((await c.getHomeSection({sectionId:'weekly'})).items.length, 24);
  assert.equal(c.ranked([{}], {id:'weekly'}, 3)[0].rank, 49);
});

test('PB365 uses the current hot listing and the canonical detail page without consuming its one-use stream', async () => {
  const c = load('pb365-mini-library.js');
  const calls = [];
  c.Widget.http.get = async (url, opts) => {
    calls.push(url);
    return {data:'video_url=https%3A%2F%2Fexample.test%2Fone.m3u8&poster=1'};
  };
  await c.getCategory({pageId:'hot', page:2, baseUrl:'https://pb365.nl'});
  const play = await c.resolvePlayback({itemId:'12345'});
  assert.equal(play.url, 'https://example.test/one.m3u8');
  assert.deepEqual(calls,['https://hsex1.net/list-2.htm?sort=hot','https://hsex1.net/video-12345.htm']);
  assert.equal(c.baseURL({baseUrl:'https://example.test'}), 'https://example.test');
});

test('PB365 retries a transient list failure once and preserves the page number', async () => {
  const c = load('pb365-mini-library.js');
  const urls = [];
  c.Widget.http.get = async url => {
    urls.push(url);
    return urls.length === 1 ? {status:503} : {status:200, data:'<div class="thumbnail"><a href="/video-121.htm"><img src="/a.jpg"></a><h3><a>Test</a></h3></div><nav>list-3.htm</nav>'};
  };
  const page = await c.getCategory({pageId:'latest',page:2});
  assert.equal(page.hasMore, true);
  assert.deepEqual(urls, Array(2).fill('https://hsex1.net/list-2.htm?sort=new'));
});

test('PB365 can read async text and render a missing listing inside DreamBy', async () => {
  const c = load('pb365-mini-library.js');
  const markup = '<div class="thumbnail"><a href="/video-121.htm"><img src="/a.jpg"></a><h3><a>Test</a></h3></div><nav></nav>';
  let calls = 0;
  c.Widget.browser = {fetch: async () => { calls++; return {data:{html:markup}}; }};
  c.Widget.http.get = async () => ({text:async () => markup});
  assert.equal((await c.getHome({})).hero.length, 1);
  assert.equal(calls, 0);
  c.Widget.http.get = async () => ({data:'<html></html>'});
  assert.equal((await c.getHome({})).hero.length, 1);
  assert.equal(calls, 1);
});

test('YesPorn retains complete shelves and waits for media matching this detail page', async () => {
  const c = load('yesporn-mini-library.js');
  c.loadItems = async () => Array.from({length:24}, (_,i) => ({id:String(i)}));
  assert.equal((await c.getHome({})).sections[0].items.length, 24);
  assert.equal((await c.getHomeSection({sectionId:'viewed'})).items.length, 24);
  const itemId = 'https://cn.yesporn.ws/video/12345/item/';
  let request;
  c.Widget.browser = {fetch: async (url, options) => {
    request = {url,options};
    return {media:['https://example.test/12345/preview.mp4','https://example.test/123456/file.mp4','https://example.test/12345/file.mp4']};
  }};
  const result = await c.resolvePlayback({itemId});
  assert.equal(request.url, itemId);
  assert.ok(request.options.captureMedia && request.options.timeout >= 20);
  assert.equal(result.url, 'https://example.test/12345/file.mp4');
});

test('SuperPorn keeps 48 items from the same homepage after a transient error', async () => {
  const c = load('superporn-mini-library.js');
  let asked, retried;
  c.readPage = async (ctx,url) => { asked = asked || url; throw Error('timeout'); };
  c.Widget.browser = {fetch: async url => { retried = url; return {html:'<div class="thumb-video"></div>'.repeat(48)}; }};
  c.parseVideoCards = html => Array.from({length:(html.match(/thumb-video/g)||[]).length}, (_,i) => ({id:String(i)}));
  const h = await c.getHome({});
  assert.equal(retried, asked);
  assert.equal(h.sections[0].items.length, 48);
  assert.equal(h.hero.length, 6);
});

test('591AV keeps the full 24-card landing page and does not pin category navigation to page one', async () => {
  const c = load('591av-mini-library.js');
  let n = 0;
  c.fetchResponse = async () => ++n === 1 ? {status:502} : {status:200,data:'page'};
  c.parseCards = () => Array.from({length:24}, (_,i) => ({id:String(i)}));
  const shelf = (await c.getHome({})).sections[1];
  assert.equal(n, 2);
  assert.equal(shelf.items.length, 24);
  assert.equal(shelf.moreAction.page, undefined);
  assert.equal(c.rankItems([{}], 2)[0].rank, 49);
});

test('HSEX keeps 24 latest items and refreshes the original detail URL without query parameters', async () => {
  const c = load('hsex-mini-library.js');
  c.getCategory = async () => ({items:Array.from({length:24}, (_,i) => ({id:String(i)}))});
  assert.equal((await c.getHome({})).sections[0].items.length, 24);
  let request;
  c.readResponse = async (url, headers) => { request = {url, headers}; return {url,text:'<video></video>'}; };
  await c.loadDetail({}, '123');
  assert.equal(request.url, 'https://hsex.icu/video-123.htm');
  assert.equal(request.headers['Cache-Control'], 'no-cache');
});

test('sexbjcam-mini-library preserves its public DreamBy contract after the snapshot release', () => {
  const c = load('sexbjcam-mini-library.js');
  const manifest = c.getManifest();
  assert.equal(manifest.id, 'sexbjcam-mini-library');
  assert.equal(manifest.version, '1.1.11');
  assert.ok(manifest.name && manifest.title);
  assert.equal(manifest.aggregation.search, true);
  for (const entry of ['getHome','getHomeSection','getCategory','getDetail','getResourceVersions','resolvePlayback','search']) {
    assert.equal(typeof c[entry], 'function', entry);
  }
});
test('SexBJCam does not truncate shelves or discard ten new videos on later pages', async () => {
  const c = load('sexbjcam-mini-library.js');
  const items = Array.from({length:40}, (_,i) => ({id:'item-'+i}));
  c.loadSectionItems = async () => items;
  c.fetchText = async () => 'page';
  c.parseListHtml = () => items;
  assert.equal((await c.getHome({})).sections[0].items.length, 40);
  assert.equal((await c.getHomeSection({sectionId:'latest'})).items.length, 40);
  for (const page of [2,3]) {
    const result = await c.getCategory({pageId:'latest', page});
    assert.deepEqual(plain(result.items), items);
    assert.deepEqual(plain((await c.search({keyword:'sample',page})).items), items);
  }
});

test('SexBJCam reads the captured playlist from a rendered player with no static media tag', async () => {
  const c = load('sexbjcam-mini-library.js');
  const master = 'https://example.test/master.m3u8';
  c.Widget.browser = {fetch: async (url, options) => {
    assert.ok(options.captureMedia && options.captureRequests);
    return {html:'<div>player</div>',mediaRequests:[{url:master}]};
  }};
  assert.equal(await c.fetchPlayerText({}, 'https://example.test/embed/123'), master);
});

test('asmrlib preserves its public DreamBy contract after the snapshot release', () => {
  const c = load('asmrlib-mini-library.js');
  const manifest = c.getManifest();
  assert.equal(manifest.id, 'asmrlib');
  assert.equal(manifest.version, '1.2.7');
  assert.ok(manifest.name && manifest.title);
  assert.equal(manifest.aggregation.search, true);
  for (const entry of ['getHome','getHomeSection','getCategory','getDetail','getResourceVersions','resolvePlayback','search']) {
    assert.equal(typeof c[entry], 'function', entry);
  }
});
test('ASMRLIB gives slow line selection a separate bounded request before the visible player', async () => {
  const c = load('asmrlib-mini-library.js');
  let timeout;
  c.Widget.http.get = async (url,opts) => {timeout = opts.timeout; return {data:'ok',headers:{}};};
  await assert.rejects(c.asmrLineCookie('abyss','https://asmrlib.com/'),/line-selection-cookie/);
  assert.equal(timeout,9);
});

test('JAVGG shows full 112/40 shelves and defaults to vidara while keeping explicit server IDs', async () => {
  const c = load('javgg-mini-library.js');
  c.fetchText = async () => javggListHTML(Array.from({length:112}, (_,i) => 'latest-'+i));
  c.fetchSectionText = async () => javggListHTML(Array.from({length:40}, (_,i) => 'today-'+i));
  assert.equal((await c.getHome({})).sections[1].items.length, 112);
  assert.equal((await c.getHomeSection({sectionId:'popular-today'})).items.length, 40);
  const pair = c.parsePlayers(javggDetail(['f4scom','vidara']));
  const groups = c.serverGroups('https://javgg.net/jav/test/', 'Test', pair);
  assert.deepEqual(plain(groups.map(g=>g.title)), ['vidara 线路','f4scom 线路']);
  assert.equal(pair[0].lineId,'1');
  const visited = [];
  c.fetchPlaybackText = async () => javggDetail(['f4scom','vidara']);
  c.resolvePlayerMedia = async (ctx,url) => { visited.push(new URL(url).hostname); return {url:'https://cdn.test/sample.mp4'}; };
  await c.resolvePlayback({detailUrl:'https://javgg.net/jav/test/'});
  await c.resolvePlayback(groups[1].versions[0].action);
  assert.deepEqual(visited,['player2.test','player1.test']);
});
test('SuperPorn mirrors the requested page without changing cn history IDs or overriding custom sites', async () => {
  const c = load('superporn-mini-library.js');
  let calls = [];
  c.readPage = async (_, url) => {
    calls.push(url);
    if (!url.startsWith('https://www.superporn.ws/')) throw Error('timeout');
    return Array.from({length:48}, (_,i) => '<div class="thumb-video"><a class="thumb-duracion" href="https://www.superporn.ws/video/item-' + i + '"><img src="/image.jpg" alt="test"></a></div>').join('');
  };
  const q = await c.getCategory({pageId:'latest',page:2});
  assert.deepEqual(calls, ['https://cn.superporn.ws/?page=2','https://www.superporn.ws/?page=2']);
  assert.deepEqual(plain(q.items.map(x=>x.id)), Array.from({length:48},(_,i)=>'https://cn.superporn.ws/video/item-'+i));
  calls = [];
  await c.getHome({baseUrl:'https://custom.example'});
  assert.ok(calls.length && calls.every(url=>url==='https://custom.example/'));
  c.readPage = async () => { throw Error('站点触发了人机验证'); };
  await assert.rejects(c.fetchHTML({},'https://cn.superporn.ws/'), /验证/);
});

test('SuperPorn retries a transiently failed API half once, without skipping or reloading its neighbor', async () => {
  const c = load('superporn-mini-library.js'), calls = [];
  c.fetchText = async (_, url) => {
    const n = Number(new URL(url).searchParams.get('page'));
    calls.push(n);
    if (n===3 && calls.filter(x=>x===3).length===1) throw Error('HTTP 502');
    return JSON.stringify({result:'ok',showMore:true,videos:Array.from({length:24},(_,i)=>({url:'/video/'+n+'-'+i,thumb:'/image.jpg',title:'test'}))});
  };
  const q = await c.getCategory({pageId:'asian', page:2});
  assert.deepEqual(calls,[3,4,3]);
  assert.equal(q.items.length,48);
  assert.equal(q.hasMore,true);
  let n=0;
  c.fetchText = async () => { n++; throw Error('HTTP 403'); };
  await assert.rejects(c.fetchCategoryPayload({},'https://example.org',1), /403/);
  assert.equal(n,1);
});
test('ASMRLIB ignores premature host callbacks without spinning or skipping async playback work', async () => {
  let ticks = 0;
  const c = load('asmrlib-mini-library.js', {setTimeout(fn){ ticks++; fn(); return ticks; }});
  for (const stage of ['line-selection','visible-capture']) {
    const result = await c.asmrBounded(stage, 10, () => new Promise(resolve => setTimeout(()=>resolve('done'),15)));
    assert.equal(result,'done');
  }
  assert.equal(ticks,4);
});

test('ASMRLIB lazy cards use their own tag, preserve order and keep a failed tag accessible', async () => {
  const c=load('asmrlib-mini-library.js');
  let active=0, max=0, fail=false;
  c.asmrHTTP=async url=>{
    active++; max=Math.max(max,active);
    await new Promise(resolve=>setTimeout(resolve,2));
    active--;
    const tag=new URL(url).pathname.split('/').pop();
    if(fail && tag==='Record') throw Error('offline');
    return tag;
  };
  c.asmrParseList=tag=>Array.from({length:12},(_,i)=>({id:tag+i,poster:tag+'-poster',imageHeaders:{Referer:tag}}));
  const h=await c.getHome();
  assert.equal(h.sections[0].items.length,12);
  assert.equal(h.sections[1].lazy,true);
  const shelf=await c.getHomeSection(h.sections[1].loadAction);
  assert.equal(shelf.items.length,7);
  assert.equal(shelf.style,'discover.annualListPreview');
  for(const card of shelf.items) {
    const tag=card.action.pageId;
    assert.equal(card.poster,tag+'-poster');
    assert.equal(card.imageHeaders.Referer,tag);
    assert.deepEqual(plain(card.previewItems.map(x=>x.id)),[tag+'0',tag+'1',tag+'2']);
  }
  fail=true;
  const degraded=await c.getHomeSection({sectionId:'categories'});
  assert.equal(max,3);
  assert.equal(degraded.style,'discover.annualCategories');
  assert.equal(degraded.items.length,7);
  assert.equal(degraded.items[1].action.pageId,'Record');
  assert.equal(degraded.items[1].poster,undefined);
  assert.equal(degraded.items[2].poster,'R18-poster');
});
test('Madou ignores a one-frame VOD across quality discovery, explicit selection and redirected variants', async () => {
  const c=load('madou8-domestic-mini-library.js');
  const tiny='#EXTM3U\n#EXTINF:0.040000,\na.ts\n#EXT-X-ENDLIST\n';
  const lines=[{url:'https://cdn.test/360p/a.m3u8'},{url:'https://cdn.test/720p/b.m3u8'}];
  c.fetchHlsText=async(_,url)=>url.includes('360p')?tiny:media;
  assert.deepEqual(plain((await c.discoverVariants({},lines,'')).map(x=>x.height)),[720]);
  for(const q of [0,360,720]) assert.equal((await c.chooseStream({},lines,q,'')).url,lines[1].url);
  await assert.rejects(c.chooseStream({},[lines[0]],0,''),/极短/);
  c.fetchHlsText=async(_,url)=>url.includes('master')?master:url.includes('1080')?tiny:media;
  assert.equal((await c.chooseStream({},[{url:'https://cdn.test/master.m3u8'}],1080,'')).height,720);
  assert.equal(c.usableMedia(tiny.replace('0.040000','1.25')),true);
  assert.equal(c.usableMedia('#EXTM3U\n#EXTINF:5,\n#EXT-X-ENDLIST'),false);
});

test('Madou refuses tiny backup playlists and never sends a healthy selection to the private relay',async()=>{
  const c=load('madou8-domestic-mini-library.js');
  const ctx={itemId:'https://madou8.pw/video/vid/123',videoUid:'test',rouBackupOrigin:'https://example.test'};
  let calls=0;
  c.fetchStreamInfo=async()=>({playlist:[{url:'https://rou666.net/api/hls/abcdef1234567'}]});
  c.Widget.http.get=async()=>{calls++;return {data:'#EXTM3U\n#EXTINF:0.04,\na.ts\n#EXT-X-ENDLIST\n'};};
  c.fetchHlsText=async()=>media;
  await c.resolvePlayback(ctx);
  assert.equal(calls,0);
  c.fetchHlsText=async()=>{throw Error('timeout')};
  await assert.rejects(c.resolvePlayback(ctx));
  assert.equal(calls,1);
});

test('Madou expanded shelves preserve all 24 source cards independently of preview caps',async()=>{
  const c=load('madou8-domestic-mini-library.js');
  const cards=Array.from({length:24},(_,i)=>({id:String(i),poster:'https://example.test/'+i}));
  c.fetchText=async()=>''; c.parseCards=c.parseHomeSectionCards=()=>cards;
  const h=await c.getHome({});
  assert.equal(h.sections[1].items.length,24);
  assert.equal(h.sections[0].items[0].previewItems.length,3);
  const s=await c.getHomeSection(JSON.stringify(h.sections[2].loadAction));
  assert.equal(s.id,'hot-month');
  assert.equal(s.items.length,24);
});
test('Madou retries only the one eligible failed gateway after ruling out a placeholder and all viable direct lines',async()=>{
  const c=load('madou8-domestic-mini-library.js');
  const ctx={itemId:'https://madou8.pw/video/vid/123',videoUid:'test'};
  let urls=['https://cdn.test/360p/a.m3u8','https://rou666.net/api/hls/abcde12345678?unused=test'];
  c.fetchStreamInfo=async()=>({playlist:urls.map(url=>({url}))});
  let backups=0;
  c.Widget.http.get=async(url,opts)=>{
    assert.equal(url,'https://example.test/hls/abcde12345678/index.m3u8');
    assert.deepEqual(Object.keys(opts.headers),['Accept']);
    backups++;return {data:media};
  };
  c.fetchHlsText=async(_,url)=>{
    if(url.includes('360p'))return '#EXTM3U\n#EXTINF:0.04,\na.ts\n#EXT-X-ENDLIST';
    if(url.includes('rou666'))throw Error('timeout');
    return media;
  };
  await assert.rejects(c.resolvePlayback(ctx));
  assert.equal(backups,0);
  ctx.rouBackupOrigin='https://example.test';
  const r=await c.resolvePlayback(ctx);
  assert.equal(r.url,'https://example.test/hls/abcde12345678/index.m3u8');
  assert.equal(backups,1);
  urls.push('https://cdn.test/720p/b.m3u8');
  assert.equal((await c.resolvePlayback(ctx)).url,urls[2]);
  assert.equal(backups,1);
});
