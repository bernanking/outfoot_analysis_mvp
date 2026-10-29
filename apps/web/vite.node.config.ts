import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
// Node build has a closed public configuration. Existing .env and process VITE_ values
// are not inputs; Supabase builds continue to use vite.config.ts unchanged.
export default defineConfig({
 envDir:false,envPrefix:[],publicDir:false,
 // 검수 환경 띠는 빌드 시 명시 입력 하나만 받습니다(공개 표시용 불리언, 비밀 아님). 운영 이미지는 false.
 define:{'import.meta.env.VITE_PLATFORM':JSON.stringify('node'),'import.meta.env.VITE_API_BASE_URL':JSON.stringify('/api/v1'),'import.meta.env.VITE_SYNTHETIC_ENVIRONMENT':JSON.stringify(process.env.OUTFOOT_SYNTHETIC_ENVIRONMENT==='true'?'true':'false')},
 plugins:[vue(),{name:'outfoot-node-build-marker',generateBundle(){this.emitFile({type:'asset',fileName:'outfoot-build.json',source:JSON.stringify({platform:'node',version:1})});}}],
 build:{outDir:'dist/node',emptyOutDir:true,sourcemap:false},
});
