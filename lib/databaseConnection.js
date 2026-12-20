import fs from 'fs';

const SECURE_SCHEMES = new Set([
  'postgresql:',
  'postgres:',
  'mysql:',
  'mariadb:',
  'mongodb:',
  'mongodb+srv:',
  'mssql:',
  'sqlserver:',
  'rediss:',
  'https:',
]);

function readOptionalFile(filePath) {
  if (!filePath) return undefined;
  return fs.readFileSync(filePath);
}

export function redactDatabaseUrl(databaseUrl) {
  if (!databaseUrl) return null;
  try {
    const url = new URL(databaseUrl);
    if (url.password) url.password = 'REDACTED';
    return url.toString();
  } catch {
    return '[INVALID_DATABASE_URL]';
  }
}

export function getDatabaseConnectionConfig(env = process.env) {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) {
    const error = new Error('DATABASE_URL is required');
    error.code = 'DATABASE_URL_MISSING';
    throw error;
  }

  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    const error = new Error('DATABASE_URL must be a valid URL');
    error.code = 'DATABASE_URL_INVALID';
    throw error;
  }

  if (!SECURE_SCHEMES.has(parsed.protocol)) {
    const error = new Error(`Unsupported database URL scheme: ${parsed.protocol}`);
    error.code = 'DATABASE_URL_SCHEME_UNSUPPORTED';
    throw error;
  }

  const rejectUnauthorized = env.DB_TLS_REJECT_UNAUTHORIZED !== 'false';
  const minVersion = env.DB_TLS_MIN_VERSION || 'TLSv1.3';
  const ca = env.DB_TLS_CA_PEM
    ? env.DB_TLS_CA_PEM
    : readOptionalFile(env.DB_TLS_CA_FILE);
  const cert = env.DB_TLS_CERT_PEM
    ? env.DB_TLS_CERT_PEM
    : readOptionalFile(env.DB_TLS_CERT_FILE);
  const key = env.DB_TLS_KEY_PEM
    ? env.DB_TLS_KEY_PEM
    : readOptionalFile(env.DB_TLS_KEY_FILE);

  if (env.DB_TLS_CERT_FILE && env.DB_TLS_KEY_FILE && (!cert || !key)) {
    const error = new Error('Database TLS certificate and key must both be readable');
    error.code = 'DATABASE_TLS_CERT_PAIR_INVALID';
    throw error;
  }

  return {
    url: databaseUrl,
    host: parsed.hostname,
    protocol: parsed.protocol.replace(':', ''),
    tls: {
      rejectUnauthorized,
      minVersion,
      servername: env.DB_TLS_SERVERNAME || parsed.hostname,
      ca,
      cert,
      key,
    },
  };
}

export function getDatabaseConnectionStatus(env = process.env) {
  if (!env.DATABASE_URL) {
    return {
      configured: false,
      tlsEnabled: false,
      certificateVerification: null,
      quantumResistance: 'PQC_NOT_NEGOTIATED',
    };
  }

  try {
    const config = getDatabaseConnectionConfig(env);
    return {
      configured: true,
      tlsEnabled: config.tls.rejectUnauthorized,
      certificateVerification: config.tls.rejectUnauthorized,
      host: config.host,
      protocol: config.protocol,
      quantumResistance: 'PQC_NOT_NEGOTIATED',
    };
  } catch (error) {
    return {
      configured: false,
      tlsEnabled: false,
      certificateVerification: null,
      quantumResistance: 'PQC_NOT_NEGOTIATED',
      errorCode: error.code,
    };
  }
}
