/**
 * 青空次元 (Sorani) - Dreamby / baiPlay 自定义媒体库
 * Source: https://www.sorani.net/
 */

const SITE = "https://www.sorani.net";
const API = "https://api.sorani.cc/sorani-cms";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0 Safari/537.36";
const LOGO = `${API}/uploads/general/2026/03/general_20260329_055717_230142.png`;

function value(ctx, names, fallback) {
  if (typeof ctx === "string") {
    try { ctx = JSON.parse(ctx); } catch (_) { ctx = {}; }
  }
  ctx = ctx || {};
  for (const name of names) {
    const v = ctx[name] ?? ctx.params?.[name] ?? ctx.config?.[name] ?? ctx.settings?.[name];
    if (v !== undefined && v !== null && String(v).trim() !== "") return v;
  }
  return fallback;
}

function unwrap(response) {
  let body = response?.data ?? response?.body ?? response;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (_) { throw new Error("青空次元返回了非 JSON 数据"); }
  }
  if (body?.success === false || (body?.code && Number(body.code) !== 200)) {
    throw new Error(body?.message || body?.msg || `API ${body?.code}`);
  }
  return body?.data ?? body;
}

async function request(path, options) {
  options = options || {};
  const url = /^https?:\/\//i.test(path) ? path : `${API}${path}`;
  const headers = {
    Accept: "application/json, text/plain, */*",
    "User-Agent": UA,
    Referer: options.referer || `${SITE}/`,
    ...(options.headers || {})
  };
  let response;
  if (globalThis.Widget?.http?.get && (!options.method || options.method === "GET")) {
    response = await Widget.http.get(url, { headers });
  } else if (globalThis.Widget?.http?.request) {
    response = await Widget.http.request({ url, method: options.method || "GET", headers, body: options.body });
  } else if (globalThis.$http?.get && (!options.method || options.method === "GET")) {
    response = await $http.get(url, { headers });
  } else if (globalThis.$http?.request) {
    response = await $http.request({ url, method: options.method || "GET", headers, body: options.body });
  } else if (typeof fetch === "function") {
    response = await fetch(url, { method: options.method || "GET", headers, body: options.body });
    response = await response.json();
  } else {
    throw new Error("当前运行环境没有可用的 HTTP 客户端");
  }
  return unwrap(response);
}

function imageHeaders(referer) {
  return { Referer: referer || `${SITE}/`, "User-Agent": UA };
}

function mediaItem(v) {
  const id = Number(v?.id ?? v?.videoId ?? 0);
  const poster = v?.coverThumb || v?.cover || v?.coverSmall || v?.coverLarge || "";
  return {
    id: String(id),
    title: String(v?.title || "未命名"),
    subtitle: [v?.year, v?.categoryName, v?.latestEpisodeLabel].filter(Boolean).join(" · "),
    type: Number(v?.categoryId) === 2 ? "movie" : "series",
    poster,
    backdrop: v?.backgroundLarge || v?.backgroundImage || v?.coverOg || poster,
    overview: v?.summary || "",
    year: Number(v?.year) || undefined,
    rating: Number(v?.rating ?? v?.bangumiRating) || undefined,
    remarks: v?.latestEpisodeLabel || v?.statusText || "",
    badges: [v?.resolutions, v?.subtitleLangs].filter(Boolean),
    imageHeaders: imageHeaders(`${SITE}/anime/mal/${id}`),
    action: { type: "detail", itemId: String(id) }
  };
}

function getManifest() {
  return {
    id: "sorani-anime",
    name: "青空次元",
    title: "青空次元",
    version: "1.0.1",
    author: "Codex",
    logo: LOGO,
    icon: LOGO,
    site: SITE,
    capabilities: { home: true, category: true, detail: true, search: true, resourceVersions: true, playback: true, resourceMatching: false },
    aggregation: { search: true, playbackHistory: true, resourceMatching: false }
  };
}

