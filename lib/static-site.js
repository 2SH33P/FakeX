import { promises as fs } from "node:fs";
import path from "node:path";
import { getPosts, getStore, getTrendingPosts, ROOT_DIR } from "./content-store.js";
import { createLinker, enrichComments, enrichPost, renderMarkdown } from "./view-helpers.js";

async function renderToFile(app, view, locals, filePath) {
  const html = await new Promise((resolve, reject) => {
    app.render(view, locals, (error, rendered) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(rendered);
    });
  });

  await fs.writeFile(filePath, html, "utf8");
}

export async function generateStaticSite(app) {
  const store = await getStore();
  const posts = await getPosts();
  const usersById = new Map(store.users.map((user) => [user.id, user]));
  const linker = createLinker("static");
  const distDir = path.join(ROOT_DIR, "dist");

  await fs.rm(distDir, { recursive: true, force: true });
  await fs.mkdir(distDir, { recursive: true });
  await fs.copyFile(path.join(ROOT_DIR, "public", "site.css"), path.join(distDir, "site.css"));

  const enrichedPosts = posts.map((post) => ({
    ...enrichPost(post, usersById),
    comments: enrichComments(post.comments || [], usersById)
  }));

  await renderToFile(
    app,
    "home",
    {
      pageTitle: `${store.site.name} | 首页`,
      site: store.site,
      currentUser: usersById.get(store.site.defaultComposerUserId),
      posts: enrichedPosts,
      featuredArticle: enrichedPosts.find((post) => post.type === "article") ?? null,
      trendingPosts: (await getTrendingPosts(3)).map((post) => enrichPost(post, usersById)),
      flash: { status: "", error: "" },
      q: "",
      searchSummary: "",
      links: linker,
      isStatic: true,
      relativeTime: app.locals.relativeTime,
      compactNumber: app.locals.compactNumber,
      displayHandle: app.locals.displayHandle
    },
    path.join(distDir, "index.html")
  );

  await renderToFile(
    app,
    "about",
    {
      pageTitle: `${store.site.name} | 关于`,
      site: store.site,
      aboutHtml: renderMarkdown(store.site.aboutMarkdown),
      featuredUsers: store.users.slice(0, 4),
      links: linker,
      isStatic: true,
      displayHandle: app.locals.displayHandle
    },
    path.join(distDir, "about.html")
  );

  for (const user of store.users) {
    await renderToFile(
      app,
      "user-profile",
      {
        pageTitle: `${user.name} | ${store.site.name}`,
        site: store.site,
        user,
        posts: enrichedPosts.filter((post) => post.authorId === user.id),
        links: linker,
        isStatic: true,
        relativeTime: app.locals.relativeTime,
        displayHandle: app.locals.displayHandle
      },
      path.join(distDir, `user-${user.id}.html`)
    );
  }

  for (const post of posts) {
    if (post.type === "tweet") {
      const enriched = enrichPost(post, usersById);
      await renderToFile(
        app,
        "tweet-detail",
        {
          pageTitle: `${store.site.name} - 短推文详情`,
          site: store.site,
          post: {
            ...enriched,
            comments: enrichComments(post.comments || [], usersById)
          },
          relatedTweets: posts
            .filter((item) => item.type === "tweet" && item.id !== post.id)
            .slice(0, 2)
            .map((item) => enrichPost(item, usersById)),
          links: linker,
          isStatic: true,
          relativeTime: app.locals.relativeTime
        },
        path.join(distDir, `tweet-${post.id}.html`)
      );
      continue;
    }

    await renderToFile(
      app,
      "article-detail",
      {
        pageTitle: `${store.site.name} - 长文章详情`,
        site: store.site,
        post: {
          ...enrichPost(post, usersById),
          comments: enrichComments(post.comments || [], usersById)
        },
        links: linker,
        isStatic: true,
        relativeTime: app.locals.relativeTime
      },
      path.join(distDir, `article-${post.id}.html`)
    );
  }

  return {
    distDir,
    fileCount: posts.length + store.users.length + 2
  };
}
