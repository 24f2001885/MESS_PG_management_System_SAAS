import {
  createHash,
  createHmac,
  generateKeyPairSync,
  randomBytes,
  randomInt,
  timingSafeEqual,
  type KeyObject,
} from 'node:crypto';
import argon2 from 'argon2';
import { importPKCS8, importSPKI, jwtVerify, SignJWT } from 'jose';
import { v7 as uuidv7 } from 'uuid';

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456, // 19 MiB (TDR 1.3 Section 6)
  timeCost: 2,
  parallelism: 1,
};

export interface AccessTokenClaims {
  sub: string;
  sid: string;
  adm: boolean;
}

type JwtKey = KeyObject | Awaited<ReturnType<typeof importPKCS8>>;

interface KeyPairCache {
  private_key: JwtKey;
  public_key: JwtKey;
}

let cached_keys: KeyPairCache | null = null;

async function get_eddsa_keys(): Promise<KeyPairCache> {
  if (cached_keys) {
    return cached_keys;
  }

  const priv_pem = process.env.JWT_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  const pub_pem = process.env.JWT_PUBLIC_KEY?.replace(/\\n/g, '\n').trim();

  if (priv_pem && pub_pem) {
    const private_key = await importPKCS8(priv_pem, 'EdDSA');
    const public_key = await importSPKI(pub_pem, 'EdDSA');
    cached_keys = { private_key, public_key };
    return cached_keys;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_PRIVATE_KEY and JWT_PUBLIC_KEY must be set in production.');
  }

  const { privateKey: private_key, publicKey: public_key } = generateKeyPairSync('ed25519');
  cached_keys = { private_key, public_key };
  return cached_keys;
}

export function new_uuidv7(): string {
  return uuidv7();
}

export async function hash_password(plain: string): Promise<string> {
  return argon2.hash(plain, ARGON2_OPTIONS);
}

export async function verify_password(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}

export function generate_otp_code(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function hash_otp_code(phone: string, code: string, secret: string): string {
  return createHmac('sha256', secret).update(`${phone}:${code}`).digest('hex');
}

export function verify_otp_hmac(
  phone: string,
  code: string,
  expected_hex: string,
  secret: string,
): boolean {
  const actual_hex = hash_otp_code(phone, code, secret);
  const actual_buf = Buffer.from(actual_hex, 'hex');
  const expected_buf = Buffer.from(expected_hex, 'hex');
  if (actual_buf.length !== expected_buf.length) {
    return false;
  }
  return timingSafeEqual(actual_buf, expected_buf);
}

export function generate_refresh_token(): string {
  return randomBytes(48).toString('base64url');
}

export function hash_token(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function sign_access_jwt(claims: AccessTokenClaims): Promise<string> {
  const { private_key } = await get_eddsa_keys();
  return new SignJWT({ sid: claims.sid, adm: claims.adm })
    .setProtectedHeader({ alg: 'EdDSA' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(private_key);
}

export async function verify_access_jwt(token: string): Promise<AccessTokenClaims> {
  const { public_key } = await get_eddsa_keys();
  const { payload } = await jwtVerify(token, public_key, { algorithms: ['EdDSA'] });
  if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
    throw new Error('Invalid token claims');
  }
  return {
    sub: payload.sub,
    sid: payload.sid,
    adm: Boolean(payload.adm),
  };
}

export function create_csrf_token(session_id: string, secret: string): string {
  const nonce = randomBytes(16).toString('hex');
  const sig = createHmac('sha256', secret).update(`${session_id}:${nonce}`).digest('hex');
  return `${nonce}.${sig}`;
}

export function verify_csrf_token(session_id: string, token: string, secret: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return false;
  }
  const [nonce, sig] = parts;
  if (!nonce || !sig) {
    return false;
  }
  const expected_sig = createHmac('sha256', secret).update(`${session_id}:${nonce}`).digest('hex');
  const a = Buffer.from(sig, 'hex');
  const b = Buffer.from(expected_sig, 'hex');
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

export function parse_cookies(header: string | undefined): Record<string, string> {
  if (!header) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) {
      continue;
    }
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}
