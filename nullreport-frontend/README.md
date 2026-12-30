# NullReport frontend

The NullReport web app: React, Vite, Tailwind CSS, and the TipTap editor. In production it is
served by nginx (`nginx.conf`), which also proxies `/api` and the `/api/ws` WebSocket to the
backend.

## Development

```bash
npm install
npm run dev      # http://localhost:5173, proxies /api to the backend on port 4000
```

Start the backend first (see [Run from source](../README.md#run-from-source)).

## Checks

```bash
npm test         # Vitest
npm run lint     # ESLint
npm run build    # production build into dist/
```

See [CONTRIBUTING.md](../CONTRIBUTING.md) for the full test setup and
[docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) for how the pieces fit together.
