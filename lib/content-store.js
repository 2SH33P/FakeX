import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_FILE = path.join(ROOT_DIR, "data", "posts.json");

const DEFAULT_AVATAR =
  "https://lh3.googleusercontent.com/aida-public/AB6AXuASqk0bgvpod2aUENmS9eJl8mCfMRa9ur-tjmCYa5RuhK0kBBz8w5TRq2N3m5dMSYiKPZzjddYMZnsiUKcEEIl9P9hfnf6IOADPt6UegoWjITk2IbR-0E0vCZTKt62cWO28fZM1fJDuWK4Q59HMl89f_K_bfeG0PTOUnygLI9mW2WUkepfJQhz57-gEibcnk1kvaJ60w4r3TqwN_brPhMPpZxpShkbJV8UvecD_uvDGV78A5UogZENbBKnNOnKGcqnKW3_hKBUd69eU";

function normalizeText(value) {
  return String(value ?? "").replace(/\r\n/g, "\n").trim();
}

function normalizeCssText(value) {
  return normalizeText(value)
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
}

function normalizeHandle(value) {
  return normalizeText(value)
    .replace(/^@+/, "")
    .replace(/[\s-]+/g, "_")
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const USER_ID_PATTERN = /^[A-Za-z0-9_]+$/;

function normalizeUserId(value) {
  return normalizeText(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^@+/, "")
    .replace(/[\s-]+/g, "_")
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function isValidUserId(value) {
  return USER_ID_PATTERN.test(value);
}

function generateUserId(...candidates) {
  for (const candidate of candidates) {
    const normalized = normalizeUserId(candidate);
    if (normalized) {
      return normalized;
    }
  }

  return `user_${crypto.randomUUID().slice(0, 8)}`;
}

function ensureUniqueUserId(baseId, usedIds) {
  const stem = baseId || `user_${crypto.randomUUID().slice(0, 8)}`;
  let nextId = stem;
  let suffix = 2;
  while (usedIds.has(nextId)) {
    nextId = `${stem}_${suffix}`;
    suffix += 1;
  }
  usedIds.add(nextId);
  return nextId;
}

function remapUserId(value, userIdAliases, fallbackUserId) {
  const raw = normalizeText(value);
  if (!raw) {
    return fallbackUserId;
  }

  const normalized = normalizeUserId(raw);
  const remapped = userIdAliases?.get(raw) || (normalized ? userIdAliases?.get(normalized) : null);
  return remapped || fallbackUserId || raw;
}

function resolveUserId(users, value, fallbackUserId) {
  const raw = normalizeText(value);
  if (!raw) {
    return fallbackUserId;
  }

  const normalizedId = normalizeUserId(raw);
  const normalizedHandle = normalizeHandle(raw);
  const user = users.find(
    (candidate) =>
      candidate.id === raw ||
      (normalizedId && candidate.id === normalizedId) ||
      (normalizedHandle && candidate.handle === normalizedHandle)
  );
  return user?.id || fallbackUserId;
}

function buildNormalizedUsers(users, now) {
  const usedIds = new Set();
  const userIdAliases = new Map();
  const normalizedUsers = ensureArray(users).map((user) => {
    const rawId = normalizeText(user.id);
    const nextId = ensureUniqueUserId(generateUserId(rawId, user.handle, user.name), usedIds);
    if (rawId) {
      userIdAliases.set(rawId, nextId);
    }
    const normalizedId = normalizeUserId(rawId);
    if (normalizedId) {
      userIdAliases.set(normalizedId, nextId);
    }
    return normalizeUser(
      {
        ...user,
        id: nextId
      },
      now
    );
  });

  return {
    users: normalizedUsers,
    userIdAliases
  };
}

function updateUserReferences(store, previousId, nextId) {
  if (!previousId || previousId === nextId) {
    return;
  }

  if (store.site.defaultComposerUserId === previousId) {
    store.site.defaultComposerUserId = nextId;
  }

  store.posts = ensureArray(store.posts).map((post) => ({
    ...post,
    authorId: post.authorId === previousId ? nextId : post.authorId,
    comments: ensureArray(post.comments).map((comment) => ({
      ...comment,
      userId: comment.userId === previousId ? nextId : comment.userId,
      replies: ensureArray(comment.replies).map((reply) => ({
        ...reply,
        userId: reply.userId === previousId ? nextId : reply.userId
      }))
    }))
  }));
}

function resolveSubmittedUserId(input) {
  const submittedId = normalizeText(input.id);
  if (submittedId) {
    const normalizedId = normalizeUserId(submittedId);
    if (!normalizedId || !isValidUserId(normalizedId) || normalizedId !== submittedId) {
      throw new Error("用户 ID 只能包含大小写字母、数字和下划线。");
    }
    return normalizedId;
  }

  return generateUserId(input.handle, input.name);
}

function resolveSubmittedHandle(input, fallbackValue) {
  const submittedHandle = normalizeText(input.handle).replace(/^@+/, "");
  if (!submittedHandle) {
    return fallbackValue;
  }

  const normalizedHandle = normalizeHandle(submittedHandle);
  if (!normalizedHandle || !isValidUserId(normalizedHandle) || normalizedHandle !== submittedHandle) {
    throw new Error("用户 Handle 只能包含大小写字母、数字和下划线。");
  }

  return normalizedHandle;
}

function parseNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function ensureArray(value) {
  if (!value) {
    return [];
  }
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value === "object") {
    return Object.values(value);
  }
  return [value];
}

function normalizeUrlList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeText(item)).filter(Boolean);
  }

  return String(value ?? "")
    .split(/\r?\n/)
    .map((item) => normalizeText(item))
    .filter(Boolean);
}

