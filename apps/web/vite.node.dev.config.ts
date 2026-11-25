import { mergeConfig } from "vite";
import nodeConfig from "./vite.node.config.ts";
import { createNodeDevConfig } from "../../tools/ui-review/local-dev-config.ts";

export default mergeConfig(nodeConfig, createNodeDevConfig(
  process.env.OUTFOOT_DEV_WEB_PORT,
  process.env.OUTFOOT_DEV_API_PORT,
));
