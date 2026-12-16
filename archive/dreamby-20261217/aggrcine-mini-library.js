// @name 聚合影视 Mini Library

const AC_DEFAULT_BASE = 'https://av.cuct.ccwu.cc';
const AC_DEFAULT_SOURCE = 'hanime1';
const AC_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const WidgetMetadata = {
  id: 'aggrcine-mini-library',
  name: '聚合影视',
  title: '聚合影视',
  version: '1.0.4',
  requiredVersion: '0.0.1',
  author: 'Alan huang',
  site: AC_DEFAULT_BASE,
  logo: AC_DEFAULT_BASE + '/favicon.ico',
  icon: AC_DEFAULT_BASE + '/favicon.ico',
  description: 'av.cuct.ccwu.cc 原生自定义媒体库，支持切换聚合源、分类、搜索、详情、选集与直链播放。'
};

function getManifest() {
  return {
    id: WidgetMetadata.id, name: WidgetMetadata.name, title: WidgetMetadata.title,
    version: WidgetMetadata.version, requiredVersion: WidgetMetadata.requiredVersion,
    author: WidgetMetadata.author, site: WidgetMetadata.site,
    logo: WidgetMetadata.logo, icon: WidgetMetadata.icon, description: WidgetMetadata.description,
    capabilities: {
      home: true, category: true, detail: true, search: true,
      resourceVersions: true, playback: true, aggregation: true,
      playbackHistory: true, resourceMatching: false
    },
    aggregation: { search: true, playbackHistory: true, resourceMatching: false },
    parameters: [
      {
        name: 'baseUrl', title: '站点地址', type: 'input',
        value: AC_DEFAULT_BASE, defaultValue: AC_DEFAULT_BASE, required: true
      },
      {
        name: 'sourceKey', title: '内容源 Key', type: 'input',
        value: AC_DEFAULT_SOURCE, defaultValue: AC_DEFAULT_SOURCE, required: true,
        description: '默认 hanime1；可在站点首页查看全部源 Key，例如 huangdou、eporner、jable、missav。'
      }
    ]
  };
}

function normalizeContext(input) {
  if (!input) return {};
  if (typeof input === 'string') {
    try { return JSON.parse(input); } catch (_) { return {}; }
  }
  return input;
}

function valueFrom(input, names, fallback) {
  const root = normalizeContext(input);
  const bags = [root, root.params, root.config, root.settings, root.parameters, root.pagination, root.pageInfo];
  for (const bag of bags) {
    if (!bag) continue;
    for (const name of names) {
      if (bag[name] !== undefined && bag[name] !== null && bag[name] !== '') return bag[name];
    }
  }
  return fallback;
}

function text(value) { return value == null ? '' : String(value).trim(); }
function positiveInt(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
}
function unique(values) {
  const seen = {};
  return values.filter(function (value) {
    const key = text(value);
    if (!key || seen[key]) return false;
    seen[key] = true;
    return true;
  });
}
function baseURL(ctx) { return text(valueFrom(ctx, ['baseUrl', 'baseURL'], AC_DEFAULT_BASE)).replace(/\/+$/, ''); }
function sourceKey(ctx, fallback) { return text(valueFrom(ctx, ['sourceKey', 'source', 'srcKey'], fallback || AC_DEFAULT_SOURCE)); }
function apiURL(ctx, path) { return baseURL(ctx) + '/api/v1' + path; }
function absoluteURL(ctx, value) {
  value = text(value);
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  if (value.indexOf('//') === 0) return 'https:' + value;
  return baseURL(ctx) + '/' + value.replace(/^\/+/, '');
}
function requestHeaders(ctx) {
  return { Accept: 'application/json, text/plain, */*', Referer: baseURL(ctx) + '/', 'User-Agent': AC_UA };
}
function imageURL(ctx, source, value) {
  value = absoluteURL(ctx, value);
  return value ? apiURL(ctx, '/spiders/' + encodeURIComponent(source) + '/proxy?type=img&url=' + encodeURIComponent(value)) : '';
}
function pack(payload) { return 'ac:' + encodeURIComponent(JSON.stringify(payload)); }
function unpack(value) {
  value = text(value);
  if (value.indexOf('ac:') !== 0) return {};
  try { return JSON.parse(decodeURIComponent(value.slice(3))); } catch (_) { return {}; }
}

