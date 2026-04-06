import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { ROOT_DIR, readStore } from "./content-store.js";

function runGit(args, allowFailure = false) {
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, {
      cwd: ROOT_DIR,
      stdio: ["ignore", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", reject);
    child.on("close", (code) => {
      const result = {
        code,
        stdout: stdout.trim(),
        stderr: stderr.trim()
      };

      if (code === 0 || allowFailure) {
        resolve(result);
        return;
      }

      reject(new Error(result.stderr || result.stdout || `git ${args.join(" ")} failed`));
    });
  });
}

async function ensureRepository(branch) {
  if (!existsSync(path.join(ROOT_DIR, ".git"))) {
    const initialized = await runGit(["init", "-b", branch], true);
    if (initialized.code !== 0) {
      await runGit(["init"]);
      await runGit(["checkout", "-b", branch], true);
    }
  }
}

function buildAuthenticatedRemote(remoteUrl, token) {
  if (!token) {
    return remoteUrl;
  }

  try {
    const url = new URL(remoteUrl);
    if (!/^https?:$/.test(url.protocol)) {
      return remoteUrl;
    }

    if (url.hostname.includes("github.com")) {
      url.username = "x-access-token";
      url.password = token;
      return url.toString();
    }

    url.username = "oauth2";
    url.password = token;
    return url.toString();
  } catch {
    return remoteUrl;
  }
}

async function ensureRemote(remoteUrl) {
  const remotes = (await runGit(["remote"], true)).stdout.split(/\s+/).filter(Boolean);
  if (!remotes.includes("origin")) {
    await runGit(["remote", "add", "origin", remoteUrl]);
    return;
  }

  await runGit(["remote", "set-url", "origin", remoteUrl]);
}

export async function pushToRemote() {
  const store = await readStore();
  const remoteUrl = store.deploy.remoteUrl;
  const branch = store.deploy.branch || "main";
  const token = store.deploy.token || "";

  if (!remoteUrl) {
    throw new Error("请先在推送页填写远程仓库地址。");
  }

  await ensureRepository(branch);
  await ensureRemote(remoteUrl);

  const currentBranch = (await runGit(["branch", "--show-current"], true)).stdout;
  if (currentBranch !== branch) {
    await runGit(["checkout", "-B", branch], true);
  }

  await runGit(["add", "."]);

  const status = await runGit(["status", "--short"], true);
  if (status.stdout) {
    const commitMessage = `chore: update site ${new Date().toISOString()}`;
    const commit = await runGit(["commit", "-m", commitMessage], true);
    const output = `${commit.stdout}\n${commit.stderr}`;
    if (commit.code !== 0 && !/nothing to commit|no changes added/i.test(output)) {
      throw new Error(commit.stderr || commit.stdout || "Git 提交失败。");
    }
  }

  const pushTarget = buildAuthenticatedRemote(remoteUrl, token);
  await runGit(["push", "-u", pushTarget, `${branch}:${branch}`]);

  return {
    branch,
    remote: remoteUrl,
    message: `已推送到 ${remoteUrl} 的 ${branch} 分支。`
  };
}
