import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { timingSafeEqual } from 'node:crypto';
import os from 'os';
import { exec } from 'child_process';
import httpProxy from 'http-proxy';

// Operational APIs
import deviceRouter from './api/devices.js';
import gpuRouter from './api/gpu-stats.js';
import aiRouter from './api/ai-requests.js';
import recycleRouter from './api/recycle.js';
import dtnRouter from './api/interstellar-dtn.js';
import quantumRouter from './api/quantum-hub.js';
import { chat as chatWithProvider, isProviderAvailable } from './lib/aiProviders.js';

// Optional performance packages with fallbacks
let compression = null;
let helmet = null;
let cors = null;

try { compression = (await import('compression')).default; } catch {}
try { helmet = (await import('helmet')).default; } catch {}
try { cors = (await import('cors')).default; } catch {}

const proxy = httpProxy.createProxyServer({});
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const VITE_EXPRESS_DIST = path.join(__dirname, 'vite-express-cli', 'dist');

// Trust Azure/ingress proxy
app.set('trust proxy', 1);
app.disable('x-powered-by');

if (compression) app.use(compression());
if (helmet) app.use(helmet());

// os.html loads the Socket.IO CDN script, one known inline script, and YouTube embeds.
if (helmet) {
  app.use(helmet.contentSecurityPolicy({
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://cdn.socket.io', "'sha256-UizmQVBeOxJkDpqjJdDUIOBM5bhBuv3hNMoB0oT8Rnc='"],
      connectSrc: ["'self'", 'https://cdn.socket.io', 'ws:', 'wss:'],
      frameSrc: ["'self'", 'https://www.youtube.com'],
      imgSrc: ["'self'", 'data:', 'https:'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:']
    }
  }));
}

// Proxy error handling
proxy.on('error', (err, req, res) => {
  if (res.headersSent) return res.end();
  res.status(502).json({ error: 'Proxy target unreachable' });
});

// Basic CORS
const allowedOrigins = (process.env.CORS_ORIGINS || 'https://networkbuster.net,http://localhost:3000').split(',').map(o => o.trim());
if (cors) {
  app.use(cors({ origin: allowedOrigins, credentials: true }));
}

const BODY_LIMIT = process.env.BODY_LIMIT || '1mb';
app.use(express.json({ limit: BODY_LIMIT }));
app.use(express.urlencoded({ extended: true, limit: BODY_LIMIT }));

// ============================================
// PRECISELIENS MISSION ROUTES
// ============================================

// Mission Proxies (Python Services)
const MISSION_PROXIES = {
  '/api/mission': 'http://localhost:5000',
  '/api/map': 'http://localhost:6000',
  '/api/launcher': 'http://localhost:7000',
  '/api/tracer': 'http://localhost:8000',
  '/api/matrix': 'http://localhost:9001',
  '/api/agi': 'http://localhost:4500',
  '/api/kernel': 'http://localhost:9002',
  '/api/telemetry': 'http://localhost:4432',
  '/api/lattice': 'http://localhost:4432',
  '/api/bom': 'http://localhost:4432',
  '/api/sync': 'http://localhost:4432'
};

Object.entries(MISSION_PROXIES).forEach(([prefix, target]) => {
  app.use(prefix, (req, res) => {
    // Mount stripping removes the prefix; the Python services expect the full path
    req.url = req.originalUrl;
    proxy.web(req, res, { target, ignorePath: false, changeOrigin: true }, () => {
      // With a callback, http-proxy skips the 'error' event, so respond here
      if (res.headersSent) return res.end();
      res.status(502).json({ error: 'Proxy target unreachable' });
    });
  });
});

// Direct HTML Routes
const HTML_ROUTES = {
  '/o': 'os.html',
  '/os': 'os.html',
  '/neural-coder-os': 'os.html',
  '/gemini': 'gemini-launcher.html',
  '/security': 'dashboard-security.html',
  '/music': 'music-studio.html',
  '/cinematic': 'preciseliens_cinematic.html',
  '/marketplace': 'MARKETPLACE_EXAMPLE.html',
  '/tracking': 'world_tracking.html',
  '/agi.ms': 'agi_cinematic_overlay.html',
  '/agi': 'agi_cinematic_overlay.html',
  '/agims': 'agi_cinematic_overlay.html',
  '/datacentral-cloud-llc': 'agi_cinematic_overlay.html'
};

Object.entries(HTML_ROUTES).forEach(([route, file]) => {
  app.get(route, (req, res) => {
    res.sendFile(path.join(__dirname, file));
  });
});

