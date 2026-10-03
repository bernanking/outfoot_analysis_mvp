import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.ts"],
    setupFiles: ["src/test/setup.ts"],
    // vi.stubGlobal(fetch)·vi.stubEnv를 테스트마다 자동으로 되돌립니다.
    unstubGlobals: true,
    unstubEnvs: true,
  },
});