function unwrap(response) {
  if (response == null) return response;
  if (typeof response === 'string') {
    try { return JSON.parse(response); } catch (_) { return response; }
  }
  if (response.data !== undefined) return unwrap(response.data);
  if (response.body !== undefined) return unwrap(response.body);
  if (response.text !== undefined && typeof response.text !== 'function') return unwrap(response.text);
  return response;
}

async function httpJSON(ctx, url) {
  let response;
  const options = { headers: requestHeaders(ctx), timeout: 20 };
  if (typeof Widget !== 'undefined' && Widget.http) {
    if (typeof Widget.http.get === 'function') response = await Widget.http.get(url, options);
    else if (typeof Widget.http.request === 'function') response = await Widget.http.request({ url: url, method: 'GET', headers: options.headers, timeout: 20 });
  } else if (typeof $http !== 'undefined') {
    if (typeof $http.get === 'function') response = await $http.get(url, options);
    else if (typeof $http.request === 'function') response = await $http.request({ url: url, method: 'GET', headers: options.headers, timeout: 20 });
  } else if (typeof fetch === 'function') {
    const result = await fetch(url, { headers: options.headers });
    if (!result.ok) throw new Error('HTTP ' + result.status + ' ' + result.statusText);
    response = await result.text();
  }
  if (response === undefined) throw new Error('当前环境没有可用的 HTTP 客户端');
  const data = unwrap(response);
  if (!data || typeof data !== 'object') throw new Error('接口没有返回有效 JSON');
  if (data.error) throw new Error(text(data.error));
  return data;
}

function categoryPayload(value) {
  const decoded = unpack(value);
  return decoded.kind || decoded.source ? decoded : { kind: 'category', source: '', tid: text(value) };
}

function mediaItem(ctx, source, vod, index) {
  const rawId = text(vod && (vod.id !== undefined ? vod.id : vod.vod_id));
  const id = pack({ source: source, item: rawId });
  const poster = imageURL(ctx, source, vod && (vod.pic || vod.vod_pic));
  const title = text(vod && (vod.name || vod.vod_name)) || '未命名影片';
  const remarks = text(vod && (vod.remarks || vod.vod_remarks));
  return {
    id: id, title: title, name: title, type: /集|更新|完结/.test(remarks) ? 'series' : 'movie',
    poster: poster, backdrop: poster, aspectRatio: '2:3', imageFit: 'fill',
    subtitle: remarks, remarks: remarks, rank: index === undefined ? undefined : index + 1,
    action: { type: 'detail', itemId: id }
  };
}

function categoryAction(source, category) {
  return {
    type: 'category', pageId: pack({ kind: 'category', source: source, tid: text(category.tid) }),
    title: text(category.name) || '分类', itemAspectRatio: '2:3'
  };
}

function sourceAction(source, title) {
  return {
    type: 'category', pageId: pack({ kind: 'source', source: source }),
    title: title, itemAspectRatio: '2:3'
  };
}

function platformAction(platform, title) {
  return {
    type: 'category', pageId: pack({ kind: 'platform', platform: platform }),
    title: title + ' · 全部来源', itemAspectRatio: '2:3'
  };
}

function sourceCard(spider) {
  const source = text(spider.key);
  const title = text(spider.name) || source;
  return {
    id: pack({ kind: 'source', source: source }), title: title, name: title,
    type: 'category', subtitle: source + (spider.search ? ' · 可搜索' : ''),
    badges: spider.search ? ['可搜索'] : [], imageFit: 'fit',
    action: sourceAction(source, title)
  };
}

async function sourceHome(ctx, source) {
  return httpJSON(ctx, apiURL(ctx, '/spiders/' + encodeURIComponent(source) + '/home'));
}

async function categoryData(ctx, source, tid, page, ext) {
  let url = apiURL(ctx, '/spiders/' + encodeURIComponent(source) + '/category?tid=' + encodeURIComponent(tid) + '&pg=' + page);
  if (ext && Object.keys(ext).length) url += '&ext=' + encodeURIComponent(JSON.stringify(ext));
  return httpJSON(ctx, url);
}

