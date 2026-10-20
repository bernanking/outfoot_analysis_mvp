import {afterEach,expect,it,vi} from 'vitest';
import {requestMediaUpload} from './media';
import {syntheticMediaAsset,syntheticUploadBody} from '../components/media/mediaTest';
const request=vi.hoisted(()=>vi.fn());
vi.mock('./http',async original=>({...await original<typeof import('./http')>(),requestData:request}));
afterEach(()=>{vi.unstubAllEnvs();request.mockReset();});
it('Node reservation cannot silently select a legacy direct upload transport',async()=>{
 vi.stubEnv('VITE_PLATFORM','node');request.mockResolvedValue({asset:syntheticMediaAsset({status:'PENDING'}),uploadUrl:'https://legacy.invalid/upload',expiresAt:'2026-10-17T00:00:00Z'});
 await expect(requestMediaUpload({kind:'staff',consultationId:'00000000-0000-4000-8000-000000000001'},syntheticUploadBody())).rejects.toMatchObject({code:'INVALID_RESPONSE'});
});