// Built Overlay World View
app.get('/worldview', (req, res) => {
  res.sendFile(path.join(__dirname, 'challengerepo/real-time-overlay/dist/index.html'));
});

// ============================================
// OPERATIONAL API ENDPOINTS
// ============================================

// Mock ingestion target used by the device consumer and e2e test; never exposed in production
if (process.env.NODE_ENV !== 'production') {
  app.post('/api/ingestion/mock', (req, res) => {
    res.json({ status: 'acknowledged', deviceId: req.body?.deviceId ?? null });
  });
}

app.use('/api/devices', deviceRouter);
app.use('/api/gpu', gpuRouter);
app.use('/api/ai', aiRouter);
app.use('/api/recycle', recycleRouter);
app.use('/api/dtn', dtnRouter);
app.use('/api/quantum', quantumRouter);

function isAuthorizedGeminiLauncher(request) {
  const expectedToken = process.env.GEMINI_LAUNCHER_TOKEN;
  const authorization = request.get('authorization') || '';
  const providedToken = authorization.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : '';

  if (!expectedToken || providedToken.length !== expectedToken.length) {
    return false;
  }

  return timingSafeEqual(Buffer.from(providedToken), Buffer.from(expectedToken));
}

app.post('/api/gemini/chat', async (request, response) => {
  if (!isAuthorizedGeminiLauncher(request)) {
    return response.status(401).json({ error: 'A valid Gemini launcher token is required.' });
  }

  const message = typeof request.body?.message === 'string'
    ? request.body.message.trim()
    : '';

  if (!message || message.length > 4000) {
    return response.status(400).json({ error: 'Message must contain 1 to 4000 characters.' });
  }

  if (!isProviderAvailable('gemini')) {
    return response.status(503).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
  }

  try {
    const result = await chatWithProvider('gemini', [{ role: 'user', content: message }], {
      useCache: false
    });
    response.json({ content: result.content, model: result.model });
  } catch (error) {
    console.error('Gemini launcher request failed:', error.message);
    response.status(502).json({ error: 'Gemini request failed.' });
  }
});

function getFoundryChatEndpoint() {
  const endpoint = process.env.AZURE_AI_FOUNDRY_ENDPOINT?.replace(/\/+$/, '');

  if (!endpoint) {
    return null;
  }

  return endpoint.endsWith('/openai/v1')
    ? `${endpoint}/chat/completions`
    : `${endpoint}/openai/v1/chat/completions`;
}

app.post('/api/copilot/chat', async (request, response) => {
  const apiKey = process.env.AZURE_AI_FOUNDRY_API_KEY;
  const deployment = process.env.AZURE_AI_FOUNDRY_DEPLOYMENT;
  const endpoint = getFoundryChatEndpoint();
  const messages = request.body?.messages;

  if (!apiKey || !deployment || !endpoint) {
    return response.status(503).json({
      error: 'Azure AI Foundry chat is not configured on this server.'
    });
  }

  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 20) {
    return response.status(400).json({
      error: 'Provide between 1 and 20 chat messages.'
    });
  }

  const validMessages = messages.every(({ role, content }) =>
    ['user', 'assistant'].includes(role) &&
    typeof content === 'string' &&
    content.trim().length > 0 &&
    content.length <= 4000
  );

  if (!validMessages) {
    return response.status(400).json({
      error: 'Messages must have a user or assistant role and contain up to 4000 characters.'
    });
  }

  try {
    const foundryResponse = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey
      },
      body: JSON.stringify({
        model: deployment,
        messages: [
          {
            role: 'system',
            content: 'You are Mission Copilot, a concise assistant for a Vite, Express, and CLI application.'
          },
          ...messages
        ]
      })
    });
    const payload = await foundryResponse.json();

    if (!foundryResponse.ok || !payload.choices?.[0]?.message?.content) {
      console.error('Azure AI Foundry request failed:', payload);
      return response.status(502).json({
        error: 'Azure AI Foundry could not complete the chat request.'
      });
    }

    response.json({
      content: payload.choices[0].message.content,
      model: payload.model ?? deployment
    });
  } catch (error) {
    console.error('Azure AI Foundry request failed:', error.message);
    response.status(502).json({
      error: 'Azure AI Foundry could not be reached.'
    });
  }
});

// Public chat-widget endpoint: Gemini first, then Azure AI Foundry. Returns 503 so the widget can use its built-in answers.
const WIDGET_SYSTEM_PROMPT = 'You are NetBot, a concise assistant for the NetworkBuster platform (Express servers, lunar recycling dashboard, device registration, audio lab). Keep answers under 120 words.';
const widgetHits = new Map();
const WIDGET_LIMIT_PER_MINUTE = parseInt(process.env.CHAT_WIDGET_RATE_PER_MINUTE || '20', 10);

