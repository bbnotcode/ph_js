/*
 * 爱壹帆（iyf.tv）Dreamby / baiPlay 自定义媒体库
 * 仅使用站点匿名公开提供的内容与 576P 播放线路；不绕过会员权限。
 */

const IYF_BASE = 'https://www.iyf.tv';
const IYF_MVIEW = 'https://mview.iyf.tv';
const IYF_API = 'https://m10.iyf.tv';
const IYF_RANK = 'https://rankv21.iyf.tv';
const IYF_UPLOAD = 'https://upload.iyf.tv';
const IYF_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const IYF_HEADERS = { 'User-Agent': IYF_UA, Referer: IYF_BASE + '/', Accept: 'application/json,text/plain,*/*' };
const IYF_IMAGE_HEADERS = { 'User-Agent': IYF_UA, Referer: IYF_BASE + '/' };
const IYF_CATEGORIES = [
  { id: 'movie', title: '电影', cid: '0,1,3', key: 'filmList', kind: 'long' },
  { id: 'drama', title: '电视剧', cid: '0,1,4', key: 'tvList', kind: 'long' },
  { id: 'variety', title: '综艺', cid: '0,1,5', key: 'varietyList', kind: 'long' },
  { id: 'anime', title: '动漫', cid: '0,1,6', key: 'animeList', kind: 'long' },
  { id: 'short', title: '短剧', cid: '0,1,8', key: 'shortList', kind: 'long' },
  { id: 'sport', title: '体育', cid: '0,1,95', key: 'sportList', kind: 'long' },
  { id: 'documentary', title: '纪录片', cid: '0,1,7', key: 'documentaryList', kind: 'long' },
  { id: 'chinese', title: '华人', key: 'chineseList', kind: 'short' },
  { id: 'game', title: '游戏', key: 'gamesList', kind: 'short' },
  { id: 'news', title: '新闻', key: 'newsList', kind: 'short' },
  { id: 'yule', title: '娱乐', key: 'yuleList', kind: 'short' },
  { id: 'life', title: '生活', key: 'lifeList', kind: 'short' },
  { id: 'music', title: '音乐', key: 'musicList', kind: 'short' },
  { id: 'fashion', title: '时尚', key: 'fashionList', kind: 'short' },
  { id: 'tech', title: '科技', key: 'techList', kind: 'short' }
];

const WidgetMetadata = {
  id: 'iyf-tv-v2', name: '爱壹帆 V2-Alan', title: '爱壹帆 V2-Alan', version: '2.3.3', author: 'Alan huang',
  logo: 'https://static.iyf.tv/images/iyf.tvgl.png?v=8', icon: 'https://static.iyf.tv/images/iyf.tvgl.png?v=8',
  capabilities: { home: true, category: true, detail: true, search: true, resourceVersions: true, playback: true, resourceMatching: false },
  aggregation: { search: true, playbackHistory: true, resourceMatching: false },
  parameters: []
};

