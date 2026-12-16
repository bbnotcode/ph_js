// @name Sex.com Dreamby Mini Library
'use strict';

const SX_SITE = 'https://www.sex.com';
const SX_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const SX_LOGO = 'https://www.sex.com/favicon.ico';
const SX_SECTIONS = [
  { id: 'latest', title: 'Latest Videos', path: '/en/videos', style: 'discover.spotlight' },
  { id: 'premium', title: 'Premium Uploads', path: '/en/videos/premium?order=publishedAt', style: 'discover.standard' }
];
const WidgetMetadata = { id: 'sex-com-dreamby', name: 'Sex.com', title: 'Sex.com', version: '1.0.0', author: 'Alan huang', site: SX_SITE, logo: SX_LOGO, icon: SX_LOGO, description: 'Sex.com baiPlay 自定义媒体库，支持首页、分类分页、搜索、详情与 HLS 播放。仅限年满 18 岁的用户使用。' };

function ctxOf(raw) { if (typeof raw === 'string') { try { return JSON.parse(raw); } catch (_) { return {}; } } return raw || {}; }
function val(c, names, fallback) { c = ctxOf(c); for (const n of names) { for (const src of [c, c.params, c.config, c.settings, c.parameters, c.pagination, c.pageInfo]) { const v = src && src[n]; if (v !== undefined && v !== null && String(v).trim()) return v; } } return fallback; }
function pageOf(c) { return Math.max(1, parseInt(val(c, ['page', 'pg', 'pageNumber', 'pageIndex'], 1), 10) || 1); }
function esc(s) { return String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\\u0026/g, '&').replace(/\\u003c/g, '<'); }
function clean(s) { return esc(String(s || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim(); }
function abs(u) { if (!u) return ''; try { return new URL(esc(u), SX_SITE).href; } catch (_) { return ''; } }
function headers(page) { return { Referer: page || SX_SITE + '/en', 'User-Agent': SX_UA }; }
function runtime() { return typeof Widget !== 'undefined' ? Widget : (typeof globalThis !== 'undefined' ? globalThis.Widget : null); }
function unwrap(r) { let x = r && (r.data ?? r.body ?? r.text ?? r); if (x && typeof x.text === 'function') return x.text(); if (typeof x === 'string') return x; if (x && typeof x === 'object' && typeof x.html === 'string') return x.html; return x == null ? '' : String(x); }
async function getText(url, referer) {
  const h = { Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8', 'User-Agent': SX_UA, Referer: referer || SX_SITE + '/en' };
  const w = runtime(); let r;
  if (w && w.http && typeof w.http.get === 'function') r = await w.http.get(url, { headers: h, timeout: 25 });
  else if (w && w.http && typeof w.http.request === 'function') r = await w.http.request({ url, method: 'GET', headers: h, timeout: 25 });
  else if (typeof $http !== 'undefined' && $http.get) r = await $http.get(url, { headers: h, timeout: 25 });
  else if (typeof fetch === 'function') r = await fetch(url, { headers: h });
  else throw new Error('当前运行环境没有可用的 HTTP 客户端');
  if (r && typeof r.text === 'function') { if (r.ok === false) throw new Error('Sex.com HTTP ' + r.status); return await r.text(); }
  return await unwrap(r);
}
function urlForPath(path, page) { const u = new URL(path, SX_SITE); if (page > 1) u.searchParams.set('page', page); return u.href; }
function cardItems(html, pageUrl) {
  const s = String(html || ''), marker = /<div\b(?=[^>]*\bdata-testid=["']video-card["'])(?=[^>]*\bdata-analytics-video_id=["'](\d+)["'])[^>]*>/gi;
  const hits = []; let m; while ((m = marker.exec(s))) hits.push({ at: m.index, id: m[1] });
  const out = [], seen = new Set();
  hits.forEach((h, i) => {
    const b = s.slice(h.at, hits[i + 1] ? hits[i + 1].at : Math.min(s.length, h.at + 16000));
    const href = (b.match(/<a\b[^>]*data-testid=["']video-link["'][^>]*href=["']([^"']+)/i) || b.match(/<a\b[^>]*href=["']([^"']*\/videos\/\d+[^"']*)/i) || [])[1];
    const title = (b.match(/<img\b[^>]*\balt=["']([^"']*)/i) || b.match(/data-title=["']([^"']*)/i) || [])[1];
    const img = (b.match(/<img\b[^>]*\bsrc=["']([^"']+)/i) || b.match(/<img\b[^>]*\bdata-src=["']([^"']+)/i) || [])[1];
    const duration = (b.match(/<time\b[^>]*>([\s\S]*?)<\/time>/i) || [])[1];
    if (!href || !title || seen.has(h.id)) return;
    seen.add(h.id); const detailUrl = abs(href), poster = abs(img), dur = clean(duration);
    out.push({ id: detailUrl, title: clean(title), subtitle: dur, type: 'movie', poster, backdrop: poster, aspectRatio: '16:9', metadataText: dur, imageHeaders: headers(pageUrl), action: { type: 'detail', itemId: detailUrl } });
  });
  return out;
}
function jsonLd(html) {
  const re = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(String(html || '')))) { try { const v = JSON.parse(m[1]); const xs = Array.isArray(v) ? v : [v]; const found = xs.find(x => x && (x['@type'] === 'VideoObject' || Array.isArray(x['@type']) && x['@type'].includes('VideoObject'))); if (found) return found; } catch (_) {} }
  return {};
}
function detailURL(c) { let raw = val(c, ['url', 'itemId', 'id', 'videoUrl', 'path'], ''); raw = String(raw || ''); if (/^\d+$/.test(raw)) return SX_SITE + '/en/videos/' + raw; if (/^https?:/i.test(raw)) { try { const u = new URL(raw); if (!/sex\.com$/i.test(u.hostname)) return ''; return u.href; } catch (_) { return ''; } } if (/^\/?(?:en\/)?videos\/\d+/.test(raw)) return abs(raw.startsWith('/') ? raw : '/' + raw); return ''; }
function durationSeconds(iso) { const m = String(iso || '').match(/T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/); return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0; }
function mediaUrl(d, html, itemUrl) { const source = (html.match(/<source\b[^>]*\bsrc=["']([^"']+)["'][^>]*type=["']application\/x-mpegurl/i) || html.match(/<source\b(?=[^>]*\bsrc=["']([^"']+))(?=[^>]*type=["']application\/x-mpegurl)[^>]*>/i) || []); return abs(d.contentUrl || source[1] || ''); }
function qualitiesFromManifest(body, masterUrl) {
  const lines = String(body || '').split(/\r?\n/), out = [], seen = new Set();
  for (let i = 0; i < lines.length; i++) { const m = lines[i].match(/#EXT-X-STREAM-INF:[^\n]*RESOLUTION=\d+x(\d+)/i); if (!m) continue; const next = lines.slice(i + 1).find(x => x.trim() && x.trim()[0] !== '#'); if (!next) continue; const h = +m[1], id = h + 'p'; if (seen.has(id)) continue; seen.add(id); let streamUrl = ''; try { streamUrl = new URL(next.trim().replace(/\\u0026/g, '&'), masterUrl).href; } catch (_) {} out.push({ id, title: id, height: h, url: streamUrl }); }
  return out.sort((a, b) => b.height - a.height);
}
function makeGroups(qs, itemUrl) { return qs.length ? [{ id: 'sex-com', title: 'Available quality', versions: qs.map((q, i) => ({ id: q.id, versionId: q.id, title: q.title, quality: q.title, default: i === 0, action: { type: 'play', itemId: itemUrl, versionId: q.id } })) }] : []; }
async function playable(ctx, itemUrl) {
  const html = await getText(itemUrl, itemUrl), d = jsonLd(html), master = mediaUrl(d, html, itemUrl);
  if (!master || !/^https?:\/\//i.test(master)) throw new Error('播放解析失败：详情页没有公开 HLS 地址');
  const body = await getText(master, itemUrl); const qs = qualitiesFromManifest(body, master);
  if (!qs.length && /^\s*#EXTM3U/m.test(body)) qs.push({ id: 'source', title: 'Source', height: 0, url: master });
  if (!qs.length) throw new Error('播放解析失败：HLS 主清单未提供可用变体');
  return { html, data: d, master, qualities: qs };
}

function getManifest() { return { ...WidgetMetadata, capabilities: { home: true, category: true, detail: true, search: true, resourceVersions: true, playback: true, aggregation: true, playbackHistory: true, resourceMatching: false }, aggregation: { search: true, playbackHistory: true, resourceMatching: false }, parameters: [{ name: 'baseUrl', title: '站点地址', type: 'input', value: SX_SITE, defaultValue: SX_SITE, required: true }] }; }
async function getHome(ctx) {
  let items = [], error = '';
  try { const u = SX_SITE + '/en'; items = cardItems(await getText(u), u).slice(0, 24); } catch (e) { error = String(e.message || e); }
  return { pageType: 'home', id: 'sex-com-home', title: 'Sex.com', heroAspectRatio: '16:9', hero: items.slice(0, 6).map(x => ({ ...x, action: { type: 'detail', itemId: x.id } })), sections: [{ id: 'latest', title: 'Latest Videos', style: 'discover.spotlight', lazy: false, items, moreAction: { type: 'category', pageId: 'latest', title: 'Latest Videos', itemAspectRatio: '16:9' }, error: error || undefined }, ...SX_SECTIONS.slice(1).map(s => ({ id: s.id, title: s.title, style: s.style, lazy: true, items: [], moreAction: { type: 'category', pageId: s.id, title: s.title, itemAspectRatio: '16:9' } }))] };
}
async function getHomeSection(ctx) { const c = ctxOf(ctx), id = String(val(c, ['sectionId', 'id', 'pageId'], 'latest')); const s = SX_SECTIONS.find(x => x.id === id) || SX_SECTIONS[0]; try { const u = urlForPath(s.path, 1), items = cardItems(await getText(u), u).slice(0, 24); if (s.style === 'discover.ranked') items.forEach((x, i) => x.rank = i + 1); return { id: s.id, title: s.title, style: s.style, lazy: false, items, moreAction: { type: 'category', pageId: s.id, title: s.title, itemAspectRatio: '16:9' } }; } catch (e) { return { id: s.id, title: s.title, style: s.style, lazy: false, items: [], subtitle: String(e.message || e) }; } }
function categoryPath(c) { const id = String(val(c, ['pageId', 'categoryId', 'id'], 'latest')); const s = SX_SECTIONS.find(x => x.id === id); if (s) return s.path; const p = String(val(c, ['path', 'url'], '')); if (/^https?:\/\//i.test(p)) { try { const u = new URL(p); if (u.hostname === 'www.sex.com') return u.pathname + u.search; } catch (_) {} } if (/^\/?en\/(videos|tags|pornstars)(\/|\?|$)/.test(id)) return id.startsWith('/') ? id : '/' + id; return '/en/videos'; }
async function getCategory(ctx) { const c = ctxOf(ctx), p = pageOf(c), path = categoryPath(c), u = urlForPath(path, p), html = await getText(u); const items = cardItems(html, u); const hasMore = html.includes('page=' + (p + 1)); return { pageType: 'category', id: String(val(c, ['pageId', 'id'], 'latest')), title: String(val(c, ['title'], path.includes('premium') ? 'Premium Uploads' : 'Videos')), style: 'media.posterGrid', itemAspectRatio: '16:9', page: p, hasMore, nextPage: hasMore ? p + 1 : undefined, items }; }
async function search(ctx) { const c = ctxOf(ctx), q = String(val(c, ['query', 'keyword', 'text', 'wd'], '')).trim(), p = pageOf(c); if (!q) return { pageType: 'search', title: 'Search', keyword: '', page: p, hasMore: false, items: [] }; const u = new URL('/en/videos', SX_SITE); u.searchParams.set('search', q); if (p > 1) u.searchParams.set('page', p); const html = await getText(u.href); const items = cardItems(html, u.href); return { pageType: 'search', title: 'Search: ' + q, keyword: q, page: p, hasMore: /[?&]page=(?:\d+)/.test(html) && html.includes('page=' + (p + 1)), nextPage: html.includes('page=' + (p + 1)) ? p + 1 : undefined, items }; }
async function getDetail(ctx) { const c = ctxOf(ctx), u = detailURL(c); if (!u) throw new Error('Sex.com 详情参数无效'); const html = await getText(u, u), d = jsonLd(html), title = clean(d.name || (html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || ''), poster = abs(d.thumbnailUrl || (html.match(/<meta\b[^>]*property=["']og:image["'][^>]*content=["']([^"']+)/i) || [])[1]), seconds = durationSeconds(d.duration), desc = clean(d.description || ''), groups = [];
  try { const q = (await playable(c, u)).qualities; groups.push(...makeGroups(q, u)); } catch (_) {}
  return { pageType: 'detail', id: u, itemId: u, title: title || 'Video', type: 'movie', poster, backdrop: poster, detailImageAspectRatio: '16:9', overview: desc, runtimeMinutes: seconds ? Math.round(seconds / 60) : undefined, year: d.uploadDate ? Number(String(d.uploadDate).slice(0, 4)) : undefined, genres: [], cast: (Array.isArray(d.actor) ? d.actor : []).map(a => typeof a === 'string' ? a : a.name).filter(Boolean), seasons: [], recommendations: cardItems(html, u).filter(x => x.id !== u).slice(0, 12), resourceGroups: groups }; }
async function getResourceVersions(ctx) { const c = ctxOf(ctx), u = detailURL(c); if (!u) throw new Error('Sex.com 资源参数无效'); const p = await playable(c, u); const groups = makeGroups(p.qualities, u); if (!groups.length) throw new Error('Sex.com 未返回可用画质'); return { itemId: u, groups }; }
async function resolvePlayback(ctx) { const c = ctxOf(ctx), u = detailURL(c); if (!u) throw new Error('Sex.com 播放参数无效'); const p = await playable(c, u), wanted = String(val(c, ['versionId', 'qualityId', 'quality'], '')); const q = p.qualities.find(x => x.id.toLowerCase() === wanted.toLowerCase()) || p.qualities[0]; return { url: q.url, container: 'm3u8', headers: headers(u), startPositionSeconds: 0, isLive: false, streamKind: 'hls' }; }

const exported = { WidgetMetadata, getManifest, getHome, getHomeSection, getCategory, getDetail, getResourceVersions, resolvePlayback, search, getPlayback: resolvePlayback, play: resolvePlayback, getSearch: search, onSearch: search };
if (typeof globalThis !== 'undefined') Object.assign(globalThis, exported);
if (typeof module !== 'undefined' && module.exports) module.exports = exported;
