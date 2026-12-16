// @name Plants vs Cunts Mini Library

const PVC_BASE = 'https://plantsvscunts.com';
const PVC_API = PVC_BASE + '/wp-json/wp/v2';
const PVC_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
const PVC_LOGO = PVC_BASE + '/wp-content/uploads/2023/12/Plants-vs-Cunts-favicon.png';
const PVC_PAGE_SIZE = 18;

const WidgetMetadata = {
  id: 'plantsvscunts-mini-library', name: 'Plants vs Cunts', title: 'Plants vs Cunts', version: '1.0.0',
  author: 'Alan huang', logo: PVC_LOGO, icon: PVC_LOGO, site: PVC_BASE,
  description: 'Plants vs Cunts 自定义媒体库；浏览公开作品资料，并原生播放网站匿名公开提供的预告片。'
};

const PVC_SECTIONS = [
  { id: 'latest', title: '最新作品', orderby: 'date', order: 'desc', style: 'discover.standard' },
  { id: 'archive', title: '早期作品', orderby: 'date', order: 'asc', style: 'discover.standard' }
];

function getManifest() {
  return {
    id: WidgetMetadata.id, name: WidgetMetadata.name, title: WidgetMetadata.title, version: WidgetMetadata.version,
    author: WidgetMetadata.author, logo: WidgetMetadata.logo, icon: WidgetMetadata.icon, site: WidgetMetadata.site,
    description: WidgetMetadata.description,
    capabilities: { home: true, category: true, detail: true, search: true, resourceVersions: true, playback: true, resourceMatching: false },
    aggregation: { search: true, playbackHistory: true, resourceMatching: false },
    parameters: [{ name: 'baseURL', title: '站点地址', type: 'input', value: PVC_BASE, defaultValue: PVC_BASE, required: true }]
  };
}

async function getHome(ctx) {
  const input = normalizeContext(ctx);
  let latest = [];
  try { latest = (await loadPosts(input, PVC_SECTIONS[0], 1)).items; } catch (_) { latest = []; }
  return {
    pageType: 'home', id: 'plantsvscunts-home', title: WidgetMetadata.title, heroAspectRatio: '16:9', hero: latest.slice(0, 5),
    sections: PVC_SECTIONS.map(function (section, index) {
      return { id: section.id, title: section.title, style: section.style, lazy: index !== 0,
        items: index === 0 ? latest : [], loadAction: { type: 'custom', sectionId: section.id, id: section.id },
        moreAction: categoryAction(section) };
    })
  };
}

async function getHomeSection(ctx) {
  const input = normalizeContext(ctx);
  const section = findSection(value(input, 'sectionId') || value(input, 'id')) || PVC_SECTIONS[0];
  try {
    let items = (await loadPosts(input, section, 1)).items;
    if (section.style === 'discover.ranked') items = items.map(withRank);
    return { id: section.id, title: section.title, style: section.style, lazy: false, items: items, moreAction: categoryAction(section) };
  } catch (error) {
    return { id: section.id, title: section.title, style: section.style, lazy: false, items: [], error: errorText(error) };
  }
}

async function getCategory(ctx) {
  const input = normalizeContext(ctx);
  const page = positiveInt(value(input, 'page') || value(input, 'pg') || value(input, 'currentPage') || value(input, 'pageNumber'), 1);
  const pageId = text(value(input, 'pageId') || value(input, 'id')) || 'latest';
  const section = findSection(pageId) || PVC_SECTIONS[0];
  const categoryId = /^category:(\d+)$/.exec(pageId);
  const tagId = /^tag:(\d+)$/.exec(pageId);
  const query = categoryId ? { categoryId: categoryId[1], orderby: 'date', order: 'desc' } :
    tagId ? { tagId: tagId[1], orderby: 'date', order: 'desc' } : section;
  const result = await loadPosts(input, query, page);
  let items = result.items;
  if (section.style === 'discover.ranked') items = items.map(function (item, index) { return withRank(item, (page - 1) * PVC_PAGE_SIZE + index); });
  return { pageType: 'category', id: pageId, title: text(value(input, 'title')) || section.title, style: 'media.posterGrid',
    itemAspectRatio: '16:9', page: page, hasMore: result.hasMore, nextPage: result.hasMore ? page + 1 : undefined, items: items };
}

