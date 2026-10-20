import { composeNodeApplication } from "./composition.ts";
import { readBindHost, readPort, startNodeServer, writeLog } from "./server.ts";

// 기존 Supabase/Web .env는 읽지 않고 이 프로세스에 전달된 설정만 사용합니다.
async function main() {
  const port = readPort(process.env.PORT);
  const host = readBindHost(process.env.OUTFOOT_BIND_HOST);
  const app = await composeNodeApplication((name) => process.env[name], writeLog);
  let server: Awaited<ReturnType<typeof startNodeServer>>;
  try { server = await startNodeServer({ port, host, handler: app.handler, log: writeLog }); }
  catch (error) { await app.close(); throw error; }
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    writeLog({ event: "stopping", runtime: "node" });
    void server.close().finally(() => app.close()).then(() => {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
      writeLog({ event: "stopped", runtime: "node" });
    }).catch(() => { writeLog({ event: "shutdown_failed", code: "SHUTDOWN_FAILED" }); process.exitCode = 1; });
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  writeLog({ event: "listening", runtime: "node", host: server.host, port: server.port, businessReady: false });
}

void main().catch((error: unknown) => {
  const code = error instanceof Error && ["PORT_INVALID","BIND_HOST_INVALID"].includes(error.message) ? error.message
    : error !== null && typeof error === "object" && "code" in error && error.code === "EADDRINUSE" ? "PORT_IN_USE" : "START_FAILED";
  writeLog({ event: "startup_failed", code });
  process.exitCode = 1;
});
