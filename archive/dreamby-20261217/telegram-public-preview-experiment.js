// @name Telegram Public Preview Experiment

const TP_ID = 'telegram-public-preview-experiment';
const TP_NAME = 'Telegram 公开频道实验版';
const TP_BASE = 'https://t.me';
const TP_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const TP_PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#172554"/><circle cx="640" cy="360" r="120" fill="#38bdf8"/><path d="M608 294v132l120-66-120-66Z" fill="white"/></svg>'
);

function getManifest() {
  return {
    id: TP_ID,
    name: TP_NAME,
    title: TP_NAME,
    version: '0.1.0',
    author: 'Alan huang',
    description: '最小实验：输入一个允许网页预览的 Telegram 公开频道，读取网页可播放视频并在播放前刷新直链。',
    capabilities: {
      home: true,
      category: true,
      detail: true,
      resourceVersions: true,
      playback: true,
      search: false,
      resourceMatching: false
    },
    aggregation: {
      search: false,
      playbackHistory: true,
      resourceMatching: false
    },
    parameters: [
      {
        name: 'channel',
        title: 'Telegram 公开频道链接',
        type: 'input',
        required: true,
        description: '例如 https://t.me/telegram 或 @telegram。频道必须允许网页预览。'
      }
    ]
  };
}

async function getHome(ctx) {
  const source = readSource(ctx);
  if (!source) return setupHome();
  try {
    const videos = await loadChannel(source);
    return {
      pageType: 'home',
      id: TP_ID + ':home',
      title: '@' + source.username,
      heroAspectRatio: '16:9',
      hero: videos.slice(0, 1).map(toItem),
      sections: [
        {
          id: 'latest',
          title: '网页可播放视频',
          subtitle: videos.length + ' 条',
          style: 'discover.standard',
          lazy: false,
          items: videos.slice(0, 18).map(toItem),
          moreAction: {
            type: 'category',
            pageId: 'latest',
            title: '@' + source.username,
            itemAspectRatio: '16:9'
          }
        }
      ]
    };
  } catch (error) {
    return diagnosticHome(source, error);
  }
}

async function getHomeSection(ctx) {
  const source = readSource(ctx);
  if (!source) return { id: 'latest', title: '网页可播放视频', style: 'discover.standard', lazy: false, items: [] };
  try {
    const videos = await loadChannel(source);
    return {
      id: 'latest',
      title: '网页可播放视频',
      style: 'discover.standard',
      lazy: false,
      items: videos.slice(0, 18).map(toItem)
    };
  } catch (error) {
    return { id: 'latest', title: '读取失败', subtitle: errorMessage(error), style: 'discover.standard', lazy: false, items: [] };
  }
}

async function getCategory(ctx) {
  const source = requireSource(ctx);
  const videos = await loadChannel(source);
  return {
    pageType: 'category',
    id: 'latest',
    title: '@' + source.username,
    style: 'media.posterGrid',
    itemAspectRatio: '16:9',
    page: 1,
    hasMore: false,
    items: videos.map(toItem)
  };
}

async function getDetail(ctx) {
  const args = argsify(ctx);
  const source = requireSource(args);
  const identity = decodeIdentity(args.itemId || args.id || args.versionId);
  if (!identity) throw new Error('视频标识无效。');
  const video = await findVideo(source, identity);
  if (!video) throw new Error('没有找到这条 Telegram 视频，请返回列表刷新后重试。');
  return {
    pageType: 'detail',
    id: video.id,
    type: 'movie',
    mediaType: 'video',
    title: video.title,
    poster: video.poster,
    backdrop: video.poster,
    detailImageAspectRatio: video.aspectRatio,
    overview: video.text || video.postURL,
    imageHeaders: pageHeaders(video.postURL),
    posterHeaders: pageHeaders(video.postURL),
    resourceGroups: groupsFor(video)
  };
}

async function getResourceVersions(ctx) {
  const args = argsify(ctx);
  const source = requireSource(args);
  const identity = decodeIdentity(args.itemId || args.id || args.versionId);
  if (!identity) throw new Error('视频标识无效。');
  const video = await findVideo(source, identity);
  if (!video) throw new Error('没有找到这条 Telegram 视频。');
  return {
    itemId: video.id,
    groups: groupsFor(video)
  };
}

