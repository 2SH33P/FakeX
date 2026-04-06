import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createQuickTweet,
  deletePosts,
  deleteUsers,
  getPostById,
  getPosts,
  getPostsByUser,
  getStore,
  getTrendingPosts,
  getUserById,
  getUserUsageSummary,
  getUsers,
  saveDeploySettings,
  savePost,
  saveSiteSettings,
  saveUser,
  searchPosts,
  toEditorDateTime,
  updateDeployState
} from "./lib/content-store.js";
import { pushToRemote } from "./lib/git.js";
import { generateStaticSite } from "./lib/static-site.js";
import {
  buildFlash,
  buildSearchSummary,
  createLinker,
  displayHandle,
  enrichComments,
  enrichPost,
  formatCompactNumber,
  formatRelative,
  highlightText,
  renderMarkdown
} from "./lib/view-helpers.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.urlencoded({ extended: true, limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.locals.relativeTime = formatRelative;
app.locals.compactNumber = formatCompactNumber;
app.locals.displayHandle = displayHandle;
app.locals.highlightText = highlightText;

function redirectWithMessage(response, target, payload) {
  const search = new URLSearchParams(payload);
  response.redirect(`${target}${target.includes("?") ? "&" : "?"}${search.toString()}`);
}

async function buildStoreContext() {
  const store = await getStore();
  const usersById = new Map(store.users.map((user) => [user.id, user]));
  return {
    store,
    usersById,
    links: createLinker("server")
  };
}

function enrichPosts(posts, usersById) {
  return posts.map((post) => ({
    ...enrichPost(post, usersById),
    comments: enrichComments(post.comments || [], usersById)
  }));
}

app.get("/", async (request, response, next) => {
  try {
    const { store, usersById, links } = await buildStoreContext();
    const query = String(request.query.q || "").trim();
    const posts = query ? await searchPosts(query) : await getPosts();
    const enrichedPosts = enrichPosts(posts, usersById);
    const featuredArticle = enrichedPosts.find((post) => post.type === "article") ?? null;
    const trendingPosts = enrichPosts(await getTrendingPosts(3), usersById);

    response.render("home", {
      pageTitle: `${store.site.name} | 首页`,
      site: store.site,
      currentUser: usersById.get(store.site.defaultComposerUserId),
      posts: enrichedPosts,
      featuredArticle,
      trendingPosts,
      flash: buildFlash(request.query),
      q: query,
      searchSummary: buildSearchSummary(query, enrichedPosts.length),
      links,
      isStatic: false
    });
  } catch (error) {
    next(error);
  }
});

app.get("/about", async (request, response, next) => {
  try {
    const { store, links } = await buildStoreContext();
    response.render("about", {
      pageTitle: `${store.site.name} | 关于`,
      site: store.site,
      aboutHtml: renderMarkdown(store.site.aboutMarkdown),
      links,
      isStatic: false
    });
  } catch (error) {
    next(error);
  }
});

app.get("/user/:id", async (request, response, next) => {
  try {
    const { store, usersById, links } = await buildStoreContext();
    const user = await getUserById(request.params.id);
    if (!user) {
      response.status(404).send("未找到用户。");
      return;
    }

    const posts = enrichPosts(await getPostsByUser(user.id), usersById);
    response.render("user-profile", {
      pageTitle: `${user.name} | ${store.site.name}`,
      site: store.site,
      user,
      posts,
      links,
      isStatic: false
    });
  } catch (error) {
    next(error);
  }
});

app.post("/composer/tweet", async (request, response) => {
  try {
    await createQuickTweet(request.body.content);
    redirectWithMessage(response, "/", { status: "短推文已发布。" });
  } catch (error) {
    redirectWithMessage(response, "/", { error: error.message });
  }
});

app.get("/tweet/:id", async (request, response, next) => {
  try {
    const { store, usersById, links } = await buildStoreContext();
    const post = await getPostById(request.params.id);
    if (!post || post.type !== "tweet") {
      response.status(404).send("未找到短推文。");
      return;
    }

    const enriched = enrichPost(post, usersById);
    response.render("tweet-detail", {
      pageTitle: `${store.site.name} - 短推文详情`,
      site: store.site,
      post: {
        ...enriched,
        comments: enrichComments(post.comments || [], usersById)
      },
      relatedTweets: enrichPosts(
        (await getPosts()).filter((item) => item.type === "tweet" && item.id !== post.id).slice(0, 2),
        usersById
      ),
      links,
      isStatic: false
    });
  } catch (error) {
    next(error);
  }
});

