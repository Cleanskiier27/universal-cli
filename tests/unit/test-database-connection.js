import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  clearDatabaseConnectionConfigCache,
  getDatabaseConnectionConfig,
  getDatabaseConnectionStatus,
  getDatabaseTlsOptionsForHost,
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
  'postgresql://REDACTED:REDACTED@db.example.com:5432/telemetry',
);
const redactedQuery = redactDatabaseUrl(
  'postgresql://alice:secret@db.example.com/app?password=query-secret&sslpassword=ssl-secret&application_name=worker',
);
assert.equal(redactedQuery.includes('secret'), false);
assert.match(redactedQuery, /password=REDACTED/);
assert.match(redactedQuery, /sslpassword=REDACTED/);
assert.match(redactedQuery, /application_name=worker/);
assert.equal(
  redactDatabaseUrl('sqlserver://db.example.com;user=alice;password=secret;database=app'),
  'sqlserver://[REDACTED]',
);

const status = getDatabaseConnectionStatus(env);
assert.equal(status.configured, true);
assert.equal(status.tlsConfigurationPrepared, true);
assert.equal(status.tlsEnabled, null);
assert.equal(status.certificateVerification, null);
assert.equal(status.certificateVerificationConfigured, true);
assert.equal(status.quantumResistance, 'PQC_NOT_NEGOTIATED');
assert.equal('host' in status, false);
assert.equal('protocol' in status, false);
const noVerificationStatus = getDatabaseConnectionStatus({
  ...env,
  DB_TLS_REJECT_UNAUTHORIZED: 'false',
});
assert.equal(noVerificationStatus.tlsConfigurationPrepared, true);
assert.equal(noVerificationStatus.tlsEnabled, null);
assert.equal(noVerificationStatus.certificateVerification, null);
assert.equal(noVerificationStatus.certificateVerificationConfigured, false);

const sqlServerStatus = getDatabaseConnectionStatus({
  DATABASE_URL: 'sqlserver://db.example.com;databaseName=telemetry',
});
assert.equal('host' in sqlServerStatus, false);
assert.equal('protocol' in sqlServerStatus, false);

const multiHostConfig = getDatabaseConnectionConfig({
  DATABASE_URL: 'postgresql://app:secret@db1.example.com:5432,db2.example.com:5432/telemetry',
});
assert.deepEqual(multiHostConfig.hosts, ['db1.example.com', 'db2.example.com']);
assert.equal(multiHostConfig.host, undefined);
assert.equal(multiHostConfig.tls.servername, undefined);
assert.equal(
  getDatabaseTlsOptionsForHost(multiHostConfig, 'db2.example.com').servername,
  'db2.example.com',
);
assert.throws(
  () => getDatabaseTlsOptionsForHost(multiHostConfig, 'unlisted.example.com'),
  (error) => error.code === 'DATABASE_TLS_HOST_INVALID',
);
const mongoConfig = getDatabaseConnectionConfig({
  DATABASE_URL: 'mongodb://db1.example.com:27017,db2.example.com:27017/app',
});
assert.deepEqual(mongoConfig.hosts, ['db1.example.com', 'db2.example.com']);
assert.throws(
  () => getDatabaseConnectionConfig({ DATABASE_URL: 'mysql://db1.example.com,db2.example.com/app' }),
  (error) => error.code === 'DATABASE_URL_INVALID',
);

const localConfig = getDatabaseConnectionConfig({ DATABASE_URL: 'postgresql:///telemetry' });
assert.equal(localConfig.host, undefined);
assert.deepEqual(localConfig.hosts, []);

const ipv6Config = getDatabaseConnectionConfig({ DATABASE_URL: 'postgresql://[::1]:5432/telemetry' });
assert.equal(ipv6Config.host, '::1');
assert.equal(ipv6Config.tls.servername, undefined);
assert.equal(ipv6Config.hosts[0], '::1');
assert.equal(getDatabaseTlsOptionsForHost(ipv6Config, '::1').servername, undefined);