async function resolvePlayback(ctx) {
  const args = argsify(ctx);
  const source = requireSource(args);
  const identity = decodeIdentity(args.itemId || args.id || args.versionId);
  if (!identity) throw new Error('视频标识无效。');

  const refreshed = await loadPostVideo(source, identity);
  if (!refreshed || !/^https?:\/\//i.test(refreshed.url)) {
    throw new Error('Telegram 没有为这条视频提供公开网页直链。大文件或受限内容无法由纯脚本播放。');
  }
  return {
    url: refreshed.url,
    container: inferContainer(refreshed.url),
    headers: playbackHeaders(refreshed.postURL),
    startPositionSeconds: 0,
    isLive: false,
    streamKind: 'vod'
  };
}

function groupsFor(video) {
  return [
    {
      id: 'telegram-web',
      title: 'Telegram 网页直链',
      versions: [
        {
          id: video.id,
          name: '原始视频',
          subtitle: '播放时刷新地址',
          default: true,
          requiresResolve: true,
          action: {
            type: 'play',
            itemId: video.id,
            versionId: video.id,
            title: video.title,
            requiresResolve: true
          }
        }
      ]
    }
  ];
}

function toItem(video) {
  return {
    id: video.id,
    title: video.title,
    subtitle: video.duration || video.postPath,
    type: 'movie',
    mediaType: 'video',
    poster: video.poster,
    backdrop: video.poster,
    aspectRatio: video.aspectRatio,
    imageFit: 'fill',
    imageHeaders: pageHeaders(video.postURL),
    posterHeaders: pageHeaders(video.postURL),
    overview: video.text || video.postURL,
    action: { type: 'detail', itemId: video.id, title: video.title }
  };
}

async function loadChannel(source) {
  const html = await fetchPage(TP_BASE + '/s/' + source.username);
  if (!/tgme_widget_message/i.test(html)) {
    throw new Error('链接有效，但该频道没有开放 Telegram 网页消息预览；纯脚本无法读取。');
  }
  const videos = parseVideos(html, source);
  if (videos.length) return videos;
  if (/Media is too big|message_media_not_supported/i.test(html)) {
    throw new Error('频道可以预览，但当前视频都是 Telegram 网页不提供直链的大文件。');
  }
  throw new Error('频道网页中没有找到可直接播放的视频。');
}

async function findVideo(source, identity) {
  const videos = await loadChannel(source);
  return videos.find(function (video) {
    return video.postPath === identity.postPath && String(video.mediaIndex) === String(identity.mediaIndex);
  }) || null;
}

async function loadPostVideo(source, identity) {
  const urls = [
    TP_BASE + '/' + identity.postPath + '?embed=1&mode=tme',
    TP_BASE + '/s/' + identity.postPath
  ];
  for (let index = 0; index < urls.length; index += 1) {
    try {
      const html = await fetchPage(urls[index], true);
      const videos = parseVideos(html, source);
      const found = videos.find(function (video) {
        return video.postPath === identity.postPath && String(video.mediaIndex) === String(identity.mediaIndex);
      });
      if (found && found.url) return found;
    } catch (_) {}
  }
  return null;
}