function getManifest() { return WidgetMetadata; }
function iyfText(v, fallback) { return v === undefined || v === null ? (fallback || '') : String(v); }
function iyfNum(v, fallback) { const n = Number(v); return Number.isFinite(n) ? n : (fallback || 0); }
function iyfCtx(input) {
  let value = input;
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch (_) { value = {}; } }
  value = value && typeof value === 'object' ? value : {};
  return Object.assign({}, value.parameters || {}, value.settings || {}, value.config || {}, value.params || {}, value.pagination || {}, value.pageInfo || {}, value);
}
function iyfPick(input, keys, fallback) { const c = iyfCtx(input); for (const k of keys) if (c[k] !== undefined && c[k] !== null && c[k] !== '') return c[k]; return fallback; }
function iyfPage(input) { return Math.max(1, Math.floor(iyfNum(iyfPick(input, ['page', 'pg', 'currentPage', 'pageNumber', 'pageIndex'], 1), 1))); }
function iyfUnwrap(value) {
  if (typeof value === 'string') return value;
  if (!value) return '';
  if (typeof value.body === 'string') return value.body;
  if (typeof value.responseBody === 'string') return value.responseBody;
  if (typeof value.data === 'string') return value.data;
  try { return JSON.stringify(value); } catch (_) { return ''; }
}
function iyfBytesToText(value) {
  let bytes = null;
  if (typeof ArrayBuffer !== 'undefined') {
    if (value instanceof ArrayBuffer) bytes = new Uint8Array(value);
    else if (typeof ArrayBuffer.isView === 'function' && ArrayBuffer.isView(value)) bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (!bytes && Array.isArray(value)) bytes = value;
  if (!bytes && value && Array.isArray(value.bytes)) bytes = value.bytes;
  if (!bytes && value && Array.isArray(value.data)) bytes = value.data;
  if (!bytes) return '';
  if (typeof TextDecoder !== 'undefined') { try { return new TextDecoder('utf-8').decode(bytes); } catch (_) {} }
  let encoded = '';
  for (let i = 0; i < bytes.length; i++) encoded += '%' + ('0' + (Number(bytes[i]) & 255).toString(16)).slice(-2);
  try { return decodeURIComponent(encoded); } catch (_) { return String.fromCharCode.apply(null, bytes); }
}
async function iyfResponseJSON(value, depth) {
  const level = depth || 0;
  if (level > 6) throw new Error('响应嵌套层级过深');
  if (value && typeof value.json === 'function') { try { return await value.json(); } catch (_) {} }
  if (value && typeof value.text === 'function') value = await value.text();
  const byteText = iyfBytesToText(value);
  if (byteText) value = byteText;
  if (typeof value === 'string') {
    const text = value.trim().replace(/^\uFEFF/, '');
    if (!text) throw new Error('响应为空');
    try { return JSON.parse(text); }
    catch (_) { throw new Error('响应不是 JSON'); }
  }
  if (!value || typeof value !== 'object') throw new Error('响应类型为 ' + typeof value);
  // 站点原始结构：{ ret, data: { code, info } }
  if (value.ret !== undefined && value.data !== undefined) return value;
  if (value.detailInfo || Array.isArray(value.list)) return { ret: 200, data: value };
  if (value.data && typeof value.data === 'object' && (value.data.code !== undefined || Array.isArray(value.data.info))) return value;
  // 某些 Dreamby HTTP 实现直接返回站点的 data 字段。
  if (value.code !== undefined || Array.isArray(value.info)) return { ret: 200, data: value };
  const candidates = ['responseBody', 'body', 'data', 'result', 'response'];
  for (const key of candidates) {
    if (value[key] !== undefined && value[key] !== value) {
      try { return await iyfResponseJSON(value[key], level + 1); } catch (_) {}
    }
  }
  // 部分 iOS 桥接 Data 对象没有可枚举字节，但 toString() 会给出正文。
  if (typeof value.toString === 'function') {
    try {
      const converted = value.toString();
      if (converted && converted !== '[object Object]' && converted !== String(value.constructor || '')) return await iyfResponseJSON(converted, level + 1);
    } catch (_) {}
  }
  for (const method of ['utf8String', 'stringValue', 'string', 'asString']) {
    if (typeof value[method] === 'function') {
      try { const converted = await value[method](); if (converted) return await iyfResponseJSON(converted, level + 1); } catch (_) {}
    } else if (typeof value[method] === 'string' && value[method]) {
      try { return await iyfResponseJSON(value[method], level + 1); } catch (_) {}
    }
  }
  throw new Error('无法识别响应字段：' + Object.keys(value).slice(0, 8).join(','));
}
async function iyfHTTPJSON(url, headers) {
  const options = { headers: Object.assign({}, IYF_HEADERS, headers || {}) };
  const attempts = [];
  if (typeof Widget !== 'undefined' && Widget.http) {
    if (typeof Widget.http.request === 'function') attempts.push({ name: 'Widget.http.request', run: () => Widget.http.request(Object.assign({ url, method: 'GET', timeout: 20 }, options)) });
    if (typeof Widget.http.get === 'function') attempts.push({ name: 'Widget.http.get', run: () => Widget.http.get(url, Object.assign({ timeout: 20 }, options)) });
  }
  if (typeof $http !== 'undefined') {
    if (typeof $http.request === 'function') attempts.push({ name: '$http.request', run: () => $http.request(Object.assign({ url, method: 'GET', timeout: 20 }, options)) });
    if (typeof $http.get === 'function') attempts.push({ name: '$http.get', run: () => $http.get(url, Object.assign({ timeout: 20 }, options)) });
  }
  if (typeof fetch === 'function') attempts.push({ name: 'fetch', run: () => fetch(url, { method: 'GET', headers: options.headers }) });
  if (!attempts.length) throw new Error('当前环境没有可用的 HTTP 客户端');
  const errors = [];
  for (const attempt of attempts) {
    try { return await iyfResponseJSON(await attempt.run()); }
    catch (error) { errors.push(attempt.name + '=' + iyfText(error && error.message, error)); }
  }
  throw new Error(errors.join('；'));
}
async function iyfJSON(url) {
  let json; try { json = await iyfHTTPJSON(url); } catch (error) { throw new Error('爱壹帆 V2：接口响应解析失败；' + iyfText(error && error.message, '未知格式')); }
  const data = json && json.data;
  if (!data || data.code !== 0) throw new Error('爱壹帆：' + iyfText(data && data.msg, '接口请求失败'));
  return Array.isArray(data.info) ? data.info : [];
}
function iyfEncode(row) {
  const isShort = !!row.__short || (!row.atypeName && !!row.key && iyfText(row.key).length > 16);
  const meta = { k: row.key || row.contxt || row.link || row.listPath, t: row.title, p: row.image || row.imgPath || row.img || row.verticalImg, y: row.year || row.published || (row.postTime || '').slice(0, 4), a: row.atypeName || row.channel || (isShort ? '小视频' : ''), g: row.cidMapper || (Array.isArray(row.tags) ? row.tags.join(',') : row.cid), r: row.regional, l: row.lang || row.language, s: row.score || row.rating, z: row.lastName, d: row.contxt && row.key ? row.contxt : '', c: row.videoClassID, n: isShort ? 1 : 0 };
  return 'iyf:' + encodeURIComponent(JSON.stringify(meta));
}
function iyfDecode(id) {
  const raw = iyfText(id);
  if (raw.indexOf('iyf:') !== 0) return { k: raw };
  try { return JSON.parse(decodeURIComponent(raw.slice(4))); } catch (_) { return { k: raw.slice(4) }; }
}
function iyfType(row) { return /电视剧|动漫|综艺|剧/.test(iyfText(row.atypeName || row.a)) || row.isSerial ? 'series' : 'movie'; }
function iyfRating(row) { const n = iyfNum(row.score || row.rating || row.s); return n > 10 ? n / 100 : n; }
function iyfItem(row, rank) {
  const key = row.key || row.contxt || row.link || row.listPath;
  if (!key || !row.title) return null;
  const poster = row.image || row.imgPath || row.verticalImg || row.img || '';
  const type = iyfType(row);
  return { id: iyfEncode(row), sourceId: key, title: row.title, type, poster, backdrop: poster, year: iyfNum(row.year || row.published || (row.postTime || '').slice(0, 4)), rating: iyfRating(row), overview: row.contxt && row.key ? row.contxt : '', remarks: row.lastName || row.vipResource || row.lastseconds || '', subtitle: [row.regional, row.lang || row.language, row.cid, row.nickName].filter(Boolean).join(' · '), rank: rank || undefined, aspectRatio: row.__short ? '16:9' : '2:3', imageHeaders: IYF_IMAGE_HEADERS, posterHeaders: IYF_IMAGE_HEADERS, backdropHeaders: IYF_IMAGE_HEADERS, action: { type: 'detail', itemId: iyfEncode(row) } };
}
async function iyfHomeData() {
  const main = (await iyfJSON(IYF_API + '/v3/home/getAllVideo?cinema=1&set=1&size=13&isTopic=1&cacheable=1'))[0] || {};
  let upload = {}, ranks = [], banners = [];
  try { upload = (await iyfJSON(IYF_UPLOAD + '/api/home/getAllVideo?cinema=1&set=0&size=16&cacheable=1'))[0] || {}; } catch (_) {}
  try { ranks = await iyfJSON(IYF_RANK + '/api/list/getAllHotVideoTop?cinema=1&pageSize=10&cacheable=1'); } catch (_) {}
  try { banners = await iyfJSON(IYF_API + '/v3/home/getflashbanner?cinema=1&region=GL.&cid=0,1&size=8&cacheable=1'); } catch (_) {}
  return { main, upload, ranks, banners };
}
function iyfRowsFor(data, cat) {
  const source = cat.kind === 'short' ? data.upload : data.main;
  return Array.isArray(source[cat.key]) ? source[cat.key].map(row => cat.kind === 'short' ? Object.assign({ __short: true }, row) : row) : [];
}
function iyfSection(cat, rows, style, rank) {
  const items = rows.map((row, i) => iyfItem(row, rank ? i + 1 : 0)).filter(Boolean);
  return { id: cat.id + (rank ? '-rank' : ''), title: cat.title + (rank ? '·排行榜' : ''), style: style || (cat.kind === 'short' ? 'discover.spotlight' : 'discover.standard'), lazy: false, items, moreAction: { type: 'category', pageId: cat.id + (rank ? '-rank' : ''), title: rank ? cat.title + '·排行榜' : cat.title, itemAspectRatio: cat.kind === 'short' ? '16:9' : '2:3' } };
}

async function getHome() {
  const data = await iyfHomeData(); const sections = [];
  const lookup = {};
  for (const cat of IYF_CATEGORIES) for (const row of iyfRowsFor(data, cat)) lookup[row.key || row.contxt || row.link] = row;
  const newsCat = IYF_CATEGORIES.find(cat => cat.id === 'news'); const todayRows = newsCat ? iyfRowsFor(data, newsCat) : [];
  if (todayRows.length) sections.push({ id: 'today-hot', title: '今日热点', style: 'discover.spotlight', lazy: false, items: todayRows.map(iyfItem).filter(Boolean), moreAction: { type: 'category', pageId: 'news', title: '新闻', itemAspectRatio: '16:9' } });
  for (const cat of IYF_CATEGORIES) {
    const rows = iyfRowsFor(data, cat);
    if (rows.length) sections.push(iyfSection(cat, rows));
    if (['movie', 'drama', 'variety', 'anime'].includes(cat.id)) {
      const rankBlock = data.ranks.find(block => block && block.cid === cat.cid);
      const rankRows = ((rankBlock && rankBlock.rankList) || []).map(row => Object.assign({}, lookup[row.link] || {}, row, { key: row.link, atypeName: cat.title })).filter(row => row.key && row.title);
      if (rankRows.length) sections.push(iyfSection(cat, rankRows, 'discover.ranked', true));
    }
  }
  const hero = data.banners.filter(row => row && row.isPlay && row.listPath && (row.image || row.img)).map(row => iyfItem({ key: row.listPath, title: row.title, image: row.image || row.img, atypeName: '电影', lastName: row.subTitle })).filter(Boolean);
  return { pageType: 'home', id: 'iyf-home', title: '爱壹帆 V2-Alan', heroAspectRatio: '16:9', hero, sections };
}
async function getHomeSection(input) {
  const id = iyfText(iyfPick(input, ['sectionId', 'id', 'pageId'], 'movie'));
  if (id === 'today-hot') return (await getHome()).sections.find(s => s.id === id) || { id, items: [] };
  const rank = /-rank$/.test(id); const cat = IYF_CATEGORIES.find(c => c.id === id.replace(/-rank$/, '')) || IYF_CATEGORIES[0];
  try {
    const data = await iyfHomeData();
    if (!rank) return iyfSection(cat, iyfRowsFor(data, cat));
    const lookup = {}; for (const row of iyfRowsFor(data, cat)) lookup[row.key] = row;
    const block = data.ranks.find(entry => entry && entry.cid === cat.cid); const rows = ((block && block.rankList) || []).map(row => Object.assign({}, lookup[row.link] || {}, row, { key: row.link, atypeName: cat.title })).filter(row => row.key && row.title);
    return iyfSection(cat, rows, 'discover.ranked', true);
  }
  catch (e) { return { id: cat.id, title: cat.title, style: 'discover.standard', lazy: false, subtitle: iyfText(e.message, '加载失败'), items: [] }; }
}
function iyfDecodeHTML(text) { return iyfText(text).replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))); }
function iyfStripHTML(text) { return iyfDecodeHTML(iyfText(text).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()); }
function iyfRenderedCategoryRows(text, cat) {
  const source = iyfText(text).replace(/\\\//g, '/'); const rows = [], seen = [];
  const linkRe = cat.kind === 'short' ? /(?:href|url)=["'](?:https?:\/\/www\.iyf\.tv)?\/watch\?v=([A-Za-z0-9]{16,32})[^"']*["']/gi : /(?:href|url)=["'](?:https?:\/\/www\.iyf\.tv)?\/play\/([A-Za-z0-9]{8,16})[^"']*["']/gi;
  let match;
  while ((match = linkRe.exec(source))) {
    const key = match[1]; if (seen.includes(key)) continue;
    const start = Math.max(0, match.index - 1200), end = Math.min(source.length, match.index + 1800), block = source.slice(start, end);
    const titles = []; const anchorRe = /<a\b([^>]+)>([\s\S]*?)<\/a>/gi; let anchor;
    while ((anchor = anchorRe.exec(block))) { if (anchor[1].indexOf(key) < 0) continue; const title = iyfStripHTML(anchor[2]); if (title && title.length > 1 && title.length < 100 && !/^\d+(?:\.\d+)?$/.test(title)) titles.push(title); }
    const images = []; const imageRe = /(?:src|data-src|data-original)=["'](https?:\/\/[^"']+\.(?:jpg|jpeg|png|gif)(?:\?[^"']*)?)["']/gi; let image;
    while ((image = imageRe.exec(block))) if (/static\.iyf\.tv|pptstatic\.iyf\.tv/i.test(image[1])) images.push(image[1]);
    const title = titles.sort((a, b) => b.length - a.length)[0]; if (!title) continue;
    seen.push(key); rows.push({ key, title, image: images[images.length - 1] || images[0] || '', atypeName: cat.kind === 'short' ? '小视频' : cat.title, __short: cat.kind === 'short' });
  }
  return rows;
}
function iyfTotalFromRendered(text) { const match = iyfStripHTML(text).match(/共有\s*([\d,]+)\s*个(?:筛选|搜索)结果/); return match ? iyfNum(match[1].replace(/,/g, '')) : 0; }
function iyfCapturedListURL(text) {
  const source = iyfDecodeHTML(iyfText(text)).replace(/\\u0026/gi, '&').replace(/\\\//g, '/');
  const match = source.match(/https?:\/\/[A-Za-z0-9.-]+\.iyf\.tv\/(?:api|v3)\/list\/(?:Search|search)\?[^\s"'<>]+/i);
  return match ? match[0].replace(/[),;\]}]+$/, '') : '';
}
async function iyfBrowserURL(url, options) {
  if (typeof Widget === 'undefined' || !Widget.browser || typeof Widget.browser.fetch !== 'function') throw new Error('爱壹帆：当前 Dreamby 版本不支持站点浏览器');
  const result = await Widget.browser.fetch(url, Object.assign({ visible: false, timeout: 12, timeoutSeconds: 12, waitAfterLoad: 2.5, waitForAny: true, captureRequests: true, headers: IYF_HEADERS }, options || {}));
  return { url, result, text: iyfBrowserResultText(result) };
}
async function getCategory(input) {
  const id = iyfText(iyfPick(input, ['pageId', 'categoryId', 'id'], 'movie'));
  if (/-rank$/.test(id)) {
    const section = await getHomeSection({ sectionId: id });
    return { ...section, pageType: 'category', page: 1, hasMore: false, total: section.items.length };
  }
  const cat = IYF_CATEGORIES.find(c => c.id === id) || IYF_CATEGORIES[0];
  const page = iyfPage(input), size = 36, short = cat.kind === 'short';
  const endpoint = (short ? IYF_UPLOAD : IYF_API) + '/api/list/Search?cinema=1&page=' + page +
    '&size=' + size + '&orderby=0&desc=1&cid=' + (short ? cat.id : cat.cid) +
    '&isserial=-1&isIndex=-1&isfree=-1&isVertical=-1';
  const block = (await iyfJSON(endpoint))[0] || {};
  if (!Array.isArray(block.result)) throw new Error('爱壹帆分类加载失败：' + cat.title);
  const items = block.result.map(row => iyfItem(short ? { ...row, __short: true } : row)).filter(Boolean);
  const total = iyfNum(block.recordcount, 0);
  const hasMore = !!items.length && (total ? page * size < total : items.length >= size);
  return { pageType: 'category', id: cat.id, title: cat.title, style: 'media.posterGrid',
    itemAspectRatio: short ? '16:9' : '2:3', page, nextPage: hasMore ? page + 1 : undefined,
    limit: size, total, pagecount: total ? Math.ceil(total / size) : undefined, hasMore, items };
}
async function search(input) {
  const query = iyfText(iyfPick(input, ['query', 'keyword', 'text', 'q'], '')).trim(); const page = iyfPage(input);
  if (!query) return { pageType: 'search', id: 'iyf-search', title: '搜索', keyword: '', page, hasMore: false, items: [] };
  const url = IYF_RANK + '/v3/list/briefsearch?tags=' + encodeURIComponent(query) + '&orderby=4&page=' + page + '&size=36&desc=1&isserial=-1';
  const info = await iyfJSON(url); const block = info[0] || {}; const rows = Array.isArray(block.result) ? block.result : []; const total = iyfNum(block.recordcount, rows.length);
  return { pageType: 'search', id: 'iyf-search:' + query, title: '搜索：' + query, keyword: query, itemAspectRatio: '2:3', page, nextPage: page * 36 < total ? page + 1 : undefined, total, hasMore: page * 36 < total, items: rows.map(iyfItem).filter(Boolean) };
}

