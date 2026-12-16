// @name Telegram Public Channel Mini Library

const TG_LIBRARY_ID = 'telegram-video-mini-library';
const TG_LIBRARY_NAME = 'Telegram 公开频道';
const TG_BASE = 'https://t.me';
const TG_CACHE_TTL_MS = 10 * 60 * 1000;
const TG_DEFAULT_MAX_PAGES = 2;
const TG_DEFAULT_MAX_VIDEOS = 120;
const TG_PAGE_SIZE = 48;
const TG_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const TG_LOGO =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="12" y1="10" x2="84" y2="86" gradientUnits="userSpaceOnUse"><stop stop-color="#38bdf8"/><stop offset="1" stop-color="#2563eb"/></linearGradient></defs><rect width="96" height="96" rx="24" fill="#0f172a"/><circle cx="48" cy="48" r="34" fill="url(#g)"/><path d="M68.8 30.4 25.9 47c-2.9 1.1-2.8 2.8-.5 3.5l11 3.4 4.2 13.1c.5 1.4 1.1 1.9 2.2 1.9 1 0 1.5-.5 2.1-1l6-5.8 12.4 9.2c2.3 1.3 3.9.6 4.5-2.1l8.1-38.1c.8-3.4-1.3-4.9-3.7-3.9Zm-29.1 20.8 25.5-16.1c1.3-.8 2.5-.4 1.5.5L45 55.2l-.9 9.3-4.4-13.3Z" fill="#fff"/></svg>'
  );
const TG_PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0f172a"/><stop offset=".48" stop-color="#0369a1"/><stop offset="1" stop-color="#2563eb"/></linearGradient></defs><rect width="1280" height="720" fill="url(#g)"/><circle cx="640" cy="360" r="118" fill="#fff" opacity=".15"/><path d="M594 292v136l128-68-128-68Z" fill="#fff" opacity=".9"/></svg>'
  );

const WidgetMetadata = {
  id: TG_LIBRARY_ID,
  name: TG_LIBRARY_NAME,
  title: TG_LIBRARY_NAME,
  version: '2.0.0',
  author: 'Alan huang',
  logo: TG_LOGO,
  icon: TG_LOGO,
  description: '填写公开 Telegram 频道或群组链接，自动收集公开预览页中的视频并按 #标签 归类。播放时会刷新临时地址；未公开直链的大文件仅显示详情。'
};

function getManifest() {
  return {
    id: WidgetMetadata.id,
    name: WidgetMetadata.name,
    title: WidgetMetadata.title,
    version: WidgetMetadata.version,
    author: WidgetMetadata.author,
    logo: WidgetMetadata.logo,
    icon: WidgetMetadata.icon,
    description: WidgetMetadata.description,
    capabilities: {
      home: true,
      category: true,
      detail: true,
      search: true,
      playback: true,
      resourceVersions: true,
      aggregation: false,
      playbackHistory: true,
      resourceMatching: false
    },
    aggregation: {
      search: false,
      playbackHistory: true,
      resourceMatching: false
    },
    parameters: [
      {
        name: 'sources',
        title: 'Telegram 链接',
        type: 'objectList',
        required: false,
        description: '填写公开频道或公开群组链接。支持 https://t.me/channel、https://t.me/s/channel、@channel。私密邀请链接无法通过公开网页读取。',
        fields: [
          { name: 'name', title: '名称', type: 'input', required: false },
          { name: 'url', title: '链接', type: 'input', required: true },
          { name: 'tags', title: '默认标签', type: 'input', required: false }
        ],
        placeholders: [
          {
            title: '西瓜短剧',
            value: JSON.stringify([{ name: '西瓜短剧', url: '@xgduanju', tags: '短剧' }])
          },
          {
            title: 'Telegram News',
            value: JSON.stringify([{ name: 'Telegram News', url: 'https://t.me/telegram', tags: '官方,更新' }])
          },
          {
            title: 'Durov',
            value: JSON.stringify([{ name: 'Durov', url: 'https://t.me/durov', tags: '动态' }])
          }
        ]
      },
      {
        name: 'link',
        title: '兼容单链接',
        type: 'input',
        required: false,
        description: '只配置一个群组或频道时可以直接填这里；也支持多行链接。',
        placeholders: [
          { title: '西瓜短剧', value: '@xgduanju' },
          { title: 'Telegram News', value: 'https://t.me/telegram' },
          { title: 'Durov', value: 'https://t.me/durov' }
        ]
      },
      {
        name: 'max_pages',
        title: '采集页数',
        type: 'number',
        value: TG_DEFAULT_MAX_PAGES,
        description: '每个 Telegram 来源向历史消息翻几页。页数越大内容越多，首次加载越慢。'
      },
      {
        name: 'max_videos',
        title: '最多视频数',
        type: 'number',
        value: TG_DEFAULT_MAX_VIDEOS,
        description: '每个 Telegram 来源最多保留多少条视频。'
      },
      {
        name: 'include_untagged',
        title: '显示未打标签',
        type: 'boolean',
        value: true,
        description: '消息里没有 #标签 时，是否归入“未打标签”。'
      }
    ]
  };
}

async function getHome(ctx = {}) {
  const config = readConfig(ctx);
  const sources = configuredSources(config);

  if (!sources.length) {
    return setupHome();
  }

  let latest = [];
  let loadError = null;
  try {
    const previewConfig = Object.assign({}, config, {
      maxPages: 1,
      maxVideos: Math.min(config.maxVideos, 36)
    });
    latest = (await loadAllVideos(previewConfig, sources)).slice(0, 18);
  } catch (error) {
    loadError = error;
  }

  const immediateSection = loadError
    ? errorSection('telegram-latest', '最近视频', loadError)
    : {
        id: 'telegram-latest',
        title: '最近视频',
        subtitle: latest.length ? latest.length + ' 条公开预览视频' : '公开预览页暂未发现视频',
        style: 'discover.standard',
        lazy: false,
        isLazy: false,
        moreAction: categoryAction('all:videos', '全部已采集视频', mostCommonAspectRatio(latest)),
        items: latest.map(videoItem)
      };

  return {
    pageType: 'home',
    id: 'telegram-home',
    title: WidgetMetadata.title,
    heroAspectRatio: '16:9',
    hero: latest.slice(0, 3).map(videoItem),
    sections: [
      immediateSection,
      {
        id: 'telegram-all-tags',
        title: '全部标签',
        subtitle: '按消息中的 #标签 自动归类',
        style: 'discover.annualListPreview',
        lazy: true,
        isLazy: true,
        moreAction: categoryAction('all:groups', '全部标签', '16:9'),
        loadAction: { type: 'custom', id: 'telegram-all-tags', title: '全部标签' },
        items: []
      }
    ].concat(
      sources.map(function (source) {
        return {
          id: 'telegram-source:' + source.id,
          title: source.title,
          subtitle: source.publicURL,
          style: 'discover.annualListPreview',
          lazy: true,
          isLazy: true,
          moreAction: categoryAction('source:' + source.id + ':all', source.title + ' · 全部视频', '16:9'),
          loadAction: { type: 'custom', id: 'telegram-source:' + source.id, title: source.title },
          items: []
        };
      })
    )
  };
}

