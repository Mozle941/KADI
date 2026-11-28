import { createRemoteJWKSet, jwtVerify, type JWTVerifyOptions } from 'jose';
import type { AuthIdentity, AuthVerifier } from './types.js';

export function createJwtVerifier(options: { jwksUrl: URL; issuer: string; audience: string }): AuthVerifier {
  const jwks = createRemoteJWKSet(options.jwksUrl);
  const verifyOptions: JWTVerifyOptions = {
    algorithms: ['RS256', 'ES256'],
    issuer: options.issuer,
    audience: options.audience,
    requiredClaims: ['iss', 'aud', 'exp', 'sub'],
    clockTolerance: 5,
  };
  return {
    async verify(token: string): Promise<AuthIdentity> {
      try {
        const { payload } = await jwtVerify(token, jwks, verifyOptions);
        if (typeof payload.sub !== 'string' || payload.sub.trim().length === 0) throw new Error('Invalid subject');
        return { userId: payload.sub, displayName: null };
      } catch {
        throw new Error('UNAUTHENTICATED');
      }
    },
  };
}
