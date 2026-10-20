import {expect,it} from 'vitest';
import {footprintInputSnapshotSchema} from './footprints.ts';
import {mediaTransferRequestSchema} from './media.ts';
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const snapshot=(version='footprint-input-v1',object:unknown={provider:'SUPABASE_STORAGE',bucket:'outfoot-media',objectPath:`${id(1)}/${id(2)}/${id(3)}/${id(4)}`})=>({
 schemaVersion:version,dataOrigin:'SYNTHETIC',organizationId:id(1),consultationId:id(2),consultationVersion:1,submission:null,visit:null,
 feet:{LEFT:{state:'FILE',slotRevision:0,reason:null,media:{id:id(3),status:'READY',mediaType:'FOOTPRINT',laterality:'LEFT',version:2,object,checksum:'a'.repeat(64),mimeType:'image/png',sizeBytes:90,width:2,height:3,assessment:{version:0,quality:'NEEDS_REVIEW',reason:null}}},RIGHT:{state:'NOT_PROVIDED',slotRevision:0,reason:null,media:null}}});
it('v1을 기본 필드 추가 없이 보존하고 v2 논리 참조를 명시적으로 구분한다',()=>{
 const old=snapshot();expect(footprintInputSnapshotSchema.parse(old)).toEqual(old);
 const ref={provider:'S3',refVersion:'media-ref-v2',bucket:'outfoot-media-v2',objectPath:`${id(1)}/${id(2)}/${id(3)}/${id(4)}`};
 expect(footprintInputSnapshotSchema.safeParse(snapshot('footprint-input-v2',ref)).success).toBe(true);
 expect(footprintInputSnapshotSchema.safeParse(snapshot('footprint-input-v1',ref)).success).toBe(false);
 expect(footprintInputSnapshotSchema.safeParse(snapshot('footprint-input-v2',{...ref,bucket:'physical-bucket'})).success).toBe(false);
});
it('10MiB 경계의 긴 base64도 예외 없이 검사하고 같은 인코딩 길이의 초과 바이트를 거부한다',()=>{
 const allowed=btoa('\0'.repeat(10*1024*1024)),large=btoa('\0'.repeat(10*1024*1024+1));
 expect(mediaTransferRequestSchema.safeParse({mediaId:id(3),base64:allowed}).success).toBe(true);
 expect(mediaTransferRequestSchema.safeParse({mediaId:id(3),base64:large}).success).toBe(false);
});
it('전송은 파일 한 건의 base64만 받고 위치/검증 사실 주입과 비정규 base64를 거부한다',()=>{
 expect(mediaTransferRequestSchema.safeParse({mediaId:id(3),base64:'AQID'}).success).toBe(true);
 for(const v of [{mediaId:id(3),base64:'%%%%'},{mediaId:id(3),base64:'AQID',provider:'S3'},{mediaId:id(3),base64:'AQID',verified:true}])expect(mediaTransferRequestSchema.safeParse(v).success).toBe(false);
});
