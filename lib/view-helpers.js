import { marked } from "marked";

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function formatRelative(dateInput) {
  const then = new Date(dateInput).getTime();
  const now = Date.now();
  const diffMinutes = Math.max(1, Math.round((now - then) / 60000));

  if (diffMinutes < 60) {
    return `${diffMinutes}分钟前`;
  }

  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}小时前`;
  }

  const diffDays = Math.round(diffHours / 24);
  return `${diffDays}天前`;
}

export function formatCompactNumber(value) {
  const number = Number(value ?? 0);
  if (number >= 10000) {
    return `${(number / 10000).toFixed(number >= 100000 ? 0 : 1)}w`;
  }
  if (number >= 1000) {
    const compact = number / 1000;
    return `${compact % 1 === 0 ? compact.toFixed(0) : compact.toFixed(1)}k`;
  }
  return String(number);
}

export function displayHandle(handle) {
  const normalized = String(handle ?? "").replace(/^@+/, "");
  return normalized ? `@${normalized}` : "@unknown";
}

export function createLinker(mode = "server") {
  if (mode === "static") {
    return {
      home: () => "./index.html",
      about: () => "./about.html",
      editor: () => "#",
      deploy: () => "#",
      settings: () => "#",
      usersAdmin: () => "#",
      managePosts: () => "#",
      user: (id) => `./user-${id}.html`,
      tweet: (id) => `./tweet-${id}.html`,
      article: (id) => `./article-${id}.html`,
      asset: (name) => `./${name}`
    };
  }

  return {
    home: () => "/",
    about: () => "/about",
    editor: (query = "") => `/editor${query ? `?${query}` : ""}`,
    deploy: () => "/deploy",
    settings: () => "/settings",
    usersAdmin: () => "/users",
    managePosts: () => "/manage/posts",
    user: (id) => `/user/${id}`,
    tweet: (id) => `/tweet/${id}`,
    article: (id) => `/article/${id}`,
    asset: (name) => `/${name}`
  };
}

export function buildFlash(query) {
  return {
    status: query.status ?? "",
    error: query.error ?? ""
  };
}

export function extractMarkdownImages(markdown) {
  const text = String(markdown ?? "");
  const matches = [...text.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g)];
  return matches.map((match) => ({
    alt: match[1] || "",
    url: match[2],
    raw: match[0]
  }));
}

export function stripAllMarkdownImages(markdown) {
  return String(markdown ?? "").replace(/!\[[^\]]*]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, "").replace(/\n{3,}/g, "\n\n").trim();
}

export function stripFirstMarkdownImage(markdown) {
  return String(markdown ?? "")
    .replace(/!\[[^\]]*]\(([^)\s]+)(?:\s+"([^"]*)")?\)/, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function stripMarkdownToText(markdown) {
  return String(markdown ?? "")
    .replace(/!\[[^\]]*]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, " ")
    .replace(/`{1,3}([^`]+)`{1,3}/g, "$1")
    .replace(/^>\s?/gm, "")
    .replace(/[*_#~-]/g, "")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildAutoExcerpt(post) {
  const plainText = stripMarkdownToText(post.content);
  const limit = post.type === "article" ? 120 : 60;
  if (plainText.length <= limit) {
    return plainText;
  }
  return `${plainText.slice(0, limit).trim()}...`;
}

const baseRenderer = new marked.Renderer();
baseRenderer.link = ({ href, title, tokens }) => {
  const text = marked.Parser.parseInline(tokens);
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
  return `<a href="${escapeHtml(href || "#")}" target="_blank" rel="noreferrer noopener"${titleAttr}>${text}</a>`;
};
baseRenderer.image = ({ href, text, title }) => {
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
  return `<img src="${escapeHtml(href || "")}" alt="${escapeHtml(text || "")}" loading="lazy" data-previewable-image="true"${titleAttr} />`;
};

marked.setOptions({
  breaks: true,
  gfm: true
});

export function renderMarkdown(markdown) {
  return marked.parse(String(markdown ?? ""), { renderer: baseRenderer });
}

export function enrichPost(post, usersById) {
  const author = usersById.get(post.authorId);
  const images = extractMarkdownImages(post.content);
  const articleBodyMarkdown = post.type === "article" ? stripFirstMarkdownImage(post.content) : stripAllMarkdownImages(post.content);
  const previewExcerpt = post.excerpt || buildAutoExcerpt(post);

  return {
    ...post,
    author,
    authorName: author?.name || "匿名用户",
    authorHandle: displayHandle(author?.handle),
    authorBio: author?.bio || "",
    authorAvatar: author?.avatar || "",
    heroImage: images[0]?.url || "",
    hasCustomExcerpt: Boolean(post.excerpt),
    images: post.type === "tweet" ? images : images.slice(1),
    previewExcerpt,
    renderedContent: renderMarkdown(articleBodyMarkdown),
    renderedTweetText: renderMarkdown(stripAllMarkdownImages(post.content))
  };
}

export function enrichComments(comments, usersById) {
  return comments.map((comment) => ({
    ...comment,
    author: usersById.get(comment.userId),
    authorName: usersById.get(comment.userId)?.name || "匿名用户",
    authorHandle: displayHandle(usersById.get(comment.userId)?.handle),
    authorAvatar: usersById.get(comment.userId)?.avatar || "",
    renderedContent: renderMarkdown(comment.content),
    replies: (comment.replies || []).map((reply) => ({
      ...reply,
      author: usersById.get(reply.userId),
      authorName: usersById.get(reply.userId)?.name || "匿名用户",
      authorHandle: displayHandle(usersById.get(reply.userId)?.handle),
      authorAvatar: usersById.get(reply.userId)?.avatar || "",
      renderedContent: renderMarkdown(reply.content)
    }))
  }));
}

export function buildSearchSummary(query, count) {
  if (!query) {
    return "";
  }
  return `搜索“${query}”共找到 ${count} 条内容。`;
}

export function highlightText(text, query) {
  const source = String(text ?? "");
  const keyword = String(query ?? "").trim();
  if (!keyword) {
    return escapeHtml(source);
  }

  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(${escaped})`, "gi");
  return escapeHtml(source).replace(pattern, '<mark class="search-highlight">$1</mark>');
}
