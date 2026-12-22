/* The pair of keys that says a notification comes from this server (VAPID, RFC 8292). Only the private half is kept, in
   Google Secret Manager (scripts/deploy-server.js makes it once); the public half is worked out from it. Replacing the
   pair would silence every device for good. */
import {createECDH} from 'node:crypto';

export interface PushKeys {
  publicKey: string;
  privateKey: string;
}

/** 32 bytes, base64url: what the secret holds */
export function createPrivateKey(): string {
  const curve = createECDH('prime256v1');
  curve.generateKeys();
  // a key that starts with zeros comes out shorter
  const key = curve.getPrivateKey();
  return Buffer.concat([Buffer.alloc(32 - key.length), key]).toString('base64url');
}

/** null without a usable key: the server then sends nothing. Never says what the key was. */
export function keysFrom(secret: string | undefined): PushKeys | null {
  const privateKey = secret?.trim();
  if (!privateKey) return null;
  try {
    if (!/^[\w-]{43}$/.test(privateKey)) throw new Error('it is not 32 bytes in base64url');
    const curve = createECDH('prime256v1');
    curve.setPrivateKey(Buffer.from(privateKey, 'base64url'));
    return {publicKey: curve.getPublicKey().toString('base64url'), privateKey};
  } catch {
    console.error('PUSH_PRIVATE_KEY is not a key: no notifications are sent');
    return null;
  }
}