function buildId(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function formatDateLabel(dateInput) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric"
  }).format(new Date(dateInput));
}

function toIsoDateTime(value, fallback = new Date().toISOString()) {
  const text = normalizeText(value);
  if (!text) {
    return fallback;
  }

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) {
    return fallback;
  }

  return parsed.toISOString();
}

function extractLegacyImages(post) {
  const lines = [];
  if (post.coverImage) {
    lines.push(`![](${post.coverImage})`);
  }

  for (const image of ensureArray(post.galleryImages)) {
    if (image) {
      lines.push(`![](${image})`);
    }
  }

  const body = normalizeText(post.content);
  return lines.length ? `${lines.join("\n\n")}\n\n${body}` : body;
}

function buildUserFromLegacy(authorName, authorHandle, avatar, authorRole = "", bio = "") {
  const id = generateUserId(authorHandle, authorName, `user_${crypto.randomUUID().slice(0, 4)}`);
  const handle = normalizeHandle(authorHandle || id || authorName);
  return {
    id,
    name: normalizeText(authorName) || "匿名用户",
    handle: handle || id,
    bio: normalizeText(bio) || "在寂静里记录自己的表达。",
    avatar: normalizeText(avatar) || DEFAULT_AVATAR,
    role: normalizeText(authorRole),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function defaultStore() {
  const now = new Date().toISOString();
  return {
    site: {
      name: "Silent Curator",
      tagline: "Minimalist Thought Gallery",
      logoUrl: "",
      thumbnailUrl: "",
      aboutTitle: "关于 Silent Curator",
      aboutMarkdown:
        "Silent Curator 是一个极简的内容站点。这里保留最核心的表达：短推文、长文章，以及围绕作者本人的作品归档。\n\n所有内容都可以在本地以 **Markdown** 维护，并导出成静态页面。",
      defaultComposerUserId: "deep_forest",
      fonts: {
        importUrls: [],
        customCss: "",
        headingUrl: "",
        headingFamily: "",
        bodyUrl: "",
        bodyFamily: "",
        labelUrl: "",
        labelFamily: "",
        uiUrl: "",
        uiFamily: ""
      }
    },
    deploy: {
      remoteUrl: "",
      branch: "main",
      token: "",
      lastGeneratedAt: null,
      lastPushedAt: null,
      lastPushStatus: "idle",
      lastPushMessage: "等待操作。"
    },
    users: [
      {
        id: "deep_forest",
        name: "林深见鹿",
        handle: "deep_forest",
        bio: "在空白处留下思考的余地。",
        avatar:
          "https://lh3.googleusercontent.com/aida-public/AB6AXuDm7nWdJqzK43bIWuHtWrXkAirtu9PGecDxNMrEFseFoxQxBdQhYaMeKF9bOm4FOTCs1toZWug8Rq9PYaAmKXYeBnAwAvUAZ58Jb3kSj5nfipyUtvvlCp7Uz6QE2-Aj0zkcVCYouDNh0szzlTL87ZRyqULL6uOZdsW-V11PjXKVj2w8Pt13jh_Wq66fSJlF5cs_OrAP2A-Gjz-FACg3Tn3PUxkXaA-HWcKI9yIIxMbvqoPLz3YufqlKzcfW4tDR2q94EnAb1sITrP2P",
        role: "",
        createdAt: now,
        updatedAt: now
      },
      {
        id: "alexrivera",
        name: "Alex Rivera",
        handle: "alexrivera",
        bio: "设计策展人 / 独立撰稿人。",
        avatar:
          "https://lh3.googleusercontent.com/aida-public/AB6AXuCuLvSJxPZ2N7euE429ljBZL2vN7-iMkOysUnH1Xkc_c00RZXLrrlMVBhKpqthrWVXYX85BeAT1gobmUTOZShh4JVaUw2p81j10BKO2zRPsbvw0spLL8KzqtoBtfF1fNSWOx5BHj8iO0q6G6fUb0vZCuQ_B1bjD-bkt9bwfMdwZUEqZMSCcMbqnlVx0aIUzhbCS8GidTw612kWHks-bNA4oYmI7WM1CklQKZXAEmkHt7oYXzALa47qch2og0eCh4ZprY5FAiY2E64YS",
        role: "设计策展人 / 独立撰稿人",
        createdAt: now,
        updatedAt: now
      },
      {
        id: "mono_lab",
        name: "静物研究所",
        handle: "mono_lab",
        bio: "记录器物、材料和日常的微小情绪。",
        avatar:
          "https://lh3.googleusercontent.com/aida-public/AB6AXuBvJoRWwiao8NPD-FLPstlUAPZsbMSVomB7IFekl2GblZwnwzcn5sw3b8pBHPldB6d4_YNPqFGGCgVizf_S28QIi0ff7oiNSh1745S25rYmpls0Eixb9YUlAMoHMLHHmoUn5grQJ7phWVqVrjHCSG4Gh7b7tmi79XN5OVPBNd5Vp_awab8f93_iztE6fjdK06E8apn02B4ASmdup8OdVPkxmLgDgheIXQCs_3dwAx9kiT3G94vC5RMmAEhsrabnQwOpCO2HDdx4s8mL",
        role: "器物研究者",
        createdAt: now,
        updatedAt: now
      },
      {
        id: "space_index",
        name: "空间编目",
        handle: "space_index",
        bio: "把建筑、材料与光影整理成可阅读的目录。",
        avatar:
          "https://lh3.googleusercontent.com/aida-public/AB6AXuBvJoRWwiao8NPD-FLPstlUAPZsbMSVomB7IFekl2GblZwnwzcn5sw3b8pBHPldB6d4_YNPqFGGCgVizf_S28QIi0ff7oiNSh1745S25rYmpls0Eixb9YUlAMoHMLHHmoUn5grQJ7phWVqVrjHCSG4Gh7b7tmi79XN5OVPBNd5Vp_awab8f93_iztE6fjdK06E8apn02B4ASmdup8OdVPkxmLgDgheIXQCs_3dwAx9kiT3G94vC5RMmAEhsrabnQwOpCO2HDdx4s8mL",
        role: "建筑评论者",
        createdAt: now,
        updatedAt: now
      },
      {
        id: "xuxing",
        name: "徐行",
        handle: "xuxing",
        bio: "观察社交媒体中的沉默与表达。",
        avatar:
          "https://lh3.googleusercontent.com/aida-public/AB6AXuC1dmKEAYBWveM0lxPMghLQ38X2NDGKf5BnmPHQNPA1AGm75cmRVG0Iko34mX5x1oiXIkj156Sl5RdclH8HRNAQiVqwflwgiSDY-_rGnKiYEfAJzpHBJWnvKTqT5GR5qZhjdGccmnnoH-PtC62mdRiKYCKTFZcGhxIK-CYRWuscYMZIkMLFrn0zmBrdvV1AhigJJV-g8l1mT2qWRIj4Tp48BlzET0nxZTmUH_x5qOf1nJ56RVt8a_8rhwoKv0JnOhNjVqrrPvelL3_b",
        role: "",
        createdAt: now,
        updatedAt: now
      },
      {
        id: "bailu",
        name: "白露",
        handle: "bailu",
        bio: "偏爱光影与留白。",
        avatar:
          "https://lh3.googleusercontent.com/aida-public/AB6AXuBbw8LhWJXURgWLQdrW92Fq5kI9ZzI8jjYJ2dCjY32QPfJ0J8PPE2YNXcmMJKq0_1oCUl6SYA1oWtmLHXEsAcX6rKtLr-HQlssRY0Q4F4xyiiVzjDqimTcPgxIHSyd7Yse61w_SP2PF0f68QSvBcm52QZ1gsqWxNBpRzsi5CrPKtylS9ptURA52BXDbGWzw_UaxSd9enmxwiOsUvNzgDP3IgwIqXMyIpKR6puwXUrj_AtbGHLjNBRGRcdKQ1nc1FZqjNJoRxzD6BBgg",
        role: "",
        createdAt: now,
        updatedAt: now
      }
    ],
    posts: [
      {
        id: "tweet-deep-forest",
        type: "tweet",
        title: "",
        content:
          "在这个过度互联的时代，沉默反而成了一种奢侈。我们要学的不是如何表达，而是如何有尊严地保持缄默，在空白处留下思考的余地。\n\n![](https://lh3.googleusercontent.com/aida-public/AB6AXuDcQUxwNTlutuLFq74Ol7HkZPTc1KqHN4zpRgTPTVRZcBA2LCjKthr1pSyYjsPJ-80JMHinD6dwgkiVOKReKtLxX-vhYxA31T_2e_I5W2BUAOoWgo0Nb0ae-mMR7KssfbElAln-YdtQgYp_qpwV2KXCWTuSYeFzFuAUNqDUidrgWAEILL4vWr31bzaQPsGGDTUxJkX2U8hKEg_VkkGdwwnvx2yiSd0vMTeTFhtxNik1iEylU5J2ojR_uVwtx3ROQljdJm1KbywLDoVI)",
        excerpt: "在这个过度互联的时代，沉默反而成了一种奢侈。我们要学的不是如何表达，而是如何有尊严地保持缄默。",
        authorId: "deep_forest",
        likes: 1284,
        shares: 456,
        views: 15200,
        isTrending: true,
        trendingLabel: "#1 热门",
        publishedAt: "2026-04-06T02:00:00.000Z",
        updatedAt: "2026-04-06T02:00:00.000Z",
        comments: [
          {
            id: "comment-tweet-1",
            userId: "xuxing",
            content: "非常认同。这种“有尊严的缄默”正是现在社交媒体最缺失的东西。",
            likes: 12,
            publishedAt: "2026-04-06T03:00:00.000Z",
            replies: [
              {
                id: "comment-tweet-1-reply-1",
                userId: "deep_forest",
                content: "谢谢，留白本身也是表达的一部分。",
                likes: 4,
                publishedAt: "2026-04-06T03:30:00.000Z"
              }
            ]
          },
          {
            id: "comment-tweet-2",
            userId: "bailu",
            content: "配图里的光影也在替文字发声。",
            likes: 8,
            publishedAt: "2026-04-06T04:00:00.000Z",
            replies: []
          }
        ]
      },
      {
        id: "article-silent-curator",
        type: "article",
        title: "寂静的策展人：在数字化噪音中寻找极简的叙事深度",
        content:
          "![](https://lh3.googleusercontent.com/aida-public/AB6AXuAc4_vmdSCR67BzC3UrWPwjwDWDtH9CcCu7N7dO1f3MmDVQYbSPeIAg3XZiuEHli24oY6sEFE2beR-jFxwLMSt5CjwnuU5frOJuH6tUB7vDrs0AT3cH-7wcMMBeLQHKyczBV4d2Wj-R-03xyt-S8OUbg2nUT0KHjWTxvR_aQU_Jeqo9Mp-lyFRdnTBtvgcuYkdD2Kv8F8bRfWuzLt1cq39mSjS2hWHaOqfpIuFFfQY0pRtT4g0L7WO3i2ilPXg6IA4wzruLkH_QzNAU)\n\n在这个被算法统治的时代，信息的生产速度已经远超人类的处理能力。我们被淹没在无穷无尽的“动态”中，却很少能停下来深入思考。\n\n极简主义不仅仅是一种视觉风格，它更是一种对抗过度消费的哲学。作为一名策展人，我的任务不是向世界展示更多，而是剔除杂质，保留那些真正具有持久生命力的思想。\n\n> 设计的最高境界不在于没有什么可以增加，而在于没有什么可以删减。\n\n### 构建结构性的宁静\n\n在中文排版中，字符的块状结构本身就具有一种建筑感。通过增加行间距和段落间距，我们赋予了文字呼吸的空间。这不仅仅是为了美观，更是为了创造一种“沉浸式阅读”的心理暗示。\n\n![](https://lh3.googleusercontent.com/aida-public/AB6AXuC42pITHT1shLhlasR2uRRD7YjC6nIyx2fRp34pYKM_UxV5bFLyqbQalNGzoVdqy1kazO8oEZXKWv1z6vOdt2ICY02_mrGmvWbFLfXgustIkaDy3akF9Qj-gsHHLymZ7phlwSvDh2--1p6vaas_fs6K0rcVxJ12uYFicTTY6XpulA9-NE_H0R_89NAkW_kr4QhDU4wh3w7DZD0esnrsBs-B3Fc2Y32V9eVEALTC7ai5jgj-GbeaBWJW6FF1VZGt0pEertxvu_bUhYaQ)\n\n![](https://lh3.googleusercontent.com/aida-public/AB6AXuDAIwVt7awehLGKLxNEs-g7HBGRQ7A2PNoNmRfOLR-2Y-NtiA6fouRpOJ-RWRn1NwPMr5evJmn_nWCZvEN1PCBGWckDNWs5vfgnI0FeRz7QZTnq1ms_tBgldRC00IJyqtVClV9bTC2jKsiUZ2dT6fqPqbxeaUig8_bRwXKU3_OM3dzKwAIEGx1Fei3WTMounbc9gWQpUcWG2Z6zlrFhFFDAxO41ZZ8Rsu7C51he4oJogI2BbZdnVw5ORbxf4dT34Y5mlh1vv1lMilqQ)\n\n当我们移除所有不必要的装饰，那些闪烁的通知、复杂的边框、多余的颜色，读者的注意力自然会回归到内容本身。这就是“沉默策展人”的核心：让媒介消失，让思想触达。",
        excerpt: "在这个被算法统治的时代，信息的生产速度已经远超人类的处理能力。我们被淹没在无穷无尽的“动态”中，却很少能停下来深入思考。",
        authorId: "alexrivera",
        likes: 1204,
        shares: 856,
        views: 24380,
        isTrending: true,
        trendingLabel: "#2 热门",
        publishedAt: "2026-04-05T06:00:00.000Z",
        updatedAt: "2026-04-05T06:00:00.000Z",
        comments: []
      },
      {
        id: "tweet-linmu",
        type: "tweet",
        title: "",
        content:
          "好的设计不是加入更多，而是直到无法再删减。今天的灵感来自大自然的留白。",
        excerpt: "好的设计不是加入更多，而是直到无法再删减。",
        authorId: "mono_lab",
        likes: 84,
        shares: 12,
        views: 1400,
        isTrending: false,
        trendingLabel: "",
        publishedAt: "2026-04-04T12:00:00.000Z",
        updatedAt: "2026-04-04T12:00:00.000Z",
        comments: []
      },
      {
        id: "tweet-arch-poetry",
        type: "tweet",
        title: "",
        content:
          "空间是建筑的呼吸，而光是它的灵魂。\n\n![](https://lh3.googleusercontent.com/aida-public/AB6AXuBOkJFAGDDd1VjReb3AiYxPLCjwfFrf2GTRWGB5F9zAQI45HYF6f2MTYyWYS-0THU0R3bcs1F9Bmk5ZyoR3wNnLYZSmsv5vLF_yWxhqMOuA4cw-UaJkUA34-dV-49ePSR-5NIU17FZuR2w1rXZE91cnp6LSsr4vvtQlmUU2dXxjGyVWhxJmOSa7ymevSAllErW00jVpGxVyui4hh_bGRitcAeMzgxRzWqajXiBgyuLNZD3TcttbIYBPQQk5aChWeAAe89fNY-CCNWLd)\n\n![](https://lh3.googleusercontent.com/aida-public/AB6AXuDzKuFQE1csiT4Ft2OnvHGMtT1wVYg5xzsMi-s953G5TvKw9n_4MFIxV23q1-S2_8tsh5LznZC59_pL958XlkL7zFLaEbB3-K25frrdJJPthIiF_LgZ2PQyIU92LDMVYPDlEIPbuiUlY3mF4KvBeFdP6ngsUKowVzF0GpIwsYgcovvpbT1TvMUqEmJLRL_3MrVWBgY_YUKDsdx_T2ZWICYE8IzzzpMvefV3uDM87srnUlcm6kWEmVgpTrJidsJBHb5B5JR339cOJxrE)",
        excerpt: "空间是建筑的呼吸，而光是它的灵魂。",
        authorId: "space_index",
        likes: 231,
        shares: 28,
        views: 2800,
        isTrending: false,
        trendingLabel: "",
        publishedAt: "2026-04-03T08:30:00.000Z",
        updatedAt: "2026-04-03T08:30:00.000Z",
        comments: []
      },
      {
        id: "article-mono",
        type: "article",
        title: "物哀：在日常器物中寻找消失的瞬间",
        content:
          "![](https://lh3.googleusercontent.com/aida-public/AB6AXuDzKuFQE1csiT4Ft2OnvHGMtT1wVYg5xzsMi-s953G5TvKw9n_4MFIxV23q1-S2_8tsh5LznZC59_pL958XlkL7zFLaEbB3-K25frrdJJPthIiF_LgZ2PQyIU92LDMVYPDlEIPbuiUlY3mF4KvBeFdP6ngsUKowVzF0GpIwsYgcovvpbT1TvMUqEmJLRL_3MrVWBgY_YUKDsdx_T2ZWICYE8IzzzpMvefV3uDM87srnUlcm6kWEmVgpTrJidsJBHb5B5JR339cOJxrE)\n\n关于传统美学如何影响现代工业设计的深度探讨。\n\n当器物不再被看作单纯的功能集合，而是时间的切片，设计就有了更深的情绪层次。\n\n我们重新审视那些安静存在的东西：一只碗，一盏灯，一张椅子，它们在寂静里构建气氛。",
        excerpt: "关于传统美学如何影响现代工业设计的深度探讨。",
        authorId: "mono_lab",
        likes: 642,
        shares: 118,
        views: 9200,
        isTrending: false,
        trendingLabel: "",
        publishedAt: "2026-04-02T11:00:00.000Z",
        updatedAt: "2026-04-02T11:00:00.000Z",
        comments: []
      },
      {
        id: "article-ando",
        type: "article",
        title: "垂直城市：安藤忠雄的混凝土诗学",
        content:
          "![](https://lh3.googleusercontent.com/aida-public/AB6AXuDTlTwsMo9-TbLWb62pS4v1GwuSbkvfNGyyi0kp8M4CN0166aRRxLuyI4wmChev8uSYccsSXv_VzWN_OeMUiRz47KfAJTj8y8sfLYYJl68fc8XYdIJiIocOfD0TnlwAEbNC6vZ_NIfE61S1r_aRV9U-qb-jjOx2i4lYFI4L69LgTmbwyZHdmNBmruUjJpN2oOwlSXSF6MIUSdX6UgsQOTUvv0NAAwoQ04k5utyzIikbGZKULrdqk8-G8B4_LWowSalXuZdFGKtFFIWe)\n\n光与影在清水混凝土上的交织，重塑了我们的空间感知。\n\n当材料被压缩到最少，空间的情绪反而被放大。\n\n在垂直城市的缝隙之间，设计重新定义了人与建筑的距离。",
        excerpt: "光与影在清水混凝土上的交织，重塑了我们的空间感知。",
        authorId: "space_index",
        likes: 574,
        shares: 96,
        views: 8300,
        isTrending: false,
        trendingLabel: "",
        publishedAt: "2026-04-01T10:00:00.000Z",
        updatedAt: "2026-04-01T10:00:00.000Z",
        comments: []
      }
    ]
  };
}

function normalizeReply(reply, fallbackUserId, now, userIdAliases) {
  return {
    id: normalizeText(reply.id) || buildId("reply"),
    userId: remapUserId(reply.userId, userIdAliases, fallbackUserId),
    content: normalizeText(reply.content),
    likes: parseNumber(reply.likes, 0),
    publishedAt: toIsoDateTime(reply.publishedAt, now)
  };
}

function normalizeComment(comment, fallbackUserId, now, userIdAliases) {
  const replies = ensureArray(comment.replies)
    .map((reply) => normalizeReply(reply, fallbackUserId, now, userIdAliases))
    .filter((reply) => reply.content)
    .slice(0, 20);

  return {
    id: normalizeText(comment.id) || buildId("comment"),
    userId: remapUserId(comment.userId, userIdAliases, fallbackUserId),
    content: normalizeText(comment.content),
    likes: parseNumber(comment.likes, 0),
    publishedAt: toIsoDateTime(comment.publishedAt, now),
    replies
  };
}

function normalizeUser(user, now) {
  const id = normalizeUserId(user.id) || generateUserId(user.handle, user.name);
  const handle = normalizeHandle(user.handle || user.id || user.name);
  return {
    id,
    name: normalizeText(user.name) || "匿名用户",
    handle: handle || normalizeHandle(id) || id,
    bio: normalizeText(user.bio),
    avatar: normalizeText(user.avatar) || DEFAULT_AVATAR,
    role: normalizeText(user.role),
    createdAt: toIsoDateTime(user.createdAt, now),
    updatedAt: toIsoDateTime(user.updatedAt, now)
  };
}

function normalizePost(post, fallbackUserId, now, userIdAliases) {
  const type = post.type === "article" ? "article" : "tweet";
  const normalized = {
    id: normalizeText(post.id) || buildId(type),
    type,
    title: type === "article" ? normalizeText(post.title) : "",
    content: normalizeText(post.content),
    excerpt: normalizeText(post.excerpt),
    authorId: remapUserId(post.authorId, userIdAliases, fallbackUserId),
    likes: parseNumber(post.likes, 0),
    shares: parseNumber(post.shares, 0),
    views: parseNumber(post.views, 0),
    isTrending: Boolean(post.isTrending),
    trendingLabel: normalizeText(post.trendingLabel),
    publishedAt: toIsoDateTime(post.publishedAt || post.createdAt, now),
    updatedAt: toIsoDateTime(post.updatedAt, now),
    comments: ensureArray(post.comments)
      .map((comment) => normalizeComment(comment, fallbackUserId, now, userIdAliases))
      .filter((comment) => comment.content)
      .slice(0, 50)
  };

  return normalized;
}

function migrateLegacyStore(store) {
  const now = new Date().toISOString();
  const usersById = new Map();

  const registerUser = (authorName, authorHandle, avatar, authorRole = "", bio = "") => {
    const user = buildUserFromLegacy(authorName, authorHandle, avatar, authorRole, bio);
    if (!usersById.has(user.id)) {
      usersById.set(user.id, user);
    }
    return user.id;
  };

  const site = {
    name: normalizeText(store.site?.name) || "Silent Curator",
    tagline: normalizeText(store.site?.tagline) || "Minimalist Thought Gallery",
    logoUrl: normalizeText(store.site?.logoUrl),
    thumbnailUrl: normalizeText(store.site?.thumbnailUrl),
    aboutTitle: "关于 Silent Curator",
    aboutMarkdown:
      "Silent Curator 是一个极简的内容站点。这里保留最核心的表达：短推文、长文章，以及围绕作者本人的作品归档。\n\n所有内容都可以在本地以 **Markdown** 维护，并导出成静态页面。",
    defaultComposerUserId: "deep_forest",
    fonts: {
      importUrls: normalizeUrlList(store.site?.fonts?.importUrls),
      customCss: normalizeCssText(store.site?.fonts?.customCss),
      headingUrl: "",
      headingFamily: "",
      bodyUrl: "",
      bodyFamily: "",
      labelUrl: "",
      labelFamily: "",
      uiUrl: "",
      uiFamily: ""
    }
  };

  const deploy = {
    remoteUrl: "",
    branch: "main",
    token: "",
    lastGeneratedAt: store.deploy?.lastGeneratedAt ?? null,
    lastPushedAt: store.deploy?.lastPushedAt ?? null,
    lastPushStatus: store.deploy?.lastPushStatus ?? "idle",
    lastPushMessage: normalizeText(store.deploy?.lastPushMessage) || "等待操作。"
  };

  const posts = ensureArray(store.posts)
    .filter((post) => !["怎么样了", "你好"].includes(normalizeText(post.content)))
    .map((post, index) => {
      const authorId = registerUser(post.authorName, post.authorHandle, post.avatar, post.authorRole);
      const comments = ensureArray(post.comments).map((comment) => {
        const userId = registerUser(comment.authorName, comment.authorName, comment.avatar);
        return {
          id: buildId("comment"),
          userId,
          content: normalizeText(comment.content),
          likes: parseNumber(comment.likes, 0),
          publishedAt: toIsoDateTime(comment.publishedAt, post.updatedAt || now),
          replies: []
        };
      });

      return normalizePost(
        {
          id: post.id,
          type: post.type,
          title: post.title,
          content: extractLegacyImages(post),
          authorId,
          likes: post.likes,
          shares: post.shares,
          views: post.views,
          isTrending: index < 2,
          trendingLabel: index < 2 ? `#${index + 1} 热门` : "",
          publishedAt: post.createdAt || now,
          updatedAt: post.updatedAt || now,
          comments
        },
        authorId,
        now
      );
    });

  if (!usersById.has(site.defaultComposerUserId)) {
    usersById.set(site.defaultComposerUserId, defaultStore().users[0]);
  }

  return {
    site,
    deploy,
    users: [...usersById.values()].map((user) => normalizeUser(user, now)),
    posts
  };
}

function normalizeStore(store) {
  if (!store?.users || !store?.site || !store?.posts) {
    return migrateLegacyStore(store || {});
  }

  const now = new Date().toISOString();
  const { users, userIdAliases } = buildNormalizedUsers(store.users, now);
  const fallbackUserId = users[0]?.id || defaultStore().users[0].id;

  return {
    site: {
      name: normalizeText(store.site.name) || "Silent Curator",
      tagline: normalizeText(store.site.tagline) || "Minimalist Thought Gallery",
      logoUrl: normalizeText(store.site.logoUrl),
      thumbnailUrl: normalizeText(store.site.thumbnailUrl),
      aboutTitle: normalizeText(store.site.aboutTitle) || "关于 Silent Curator",
      aboutMarkdown: normalizeText(store.site.aboutMarkdown) || defaultStore().site.aboutMarkdown,
      defaultComposerUserId: remapUserId(store.site.defaultComposerUserId, userIdAliases, fallbackUserId),
      fonts: {
        importUrls: normalizeUrlList(store.site.fonts?.importUrls),
        customCss: normalizeCssText(store.site.fonts?.customCss),
        headingUrl: normalizeText(store.site.fonts?.headingUrl),
        headingFamily: normalizeText(store.site.fonts?.headingFamily),
        bodyUrl: normalizeText(store.site.fonts?.bodyUrl),
        bodyFamily: normalizeText(store.site.fonts?.bodyFamily),
        labelUrl: normalizeText(store.site.fonts?.labelUrl),
        labelFamily: normalizeText(store.site.fonts?.labelFamily),
        uiUrl: normalizeText(store.site.fonts?.uiUrl),
        uiFamily: normalizeText(store.site.fonts?.uiFamily)
      }
    },
    deploy: {
      remoteUrl: normalizeText(store.deploy?.remoteUrl),
      branch: normalizeText(store.deploy?.branch) || "main",
      token: normalizeText(store.deploy?.token),
      lastGeneratedAt: store.deploy?.lastGeneratedAt ?? null,
      lastPushedAt: store.deploy?.lastPushedAt ?? null,
      lastPushStatus: normalizeText(store.deploy?.lastPushStatus) || "idle",
      lastPushMessage: normalizeText(store.deploy?.lastPushMessage) || "等待操作。"
    },
    users,
    posts: ensureArray(store.posts).map((post) => normalizePost(post, fallbackUserId, now, userIdAliases))
  };
}

export async function readStore() {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    return normalizeStore(JSON.parse(raw));
  } catch {
    const store = defaultStore();
    await writeStore(store);
    return store;
  }
}

export async function writeStore(data) {
  const normalized = normalizeStore(data);
  await fs.writeFile(DATA_FILE, `${JSON.stringify(normalized, null, 2)}\n`, "utf8");
}

export function sortPosts(posts) {
  return [...posts].sort((left, right) => new Date(right.publishedAt) - new Date(left.publishedAt));
}

export async function getStore() {
  const store = await readStore();
  return {
    ...store,
    posts: sortPosts(store.posts)
  };
}

export async function getSiteSettings() {
  return (await getStore()).site;
}

export async function saveSiteSettings(input) {
  const store = await readStore();
  store.site = {
    ...store.site,
    name: normalizeText(input.name) || store.site.name,
    tagline: normalizeText(input.tagline),
    logoUrl: normalizeText(input.logoUrl),
    thumbnailUrl: normalizeText(input.thumbnailUrl),
    aboutTitle: normalizeText(input.aboutTitle) || "关于 Silent Curator",
    aboutMarkdown: normalizeText(input.aboutMarkdown),
    defaultComposerUserId: resolveUserId(store.users, input.defaultComposerUserId, store.site.defaultComposerUserId),
    fonts: {
      importUrls: normalizeUrlList(input.fontCssUrls),
      customCss: normalizeCssText(input.fontCssRules),
      headingUrl: normalizeText(input.headingUrl),
      headingFamily: normalizeText(input.headingFamily),
      bodyUrl: normalizeText(input.bodyUrl),
      bodyFamily: normalizeText(input.bodyFamily),
      labelUrl: normalizeText(input.labelUrl),
      labelFamily: normalizeText(input.labelFamily),
      uiUrl: normalizeText(input.uiUrl),
      uiFamily: normalizeText(input.uiFamily)
    }
  };
  await writeStore(store);
  return store.site;
}

export async function getUsers() {
  return (await getStore()).users;
}

export async function getUserById(id) {
  const store = await getStore();
  const rawId = normalizeText(id);
  const normalizedId = normalizeUserId(rawId);
  return store.users.find(
    (user) =>
      user.id === rawId ||
      (normalizedId && user.id === normalizedId) ||
      user.handle === normalizeHandle(rawId)
  ) ?? null;
}

export async function saveUser(input) {
  const store = await readStore();
  const now = new Date().toISOString();
  const originalId = normalizeText(input.originalId);
  const requestedId = resolveSubmittedUserId(input);
  const existingIndex = originalId
    ? store.users.findIndex((user) => user.id === originalId)
    : -1;
  const existing = existingIndex >= 0 ? store.users[existingIndex] : null;

  if (store.users.some((user) => user.id === requestedId && user.id !== originalId)) {
    throw new Error("用户 ID 已存在，请换一个。");
  }

  const requestedHandle = resolveSubmittedHandle(input, requestedId);
  if (store.users.some((user) => user.handle === requestedHandle && user.id !== originalId)) {
    throw new Error("用户 Handle 已存在，请换一个。");
  }

  const nextUser = normalizeUser(
    {
      id: requestedId,
      name: input.name,
      handle: requestedHandle,
      bio: input.bio,
      avatar: input.avatar,
      role: input.role,
      createdAt: existing?.createdAt || now,
      updatedAt: now
    },
    now
  );

  if (existingIndex >= 0) {
    store.users[existingIndex] = nextUser;
  } else {
    store.users.push(nextUser);
  }

  updateUserReferences(store, originalId, requestedId);

  await writeStore(store);
  return nextUser;
}

function buildUserUsageMap(store) {
  const usage = new Map(
    store.users.map((user) => [
      user.id,
      {
        posts: 0,
        comments: 0,
        replies: 0,
        total: 0
      }
    ])
  );

  const ensureUsage = (userId) => {
    if (!usage.has(userId)) {
      usage.set(userId, {
        posts: 0,
        comments: 0,
        replies: 0,
        total: 0
      });
    }
    return usage.get(userId);
  };

  for (const post of store.posts) {
    const postUsage = ensureUsage(post.authorId);
    postUsage.posts += 1;
    postUsage.total += 1;

    for (const comment of ensureArray(post.comments)) {
      const commentUsage = ensureUsage(comment.userId);
      commentUsage.comments += 1;
      commentUsage.total += 1;

      for (const reply of ensureArray(comment.replies)) {
        const replyUsage = ensureUsage(reply.userId);
        replyUsage.replies += 1;
        replyUsage.total += 1;
      }
    }
  }

  return usage;
}

export async function getUserUsageSummary() {
  const store = await getStore();
  const usage = buildUserUsageMap(store);

  return Object.fromEntries(
    store.users.map((user) => [
      user.id,
      usage.get(user.id) || {
        posts: 0,
        comments: 0,
        replies: 0,
        total: 0
      }
    ])
  );
}

export async function deleteUsers(ids) {
  const store = await readStore();
  const targets = [...new Set(ensureArray(ids).map((id) => normalizeText(id)).filter(Boolean))];
  if (!targets.length) {
    return {
      deleted: 0,
      blocked: []
    };
  }

  const usage = buildUserUsageMap(store);
  const deletableIds = new Set();
  const blocked = [];

  for (const id of targets) {
    const user = store.users.find((item) => item.id === id);
    if (!user) {
      continue;
    }

    const summary = usage.get(id) || {
      posts: 0,
      comments: 0,
      replies: 0,
      total: 0
    };

    if (summary.total > 0) {
      blocked.push({
        id,
        name: user.name || id,
        reason: "该用户仍被文章、推文或评论引用"
      });
      continue;
    }

    deletableIds.add(id);
  }

  if (store.users.length - deletableIds.size < 1) {
    const lastUserId = store.users.find((user) => deletableIds.has(user.id))?.id;
    if (lastUserId) {
      deletableIds.delete(lastUserId);
      const lastUser = store.users.find((user) => user.id === lastUserId);
      blocked.push({
        id: lastUserId,
        name: lastUser?.name || lastUserId,
        reason: "至少需要保留一个用户"
      });
    }
  }

  const deleted = deletableIds.size;
  if (!deleted) {
    return {
      deleted: 0,
      blocked
    };
  }

  store.users = store.users.filter((user) => !deletableIds.has(user.id));
  if (!store.users.some((user) => user.id === store.site.defaultComposerUserId)) {
    store.site.defaultComposerUserId = store.users[0]?.id || defaultStore().users[0].id;
  }

  await writeStore(store);
  return {
    deleted,
    blocked
  };
}

export async function getPosts() {
  return sortPosts((await getStore()).posts);
}

export async function getPostById(id) {
  return (await getStore()).posts.find((post) => post.id === id) ?? null;
}

export async function getPostsByUser(userId) {
  const posts = await getPosts();
  return posts.filter((post) => post.authorId === userId);
}

function normalizeSubmittedComments(rawComments, users, fallbackUserId, now) {
  return ensureArray(rawComments)
    .map((comment) => ({
      id: normalizeText(comment.id) || buildId("comment"),
      userId: resolveUserId(users, comment.userId, fallbackUserId),
      content: normalizeText(comment.content),
      likes: parseNumber(comment.likes, 0),
      publishedAt: toIsoDateTime(comment.publishedAt, now),
      replies: ensureArray(comment.replies)
        .map((reply) => ({
          ...normalizeReply(reply, fallbackUserId, now),
          userId: resolveUserId(users, reply.userId, fallbackUserId)
        }))
        .filter((reply) => reply.content)
        .slice(0, 20)
    }))
    .filter((comment) => comment.content)
    .slice(0, 50);
}

export async function savePost(input) {
  const store = await readStore();
  const type = input.type === "article" ? "article" : "tweet";
  const now = new Date().toISOString();
  const authorId = resolveUserId(
    store.users,
    input.authorId,
    store.site.defaultComposerUserId || store.users[0]?.id
  );
  const title = normalizeText(input.title);
  const content = normalizeText(input.content);
  const plainTweetLength = content.replace(/!\[[^\]]*]\(([^)]+)\)/g, "").trim().length;

  if (!content) {
    throw new Error("内容不能为空。");
  }

  if (type === "tweet" && plainTweetLength > 280) {
    throw new Error("短推文正文不能超过 280 个字符。");
  }

  const existingIndex = input.id ? store.posts.findIndex((post) => post.id === input.id) : -1;
  const existing = existingIndex >= 0 ? store.posts[existingIndex] : null;

  const nextPost = normalizePost(
    {
      id: existing?.id || input.id || buildId(type),
      type,
      title: type === "article" ? title : "",
      content,
      excerpt: normalizeText(input.excerpt),
      authorId,
      likes: input.likes,
      shares: input.shares,
      views: input.views ?? existing?.views ?? 0,
      isTrending: input.isTrending === true || input.isTrending === "true" || input.isTrending === "on",
      trendingLabel: input.trendingLabel,
      publishedAt: input.publishedAt || existing?.publishedAt || now,
      updatedAt: now,
      comments: normalizeSubmittedComments(input.comments, store.users, authorId, now)
    },
    authorId,
    now
  );

  if (existingIndex >= 0) {
    store.posts[existingIndex] = {
      ...existing,
      ...nextPost,
      publishedAt: nextPost.publishedAt
    };
  } else {
    store.posts.unshift(nextPost);
  }

  await writeStore(store);
  return nextPost;
}

