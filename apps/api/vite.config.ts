import { defineConfig } from "vite";
import {checkRequiredMigrations} from '../../scripts/check-required-migrations.ts';
checkRequiredMigrations();

// Vite를 Node ESM 빌더로만 재사용합니다. 정적 웹 제공·Vue SSR·환경값 치환은 하지 않습니다.
export default defineConfig({
  envDir: false,
  publicDir: false,
  ssr: { noExternal: ["@outfoot/api-core", "@outfoot/server-adapters", "postgres", "@outfoot/contracts", "@outfoot/questionnaire-definitions"] },
  build: {
    ssr: "src/index.ts",
    outDir: process.env.OUTFOOT_API_BUILD_DIR ?? "dist",
    target: "node22",
    minify: false,
    sourcemap: false,
  },
});
