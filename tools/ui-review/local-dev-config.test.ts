import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNodeDevConfig,nodeSourceEnvironment} from './local-dev-config.ts';

test('development serves only loopback and proxies the API without changing Host or forwarding headers', () => {
 const config=createNodeDevConfig('50852','51347');
 assert.equal(config.server?.host,'127.0.0.1');
 assert.equal(config.server?.port,50852);
 assert.equal(config.server?.strictPort,true);
 assert.equal(config.envDir,false);
 assert.deepEqual(config.envPrefix,[]);
 assert.deepEqual(config.server?.proxy,{
  '^/api(?:/|$)':{target:'http://127.0.0.1:51347',changeOrigin:false,xfwd:false},
 });
});

test('invalid, identical or non-loopback development inputs are rejected', () => {
 for(const [web,api] of [['0','5000'],['5000','5000'],['5000','65536'],['5000','https://outside.test'],[' 5000','6000']]){
  assert.throws(()=>createNodeDevConfig(web,api),{message:'UI23_DEV_PORT'});
 }
});

test('the Node source child shares the review origin but does not serve built web files', () => {
 assert.deepEqual(nodeSourceEnvironment({
  APP_ENV:'local',PORT:'50852',OUTFOOT_WEB_ROOT:'/synthetic/dist',
  ALLOWED_ORIGINS:'http://127.0.0.1:50852',
 },51347),{
  APP_ENV:'local',PORT:'51347',ALLOWED_ORIGINS:'http://127.0.0.1:50852',
 });
});
