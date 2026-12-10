import { useEffect, useState } from "react";
import { sendPayloadCommand, exportPayloadText, sendCopilotChat, resolveHostname } from "./tools/index.js";

const DNS_RECORD_TYPES = ["A", "AAAA", "CAA", "CNAME", "MX", "NS", "SOA", "SRV", "TXT"];

export default function App() {
  const [health, setHealth] = useState("Checking API...");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState("");
  const [lastMessage, setLastMessage] = useState("");
  const [chatPrompt, setChatPrompt] = useState("");
  const [chatMessages, setChatMessages] = useState([
    {
      role: "assistant",
      content: "Mission Copilot online. What would you like to build?"
    }
  ]);
  const [chatError, setChatError] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [dnsHostname, setDnsHostname] = useState("");
  const [dnsResult, setDnsResult] = useState(null);
  const [dnsError, setDnsError] = useState("");
  const [dnsLoading, setDnsLoading] = useState(false);
  const [dnsRecordType, setDnsRecordType] = useState(() => {
    const savedRecordType = localStorage.getItem("vex-dns-record-type");
    return DNS_RECORD_TYPES.includes(savedRecordType) ? savedRecordType : "A";
  });
  const [dnsServer, setDnsServer] = useState(() => localStorage.getItem("vex-dns-server") ?? "");
  const [dnsTimeoutMs, setDnsTimeoutMs] = useState(() => {
    const savedTimeout = Number(localStorage.getItem("vex-dns-timeout"));
    return Number.isInteger(savedTimeout) && savedTimeout >= 250 && savedTimeout <= 10000
      ? String(savedTimeout)
      : "3000";
  });
  const [theme, setTheme] = useState(() => {
    const savedTheme = localStorage.getItem("vex-theme");
    return ["cyan", "violet", "amber", "lime"].includes(savedTheme) ? savedTheme : "cyan";
  });
  const [layout, setLayout] = useState(() => {
    const savedLayout = localStorage.getItem("vex-layout");
    return ["compact", "standard", "wide"].includes(savedLayout) ? savedLayout : "standard";
  });

  useEffect(() => {
    fetch("/api/health")
      .then((response) => {
        if (!response.ok) {
          throw new Error("API is unavailable");
        }
        return response.json();
      })
      .then((data) => setHealth(data.status))
      .catch((error) => setHealth(error.message));
  }, []);

  useEffect(() => {
    localStorage.setItem("vex-theme", theme);
    localStorage.setItem("vex-layout", layout);
    localStorage.setItem("vex-dns-record-type", dnsRecordType);
    localStorage.setItem("vex-dns-server", dnsServer);
    localStorage.setItem("vex-dns-timeout", dnsTimeoutMs);
  }, [theme, layout, dnsRecordType, dnsServer, dnsTimeoutMs]);

  async function submitCommand(event) {
    event.preventDefault();
    setResult("");
    setLastMessage(message);

    try {
      const data = await sendPayloadCommand(message);
      setResult(data.result);
      setMessage("");
    } catch (error) {
      setResult(error.message);
    }
  }

  function exportText(kind, content) {
    exportPayloadText(kind, content);
  }

  async function submitDnsLookup(event) {
    event.preventDefault();
    const hostname = dnsHostname.trim();

    if (!hostname || dnsLoading) {
      return;
    }

    setDnsError("");
    setDnsResult(null);
    setDnsLoading(true);

    try {
      setDnsResult(await resolveHostname({
        hostname,
        recordType: dnsRecordType,
        dnsServer: dnsServer.trim(),
        timeoutMs: Number(dnsTimeoutMs)
      }));
    } catch (error) {
      setDnsError(error.message);
    } finally {
      setDnsLoading(false);
    }
  }

  async function submitChat(event) {
    event.preventDefault();
    const prompt = chatPrompt.trim();

    if (!prompt || chatLoading) {
      return;
    }

    const nextMessages = [...chatMessages, { role: "user", content: prompt }];
    setChatMessages(nextMessages);
    setChatPrompt("");
    setChatError("");
    setChatLoading(true);

    try {
      const data = await sendCopilotChat(nextMessages);
      setChatMessages((currentMessages) => [
        ...currentMessages,
        { role: "assistant", content: data.content }
      ]);
    } catch (error) {
      setChatError(error.message);
    } finally {
      setChatLoading(false);
    }
  }

  return (
    <main className="mission-control" data-theme={theme} data-layout={layout}>
      <div className="cinematic-frame" aria-hidden="true" />
      <div className="scanline" aria-hidden="true" />

      <nav className="system-nav" aria-label="Application sections">
        <a className="brand" href="#top">PRECISELIENS</a>
        <div className="nav-links">
          <a href="#command-deck">COMMAND</a>
          <a href="#operations">OPERATIONS</a>
          <a href="/flash-commands.html">FLASH COMMANDS</a>
          <a href="/overlay">OVERLAY</a>
          <a href="/agi.ms">AGI.MS</a>
          <span className="live-indicator">LIVE</span>
        </div>
      </nav>

      <header className="masthead">
        <div id="top">
          <p className="eyebrow">PRECISELIENS // VITE EXPRESS CLI</p>
          <h1>Command the build surface.</h1>
          <p className="summary">
            A local mission-control interface for the Vite client, Express API,
            and terminal command runner.
          </p>
          <div className="hero-actions">
            <a className="primary-link" href="#command-deck">Open command deck</a>
            <a className="primary-link secondary" href="/flash-commands.html">Flash Commands</a>
            <a className="primary-link tertiary" href="/overlay">Open Overlay</a>
            <a className="primary-link" style={{ background: "#9d00ff", borderColor: "#00f3ff", color: "#ffffff" }} href="/agi.ms">AGI.ms</a>
            <span>LOCAL OPERATIONAL LAYER</span>
          </div>
        </div>
        <div className="hero-instrument">
          <div className="orbital-display" aria-hidden="true">
            <span className="orbit orbit-one" />
            <span className="orbit orbit-two" />
            <span className="orbit-dot dot-one" />
            <span className="orbit-dot dot-two" />
            <span className="core" />
            <span className="core-label">VEX</span>
          </div>
          <dl className="telemetry">
            <div>
              <dt>API STATUS</dt>
              <dd className={health === "ok" ? "nominal" : ""}>{health}</dd>
            </div>
            <div>
              <dt>TRANSPORT</dt>
              <dd>VITE PROXY</dd>
            </div>
            <div>
              <dt>MODE</dt>
              <dd className="nominal">READY</dd>
            </div>
          </dl>
        </div>
      </header>

      <section className="customization-deck" aria-labelledby="customization-title">
        <div className="section-heading">
          <p>PERSONALIZATION</p>
          <span>SAVED IN THIS BROWSER</span>
        </div>
        <h2 id="customization-title">Customize your workspace</h2>
        <div className="customization-controls">
          <div>
            <label htmlFor="theme">Accent theme</label>
            <select id="theme" value={theme} onChange={(event) => setTheme(event.target.value)}>
              <option value="cyan">Cyan</option>
              <option value="violet">Violet</option>
              <option value="amber">Amber</option>
              <option value="lime">Lime</option>
            </select>
          </div>
          <div>
            <label htmlFor="layout">Workspace width</label>
            <select id="layout" value={layout} onChange={(event) => setLayout(event.target.value)}>
              <option value="compact">Compact</option>
              <option value="standard">Standard</option>
              <option value="wide">Wide</option>
            </select>
          </div>
        </div>
      </section>

      <section className="command-deck" id="command-deck" aria-labelledby="command-title">
        <div className="section-heading">
          <p>COMMAND DECK // 01</p>
          <span>EXPRESS RELAY</span>
        </div>
        <h2 id="command-title">Transmit a local instruction</h2>
        <form onSubmit={submitCommand}>
          <label htmlFor="message">Payload</label>
          <div className="command-row">
            <input
              id="message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Enter command payload"
              maxLength="500"
              required
            />
            <button type="submit">Transmit</button>
          </div>
        </form>
        <output className={result ? "visible" : ""} aria-live="polite">
          {result || "Awaiting command payload."}
        </output>
        <div className="export-controls">
          <button
            className="secondary-button"
            type="button"
            disabled={!lastMessage}
            onClick={() => exportText("input", lastMessage)}
          >
            Export input
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={!result}
            onClick={() => exportText("output", result)}
          >
            Export output
          </button>
        </div>
      </section>

      <section className="dns-deck" aria-labelledby="dns-title">
        <div className="section-heading">
          <p>NETWORK DIAGNOSTICS // 02</p>
          <span>DNS RESOLUTION</span>
        </div>
        <h2 id="dns-title">Resolve a hostname</h2>
        <form onSubmit={submitDnsLookup}>
          <label htmlFor="dns-hostname">Hostname</label>
          <div className="command-row">
            <input
              id="dns-hostname"
              value={dnsHostname}
              onChange={(event) => setDnsHostname(event.target.value)}
              placeholder="example.com"
              maxLength="253"
              required
            />
          </div>
          <div className="dns-options">
            <div>
              <label htmlFor="dns-record-type">Record type</label>
              <select
                id="dns-record-type"
                value={dnsRecordType}
                onChange={(event) => setDnsRecordType(event.target.value)}
              >
                {DNS_RECORD_TYPES.map((recordType) => (
                  <option key={recordType} value={recordType}>{recordType}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="dns-server">DNS server IP (optional)</label>
              <input
                id="dns-server"
                className="dns-server"
                value={dnsServer}
                onChange={(event) => setDnsServer(event.target.value)}
                placeholder="System default"
                maxLength="45"
              />
            </div>
            <div>
              <label htmlFor="dns-timeout">Timeout (ms)</label>
              <input
                id="dns-timeout"
                type="number"
                min="250"
                max="10000"
                step="250"
                value={dnsTimeoutMs}
                onChange={(event) => setDnsTimeoutMs(event.target.value)}
                required
              />
            </div>
          </div>
          <button type="submit" disabled={dnsLoading}>
            {dnsLoading ? "Resolving" : "Resolve DNS"}
          </button>
        </form>
        {dnsError && <p className="dns-error" role="alert">{dnsError}</p>}
        {dnsResult && (
          <div className="dns-results" aria-live="polite">
            <p>{dnsResult.recordType} records for <strong>{dnsResult.hostname}</strong></p>
            <p>Resolver: {dnsResult.dnsServer} | Timeout: {dnsResult.timeoutMs} ms</p>
            <ul>
              {dnsResult.records.map((record, index) => (
                <li key={`${dnsResult.recordType}-${index}`}>
                  <span>{typeof record === "string" ? record : JSON.stringify(record)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="copilot-deck" aria-labelledby="copilot-title">
        <div className="section-heading">
          <p>MISSION COPILOT // 03</p>
          <span>AZURE AI FOUNDRY RELAY</span>
        </div>
        <h2 id="copilot-title">Keep the mission moving</h2>
        <div className="chat-log" aria-live="polite">
          {chatMessages.map((chatMessage, index) => (
            <article className={`chat-message ${chatMessage.role}`} key={`${chatMessage.role}-${index}`}>
              <span>{chatMessage.role === "assistant" ? "COPILOT" : "YOU"}</span>
              <p>{chatMessage.content}</p>
            </article>
          ))}
          {chatLoading && (
            <article className="chat-message assistant">
              <span>COPILOT</span>
              <p className="thinking">Synthesizing response...</p>
            </article>
          )}
        </div>
        <form className="chat-form" onSubmit={submitChat}>
          <label htmlFor="chat-prompt">Ask Mission Copilot</label>
          <div className="command-row">
            <input
              id="chat-prompt"
              value={chatPrompt}
              onChange={(event) => setChatPrompt(event.target.value)}
              placeholder="Plan a feature, explain a command, or troubleshoot..."
              maxLength="4000"
              required
            />
            <button type="submit" disabled={chatLoading}>
              {chatLoading ? "Thinking" : "Ask Copilot"}
            </button>
          </div>
        </form>
        {chatError && <p className="chat-error" role="alert">{chatError}</p>}
      </section>

      <section className="operations-grid" id="operations" aria-label="CLI operations">
        <article>
          <p className="panel-label">CLIENT</p>
          <h2>Vite uplink</h2>
          <code>npm run dev</code>
        </article>
        <article>
          <p className="panel-label">SERVER</p>
          <h2>Express relay</h2>
          <code>npx vex serve</code>
        </article>
        <article>
          <p className="panel-label">DIAGNOSTIC</p>
          <h2>Health scan</h2>
          <code>npx vex status</code>
        </article>
        <article>
          <p className="panel-label">TERMINAL</p>
          <h2>CLI message</h2>
          <code>npx vex message "Hello"</code>
        </article>
      </section>

      <footer>
        <span>PRECISELIENS LOCAL SYSTEMS // DATACENTRAL CLOUD LLC (AGI.MS)</span>
        <span>NODE // EXPRESS // REACT</span>
      </footer>
    </main>
  );
}
