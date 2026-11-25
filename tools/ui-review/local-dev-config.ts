import type { UserConfig } from "vite";

function port(value: string | undefined): number {
  if (!value || !/^\d{4,5}$/.test(value) || Number(value) < 1024 || Number(value) > 65535) {
    throw Error("UI23_DEV_PORT");
  }
  return Number(value);
}

export function createNodeDevConfig(web: string | undefined, api: string | undefined): UserConfig {
  const webPort = port(web);
  const apiPort = port(api);
  if (webPort === apiPort) throw Error("UI23_DEV_PORT");

  return {
    envDir: false,
    envPrefix: [],
    define: { "import.meta.env.VITE_SYNTHETIC_ENVIRONMENT": JSON.stringify("true") },
    server: {
      host: "127.0.0.1",
      port: webPort,
      strictPort: true,
      proxy: {
        "^/api(?:/|$)": { target: `http://127.0.0.1:${apiPort}`, changeOrigin: false, xfwd: false },
      },
    },
  };
}

export function nodeSourceEnvironment(env: NodeJS.ProcessEnv, apiPort: number): NodeJS.ProcessEnv {
  const api = { ...env, PORT: String(apiPort) };
  delete (api as NodeJS.ProcessEnv).OUTFOOT_WEB_ROOT;
  return api;
}
