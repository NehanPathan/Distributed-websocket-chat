import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import fs from "node:fs/promises";
import path from "path";
import Redis from "ioredis";

const PORT: number = Number(process.env.PORT) || 9000;
const SERVER_ID: string =
  process.env.SERVER_ID || `server-${Math.random().toString(36).slice(2, 7)}`;
const REDIS_URL: string = process.env.REDIS_URL || "redis://localhost:6379";
const CHANNEL = "chat:broadcast";

// Two separate Redis clients: one for pub, one for sub
const redisPub = new Redis(REDIS_URL);
const redisSub = new Redis(REDIS_URL);

redisPub.on("error", (err) => console.error("[Redis Pub] Error:", err));
redisSub.on("error", (err) => console.error("[Redis Sub] Error:", err));

interface ChatMessage {
  id: string;
  senderId: string; // WebSocket client unique ID
  senderName: string;
  text: string;
  timestamp: number;
  serverId: string; // which server originated this
}

// Track connected clients with metadata
const clients = new Map<WebSocket, { id: string; name: string }>();

function generateId(): string {
  return Math.random().toString(36).slice(2, 9);
}

// Subscribe to Redis channel and broadcast to local clients
redisSub.subscribe(CHANNEL, (err) => {
  if (err) console.error("[Redis] Failed to subscribe:", err);
  else console.log(`[${SERVER_ID}] Subscribed to Redis channel: ${CHANNEL}`);
});

redisSub.on("message", (channel, raw) => {
  if (channel !== CHANNEL) return;

  let msg: ChatMessage;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }

  // Broadcast to all local WebSocket clients
  for (const [ws] of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "message", payload: msg }));
    }
  }
});

// HTTP server — serves index.html
const httpServer = http.createServer(
  async (_req: http.IncomingMessage, res: http.ServerResponse) => {
    try {
      const indexFile = await fs.readFile(
        path.resolve("./public/index.html"),
        "utf-8",
      );
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(indexFile);
    } catch {
      res.writeHead(500);
      res.end("Internal Server Error");
    }
  },
);

const wsServer = new WebSocketServer({ server: httpServer });

wsServer.on("connection", (ws: WebSocket) => {
  const clientId = generateId();
  const clientName = `User-${clientId}`;
  clients.set(ws, { id: clientId, name: clientName });

  console.log(
    `[${SERVER_ID}] New connection: ${clientId} (total: ${clients.size})`,
  );

  // Send welcome info to the newly connected client
  ws.send(
    JSON.stringify({
      type: "welcome",
      payload: {
        clientId,
        clientName,
        serverId: SERVER_ID,
      },
    }),
  );

  ws.on("message", async (raw) => {
    const data = clients.get(ws);
    if (!data) return;

    let parsed: { type: string; text?: string; name?: string };
    try {
      parsed = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (parsed.type === "rename" && parsed.name) {
      const trimmed = parsed.name.trim().slice(0, 32);
      if (trimmed) {
        data.name = trimmed;
        ws.send(
          JSON.stringify({ type: "renamed", payload: { clientName: trimmed } }),
        );
      }
      return;
    }

    if (parsed.type === "message" && parsed.text) {
      const msg: ChatMessage = {
        id: generateId(),
        senderId: data.id,
        senderName: data.name,
        text: parsed.text.trim().slice(0, 500),
        timestamp: Date.now(),
        serverId: SERVER_ID,
      };

      // Publish to Redis → all servers (including this one) will receive + broadcast
      await redisPub.publish(CHANNEL, JSON.stringify(msg));
    }
  });

  ws.on("close", () => {
    clients.delete(ws);
    console.log(
      `[${SERVER_ID}] Disconnected: ${clientId} (total: ${clients.size})`,
    );
  });

  ws.on("error", (err) => {
    console.error(`[${SERVER_ID}] WS Error (${clientId}):`, err.message);
  });
});

httpServer.listen(PORT, () => {
  console.log(`[${SERVER_ID}] HTTP + WS server running on port ${PORT}`);
});
