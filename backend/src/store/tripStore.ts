import {
  DynamoDBClient,
} from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  ScanCommand,
} from "@aws-sdk/lib-dynamodb";
import type { TripRecord } from "../services/tripEvaluator.js";

const memory = new Map<string, TripRecord>();

function tableName(): string {
  return process.env.FOGMODE_TABLE ?? "fogmode";
}

function useMemory(): boolean {
  return process.env.FOGMODE_STORE === "memory" || !process.env.AWS_LAMBDA_FUNCTION_NAME;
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
  await getDoc().send(
    new PutCommand({
      TableName: tableName(),
      Item: {
        pk: pk(trip.tripId),
        sk: "META",
        ...updated,
      },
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
  const { pk: _p, sk: _s, ...trip } = res.Item;
  return trip as TripRecord;
}

export async function listActiveTrips(): Promise<TripRecord[]> {
  if (useMemory()) {
    return [...memory.values()].filter((t) => t.monitoringActive);
  }
  const res = await getDoc().send(
    new ScanCommand({
      TableName: tableName(),
      FilterExpression: "sk = :meta AND monitoringActive = :active",
      ExpressionAttributeValues: {
        ":meta": "META",
        ":active": true,
      },
    })
  );
  return (res.Items ?? []).map((item) => {
    const { pk: _p, sk: _s, ...trip } = item;
    return trip as TripRecord;
  });
}

export async function appendSnapshot(
  tripId: string,
  snapshot: object
): Promise<void> {
  if (useMemory()) return;
  const ts = new Date().toISOString();
  await getDoc().send(
    new PutCommand({
      TableName: tableName(),
      Item: {
        pk: pk(tripId),
        sk: `SNAP#${ts}`,
        ...snapshot,
      },
    })
  );
}