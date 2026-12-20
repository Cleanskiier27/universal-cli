import fs from 'fs';
import { isIP } from 'net';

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

const LOCAL_URI_SCHEMES = new Set(['postgresql:', 'postgres:', 'mysql:', 'mariadb:']);
const MULTI_HOST_SCHEMES = new Set(['postgresql:', 'postgres:', 'mongodb:']);
const TLS_MIN_VERSIONS = new Set(['TLSv1.2', 'TLSv1.3']);
const SECRET_PARAMETER = /(?:password|passwd|pwd|token|secret|credential|api[_-]?key|^user(name)?$|^uid$|^userid$)/i;
const CACHE_ENV_KEYS = [
  'DATABASE_URL',
  'DB_TLS_REJECT_UNAUTHORIZED',
  'DB_TLS_MIN_VERSION',
  'DB_TLS_SERVERNAME',
  'DB_TLS_CA_FILE',
  'DB_TLS_CERT_FILE',
  'DB_TLS_KEY_FILE',
  'DB_TLS_CA_PEM',
  'DB_TLS_CERT_PEM',
  'DB_TLS_KEY_PEM',
];

let processEnvCacheKey;
let processEnvCache;

function databaseError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function splitHosts(hostList, protocol) {
  const hosts = [];
  let start = 0;
  let bracketDepth = 0;

  for (let index = 0; index <= hostList.length; index += 1) {
    const character = hostList[index];
    if (character === '[') bracketDepth += 1;
    if (character === ']') bracketDepth -= 1;

    if ((character === ',' && bracketDepth === 0) || index === hostList.length) {
      const authority = hostList.slice(start, index);
      if (!authority) {
        throw databaseError('DATABASE_URL contains an empty host', 'DATABASE_URL_INVALID');
      }

      let parsed;
      try {
        parsed = new URL(`${protocol}//${authority}/`);
      } catch {
        throw databaseError('DATABASE_URL must contain valid hosts', 'DATABASE_URL_INVALID');
      }
      if (!parsed.hostname) {
        throw databaseError('DATABASE_URL must contain valid hosts', 'DATABASE_URL_INVALID');
      }
      hosts.push(parsed.hostname.replace(/^\[|\]$/g, ''));
      start = index + 1;
    }
  }

  if (bracketDepth !== 0) {
    throw databaseError('DATABASE_URL contains an invalid host', 'DATABASE_URL_INVALID');
  }
  return hosts;
}

