import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
// Versioned work factor: N=2^15, r=8, p=3, with a bounded memory ceiling.
function scrypt(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCallback(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password, salt);
  return `scrypt-v1:${salt}:${key.toString('hex')}`;
}
export async function verifyPassword(password: string, hash: string) {
  const [version, salt, key] = hash.split(':');
  if (version !== 'scrypt-v1' || !salt || !key) return false;
  const derived = await scrypt(password, salt);
  const expected = Buffer.from(key, 'hex');
  return (
    expected.length === derived.length && timingSafeEqual(expected, derived)
  );
}
