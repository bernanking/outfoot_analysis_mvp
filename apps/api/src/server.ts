import { isSafeRequestPath } from "./static.ts";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { getRequestListener, RequestError } from "@hono/node-server";
import { apiRoutes, mediaTransferRoutes, createApiHandler, type ApiDeps, type ApiLogEntry, type EnvReader } from "@outfoot/api-core";
import { runtimeChecksSchema, type ApiErrorResponse } from "@outfoot/contracts";

type Handler = (request: Request) => Promise<Response>;
export type NodeLog = (entry: Record<string, unknown>) => void;
export const writeLog: NodeLog = (entry) => { process.stdout.write(`${JSON.stringify(entry)}\n`); };

/** 값/URL/헤더/본문/예외 원문을 로깅하지 않습니다. 임의 HTTP 메서드도 원문을 보존하지 않습니다. */
function logRequest(log: NodeLog, entry: ApiLogEntry) {
  const { level, requestId, route, status, code } = entry;
  const method = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].includes(entry.method) ? entry.method : "OTHER";
  // 단계 요약의 고정 분류만 허용합니다. 다른 경로나 임의 detail 원문은 계속 버립니다.
  const safeDetail = route === "workspace.steps" && (
    status === 503 && code === "CONFIG_INVALID" && entry.detail === "workspace:steps_unconfigured" ||
    status === 503 && code === "INTERNAL_ERROR" && entry.detail === "workspace:steps_unavailable" ||
    status === 200 && code === undefined && entry.detail === "workspace:steps_partial"
  );
  log({ event: "request", level, requestId, method, route, status, ...(code ? { code } : {}), ...(safeDetail ? { detail: entry.detail } : {}) });
}

export type NodeServices = Pick<ApiDeps, "mediaService" | "publicQuestionnaireService" | "accountAdmin" | "staffAuthenticator" | "checkHealth" | "patientService" | "consultationService" | "visitService" | "footprintJobService" | "aiJobService" | "finalReportService" | "adminRecordsService">;
export function createNodeHandler(readEnv: EnvReader, log: NodeLog, services: NodeServices = {}): Handler {
  // Production services are supplied by composition; internal Worker routes remain disconnected.
  const baseRoutes = [{name:"liveness",method:"GET",path:"/live",access:"public" as const,handle:async()=>({status:200,body:{data:{alive:true,runtime:"node"}}})}, ...apiRoutes, ...(services.mediaService ? mediaTransferRoutes : [])];
  const routes = services.checkHealth ? [...baseRoutes, {
    name: "readiness", method: "GET", path: "/ready", access: "public" as const,
    handle: async () => {
      const data = runtimeChecksSchema.parse(await services.checkHealth!());
      return { status: data.businessReady ? 200 : 503, body: { data } };
    },
  }] : baseRoutes;
  const handle=createApiHandler({ ...services, routes, runtime: "node", readEnv, newRequestId: randomUUID, log: (entry) => logRequest(log, entry) });
  let receiving=0;
  return async request=>{
    const ingress=/^\/api\/v1\/(consultations\/[0-9a-f-]{36}|public\/questionnaire)\/media\/transfer$/.test(new URL(request.url).pathname);
    if(!ingress)return handle(request);
    if(receiving>=2){const requestId=randomUUID();return new Response(JSON.stringify({error:{code:"INTERNAL_ERROR",requestId,message:"파일 전송 중입니다. 잠시 후 재확인해 주세요."}}),{status:503,headers:{"content-type":"application/json","cache-control":"no-store"}});}
    receiving++;try{return await handle(request);}finally{receiving--;}
  };
}

export function readPort(value: string | undefined): number {
  if (value === undefined) return 5181;
  if (!/^(0|[1-9]\d{0,4})$/.test(value) || Number(value) > 65535) throw new Error("PORT_INVALID");
  return Number(value); // 0은 로컬 검사에서 OS가 빈 포트를 배정하도록 합니다.
}

export function readBindHost(value: string | undefined): "127.0.0.1" | "0.0.0.0" {
  if(value === undefined || value === "127.0.0.1") return "127.0.0.1";
  if(value === "0.0.0.0") return value;
  throw Error("BIND_HOST_INVALID");
}

function adapterError(error: unknown, log: NodeLog): Response {
  const requestId = randomUUID();
  const invalid = error instanceof RequestError;
  const status = invalid ? 400 : 500;
  const code = invalid ? "VALIDATION_ERROR" : "INTERNAL_ERROR";
  const body: ApiErrorResponse = { error: { code, requestId, message: invalid ? "입력값을 확인해 주세요." : "일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요." } };
  log({ event: "adapter_error", level: "error", requestId, status, code });
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-request-id": requestId } });
}

/** HTTP 변환과 수명만 담당합니다. 라우팅·업무 규칙·인증 우회는 넣지 않습니다. */
export async function startNodeServer({ handler, port, log, host = "127.0.0.1" }: { handler: Handler; port: number; log: NodeLog; host?: "127.0.0.1" | "0.0.0.0" }) {
  const listener = getRequestListener(handler, {
    overrideGlobalObjects: false,
    autoCleanupIncoming: true,
    errorHandler: (error) => adapterError(error, log),
  });
  const server = createServer({ requestTimeout: 30_000, headersTimeout: 10_000, keepAliveTimeout: 5_000 }, (request, response) => {
    if (!isSafeRequestPath(request.url ?? "")) {
      const requestId = randomUUID();
      response.writeHead(400, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-request-id": requestId });
      response.end(JSON.stringify({ error: { code: "VALIDATION_ERROR", message: "입력값을 확인해 주세요.", requestId } }));
      return;
    }
    return listener(request, response);
  });
  // HTTP 파서 단계의 오류에도 rawPacket·오류 원문은 기록하지 않습니다.
  server.on("clientError", (_error, socket) => {
    if (!socket.writable) { socket.destroy(); return; }
    const requestId = randomUUID();
    const body: ApiErrorResponse = { error: { code: "VALIDATION_ERROR", message: "입력값을 확인해 주세요.", requestId } };
    const json = JSON.stringify(body);
    log({ event: "http_parse_error", level: "info", requestId, status: 400, code: "VALIDATION_ERROR" });
    socket.end(`HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Request-Id: ${requestId}\r\nContent-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`);
  });
  // WebSocket/CONNECT는 M01 범위가 아닙니다. HTTP 종료 이후 남는 업그레이드 소켓을 만들지 않습니다.
  server.on("upgrade", (_request, socket) => socket.destroy());
  server.on("connect", (_request, socket) => socket.destroy());
  await new Promise<void>((resolve, reject) => {
    const failed = (error: Error) => { server.off("listening", ready); reject(error); };
    const ready = () => { server.off("error", failed); resolve(); };
    server.once("error", failed);
    server.once("listening", ready);
    server.listen(port, readBindHost(host));
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("LISTEN_FAILED");
  let closing: Promise<void> | undefined;
  const close = (): Promise<void> => {
    closing ??= new Promise<void>((resolve, reject) => {
      const force = setTimeout(() => server.closeAllConnections(), 5_000);
      force.unref();
      server.close((error) => { clearTimeout(force); if (error) reject(error); else resolve(); });
      server.closeIdleConnections();
    });
    return closing;
  };
  return { host: address.address, port: address.port, url: `http://127.0.0.1:${address.port}`, close };
}