function parseDatabaseUrl(databaseUrl) {
  const schemeMatch = /^([a-z][a-z\d+.-]*:)(\/\/)(.*)$/i.exec(databaseUrl);
  if (!schemeMatch) {
    throw databaseError('DATABASE_URL must be an absolute connection URL', 'DATABASE_URL_INVALID');
  }

  const protocol = schemeMatch[1].toLowerCase();
  if (!SECURE_SCHEMES.has(protocol)) {
    throw databaseError(`Unsupported database URL scheme: ${protocol}`, 'DATABASE_URL_SCHEME_UNSUPPORTED');
  }

  const rest = schemeMatch[3];
  const isSqlServer = protocol === 'sqlserver:' || protocol === 'mssql:';
  const connectionString = isSqlServer ? rest.split(';', 1)[0] : rest;
  const authorityEnd = connectionString.search(/[/?#]/);
  const authority = authorityEnd === -1
    ? connectionString
    : connectionString.slice(0, authorityEnd);
  const suffix = authorityEnd === -1 ? '' : connectionString.slice(authorityEnd);
  const atIndex = authority.lastIndexOf('@');
  const hostList = atIndex === -1 ? authority : authority.slice(atIndex + 1);
  let hosts = [];
  let parsed;

  if (hostList) {
    hosts = splitHosts(hostList, protocol);
    if (hosts.length > 1 && !MULTI_HOST_SCHEMES.has(protocol)) {
      throw databaseError('DATABASE_URL scheme does not support multiple hosts', 'DATABASE_URL_INVALID');
    }
    if (hosts.length === 1) {
      try {
        parsed = new URL(`${protocol}//${authority}${suffix}`);
      } catch {
        throw databaseError('DATABASE_URL must be a valid URL', 'DATABASE_URL_INVALID');
      }
      if (!parsed.hostname) {
        throw databaseError('DATABASE_URL must contain a connection host', 'DATABASE_URL_INVALID');
      }
    } else if (protocol === 'mongodb+srv:') {
      throw databaseError('mongodb+srv URLs must contain exactly one host', 'DATABASE_URL_INVALID');
    }
  } else {
    const localPath = suffix.split(/[?#]/, 1)[0];
    const validLocalUri = LOCAL_URI_SCHEMES.has(protocol)
      && connectionString.startsWith('/')
      && localPath.length > 1;
    if (!validLocalUri) {
      throw databaseError('DATABASE_URL must contain a connection host', 'DATABASE_URL_INVALID');
    }
    try {
      parsed = new URL(`${protocol}//${authority}${suffix}`);
    } catch {
      throw databaseError('DATABASE_URL must be a valid URL', 'DATABASE_URL_INVALID');
    }
  }

  return {
    protocol,
    hosts,
    host: hosts.length === 1 ? hosts[0] : undefined,
    parsed,
  };
}

function readOptionalFile(filePath) {
  if (!filePath) return undefined;
  try {
    return fs.readFileSync(filePath);
  } catch {
    throw databaseError('A database TLS file could not be read', 'DATABASE_TLS_FILE_INVALID');
  }
}

function resolvedTlsValue(pem, filePath) {
  if (pem) return pem;
  return readOptionalFile(filePath);
}

function hasTlsMaterial(value) {
  if (Buffer.isBuffer(value)) return value.length > 0;
  return typeof value === 'string' && value.trim().length > 0;
}

function cloneTlsOptions(tls) {
  const copyValue = (value) => (Buffer.isBuffer(value) ? Buffer.from(value) : value);
  return {
    ...tls,
    ca: copyValue(tls.ca),
    cert: copyValue(tls.cert),
    key: copyValue(tls.key),
  };
}

function cloneConfig(config) {
  return {
    ...config,
    tls: cloneTlsOptions(config.tls),
  };
}

function buildDatabaseConnectionConfig(env) {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) {
    throw databaseError('DATABASE_URL is required', 'DATABASE_URL_MISSING');
  }

  const database = parseDatabaseUrl(databaseUrl);
  const minVersion = env.DB_TLS_MIN_VERSION || 'TLSv1.3';
  if (!TLS_MIN_VERSIONS.has(minVersion)) {
    throw databaseError('DB_TLS_MIN_VERSION is unsupported', 'DATABASE_TLS_MIN_VERSION_INVALID');
  }

  const rejectUnauthorized = env.DB_TLS_REJECT_UNAUTHORIZED !== 'false';
  const ca = resolvedTlsValue(env.DB_TLS_CA_PEM, env.DB_TLS_CA_FILE);
  const cert = resolvedTlsValue(env.DB_TLS_CERT_PEM, env.DB_TLS_CERT_FILE);
  const key = resolvedTlsValue(env.DB_TLS_KEY_PEM, env.DB_TLS_KEY_FILE);

  if ((cert !== undefined || key !== undefined)
    && (!hasTlsMaterial(cert) || !hasTlsMaterial(key))) {
    throw databaseError(
      'Database TLS certificate and key must both be non-empty',
      'DATABASE_TLS_CERT_PAIR_INVALID',
    );
  }

  const defaultServername = database.host && !isIP(database.host)
    ? database.host
    : undefined;

  return {
    url: databaseUrl,
    host: database.host,
    hosts: database.hosts,
    protocol: database.protocol.slice(0, -1),
    tls: {
      rejectUnauthorized,
      minVersion,
      servername: env.DB_TLS_SERVERNAME || defaultServername,
      ca,
      cert,
      key,
    },
  };
}

function getProcessEnvConfig() {
  const cacheKey = JSON.stringify(CACHE_ENV_KEYS.map((key) => envValue(process.env[key])));
  if (cacheKey !== processEnvCacheKey) {
    processEnvCacheKey = cacheKey;
    try {
      processEnvCache = { config: buildDatabaseConnectionConfig(process.env) };
    } catch (error) {
      processEnvCache = { error };
    }
  }
  if (processEnvCache.error) {
    throw databaseError(processEnvCache.error.message, processEnvCache.error.code);
  }
  return cloneConfig(processEnvCache.config);
}

function envValue(value) {
  return value === undefined ? null : value;
}

export function clearDatabaseConnectionConfigCache() {
  processEnvCacheKey = undefined;
  processEnvCache = undefined;
}

export function redactDatabaseUrl(databaseUrl) {
  if (!databaseUrl) return null;

  const match = /^([a-z][a-z\d+.-]*:\/\/)([^/?#]*)([^?#]*)(\?[^#]*)?(?:#.*)?$/i.exec(databaseUrl);
  if (!match) return '[INVALID_DATABASE_URL]';

  const [, prefix, authority, pathname, query = ''] = match;
  const scheme = prefix.slice(0, -2).toLowerCase();
  if (scheme === 'sqlserver:' || scheme === 'mssql:') {
    return `${prefix}[REDACTED]`;
  }

  const atIndex = authority.lastIndexOf('@');
  const safeAuthority = atIndex === -1
    ? authority
    : `REDACTED:REDACTED@${authority.slice(atIndex + 1)}`;
  const params = new URLSearchParams(query.slice(1));
  for (const key of params.keys()) {
    if (SECRET_PARAMETER.test(key)) params.set(key, 'REDACTED');
  }
  const safeQuery = params.size > 0 ? `?${params.toString()}` : '';
  return `${prefix}${safeAuthority}${pathname}${safeQuery}`;
}

export function getDatabaseConnectionConfig(env = process.env) {
  if (env === process.env) return getProcessEnvConfig();
  return buildDatabaseConnectionConfig(env);
}

export function getDatabaseTlsOptionsForHost(config, selectedHost) {
  const host = String(selectedHost).replace(/^\[|\]$/g, '');
  if (!config?.tls || !config.hosts?.includes(host)) {
    throw databaseError('Selected database host is not in the connection URL', 'DATABASE_TLS_HOST_INVALID');
  }

  const tls = cloneTlsOptions(config.tls);
  if (!tls.servername && !isIP(host)) tls.servername = host;
  return tls;
}

export function getDatabaseConnectionStatus(env = process.env) {
  const unconfiguredStatus = {
    configured: false,
    tlsConfigurationPrepared: false,
    tlsEnabled: null,
    certificateVerification: null,
    certificateVerificationConfigured: null,
    quantumResistance: 'PQC_NOT_NEGOTIATED',
  };

  try {
    const config = getDatabaseConnectionConfig(env);
    return {
      configured: true,
      tlsConfigurationPrepared: true,
      tlsEnabled: null,
      certificateVerification: null,
      certificateVerificationConfigured: config.tls.rejectUnauthorized,
      quantumResistance: 'PQC_NOT_NEGOTIATED',
    };
  } catch {
    return unconfiguredStatus;
  }
}
