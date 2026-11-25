/** Only fixed codes reach stdout. Never serialize an error or its cause chain. */
const codes=new Set(['RUNTIME_INPUT_INVALID','PRODUCTION_CONFIG_INVALID','DATABASE_NOT_READY','AUTH_NOT_READY','STORAGE_NOT_READY','BUSINESS_NOT_READY','INGRESS_CONFIG_INVALID','WEB_ROOT_INVALID','RESOURCE_CLOSE_FAILED','WORKER_CLOSE_FAILED','PRIVATE_RUNTIME_PRESERVED','WORKER_CONFIG_INVALID','WORKER_START_FAILED','PORT_INVALID','BIND_HOST_INVALID','PORT_IN_USE']);
export function startupFailureCode(error:unknown):string{
 if(error instanceof Error&&codes.has(error.message))return error.message;
 if(error!==null&&typeof error==='object'&&'code' in error&&error.code==='EADDRINUSE')return 'PORT_IN_USE';
 return 'START_FAILED';
}
