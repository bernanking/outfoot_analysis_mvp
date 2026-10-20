/** Existing M06A interface, unchanged fixed target and attestation. */
import {createContainerTarget} from './target-factory.ts';
export type {State,ContainerTarget} from './target-factory.ts';
export const sourceTarget=createContainerTarget('source');
export const {dir,nodeImage,pgImage,s3Image,buckets,sleep,command,docker,privateRead,save,load,validateContainer,attest,compose,connect,s3Client,up,prepare,stop,waitServices,status,recreateApps}=sourceTarget;