app.get("/article/:id", async (request, response, next) => {
  try {
    const { store, usersById, links } = await buildStoreContext();
    const post = await getPostById(request.params.id);
    if (!post || post.type !== "article") {
      response.status(404).send("未找到长文章。");
      return;
    }

    response.render("article-detail", {
      pageTitle: `${store.site.name} - 长文章详情`,
      site: store.site,
      post: {
        ...enrichPost(post, usersById),
        comments: enrichComments(post.comments || [], usersById)
      },
      links,
      isStatic: false
    });
  } catch (error) {
    next(error);
  }
});

app.post("/manage/posts/delete", async (request, response) => {
  try {
    const deleted = await deletePosts(request.body.ids);
    redirectWithMessage(response, "/manage/posts", { status: `已删除 ${deleted} 条内容。` });
  } catch (error) {
    redirectWithMessage(response, "/manage/posts", { error: error.message });
  }
});

app.get("/manage/posts", async (request, response, next) => {
  try {
    const { store, usersById, links } = await buildStoreContext();
    const posts = enrichPosts(await getPosts(), usersById);
    response.render("manage-posts", {
      pageTitle: `内容管理 - ${store.site.name}`,
      site: store.site,
      posts,
      links,
      flash: buildFlash(request.query)
    });
  } catch (error) {
    next(error);
  }
});

app.get("/editor", async (request, response, next) => {
  try {
    const { store, links } = await buildStoreContext();
    const users = await getUsers();
    const post = request.query.id ? await getPostById(request.query.id) : null;
    const mode = request.query.type === "article" ? "article" : post?.type ?? "tweet";

    response.render("editor", {
      pageTitle: `编辑内容 - ${store.site.name}`,
      site: store.site,
      users,
      post: post || {
        id: "",
        type: mode,
        title: "",
        excerpt: "",
        content: "",
        authorId: store.site.defaultComposerUserId,
        likes: 0,
        shares: 0,
        views: 0,
        isTrending: false,
        trendingLabel: "",
        publishedAt: new Date().toISOString(),
        comments: []
      },
      mode,
      links,
      flash: buildFlash(request.query),
      editorDateTime: toEditorDateTime
    });
  } catch (error) {
    next(error);
  }
});

app.post("/editor/save", async (request, response) => {
  try {
    const post = await savePost({
      id: request.body.id,
      type: request.body.type,
      title: request.body.title,
      excerpt: request.body.excerpt,
      content: request.body.content,
      authorId: request.body.authorId,
      publishedAt: request.body.publishedAt,
      likes: request.body.likes,
      shares: request.body.shares,
      views: request.body.views,
      isTrending: request.body.isTrending,
      trendingLabel: request.body.trendingLabel,
      comments: request.body.comments
    });

    const redirectTarget = post.type === "article" ? `/article/${post.id}` : `/tweet/${post.id}`;
    response.redirect(redirectTarget);
  } catch (error) {
    const search = new URLSearchParams({
      type: request.body.type === "article" ? "article" : "tweet",
      error: error.message
    });

    if (request.body.id) {
      search.set("id", request.body.id);
    }

    response.redirect(`/editor?${search.toString()}`);
  }
});

app.get("/users", async (request, response, next) => {
  try {
    const { store, links } = await buildStoreContext();
    const users = await getUsers();
    const usageById = await getUserUsageSummary();
    const selected = request.query.id ? await getUserById(request.query.id) : users[0] ?? null;
    response.render("users", {
      pageTitle: `用户管理 - ${store.site.name}`,
      site: store.site,
      users,
      usageById,
      selectedUser: selected,
      links,
      flash: buildFlash(request.query)
    });
  } catch (error) {
    next(error);
  }
});

