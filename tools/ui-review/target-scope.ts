/** An accidental-bundle-reuse fence, not protection from the same UID/root. */
export function validateAdminAccessMarker(value:unknown,expected:{directory:string;token:string;project:string}):void{
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('UI23_TARGET_SCOPE');
 const m=value as Record<string,unknown>;
 if(Object.keys(m).sort().join(',')!=='directory,project,schema,token'||m.schema!=='OUTFOOT_ADMIN_ACCESS_FIXTURE_V1'||m.directory!==expected.directory||m.token!==expected.token||m.project!==expected.project)throw Error('UI23_TARGET_SCOPE');
}