function parseVideos(html, source) {
  const result = [];
  const blocks = String(html || '').split(/<div\b[^>]*class=["'][^"']*tgme_widget_message_wrap[^"']*["'][^>]*>/i);
  blocks.forEach(function (block) {
    if (!/js-message_video_player/i.test(block)) return;
    const blockPath = decodeHTML(attr(block, 'data-post'));
    const text = cleanText(first(block, /<div\b[^>]*class=["'][^"']*tgme_widget_message_text[^"']*["'][^>]*>([\s\S]*?)<\/div>/i));
    const players = matchAll(block, /<a\b([^>]*class=["'][^"']*js-message_video_player[^"']*["'][^>]*)>([\s\S]*?)(?=<\/a>)/gi);
    players.forEach(function (match, mediaIndex) {
      const playerHTML = '<a ' + (match[1] || '') + '>' + (match[2] || '') + '</a>';
      const href = absoluteURL(decodeHTML(attr(match[1], 'href')));
      const postPath = postPathFromURL(href) || blockPath;
      if (!postPath) return;
      const url = absoluteURL(decodeHTML(attr(playerHTML, 'src')));
      if (!/^https?:\/\//i.test(url)) return;
      const poster = absoluteURL(decodeHTML(first(playerHTML, /background-image\s*:\s*url\((?:'|")?([^'")]+)(?:'|")?\)/i))) || TP_PLACEHOLDER;
      const duration = cleanText(first(playerHTML, /<time\b[^>]*class=["'][^"']*message_video_duration[^"']*["'][^>]*>([\s\S]*?)<\/time>/i));
      result.push({
        id: encodeIdentity(postPath, mediaIndex),
        postPath,
        mediaIndex,
        postURL: TP_BASE + '/' + postPath,
        title: firstUsefulLine(text) || '@' + source.username + ' #' + postPath.split('/').pop(),
        text,
        url,
        poster,
        duration,
        aspectRatio: aspectRatio(playerHTML)
      });
    });
  });
  return result;
}

async function fetchPage(url, fresh) {
  const headers = pageHeaders(TP_BASE + '/');
  if (fresh) {
    headers['Cache-Control'] = 'no-cache';
    headers.Pragma = 'no-cache';
  }
  const client = httpClient();
  if (!client) throw new Error('当前 Dreamby 环境没有可用的 HTTP 客户端。');
  const response = await client(url, headers);
  const status = Number(response && (response.status || response.statusCode) || 0);
  const html = responseText(response);
  if (status >= 400) throw new Error('Telegram 返回 HTTP ' + status);
  if (!html) throw new Error('Telegram 返回了空页面。');
  return html;
}

function httpClient() {
  if (typeof Widget !== 'undefined' && Widget.http) {
    if (typeof Widget.http.get === 'function') {
      return async function (url, headers) {
        return Widget.http.get(url, { headers, timeout: 20 });
      };
    }
    if (typeof Widget.http.request === 'function') {
      return async function (url, headers) {
        return Widget.http.request({ url, method: 'GET', headers, timeout: 20 });
      };
    }
  }
  if (typeof $http !== 'undefined') {
    if (typeof $http.get === 'function') {
      return async function (url, headers) {
        return $http.get(url, { headers, timeout: 20 });
      };
    }
    if (typeof $http.request === 'function') {
      return async function (url, headers) {
        return $http.request({ url, method: 'GET', headers, timeout: 20 });
      };
    }
  }
  if (typeof fetch === 'function') {
    return async function (url, headers) {
      const response = await fetch(url, { headers, redirect: 'follow' });
      return { status: response.status, data: await response.text() };
    };
  }
  return null;
}

function readSource(ctx) {
  const args = argsify(ctx);
  const params = args.params || args.config || args.settings || args.parameters || {};
  const raw = params.channel || params.link || params.url || args.channel || args.link || args.url;
  const username = telegramUsername(raw);
  return username ? { username } : null;
}

function requireSource(ctx) {
  const source = readSource(ctx);
  if (!source) throw new Error('请填写公开频道链接，例如 https://t.me/telegram。');
  return source;
}

function telegramUsername(value) {
  const text = stringValue(value).trim();
  if (/^@?[A-Za-z0-9_]{4,}$/i.test(text)) return text.replace(/^@/, '');
  if (/^https?:\/\/(?:www\.)?t\.me\/(?:\+|joinchat\/|c\/)/i.test(text)) return '';
  const match = text.match(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\/(?:s\/)?([A-Za-z0-9_]{4,})(?:\/\d+)?(?:[/?#].*)?$/i);
  return match ? match[1] : '';
}

function setupHome() {
  return {
    pageType: 'home',
    id: TP_ID + ':setup',
    title: TP_NAME,
    hero: [],
    sections: [
      {
        id: 'setup',
        title: '先填写频道链接',
        subtitle: '参数中只需填写一个允许网页预览的 Telegram 公开频道',
        style: 'discover.standard',
        lazy: false,
        items: []
      }
    ]
  };
}

function diagnosticHome(source, error) {
  return {
    pageType: 'home',
    id: TP_ID + ':diagnostic',
    title: '@' + source.username,
    hero: [],
    sections: [
      {
        id: 'diagnostic',
        title: '频道读取结果',
        subtitle: errorMessage(error),
        style: 'discover.standard',
        lazy: false,
        items: []
      }
    ]
  };
}

function pageHeaders(referer) {
  return {
    Referer: referer || TP_BASE + '/',
    'User-Agent': TP_UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
  };
}

function playbackHeaders(referer) {
  return {
    Referer: referer || TP_BASE + '/',
    Origin: TP_BASE,
    'User-Agent': TP_UA,
    Accept: 'video/mp4,video/*,*/*'
  };
}

function responseText(response) {
  if (typeof response === 'string') return response;
  if (!response) return '';
  if (typeof response.data === 'string') return response.data;
  if (typeof response.body === 'string') return response.body;
  if (typeof response.text === 'string') return response.text;
  if (response.data && typeof response.data.html === 'string') return response.data.html;
  return '';
}

function encodeIdentity(postPath, mediaIndex) {
  return TP_ID + ':' + encodeURIComponent(postPath) + ':' + String(mediaIndex || 0);
}

function decodeIdentity(value) {
  const parts = stringValue(value).split(':');
  if (parts[0] !== TP_ID || parts.length < 3) return null;
  try {
    return { postPath: decodeURIComponent(parts[1]), mediaIndex: Number(parts[2] || 0) };
  } catch (_) {
    return null;
  }
}

function postPathFromURL(value) {
  const match = stringValue(value).match(/^https?:\/\/(?:www\.)?t\.me\/([^/?#]+\/\d+)/i);
  return match ? match[1] : '';
}

function aspectRatio(html) {
  const ratio = Number(attr(html, 'data-ratio') || 0);
  if (ratio > 0) {
    if (ratio < 0.75) return '9:16';
    if (ratio < 1.2) return '1:1';
    if (ratio < 1.55) return '4:3';
  }
  return '16:9';
}

function firstUsefulLine(text) {
  return stringValue(text).split(/\n+/).map(function (line) {
    return line.trim();
  }).filter(Boolean)[0] || '';
}

function inferContainer(url) {
  const path = stringValue(url).split('?')[0].toLowerCase();
  if (/\.m3u8$/.test(path)) return 'm3u8';
  if (/\.mov$/.test(path)) return 'mov';
  if (/\.webm$/.test(path)) return 'webm';
  return 'mp4';
}

function absoluteURL(value) {
  const text = stringValue(value).trim();
  if (!text) return '';
  if (/^\/\//.test(text)) return 'https:' + text;
  if (/^https?:\/\//i.test(text)) return text;
  if (text[0] === '/') return TP_BASE + text;
  return text;
}

function attr(html, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = stringValue(html).match(new RegExp(escaped + "\\s*=\\s*([\"'])([\\s\\S]*?)\\1", 'i'));
  return match ? match[2] : '';
}

function first(value, regex) {
  const match = stringValue(value).match(regex);
  return match ? match[1] || '' : '';
}

function matchAll(value, regex) {
  const result = [];
  const text = stringValue(value);
  let match;
  regex.lastIndex = 0;
  while ((match = regex.exec(text)) !== null) {
    result.push(match);
    if (match.index === regex.lastIndex) regex.lastIndex += 1;
  }
  return result;
}

function cleanText(value) {
  return decodeHTML(stringValue(value)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>|<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function decodeHTML(value) {
  return stringValue(value)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, function (_, hex) { return String.fromCharCode(parseInt(hex, 16)); })
    .replace(/&#(\d+);/g, function (_, code) { return String.fromCharCode(parseInt(code, 10)); });
}

function argsify(ctx) {
  if (!ctx) return {};
  if (typeof ctx !== 'string') return ctx;
  try { return JSON.parse(ctx); } catch (_) { return {}; }
}

function errorMessage(error) {
  return error && error.message ? error.message : stringValue(error || '未知错误');
}

function stringValue(value) {
  return value === undefined || value === null ? '' : String(value);
}

const TP_EXPORTS = {
  getManifest,
  getHome,
  getHomeSection,
  getCategory,
  getDetail,
  getResourceVersions,
  resolvePlayback
};

if (typeof globalThis !== 'undefined') {
  Object.keys(TP_EXPORTS).forEach(function (key) {
    globalThis[key] = TP_EXPORTS[key];
  });
}
if (typeof module !== 'undefined' && module.exports) module.exports = TP_EXPORTS;
