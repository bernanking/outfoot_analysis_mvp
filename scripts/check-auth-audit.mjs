// Actual local Auth + Edge + DB. Credentials and raw payloads are never printed.
// Direct SQL: synthetic identities, event redelivery, isolated fault injection and cleanup only.
import postgres from 'postgres';
import {randomBytes,randomUUID} from 'node:crypto';
import {writeFileSync,unlinkSync} from 'node:fs';
import {readLocalSupabase,authAdmin,callJson} from './local-supabase.mjs';
import {cleanupAdminTemp} from './check-admin-accounts.mjs';
import {startLocalAuditAuth} from './local-auth-audit.mjs';
import {loginIdToAuthEmail} from '../packages/contracts/src/index.ts';
import {defaultAuthEmailDomain} from './setup-local-staff-auth.mjs';
const local=readLocalSupabase();if(!local.ok)throw new Error('LOCAL_STACK_REQUIRED');
const sql=postgres(local.dbUrl,{max:4,onnotice:()=>undefined,connection:{application_name:'outfoot-t16-auth-check',statement_timeout:15000}});
const temp={orgIds:[],authUserIds:[]},admin=authAdmin(local),checks=[],file='/private/tmp/outfoot-t16-auth-browser.json';
const hold=process.argv.includes('--browser-fixture');let runtime,rateRuntime,errorRuntime,authSql,fixtureWritten=false,hookFault=false;
const mark=(label,ok)=>{checks.push({label,ok});console.log(`${ok?'PASS':'FAIL'} ${label}`);if(!ok)throw new Error(label);};
const api=(path,token,method='POST',body={})=>callJson(`${local.apiUrl}/functions/v1/api/v1${path}`,{method,headers:token?{authorization:`Bearer ${token}`}:{},body:method==='GET'?undefined:body});
const data=r=>r.body?.data;
let fault=false;
try{
 runtime=await startLocalAuditAuth();console.log(`Actual isolated Auth: ${runtime.image}`);
 authSql=postgres(runtime.authDbUrl(local.dbUrl),{max:1,onnotice:()=>undefined});
 const login=(person,password=person.password,base=runtime.baseUrl)=>callJson(`${base}/token?grant_type=password`,{method:'POST',headers:{'X-Outfoot-Test-IP':'192.0.2.16'},body:{email:person.email,password}});
 const org=randomUUID(),other=randomUUID(),tag=`t16auth${randomBytes(4).toString('hex')}`;temp.orgIds.push(org,other);
 await sql`insert into public.organizations(id,name) values(${org}::uuid,'T16 Auth 합성 기관'),(${other}::uuid,'T16 Auth 합성 타기관')`;
 const staff=async(organization,suffix,role)=>{const id=randomUUID(),authId=randomUUID(),loginId=`${tag}.${suffix}`,email=loginIdToAuthEmail(loginId,defaultAuthEmailDomain),password=`A${randomBytes(14).toString('hex')}9`;
  const made=await admin.createUser({id:authId,email,password,email_confirm:true});if(!made.ok)throw new Error('SYNTHETIC_IDENTITY_FAILED');temp.authUserIds.push(authId);
  if(organization)await sql`insert into public.app_users(id,organization_id,auth_user_id,login_id,display_name,role,status) values(${id}::uuid,${organization}::uuid,${authId}::uuid,${loginId},${`T16 Auth 합성 ${suffix}`},${role},'ACTIVE')`;
  return{id,authId,loginId,email,password};};
 const manager=await staff(org,'admin','ADMIN'),owner=await staff(org,'staff','PRACTITIONER'),otherAdmin=await staff(other,'other','ADMIN'),unmapped=await staff(null,'unmapped','PRACTITIONER');
 for(const p of [manager,owner,otherAdmin]){const r=await login(p);mark('실제 훅 경유 성공 로그인',r.status===200&&!!r.body?.access_token);p.token=r.body.access_token;p.refresh=r.body.refresh_token;}
 const count=async authId=>(await sql`select count(*)::int n from public.auth_password_failures where auth_user_id=${authId}::uuid`)[0].n;
 const recent=async()=>data(await api('/admin/recent-logins',manager.token,'GET'))?.users.find(v=>v.id===owner.id)?.lastLoginAt;
 const last=await recent();mark('완료 login 감사만 최근 로그인으로 조회',typeof last==='string');
 const successCount=async()=>(await sql`select count(*)::int n from auth.audit_log_entries where payload->>'actor_id'=${owner.authId} and payload->>'action'='login'`)[0].n;
 const successes=await successCount();mark('성공 훅은 실패 기록을 만들지 않음',await count(owner.authId)===0);
 const bad=await login(owner,'IncorrectSyntheticPassword7');mark('실제 잘못된 비밀번호 거부',bad.status===400&&bad.body?.error_code==='invalid_credentials');
 mark('실패 요청 종료 뒤 별도 DB 연결에 영구 기록',await count(owner.authId)===1);
 const rows=await sql`select * from public.auth_password_failures where auth_user_id=${owner.authId}::uuid order by occurred_at`;
 mark('Auth 대상·기관과 발생/수집시각 저장',rows[0].target_user_id===owner.id&&rows[0].organization_id===org&&rows[0].collected_at>=rows[0].occurred_at);
 mark('새 감사에 비밀값·입력 아이디·IP 없음',!JSON.stringify(rows).includes(owner.email)&&!JSON.stringify(rows).includes(owner.password)&&!JSON.stringify(rows).includes('ip_address'));
 await login(owner,'AnotherIncorrectPassword8');mark('같은 계정 별도 실패 시도 보존',await count(owner.authId)===2);
 const event={user_id:owner.authId,valid:false,metadata:{uuid:rows[0].id,time:rows[0].occurred_at.toISOString(),name:'password-verification'}};
 // Postgres stores microseconds; preserve its exact timestamp for replay.
 event.metadata.time=(await sql`select to_char(occurred_at,'YYYY-MM-DD"T"HH24:MI:SS.USOF') t from public.auth_password_failures where id=${rows[0].id}::uuid`)[0].t;
 await authSql`select public.hook_password_verification_attempt(${authSql.json(event)})`;
 mark('실제 사건 UUID 재전달은 중복 없음(재전달 주입)',await count(owner.authId)===2);
 try{await authSql`select public.hook_password_verification_attempt(${authSql.json({...event,user_id:otherAdmin.authId})})`;mark('사건 UUID 내용 충돌 거부',false);}catch(e){mark('사건 UUID 내용 충돌 거부',e.code==='23505');}
 mark('실패는 성공 감사·최근 로그인 변경 안 함',await recent()===last&&await successCount()===successes);
 const refresh=await callJson(`${runtime.baseUrl}/token?grant_type=refresh_token`,{method:'POST',body:{refresh_token:owner.refresh}});
 mark('실제 갱신은 로그인/실패 감사 추가 안 함',refresh.status===200&&await recent()===last&&await successCount()===successes&&await count(owner.authId)===2);
 await api('/me',owner.token,'GET');mark('/me는 최근 로그인 갱신 안 함',await recent()===last);
 const failed=()=>api('/admin/records/audit/search',manager.token,'POST',{action:'LOGIN_FAILED'});
 const view=data(await failed());mark('실제 Edge 관리자 실패 조회',view?.records.length===2&&view.records.every(r=>r.entityId===owner.id&&r.actorType==='UNVERIFIED'&&r.actorId===null&&r.actorName===null&&r.source==='AUTH_HOOK'&&r.result==='FAILED'));
 mark('제한 범위·수집 상태 구분',view.authenticationCoverage==='PASSWORD_FAILURES'&&view.passwordFailureCollection.runtimeStatus==='UNVERIFIED'&&!!view.passwordFailureCollection.lastCollectedAt);
 mark('조회 DTO에서 원시 metadata·Auth ID 제외',!JSON.stringify(view).includes('"metadata"')&&!JSON.stringify(view).includes(owner.authId)&&!JSON.stringify(view).includes(owner.email));
 mark('타기관 감사 격리',data(await api('/admin/records/audit/search',otherAdmin.token,'POST',{action:'LOGIN_FAILED',entityId:owner.id})).records.length===0);
 mark('시술자 실패 감사 조회 차단',(await api('/admin/records/audit/search',owner.token)).status===403);
 mark('익명 실패 감사 조회 차단',(await api('/admin/records/audit/search',null)).status===401);
 await login(unmapped,'IncorrectSyntheticPassword7');mark('기관 미귀속 대상은 따로 보존',await count(unmapped.authId)===1&&(await sql`select organization_id,target_user_id from public.auth_password_failures where auth_user_id=${unmapped.authId}::uuid`)[0].organization_id===null);
 mark('기관 미귀속 사건 관리자 미노출',data(await failed()).records.length===2&&data(await api('/admin/records/audit/search',otherAdmin.token,'POST',{action:'LOGIN_FAILED'})).records.length===0);
 const total=async()=>(await sql`select count(*)::int n from public.auth_password_failures where auth_user_id=any(${temp.authUserIds}::uuid[])`)[0].n;
 const beforeUnknown=await total();const unknown=await login({...owner,email:`unknown-${tag}@example.invalid`});mark('미등록 계정은 수집 범위 밖',unknown.status===400&&await total()===beforeUnknown);
 await admin.updateUser(owner.authId,{ban_duration:'1h'});try{const banned=await login(owner,'IncorrectSyntheticPassword7');mark('Auth 선행 차단은 수집 범위 밖',banned.status===400&&banned.body?.error_code==='user_banned'&&await total()===beforeUnknown);}finally{await admin.updateUser(owner.authId,{ban_duration:'none'});}
 // Business account state does not establish who attempted authentication.
 await sql`update public.app_users set status='INACTIVE' where id=${manager.id}::uuid`;try{mark('비활성 관리자 조회 차단',(await failed()).status===403);}finally{await sql`update public.app_users set status='ACTIVE' where id=${manager.id}::uuid`;}
 await sql`update public.organizations set status='INACTIVE' where id=${org}::uuid`;try{mark('비활성 기관 조회 차단',(await failed()).status===403);}finally{await sql`update public.organizations set status='ACTIVE' where id=${org}::uuid`;}
 await sql`update public.app_users set role='PRACTITIONER' where id=${manager.id}::uuid`;try{mark('같은 토큰 역할 강등은 관리자 조회만 차단',(await failed()).status===403&&(await api('/me',manager.token,'GET')).status===200);}finally{await sql`update public.app_users set role='ADMIN' where id=${manager.id}::uuid`;}
 // Test-only trigger acts solely on this run's auth ID; production hook is unchanged.
 await sql.unsafe(`create function public.t16_auth_test_fault() returns trigger language plpgsql as $$begin if new.auth_user_id='${owner.authId}'::uuid then raise exception 'synthetic audit storage error'; end if; return new; end$$`);
 await sql`create trigger t16_auth_test_fault before insert on public.auth_password_failures for each row execute function public.t16_auth_test_fault()`;fault=true;
 try{const r=await login(owner,'IncorrectSyntheticPassword7');mark('훅 저장 오류는 인증 요청 실패·감사 미생성',r.status>=500&&await count(owner.authId)===2);
  await sql.unsafe(`create or replace function public.t16_auth_test_fault() returns trigger language plpgsql as $$begin if new.auth_user_id='${owner.authId}'::uuid then perform pg_sleep(4); end if; return new; end$$`);
  const started=Date.now(),timeout=await login(owner,'IncorrectSyntheticPassword7');mark('실제 훅 제한시간 실패·롤백',timeout.status>=500&&Date.now()-started<4000&&await count(owner.authId)===2);
 }finally{await sql`drop trigger t16_auth_test_fault on public.auth_password_failures`;await sql`drop function public.t16_auth_test_fault()`;fault=false;}
 const retry=await login(owner,'IncorrectSyntheticPassword7');mark('장애 해소 뒤 새 요청은 별도 사건',retry.status===400&&await count(owner.authId)===3);
 // Small isolated limiter proves exclusion without exhausting the user's real Auth quota.
 rateRuntime=await startLocalAuditAuth({rateLimit:1});let limited=false;
 // v2.197.0 has a fixed burst of 30. Consume with empty, invalid requests,
 // not repeated password attempts; no existing account or live limiter is touched.
 for(let n=0;n<31;n++){const r=await callJson(`${rateRuntime.baseUrl}/token?grant_type=password`,{method:'POST',headers:{'X-Outfoot-Test-IP':'192.0.2.16'},body:{}});if(r.status===429){limited=true;break;}}
 const atLimit=await count(unmapped.authId);const limitedAgain=await login(unmapped,'IncorrectSyntheticPassword7',rateRuntime.baseUrl);
 mark('별도 Auth 속도 제한은 실패 사건을 만들지 않음',limited&&limitedAgain.status===429&&await count(unmapped.authId)===atLimit);
 await rateRuntime.stop();rateRuntime=null;
 await sql.unsafe(`create function public.t16_auth_test_hook(event jsonb) returns jsonb language plpgsql set search_path='' as $$begin if event->>'user_id'='${owner.authId}' then raise exception 'synthetic hook unavailable'; end if; return public.hook_password_verification_attempt(event); end$$`);hookFault=true;
 await sql`revoke all on function public.t16_auth_test_hook(jsonb) from public,anon,authenticated,service_role`;await sql`grant execute on function public.t16_auth_test_hook(jsonb) to supabase_auth_admin`;
 errorRuntime=await startLocalAuditAuth({faultHook:true});
 const failedSuccess=await login(owner,owner.password,errorRuntime.baseUrl);mark('정상 비밀번호도 훅 장애 시 로그인 완료되지 않음',failedSuccess.status>=500&&await successCount()===successes&&await count(owner.authId)===3);
 await sql.unsafe(`create or replace function public.t16_auth_test_hook(event jsonb) returns jsonb language plpgsql set search_path='' as $$begin if event->>'user_id'='${owner.authId}' then perform pg_sleep(4); end if; return public.hook_password_verification_attempt(event); end$$`);
 const timeoutSuccess=await login(owner,owner.password,errorRuntime.baseUrl);mark('정상 비밀번호의 훅 시간 초과도 로그인 완료 아님',timeoutSuccess.status>=500&&await successCount()===successes&&await count(owner.authId)===3);
 await errorRuntime.stop();errorRuntime=null;await sql`drop function public.t16_auth_test_hook(jsonb)`;hookFault=false;
 const recovered=await login(owner);mark('훅 장애 정리 후 정상 로그인',recovered.status===200&&await count(owner.authId)===3);
 if(hold){writeFileSync(file,JSON.stringify({loginId:manager.loginId,password:manager.password,managerId:manager.id,org,other,ownerId:owner.id}),{mode:0o600});fixtureWritten=true;console.log('브라우저 fixture 준비 완료. 확인 뒤 Enter로 자기 자료 정리·자동 종료.');await new Promise(resolve=>{process.stdin.once('data',resolve);process.stdin.resume();});process.stdin.pause();}
}catch(e){console.log(`검사 중단: ${checks.at(-1)?.ok===false?checks.at(-1).label:(e?.code??e?.message??'UNKNOWN')}`);process.exitCode=1;
}finally{
 if(errorRuntime)await errorRuntime.stop();if(hookFault)await sql`drop function if exists public.t16_auth_test_hook(jsonb)`;
 if(fault){await sql`drop trigger if exists t16_auth_test_fault on public.auth_password_failures`;await sql`drop function if exists public.t16_auth_test_fault()`;}
 const cleanup=await cleanupAdminTemp(temp,{sql,admin});console.log(`합성 자료 정리: ${cleanup.failures.length===0?'PASS':'FAIL'}`);if(cleanup.failures.length)process.exitCode=1;
 if(fixtureWritten)unlinkSync(file);
 if(authSql)await authSql.end();
 if(rateRuntime)await rateRuntime.stop();if(runtime)await runtime.stop();console.log('임시 Auth 제거·기존 Auth 설정/실행 보존: PASS');
 const left=(await sql`select count(*)::int n from public.auth_password_failures where auth_user_id=any(${temp.authUserIds}::uuid[])`)[0].n;console.log(`자기 실패 감사 잔여: ${left}`);if(left)process.exitCode=1;
 await sql.end();console.log(`Auth 감사 통합: ${checks.filter(v=>v.ok).length}/${checks.length}`);
}
