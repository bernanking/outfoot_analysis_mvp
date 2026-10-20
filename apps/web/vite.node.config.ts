import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
// Node build has a closed public configuration. Existing .env and process VITE_ values
// are not inputs; Supabase builds continue to use vite.config.ts unchanged.
export default defineConfig({
 envDir:false,envPrefix:[],publicDir:false,
 define:{'import.meta.env.VITE_PLATFORM':JSON.stringify('node'),'import.meta.env.VITE_API_BASE_URL':JSON.stringify('/api/v1')},
 plugins:[vue(),{name:'outfoot-node-build-marker',generateBundle(){this.emitFile({type:'asset',fileName:'outfoot-build.json',source:JSON.stringify({platform:'node',version:1})});}}],
 build:{outDir:'dist/node',emptyOutDir:true,sourcemap:false},
});
