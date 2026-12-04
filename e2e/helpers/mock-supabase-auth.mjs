#!/usr/bin/env node
/**
 * Local-only Supabase Auth stub for deterministic Playwright E2E tests.
 * Listens strictly on 127.0.0.1 (never 0.0.0.0).
 * Supports real @supabase/ssr cookie signIn, getUser, and signOut without
 * weakening middleware.ts or touching any production database.
 */
import http from 'node:http';

const PORT = Number(process.env.MOCK_SUPABASE_PORT || 54399);

function base64Url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

function makeFakeJwt(sub, email) {
  const header = base64Url({ alg: 'HS256', typ: 'JWT' });
  const now = Math.floor(Date.now() / 1000);
  const payload = base64Url({
    aud: 'authenticated',
    exp: now + 3600,
    iat: now,
    sub,
    email,
    role: 'authenticated',
  });
  return `${header}.${payload}.e2e_local_signature`;
}

function parseUserFromToken(token) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (!payload.sub || !payload.email) return null;
    return {
      id: payload.sub,
      aud: 'authenticated',
      role: 'authenticated',
      email: payload.email,
      email_confirmed_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { email: payload.email },
    };
  } catch {
    return null;
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const origin = req.headers.origin || '*';

  const corsHeaders = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version',
    'Access-Control-Allow-Credentials': 'true',
    'Content-Type': 'application/json',
  };

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }

  // Healthcheck
  if (url.pathname === '/health') {
    res.writeHead(200, corsHeaders);
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  // Sign in with password
  if (url.pathname === '/auth/v1/token' && req.method === 'POST') {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(raw || '{}');
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');

        if (!email || password.length < 4 || password === 'wrong-password') {
          res.writeHead(400, corsHeaders);
          res.end(JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials' }));
          return;
        }

        const sub = email.includes('tecnico') ? '00000000-0000-0000-0000-000000000902' : '00000000-0000-0000-0000-000000000901';
        const access_token = makeFakeJwt(sub, email);
        const user = parseUserFromToken(access_token);

        res.writeHead(200, corsHeaders);
        res.end(
          JSON.stringify({
            access_token,
            token_type: 'bearer',
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            refresh_token: 'e2e-refresh-token',
            user,
          })
        );
      } catch {
        res.writeHead(400, corsHeaders);
        res.end(JSON.stringify({ error: 'bad_request' }));
      }
    });
    return;
  }

  // Validate session user (called by Next.js middleware.ts -> supabase.auth.getUser())
  if (url.pathname === '/auth/v1/user' && req.method === 'GET') {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const user = token ? parseUserFromToken(token) : null;
    if (!user) {
      res.writeHead(401, corsHeaders);
      res.end(JSON.stringify({ message: 'Invalid JWT' }));
      return;
    }
    res.writeHead(200, corsHeaders);
    res.end(JSON.stringify(user));
    return;
  }

  // Sign out
  if (url.pathname === '/auth/v1/logout' && req.method === 'POST') {
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }

  res.writeHead(404, corsHeaders);
  res.end(JSON.stringify({ message: 'Not found' }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Mock Supabase Auth listening on http://127.0.0.1:${PORT}`);
});
