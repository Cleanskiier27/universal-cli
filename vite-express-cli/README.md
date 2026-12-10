# Vite Express CLI

An isolated starter application combining a Vite React client, Express API, and Node.js command-line interface.

## Start

```bash
cd vite-express-cli
npm install
npm run dev
```

The Vite client runs at `http://localhost:5173` and proxies API requests to Express at `http://localhost:5000`. Set `PORT` to override the API port; the dev proxy follows it.

## Mission Copilot chat

The client includes a multi-turn Mission Copilot panel backed by Azure AI Foundry. Copy
`.env.example` to `.env`, then configure an OpenAI-compatible Foundry endpoint, API key,
and deployment name. The Express server reads these variables and keeps the API key out of
the browser.

## DNS resolution

The client includes a DNS resolution panel backed by `POST /api/dns/resolve`.
Choose a record type, optional DNS server IP, and timeout. The API accepts
`hostname`, `recordType`, `dnsServer`, and `timeoutMs` in its JSON body and
returns the matching records. Accent theme and workspace width preferences are
saved in the browser along with DNS record type, server, and timeout settings.

## CLI

Run the CLI from this directory:

```bash
npx vex serve --port 5000
npx vex status
npx vex message "Hello from the terminal"
```

Set `VEX_SERVER_URL` to target a different API base URL from the CLI. For a production run, build the client first and then start Express:

```bash
npm run build
npm start
```
