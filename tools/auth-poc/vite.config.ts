import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
export default defineConfig({root:fileURLToPath(new URL('./ui',import.meta.url)),base:'/poc/',envDir:false,build:{outDir:'../dist',emptyOutDir:true,sourcemap:false}});