async function getHomeSection(ctx = {}) {
  const args = argsify(ctx);
  const config = readConfig(args);
  const sources = configuredSources(config);
  const sectionId = stringValue(args.sectionId || args.id);

  if (sectionId === 'telegram-all-tags') {
    try {
      const videos = await loadAllVideos(config, sources);
      const groups = tagGroups(videos, config);
      return {
        id: sectionId,
        title: '全部标签',
        subtitle: videos.length ? videos.length + ' 条视频 · ' + groups.length + ' 个标签' : '没有采集到视频',
        style: 'discover.annualListPreview',
        lazy: false,
        isLazy: false,
        moreAction: categoryAction('all:groups', '全部标签', '16:9'),
        items: groups.map(function (group, index) {
          return tagGroupEntry(group, index, 'all');
        })
      };
    } catch (error) {
      return errorSection(sectionId, '全部标签', error);
    }
  }

  if (sectionId.indexOf('telegram-source:') === 0) {
    const sourceId = sectionId.slice('telegram-source:'.length);
    const source = sourceById(sources, sourceId);
    if (!source) return emptySection(sectionId, args.title || 'Telegram');

    try {
      const videos = await loadSourceVideos(config, source);
      const groups = tagGroups(videos, config);
      return {
        id: sectionId,
        title: source.title,
        subtitle: videos.length ? videos.length + ' 条视频 · ' + groups.length + ' 个标签' : '没有采集到视频',
        style: 'discover.annualListPreview',
        lazy: false,
        isLazy: false,
        moreAction: categoryAction('source:' + source.id + ':groups', source.title + ' · 标签', '16:9'),
        items: groups.map(function (group, index) {
          return tagGroupEntry(group, index, source.id);
        })
      };
    } catch (error) {
      return errorSection(sectionId, source.title, error);
    }
  }

  return emptySection(sectionId, args.title || 'Telegram');
}

async function getCategory(ctx = {}) {
  const args = argsify(ctx);
  const config = readConfig(args);
  const sources = configuredSources(config);
  const pageId = stringValue(args.pageId || args.id || 'all:videos');
  const page = requestPage(args);

  if (!sources.length) {
    return setupCategory();
  }

  if (pageId === 'all:groups') {
    const videos = await loadAllVideos(config, sources);
    const groups = tagGroups(videos, config);
    return categoryPage(pageId, '全部标签', groups.map(function (group, index) {
      return tagGroupEntry(group, index, 'all');
    }), page, TG_PAGE_SIZE, 'discover.annualListPreview', '16:9');
  }

  if (pageId === 'all:videos') {
    const videos = await loadAllVideos(config, sources);
    return videoCategory(pageId, '全部视频', videos, page);
  }

  if (pageId.indexOf('all:tag:') === 0) {
    const tag = decodePart(pageId.slice('all:tag:'.length));
    const videos = await loadAllVideos(config, sources);
    return videoCategory(pageId, '#' + tag, videosByTag(videos, tag, config), page);
  }

  const sourceMatch = pageId.match(/^source:([^:]+):(groups|all|tag:(.+))$/);
  if (sourceMatch) {
    const source = sourceById(sources, sourceMatch[1]);
    if (!source) return setupCategory();
    const mode = sourceMatch[2];
    const videos = await loadSourceVideos(config, source);

    if (mode === 'groups') {
      const groups = tagGroups(videos, config);
      return categoryPage(pageId, source.title + ' · 标签', groups.map(function (group, index) {
        return tagGroupEntry(group, index, source.id);
      }), page, TG_PAGE_SIZE, 'discover.annualListPreview', '16:9');
    }

    if (mode === 'all') {
      return videoCategory(pageId, source.title + ' · 全部视频', videos, page);
    }

    const tag = decodePart(sourceMatch[3] || '');
    return videoCategory(pageId, source.title + ' · #' + tag, videosByTag(videos, tag, config), page);
  }

  return videoCategory('all:videos', '全部视频', await loadAllVideos(config, sources), page);
}

async function getDetail(ctx = {}) {
  const args = argsify(ctx);
  const config = readConfig(args);
  const sources = configuredSources(config);
  const video = await findVideo(args.itemId || args.id || args.versionId, config, sources);
  if (!video) throw new Error('没有找到对应的 Telegram 视频，可能需要刷新来源。');

  return {
    pageType: 'detail',
    id: video.id,
    title: video.title,
    type: 'movie',
    mediaType: 'video',
    poster: video.poster,
    backdrop: video.backdrop || video.poster,
    imageHeaders: telegramHeaders(video.sourcePublicURL),
    posterHeaders: telegramHeaders(video.sourcePublicURL),
    backdropHeaders: telegramHeaders(video.sourcePublicURL),
    detailImageAspectRatio: video.aspectRatio || '16:9',
    overview: video.overview || video.link,
    runtimeMinutes: secondsToMinutes(video.durationSeconds),
    genres: video.tags.map(function (tag) {
      return '#' + tag;
    }),
    badges: video.tags.slice(0, 5).map(function (tag) {
      return '#' + tag;
    }),
    metadata: [
      { title: '来源', value: video.sourceTitle },
      video.durationText ? { title: '时长', value: video.durationText } : null,
      video.dateText ? { title: '发布时间', value: video.dateText } : null,
      video.viewsText ? { title: '浏览', value: video.viewsText } : null
    ].filter(Boolean),
    providerIds: videoProviderIds(video),
    resourceGroups: resourceGroupsForVideo(video),
    recommendations: [
      {
        id: 'telegram-related',
        title: '同标签视频',
        style: 'discover.standard',
        items: relatedVideos(video, await loadAllVideos(config, sources)).map(videoItem)
      }
    ]
  };
}

async function getResourceVersions(ctx = {}) {
  const args = argsify(ctx);
  const config = readConfig(args);
  const sources = configuredSources(config);
  const video = await findVideo(args.itemId || args.id || args.versionId, config, sources);
  return video ? resourceGroupsForVideo(video) : [];
}

