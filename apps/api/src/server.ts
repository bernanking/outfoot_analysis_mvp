import { isSafeRequestPath } from "./static.ts";
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { inspectIngress, isNodeLegacyPath, normalizeIngressRequest, validateIngressPolicy, type IngressPolicy } from "./ingress.ts";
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

export type NodeServices = Pick<ApiDeps, "mediaService" | "publicQuestionnaireService" | "accountAdmin" | "staffAuthenticator" | "checkHealth" | "patientService" | "consultationService" | "visitService" | "footprintJobService" | "aiJobService" | "careAnalysisService" | "finalReportService" | "adminRecordsService">;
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
export async function startNodeServer({ handler, port, log, host = "127.0.0.1", ingress }: { handler: Handler; port: number; log: NodeLog; host?: "127.0.0.1" | "0.0.0.0"; ingress?: IngressPolicy }) {
  const policy = ingress === undefined ? undefined : validateIngressPolicy(ingress);
  const normalized = new WeakMap<object, string>();
  const denied = new WeakSet<object>();
  const listener = getRequestListener((request, { incoming }) => {
    const url = normalized.get(incoming);
    normalized.delete(incoming);
    return handler(url === undefined ? request : normalizeIngressRequest(request, url));
  }, {
    overrideGlobalObjects: false,
    autoCleanupIncoming: true,
    errorHandler: (error) => adapterError(error, log),
  });
  const reject = (request: IncomingMessage, response: ServerResponse, status: 400 | 403 | 404 | 405, code: ApiErrorResponse["error"]["code"]) => {
    denied.add(request.socket);
    request.pause();
    response.shouldKeepAlive = false;
    const requestId = randomUUID();
    const body: ApiErrorResponse = { error: { code, requestId, message: "요청을 확인해 주세요." } };
    log({ event: "ingress_rejected", level: "info", requestId, status, code });
    const timer = setTimeout(() => request.socket.destroy(), 1000); timer.unref();
    request.socket.once("close", () => clearTimeout(timer));
    response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "x-request-id": requestId, connection: "close" });
    response.end(JSON.stringify(body), () => request.socket.destroy());
  };
  const dispatch = (request: IncomingMessage, response: ServerResponse, expectContinue = false) => {
    if (denied.has(request.socket)) { request.socket.destroy(); return; }
    const target = request.url ?? "";
    if (policy) {
      const decision = inspectIngress(request.method ?? "", target, request.rawHeaders, policy);
      if (!decision.allowed) { reject(request, response, decision.status, decision.code); return; }
      if (decision.url !== undefined) normalized.set(request, decision.url);
    } else {
      if (!isSafeRequestPath(target)) { reject(request, response, 400, "VALIDATION_ERROR"); return; }
      if (isNodeLegacyPath(target)) { reject(request, response, 404, "NOT_FOUND"); return; }
    }
    if (expectContinue) response.writeContinue();
    return listener(request, response);
  };
  const server = createServer({ requestTimeout: 30_000, headersTimeout: 10_000, keepAliveTimeout: 5_000 }, (request, response) => dispatch(request, response));
  server.on("checkContinue", (request, response) => { void dispatch(request, response, true); });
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
