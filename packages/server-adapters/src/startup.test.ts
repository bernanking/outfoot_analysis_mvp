import {it,expect} from 'vitest';
import {startupFailureCode} from './startup.ts';
it('only allowlisted phase codes are public; messages, arbitrary codes and nested causes stay private',()=>{
 for(const code of ['RUNTIME_INPUT_INVALID','PRODUCTION_CONFIG_INVALID','DATABASE_NOT_READY','AUTH_NOT_READY','STORAGE_NOT_READY','BUSINESS_NOT_READY','INGRESS_CONFIG_INVALID','WEB_ROOT_INVALID'])expect(startupFailureCode(Error(code,{cause:Error('SECRET_CANARY')}))).toBe(code);
 for(const error of [Error('SECRET_CANARY'),{code:'SECRET_CANARY'},Error('unknown',{cause:Error('DATABASE_NOT_READY')})])expect(startupFailureCode(error)).toBe('START_FAILED');
 expect(startupFailureCode(Object.assign(Error('SECRET_CANARY'),{code:'EADDRINUSE'}))).toBe('PORT_IN_USE');
});