app.post("/users/delete", async (request, response) => {
  try {
    const result = await deleteUsers(request.body.ids);
    const parts = [];

    if (result.deleted) {
      parts.push(`已删除 ${result.deleted} 个用户`);
    }
    if (result.blocked.length) {
      parts.push(`跳过 ${result.blocked.length} 个仍被引用或必须保留的用户`);
    }

    if (!parts.length) {
      redirectWithMessage(response, "/users", { error: "请先选择要删除的用户。" });
      return;
    }

    redirectWithMessage(response, "/users", { status: `${parts.join("，")}。` });
  } catch (error) {
    redirectWithMessage(response, "/users", { error: error.message });
  }
});

app.post("/users/save", async (request, response) => {
  try {
    const user = await saveUser({
      originalId: request.body.originalId,
      id: request.body.id,
      name: request.body.name,
      handle: request.body.handle,
      bio: request.body.bio,
      avatar: request.body.avatar,
      role: request.body.role
    });
    redirectWithMessage(response, `/users?id=${user.id}`, { status: "用户已保存。" });
  } catch (error) {
    redirectWithMessage(response, "/users", { error: error.message });
  }
});

app.get("/settings", async (request, response, next) => {
  try {
    const { store, links } = await buildStoreContext();
    response.render("settings", {
      pageTitle: `站点设置 - ${store.site.name}`,
      site: store.site,
      links,
      flash: buildFlash(request.query)
    });
  } catch (error) {
    next(error);
  }
});

app.post("/settings/save", async (request, response) => {
  try {
    await saveSiteSettings({
      name: request.body.name,
      tagline: request.body.tagline,
      logoUrl: request.body.logoUrl,
      thumbnailUrl: request.body.thumbnailUrl,
      aboutTitle: request.body.aboutTitle,
      aboutMarkdown: request.body.aboutMarkdown,
      fontCssUrls: request.body.fontCssUrls,
      fontCssRules: request.body.fontCssRules,
      headingUrl: request.body.headingUrl,
      headingFamily: request.body.headingFamily,
      bodyUrl: request.body.bodyUrl,
      bodyFamily: request.body.bodyFamily,
      labelUrl: request.body.labelUrl,
      labelFamily: request.body.labelFamily,
      uiUrl: request.body.uiUrl,
      uiFamily: request.body.uiFamily
    });
    redirectWithMessage(response, "/settings", { status: "站点设置已保存。" });
  } catch (error) {
    redirectWithMessage(response, "/settings", { error: error.message });
  }
});

app.get("/deploy", async (request, response, next) => {
  try {
    const { store, links } = await buildStoreContext();
    response.render("deploy", {
      pageTitle: `推送 - ${store.site.name}`,
      site: store.site,
      deploy: store.deploy,
      links,
      flash: buildFlash(request.query)
    });
  } catch (error) {
    next(error);
  }
});

app.post("/deploy/save-config", async (request, response) => {
  try {
    await saveDeploySettings({
      remoteUrl: request.body.remoteUrl,
      branch: request.body.branch,
      token: request.body.token
    });
    redirectWithMessage(response, "/deploy", { status: "Git 推送配置已保存。" });
  } catch (error) {
    redirectWithMessage(response, "/deploy", { error: error.message });
  }
});

app.post("/deploy/generate", async (request, response) => {
  try {
    const result = await generateStaticSite(app);
    await updateDeployState({
      lastGeneratedAt: new Date().toISOString(),
      lastPushStatus: "idle",
      lastPushMessage: `静态页面已生成，共 ${result.fileCount} 个文件。`
    });
    redirectWithMessage(response, "/deploy", { status: `静态页面已生成，共 ${result.fileCount} 个文件。` });
  } catch (error) {
    redirectWithMessage(response, "/deploy", { error: error.message });
  }
});

app.post("/deploy/push", async (request, response) => {
  try {
    const result = await pushToRemote();
    await updateDeployState({
      lastPushedAt: new Date().toISOString(),
      lastPushStatus: "success",
      lastPushMessage: result.message
    });
    redirectWithMessage(response, "/deploy", { status: result.message });
  } catch (error) {
    await updateDeployState({
      lastPushStatus: "error",
      lastPushMessage: error.message
    });
    redirectWithMessage(response, "/deploy", { error: error.message });
  }
});

app.use((error, request, response, next) => {
  console.error(error);
  response.status(500).send("服务器发生错误。");
});

const PORT = Number(process.env.PORT) || 3000;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(PORT, () => {
    console.log(`The Fake X running at http://localhost:${PORT}`);
  });
}

export { app };
