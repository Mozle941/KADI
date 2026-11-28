import { createServer } from 'node:http';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';

const port = Number(process.env.PORT ?? 8080);
const issuer = process.env.JWT_ISSUER ?? `http://jwks-stub:${port}`;
const audience = process.env.JWT_AUDIENCE ?? 'street-e2e';
const { publicKey, privateKey } = await generateKeyPair('RS256');
const publicJwk = await exportJWK(publicKey);
publicJwk.kid = 'street-e2e-key';
publicJwk.alg = 'RS256';
publicJwk.use = 'sig';

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
  response.setHeader('content-type', 'application/json');
  response.setHeader('cache-control', 'no-store');
  if (request.method === 'GET' && url.pathname === '/health') {
    response.writeHead(200).end(JSON.stringify({ status: 'ok' }));
    return;
  }
  if (request.method === 'GET' && url.pathname === '/jwks.json') {
    response.writeHead(200).end(JSON.stringify({ keys: [publicJwk] }));
    return;
  }
  if (request.method === 'POST' && url.pathname === '/token') {
    let body = '';
    for await (const chunk of request) {
      body += chunk;
      if (body.length > 8192) {
        response.writeHead(413).end(JSON.stringify({ error: 'request too large' }));
        return;
      }
    }
    try {
      const input = JSON.parse(body || '{}');
      if (typeof input.sub !== 'string' || input.sub.trim() === '') {
        response.writeHead(400).end(JSON.stringify({ error: 'sub is required' }));
        return;
      }
      const now = Math.floor(Date.now() / 1000);
      const token = await new SignJWT({})
        .setProtectedHeader({ alg: 'RS256', kid: publicJwk.kid, typ: 'JWT' })
        .setIssuer(typeof input.iss === 'string' ? input.iss : issuer)
        .setAudience(typeof input.aud === 'string' ? input.aud : audience)
        .setSubject(input.sub)
        .setIssuedAt(now)
        .setExpirationTime(typeof input.exp === 'number' ? input.exp : now + 3600)
        .sign(privateKey);
      response.writeHead(200).end(JSON.stringify({ token }));
    } catch {
      response.writeHead(400).end(JSON.stringify({ error: 'invalid request' }));
    }
    return;
  }
  response.writeHead(404).end(JSON.stringify({ error: 'not found' }));
});
server.listen(port, '0.0.0.0');
