const SAFE_ID = /^[A-Za-z0-9._-]{1,128}$/;

export function isSafeId(id) {
  return typeof id === 'string' && SAFE_ID.test(id) && id !== '.' && id !== '..';
}

export function assertSafeId(id, label = 'id') {
  if (!isSafeId(id)) throw new Error(`Invalid ${label}`);
  return id;
}
