import { sanitizeErrorMessage } from "../server/escrow.ts";
import {
  AppwriteHttpError,
  type AppwriteStore,
  type AtomicOperation,
  type AtomicTransactionOptions,
  type CollectionDocMap,
  type CollectionName,
  type QuerySpec,
  type WorkerDispatcher,
  type WorkerPayload,
} from "./types.ts";

export interface AppwriteRestClientOptions {
  readonly endpoint: string;
  readonly projectId: string;
  readonly apiKey: string;
  readonly databaseId: string;
  readonly fetchFn?: typeof fetch;
  readonly requestTimeoutMs?: number;
}

export interface AppwriteWorkerDispatcherOptions {
  readonly endpoint: string;
  readonly projectId: string;
  readonly apiKey: string;
  readonly workerFunctionId: string;
  readonly fetchFn?: typeof fetch;
  readonly requestTimeoutMs?: number;
}

export function serializeQuery(query: QuerySpec): string {
  const payload: Record<string, unknown> = { method: query.method };
  if (query.attribute !== undefined) payload.attribute = query.attribute;
  if (query.values !== undefined) payload.values = [...query.values];
  return JSON.stringify(payload);
}

export const Q = {
  equal: (attribute: string, value: string | number | boolean | readonly (string | number | boolean)[]): QuerySpec => ({
    method: "equal",
    attribute,
    values: Array.isArray(value) ? value : [value],
  }),
  notEqual: (attribute: string, value: string | number | boolean | readonly (string | number | boolean)[]): QuerySpec => ({
    method: "notEqual",
    attribute,
    values: Array.isArray(value) ? value : [value],
  }),
  lessThan: (attribute: string, value: number | string): QuerySpec => ({
    method: "lessThan",
    attribute,
    values: [value],
  }),
  lessThanEqual: (attribute: string, value: number | string): QuerySpec => ({
    method: "lessThanEqual",
    attribute,
    values: [value],
  }),
  greaterThan: (attribute: string, value: number | string): QuerySpec => ({
    method: "greaterThan",
    attribute,
    values: [value],
  }),
  greaterThanEqual: (attribute: string, value: number | string): QuerySpec => ({
    method: "greaterThanEqual",
    attribute,
    values: [value],
  }),
  orderAsc: (attribute: string): QuerySpec => ({
    method: "orderAsc",
    attribute,
  }),
  orderDesc: (attribute: string): QuerySpec => ({
    method: "orderDesc",
    attribute,
  }),
  limit: (value: number): QuerySpec => ({
    method: "limit",
    values: [value],
  }),
} as const;

