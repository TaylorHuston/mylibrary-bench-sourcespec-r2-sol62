import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const deriveKey = promisify(scrypt);
const keyLength = 64;
const dummyHash = `${"0".repeat(32)}:${"0".repeat(keyLength * 2)}`;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = (await deriveKey(password, salt, keyLength)) as Buffer;
  return `${salt}:${key.toString("hex")}`;
}

export async function matchesPassword(password: string, hash?: string): Promise<boolean> {
  // Do the same derivation even when there is no matching account.
  const [salt, hex] = (hash ?? dummyHash).split(":");
  const key = (await deriveKey(password, salt, keyLength)) as Buffer;
  return timingSafeEqual(key, Buffer.from(hex, "hex")) && hash !== undefined;
}