async function resolvePlayback(ctx = {}) {
  const args = argsify(ctx);
  const config = readConfig(args);
  let url = stringValue(args.url || args.playUrl || args.src);
  let refererURL = stringValue(args.resolveReferer || args.postURL || args.link || args.sourcePublicURL || args.referer || args.refererURL);

  if (args.itemId || args.id || args.versionId) {
    const video = await findVideo(args.itemId || args.id || args.versionId, config, configuredSources(config));
    if (video) {
      const refreshed = await refreshTelegramVideo(video, config);
      url = refreshed.url;
      refererURL = refreshed.resolveReferer || refreshed.sourceWebURL || refreshed.link;
    }
  }

  if (!/^https?:\/\//i.test(url)) {
    throw new Error('Telegram 公开预览页没有提供可播放地址。大文件、受限媒体或仅登录后可见的内容不在公开版支持范围内。');
  }

  return {
    url,
    container: inferContainer(url),
    headers: telegramPlaybackHeaders(refererURL),
    startPositionSeconds: 0,
    isLive: false,
    streamKind: 'vod',
    mediaKind: 'video'
  };
}

async function search(ctx = {}) {
  const args = argsify(ctx);
  const rawQuery = stringValue(args.query || args.keyword || args.text).trim();
  const query = rawQuery.toLowerCase();
  const page = requestPage(args);
  const config = readConfig(args);
  const sources = configuredSources(config);
  const videos = sources.length ? await loadAllVideos(config, sources) : [];
  const results = videos.filter(function (video) {
    if (!query) return true;
    return [
      video.title,
      video.overview,
      video.sourceTitle,
      video.postPath,
      video.tags.join(' ')
    ].join(' ').toLowerCase().indexOf(query) >= 0;
  });
  const pageSize = TG_PAGE_SIZE;
  const start = (page - 1) * pageSize;
  const pageItems = results.slice(start, start + pageSize);
  return {
    pageType: 'search',
    id: 'telegram-search:' + encodePart(query),
    title: rawQuery ? '搜索 ' + rawQuery : 'Telegram 公开频道',
    keyword: rawQuery,
    style: 'media.posterGrid',
    itemAspectRatio: mostCommonAspectRatio(pageItems.length ? pageItems : results),
    items: pageItems.map(videoItem),
    page,
    hasMore: start + pageSize < results.length
  };
}

async function loadAllVideos(config, sources) {
  const list = [];
  const errors = [];
  let successfulSources = 0;
  for (let index = 0; index < sources.length; index += 1) {
    try {
      const videos = await loadSourceVideos(config, sources[index]);
      successfulSources += 1;
      list.push.apply(list, videos);
    } catch (error) {
      errors.push((sources[index] && sources[index].title ? sources[index].title + '：' : '') + errorMessage(error));
    }
  }
  if (!successfulSources && errors.length) {
    throw new Error(errors.join('；'));
  }
  return uniqueVideos(list).sort(sortVideosDesc);
}

async function loadSourceVideos(config, source) {
  if (!source || source.unsupported) {
    throw new Error(source && source.error ? source.error : 'Telegram 链接不是公开频道或公开群组。');
  }

  const cacheKey = [
    'telegram-video-source',
    source.id,
    source.webURL,
    config.maxPages,
    config.maxVideos,
    config.includeUntagged ? 'tagged' : 'strict'
  ].join(':');
  const cached = await storageGet(cacheKey);
  if (cached && cached.time && Array.isArray(cached.videos) && Date.now() - Number(cached.time) < TG_CACHE_TTL_MS) {
    return cached.videos;
  }

  const videos = [];
  const visited = {};
  let url = source.webURL;

  for (let page = 0; page < config.maxPages && url && !visited[url] && videos.length < config.maxVideos; page += 1) {
    visited[url] = true;
    try {
      const html = await fetchTelegramPage(url);
      const title = extractPageTitle(html) || source.title;
      source.title = source.customTitle || title || source.title;
      const parsed = parseTelegramVideos(html, source, config, url);
      videos.push.apply(videos, parsed);
      url = nextTelegramPageURL(html, source);
    } catch (error) {
      if (!videos.length) throw error;
      break;
    }
  }

  const normalized = uniqueVideos(videos).slice(0, config.maxVideos).sort(sortVideosDesc);
  await storageSet(cacheKey, { time: Date.now(), videos: normalized });
  return normalized;
}

async function fetchTelegramPage(url, fresh) {
  const headers = {
    'User-Agent': TG_UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    Referer: TG_BASE + '/',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.7'
  };
  if (fresh) {
    headers['Cache-Control'] = 'no-cache';
    headers.Pragma = 'no-cache';
  }
  const response = await httpGet(url, headers);
  const html = response.text;
  if (response.error) {
    throw new Error('请求 Telegram 失败：' + response.error);
  }
  if (response.status && response.status >= 400) {
    throw new Error('请求 Telegram 失败：HTTP ' + response.status);
  }
  if (!html || html.indexOf('tgme_widget_message') < 0) {
    if (/tgme_page_title|tgme_channel_join/i.test(html)) {
      throw new Error('当前链接没有公开消息列表，可能是私密频道、需要登录，或频道关闭了网页预览。');
    }
    const preview = cleanText(html).slice(0, 120);
    throw new Error(preview ? '没有读取到 Telegram 公开消息：' + preview : '没有读取到 Telegram 公开消息，请检查频道是否允许网页预览及当前网络。');
  }
  return html;
}

