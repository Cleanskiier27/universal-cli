/**
 * DNS resolution utilities for the VEX app.
 */

export async function resolveHostname(hostname) {
  const response = await fetch("/api/dns/resolve", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hostname })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error ?? "DNS resolution failed.");
  }

  return data;
}
