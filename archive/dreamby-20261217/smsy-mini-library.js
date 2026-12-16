/**
 * SM绳艺 - Dreamby / baiPlay 自定义媒体库
 * Source: https://smsy.lat/
 * @author Alan huang
 * @version 3.0.0
 */

const SMSY_BASE = 'https://smsy.lat';
const SMSY_PLAYER_BASE = 'https://bysetayico.com';
const SMSY_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const SMSY_LOGO = SMSY_BASE + '/favicon.ico';
const SMSY_CATEGORIES = [
  { id: 'latest', title: '最新更新', path: '/' },
  { id: '捆绑', title: '捆绑', path: '/tags/%E6%8D%86%E7%BB%91' },
  { id: '调教', title: '调教', path: '/tags/%E8%B0%83%E6%95%99' },
  { id: '束缚', title: '束缚', path: '/tags/%E6%9D%9F%E7%BC%9A' },
  { id: '绳艺', title: '绳艺', path: '/tags/%E7%BB%B3%E8%89%BA' },
  { id: 'SM', title: 'SM', path: '/tags/SM' },
  { id: '黑丝', title: '黑丝', path: '/tags/%E9%BB%91%E4%B8%9D' },
  { id: '白丝', title: '白丝', path: '/tags/%E7%99%BD%E4%B8%9D' }
];

function smsyCtx(input) {
  if (typeof input === 'string') {
    try { input = JSON.parse(input); } catch (_) { return {}; }
  }
  return input && typeof input === 'object' ? input : {};
}

function smsyPick(input, names, fallback) {
  const ctx = smsyCtx(input);
  const roots = [ctx, ctx.params, ctx.config, ctx.settings, ctx.parameters, ctx.pagination, ctx.pageInfo];
  for (let r = 0; r < roots.length; r += 1) {
    const root = roots[r];
    if (!root) continue;
    for (let i = 0; i < names.length; i += 1) {
      const value = root[names[i]];
      if (value !== undefined && value !== null && String(value).trim() !== '') return value;
    }
  }
  return fallback;
}

