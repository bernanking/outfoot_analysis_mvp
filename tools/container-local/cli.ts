import {up,prepare,load,attest,compose,stop,recreateApps,status,waitServices} from './target.ts';
try{
 const action=process.argv[2];
 if(action==='up'){const s=await up();console.log(JSON.stringify({project:s.project,ports:s.ports,prepared:s.prepared}));}
 else if(action==='prepare'){const s=await load();await attest(s);await prepare(s);console.log('M06A_PREPARED');}
 else if(action==='start'){const s=await load();await attest(s);await waitServices(s);await compose(s,['start','api','worker','worker2']);console.log('M06A_STARTED');}
 else if(action==='recreate-apps'){const s=await load();await recreateApps(s);console.log('M06A_APPS_RECREATED');}
 else if(action==='stop'){const s=await load();await stop(s);console.log('M06A_STOPPED');}
 else if(action==='status'){console.log(JSON.stringify(await status(await load())));}
 else throw Error('M06A_COMMAND');
}catch(e){const m=(e as Error)?.message??'';console.error(/^M06A_[A-Z_]+$/.test(m)?m:'M06A_TOOL_FAILED');const c=(e as {code?:string})?.code;if(c&&/^[A-Z0-9_]+$/.test(c))console.error(c);console.error((e as Error)?.stack?.split('\n').filter(l=>l.includes('/tools/container-local/')).join('\n'));process.exitCode=1;}