async function getDetail(ctx) {
  const input = normalizeContext(ctx);
  const id = postId(input);
  if (!id) throw new Error('详情参数缺少作品 ID');
  const post = await fetchJSON(input, apiURL(input, '/posts/' + id + '?_embed=1'));
  const item = postToItem(post);
  const pageURL = post.link || item.id;
  let qualities = [];
  try { qualities = await discoverQualities(input, pageURL); } catch (_) { qualities = []; }
  const terms = embeddedTerms(post);
  const categories = terms.filter(function (term) { return term.taxonomy === 'category'; });
  const castTerms = terms.filter(function (term) { return term.taxonomy === 'post_tag'; });
  return {
    pageType: 'detail', id: String(post.id), type: 'movie', title: item.title, year: year(post.date),
    poster: item.poster, backdrop: item.backdrop, detailImageAspectRatio: '16:9', imageHeaders: imageHeaders(pageURL),
    posterHeaders: imageHeaders(pageURL), backdropHeaders: imageHeaders(pageURL), overview: clean(post.content && post.content.rendered || post.excerpt && post.excerpt.rendered),
    genres: categories.map(function (term) { return term.name; }),
    cast: castTerms.map(function (term) { return { name: term.name, action: { type: 'category', pageId: 'tag:' + term.id, title: term.name, itemAspectRatio: '16:9' } }; }),
    resourceGroups: qualities.length ? resourceGroups(String(post.id), pageURL, item.title, qualities) : [],
    recommendations: [], sourceLabel: '网站公开预告', verifiedAccess: qualities.length ? 'publicly delivered' : 'not available'
  };
}

async function getResourceVersions(ctx) {
  const input = normalizeContext(ctx);
  const id = postId(input);
  if (!id) throw new Error('资源版本参数缺少作品 ID');
  const post = await fetchJSON(input, apiURL(input, '/posts/' + id + '?_fields=id,link,title'));
  const qualities = await discoverQualities(input, post.link);
  if (!qualities.length) throw new Error('该作品没有匿名公开的预告片');
  return resourceGroups(String(post.id), post.link, clean(post.title && post.title.rendered), qualities);
}

async function resolvePlayback(ctx) {
  const input = normalizeContext(ctx);
  const id = postId(input);
  if (!id) throw new Error('播放参数缺少作品 ID');
  const post = await fetchJSON(input, apiURL(input, '/posts/' + id + '?_fields=id,link'));
  const qualities = await discoverQualities(input, post.link);
  if (!qualities.length) throw new Error('该作品没有匿名公开的预告片');
  const requested = text(value(input, 'qualityId') || value(input, 'versionId')).replace(/^quality:/, '');
  const selected = qualities.find(function (q) { return q.id === requested; }) || qualities[0];
  return { url: selected.url, container: selected.container, headers: playbackHeaders(post.link), startPositionSeconds: 0, isLive: false, streamKind: 'vod' };
}

async function search(ctx) {
  const input = normalizeContext(ctx);
  const query = clean(value(input, 'query') || value(input, 'keyword') || value(input, 'text'));
  const page = positiveInt(value(input, 'page') || value(input, 'pg'), 1);
  if (!query) return { pageType: 'search', title: '搜索', keyword: '', page: page, hasMore: false, items: [] };
  const result = await loadPosts(input, { search: query, orderby: 'relevance', order: 'desc' }, page);
  return { pageType: 'search', title: query, keyword: query, style: 'media.posterGrid', itemAspectRatio: '16:9', page: page,
    hasMore: result.hasMore, nextPage: result.hasMore ? page + 1 : undefined, items: result.items };
}

function onSearch(ctx) { return search(ctx); }
function getSearch(ctx) { return search(ctx); }
function play(ctx) { return resolvePlayback(ctx); }
function getPlayback(ctx) { return resolvePlayback(ctx); }

async function loadPosts(ctx, options, page) {
  const params = ['per_page=' + PVC_PAGE_SIZE, 'page=' + page, '_embed=1', 'orderby=' + encodeURIComponent(options.orderby || 'date'), 'order=' + encodeURIComponent(options.order || 'desc')];
  if (options.search) params.push('search=' + encodeURIComponent(options.search));
  if (options.categoryId) params.push('categories=' + encodeURIComponent(options.categoryId));
  if (options.tagId) params.push('tags=' + encodeURIComponent(options.tagId));
  const posts = await fetchJSON(ctx, apiURL(ctx, '/posts?' + params.join('&')));
  if (!Array.isArray(posts)) throw new Error('作品接口没有返回数组');
  return { items: posts.map(postToItem).filter(function (item) { return item.title && item.poster; }), hasMore: posts.length === PVC_PAGE_SIZE };
}

