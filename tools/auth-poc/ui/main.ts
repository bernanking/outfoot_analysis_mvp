import {createApp,h,ref,onMounted} from 'vue';
import {createAuthClient} from 'better-auth/vue';
import {usernameClient} from 'better-auth/client/plugins';
import {createEpoch} from './epoch.ts';
import './style.css';

const client=createAuthClient({baseURL:location.origin,basePath:'/poc/auth',plugins:[usernameClient()]});
createApp({setup(){
 const gate=createEpoch(),status=ref('확인 중'),principal=ref<{role:string;lastLogin:string}|null>(null),audit=ref<{kind:string;actorType:string;source:string}[]>([]),busy=ref(false),late=ref(0);
 const channel=new BroadcastChannel('outfoot-m03a-'+location.port);
 const clear=()=>{gate.next();principal.value=null;audit.value=[];busy.value=false;};
 channel.onmessage=()=>{clear();status.value='다른 탭에서 로그아웃됨';};
 async function load(slow=false){
  const version=gate.next();status.value=slow?'지연 조회 중':'조회 중';
  try{
   const response=await fetch(slow?'/poc/slow-me':'/poc/me',{cache:'no-store'}),body=await response.json();
   if(!gate.current(version)){late.value++;return;}
   if(!response.ok){principal.value=null;audit.value=[];status.value=response.status===401?'로그인 필요':'조회 불가';return;}
   principal.value=body;status.value='합성 세션 확인됨';
   const result=await fetch('/poc/audit',{cache:'no-store'});
   const data=await result.json();if(gate.current(version))audit.value=result.ok?data.events:[];
  }catch{if(gate.current(version)){principal.value=null;audit.value=[];status.value='조회 실패';}}
 }
 async function login(wrong=false){
  if(busy.value)return;const version=gate.next();busy.value=true;status.value='실제 후보 인증 중';
  try{
   // This isolated fixture's disposable credential is generated in memory,
   // never compiled into assets or reused by production.
   const response=await fetch('/poc/fixture-credential',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
   if(!response.ok)throw Error('UNAVAILABLE');
   const credential=await response.json();
   const result=await client.signIn.username({username:credential.username,password:credential.password+(wrong?'wrong':'')});
   if(!gate.current(version))return;
   if(result.error){status.value='인증 거부';return;}
   await load();
  }catch{if(gate.current(version))status.value='인증 결과 확인 불가';}finally{busy.value=false;}
 }
 async function logout(){
  clear();channel.postMessage('logout');status.value='로그아웃 중';
  const version=gate.next();try{const result=await client.signOut();if(gate.current(version))status.value=result.error?'로그아웃 결과 미확인':'로그아웃됨';}catch{if(gate.current(version))status.value='로그아웃 결과 미확인';}
 }
 onMounted(()=>void load());
 return ()=>h('main',[
  h('h1','M03A 합성 인증 실험'),h('p','별도 PostgreSQL · Better Auth 1.7.10 · production 업무와 미연결'),
  h('p','테스트 정책: DB 세션 · 성공 감사 원자 저장 · 확인된 비밀번호 불일치만 수집. 정책 채택 전 실험입니다.'),
  h('p',{role:'status'},status.value),
  h('nav',[
   h('button',{onClick:()=>login(),disabled:busy.value},'합성 계정 로그인'),
   h('button',{onClick:()=>login(true),disabled:busy.value},'잘못된 비밀번호 검사'),
   h('button',{onClick:()=>load()},'세션 새로 확인'),
   h('button',{onClick:()=>load(true)},'지연 조회 시작'),
   h('button',{onClick:logout},'로그아웃'),
  ]),
  h('p',principal.value?'현재 업무 역할: '+principal.value.role:'세션 자료 없음'),
  h('p',principal.value?'최근 성공 로그인: '+principal.value.lastLogin:'최근 로그인: 미확인'),
  h('p','폐기한 늦은 응답: '+late.value),
  h('h2','관리자 감사'),h('p','수집 범위: 성공 + 확인된 계정의 비밀번호 불일치. 미등록·선행 차단·속도 제한·네트워크 실패 제외.'),
  h('ul',audit.value.map(e=>h('li',e.kind+' · '+e.actorType+' · '+e.source))),
 ]);
}}).mount('#app');
