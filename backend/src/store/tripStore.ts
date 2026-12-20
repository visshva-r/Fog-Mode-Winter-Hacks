import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import type { TripRecord } from "../services/tripEvaluator.js";

export type SnapshotRecord = {
  ts: string;
  state: string;
  leg1Delay: number;
  leg2Delay: number;
  uncertaintyMinutes?: number;
  bufferMinutes?: number;
  cancelled?: boolean;
};

const memory = new Map<string, TripRecord>();
const memorySnapshots = new Map<string, SnapshotRecord[]>();

/** Only evaluate trips created within this window (stops orphan EventBridge spam). */
const MAX_MONITORING_AGE_MS = 3 * 60 * 60 * 1000;
const SNAPSHOT_TTL_SECONDS = 7 * 24 * 60 * 60;

function tableName(): string {
  return process.env.FOGMODE_TABLE ?? "fogmode";
}

function useMemory(): boolean {
  return (
    process.env.FOGMODE_STORE === "memory" ||
    !process.env.AWS_LAMBDA_FUNCTION_NAME
  );
}

let doc: DynamoDBDocumentClient | null = null;

function getDoc(): DynamoDBDocumentClient {
  if (!doc) {
    const client = new DynamoDBClient({
      region: process.env.AWS_REGION ?? "ap-south-1",
    });
    doc = DynamoDBDocumentClient.from(client);
  }
  return doc;
}

function pk(tripId: string): string {
  return `TRIP#${tripId}`;
}

export async function saveTrip(trip: TripRecord): Promise<void> {
  const updated = { ...trip, updatedAt: new Date().toISOString() };
  if (useMemory()) {
    memory.set(trip.tripId, updated);
    return;
  }
  const item: Record<string, unknown> = {
    pk: pk(trip.tripId),
    sk: "META",
    ...updated,
  };
  if (updated.monitoringActive) {
    item.gsi1pk = "ACTIVE";
    item.gsi1sk = updated.createdAt;
  }
  await getDoc().send(
    new PutCommand({
      TableName: tableName(),
      Item: item,
    })
  );
}

export async function getTrip(tripId: string): Promise<TripRecord | null> {
  if (useMemory()) {
    return memory.get(tripId) ?? null;
  }
  const res = await getDoc().send(
    new GetCommand({
      TableName: tableName(),
      Key: { pk: pk(tripId), sk: "META" },
    })
  );
  if (!res.Item) return null;
  const { pk: _p, sk: _s, gsi1pk: _g1, gsi1sk: _g2, ...trip } = res.Item;
  return trip as TripRecord;
}

export async function listActiveTrips(): Promise<TripRecord[]> {
  const cutoffIso = new Date(Date.now() - MAX_MONITORING_AGE_MS).toISOString();
  if (useMemory()) {
    return [...memory.values()].filter(
      (t) => t.monitoringActive && t.createdAt >= cutoffIso
    );
  }
  const out: TripRecord[] = [];
  let exclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const res = await getDoc().send(
      new QueryCommand({
        TableName: tableName(),
        IndexName: "gsi1",
        KeyConditionExpression: "gsi1pk = :pk AND gsi1sk >= :cutoff",
        ExpressionAttributeValues: {
          ":pk": "ACTIVE",
          ":cutoff": cutoffIso,
        },
        ExclusiveStartKey: exclusiveStartKey,
      })
    );
    for (const item of res.Items ?? []) {
      const { pk: _p, sk: _s, gsi1pk: _g1, gsi1sk: _g2, ...trip } = item;
      const rec = trip as TripRecord;
      if (rec.monitoringActive) out.push(rec);
    }
    exclusiveStartKey = res.LastEvaluatedKey as
      | Record<string, unknown>
      | undefined;
  } while (exclusiveStartKey);
  return out;
}

export async function appendSnapshot(
  tripId: string,
  snapshot: Omit<SnapshotRecord, "ts">
): Promise<void> {
  const ts = new Date().toISOString();
  const entry: SnapshotRecord = { ts, ...snapshot };
  if (useMemory()) {
    const list = memorySnapshots.get(tripId) ?? [];
    list.push(entry);
    if (list.length > 60) list.shift();
    memorySnapshots.set(tripId, list);
    return;
  }
  const ttl = Math.floor(Date.now() / 1000) + SNAPSHOT_TTL_SECONDS;
  await getDoc().send(
    new PutCommand({
      TableName: tableName(),
      Item: {
        pk: pk(tripId),
        sk: `SNAP#${ts}`,
        ttl,
        ...entry,
      },
    })
  );
}

export async function listSnapshots(
  tripId: string,
  limit = 30
): Promise<SnapshotRecord[]> {
  if (useMemory()) {
    const list = memorySnapshots.get(tripId) ?? [];
    return list.slice(-limit);
  }
  const res = await getDoc().send(
    new QueryCommand({
      TableName: tableName(),
      KeyConditionExpression: "pk = :pk AND begins_with(sk, :prefix)",
      ExpressionAttributeValues: {
        ":pk": pk(tripId),
        ":prefix": "SNAP#",
      },
      ScanIndexForward: false,
      Limit: limit,
    })
  );
  const items = (res.Items ?? []).map((item) => ({
    ts: String(item.ts ?? String(item.sk ?? "").replace(/^SNAP#/, "")),
    state: String(item.state ?? "SAFE"),
    leg1Delay: Number(item.leg1Delay ?? 0),
    leg2Delay: Number(item.leg2Delay ?? 0),
    uncertaintyMinutes:
      typeof item.uncertaintyMinutes === "number"
        ? item.uncertaintyMinutes
        : undefined,
    bufferMinutes:
      typeof item.bufferMinutes === "number" ? item.bufferMinutes : undefined,
    cancelled: item.cancelled === true,
  }));
  return items.reverse();
}
