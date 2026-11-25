import {z} from 'zod';
import {validatePrivateBundle,type PrivateService} from './input.ts';

export interface PrivatePolicyConfig {
 bundleBytes: Uint8Array;
 manifestBytes: Uint8Array;
 service: PrivateService;
 /** Runtime-owned generation, never inferred from an observation. */
 generation: string;
}
export type PrivatePolicyDecision =
 | {decision:'POLICY_SATISFIED'}
 | {decision:'BLOCKED';code:'PRIVATE_START_BLOCKED'};
const generation=z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const state=z.enum(['PASSED','MISSING','FAILED','TIMEOUT','THREW','TARGET_MISMATCH','PENDING']);
const target=z.strictObject({host:z.string().max(253),port:z.number().int(),database:z.string(),
 identityToken:z.string(),systemId:z.string()});
const common={ingress:z.enum(['direct','fixed-https']),lifecycle:z.literal('starting'),generation,
 deploymentId:z.string(),target};
const observations=z.discriminatedUnion('service',[
 z.strictObject({...common,service:z.literal('api'),checks:z.strictObject({database:state,auth:state,storage:state,phoneKeys:state,services:state})}),
 z.strictObject({...common,service:z.literal('worker'),checks:z.strictObject({database:state})}),
]);

/**
 * Pure policy simulation, not an attestation or permission to start anything.
 * A later runtime must obtain fresh probes and bind them to its owned generation.
 */
export function evaluatePrivateStartPolicy(config: PrivatePolicyConfig, input: unknown): PrivatePolicyDecision {
 try {
  const expectedGeneration=generation.parse(config.generation);
  const bundle=validatePrivateBundle(config.bundleBytes,config.manifestBytes,config.service);
  const observation=observations.parse(input);
  if(observation.service!==bundle.service||observation.generation!==expectedGeneration||observation.deploymentId!==bundle.deploymentId)throw Error();
  for(const key of ['host','port','database','identityToken','systemId'] as const)if(observation.target[key]!==bundle.database[key])throw Error();
  if(Object.values(observation.checks).some(value=>value!=='PASSED'))throw Error();
  return {decision:'POLICY_SATISFIED'};
 }catch{return {decision:'BLOCKED',code:'PRIVATE_START_BLOCKED'};}
}
