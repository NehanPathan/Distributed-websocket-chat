# 🌐 Distributed WebSocket Chat (The Architectural Upgrade/Learning)

An experienced re-engineering project focused on upgrading legacy, single-server WebSocket concepts into a production-ready, horizontally scalable mesh architecture. 

Instead of relying on a single instance's memory bottleneck, this layout modernizes the entire stack—utilizing **Docker Compose** to manage multi-instance node containers, **Nginx** to handle reverse-proxy connection balancing, and a **Redis Pub/Sub** engine to effortlessly broadcast state across isolated servers.

---
## Architecture

```
Browser A ──┐
Browser B ──┤──► Nginx (load balancer :80)
Browser C ──┘        │
                ┌─────┴──────┐──────────┐
           server-1     server-2    server-3
                │            │           │
                └─────┬──────┘───────────┘
                    Redis (pub/sub channel: chat:broadcast)
```

**How it works:**

1. Nginx distributes incoming HTTP/WS connections across the 3 server replicas (`least_conn`).
2. Each server maintains its own set of local WebSocket clients.
3. When a server receives a message, it **publishes** it to Redis channel `chat:broadcast`.
4. **All** servers (including the sender) subscribe to that channel and **fan-out** the message to their local clients.
5. Result: every browser, regardless of which server they landed on, receives every message.

## Tech Stack

| Layer         | Tech                                                  |
| ------------- | ----------------------------------------------------- |
| Runtime       | [Bun](https://bun.sh)                                 |
| WebSocket     | [ws](https://github.com/websockets/ws)                |
| Pub/Sub       | [ioredis](https://github.com/redis/ioredis) + Redis 7 |
| Load Balancer | Nginx                                                 |
| Containers    | Docker + Docker Compose                               |

## Quick Start

```bash
# Clone and start everything
git clone <your-repo>
cd ws-chat

docker compose up --build
```

Open **http://localhost** in multiple browser tabs (or different browsers).

You'll see each message tagged with the `server-id` that routed it, proving cross-server delivery.

## Project Structure

```
ws-chat/
├── docker-compose.yml
├── nginx/
│   └── nginx.conf          # upstream load balancer config
├── server/
│   ├── Dockerfile
│   ├── package.json
│   ├── tsconfig.json
│   ├── index.ts             # main server (HTTP + WS + Redis)
│   └── public/
│       └── index.html       # chat UI
└── README.md
```

## Scaling

To add more server replicas, add another service to `docker-compose.yml` and update the nginx `upstream` block:

```yaml
# docker-compose.yml
server4:
  build: { context: ./server }
  environment:
    SERVER_ID: "server-4"
    REDIS_URL: "redis://redis:6379"
  ...
```

```nginx
# nginx/nginx.conf
upstream chat_servers {
    server server1:9000;
    server server2:9000;
    server server3:9000;
    server server4:9000;  # ← add this
}
```

## Client Features

- **Unique client ID** assigned per connection
- **Display name** — rename yourself anytime, updated server-side
- **Server badge** on every message — see which backend node handled it
- **Auto-reconnect** on disconnect
- Character counter (500 char limit)
- Timestamps on every message

## Development (without Docker)

```bash
cd server
bun install
REDIS_URL=redis://localhost:6379 SERVER_ID=dev bun run dev
```

Then visit http://localhost:9000.
