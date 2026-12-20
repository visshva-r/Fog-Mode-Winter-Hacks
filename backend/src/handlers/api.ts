import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyResultV2,
} from "aws-lambda";
import { handleHttpRequest } from "../http/router.js";

export async function handler(
  event: APIGatewayProxyEventV2
): Promise<APIGatewayProxyResultV2> {
  const path = event.rawPath ?? event.requestContext.http.path;
  const method = event.requestContext.http.method;
  const res = await handleHttpRequest(
    method,
    path,
    event.body ?? undefined,
    event.headers
  );
  return res;
}