export async function createQuickTweet(content) {
  const store = await readStore();
  return savePost({
    type: "tweet",
    title: "",
    content,
    authorId: store.site.defaultComposerUserId,
    likes: 0,
    shares: 0,
    comments: []
  });
}

export async function deletePosts(ids) {
  const store = await readStore();
  const targets = new Set(ensureArray(ids).map((id) => normalizeText(id)).filter(Boolean));
  const before = store.posts.length;
  store.posts = store.posts.filter((post) => !targets.has(post.id));
  await writeStore(store);
  return before - store.posts.length;
}

export async function searchPosts(query) {
  const keyword = normalizeText(query).toLowerCase();
  const store = await getStore();
  if (!keyword) {
    return store.posts;
  }

  const usersById = new Map(store.users.map((user) => [user.id, user]));
  return store.posts.filter((post) => {
    const author = usersById.get(post.authorId);
    const haystack = [
      post.title,
      post.content,
      author?.name,
      author?.handle,
      author?.bio,
      post.trendingLabel
    ]
      .join("\n")
      .toLowerCase();
    return haystack.includes(keyword);
  });
}

export async function getRelatedPosts(currentPostId, type) {
  return (await getPosts()).filter((post) => post.id !== currentPostId && post.type === type).slice(0, 2);
}

export async function getTrendingPosts(limit = 3) {
  return (await getPosts()).filter((post) => post.isTrending).slice(0, limit);
}

export async function saveDeploySettings(input) {
  const store = await readStore();
  store.deploy = {
    ...store.deploy,
    remoteUrl: normalizeText(input.remoteUrl),
    branch: normalizeText(input.branch) || "main",
    token: normalizeText(input.token)
  };
  await writeStore(store);
  return store.deploy;
}

export async function updateDeployState(patch) {
  const store = await readStore();
  store.deploy = {
    ...store.deploy,
    ...patch
  };
  await writeStore(store);
  return store.deploy;
}

export function toEditorDateTime(dateInput) {
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export { DATA_FILE, ROOT_DIR, DEFAULT_AVATAR, formatDateLabel, normalizeText };
