import { pushToRemote } from "../lib/git.js";
import { updateDeployState } from "../lib/content-store.js";

try {
  const result = await pushToRemote();
  await updateDeployState({
    lastPushedAt: new Date().toISOString(),
    lastPushStatus: "success",
    lastPushMessage: result.message
  });
  console.log(result.message);
} catch (error) {
  await updateDeployState({
    lastPushStatus: "error",
    lastPushMessage: error.message
  });
  console.error(error.message);
  process.exitCode = 1;
}
