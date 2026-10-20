/** Compose defaults to all services when no service is named. */
export function requestedApplications(args:string[]){
 if(!['start','up','restart'].includes(args[0]??''))return [];
 const all=['postgres','s3','api','worker','worker2'];
 const named=args.filter(a=>all.includes(a));
 return (named.length?named:all).filter(a=>['api','worker','worker2'].includes(a));
}