async function getHome(rawCtx) {
  const ctx = normalizeContext(rawCtx);
  try {
    const spiders = await httpJSON(ctx, apiURL(ctx, '/spiders'));
    const list = Array.isArray(spiders) ? spiders : [];
    const platforms = [
      { id: 'anime', title: '动漫' },
      { id: 'short', title: '短剧' },
      { id: 'adult', title: '成人' }
    ];
    const sections = platforms.map(function (platform) {
      const items = list.filter(function (spider) { return text(spider.platform) === platform.id; }).map(sourceCard);
      return {
        id: 'sources-' + platform.id, title: platform.title,
        style: 'discover.annualClassic', lazy: false,
        moreAction: platformAction(platform.id, platform.title),
        items: items.slice(0, 4)
      };
    }).filter(function (section) { return section.items.length > 0; });
    return {
      pageType: 'home', id: 'aggrcine-home', title: '聚合影视', sections: sections
    };
  } catch (error) {
    return {
      pageType: 'home', id: 'aggrcine-home', title: '聚合影视',
      sections: [{ id: 'error', title: '加载失败', subtitle: error.message, style: 'discover.standard', lazy: false, items: [] }]
    };
  }
}

async function getHomeSection(rawCtx) {
  const ctx = normalizeContext(rawCtx);
  const payload = categoryPayload(valueFrom(ctx, ['sectionId', 'id', 'pageId'], ''));
  const source = payload.source || sourceKey(ctx);
  const tid = payload.tid || '__home__';
  try {
    let list = [];
    if (tid === '__home__') list = (await sourceHome(ctx, source)).list || [];
    else list = (await categoryData(ctx, source, tid, 1, {})).list || [];
    return {
      id: pack({ source: source, tid: tid }), title: text(ctx.title) || '最新内容',
      style: 'discover.posterCompact', lazy: false,
      items: list.map(function (vod, index) { return mediaItem(ctx, source, vod, index); }).slice(0, 24)
    };
  } catch (error) {
    return { id: pack({ source: source, tid: tid }), title: text(ctx.title) || '内容', subtitle: error.message, style: 'discover.posterCompact', lazy: false, items: [] };
  }
}

async function getCategory(rawCtx) {
  const ctx = normalizeContext(rawCtx);
  const payload = categoryPayload(valueFrom(ctx, ['pageId', 'id', 'categoryId'], ''));
  const source = payload.source || sourceKey(ctx);
  const tid = payload.tid || '__home__';
  const page = positiveInt(valueFrom(ctx, ['page', 'pg', 'currentPage', 'pageNumber', 'pageIndex'], 1), 1);
  let ext = valueFrom(ctx, ['ext', 'filters'], {});
  if (typeof ext === 'string') { try { ext = JSON.parse(ext); } catch (_) { ext = {}; } }
  try {
    if (payload.kind === 'platform') {
      const spiders = await httpJSON(ctx, apiURL(ctx, '/spiders'));
      const all = (Array.isArray(spiders) ? spiders : []).filter(function (spider) {
        return text(spider.platform) === text(payload.platform);
      });
      const pageSize = 20;
      const start = (page - 1) * pageSize;
      const totalPages = Math.max(1, Math.ceil(all.length / pageSize));
      const platformNames = { anime: '动漫', short: '短剧', adult: '成人' };
      return {
        pageType: 'category', id: pack({ kind: 'platform', platform: payload.platform }),
        title: text(ctx.title) || ((platformNames[payload.platform] || payload.platform) + ' · 全部来源'),
        style: 'discover.annualClassic', itemAspectRatio: '2:3', page: page,
        pagecount: totalPages, totalPages: totalPages, total: all.length,
        hasMore: start + pageSize < all.length, nextPage: page + 1,
        items: all.slice(start, start + pageSize).map(sourceCard)
      };
    }
    if (payload.kind === 'source') {
      const home = await sourceHome(ctx, source);
      const categories = Array.isArray(home.categories) ? home.categories : [];
      const list = Array.isArray(home.list) ? home.list : [];
      if (categories.length) {
        return {
          pageType: 'category', id: pack({ kind: 'source', source: source }),
          title: text(ctx.title) || source, style: 'discover.annualClassic', itemAspectRatio: '2:3',
          page: 1, hasMore: false,
          items: categories.map(function (category) {
            return {
              id: pack({ kind: 'category', source: source, tid: text(category.tid) }),
              title: text(category.name), name: text(category.name), type: 'category', subtitle: source,
              action: categoryAction(source, category)
            };
          })
        };
      }
      return {
        pageType: 'category', id: pack({ kind: 'source', source: source }), title: text(ctx.title) || source,
        style: 'media.posterGrid', itemAspectRatio: '2:3', page: 1, hasMore: false,
        items: list.map(function (vod, index) { return mediaItem(ctx, source, vod, index); })
      };
    }
    const data = tid === '__home__' ? await sourceHome(ctx, source) : await categoryData(ctx, source, tid, page, ext || {});
    const list = Array.isArray(data.list) ? data.list : [];
    const totalPages = positiveInt(data.pagecount || data.totalPages, 1);
    return {
      pageType: 'category', id: pack({ source: source, tid: tid }), title: text(ctx.title) || source,
      style: 'media.posterGrid', itemAspectRatio: '2:3', page: page,
      pagecount: totalPages, totalPages: totalPages, total: Number(data.total) || undefined,
      hasMore: totalPages > page || (!data.pagecount && list.length > 0), nextPage: page + 1,
      items: list.map(function (vod, index) { return mediaItem(ctx, source, vod, index); })
    };
  } catch (error) {
    return {
      pageType: 'category', id: pack({ source: source, tid: tid }), title: text(ctx.title) || source,
      subtitle: error.message, style: 'media.posterGrid', itemAspectRatio: '2:3', page: page, hasMore: false, items: []
    };
  }
}

