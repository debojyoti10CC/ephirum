import type { AppwriteEnvConfig, RuntimeDependencies, WorkerPayload } from "./types.ts";

type Scheduler = (payload: WorkerPayload, when: number) => Promise<void>;
type ScheduledDependencies = RuntimeDependencies & { scheduledExecution?: Scheduler };

/** One-off asynchronous executions work without paid cron schedules. */
export function withScheduledExecutions(deps: RuntimeDependencies, env: AppwriteEnvConfig, apiKey: string): RuntimeDependencies {
  const scheduledExecution: Scheduler = async (payload, when) => {
    const response = await fetch(`${env.appwriteEndpoint}/functions/${encodeURIComponent(env.workerFunctionId)}/executions`, {
      method: "POST", signal: AbortSignal.timeout(15_000),
      headers: { "X-Appwrite-Project": env.appwriteProjectId, "X-Appwrite-Key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ body: JSON.stringify(payload), async: true, path: "/run", method: "POST", scheduledAt: new Date(Math.max(Date.now() + 5_000, when)).toISOString() }),
    });
    if (!response.ok) throw new Error(`Scheduled worker execution failed (${response.status})`);
  };
  return Object.assign(deps, { scheduledExecution });
}

export async function scheduleMaintenance(deps: RuntimeDependencies, when: number, roomId?: string): Promise<void> {
  const schedule = (deps as ScheduledDependencies).scheduledExecution;
  if (schedule) await schedule({ action: "retry_settlements", ...(roomId ? { roomId } : {}) }, when);
}