const SECTIONS = [
  { id: "latest", title: "最新更新", style: "discover.standard", pageId: "latest" },
  { id: "hot", title: "近期热播", style: "discover.ranked", pageId: "hot" },
  { id: "tv", title: "TV 番剧", style: "discover.posterCompact", pageId: "tv" },
  { id: "movie", title: "动画电影", style: "discover.posterCompact", pageId: "movie" }
];

async function getHome() {
  let latest = [];
  let loadError = "";
  try { latest = (await request("/api/video/latest?limit=18")).map(mediaItem); }
  catch (error) { loadError = error?.message || "加载失败"; }
  return {
    pageType: "home",
    id: "sorani-home",
    title: "青空次元",
    heroAspectRatio: "16:9",
    hero: latest.slice(0, 6),
    sections: [{
      ...SECTIONS[0], lazy: false, subtitle: loadError, items: latest,
      moreAction: { type: "category", pageId: "latest", title: SECTIONS[0].title }
    }].concat(SECTIONS.slice(1).map(s => ({ ...s, lazy: true, items: [], moreAction: { type: "category", pageId: s.pageId, title: s.title } })))
  };
}

async function loadList(pageId, page, size) {
  if (pageId === "latest") return request(`/api/video/latest?limit=${size}`);
  if (pageId === "hot") return request(`/api/rank?contentType=video&period=hot&limit=${size}`);
  const categoryId = pageId === "movie" ? 2 : pageId === "tv" ? 1 : "";
  const params = new URLSearchParams({ page: String(page), size: String(size), enabled: "true", sortDesc: "true" });
  if (categoryId) params.set("categoryId", String(categoryId));
  const result = await request(`/api/video?${params}`);
  return result?.records || result?.list || result?.items || result?.content || result || [];
}

async function getHomeSection(ctx) {
  const id = String(value(ctx, ["sectionId", "id", "pageId"], "latest"));
  const meta = SECTIONS.find(s => s.id === id) || { id, title: String(value(ctx, ["title"], id)), style: "discover.standard", pageId: id };
  try {
    return { id, title: meta.title, style: meta.style, lazy: false, items: (await loadList(meta.pageId, 1, 18)).map(mediaItem) };
  } catch (error) {
    return { id, title: meta.title, subtitle: error?.message || "加载失败", style: meta.style, lazy: false, items: [] };
  }
}

async function getCategory(ctx) {
  const pageId = String(value(ctx, ["pageId", "id"], "latest"));
  const page = Math.max(1, Number(value(ctx, ["page"], 1)) || 1);
  const size = 24;
  const items = (await loadList(pageId, page, size)).map(mediaItem);
  return { pageType: "category", id: pageId, title: String(value(ctx, ["title"], SECTIONS.find(s => s.pageId === pageId)?.title || "全部番剧")), style: "media.posterGrid", itemAspectRatio: "2:3", page, hasMore: !["latest", "hot"].includes(pageId) && items.length >= size, items };
}

async function getDetail(ctx) {
  const id = Number(value(ctx, ["itemId", "id", "videoId"], 0));
  if (!id) throw new Error("缺少番剧 ID");
  const v = await request(`/api/video/${id}`, { referer: `${SITE}/anime/mal/${id}` });
  const episodes = (v?.episodes || []).filter(e => e?.enabled !== false && e?.enable !== false).map((e, index) => ({
    id: String(e.episodeId),
    title: e.episodeLabel || e.title || `第 ${index + 1} 集`,
    episodeNumber: Number(e.episodeOrder) || index + 1,
    badges: e.vipRequired || e.isVip ? ["VIP"] : ["免费"],
    action: { type: "play", itemId: String(id), episodeId: String(e.episodeId), versionId: `${id}|${e.episodeId}|anime_jp_m3u8`, title: e.episodeLabel || e.title }
  }));
  const poster = v.coverLarge || v.cover || "";
  return {
    pageType: "detail", id: String(id), type: Number(v.categoryId) === 2 ? "movie" : "series", title: v.title, originalTitle: v.alias || "",
    year: Number(v.year) || undefined, poster, backdrop: v.backgroundLarge || v.backgroundImage || v.coverOg || poster, detailImageAspectRatio: "16:9",
    imageHeaders: imageHeaders(`${SITE}/anime/mal/${id}`), overview: v.summary || "", rating: Number(v.rating ?? v.bangumiRating) || undefined,
    viewCountText: v.formattedViews || String(v.views || ""), favoriteCountText: v.formattedFavorites || String(v.favorites || ""), genres: v.tagList || [],
    cast: (v.actors || []).slice(0, 20).map(a => ({ name: a.actorName, role: a.roleName || a.actorTypeText || "", avatar: a.actorAvatar || a.roleAvatar, avatarReferer: `${SITE}/anime/mal/${id}` })),
    seasons: episodes.length ? [{ id: "main", title: "剧集", seasonNumber: 1, episodes }] : [],
    resourceGroups: episodes.length === 1 ? [{ id: "sorani", title: "青空次元", resources: [{ id: `${id}|${episodes[0].id}|anime_jp_m3u8`, title: episodes[0].title }] }] : []
  };
}