async function detailData(ctx, source, item) {
  return httpJSON(ctx, apiURL(ctx, '/spiders/' + encodeURIComponent(source) + '/detail?id=' + encodeURIComponent(item)));
}

function episodePayload(source, item, episode) {
  return pack({ source: source, item: item, episode: text(episode.id), flag: text(episode.flag), name: text(episode.name) });
}

function qualityHeight(episode) {
  const match = text(episode && episode.name).match(/(?:^|\D)(\d{3,4})\s*[pP](?:\D|$)/);
  return match ? Number(match[1]) : 0;
}

function qualityEpisodes(episodes) {
  return episodes.length > 1 && episodes.every(function (episode) { return qualityHeight(episode) > 0; });
}

function qualityGroup(source, item, itemId, episodes) {
  const sorted = episodes.slice().sort(function (a, b) { return qualityHeight(b) - qualityHeight(a); });
  const defaultIndex = source === 'hanime1' ? sorted.length - 1 : 0;
  return {
    id: 'quality', title: '画质',
    versions: sorted.map(function (episode, index) {
      // Hanime1 的签名地址在详情响应中已经生成，直接随版本动作传给
      // resolvePlayback，避免用户点击播放后再次请求详情导致宿主脚本超时。
      const versionId = source === 'hanime1'
        ? pack({ source: source, item: item, quality: text(episode.name), direct: text(episode.id), flag: text(episode.flag), name: text(episode.name) })
        : episodePayload(source, item, episode);
      return {
        id: versionId, name: text(episode.name),
        subtitle: source === 'hanime1' && index === defaultIndex ? '流畅播放（默认）' : (index === 0 ? '最高画质 · 起播可能较慢' : '切换时请稍候'),
        default: index === defaultIndex,
        action: { type: 'play', itemId: itemId, episodeId: versionId, versionId: versionId }
      };
    })
  };
}

function playbackGroup(itemId, episodeId, episode) {
  return {
    id: 'line-' + (text(episode.flag) || 'default'), title: text(episode.flag) || '默认线路',
    versions: [{
      id: episodeId, name: text(episode.name) || '播放', subtitle: text(episode.flag), default: true,
      action: { type: 'play', itemId: itemId, episodeId: episodeId, versionId: episodeId }
    }]
  };
}