function smsyText(value) { return value === undefined || value === null ? '' : String(value).trim(); }
function smsyPage(value) {
  const page = parseInt(value, 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}
function smsyDecode(value) {
  return smsyText(value)
    .replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(Number(n)); })
    .replace(/&#x([0-9a-f]+);/gi, function (_, n) { return String.fromCharCode(parseInt(n, 16)); });
}
function smsyStrip(value) {
  return smsyDecode(smsyText(value).replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
}
function smsyAttr(tag, name) {
  const match = smsyText(tag).match(new RegExp("\\b" + name + "\\s*=\\s*(['\"])([\\s\\S]*?)\\1", 'i'));
  return match ? smsyDecode(match[2]) : '';
}
function smsyAbsolute(value, base) {
  value = smsyDecode(value);
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  if (/^\/\//.test(value)) return 'https:' + value;
  return (base || SMSY_BASE) + (value.charAt(0) === '/' ? '' : '/') + value;
}
function smsyHeaders(referer, accept) {
  return {
    Accept: accept || 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.7',
    Referer: referer || SMSY_BASE + '/',
    'User-Agent': SMSY_UA
  };
}
function smsyImageHeaders() { return { Referer: SMSY_BASE + '/', 'User-Agent': SMSY_UA }; }

function smsyResponseText(response) {
  if (response === undefined || response === null) return '';
  if (typeof response === 'string') return response;
  if (typeof response.text === 'string') return response.text;
  if (typeof response.data === 'string') return response.data;
  if (typeof response.body === 'string') return response.body;
  if (typeof response.html === 'string') return response.html;
  if (response.data && typeof response.data.html === 'string') return response.data.html;
  if (response.body && typeof response.body.html === 'string') return response.body.html;
  // Dreamby 的 Widget.http 会按 Content-Type 自动把 JSON 解析为对象。
  // 旧实现把成功的对象响应当成空响应，导致播放授权路径被误判失败。
  if (response.data && typeof response.data === 'object') {
    try { return JSON.stringify(response.data); } catch (_) {}
  }
  if (response.body && typeof response.body === 'object') {
    try { return JSON.stringify(response.body); } catch (_) {}
  }
  if (typeof response === 'object') {
    const looksLikePayload = response.code !== undefined || response.status !== undefined ||
      response.playback !== undefined || response.embed_frame_url !== undefined ||
      response.pow_nonce !== undefined || response.error !== undefined;
    if (looksLikePayload) {
      try { return JSON.stringify(response); } catch (_) {}
    }
  }
  return '';
}

async function smsyHTTP(url, referer, timeout, accept) {
  const headers = smsyHeaders(referer, accept);
  const seconds = timeout || 12;
  let response;
  if (typeof Widget !== 'undefined' && Widget.http) {
    if (typeof Widget.http.get === 'function') response = await Widget.http.get(url, { headers: headers, timeout: seconds });
    else if (typeof Widget.http.request === 'function') response = await Widget.http.request({ url: url, method: 'GET', headers: headers, timeout: seconds });
  }
  if (response === undefined && typeof $http !== 'undefined' && $http) {
    if (typeof $http.get === 'function') response = await $http.get(url, { headers: headers, timeout: seconds });
    else if (typeof $http.request === 'function') response = await $http.request({ url: url, method: 'GET', headers: headers, timeout: seconds });
  }
  if (response === undefined && typeof fetch === 'function') {
    const nativeResponse = await fetch(url, { headers: headers });
    response = { status: nativeResponse.status, data: await nativeResponse.text() };
  }
  const body = smsyResponseText(response);
  if (!body) throw new Error('SM绳艺请求失败：' + url);
  if (/Just a moment|cf-mitigated|Cloudflare Ray ID/i.test(body)) throw new Error('SM绳艺返回了浏览器验证页');
  return body;
}

async function smsyPOST(url, body, headers, timeout) {
  const seconds = timeout || 15;
  const payload = typeof body === 'string' ? body : JSON.stringify(body || {});
  const objectPayload = typeof body === 'string' ? body : (body || {});
  let response;
  if (typeof Widget !== 'undefined' && Widget.http) {
    if (typeof Widget.http.post === 'function') response = await Widget.http.post(url, objectPayload, { headers: headers, timeout: seconds });
    else if (typeof Widget.http.request === 'function') response = await Widget.http.request({ url: url, method: 'POST', headers: headers, body: payload, timeout: seconds });
  }
  if (response === undefined && typeof $http !== 'undefined' && $http) {
    if (typeof $http.post === 'function') response = await $http.post(url, objectPayload, { headers: headers, timeout: seconds });
    else if (typeof $http.request === 'function') response = await $http.request({ url: url, method: 'POST', headers: headers, body: payload, timeout: seconds });
  }
  if (response === undefined && typeof fetch === 'function') {
    const nativeResponse = await fetch(url, { method: 'POST', headers: headers, body: payload });
    response = { status: nativeResponse.status, data: await nativeResponse.text() };
  }
  const text = smsyResponseText(response);
  if (!text) throw new Error('Byse 播放授权请求失败');
  return text;
}

function smsyId(raw) {
  const value = smsyText(raw);
  const match = value.match(/(?:smsy:\/\/video\/|\/videos\/)([a-f0-9]{32})/i);
  return match ? match[1] : (/^[a-f0-9]{32}$/i.test(value) ? value : '');
}
function smsyPayload(id) { return 'smsy://video/' + smsyId(id); }

function smsyCard(data, rank) {
  const payload = smsyPayload(data.id);
  return {
    id: payload,
    title: data.title || 'SM绳艺视频',
    subtitle: [data.date, data.tags && data.tags.join(' · ')].filter(Boolean).join(' · '),
    type: 'movie',
    poster: data.poster,
    backdrop: data.poster,
    overview: data.title || '',
    year: data.date ? parseInt(data.date.slice(0, 4), 10) : undefined,
    rank: rank || undefined,
    badges: (data.tags || []).slice(0, 3),
    remarks: data.date || '',
    aspectRatio: '16:9',
    imageFit: 'fill',
    imageHeaders: smsyImageHeaders(),
    action: { type: 'detail', itemId: payload }
  };
}

function smsyParseList(html) {
  const starts = [];
  const re = /<a\b[^>]*href=(["'])([^"']*\/videos\/([a-f0-9]{32}))\1[^>]*>/gi;
  let match;
  while ((match = re.exec(html))) {
    if (!starts.some(function (item) { return item.id === match[3]; })) starts.push({ index: match.index, id: match[3] });
  }
  const items = [];
  for (let i = 0; i < starts.length; i += 1) {
    const block = html.slice(starts[i].index, starts[i + 1] ? starts[i + 1].index : Math.min(html.length, starts[i].index + 6000));
    const imageTag = (block.match(/<img\b[^>]*>/i) || [])[0] || '';
    const heading = (block.match(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i) || [])[1] || '';
    const title = smsyStrip(heading) || smsyAttr(imageTag, 'alt');
    const date = (block.match(/\b20\d{2}-\d{2}-\d{2}\b/) || [])[0] || '';
    const tags = [];
    const tagRe = /<a\b[^>]*href=(["'])[^"']*\/tags\/[^"']*\1[^>]*>([\s\S]*?)<\/a>/gi;
    let tag;
    while ((tag = tagRe.exec(block)) && tags.length < 6) {
      const value = smsyStrip(tag[2]);
      if (value && tags.indexOf(value) < 0) tags.push(value);
    }
    const src = smsyAttr(imageTag, 'src') || smsyAttr(imageTag, 'data-src') || smsyAttr(imageTag, 'data-original');
    if (title && src) items.push(smsyCard({ id: starts[i].id, title: title, date: date, tags: tags, poster: smsyAbsolute(src) }, items.length + 1));
  }
  return items;
}

function smsyHasNext(html, page) {
  return new RegExp("(?:[?&]page=" + (page + 1) + "[^\"']*[\"']|aria-label=[\"'](?:Next|Next &raquo;))", 'i').test(html);
}
function smsyTotalPages(html, fallback) {
  let max = fallback || 1;
  const re = /[?&]page=(\d+)/g;
  let match;
  while ((match = re.exec(html))) max = Math.max(max, parseInt(match[1], 10) || 1);
  return max;
}
function smsyCategoryMeta(id) {
  const value = smsyText(id) || 'latest';
  const known = SMSY_CATEGORIES.find(function (item) { return item.id.toLowerCase() === value.toLowerCase(); });
  if (known) return known;
  return { id: value, title: value, path: '/tags/' + encodeURIComponent(value) };
}
function smsyPaged(path, page) {
  return SMSY_BASE + path + (path.indexOf('?') >= 0 ? '&' : '?') + 'page=' + page;
}

function getManifest() {
  return {
    id: 'smsy',
    name: 'SM绳艺',
    title: 'SM绳艺',
    version: '3.0.0',
    author: 'Alan huang',
    logo: SMSY_LOGO,
    icon: SMSY_LOGO,
    capabilities: {
      home: true, category: true, detail: true, search: true,
      resourceVersions: true, playback: true, resourceMatching: false
    },
    aggregation: { search: true, playbackHistory: true, resourceMatching: false }
  };
}

async function getHome() {
  const html = await smsyHTTP(SMSY_BASE + '/', SMSY_BASE + '/');
  const latest = smsyParseList(html);
  const categoryItems = SMSY_CATEGORIES.slice(1).map(function (category, index) {
    const preview = latest.slice(index, index + 3);
    return {
      id: 'smsy-category-' + category.id, title: category.title,
      subtitle: '浏览 ' + category.title + ' 标签', type: 'collection',
      poster: preview[0] ? preview[0].poster : SMSY_LOGO,
      backdrop: preview[0] ? preview[0].poster : SMSY_LOGO,
      imageHeaders: smsyImageHeaders(), previewItems: preview,
      action: { type: 'category', pageId: category.id, title: category.title, itemAspectRatio: '16:9' }
    };
  });
  return {
    pageType: 'home', id: 'smsy-home', title: 'SM绳艺', heroAspectRatio: '16:9',
    hero: latest.slice(0, 6),
    sections: [
      { id: 'latest', title: '最新更新', style: 'discover.standard', lazy: false, items: latest, moreAction: { type: 'category', pageId: 'latest', title: '最新更新', itemAspectRatio: '16:9' } },
      { id: 'categories', title: '热门标签', style: 'discover.annualListPreview', lazy: false, items: categoryItems }
    ]
  };
}

async function getHomeSection(input) {
  const id = smsyText(smsyPick(input, ['sectionId', 'id'], 'latest'));
  try {
    if (id === 'categories') {
      const home = await getHome();
      return home.sections[1];
    }
    const page = await getCategory({ pageId: id, page: 1 });
    return { id: id, title: page.title, style: 'discover.standard', lazy: false, items: page.items || [] };
  } catch (error) {
    return { id: id, title: id === 'latest' ? '最新更新' : id, style: 'discover.standard', lazy: false, items: [], subtitle: smsyText(error && error.message) || '加载失败，请稍后重试' };
  }
}

async function getCategory(input) {
  const page = smsyPage(smsyPick(input, ['page', 'pg', 'currentPage', 'pageNumber', 'pageIndex'], 1));
  const meta = smsyCategoryMeta(smsyPick(input, ['pageId', 'categoryId', 'id', 'tag'], 'latest'));
  const html = await smsyHTTP(smsyPaged(meta.path, page), SMSY_BASE + '/');
  const items = smsyParseList(html);
  const totalPages = smsyTotalPages(html, page);
  return {
    pageType: 'category', id: meta.id, title: meta.title, style: 'media.posterGrid',
    itemAspectRatio: '16:9', items: items, page: page, nextPage: page + 1,
    totalPages: totalPages, pagecount: totalPages, hasMore: smsyHasNext(html, page)
  };
}

function smsyPlayerURL(html) {
  const load = html.match(/loadPlayer\([^,]+,\s*["']([^"']+)["']/i);
  if (load) return smsyDecode(load[1]);
  const iframe = html.match(/<iframe\b[^>]*src=(["'])([^"']+)\1/i);
  return iframe ? smsyAbsolute(iframe[2]) : '';
}
function smsyPlayerCode(value) {
  const match = smsyText(value).match(/bysetayico\.com\/e\/([a-z0-9]+)/i);
  return match ? match[1] : '';
}
function smsyDetailData(html, id) {
  const title = smsyStrip((html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]);
  const jsonPoster = (html.match(/"thumbnailUrl"\s*:\s*"([^"]+)"/i) || [])[1];
  const uploadDate = (html.match(/"uploadDate"\s*:\s*"([^"]+)"/i) || [])[1];
  const tags = [];
  const tagRe = /<a\b[^>]*href=(["'])[^"']*\/tags\/[^"']*\1[^>]*>([\s\S]*?)<\/a>/gi;
  let tag;
  while ((tag = tagRe.exec(html))) {
    const value = smsyStrip(tag[2]);
    if (value && tags.indexOf(value) < 0) tags.push(value);
  }
  return {
    id: id, title: title || 'SM绳艺视频', date: uploadDate,
    poster: smsyAbsolute(jsonPoster), tags: tags, playerUrl: smsyPlayerURL(html)
  };
}
function smsyVersionId(playerUrl) {
  return 'smsy-player://' + encodeURIComponent(playerUrl);
}
function smsyWebVersionId(minutes) {
  return 'smsy-web://' + minutes;
}
function smsyResourceGroups(detail) {
  if (!detail.playerUrl) return [];
  const durations = [120, 60, 30, 15, 5];
  return [{
    id: 'online', title: '网页播放时长',
    versions: durations.map(function (minutes) {
      const versionId = smsyWebVersionId(minutes);
      return {
        id: versionId,
        name: '网页播放 ' + minutes + ' 分钟',
        subtitle: '到时自动返回 DreamBy',
        default: minutes === 120,
        action: { type: 'play', itemId: smsyPayload(detail.id), versionId: versionId, title: detail.title }
      };
    })
  }];
}

async function getDetail(input) {
  const id = smsyId(smsyPick(input, ['itemId', 'id'], ''));
  if (!id) throw new Error('缺少 SM绳艺内容 ID');
  const url = SMSY_BASE + '/videos/' + id;
  const html = await smsyHTTP(url, SMSY_BASE + '/');
  const detail = smsyDetailData(html, id);
  const related = smsyParseList(html).filter(function (item) { return smsyId(item.id) !== id; });
  return {
    pageType: 'detail', id: smsyPayload(id), title: detail.title, type: 'movie',
    poster: detail.poster, backdrop: detail.poster, detailImageAspectRatio: '16:9',
    imageHeaders: smsyImageHeaders(), posterHeaders: smsyImageHeaders(), backdropHeaders: smsyImageHeaders(),
    year: detail.date ? parseInt(detail.date.slice(0, 4), 10) : undefined,
    genres: detail.tags, overview: [detail.date, detail.tags.slice(0, 12).join(' · ')].filter(Boolean).join('\n'),
    resourceGroups: smsyResourceGroups(detail),
    recommendations: [{ id: 'related', title: '相关推荐', style: 'discover.standard', items: related.slice(0, 12) }]
  };
}

async function getResourceVersions(input) {
  const detail = await getDetail(input);
  if (!detail.resourceGroups || !detail.resourceGroups.length) throw new Error('播放器线路暂时不可用，请重试');
  return { itemId: detail.id, groups: detail.resourceGroups };
}

function smsyPlayable(value) {
  return /^https?:\/\//i.test(smsyText(value)) && /\.(?:m3u8|mp4|mpd|m4v|mov|webm)(?:[?#]|$)/i.test(smsyText(value));
}
function smsyMediaCandidates(result) {
  const candidates = [];
  function add(value) {
    value = smsyText(value);
    if (smsyPlayable(value) && !/^blob:/i.test(value) && candidates.indexOf(value) < 0) candidates.push(value);
  }
  if (!result) return candidates;
  ['url', 'mediaURL', 'mediaUrl', 'videoURL', 'videoUrl', 'playURL', 'playUrl', 'src'].forEach(function (key) { add(result[key]); });
  [
    result.mediaSources, result.mediaRequests, result.capturedRequests,
    result.networkRequests, result.requests, result.responses, result.urls
  ].forEach(function (array) {
    if (!Array.isArray(array)) return;
    array.forEach(function (entry) { add(typeof entry === 'string' ? entry : entry && (entry.url || entry.src || entry.responseURL)); });
  });

  // Byse 媒体位于第三层跨域 iframe；不同 Dreamby 版本会把子帧
  // 请求放进不同的嵌套字段，不能只检查顶层 mediaRequests。
  const seenObjects = [];
  function walk(value, depth) {
    if (depth > 7 || value === undefined || value === null) return;
    if (typeof value === 'string') {
      add(value);
      const nestedMatches = value.replace(/\\\//g, '/')
        .match(/https?:\/\/[^\s"'<>\\]+\.(?:m3u8|mp4|mpd|m4v|mov|webm)(?:\?[^\s"'<>\\]*)?/gi) || [];
      nestedMatches.forEach(add);
      return;
    }
    if (typeof value !== 'object' || seenObjects.indexOf(value) >= 0) return;
    seenObjects.push(value);
    if (Array.isArray(value)) {
      value.forEach(function (entry) { walk(entry, depth + 1); });
      return;
    }
    Object.keys(value).forEach(function (key) { walk(value[key], depth + 1); });
  }
  walk(result, 0);

  let serialized = '';
  try { serialized = JSON.stringify(result); } catch (_) {}
  const text = (smsyResponseText(result) || serialized).replace(/\\\//g, '/');
  const re = /https?:\/\/[^\s"'<>\\]+\.(?:m3u8|mp4|mpd|m4v|mov|webm)(?:\?[^\s"'<>\\]*)?/gi;
  let match;
  while ((match = re.exec(text))) add(match[0]);
  return candidates.sort(function (left, right) {
    function score(url) {
      let value = 0;
      if (/\.m3u8(?:[?#]|$)/i.test(url)) value += 30;
      if (/(?:master|playlist)\.m3u8(?:[?#]|$)/i.test(url)) value += 50;
      if (/index-v\d+/i.test(url)) value -= 10;
      return value;
    }
    return score(right) - score(left);
  });
}
function smsyPlayerFromInput(input) {
  const versionId = smsyText(smsyPick(input, ['versionId', 'resourceId', 'lineId'], ''));
  const match = versionId.match(/^smsy-player:\/\/([\s\S]+)$/);
  if (match) {
    try { return decodeURIComponent(match[1]); } catch (_) { return match[1]; }
  }
  const url = smsyText(smsyPick(input, ['playerUrl'], ''));
  return /^https?:\/\//i.test(url) ? url : '';
}
function smsyJSON(text) {
  if (text && typeof text === 'object') return text;
  try { return JSON.parse(smsyText(text)); } catch (_) { return null; }
}

async function smsyEmbedFrame(playerUrl) {
  const code = smsyPlayerCode(playerUrl);
  if (!code) return '';
  const api = SMSY_PLAYER_BASE + '/api/videos/' + encodeURIComponent(code) + '/embed/details?_=' + Date.now();
  const body = await smsyHTTP(api, playerUrl, 8, 'application/json,*/*;q=0.8');
  const data = smsyJSON(body);
  return data && /^https?:\/\//i.test(smsyText(data.embed_frame_url)) ? smsyText(data.embed_frame_url) : '';
}

function smsyEmbedHeaders(itemId, playerUrl, frameUrl, extra) {
  const headers = {
    Accept: 'application/json,*/*;q=0.8',
    'Content-Type': 'application/json',
    'X-Embed-Origin': 'smsy.lat',
    'X-Embed-Referer': SMSY_BASE + '/videos/' + itemId,
    'X-Embed-Parent': playerUrl,
    Referer: frameUrl,
    'User-Agent': SMSY_UA
  };
  Object.keys(extra || {}).forEach(function (key) { headers[key] = extra[key]; });
  return headers;
}

function smsyRotate32(value, bits) { return (value << bits | value >>> (32 - bits)) >>> 0; }
function smsyMul32(left, right) { return Math.imul(left, right) >>> 0; }
function smsyQuarterRound(state) {
  state[0] = (state[0] + state[1]) >>> 0; state[3] = smsyRotate32(state[3] ^ state[0], 16);
  state[2] = (state[2] + state[3]) >>> 0; state[1] = smsyRotate32(state[1] ^ state[2], 12);
  state[0] = (state[0] + state[1]) >>> 0; state[3] = smsyRotate32(state[3] ^ state[0], 8);
  state[2] = (state[2] + state[3]) >>> 0; state[1] = smsyRotate32(state[1] ^ state[2], 7);
}
function smsyPowHash(text) {
  const state = new Uint32Array([1779033703, 3144134277, 1013904242, 2773480762]);
  for (let i = 0; i < text.length; i += 1) {
    state[0] = (state[0] + (text.charCodeAt(i) & 255)) >>> 0;
    state[0] = smsyRotate32(state[0], 7);
    smsyQuarterRound(state);
  }
  for (let i = 0; i < 8; i += 1) smsyQuarterRound(state);
  const memory = new Uint32Array(512);
  for (let i = 0; i < 512; i += 1) {
    smsyQuarterRound(state);
    memory[i] = (state[0] ^ state[2]) >>> 0;
  }
  for (let round = 0; round < 2; round += 1) {
    for (let i = 0; i < 512; i += 1) {
      const address = memory[i] & 511;
      let value = (memory[i] + memory[address]) >>> 0;
      value = smsyRotate32(value, 13);
      value = (value ^ smsyMul32(memory[(i + 1) & 511], 2654435761)) >>> 0;
      memory[i] = value;
      state[0] = (state[0] ^ value) >>> 0;
      smsyQuarterRound(state);
    }
  }
  const output = new Uint32Array(8);
  for (let i = 0; i < 8; i += 1) {
    smsyQuarterRound(state);
    let value = state[0];
    for (let j = 0; j < 64; j += 1) {
      const word = memory[i * 64 + j];
      value = (value + word) >>> 0;
      value = smsyRotate32(value, 5);
      value = (value ^ smsyMul32(word, 2246822519)) >>> 0;
    }
    output[i] = (value ^ state[2]) >>> 0;
  }
  return output;
}
function smsyLeadingZeroBits(words) {
  let count = 0;
  for (let i = 0; i < words.length; i += 1) {
    if (words[i] === 0) count += 32;
    else return count + Math.clz32(words[i]);
  }
  return count;
}
async function smsySolvePow(nonce, difficulty) {
  const prefix = smsyText(nonce) + ':';
  const target = Number(difficulty) || 0;
  const started = Date.now();
  for (let candidate = 0; candidate < 1500000; candidate += 1) {
    if (smsyLeadingZeroBits(smsyPowHash(prefix + candidate)) >= target) return String(candidate);
    if (candidate > 0 && candidate % 1024 === 0) {
      if (Date.now() - started > 22000) break;
      await new Promise(function (resolve) { setTimeout(resolve, 0); });
    }
  }
  throw new Error('Byse 自动播放验证计算超时，请重试');
}

function smsyBase64(value) {
  const text = smsyText(value).replace(/^["']|["']$/g, '').replace(/-/g, '+').replace(/_/g, '/');
  return text + '==='.slice(0, (4 - (text.length % 4)) % 4);
}
function smsyBase64DecodeBytes(value) {
  if (value instanceof Uint8Array) return new Uint8Array(value);
  if (Array.isArray(value)) return new Uint8Array(value);
  if (value && typeof value === 'object') {
    if (Array.isArray(value.data)) return new Uint8Array(value.data);
    if (Array.isArray(value.bytes)) return new Uint8Array(value.bytes);
    if (value.base64 !== undefined) return smsyBase64DecodeBytes(value.base64);
    if (value.value !== undefined) return smsyBase64DecodeBytes(value.value);
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const normalized = smsyBase64(value).replace(/\s+/g, '');
  const output = [];
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const character = normalized.charAt(i);
    if (character === '=') break;
    const index = alphabet.indexOf(character);
    if (index < 0) continue;
    buffer = buffer * 64 + index;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output.push(Math.floor(buffer / Math.pow(2, bits)) & 255);
      buffer %= Math.pow(2, bits);
    }
  }
  return new Uint8Array(output);
}
function smsyBase64EncodeBytes(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const first = bytes[i];
    const second = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const third = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const value = first * 65536 + second * 256 + third;
    output += alphabet.charAt(Math.floor(value / 262144) & 63);
    output += alphabet.charAt(Math.floor(value / 4096) & 63);
    output += i + 1 < bytes.length ? alphabet.charAt(Math.floor(value / 64) & 63) : '=';
    output += i + 2 < bytes.length ? alphabet.charAt(value & 63) : '=';
  }
  return output;
}
const SMSY_AES_SBOX = [
  99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,
  202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,
  183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,
  4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,
  9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,
  83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,
  208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,
  81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,
  205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,
  96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,
  224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,
  231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,
  186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,
  112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,
  225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,
  140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22
];
function smsyAESExpandKey(key) {
  const nk = key.length / 4;
  if (nk !== 4 && nk !== 6 && nk !== 8) throw new Error('不支持的 AES 密钥长度');
  const rounds = nk + 6;
  const expanded = new Uint8Array(16 * (rounds + 1));
  expanded.set(key);
  let generated = key.length;
  let rcon = 1;
  const temp = new Uint8Array(4);
  while (generated < expanded.length) {
    for (let i = 0; i < 4; i += 1) temp[i] = expanded[generated - 4 + i];
    if (generated % key.length === 0) {
      const first = temp[0];
      temp[0] = SMSY_AES_SBOX[temp[1]] ^ rcon;
      temp[1] = SMSY_AES_SBOX[temp[2]];
      temp[2] = SMSY_AES_SBOX[temp[3]];
      temp[3] = SMSY_AES_SBOX[first];
      rcon = ((rcon << 1) ^ ((rcon & 128) ? 283 : 0)) & 255;
    } else if (nk > 6 && generated % key.length === 16) {
      for (let i = 0; i < 4; i += 1) temp[i] = SMSY_AES_SBOX[temp[i]];
    }
    for (let i = 0; i < 4; i += 1) {
      expanded[generated] = expanded[generated - key.length] ^ temp[i];
      generated += 1;
    }
  }
  return { bytes: expanded, rounds: rounds };
}
function smsyAESBlock(block, schedule) {
  const state = new Uint8Array(block);
  const xtime = function (value) { return ((value << 1) ^ ((value & 128) ? 283 : 0)) & 255; };
  const addKey = function (round) {
    const offset = round * 16;
    for (let i = 0; i < 16; i += 1) state[i] ^= schedule.bytes[offset + i];
  };
  addKey(0);
  for (let round = 1; round <= schedule.rounds; round += 1) {
    for (let i = 0; i < 16; i += 1) state[i] = SMSY_AES_SBOX[state[i]];
    const shifted = new Uint8Array(16);
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 4; column += 1) {
        shifted[row + 4 * column] = state[row + 4 * ((column + row) & 3)];
      }
    }
    state.set(shifted);
    if (round < schedule.rounds) {
      for (let column = 0; column < 4; column += 1) {
        const offset = column * 4;
        const a0 = state[offset], a1 = state[offset + 1], a2 = state[offset + 2], a3 = state[offset + 3];
        const all = a0 ^ a1 ^ a2 ^ a3;
        state[offset] ^= all ^ xtime(a0 ^ a1);
        state[offset + 1] ^= all ^ xtime(a1 ^ a2);
        state[offset + 2] ^= all ^ xtime(a2 ^ a3);
        state[offset + 3] ^= all ^ xtime(a3 ^ a0);
      }
    }
    addKey(round);
  }
  return state;
}
function smsyBytesToBigInt(bytes) {
  let value = BigInt(0);
  for (let i = 0; i < bytes.length; i += 1) value = (value << BigInt(8)) | BigInt(bytes[i]);
  return value;
}
function smsyBigIntToBytes(value) {
  const bytes = new Uint8Array(16);
  for (let i = 15; i >= 0; i -= 1) {
    bytes[i] = Number(value & BigInt(255));
    value >>= BigInt(8);
  }
  return bytes;
}
function smsyGCMultiply(left, right) {
  let output = BigInt(0);
  let value = right;
  const reduction = BigInt('0xe1000000000000000000000000000000');
  for (let bit = 127; bit >= 0; bit -= 1) {
    if ((left >> BigInt(bit)) & BigInt(1)) output ^= value;
    value = (value & BigInt(1)) ? ((value >> BigInt(1)) ^ reduction) : (value >> BigInt(1));
  }
  return output;
}
function smsyUTF8(bytes) {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
  let encoded = '';
  for (let i = 0; i < bytes.length; i += 1) encoded += '%' + ('0' + bytes[i].toString(16)).slice(-2);
  try { return decodeURIComponent(encoded); } catch (_) {
    let text = '';
    for (let i = 0; i < bytes.length; i += 1) text += String.fromCharCode(bytes[i]);
    return text;
  }
}
function smsyPureAESGCMDecrypt(key, iv, payload) {
  if (typeof BigInt === 'undefined') throw new Error('当前运行环境缺少 BigInt');
  if (iv.length !== 12 || payload.length < 17) {
    throw new Error('AES-GCM 数据长度异常（iv=' + iv.length + '，payload=' + payload.length + '）');
  }
  const schedule = smsyAESExpandKey(key);
  const ciphertext = payload.slice(0, payload.length - 16);
  const tag = payload.slice(payload.length - 16);
  const zero = new Uint8Array(16);
  const hashKey = smsyBytesToBigInt(smsyAESBlock(zero, schedule));
  let hash = BigInt(0);
  for (let offset = 0; offset < ciphertext.length; offset += 16) {
    const block = new Uint8Array(16);
    block.set(ciphertext.slice(offset, Math.min(offset + 16, ciphertext.length)));
    hash = smsyGCMultiply(hash ^ smsyBytesToBigInt(block), hashKey);
  }
  const lengths = new Uint8Array(16);
  let cipherBits = BigInt(ciphertext.length) * BigInt(8);
  for (let i = 15; i >= 8; i -= 1) {
    lengths[i] = Number(cipherBits & BigInt(255));
    cipherBits >>= BigInt(8);
  }
  hash = smsyGCMultiply(hash ^ smsyBytesToBigInt(lengths), hashKey);
  const counter = new Uint8Array(16);
  counter.set(iv);
  counter[15] = 1;
  const expectedTag = smsyAESBlock(counter, schedule);
  const hashBytes = smsyBigIntToBytes(hash);
  let mismatch = 0;
  for (let i = 0; i < 16; i += 1) mismatch |= (expectedTag[i] ^ hashBytes[i] ^ tag[i]);
  if (mismatch) throw new Error('AES-GCM 校验失败');
  const plain = new Uint8Array(ciphertext.length);
  for (let offset = 0; offset < ciphertext.length; offset += 16) {
    for (let i = 15; i >= 12; i -= 1) {
      counter[i] = (counter[i] + 1) & 255;
      if (counter[i]) break;
    }
    const stream = smsyAESBlock(counter, schedule);
    for (let i = 0; i < 16 && offset + i < ciphertext.length; i += 1) {
      plain[offset + i] = ciphertext[offset + i] ^ stream[i];
    }
  }
  return JSON.parse(smsyUTF8(plain).replace(/\0+$/g, ''));
}
function smsyPlaybackKey(encrypted) {
  const parts = Array.isArray(encrypted && encrypted.key_parts) ? encrypted.key_parts : [];
  const version = parseInt(encrypted && encrypted.version, 10);
  let selected = parts;
  if (version >= 1 && version <= 20 && parts.length >= 31 - version) {
    selected = [parts[version - 1], parts[30 - version]];
  }
  return selected.map(smsyBase64).join('');
}
async function smsyDecryptPlayback(encrypted) {
  if (!encrypted || !Array.isArray(encrypted.key_parts)) throw new Error('Byse 播放配置缺少密钥');
  const keyParts = encrypted.key_parts;
  const version = parseInt(encrypted.version, 10);
  const indexes = version >= 1 && version <= 20 ? [version - 1, 30 - version] : [];
  const selected = indexes.length && indexes.every(function (index) { return keyParts[index]; })
    ? indexes.map(function (index) { return keyParts[index]; }) : keyParts;
  const decode = function (value) {
    const normalized = smsyBase64(value);
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(normalized, 'base64'));
    if (typeof atob === 'function') {
      const binary = atob(normalized);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }
    return smsyBase64DecodeBytes(normalized);
  };
  const concat = function (arrays) {
    const total = arrays.reduce(function (sum, item) { return sum + item.length; }, 0);
    const output = new Uint8Array(total);
    let offset = 0;
    arrays.forEach(function (item) { output.set(item, offset); offset += item.length; });
    return output;
  };
  const keyBytes = concat(selected.map(decode));
  const ivBytes = decode(encrypted.iv);
  const payloadBytes = decode(encrypted.payload);
  const webCrypto = typeof crypto !== 'undefined' && crypto && crypto.subtle ? crypto : null;
  if (webCrypto && keyBytes && ivBytes && payloadBytes) {
    const key = await webCrypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
    const plain = await webCrypto.subtle.decrypt({ name: 'AES-GCM', iv: ivBytes }, key, payloadBytes);
    const text = typeof TextDecoder !== 'undefined'
      ? new TextDecoder().decode(plain)
      : String.fromCharCode.apply(null, Array.from(new Uint8Array(plain)));
    return JSON.parse(text);
  }
  // Dreamby 的两套 $crypto AES 接口在部分版本中会对 GCM 返回空串。
  // 直接使用内置标准实现，避免继续尝试已知不兼容的宿主分支。
  return smsyPureAESGCMDecrypt(keyBytes, ivBytes, payloadBytes);
}

async function smsyResolveByseAPI(itemId, playerUrl, frameUrl) {
  const code = smsyPlayerCode(playerUrl);
  const hostMatch = smsyText(frameUrl).match(/^(https?:\/\/[^/]+)/i);
  if (!code || !hostMatch) return '';
  const host = hostMatch[1];
  const headers = smsyEmbedHeaders(itemId, playerUrl, frameUrl);
  const base = host + '/api/videos/' + encodeURIComponent(code) + '/embed/';
  const challenge = smsyJSON(await smsyPOST(base + 'captcha', {}, headers, 12));
  if (!challenge || !challenge.pow_nonce || !challenge.pow_token) throw new Error('Byse 未返回自动播放验证');
  const solution = await smsySolvePow(challenge.pow_nonce, challenge.pow_difficulty);
  const verified = smsyJSON(await smsyPOST(base + 'captcha/verify', {
    pow_token: challenge.pow_token, solution: solution
  }, headers, 12));
  if (!verified || verified.status !== 'ok' || !verified.token) throw new Error('Byse 自动播放验证失败');
  const playbackHeaders = smsyEmbedHeaders(itemId, playerUrl, frameUrl, { 'X-Captcha-Token': verified.token });
  const playback = smsyJSON(await smsyPOST(base + 'playback', { fingerprint: {} }, playbackHeaders, 15));
  const decrypted = await smsyDecryptPlayback(playback && playback.playback);
  const sources = decrypted && Array.isArray(decrypted.sources) ? decrypted.sources : [];
  const urls = sources.map(function (source) { return source && source.url; }).filter(smsyPlayable);
  urls.sort(function (left, right) {
    const score = function (url) { return /master\.m3u8/i.test(url) ? 2 : (/\.m3u8/i.test(url) ? 1 : 0); };
    return score(right) - score(left);
  });
  return urls[0] || '';
}

async function smsyCapture(url, visible, timeout) {
  if (typeof Widget === 'undefined' || !Widget.browser || typeof Widget.browser.fetch !== 'function') return '';
  try {
    const options = {
      visible: !!visible,
      timeout: timeout || 18,
      timeoutSeconds: timeout || 18,
      waitAfterLoad: 1.5,
      waitForAny: true,
      waitForMediaSource: true,
      captureRequests: true, captureMedia: true,
      headers: smsyHeaders(SMSY_BASE + '/')
    };
    const result = await Widget.browser.fetch(url, options);
    return smsyMediaCandidates(result)[0] || '';
  } catch (_) {
    return '';
  }
}

async function resolvePlayback(input) {
  if (typeof Widget === 'undefined' || !Widget.browser || typeof Widget.browser.fetch !== 'function') {
    throw new Error('当前 Dreamby 版本不支持网页播放');
  }

  const itemId = smsyId(smsyPick(input, ['itemId', 'id'], ''));
  if (!itemId) throw new Error('缺少 SM绳艺内容 ID');
  const versionId = smsyText(smsyPick(input, ['versionId', 'resourceId', 'lineId'], ''));
  const durationMatch = versionId.match(/^smsy-web:\/\/(\d+)$/);
  const requestedMinutes = durationMatch ? parseInt(durationMatch[1], 10) : 120;
  const minutes = [5, 15, 30, 60, 120].indexOf(requestedMinutes) >= 0 ? requestedMinutes : 120;
  const sessionSeconds = minutes * 60;
  const detailPage = SMSY_BASE + '/videos/' + itemId + '?_webplay=' + Date.now();

  // 当前协议不能从网页注入“返回 DreamBy”按钮，因此用用户选择的
  // 会话时长作为自动返回边界。网页播放期间不再执行媒体捕获。
  try {
    await Widget.browser.fetch(detailPage, {
      visible: true,
      timeout: sessionSeconds,
      timeoutSeconds: sessionSeconds,
      waitAfterLoad: 0.5,
      waitForMediaSource: true,
      headers: smsyHeaders(SMSY_BASE + '/')
    });
  } catch (_) {}

  throw new Error('网页播放会话已结束，已返回 DreamBy');
}

function smsyPlaybackResult(url, referer) {
  const container = /\.m3u8(?:[?#]|$)/i.test(url) ? 'm3u8' : (/\.mpd(?:[?#]|$)/i.test(url) ? 'mpd' : 'mp4');
  const originMatch = smsyText(referer).match(/^(https?:\/\/[^/]+)/i);
  return {
    url: url, container: container,
    headers: {
      Referer: referer || SMSY_BASE + '/',
      Origin: originMatch ? originMatch[1] : SMSY_BASE,
      'User-Agent': SMSY_UA
    },
    startPositionSeconds: 0, isLive: false, streamKind: container === 'm3u8' ? 'hls' : 'file'
  };
}

async function search(input) {
  const query = smsyText(smsyPick(input, ['query', 'keyword', 'text', 'kw'], ''));
  const page = smsyPage(smsyPick(input, ['page', 'pg', 'currentPage', 'pageNumber', 'pageIndex'], 1));
  if (!query) return { pageType: 'search', title: '搜索结果', items: [], page: page, hasMore: false };
  const html = await smsyHTTP(smsyPaged('/search/' + encodeURIComponent(query), page), SMSY_BASE + '/');
  const items = smsyParseList(html);
  const totalPages = smsyTotalPages(html, page);
  return {
    pageType: 'search', id: 'search-' + query, title: '搜索：' + query,
    itemAspectRatio: '16:9', items: items, page: page, nextPage: page + 1,
    totalPages: totalPages, pagecount: totalPages, hasMore: smsyHasNext(html, page)
  };
}
function onSearch(input) { return search(input); }

const SMSY_EXPORTS = {
  getManifest: getManifest, getHome: getHome, getHomeSection: getHomeSection,
  getCategory: getCategory, getDetail: getDetail, getResourceVersions: getResourceVersions,
  resolvePlayback: resolvePlayback, search: search, onSearch: onSearch
};
if (typeof globalThis !== 'undefined') Object.keys(SMSY_EXPORTS).forEach(function (key) { globalThis[key] = SMSY_EXPORTS[key]; });
if (typeof module !== 'undefined' && module.exports) module.exports = SMSY_EXPORTS;