function parseTelegramVideos(html, source, config, pageURL) {
  const blocks = messageBlocks(html);
  const videos = [];

  blocks.forEach(function (block) {
    const blockPostPath = htmlDecode(attr(block, 'data-post') || '');
    const textHTML = firstMatch(block, /<div\b[^>]*class=["'][^"']*tgme_widget_message_text[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const overview = cleanText(textHTML);
    const baseTags = uniqueStrings(extractTags(overview).concat(source.defaultTags || []));
    const tags = baseTags.length
      ? baseTags
      : (config.includeUntagged ? ['未打标签'] : []);
    if (!tags.length) return;

    const thumbs = extractBackgroundImages(block, /tgme_widget_message_video_thumb/);
    const durations = matchAll(block, /<time\b[^>]*class=["'][^"']*message_video_duration[^"']*["'][^>]*>([\s\S]*?)<\/time>/gi)
      .map(function (match) {
        return cleanText(match[1]);
      });
    const dateISO = htmlDecode(firstMatch(block, /<time\b[^>]*datetime=["']([^"']+)["'][^>]*>/i));
    const dateText = cleanText(firstMatch(block, /<a\b[^>]*class=["'][^"']*tgme_widget_message_date[^"']*["'][\s\S]*?<time\b[^>]*>([\s\S]*?)<\/time>/i));
    const viewsText = cleanText(firstMatch(block, /<span\b[^>]*class=["'][^"']*tgme_widget_message_views[^"']*["'][^>]*>([\s\S]*?)<\/span>/i));
    const players = videoPlayerBlocks(block);

    players.forEach(function (player, index) {
      const src = absolutizeURL(htmlDecode(attr(player.html, 'src')), TG_BASE);
      const playerHref = cleanTelegramPostURL(htmlDecode(attr(player.openTag, 'href')));
      const postPath = postPathFromURL(playerHref) || blockPostPath;
      if (!postPath) return;
      const aspectRatio = aspectRatioFromVideoPlayer(player);
      const postNumber = postPath.split('/').pop() || String(index + 1);
      const id = videoId(source.id, postPath, index);
      const durationText = cleanText(firstMatch(player.html, /<time\b[^>]*class=["'][^"']*message_video_duration[^"']*["'][^>]*>([\s\S]*?)<\/time>/i))
        || durations[index]
        || durations[0]
        || '';
      const playable = /^https?:\/\//i.test(src);
      const unavailableReason = playable ? '' : unsupportedReasonFromPlayer(player.html);
      videos.push({
        id,
        postPath,
        postNumber,
        mediaIndex: index,
        title: titleFromMessage(overview, source.title, postNumber, index),
        overview: overview || source.title + ' #' + postNumber,
        url: src,
        link: playerHref || TG_BASE + '/' + postPath,
        poster: extractBackgroundImages(player.html, /tgme_widget_message_video_thumb/)[0] || thumbs[index] || thumbs[0] || TG_PLACEHOLDER,
        backdrop: extractBackgroundImages(player.html, /tgme_widget_message_video_thumb/)[0] || thumbs[index] || thumbs[0] || TG_PLACEHOLDER,
        aspectRatio,
        durationText,
        durationSeconds: durationToSeconds(durationText),
        messageId: Number(postNumber) || postNumber,
        dateISO,
        dateText,
        viewsText,
        tags,
        playable,
        unavailableReason,
        sourceId: source.id,
        sourceTitle: source.title,
        sourcePublicURL: source.publicURL,
        sourceWebURL: source.webURL,
        resolveReferer: pageURL || source.webURL
      });
    });
  });

  return videos;
}

function videoItem(video, index) {
  const directPlayable = videoHasDirectURL(video);
  return {
    id: video.id,
    title: video.title,
    subtitle: videoSubtitle(video),
    type: 'movie',
    mediaType: 'video',
    poster: video.poster || TG_PLACEHOLDER,
    backdrop: video.backdrop || video.poster || TG_PLACEHOLDER,
    imageHeaders: telegramHeaders(video.sourcePublicURL),
    posterHeaders: telegramHeaders(video.sourcePublicURL),
    backdropHeaders: telegramHeaders(video.sourcePublicURL),
    overview: video.overview || video.link,
    runtimeMinutes: secondsToMinutes(video.durationSeconds),
    metadataText: video.sourceTitle,
    rank: index ? index + 1 : undefined,
    badges: (directPlayable ? [] : ['需 Telegram']).concat(video.tags.slice(0, 4).map(function (tag) {
      return '#' + tag;
    })),
    genres: video.tags.map(function (tag) {
      return '#' + tag;
    }),
    aspectRatio: video.aspectRatio || '16:9',
    imageFit: 'fill',
    providerIds: videoProviderIds(video),
    resourceGroups: resourceGroupsForVideo(video),
    action: {
      type: 'detail',
      itemId: video.id,
      title: video.title
    }
  };
}

function resourceGroupsForVideo(video) {
  const directPlayable = videoHasDirectURL(video);
  if (!directPlayable) return [];
  return [
    {
      id: 'telegram-video',
      title: 'Telegram 视频',
      versions: [
        {
          id: versionIdForVideo(video),
          name: '公开原始视频',
          subtitle: video.sourceTitle + ' · 播放时刷新临时地址',
          container: inferContainer(video.url),
          requiresResolve: true,
          default: true,
          action: {
            type: 'play',
            itemId: video.id,
            versionId: versionIdForVideo(video),
            title: video.title,
            requiresResolve: true
          }
        }
      ]
    }
  ];
}

function videoHasDirectURL(video) {
  return !!(video && video.playable !== false && /^https?:\/\//i.test(video.url || ''));
}

async function refreshTelegramVideo(video, config) {
  if (!video || !video.postPath) throw new Error('刷新 Telegram 播放地址失败：缺少帖子标识。');
  const source = {
    id: video.sourceId,
    username: sourceUsernameFromVideo(video),
    title: video.sourceTitle,
    customTitle: video.sourceTitle,
    publicURL: video.sourcePublicURL,
    webURL: video.sourceWebURL,
    defaultTags: video.tags || []
  };
  const postURL = TG_BASE + '/' + video.postPath;
  const candidates = [
    TG_BASE + '/s/' + video.postPath,
    postURL + '?embed=1&mode=tme'
  ];

  const failures = [];
  for (let index = 0; index < candidates.length; index += 1) {
    try {
      const html = await fetchTelegramPage(candidates[index], true);
      const matches = parseTelegramVideos(html, source, config, candidates[index]);
      const refreshed = matches.find(function (candidate) {
        return candidate.postPath === video.postPath
          && String(candidate.mediaIndex || 0) === String(video.mediaIndex || 0)
          && videoHasDirectURL(candidate);
      });
      if (refreshed) return refreshed;
      failures.push(candidates[index] + ' 未返回公开视频直链');
    } catch (error) {
      failures.push(candidates[index] + '：' + errorMessage(error));
    }
  }
  throw new Error('刷新 Telegram 播放地址失败（' + video.postPath + '）。' + failures.join('；'));
}

function tagGroupEntry(group, index, scope) {
  const first = group.videos[0] || {};
  const scopePrefix = scope === 'all' ? 'all' : 'source:' + scope;
  const pageId = scope === 'all'
    ? 'all:tag:' + encodePart(group.tag)
    : scopePrefix + ':tag:' + encodePart(group.tag);
  return {
    id: pageId,
    title: group.tag === '未打标签' ? '未打标签' : '#' + group.tag,
    subtitle: group.videos.length + ' 条视频',
    type: 'collection',
    poster: first.poster || TG_PLACEHOLDER,
    backdrop: first.backdrop || first.poster || TG_PLACEHOLDER,
    imageHeaders: telegramHeaders(first.sourcePublicURL),
    posterHeaders: telegramHeaders(first.sourcePublicURL),
    backdropHeaders: telegramHeaders(first.sourcePublicURL),
    overview: group.videos.slice(0, 3).map(function (video) {
      return video.title;
    }).join(' / '),
    metadataText: 'Telegram 标签',
    badges: ['Telegram', group.tag],
    rank: index + 1,
    aspectRatio: '16:9',
    imageFit: 'fill',
    previewItems: group.videos.slice(0, 10).map(videoItem),
    action: categoryAction(pageId, group.tag === '未打标签' ? '未打标签' : '#' + group.tag, mostCommonAspectRatio(group.videos))
  };
}

function videoCategory(pageId, title, videos, page) {
  const list = videos || [];
  const start = (page - 1) * TG_PAGE_SIZE;
  const pageVideos = list.slice(start, start + TG_PAGE_SIZE);
  return {
    pageType: 'category',
    id: pageId,
    title,
    style: 'media.posterGrid',
    itemAspectRatio: mostCommonAspectRatio(pageVideos.length ? pageVideos : list),
    items: pageVideos.map(videoItem),
    page,
    hasMore: start + TG_PAGE_SIZE < list.length
  };
}

function categoryPage(pageId, title, items, page, pageSize, style, aspectRatio) {
  const start = (page - 1) * pageSize;
  const pageItems = items.slice(start, start + pageSize);
  return {
    pageType: 'category',
    id: pageId,
    title,
    style,
    itemAspectRatio: aspectRatio,
    items: pageItems,
    page,
    hasMore: start + pageSize < items.length
  };
}

function setupHome() {
  const item = {
    id: 'telegram-setup',
    title: '填写 Telegram 链接',
    subtitle: '在右上角设置中添加公开群组或频道',
    type: 'collection',
    poster: TG_PLACEHOLDER,
    backdrop: TG_PLACEHOLDER,
    imageHeaders: telegramHeaders(),
    overview: '支持公开频道、公开群组和 @username。私密邀请链接无法通过公开网页采集。',
    badges: ['需要配置'],
    aspectRatio: '16:9',
    imageFit: 'fill'
  };
  return {
    pageType: 'home',
    id: 'telegram-home',
    title: WidgetMetadata.title,
    heroAspectRatio: '16:9',
    hero: [],
    sections: [
      {
        id: 'telegram-setup-section',
        title: '开始使用',
        style: 'discover.standard',
        items: [item]
      }
    ]
  };
}

function setupCategory() {
  return {
    pageType: 'category',
    id: 'telegram-setup',
    title: WidgetMetadata.title,
    style: 'media.posterGrid',
    itemAspectRatio: '16:9',
    items: [setupHome().sections[0].items[0]],
    page: 1,
    hasMore: false
  };
}

function emptySection(id, title) {
  return {
    id: id || 'telegram-empty',
    title: title || 'Telegram',
    style: 'discover.annualListPreview',
    lazy: false,
    isLazy: false,
    items: []
  };
}

function errorSection(id, title, error) {
  const message = error && error.message ? error.message : String(error || '未知错误');
  return {
    id: id || 'telegram-error',
    title: title || 'Telegram',
    subtitle: message ? truncate(message, 52) : '加载失败',
    style: 'discover.standard',
    lazy: false,
    isLazy: false,
    items: [
      {
        id: (id || 'telegram') + ':error',
        title: '加载失败',
        subtitle: message ? truncate(message, 64) : '检查 Telegram 链接是否公开',
        type: 'collection',
        poster: TG_PLACEHOLDER,
        backdrop: TG_PLACEHOLDER,
        imageHeaders: telegramHeaders(),
        overview: message + '\n\n公开版只读取 Telegram 网页预览已暴露的消息和视频直链；大文件、私密频道和登录后内容不会尝试绕过。',
        badges: ['失败'],
        aspectRatio: '16:9',
        imageFit: 'fill'
      }
    ]
  };
}

function tagGroups(videos, config) {
  const map = {};
  videos.forEach(function (video) {
    const tags = video.tags && video.tags.length
      ? video.tags
      : (config.includeUntagged ? ['未打标签'] : []);
    tags.forEach(function (tag) {
      if (!tag) return;
      if (!map[tag]) map[tag] = [];
      map[tag].push(video);
    });
  });
  return Object.keys(map)
    .map(function (tag) {
      return { tag, videos: uniqueVideos(map[tag]).sort(sortVideosDesc) };
    })
    .sort(function (a, b) {
      if (a.tag === '未打标签') return 1;
      if (b.tag === '未打标签') return -1;
      return b.videos.length - a.videos.length || a.tag.localeCompare(b.tag);
    });
}

function videosByTag(videos, tag, config) {
  return videos.filter(function (video) {
    const tags = video.tags && video.tags.length
      ? video.tags
      : (config.includeUntagged ? ['未打标签'] : []);
    return tags.indexOf(tag) >= 0;
  });
}

function relatedVideos(video, videos) {
  const tags = video.tags || [];
  return videos
    .filter(function (candidate) {
      if (candidate.id === video.id) return false;
      return candidate.sourceId === video.sourceId || candidate.tags.some(function (tag) {
        return tags.indexOf(tag) >= 0;
      });
    })
    .slice(0, 18);
}

async function findVideo(idOrVersionId, config, sources) {
  const parsed = parseVideoIdentity(idOrVersionId);
  if (!parsed) return null;
  const source = parsed.sourceId ? sourceById(sources, parsed.sourceId) : null;
  const sourceList = source ? [source] : sources;
  for (let index = 0; index < sourceList.length; index += 1) {
    const videos = await loadSourceVideos(config, sourceList[index]);
    const found = videos.find(function (video) {
      return video.id === parsed.itemId
        || (video.sourceId === parsed.sourceId && video.postPath === parsed.postPath && String(video.mediaIndex) === String(parsed.mediaIndex || 0));
    });
    if (found) return found;
  }
  return null;
}

function readConfig(ctx) {
  const args = argsify(ctx);
  const params = args.params || args.config || args.settings || args.parameters || {};
  return {
    rawParams: params,
    sourcesValue: params.sources || args.sources || [],
    link: stringValue(params.link || args.link || params.url || args.url),
    maxPages: clampNumber(params.max_pages || params.maxPages || args.max_pages || args.maxPages, 1, 8, TG_DEFAULT_MAX_PAGES),
    maxVideos: clampNumber(params.max_videos || params.maxVideos || args.max_videos || args.maxVideos, 10, 500, TG_DEFAULT_MAX_VIDEOS),
    includeUntagged: boolValue(params.include_untagged !== undefined ? params.include_untagged : params.includeUntagged, true)
  };
}

function configuredSources(config) {
  const rows = objectListValue(config.sourcesValue);
  if (config.link) {
    splitSourceLines(config.link).forEach(function (url, index) {
      rows.push({ name: '', url, tags: '', id: 'link-' + (index + 1) });
    });
  }

  const result = [];
  const seen = {};
  rows.forEach(function (row, index) {
    const source = normalizeTelegramSource(row, index);
    if (!source) return;
    const key = source.username || source.url || source.id;
    if (seen[key]) return;
    seen[key] = true;
    result.push(source);
  });
  return result;
}

function normalizeTelegramSource(row, index) {
  const value = stringValue(row && (row.url || row.link || row.href || row.value || row));
  if (!value) return null;
  const parsed = parseTelegramLink(value);
  const customTitle = stringValue(row && (row.name || row.title));
  const defaultTags = splitTags(row && row.tags);
  const fallbackId = slugify(customTitle || value || 'source-' + (index + 1)) || 'source-' + (index + 1);

  if (!parsed.username) {
    return {
      id: fallbackId,
      title: customTitle || 'Telegram 链接',
      customTitle,
      url: value,
      unsupported: true,
      error: parsed.error || '只支持公开 Telegram 用户名链接，例如 https://t.me/channel。'
    };
  }

  const id = slugify(parsed.username || fallbackId) || fallbackId;
  return {
    id,
    username: parsed.username,
    title: customTitle || '@' + parsed.username,
    customTitle,
    url: value,
    webURL: parsed.webURL,
    publicURL: parsed.publicURL,
    defaultTags
  };
}

function parseTelegramLink(value) {
  const text = stringValue(value).trim();
  if (!text) return {};
  if (/^@?[A-Za-z0-9_]{4,}$/i.test(text)) {
    const username = text.replace(/^@/, '');
    return telegramUsernameResult(username);
  }

  const plusOrPrivate = /^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\/(?:\+|joinchat\/|c\/)/i.test(text);
  if (plusOrPrivate) {
    return { error: '当前链接是私密邀请或私有频道链接，公开网页无法读取视频。' };
  }

  const match = text.match(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\/(?:s\/)?([^/?#]+)(?:\/\d+)?/i);
  if (match && match[1]) {
    const username = decodeURIComponent(match[1]).replace(/^@/, '');
    if (/^[A-Za-z0-9_]{4,}$/i.test(username)) return telegramUsernameResult(username);
  }

  return { error: '无法识别 Telegram 群组或频道用户名。' };
}

function sourceUsernameFromVideo(video) {
  const postPath = stringValue(video && video.postPath);
  const username = postPath.split('/')[0];
  if (username) return username;
  const url = stringValue(video && video.sourcePublicURL);
  const match = url.match(/^https?:\/\/(?:www\.)?t\.me\/([^/?#]+)/i);
  return match && match[1] ? match[1] : stringValue(video && video.sourceId);
}

function telegramUsernameResult(username) {
  return {
    username,
    webURL: TG_BASE + '/s/' + username,
    publicURL: TG_BASE + '/' + username
  };
}

function messageBlocks(html) {
  const parts = String(html || '').split(/<div\b[^>]*class=["'][^"']*tgme_widget_message_wrap[^"']*["'][^>]*>/i);
  return parts.filter(function (part) {
    return part.indexOf('data-post=') >= 0 && part.indexOf('js-message_video_player') >= 0;
  });
}

function videoPlayerBlocks(block) {
  const result = [];
  const regex = /<a\b([^>]*class=["'][^"']*js-message_video_player[^"']*["'][^>]*)>([\s\S]*?)(?=<\/a>)/gi;
  let match;
  while ((match = regex.exec(String(block || ''))) !== null) {
    result.push({
      openTag: match[1] || '',
      html: '<a ' + (match[1] || '') + '>' + (match[2] || '') + '</a>'
    });
    if (match.index === regex.lastIndex) regex.lastIndex += 1;
  }
  return result;
}

function nextTelegramPageURL(html, source) {
  const cursor = firstMatch(html, /class=["'][^"']*tme_messages_more[^"']*["'][^>]*data-before=["']?([^"'\s>]+)["']?/i);
  if (/^\d+$/.test(cursor)) {
    return source.webURL + (source.webURL.indexOf('?') >= 0 ? '&' : '?') + 'before=' + cursor;
  }
  const href = firstMatch(html, /<link\b[^>]*rel=["']prev["'][^>]*href=["']([^"']+)["']/i)
    || firstMatch(html, /href=["']([^"']*\/s\/[^"']+\?before=\d+[^"']*)["'][^>]*class=["'][^"']*tme_messages_more/i);
  return href ? absolutizeURL(htmlDecode(href), source.webURL) : '';
}

function extractPageTitle(html) {
  return htmlDecode(firstMatch(html, /<meta\s+property=["']og:title["']\s+content=["']([^"']+)["']/i)
    || firstMatch(html, /<title>([\s\S]*?)<\/title>/i)).replace(/\s+[-–]\s+Telegram\s*$/i, '').trim();
}

function extractBackgroundImages(block, classNeedle) {
  const images = [];
  const matches = matchAll(block, /<i\b[^>]*class=["']([^"']*)["'][^>]*style=["']([^"']*)["'][^>]*>/gi);
  matches.forEach(function (match) {
    if (classNeedle && !classNeedle.test(match[1] || '')) return;
    const image = cssURL(match[2] || '');
    if (image) images.push(absolutizeURL(htmlDecode(image), TG_BASE));
  });
  return images;
}

function aspectRatioFromStyle(style) {
  const width = Number(firstMatch(style, /width\s*:\s*([0-9.]+)px/i) || 0);
  const padding = Number(firstMatch(style, /padding-top\s*:\s*([0-9.]+)%/i) || 0);
  if (width > 0 && padding > 0) {
    const ratio = 100 / padding;
    if (ratio < 0.86) return '9:16';
    if (ratio < 1.18) return '1:1';
    if (ratio < 1.55) return '4:3';
    return '16:9';
  }
  return '16:9';
}

function aspectRatioFromVideoPlayer(player) {
  const ratio = Number(attr(player.openTag, 'data-ratio') || 0);
  if (isFinite(ratio) && ratio > 0) {
    if (ratio < 0.72) return '9:16';
    if (ratio < 1.18) return '1:1';
    if (ratio < 1.55) return '4:3';
    return '16:9';
  }
  const style = attr(firstMatch(player.html, /<div\b[^>]*class=["'][^"']*tgme_widget_message_video_wrap[^"']*["'][^>]*>/i), 'style')
    || attr(player.openTag, 'style');
  return aspectRatioFromStyle(style);
}

function unsupportedReasonFromPlayer(playerHTML) {
  const label = cleanText(firstMatch(playerHTML, /<div\b[^>]*class=["'][^"']*message_media_not_supported_label[^"']*["'][^>]*>([\s\S]*?)<\/div>/i));
  if (/too big/i.test(label)) return 'Telegram 公开网页未提供这个大文件的直连地址，请在 Telegram 中打开。';
  return label || 'Telegram 公开网页没有提供可直接播放的视频地址。';
}

function cleanTelegramPostURL(value) {
  const text = absolutizeURL(value, TG_BASE).replace(/[?#].*$/, '');
  return /^https?:\/\/(?:www\.)?t\.me\//i.test(text) ? text : '';
}

function postPathFromURL(value) {
  const match = stringValue(value).match(/^https?:\/\/(?:www\.)?t\.me\/([^/?#]+\/\d+)/i);
  return match && match[1] ? match[1] : '';
}

function titleFromMessage(text, sourceTitle, postNumber, mediaIndex) {
  const normalized = stringValue(text)
    .split(/\n+/)
    .map(function (line) {
      return line.trim();
    })
    .filter(Boolean)
    .filter(function (line) {
      return !/^#[^\s]+(?:\s+#[^\s]+)*$/.test(line);
    })[0] || '';
  const title = normalized || sourceTitle + ' #' + postNumber;
  const suffix = mediaIndex > 0 ? ' · ' + (mediaIndex + 1) : '';
  return truncate(title, 64) + suffix;
}

function videoSubtitle(video) {
  return [video.sourceTitle, video.durationText, video.dateText || dateShort(video.dateISO)]
    .filter(Boolean)
    .join(' · ');
}

function versionIdForVideo(video) {
  return [
    'telegram-video',
    encodePart(video.sourceId),
    encodePart(video.postPath),
    String(video.mediaIndex || 0)
  ].join(':');
}

function videoId(sourceId, postPath, mediaIndex) {
  return [
    TG_LIBRARY_ID,
    'video',
    encodePart(sourceId),
    encodePart(postPath),
    String(mediaIndex || 0)
  ].join(':');
}

function parseVideoIdentity(value) {
  const raw = stringValue(value);
  if (!raw) return null;
  const parts = raw.split(':');
  if (parts[0] === TG_LIBRARY_ID && parts[1] === 'video' && parts.length >= 5) {
    return {
      itemId: raw,
      sourceId: decodePart(parts[2]),
      postPath: decodePart(parts[3]),
      mediaIndex: parts[4]
    };
  }
  if (parts[0] === 'telegram-video' && parts.length >= 4) {
    return {
      sourceId: decodePart(parts[1]),
      postPath: decodePart(parts[2]),
      mediaIndex: parts[3]
    };
  }
  return null;
}

function videoProviderIds(video) {
  return {
    MiniLibraryItemId: video.id,
    MiniLibraryType: 'telegram-video',
    TelegramPost: video.postPath,
    TelegramURL: video.link,
    TelegramSource: video.sourcePublicURL,
    TelegramSourceId: video.sourceId
  };
}

function categoryAction(pageId, title, aspectRatio) {
  return {
    type: 'category',
    pageId,
    title,
    itemAspectRatio: aspectRatio || '16:9'
  };
}

function sortVideosDesc(a, b) {
  const postA = Number(a.postNumber || 0);
  const postB = Number(b.postNumber || 0);
  if (postA !== postB) return postB - postA;
  return String(b.id).localeCompare(String(a.id));
}

function uniqueVideos(videos) {
  const seen = {};
  const result = [];
  (videos || []).forEach(function (video) {
    const key = video.id || [video.sourceId, video.postPath, video.mediaIndex].join(':');
    if (!key || seen[key]) return;
    seen[key] = true;
    result.push(video);
  });
  return result;
}

function mostCommonAspectRatio(videos) {
  const counts = {};
  (videos || []).forEach(function (video) {
    const key = video.aspectRatio || '16:9';
    counts[key] = (counts[key] || 0) + 1;
  });
  return Object.keys(counts).sort(function (a, b) {
    return counts[b] - counts[a];
  })[0] || '16:9';
}

function telegramHeaders(referer) {
  return {
    Referer: referer || TG_BASE + '/',
    'User-Agent': TG_UA
  };
}

function telegramPlaybackHeaders(referer) {
  return {
    Referer: referer || TG_BASE + '/',
    'User-Agent': TG_UA
  };
}

async function httpGet(url, headers) {
  let response;
  try {
    const options = { headers: headers || {}, timeout: 18 };
    if (typeof Widget !== 'undefined' && Widget.http) {
      if (typeof Widget.http.get === 'function') {
        response = await Widget.http.get(url, options);
      } else if (typeof Widget.http.request === 'function') {
        response = await Widget.http.request({ url, method: 'GET', headers: options.headers, timeout: options.timeout });
      }
    }
    if (response === undefined && typeof $http !== 'undefined') {
      if (typeof $http.get === 'function') {
        response = await $http.get(url, options);
      } else if (typeof $http.request === 'function') {
        response = await $http.request({ url, method: 'GET', headers: options.headers, timeout: options.timeout });
      }
    }
    if (response === undefined && typeof fetch === 'function') {
      const fetched = await fetch(url, { headers: options.headers, redirect: 'follow' });
      response = { data: await fetched.text(), status: fetched.status, url: fetched.url };
    }
  } catch (error) {
    throw new Error('请求 Telegram 失败（' + url + '）：' + errorMessage(error));
  }

  if (response === undefined) {
    throw new Error('当前小程序环境缺少 Widget.http 或 $http，无法读取 Telegram 页面。');
  }
  return {
    text: responseText(response),
    status: responseStatus(response),
    headers: response && (response.headers || response.respHeaders) || {},
    url: response && (response.url || response.finalURL) || url,
    error: response && response.error ? stringValue(response.error) : ''
  };
}

function responseText(response, depth) {
  if (typeof response === 'string') return response;
  if (!response || typeof response !== 'object' || Number(depth || 0) > 4) return '';
  const keys = ['data', 'body', 'text', 'html', 'content', 'responseBody'];
  for (let index = 0; index < keys.length; index += 1) {
    const value = response[keys[index]];
    if (typeof value === 'string') return value;
    if (value && typeof value === 'object') {
      const nested = responseText(value, Number(depth || 0) + 1);
      if (nested) return nested;
    }
  }
  return '';
}

function responseStatus(response) {
  if (typeof response === 'string') return 200;
  const value = Number(response && (response.status || response.statusCode) || 0);
  return isFinite(value) ? value : 0;
}

async function storageGet(key) {
  try {
    if (typeof Widget !== 'undefined' && Widget.storage && typeof Widget.storage.get === 'function') {
      return await Widget.storage.get(key);
    }
    if (typeof $cache !== 'undefined' && typeof $cache.get === 'function') {
      return await $cache.get(key);
    }
  } catch (_) {}
  return null;
}

async function storageSet(key, value) {
  try {
    if (typeof Widget !== 'undefined' && Widget.storage && typeof Widget.storage.set === 'function') {
      await Widget.storage.set(key, value);
      return;
    }
    if (typeof $cache !== 'undefined' && typeof $cache.set === 'function') {
      await $cache.set(key, value);
    }
  } catch (_) {}
}

function argsify(ctx) {
  let base = ctx;
  if (!base) return {};
  if (typeof ctx === 'string') {
    try {
      base = JSON.parse(ctx);
    } catch (_) {
      return {};
    }
  }
  if (!base || typeof base !== 'object') return {};
  const merged = {};
  [base.params, base.config, base.settings, base.parameters, base.pagination, base.pageInfo].forEach(function (container) {
    if (!container || typeof container !== 'object') return;
    Object.keys(container).forEach(function (key) {
      if (merged[key] === undefined) merged[key] = container[key];
    });
  });
  Object.keys(base).forEach(function (key) {
    merged[key] = base[key];
  });
  return merged;
}

function requestPage(ctx) {
  const args = argsify(ctx);
  return positiveInt(args.page || args.pg || args.currentPage || args.pageNumber || args.pageIndex, 1);
}

function objectListValue(value) {
  if (Array.isArray(value)) return value.slice();
  const text = stringValue(value).trim();
  if (!text) return [];
  if (text[0] === '[' || text[0] === '{') {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && typeof parsed === 'object') return [parsed];
    } catch (_) {}
  }
  return splitSourceLines(text).map(function (url) {
    return { url };
  });
}

function splitSourceLines(value) {
  return stringValue(value)
    .split(/[\n\r]+|,\s*(?=https?:\/\/|@?[A-Za-z0-9_]{4,})/g)
    .map(function (line) {
      return line.trim();
    })
    .filter(Boolean);
}

function sourceById(sources, sourceId) {
  return (sources || []).find(function (source) {
    return source.id === sourceId;
  }) || null;
}

function attr(html, name) {
  const pattern = new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "\\s*=\\s*([\"'])([\\s\\S]*?)\\1", 'i');
  const match = stringValue(html).match(pattern);
  return match ? match[2] : '';
}

function firstMatch(value, regex) {
  const match = stringValue(value).match(regex);
  return match ? (match[1] || '') : '';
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
  return htmlDecode(
    stringValue(value)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>|<\/div>/gi, '\n')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function htmlDecode(value) {
  return stringValue(value)
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, function (_, hex) {
      return String.fromCharCode(parseInt(hex, 16));
    })
    .replace(/&#(\d+);/g, function (_, code) {
      return String.fromCharCode(parseInt(code, 10));
    });
}

function extractTags(text) {
  const tags = [];
  const regex = /(^|[\s([{"'“‘，。！？、：；])#([^\s#.,;:!?()[\]{}<>"'“”‘’，。！？、：；]+)/g;
  let match;
  while ((match = regex.exec(stringValue(text))) !== null) {
    const tag = match[2].replace(/^#+|#+$/g, '').trim();
    if (tag) tags.push(tag);
  }
  return uniqueStrings(tags);
}

function splitTags(value) {
  return uniqueStrings(
    stringValue(value)
      .split(/[,\n\r，、#]+/g)
      .map(function (tag) {
        return tag.trim();
      })
      .filter(Boolean)
  );
}

function uniqueStrings(list) {
  const seen = {};
  const result = [];
  (list || []).forEach(function (value) {
    const text = stringValue(value).trim();
    const key = text.toLowerCase();
    if (!text || seen[key]) return;
    seen[key] = true;
    result.push(text);
  });
  return result;
}

function cssURL(style) {
  return htmlDecode(firstMatch(style, /url\((?:'|")?([^'")]+)(?:'|")?\)/i));
}

function absolutizeURL(value, base) {
  const text = stringValue(value).trim();
  if (!text) return '';
  if (/^\/\//.test(text)) return 'https:' + text;
  if (/^https?:\/\//i.test(text)) return text;
  try {
    return new URL(text, base || TG_BASE).href;
  } catch (_) {
    if (text[0] === '/') return TG_BASE + text;
    return text;
  }
}

function inferContainer(url) {
  const path = stringValue(url).split('?')[0].toLowerCase();
  if (/\.m3u8$/.test(path)) return 'm3u8';
  if (/\.mov$/.test(path)) return 'mov';
  if (/\.mkv$/.test(path)) return 'mkv';
  if (/\.webm$/.test(path)) return 'webm';
  return 'mp4';
}

function durationToSeconds(value) {
  const parts = stringValue(value).split(':').map(function (part) {
    return Number(part);
  }).filter(function (part) {
    return isFinite(part);
  });
  if (!parts.length) return 0;
  let total = 0;
  parts.forEach(function (part) {
    total = total * 60 + part;
  });
  return total;
}

function secondsToMinutes(seconds) {
  const value = Number(seconds || 0);
  if (!isFinite(value) || value <= 0) return undefined;
  return Math.max(1, Math.round(value / 60));
}

function dateShort(value) {
  const text = stringValue(value);
  if (!text) return '';
  return text.slice(0, 10);
}

function boolValue(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return !/^(0|false|no|off)$/i.test(String(value));
}

function positiveInt(value, fallback) {
  const number = Number(value);
  return isFinite(number) && number > 0 ? Math.floor(number) : fallback;
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(number)));
}

function truncate(value, limit) {
  const text = stringValue(value).trim();
  if (text.length <= limit) return text;
  return text.slice(0, Math.max(0, limit - 1)).trim() + '…';
}

function slugify(value) {
  return stringValue(value)
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^a-z0-9_\-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function encodePart(value) {
  return encodeURIComponent(stringValue(value));
}

function decodePart(value) {
  try {
    return decodeURIComponent(stringValue(value));
  } catch (_) {
    return stringValue(value);
  }
}

function stringValue(value) {
  return value === undefined || value === null ? '' : String(value);
}

function errorMessage(error) {
  return error && error.message ? error.message : stringValue(error || '未知错误');
}

const TG_EXPORTS = {
  getManifest,
  getHome,
  getHomeSection,
  getCategory,
  getDetail,
  getResourceVersions,
  resolvePlayback,
  search
};

if (typeof globalThis !== 'undefined') {
  Object.keys(TG_EXPORTS).forEach(function (key) {
    globalThis[key] = TG_EXPORTS[key];
  });
}
if (typeof module !== 'undefined' && module.exports) module.exports = TG_EXPORTS;
