import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { AddressInfo } from 'node:net';
import { exportJWK, exportSPKI, generateKeyPair, SignJWT, type JWK } from 'jose';
import { createJwtVerifier } from '../src/auth.js';

const issuer = 'https://issuer.test/';
const audience = 'street-test';
let server: HttpServer;
let jwksUrl: URL;
let rsaPrivate: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
let ecPrivate: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
let rsaJwk: JWK;
let rsaPublicPem: string;
let ecJwk: JWK;
let verifier: ReturnType<typeof createJwtVerifier>;

beforeAll(async () => {
  const rsa = await generateKeyPair('RS256');
  const ec = await generateKeyPair('ES256');
  rsaPrivate = rsa.privateKey;
  ecPrivate = ec.privateKey;
  rsaJwk = { ...await exportJWK(rsa.publicKey), kid: 'rsa-key', alg: 'RS256', use: 'sig' };
  rsaPublicPem = await exportSPKI(rsa.publicKey);
  ecJwk = { ...await exportJWK(ec.publicKey), kid: 'ec-key', alg: 'ES256', use: 'sig' };
  server = createHttpServer((request, response) => {
    if (request.url !== '/.well-known/jwks.json') { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ keys: [rsaJwk, ecJwk] }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  jwksUrl = new URL(`http://127.0.0.1:${address.port}/.well-known/jwks.json`);
  verifier = createJwtVerifier({ jwksUrl, issuer, audience });
});
afterAll(async () => { await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); });

async function signed(privateKey: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'], alg: 'RS256' | 'ES256', claims: { sub?: string; iss?: string; aud?: string; exp?: number; kid?: string } = {}): Promise<string> {
  const token = new SignJWT({})
    .setProtectedHeader({ alg, kid: claims.kid ?? (alg === 'RS256' ? 'rsa-key' : 'ec-key') })
    .setIssuer(claims.iss ?? issuer)
    .setAudience(claims.aud ?? audience)
    .setSubject(claims.sub ?? 'auth-user')
    .setIssuedAt();
  return claims.exp === undefined ? token.setExpirationTime('2m').sign(privateKey) : token.setExpirationTime(claims.exp).sign(privateKey);
}

async function expectUnauthenticated(token: string, testVerifier = verifier): Promise<void> {
  await expect(testVerifier.verify(token)).rejects.toMatchObject({ message: 'UNAUTHENTICATED' });
}

describe('JWT verifier', () => {
  it.each([
    ['RS256', async () => signed(rsaPrivate, 'RS256')],
    ['ES256', async () => signed(ecPrivate, 'ES256')],
  ])('accepts valid %s tokens', async (_algorithm, makeToken) => {
    const identity = await verifier.verify(await makeToken());
    expect(identity).toEqual({ userId: 'auth-user', displayName: null });
  });

  it('rejects expired, wrong issuer/audience, missing or empty subject, unknown kid, tampering, none, and HS256 tokens', async () => {
    await expectUnauthenticated(await signed(rsaPrivate, 'RS256', { exp: Math.floor(Date.now() / 1000) - 10 }));
    await expectUnauthenticated(await signed(rsaPrivate, 'RS256', { iss: 'https://wrong.test/' }));
    await expectUnauthenticated(await signed(rsaPrivate, 'RS256', { aud: 'wrong' }));
    await expectUnauthenticated(await signed(rsaPrivate, 'RS256', { sub: '' }));
    const missingSub = await new SignJWT({ iss: issuer, aud: audience, exp: Math.floor(Date.now() / 1000) + 120 }).setProtectedHeader({ alg: 'RS256', kid: 'rsa-key' }).sign(rsaPrivate);
    const missingExp = await new SignJWT({ iss: issuer, aud: audience, sub: 'auth-user' }).setProtectedHeader({ alg: 'RS256', kid: 'rsa-key' }).sign(rsaPrivate);
    await expectUnauthenticated(missingSub);
    await expectUnauthenticated(missingExp);
    await expectUnauthenticated(await signed(rsaPrivate, 'RS256', { kid: 'unknown-key' }));

    const valid = await signed(rsaPrivate, 'RS256');
    const parts = valid.split('.');
    parts[1] = Buffer.from(JSON.stringify({ iss: issuer, aud: audience, sub: 'changed', exp: Math.floor(Date.now() / 1000) + 120 })).toString('base64url');
    await expectUnauthenticated(parts.join('.'));
    const unsigned = `${Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url')}.${Buffer.from(JSON.stringify({ iss: issuer, aud: audience, sub: 'auth-user', exp: Math.floor(Date.now() / 1000) + 120 })).toString('base64url')}.`;
    await expectUnauthenticated(unsigned);
    const hmac = await new SignJWT({ iss: issuer, aud: audience, sub: 'auth-user', exp: Math.floor(Date.now() / 1000) + 120 })
      .setProtectedHeader({ alg: 'HS256', kid: 'rsa-key' }).sign(new TextEncoder().encode(rsaPublicPem));
    await expectUnauthenticated(hmac);
  });

  it('rejects when the JWKS endpoint is unavailable', async () => {
    const deadServer = createHttpServer();
    await new Promise<void>((resolve) => deadServer.listen(0, '127.0.0.1', resolve));
    const address = deadServer.address() as AddressInfo;
    await new Promise<void>((resolve, reject) => deadServer.close((error) => error ? reject(error) : resolve()));
    const down = createJwtVerifier({ jwksUrl: new URL(`http://127.0.0.1:${address.port}/jwks`), issuer, audience });
    await expectUnauthenticated(await signed(rsaPrivate, 'RS256'), down);
  });

  it('does not log successful or failed token text', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const success = await signed(rsaPrivate, 'RS256');
    const failure = 'sensitive-invalid-token';
    await verifier.verify(success);
    await expectUnauthenticated(failure);
    expect(spy.mock.calls.flat().join(' ')).not.toContain(success);
    expect(spy.mock.calls.flat().join(' ')).not.toContain(failure);
    spy.mockRestore();
  });
});
