import {prepareStorage} from './storage-local.ts';
try{console.log(JSON.stringify(await prepareStorage()));}
catch{console.error('MEDIA_LOCAL_PREPARE_FAILED');process.exitCode=1;}