async function getResourceVersions(ctx) {
  const itemId = Number(value(ctx, ["itemId", "videoId", "id"], 0));
  const episodeId = Number(value(ctx, ["episodeId"], 0));
  if (episodeId) return { groups: [{ id: "sorani", title: "青空次元", versions: [{ id: `${itemId}|${episodeId}|anime_jp_m3u8`, title: "青空次元" }] }] };
  const detail = await getDetail({ itemId });
  const episodes = detail.seasons?.[0]?.episodes || [];
  return { groups: [{ id: "sorani", title: "青空次元", versions: episodes.map(e => ({ id: `${itemId}|${e.id}|anime_jp_m3u8`, title: e.title, episodeId: e.id })) }] };
}

function playbackFields(ctx) {
  ctx = ctx || {};
  const raw = value(ctx, ["versionId", "resourceId", "url", "path", "playUrl", "videoUrl"], "");
  const parts = String(raw).split("|");
  return {
    videoId: Number(value(ctx, ["itemId", "videoId"], parts[0] || 0)),
    episodeId: Number(value(ctx, ["episodeId", "id"], parts[1] || (/^\d+$/.test(String(raw)) ? raw : 0))),
    lineCode: String(value(ctx, ["lineCode"], parts[2] || "anime_jp_m3u8"))
  };
}

async function resolvePlayback(ctx) {
  const p = playbackFields(ctx);
  if (!p.episodeId) throw new Error("没有解析到剧集 ID");
  const referer = p.videoId ? `${SITE}/anime/mal/${p.videoId}/episode/01` : `${SITE}/`;
  const data = await request(`/api/video/episode/${p.episodeId}/play?lineCode=${encodeURIComponent(p.lineCode)}`, { referer });
  const url = data?.playUrl || data?.url || data?.hlsUrl;
  if (!data?.canPlay || !url) throw new Error(data?.message || "没有解析到播放地址");
  return { url, container: data?.hls || /\.m3u8(?:\?|$)/i.test(url) ? "hls" : "auto", headers: { "User-Agent": UA, Origin: SITE, Referer: referer }, startPositionSeconds: 0, isLive: false, streamKind: "vod" };
}

async function search(ctx) {
  const query = String(value(ctx, ["query", "keyword", "text"], "")).trim();
  if (!query) return { pageType: "search", query, items: [], hasMore: false };
  const page = Math.max(1, Number(value(ctx, ["page"], 1)) || 1);
  const params = new URLSearchParams({ page: String(page), size: "30", keyword: query, enabled: "true" });
  const result = await request(`/api/video?${params}`);
  const list = result?.records || result?.list || result?.items || result?.content || result || [];
  return { pageType: "search", query, page, hasMore: list.length >= 30, items: list.map(mediaItem) };
}

const api = { getManifest, getHome, getHomeSection, getCategory, getDetail, getResourceVersions, resolvePlayback, search,
  home: getHome, homeSection: getHomeSection, category: getCategory, detail: getDetail, versions: getResourceVersions,
  play: resolvePlayback, getPlayback: resolvePlayback, getSearch: search, onSearch: search };
Object.assign(globalThis, api);
if (typeof module !== "undefined") module.exports = api;
