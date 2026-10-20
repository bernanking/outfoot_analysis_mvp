export function createEpoch(){
 let epoch=0;
 return {next:()=>++epoch,current:(value:number)=>value===epoch};
}