async function appwriteFetch<T>(
  fetchFn: typeof fetch,
  url: string,
  init: {
    method: string;
    projectId: string;
    apiKey: string;
    body?: unknown;
    timeoutMs: number;
  },
): Promise<T> {
  const headers: Record<string, string> = {
    "X-Appwrite-Project": init.projectId,
    "X-Appwrite-Key": init.apiKey,
    Accept: "application/json",
  };
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }

  let response: Response;
  try {
    response = await fetchFn(url, {
      method: init.method,
      headers,
      body,
      signal: AbortSignal.timeout(init.timeoutMs),
    });
  } catch (err) {
    throw new AppwriteHttpError(503, `Appwrite transport error: ${sanitizeErrorMessage(err)}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let parsed: unknown = undefined;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
  }

  if (!response.ok) {
    const obj = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
    const msg = typeof obj?.message === "string" ? sanitizeErrorMessage(obj.message) : `Appwrite HTTP ${response.status}`;
    const type = typeof obj?.type === "string" ? obj.type : undefined;
    throw new AppwriteHttpError(response.status, msg, type);
  }

  return parsed as T;
}

export function createAppwriteRestStore(options: AppwriteRestClientOptions): AppwriteStore {
  const baseEndpoint = options.endpoint.replace(/\/$/, "");
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.requestTimeoutMs ?? 15_000;
  const dbId = encodeURIComponent(options.databaseId);

  const collectionUrl = (collection: CollectionName) =>
    `${baseEndpoint}/databases/${dbId}/collections/${encodeURIComponent(collection)}/documents`;

  const documentUrl = (collection: CollectionName, documentId: string) =>
    `${collectionUrl(collection)}/${encodeURIComponent(documentId)}`;

  const transactionsUrl = `${baseEndpoint}/databases/transactions`;
  const transactionUrl = (transactionId: string) =>
    `${transactionsUrl}/${encodeURIComponent(transactionId)}`;

  return {
    async createDocument<C extends CollectionName>(
      collection: C,
      documentId: string,
      data: Omit<CollectionDocMap[C], "$id" | "$createdAt" | "$updatedAt">,
    ): Promise<CollectionDocMap[C]> {
      return appwriteFetch<CollectionDocMap[C]>(fetchFn, collectionUrl(collection), {
        method: "POST",
        projectId: options.projectId,
        apiKey: options.apiKey,
        body: { documentId, data },
        timeoutMs,
      });
    },

    async getDocument<C extends CollectionName>(
      collection: C,
      documentId: string,
    ): Promise<CollectionDocMap[C] | null> {
      try {
        return await appwriteFetch<CollectionDocMap[C]>(fetchFn, documentUrl(collection, documentId), {
          method: "GET",
          projectId: options.projectId,
          apiKey: options.apiKey,
          timeoutMs,
        });
      } catch (err) {
        if (err instanceof AppwriteHttpError && err.status === 404) {
          return null;
        }
        throw err;
      }
    },

    async updateDocument<C extends CollectionName>(
      collection: C,
      documentId: string,
      data: Partial<Omit<CollectionDocMap[C], "$id" | "$createdAt" | "$updatedAt">>,
    ): Promise<CollectionDocMap[C]> {
      return appwriteFetch<CollectionDocMap[C]>(fetchFn, documentUrl(collection, documentId), {
        method: "PATCH",
        projectId: options.projectId,
        apiKey: options.apiKey,
        body: { data },
        timeoutMs,
      });
    },

    async upsertDocument<C extends CollectionName>(
      collection: C,
      documentId: string,
      data: Omit<CollectionDocMap[C], "$id" | "$createdAt" | "$updatedAt">,
    ): Promise<CollectionDocMap[C]> {
      try {
        return await this.updateDocument(collection, documentId, data);
      } catch (err) {
        if (!(err instanceof AppwriteHttpError && err.status === 404)) {
          throw err;
        }
      }
      try {
        return await this.createDocument(collection, documentId, data);
      } catch (err) {
        if (err instanceof AppwriteHttpError && err.status === 409) {
          return this.updateDocument(collection, documentId, data);
        }
        throw err;
      }
    },

    async deleteDocument(collection: CollectionName, documentId: string): Promise<boolean> {
      try {
        await appwriteFetch<void>(fetchFn, documentUrl(collection, documentId), {
          method: "DELETE",
          projectId: options.projectId,
          apiKey: options.apiKey,
          timeoutMs,
        });
        return true;
      } catch (err) {
        if (err instanceof AppwriteHttpError && err.status === 404) {
          return false;
        }
        throw err;
      }
    },

    async listDocuments<C extends CollectionName>(
      collection: C,
      queries: readonly QuerySpec[] = [],
    ): Promise<CollectionDocMap[C][]> {
      let url = collectionUrl(collection);
      if (queries.length > 0) {
        const params = queries.map((q) => `queries[]=${encodeURIComponent(serializeQuery(q))}`).join("&");
        url = `${url}?${params}`;
      }
      const res = await appwriteFetch<{ documents?: CollectionDocMap[C][] }>(fetchFn, url, {
        method: "GET",
        projectId: options.projectId,
        apiKey: options.apiKey,
        timeoutMs,
      });
      return Array.isArray(res?.documents) ? res.documents : [];
    },

    async atomic(
      operations: readonly AtomicOperation[],
      txOptions?: AtomicTransactionOptions,
    ): Promise<void> {
      if (operations.length === 0) return;
      const ttl = txOptions?.ttlSeconds ?? 60;
      const tx = await appwriteFetch<{ $id?: string }>(fetchFn, transactionsUrl, {
        method: "POST",
        projectId: options.projectId,
        apiKey: options.apiKey,
        body: { ttl },
        timeoutMs,
      });
      const txId = typeof tx?.$id === "string" && tx.$id.length > 0 ? tx.$id : "";
      if (!txId) {
        throw new AppwriteHttpError(502, "Appwrite createTransaction response missing $id");
      }

      try {
        await appwriteFetch<unknown>(fetchFn, `${transactionUrl(txId)}/operations`, {
          method: "POST",
          projectId: options.projectId,
          apiKey: options.apiKey,
          body: {
            operations: operations.map((op) => {
              const base = {
                action: op.action,
                databaseId: options.databaseId,
                collectionId: op.collection,
                documentId: op.documentId,
              };
              return op.action === "delete" ? base : { ...base, data: op.data };
            }),
          },
          timeoutMs,
        });

        await appwriteFetch<unknown>(fetchFn, transactionUrl(txId), {
          method: "PATCH",
          projectId: options.projectId,
          apiKey: options.apiKey,
          body: { commit: true },
          timeoutMs,
        });
      } catch (err) {
        await appwriteFetch<unknown>(fetchFn, transactionUrl(txId), {
          method: "PATCH",
          projectId: options.projectId,
          apiKey: options.apiKey,
          body: { rollback: true },
          timeoutMs,
        }).catch(() => undefined);
        throw err;
      }
    },
  };
}

export function createAppwriteWorkerDispatcher(options: AppwriteWorkerDispatcherOptions): WorkerDispatcher {
  const baseEndpoint = options.endpoint.replace(/\/$/, "");
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.requestTimeoutMs ?? 15_000;
  const url = `${baseEndpoint}/functions/${encodeURIComponent(options.workerFunctionId)}/executions`;

  return {
    async dispatch(payload: WorkerPayload): Promise<{ executionId?: string }> {
      const res = await appwriteFetch<{ $id?: string }>(fetchFn, url, {
        method: "POST",
        projectId: options.projectId,
        apiKey: options.apiKey,
        body: {
          body: JSON.stringify(payload),
          async: true,
          path: "/run",
          method: "POST",
          headers: { "content-type": "application/json" },
        },
        timeoutMs,
      });
      return { executionId: res?.$id };
    },
  };
}
