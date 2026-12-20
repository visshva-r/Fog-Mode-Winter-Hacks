import http from "node:http";
import { handleHttpRequest } from "../http/router.js";

process.env.FOGMODE_STORE = "memory";

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  let body = "";
  if (req.method === "POST" || req.method === "PUT") {
    body = await new Promise((resolve) => {
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });
  }
  const headers: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries(req.headers)) {
    headers[name] = Array.isArray(value) ? value.join(",") : value;
  }
  const out = await handleHttpRequest(
    req.method ?? "GET",
    url.pathname,
    body,
    headers
  );
  res.writeHead(out.statusCode, out.headers);
  res.end(out.body);
});

const port = Number(process.env.PORT) || 8787;
server.listen(port, () => {
  console.log(`Fog Mode API http://localhost:${port}`);
  console.log(
    "GET /health  POST /trips  GET /trips/:id  GET /trips/:id/snapshots  POST /trips/:id/evaluate  POST /trips/:id/switch  POST /trips/:id/stop"
  );
});
