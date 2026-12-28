import { createHash } from 'node:crypto';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

export function validateFlag(flag) {
  if (!flag || typeof flag.key !== 'string' || !/^[a-z][a-z0-9-]*$/.test(flag.key)) throw new TypeError('flag key must use lowercase letters, digits, and hyphens');
  if (typeof flag.enabled !== 'boolean') throw new TypeError('enabled must be boolean');
  if (typeof flag.rollout !== 'number' || flag.rollout < 0 || flag.rollout > 100) throw new RangeError('rollout must be between 0 and 100');
  if (flag.allowUsers && !Array.isArray(flag.allowUsers)) throw new TypeError('allowUsers must be an array');
  if (flag.denyUsers && !Array.isArray(flag.denyUsers)) throw new TypeError('denyUsers must be an array');
  return flag;
}

export function bucket(key, userId) {
  const hash = createHash('sha256').update(`${key}:${userId}`).digest();
  return hash.readUInt32BE(0) / 0x100000000 * 100;
}

export function evaluate(flag, { userId } = {}) {
  validateFlag(flag);
  if (!flag.enabled) return { enabled: false, reason: 'disabled' };
  if (userId && flag.denyUsers?.includes(userId)) return { enabled: false, reason: 'denied' };
  if (userId && flag.allowUsers?.includes(userId)) return { enabled: true, reason: 'allowed' };
  if (!userId) return { enabled: false, reason: 'user required' };
  const enabled = bucket(flag.key, userId) < flag.rollout;
  return { enabled, reason: enabled ? 'rollout' : 'outside rollout' };
}

export class FlagStore {
  constructor(file) { this.file = file; this.flags = new Map(); this.chain = Promise.resolve(); }
  async load() {
    try { this.flags = new Map(JSON.parse(await readFile(this.file, 'utf8')).map(flag => [flag.key, validateFlag(flag)])); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    return this;
  }
  list() { return [...this.flags.values()].sort((a, b) => a.key.localeCompare(b.key)); }
  put(flag) {
    validateFlag(flag);
    const task = this.chain.then(async () => {
      const next = new Map(this.flags);
      next.set(flag.key, structuredClone(flag));
      await mkdir(dirname(this.file), { recursive: true });
      const temp = `${this.file}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(temp, JSON.stringify([...next.values()], null, 2));
      await rename(temp, this.file);
      this.flags = next;
      return next.get(flag.key);
    });
    this.chain = task.catch(() => {});
    return task;
  }
}