async function getDetail(rawCtx) {
  const ctx = normalizeContext(rawCtx);
  const packed = unpack(valueFrom(ctx, ['itemId', 'id'], ''));
  const source = packed.source || sourceKey(ctx);
  const item = packed.item || text(valueFrom(ctx, ['itemId', 'id'], ''));
  if (!item) throw new Error('缺少详情 ID');
  const data = await detailData(ctx, source, item);
  const episodes = Array.isArray(data.episodes) ? data.episodes : [];
  const remarks = text(data.remarks);
  const hasQualities = qualityEpisodes(episodes);
  const isSeries = !hasQualities && (episodes.length > 1 || /集|更新|完结/.test(remarks));
  const id = pack({ source: source, item: item });
  const poster = imageURL(ctx, source, data.pic);
  const episodeItems = episodes.map(function (episode, index) {
    const epId = episodePayload(source, item, episode);
    return {
      id: epId, title: text(episode.name) || ('第 ' + (index + 1) + ' 集'),
      name: text(episode.name), seasonNumber: 1, episodeNumber: index + 1,
      action: { type: 'play', itemId: id, episodeId: epId, versionId: epId }
    };
  });
  const firstEpId = episodes.length ? episodePayload(source, item, episodes[0]) : '';
  return {
    pageType: 'detail', id: id, type: isSeries ? 'series' : 'movie',
    title: text(data.name) || item, poster: poster, backdrop: poster, detailImageAspectRatio: '2:3',
    overview: text(data.content), year: positiveInt(data.year, undefined),
    genres: unique(text(data.category).split(/[,，/]/)), cast: unique(text(data.actor).split(/[,，/]/)).map(function (name) { return { name: name }; }),
    director: text(data.director), area: text(data.area), remarks: remarks,
    seasons: isSeries ? [{ id: pack({ source: source, item: item, season: 1 }), title: '选集', seasonNumber: 1, episodes: episodeItems }] : [],
    resourceGroups: !isSeries && episodes.length ? [hasQualities ? qualityGroup(source, item, id, episodes) : playbackGroup(id, firstEpId, episodes[0])] : [],
    recommendations: []
  };
}

async function getResourceVersions(rawCtx) {
  const ctx = normalizeContext(rawCtx);
  let episode = unpack(valueFrom(ctx, ['episodeId', 'versionId'], ''));
  const itemPacked = unpack(valueFrom(ctx, ['itemId', 'id'], ''));
  const source = episode.source || itemPacked.source || sourceKey(ctx);
  const item = episode.item || itemPacked.item || text(valueFrom(ctx, ['itemId', 'id'], ''));
  const itemId = pack({ source: source, item: item });
  if (!episode.episode) {
    const data = await detailData(ctx, source, item);
    const episodes = Array.isArray(data.episodes) ? data.episodes : [];
    if (!episodes.length) throw new Error('没有可用播放线路');
    if (qualityEpisodes(episodes)) {
      return { itemId: itemId, groups: [qualityGroup(source, item, itemId, episodes)] };
    }
    episode = unpack(episodePayload(source, item, episodes[0]));
  }
  const episodeId = pack(episode);
  return { itemId: itemId, episodeId: episodeId, groups: [playbackGroup(itemId, episodeId, { name: episode.name, flag: episode.flag })] };
}