function postToItem(post) {
  const media = post && post._embedded && post._embedded['wp:featuredmedia'] && post._embedded['wp:featuredmedia'][0] || {};
  const sizes = media.media_details && media.media_details.sizes || {};
  const poster = sourceOf(sizes.slide_image) || sourceOf(sizes.medium_large) || media.source_url || '';
  const title = clean(post && post.title && post.title.rendered);
  const link = post && post.link || '';
  const genres = embeddedTerms(post).filter(function (term) { return term.taxonomy === 'category'; }).map(function (term) { return term.name; });
  return { id: String(post.id), title: title, subtitle: [year(post.date), genres.slice(0, 2).join(' · ')].filter(Boolean).join(' / '),
    type: 'movie', poster: poster, backdrop: poster, aspectRatio: '16:9', imageHeaders: imageHeaders(link),
    action: { type: 'detail', itemId: String(post.id), id: String(post.id), title: title } };
}

async function discoverQualities(ctx, pageURL) {
  const html = await fetchText(ctx, pageURL, requestHeaders(pageURL));
  const master = trailerURL(html);
  if (!master) return [];
  if (/\.mp4(?:[?#]|$)/i.test(master)) return [{ id: 'source', title: '原画预告', height: 0, url: master, container: 'mp4' }];
  const playlist = await fetchText(ctx, master, playbackHeaders(pageURL));
  const variants = parseMasterPlaylist(playlist, master);
  return variants.length ? variants : [{ id: 'source', title: '原画预告', height: 0, url: master, container: 'm3u8' }];
}

function trailerURL(html) {
  const raw = first(html, /["']contentUrl["']\s*:\s*["']([^"']+\.(?:m3u8|mp4)(?:\?[^"']*)?)/i);
  return decode(raw).replace(/\\u0026/g, '&');
}

function parseMasterPlaylist(body, masterURL) {
  if (!/#EXT-X-STREAM-INF/i.test(body || '')) return [];
  const lines = String(body).split(/\r?\n/), out = [], seen = {};
  for (let i = 0; i < lines.length; i += 1) {
    if (!/^#EXT-X-STREAM-INF:/i.test(lines[i])) continue;
    const resolution = /RESOLUTION=\d+x(\d+)/i.exec(lines[i]);
    const bandwidth = /BANDWIDTH=(\d+)/i.exec(lines[i]);
    let next = i + 1;
    while (next < lines.length && (!lines[next].trim() || /^#/.test(lines[next]))) next += 1;
    if (next >= lines.length) continue;
    const height = resolution ? Number(resolution[1]) : 0;
    const id = height ? String(height) : 'bandwidth-' + (bandwidth ? bandwidth[1] : out.length + 1);
    if (seen[id]) continue;
    seen[id] = true;
    out.push({ id: id, title: height ? height + 'P' : '线路 ' + (out.length + 1), height: height,
      bandwidth: bandwidth ? Number(bandwidth[1]) : 0, url: absoluteURL(masterURL, lines[next].trim()), container: 'm3u8' });
  }
  return out.sort(function (a, b) { return (b.height - a.height) || (b.bandwidth - a.bandwidth); });
}

function resourceGroups(id, pageURL, title, qualities) {
  return [{ id: 'trailer-quality', title: '公开预告片', versions: qualities.map(function (q, index) {
    return { id: q.id, name: q.title, title: q.title, subtitle: '匿名公开预告 · 播放时刷新地址', container: q.container,
      default: index === 0, action: { type: 'play', itemId: id, versionId: q.id, qualityId: q.id, pageURL: pageURL, title: title + ' · ' + q.title } };
  }) }];
}

async function fetchJSON(ctx, url) {
  const response = await httpGet(url, requestHeaders(url));
  if (response && typeof response === 'object' && !Array.isArray(response) && response.id !== undefined) return response;
  if (Array.isArray(response)) return response;
  const body = unwrap(response);
  try { return JSON.parse(body); } catch (_) { throw new Error('JSON 解析失败: ' + url); }
}

async function fetchText(ctx, url, headers) {
  const response = await httpGet(url, headers || requestHeaders(url));
  const body = unwrap(response);
  if (!body || /Just a moment|cf-mitigated|Cloudflare Ray ID/i.test(body)) throw new Error('页面请求失败: ' + url);
  return body;
}

async function httpGet(url, headers) {
  if (typeof Widget !== 'undefined' && Widget.http) {
    if (typeof Widget.http.get === 'function') return Widget.http.get(url, { headers: headers });
    if (typeof Widget.http.request === 'function') return Widget.http.request({ url: url, method: 'GET', headers: headers });
  }
  if (typeof $http !== 'undefined') {
    if (typeof $http.get === 'function') return $http.get(url, { headers: headers });
    if (typeof $http.request === 'function') return $http.request({ url: url, method: 'GET', headers: headers });
  }
  throw new Error('当前运行环境没有 HTTP 请求能力');
}

function unwrap(response) {
  if (typeof response === 'string') return response;
  if (!response) return '';
  let data = response.data !== undefined ? response.data : response.body !== undefined ? response.body : response.text;
  if (data && typeof data === 'object') {
    if (Array.isArray(data) || data.id !== undefined) return JSON.stringify(data);
    data = data.html !== undefined ? data.html : data.data !== undefined ? data.data : data.body;
  }
  return typeof data === 'string' ? data : data !== undefined ? JSON.stringify(data) : '';
}

function apiURL(ctx, path) { return baseURL(ctx) + '/wp-json/wp/v2' + path; }
function baseURL(ctx) { return text(value(ctx, 'baseURL') || PVC_BASE).replace(/\/+$/, '') || PVC_BASE; }
function requestHeaders(referer) { return { Referer: referer || PVC_BASE + '/', 'User-Agent': PVC_UA, Accept: 'application/json,text/html,application/xhtml+xml' }; }
function imageHeaders(referer) { return { Referer: referer || PVC_BASE + '/', 'User-Agent': PVC_UA }; }
function playbackHeaders(referer) { return { Referer: referer || PVC_BASE + '/', Origin: PVC_BASE, 'User-Agent': PVC_UA, Accept: '*/*' }; }
function categoryAction(section) { return { type: 'category', pageId: section.id, id: section.id, title: section.title, itemAspectRatio: '16:9' }; }
function findSection(id) { return PVC_SECTIONS.find(function (section) { return section.id === id; }) || null; }
function withRank(item, index) { const copy = Object.assign({}, item); copy.rank = Number(index) + 1; return copy; }
function postId(ctx) { const raw = text(value(ctx, 'itemId') || value(ctx, 'id') || value(ctx, 'episodeId')); const match = /(?:^|\D)(\d+)(?:\D|$)/.exec(raw); return match ? match[1] : ''; }
function embeddedTerms(post) { const groups = post && post._embedded && post._embedded['wp:term'] || []; return [].concat.apply([], groups).filter(Boolean); }
function sourceOf(size) { return size && (size.source_url_avif || size.source_url_webp || size.source_url) || ''; }
function absoluteURL(base, relative) { try { return new URL(relative, base).toString(); } catch (_) { if (/^https?:\/\//i.test(relative)) return relative; return base.replace(/[^/]+(?:\?.*)?$/, '') + relative; } }
function year(date) { const match = /^(\d{4})/.exec(text(date)); return match ? Number(match[1]) : undefined; }
function normalizeContext(ctx) { if (typeof ctx === 'string') { try { return JSON.parse(ctx); } catch (_) { return {}; } } return ctx && typeof ctx === 'object' ? ctx : {}; }
function value(ctx, key) { if (!ctx) return ''; if (ctx[key] !== undefined && ctx[key] !== null) return ctx[key]; const bags = ['params', 'config', 'settings', 'parameters', 'pagination', 'pageInfo']; for (let i = 0; i < bags.length; i += 1) if (ctx[bags[i]] && ctx[bags[i]][key] !== undefined) return ctx[bags[i]][key]; return ''; }
function positiveInt(v, fallback) { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 ? n : fallback; }
function first(s, re) { const match = re.exec(s || ''); return match ? match[1] || '' : ''; }
function decode(v) { return text(v).replace(/\\\//g, '/').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#0*39;|&apos;/gi, "'").replace(/&#8217;/gi, "'").replace(/&#8230;/gi, '…').replace(/&nbsp;/gi, ' '); }
function clean(v) { return decode(text(v).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }
function text(v) { return v === undefined || v === null ? '' : String(v).trim(); }
function errorText(error) { return text(error && (error.message || error)) || '加载失败'; }

const PVC_EXPORTS = { getManifest: getManifest, getHome: getHome, getHomeSection: getHomeSection, getCategory: getCategory,
  getDetail: getDetail, getResourceVersions: getResourceVersions, resolvePlayback: resolvePlayback, search: search,
  onSearch: onSearch, getSearch: getSearch, play: play, getPlayback: getPlayback,
  __test: { postToItem: postToItem, trailerURL: trailerURL, parseMasterPlaylist: parseMasterPlaylist, resourceGroups: resourceGroups } };
if (typeof globalThis !== 'undefined') Object.keys(PVC_EXPORTS).forEach(function (key) { globalThis[key] = PVC_EXPORTS[key]; });
if (typeof module !== 'undefined' && module.exports) module.exports = PVC_EXPORTS;
