import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  getDatabaseConnectionConfig,
  getDatabaseConnectionStatus,
  redactDatabaseUrl,
} from '../../lib/databaseConnection.js';

const env = {
  DATABASE_URL: 'postgresql://app-user:app-secret@db.example.com:5432/telemetry',
  DB_TLS_MIN_VERSION: 'TLSv1.3',
  DB_TLS_REJECT_UNAUTHORIZED: 'true',
};

const config = getDatabaseConnectionConfig(env);
assert.equal(config.host, 'db.example.com');
assert.equal(config.protocol, 'postgresql');
assert.equal(config.tls.rejectUnauthorized, true);
assert.equal(config.tls.minVersion, 'TLSv1.3');
assert.equal(config.tls.servername, 'db.example.com');

assert.equal(
  redactDatabaseUrl(env.DATABASE_URL),
  'postgresql://app-user:REDACTED@db.example.com:5432/telemetry',
);

const status = getDatabaseConnectionStatus(env);
assert.equal(status.configured, true);
assert.equal(status.certificateVerification, true);
assert.equal(status.quantumResistance, 'PQC_NOT_NEGOTIATED');
assert.equal('host' in status, false);
assert.equal('protocol' in status, false);

const sqlServerStatus = getDatabaseConnectionStatus({
  DATABASE_URL: 'sqlserver://db.example.com;databaseName=telemetry',
});
assert.equal('host' in sqlServerStatus, false);
assert.equal('protocol' in sqlServerStatus, false);

assert.throws(
  () => getDatabaseConnectionConfig({ DATABASE_URL: 'http://db.example.com' }),
  (error) => error.code === 'DATABASE_URL_SCHEME_UNSUPPORTED',
);

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'database-tls-'));
const caFile = path.join(tempDir, 'ca.pem');
const certFile = path.join(tempDir, 'cert.pem');
const keyFile = path.join(tempDir, 'key.pem');
fs.writeFileSync(caFile, 'test-ca');
fs.writeFileSync(certFile, 'test-cert');
fs.writeFileSync(keyFile, 'test-key');

const certConfig = getDatabaseConnectionConfig({
  ...env,
  DB_TLS_CA_FILE: caFile,
  DB_TLS_CERT_FILE: certFile,
  DB_TLS_KEY_FILE: keyFile,
});
assert.equal(certConfig.tls.ca.toString(), 'test-ca');
assert.equal(certConfig.tls.cert.toString(), 'test-cert');
assert.equal(certConfig.tls.key.toString(), 'test-key');

console.log('Database connection TLS tests passed');
