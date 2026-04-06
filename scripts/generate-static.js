import { app } from "../server.js";
import { generateStaticSite } from "../lib/static-site.js";
import { updateDeployState } from "../lib/content-store.js";

const result = await generateStaticSite(app);
await updateDeployState({
  lastGeneratedAt: new Date().toISOString(),
  lastPushStatus: "idle",
  lastPushMessage: `静态页面已生成，共 ${result.fileCount} 个文件。`
});

console.log(`Static site generated at ${result.distDir}`);
