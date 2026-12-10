import { dequeue } from '../lib/messageQueue.js';
import { transitionStatus } from '../lib/deviceStore.js';
import { fileURLToPath } from 'url';
import path from 'path';

const TOPIC = 'device-registrations.v1';

async function processNext() {
  const msg = await dequeue(TOPIC);
  if (!msg) return false;
  console.log(`Processing message ${msg.id} for device ${msg.payload.deviceId}`);

  // Simulate processing (e.g., call model ingestion endpoint)
  try {
    transitionStatus(msg.payload.deviceId, 'processing', { processingStartedAt: new Date().toISOString() });
    // Simulated processing delay
    await new Promise(r => setTimeout(r, 500));

    // Update status to processed/acknowledged
    transitionStatus(msg.payload.deviceId, 'acknowledged', { processedAt: new Date().toISOString(), processedBy: 'ingestWorker' });
    console.log(`Message ${msg.id} processed for ${msg.payload.deviceId}`);
    return true;
  } catch (err) {
    console.error('Processing failed for', msg.id, err);
    try {
      transitionStatus(msg.payload.deviceId, 'failed', { error: String(err), failedAt: new Date().toISOString() });
    } catch (e) {
      console.error('Could not mark failed for', msg.payload.deviceId, e.message);
    }
    return false;
  }
}

async function runLoop() {
  console.log('Ingest worker started. Polling for messages...');
  // simple polling loop
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await processNext();
    } catch (e) {
      console.error('Worker error:', e);
    } finally {
      busy = false;
    }
  }, 1000);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runLoop();
}

export { processNext, runLoop };