assert.throws(
  () => getDatabaseConnectionConfig({ DATABASE_URL: 'http://db.example.com' }),
  (error) => error.code === 'DATABASE_URL_SCHEME_UNSUPPORTED',
);
assert.throws(
  () => getDatabaseConnectionConfig({ DATABASE_URL: 'postgresql:not-a-connection-string' }),
  (error) => error.code === 'DATABASE_URL_INVALID',
);
assert.throws(
  () => getDatabaseConnectionConfig({ DATABASE_URL: 'postgresql://db.example.com/app', DB_TLS_MIN_VERSION: 'TLS1.3' }),
  (error) => error.code === 'DATABASE_TLS_MIN_VERSION_INVALID',
);
assert.equal(
  getDatabaseConnectionConfig({
    DATABASE_URL: 'postgresql://db.example.com/app',
    DB_TLS_MIN_VERSION: 'TLSv1.2',
  }).tls.minVersion,
  'TLSv1.2',
);

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'database-tls-'));
const caFile = path.join(tempDir, 'ca.pem');
const certFile = path.join(tempDir, 'cert.pem');
const keyFile = path.join(tempDir, 'key.pem');
try {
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

  for (const partialIdentity of [
    { DB_TLS_CERT_PEM: 'inline-cert' },
    { DB_TLS_KEY_PEM: 'inline-key' },
    { DB_TLS_CERT_FILE: certFile, DB_TLS_KEY_PEM: '   ' },
    { DB_TLS_CERT_PEM: '', DB_TLS_KEY_FILE: keyFile },
  ]) {
    assert.throws(
      () => getDatabaseConnectionConfig({ ...env, ...partialIdentity }),
      (error) => error.code === 'DATABASE_TLS_CERT_PAIR_INVALID',
    );
  }

  const mixedSourceConfig = getDatabaseConnectionConfig({
    ...env,
    DB_TLS_CERT_PEM: 'inline-cert',
    DB_TLS_KEY_FILE: keyFile,
  });
  assert.equal(mixedSourceConfig.tls.cert, 'inline-cert');
  assert.equal(mixedSourceConfig.tls.key.toString(), 'test-key');

  fs.writeFileSync(certFile, '');
  assert.throws(
    () => getDatabaseConnectionConfig({ ...env, DB_TLS_CERT_FILE: certFile, DB_TLS_KEY_FILE: keyFile }),
    (error) => error.code === 'DATABASE_TLS_CERT_PAIR_INVALID',
  );
  assert.throws(
    () => getDatabaseConnectionConfig({ ...env, DB_TLS_CA_FILE: path.join(tempDir, 'missing-ca.pem') }),
    (error) => error.code === 'DATABASE_TLS_FILE_INVALID',
  );

  const cachedEnvKeys = [
    ...Object.keys(env),
    'DB_TLS_CA_FILE',
    'DB_TLS_CERT_FILE',
    'DB_TLS_KEY_FILE',
    'DB_TLS_CA_PEM',
    'DB_TLS_CERT_PEM',
    'DB_TLS_KEY_PEM',
    'DB_TLS_SERVERNAME',
  ];
  const previous = new Map(cachedEnvKeys.map((key) => [key, process.env[key]]));
  try {
    for (const key of cachedEnvKeys) delete process.env[key];
    Object.assign(process.env, env, { DB_TLS_CA_FILE: caFile });
    clearDatabaseConnectionConfigCache();
    assert.equal(getDatabaseConnectionConfig().tls.ca.toString(), 'test-ca');
    fs.writeFileSync(caFile, 'rotated-ca');
    assert.equal(getDatabaseConnectionConfig().tls.ca.toString(), 'test-ca');
    clearDatabaseConnectionConfigCache();
    assert.equal(getDatabaseConnectionConfig().tls.ca.toString(), 'rotated-ca');
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    clearDatabaseConnectionConfigCache();
  }
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}

const invalidFileStatus = getDatabaseConnectionStatus({
  ...env,
  DB_TLS_CA_FILE: path.join(tempDir, 'missing-ca.pem'),
});
assert.equal(invalidFileStatus.configured, false);
assert.equal('errorCode' in invalidFileStatus, false);
assert.equal('host' in invalidFileStatus, false);

console.log('Database connection TLS tests passed');