function widgetRateLimited(ip) {
  const now = Date.now();
  const hits = (widgetHits.get(ip) || []).filter(t => now - t < 60000);
  hits.push(now);
  widgetHits.set(ip, hits);
  if (widgetHits.size > 5000) {
    for (const [key, times] of widgetHits) {
      if (!times.some(t => now - t < 60000)) widgetHits.delete(key);
    }
  }
  return hits.length > WIDGET_LIMIT_PER_MINUTE;
}

async function foundryChat(messages) {
  const apiKey = process.env.AZURE_AI_FOUNDRY_API_KEY;
  const deployment = process.env.AZURE_AI_FOUNDRY_DEPLOYMENT;
  const endpoint = getFoundryChatEndpoint();
  if (!apiKey || !deployment || !endpoint) return null;

  const foundryResponse = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-key': apiKey },
    body: JSON.stringify({ model: deployment, messages }),
    signal: AbortSignal.timeout(20000)
  });
  const payload = await foundryResponse.json();
  const content = payload.choices?.[0]?.message?.content;
  if (!foundryResponse.ok || !content) throw new Error(`Foundry status ${foundryResponse.status}`);
  return { content, model: payload.model ?? deployment, provider: 'copilot' };
}

app.post('/api/chat/ai', async (request, response) => {
  if (widgetRateLimited(request.ip)) {
    return response.status(429).json({ error: 'Too many chat requests. Try again in a minute.' });
  }

  const history = request.body?.messages;
  const valid = Array.isArray(history) && history.length > 0 && history.length <= 20 &&
    history.every(({ role, content }) =>
      ['user', 'assistant'].includes(role) && typeof content === 'string' && content.trim() && content.length <= 2000);
  if (!valid || history[history.length - 1].role !== 'user') {
    return response.status(400).json({ error: 'Provide 1-20 messages ending with a user message (max 2000 chars each).' });
  }

  const messages = [{ role: 'system', content: WIDGET_SYSTEM_PROMPT }, ...history.map(({ role, content }) => ({ role, content }))];

  if (isProviderAvailable('gemini')) {
    try {
      const result = await chatWithProvider('gemini', messages, { useCache: false, maxTokens: 400 });
      if (result.content) return response.json({ content: result.content, provider: 'gemini', model: result.model });
    } catch (error) {
      console.error('Chat widget Gemini failed:', error.message);
    }
  }

  try {
    const result = await foundryChat(messages);
    if (result) return response.json(result);
  } catch (error) {
    console.error('Chat widget Foundry failed:', error.message);
  }

  response.status(503).json({ error: 'No AI provider available.' });
});

app.post('/api/commands', (request, response) => {
  const message = typeof request.body?.message === 'string'
    ? request.body.message.trim()
    : '';

  if (!message) {
    return response.status(400).json({ error: 'A message is required.' });
  }

  response.json({ result: `Command received: ${message}` });
});

// ============================================
// STATIC ASSETS & FALLBACKS
// ============================================

// Static file serving
app.use('/overlay', express.static(path.join(__dirname, 'challengerepo/real-time-overlay/dist')));
app.use('/dashboard', express.static(path.join(__dirname, 'dashboard/dist')));
app.use(express.static(VITE_EXPRESS_DIST));
app.use(express.static(path.join(__dirname, 'web-app')));
// Serve only top-level HTML/media assets from the repo root, never source or data files
const ROOT_PUBLIC = /^\/[\w.-]+\.(html|png|jpe?g|gif|svg|ico|wav|mid)$/i;
app.use((req, res, next) => {
  if ((req.method === 'GET' || req.method === 'HEAD') && ROOT_PUBLIC.test(req.path)) {
    return express.static(__dirname, { index: false, dotfiles: 'ignore' })(req, res, next);
  }
  next();
});

// API Health
app.get('/api/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString(), suite: 'Preciseliens PLLC' });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found', path: req.path, hint: 'Try the homepage or /os.' });
});

// Start server
app.listen(PORT, HOST, () => {
  console.log(`\n🚀 PRECISELIENS PRODUCTION SERVER running at http://${HOST}:${PORT}`);
  console.log(`⚡ Active Mission Routes: /os, /neural-coder-os, /gemini, /security, /cinematic, /marketplace, /tracking, /worldview\n`);
});