async function resolvePlayback(rawCtx) {
  const ctx = normalizeContext(rawCtx);
  let payload = unpack(valueFrom(ctx, ['versionId', 'episodeId'], ''));
  const itemPacked = unpack(valueFrom(ctx, ['itemId', 'id'], ''));
  const source = payload.source || itemPacked.source || sourceKey(ctx);
  const item = payload.item || itemPacked.item;
  if (source === 'hanime1' && payload.direct) {
    return {
      url: absoluteURL(ctx, payload.direct), container: 'mp4',
      headers: {},
      startPositionSeconds: Number(valueFrom(ctx, ['startPositionSeconds'], 0)) || 0,
      isLive: false, streamKind: 'vod'
    };
  }
  if (source === 'hanime1' && payload.quality) {
    const fresh = await detailData(ctx, source, item);
    const choices = Array.isArray(fresh.episodes) ? fresh.episodes : [];
    const selected = choices.filter(function (episode) { return text(episode.name) === text(payload.quality); })[0]
      || choices.slice().sort(function (a, b) { return qualityHeight(b) - qualityHeight(a); })[0];
    if (!selected || !selected.id) throw new Error('Hanime1 没有返回可用的 ' + text(payload.quality) + ' 地址');
    return {
      url: absoluteURL(ctx, selected.id), container: 'mp4',
      headers: {},
      startPositionSeconds: Number(valueFrom(ctx, ['startPositionSeconds'], 0)) || 0,
      isLive: false, streamKind: 'vod'
    };
  }
  if (!payload.episode) {
    const data = await detailData(ctx, source, item);
    let episodes = Array.isArray(data.episodes) ? data.episodes : [];
    if (!episodes.length) throw new Error('没有可用播放地址');
    if (qualityEpisodes(episodes)) episodes = episodes.slice().sort(function (a, b) {
      return source === 'hanime1' ? qualityHeight(a) - qualityHeight(b) : qualityHeight(b) - qualityHeight(a);
    });
    payload = unpack(episodePayload(source, item, episodes[0]));
  }
  const url = apiURL(ctx, '/spiders/' + encodeURIComponent(source) + '/play?flag=' + encodeURIComponent(payload.flag || '') + '&id=' + encodeURIComponent(payload.episode));
  const data = await httpJSON(ctx, url);
  const mediaURL = absoluteURL(ctx, data.url);
  if (!mediaURL) throw new Error(text(data.msg) || '播放接口没有返回媒体地址');
  let typeURL = mediaURL;
  const nestedURL = mediaURL.match(/[?&]url=([^&#]+)/i);
  if (nestedURL) { try { typeURL = decodeURIComponent(nestedURL[1]); } catch (_) {} }
  const cleanURL = typeURL.split('#')[0].split('?')[0].toLowerCase();
  const container = cleanURL.endsWith('.m3u8') ? 'm3u8' : cleanURL.endsWith('.mpd') ? 'mpd' : cleanURL.endsWith('.mp4') ? 'mp4' : 'auto';
  return {
    url: mediaURL, container: container, headers: data.header || {},
    startPositionSeconds: Number(valueFrom(ctx, ['startPositionSeconds'], 0)) || 0,
    isLive: false, streamKind: 'vod'
  };
}

async function search(rawCtx) {
  const ctx = normalizeContext(rawCtx);
  const source = sourceKey(ctx);
  const query = text(valueFrom(ctx, ['query', 'keyword', 'text', 'wd'], ''));
  const page = positiveInt(valueFrom(ctx, ['page', 'pg', 'currentPage', 'pageNumber'], 1), 1);
  if (!query) return { pageType: 'search', title: '搜索', query: '', page: page, hasMore: false, items: [] };
  try {
    const data = await httpJSON(ctx, apiURL(ctx, '/spiders/' + encodeURIComponent(source) + '/search?wd=' + encodeURIComponent(query) + '&pg=' + page));
    const list = Array.isArray(data.list) ? data.list : [];
    const totalPages = positiveInt(data.pagecount || data.totalPages, 0);
    return {
      pageType: 'search', id: 'search-' + source, title: '“' + query + '”', query: query, page: page,
      pagecount: totalPages || undefined, totalPages: totalPages || undefined,
      hasMore: totalPages ? page < totalPages : list.length > 0,
      items: list.map(function (vod, index) { return mediaItem(ctx, source, vod, index); })
    };
  } catch (error) {
    return { pageType: 'search', title: '“' + query + '”', subtitle: error.message, query: query, page: page, hasMore: false, items: [] };
  }
}

const home = getHome;
const homeSection = getHomeSection;
const getSection = getHomeSection;
const category = getCategory;
const detail = getDetail;
const getVersions = getResourceVersions;
const versions = getResourceVersions;
const resolvePlay = resolvePlayback;
const play = resolvePlayback;
const getPlayinfo = resolvePlayback;
const quickSearch = search;
const getSearch = search;
const onSearch = search;

if (typeof globalThis !== 'undefined') {
  Object.assign(globalThis, {
    WidgetMetadata: WidgetMetadata, getManifest: getManifest, getHome: getHome, home: home,
    getHomeSection: getHomeSection, homeSection: homeSection, getSection: getSection,
    getCategory: getCategory, category: category, getDetail: getDetail, detail: detail,
    getResourceVersions: getResourceVersions, getVersions: getVersions, versions: versions,
    resolvePlayback: resolvePlayback, resolvePlay: resolvePlay, play: play, getPlayinfo: getPlayinfo,
    search: search, quickSearch: quickSearch, getSearch: getSearch, onSearch: onSearch
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    WidgetMetadata: WidgetMetadata, getManifest: getManifest, getHome: getHome,
    getHomeSection: getHomeSection, getCategory: getCategory, getDetail: getDetail,
    getResourceVersions: getResourceVersions, resolvePlayback: resolvePlayback, search: search
  };
}