function iyfBrowserResultText(result) { try { return [iyfUnwrap(result), JSON.stringify(result)].join('\n'); } catch (_) { return iyfUnwrap(result); } }
function iyfPageURL(key, short) {
  return (short ? IYF_BASE + '/watch?v=' : IYF_MVIEW + '/play/') + encodeURIComponent(key);
}
async function iyfBrowserPage(key, captureMedia, isShort) {
  return iyfBrowserURL(iyfPageURL(key, isShort), { visible: false, timeout: 16, timeoutSeconds: 16,
    waitAfterLoad: 3, waitForAny: !captureMedia, waitForMediaSource: !!captureMedia,
    captureRequests: true, captureMedia: !!captureMedia });
}
async function iyfPlaybackCapture(key, visible, short) {
  if (typeof Widget === 'undefined' || !Widget.browser || typeof Widget.browser.fetch !== 'function') throw new Error('当前 Dreamby 版本不支持站点浏览器');
  const page = iyfPageURL(key, short);
  const options = visible ? { visible: true, timeout: 26, waitAfterLoad: 9, captureRequests: true } :
    { visible: false, timeout: 22, waitAfterLoad: 6, waitForMediaSource: true, captureRequests: true, captureMedia: true };
  const result = await Widget.browser.fetch(page, options);
  return { url: page, result };
}
function iyfEpisodeKeys(text, current, max) {
  const out = [current], re = /(?:https?:\\?\/\\?\/www\.iyf\.tv)?\\?\/play\\?\/([A-Za-z0-9]{8,16})/g; let m;
  while ((m = re.exec(text))) if (!out.includes(m[1])) out.push(m[1]);
  return max > 0 ? out.slice(0, max) : out.slice(0, 80);
}
function iyfPublicVersion(itemId, episodeId) { return { id: 'public-576', name: '标清 576P', subtitle: '匿名公开线路 · 播放时即时解析', container: 'm3u8', default: true, action: { type: 'play', itemId, episodeId: episodeId || undefined, versionId: 'public-576' } }; }
async function getDetail(input) {
  const itemId = iyfText(iyfPick(input, ['itemId', 'id'], '')); const meta = iyfDecode(itemId); if (!meta.k) throw new Error('爱壹帆详情：缺少内容 ID');
  const type = iyfType(meta); let episodes = [];
  if (type === 'series') {
    try { const page = await iyfBrowserPage(meta.k, false, false); const expected = iyfNum((iyfText(meta.z).match(/\d+/) || [])[0]); episodes = iyfEpisodeKeys(page.text, meta.k, expected).map((key, i) => ({ id: key, title: String(i + 1).padStart(2, '0'), episodeNumber: i + 1, action: { type: 'play', itemId, episodeId: key, versionId: 'public-576' } })); } catch (_) { episodes = [{ id: meta.k, title: '第 1 集', episodeNumber: 1, action: { type: 'play', itemId, episodeId: meta.k, versionId: 'public-576' } }]; }
  }
  return { pageType: 'detail', id: itemId, sourceId: meta.k, type, title: meta.t || meta.k, year: iyfNum(meta.y), poster: meta.p || '', backdrop: meta.p || '', detailImageAspectRatio: '2:3', imageHeaders: IYF_IMAGE_HEADERS, posterHeaders: IYF_IMAGE_HEADERS, backdropHeaders: IYF_IMAGE_HEADERS, overview: meta.d || '', rating: iyfRating(meta), genres: iyfText(meta.g).split(/[,|]/).filter(Boolean), cast: [], seasons: type === 'series' ? [{ id: 'season-1', title: '选集', seasonNumber: 1, episodes }] : [], recommendations: [], resourceGroups: type === 'movie' ? [{ id: 'public', title: '公开线路', versions: [iyfPublicVersion(itemId)] }] : [] };
}
async function getResourceVersions(input) {
  const itemId = iyfText(iyfPick(input, ['itemId', 'id'], '')); const meta = iyfDecode(itemId); const episodeId = iyfText(iyfPick(input, ['episodeId'], '')) || meta.k;
  if (!meta.k) throw new Error('爱壹帆资源：缺少内容 ID');
  return { itemId, episodeId, groups: [{ id: 'public', title: '公开线路', versions: [iyfPublicVersion(itemId, episodeId)] }] };
}
function iyfMediaCandidates(result) {
  const found = [], seen = [];
  function walk(v) {
    if (typeof v === 'string') { const re = /https?:\\?\/\\?\/[^\s"'<>]+(?:\.m3u8|\.mp4)(?:\?[^\s"'<>]*)?/gi; let m; while ((m = re.exec(v))) { const u = m[0].replace(/\\\//g, '/').replace(/[),;\]}]+$/, ''); if (!found.includes(u) && !/empty2\.mp4|pptstatic|global-cdn\.me/i.test(u)) found.push(u); } return; }
    if (!v || typeof v !== 'object' || seen.includes(v)) return; seen.push(v); if (Array.isArray(v)) return v.forEach(walk); Object.keys(v).forEach(k => walk(v[k]));
  }
  walk(result); return found;
}
async function iyfPublicStream(key, short) {
  const mediaKey = encodeURIComponent(key);
  if (short) {
    const info = (await iyfJSON(IYF_UPLOAD + '/api/video/play?cinema=1&id=' + mediaKey +
      '&a=1&device=1&ispath=true&alluser=1'))[0];
    if (!info || Number(info.charge) > 0) return '';
    const paths = (info.flvPathList || []).filter(x => !x.isVip && !x.isLimit);
    return iyfMediaCandidates(paths)[0] || '';
  }
  const base = 'https://api.iyf.tv/api/video/';
  const detail = await iyfHTTPJSON(base + 'videodetails?mediaKey=' + mediaKey);
  const video = detail.data && detail.data.detailInfo;
  if (!video || !video.uniqueID || video.isVip || Number(video.charge) > 0) return '';
  const playback = await iyfHTTPJSON(base + 'getplaydata?mediaKey=' + mediaKey +
    '&videoId=' + encodeURIComponent(video.uniqueID) + '&videoType=' + encodeURIComponent(video.videoType || 0) + '&liveLine=');
  const list = (playback.data && playback.data.list) || [];
  const entry = list.find(x => Number(x.resolution) === 576 && !x.isVip && !x.isLimit && x.mediaUrl);
  return entry ? iyfMediaCandidates(entry.mediaUrl)[0] || '' : '';
}
async function resolvePlayback(input) {
  const itemId = iyfText(iyfPick(input, ['itemId', 'id'], '')); const meta = iyfDecode(itemId); const key = iyfText(iyfPick(input, ['episodeId', 'playId'], '')) || meta.k;
  if (!key) throw new Error('爱壹帆播放：缺少内容或选集 ID');
  let candidates = [];
  try {
    const stream = await iyfPublicStream(key, meta.n);
    if (stream) candidates.push(stream);
  } catch (_) { /* Try the browser if the public API is unavailable. */ }
  for (const visible of [false, true]) {
    if (candidates.length) break;
    try {
      const capture = await iyfPlaybackCapture(key, visible, meta.n);
      candidates = iyfMediaCandidates(capture.result);
      if (candidates.length) break;
    } catch (_) {
      if (visible) throw new Error('爱壹帆：站点播放页暂时不可用');
    }
  }
  const url = candidates.find(u => /chunklist\.m3u8/i.test(u)) || candidates.find(u => /\.m3u8(?:[?#]|$)/i.test(u)) || candidates[0];
  if (!url) throw new Error('爱壹帆：未获取到公开播放地址');
  const hls = /\.m3u8(?:[?#]|$)/i.test(url); return { url, container: hls ? 'm3u8' : 'mp4', headers: { 'User-Agent': IYF_UA, Referer: iyfPageURL(key, meta.n), Accept: '*/*' }, startPositionSeconds: 0, isLive: false, streamKind: hls ? 'hls' : 'file' };
}

const IYF_EXPORTS = { WidgetMetadata, getManifest, getHome, getHomeSection, getCategory, getDetail, getResourceVersions, resolvePlayback, search };
if (typeof globalThis !== 'undefined') Object.keys(IYF_EXPORTS).forEach(k => { globalThis[k] = IYF_EXPORTS[k]; });
if (typeof module !== 'undefined' && module.exports) module.exports = IYF_EXPORTS;
