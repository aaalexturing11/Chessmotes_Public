// auth.js

/**
 * Authentication & Security Module with OAuth 2.0 + OpenID Connect
 *
 * Security model:
 * 1. Users authenticate via Chess.com OAuth 2.0 + OpenID Connect
 * 2. Server redirects to Chess.com authorization endpoint
 * 3. User grants permission on Chess.com consent screen
 * 4. Server exchanges code for tokens (ID Token, Access Token, Refresh Token)
 * 5. Server validates JWT signature using Chess.com public keys (JWKS)
 * 6. Upon verification, issues app's own JWT token
 * 7. All protected endpoints require valid token
 */

const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { URL } = require('url');
const fs = require('fs');
const path = require('path');

// ==================== OAuth 2.0 Configuration ====================

// Chess.com OAuth endpoints
const CHESS_COM_OAUTH_AUTHORIZE = 'https://oauth.chess.com/authorize';
const CHESS_COM_OAUTH_TOKEN = 'https://oauth.chess.com/token';
const CHESS_COM_JWKS_URL = 'https://oauth.chess.com/certs';

// Application credentials - set via environment variables
const OAUTH_CLIENT_ID = process.env.CHESS_COM_CLIENT_ID || '***';
const OAUTH_CLIENT_SECRET = process.env.CHESS_COM_CLIENT_SECRET || null;

// Construct redirect URI from environment
let OAUTH_REDIRECT_URI = process.env.OAUTH_REDIRECT_URI;
if (!OAUTH_REDIRECT_URI) {
  const baseUrl = process.env.APP_URL || 'http://localhost:3000';
  OAUTH_REDIRECT_URI = `${baseUrl}/auth/callback`;
}

// OAuth scopes
const OAUTH_SCOPES = ['openid', 'profile', 'email'];

// Secret key for signing our own JWTs
const JWT_SECRET = process.env.JWT_SECRET || (() => {
  console.warn('⚠️  WARNING: JWT_SECRET not set in environment variables!');
  console.warn('⚠️  Tokens will be invalid after server restart.');
  console.warn('⚠️  Set JWT_SECRET in .env file for production!');
  return crypto.randomBytes(64).toString('hex');
})();

const TOKEN_EXPIRY = '24h';
const REFRESH_TOKEN_EXPIRY = '30d';

// Rate limiting storage
const rateLimits = new Map();
const RATE_LIMIT_WINDOW = 60 * 1000;
const RATE_LIMIT_MAX = 60;

// Verified sessions
const verifiedSessions = new Map();
const SESSION_EXPIRY = 15 * 60 * 1000; // 15 minutes for OAuth flow

// Store OAuth tokens temporarily (they get stored in chrome.storage by the extension)
const oauthTokens = new Map();
const OAUTH_TOKEN_EXPIRY = 5 * 60 * 1000; // 5 minutes to retrieve the token

// ✅ Persistent OAuth token store (fix for Render sleep/restarts)
const OAUTH_STORE_PATH =
  process.env.OAUTH_STORE_PATH || path.join(__dirname, 'oauth_tokens.json');

function ensureOAuthStoreFile() {
  try {
    if (!fs.existsSync(OAUTH_STORE_PATH)) {
      fs.writeFileSync(OAUTH_STORE_PATH, JSON.stringify({}), 'utf8');
    }
  } catch (e) {
    console.error('❌ Failed to initialize oauth store file:', e.message);
  }
}

function readOAuthStore() {
  ensureOAuthStoreFile();
  try {
    const raw = fs.readFileSync(OAUTH_STORE_PATH, 'utf8');
    if (!raw.trim()) return {};
    return JSON.parse(raw);
  } catch (e) {
    console.error('❌ Failed to read oauth store:', e.message);
    return {};
  }
}

function writeOAuthStore(data) {
  try {
    // atomic-ish write
    const tmp = `${OAUTH_STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, OAUTH_STORE_PATH);
  } catch (e) {
    console.error('❌ Failed to write oauth store:', e.message);
  }
}

function cleanupOAuthStore() {
  const store = readOAuthStore();
  const now = Date.now();
  let changed = false;

  for (const [user, entry] of Object.entries(store)) {
    if (!entry || !entry.expiresAt || entry.expiresAt < now) {
      delete store[user];
      changed = true;
    }
  }

  if (changed) writeOAuthStore(store);
}

// Clean persistent store periodically
setInterval(cleanupOAuthStore, 60 * 1000);

let jwksCache = null;
let jwksCacheExpiry = 0;
const JWKS_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

// ==================== PKCE Implementation ====================

/**
 * Generate PKCE code verifier (43-128 characters)
 * Only [A-Z] / [a-z] / [0-9] / "-" / "." / "_" / "~"
 */
function generateCodeVerifier() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  let verifier = '';
  for (let i = 0; i < 128; i++) {
    verifier += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return verifier;
}

/**
 * Generate PKCE code challenge from verifier
 * Base64UrlEncode(SHA256Hash(code_verifier))
 */
function generateCodeChallenge(verifier) {
  const hash = crypto.createHash('sha256').update(verifier).digest();
  return base64UrlEncode(hash);
}

/**
 * Base64 URL encode (without padding)
 */
function base64UrlEncode(buffer) {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Base64 URL decode
 */
function base64UrlDecode(str) {
  let padded = str + '='.repeat((4 - str.length % 4) % 4);
  return Buffer.from(
    padded.replace(/-/g, '+').replace(/_/g, '/'),
    'base64'
  );
}

// ==================== OAuth Flow ====================

/**
 * Step 1: Generate authorization URL
 * FIXED: Encode sessionId INTO the state parameter
 */
function generateAuthorizationUrl(state = null) {
  if (!OAUTH_CLIENT_ID) {
    throw new Error('CHESS_COM_CLIENT_ID not configured');
  }

  const sessionId = crypto.randomBytes(16).toString('hex');
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = generateCodeChallenge(codeVerifier);

  // IMPORTANT: Encode sessionId into state so we can retrieve it later
  // Format: sessionId:randomState
  const randomState = crypto.randomBytes(8).toString('hex');
  const combinedState = `${sessionId}:${randomState}`;

  const params = new URLSearchParams({
    client_id: OAUTH_CLIENT_ID,
    redirect_uri: OAUTH_REDIRECT_URI,
    response_type: 'code',
    scope: OAUTH_SCOPES.join(' '),
    state: combinedState,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256'
  });

  // Store PKCE verifier in session (associate with sessionId)
  verifiedSessions.set(sessionId, {
    state: combinedState,
    codeVerifier,
    createdAt: Date.now()
  });

  return {
    url: `${CHESS_COM_OAUTH_AUTHORIZE}?${params.toString()}`,
    sessionId,
    state: combinedState
  };
}

/**
 * Step 2: Exchange authorization code for tokens
 * FIXED: Extract sessionId from state parameter
 */
async function exchangeCodeForTokens(code, state, sessionIdFromCookie = null) {
  console.log('🔄 exchangeCodeForTokens called:', {
    hasCode: !!code,
    hasState: !!state,
    sessionIdFromCookie,
    OAUTH_CLIENT_ID: !!OAUTH_CLIENT_ID,
    OAUTH_REDIRECT_URI
  });

  if (!OAUTH_CLIENT_ID) {
    throw new Error('OAuth credentials not configured');
  }

  // Extract sessionId from state (format: sessionId:randomState)
  let sessionId = sessionIdFromCookie;
  if (state && state.includes(':')) {
    sessionId = state.split(':')[0];
    console.log('🔍 Extracted sessionId from state:', sessionId);
  }

  // Session validation
  if (!sessionId) {
    throw new Error('No session ID found');
  }

  const session = verifiedSessions.get(sessionId);
  if (!session) {
    throw new Error('Invalid session - session not found or expired');
  }

  if (session.state !== state) {
    throw new Error('State mismatch - possible CSRF attack');
  }

  try {
    const body = {
      grant_type: 'authorization_code',
      client_id: OAUTH_CLIENT_ID,
      redirect_uri: OAUTH_REDIRECT_URI,
      code: code
    };

    // Add client_secret if available (for confidential clients)
    if (OAUTH_CLIENT_SECRET) {
      body.client_secret = OAUTH_CLIENT_SECRET;
    }

    // Add code_verifier from session (PKCE flow)
    if (session.codeVerifier) {
      body.code_verifier = session.codeVerifier;
      console.log('✅ Added code_verifier from session');
    }

    console.log('📤 Sending token exchange request...');
    const response = await fetch(CHESS_COM_OAUTH_TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body).toString()
    });

    if (!response.ok) {
      const errorBody = await response.text();
      console.error('❌ Token exchange failed:', errorBody);
      throw new Error('Failed to exchange code for tokens');
    }

    const tokenData = await response.json();
    
    // Clean up session
    verifiedSessions.delete(sessionId);
    console.log('🧹 Session cleaned up');

    return {
      id_token: tokenData.id_token,
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
      expires_in: tokenData.expires_in,
      sessionId: sessionId  // Return sessionId for token storage
    };
  } catch (error) {
    console.error('❌ Code exchange error:', error.message);
    throw error;
  }
}

// ==================== JWT Validation ====================

/**
 * Fetch and cache Chess.com JWKS (public keys)
 */
async function getChessComJWKS() {
  const now = Date.now();

  // Return cached JWKS if still valid
  if (jwksCache && now < jwksCacheExpiry) {
    return jwksCache;
  }

  try {
    const response = await fetch(CHESS_COM_JWKS_URL);
    if (!response.ok) {
      throw new Error(`Failed to fetch JWKS: ${response.statusText}`);
    }

    jwksCache = await response.json();
    jwksCacheExpiry = now + JWKS_CACHE_TTL;
    console.log('✅ Chess.com JWKS cached');

    return jwksCache;
  } catch (error) {
    console.error('JWKS fetch error:', error.message);
    throw error;
  }
}

/**
 * Verify ID Token signature using Chess.com public keys
 */
async function verifyIdToken(idToken) {
  try {
    const decoded = jwt.decode(idToken, { complete: true });
    if (!decoded) {
      throw new Error('Invalid token format');
    }

    const { header, payload } = decoded;
    console.log('🔍 ID Token payload:', payload);
    const jwks = await getChessComJWKS();

    // Find the key that matches the token's kid (key ID)
    const key = jwks.keys.find(k => k.kid === header.kid);
    if (!key) {
      throw new Error(`Key not found for kid: ${header.kid}`);
    }

    // Convert JWKS key to PEM format
    const pem = jwksToPEM(key);

    // Verify signature
    jwt.verify(idToken, pem, {
      algorithms: ['RS256'],
      issuer: 'https://oauth.chess.com',
      audience: OAUTH_CLIENT_ID
    });

    return payload;
  } catch (error) {
    console.error('ID Token verification failed:', error.message);
    return null;
  }
}

/**
 * Convert JWKS key to PEM format
 */
function jwksToPEM(jwk) {
  const crypto = require('crypto');

  if (jwk.kty !== 'RSA') {
    throw new Error('Only RSA keys are supported');
  }

  const n = jwk.n;
  const e = jwk.e;

  const key = crypto.createPublicKey({
    key: { n, e, kty: 'RSA' },
    format: 'jwk'
  });

  return key.export({ format: 'pem', type: 'spki' });
}

// ==================== Token Management ====================

/**
 * Generate app's own JWT token
 */
function generateToken(username, chesscomId = null) {
  return jwt.sign(
    { username, chesscomId },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY }
  );
}

/**
 * Generate refresh token
 */
function generateRefreshToken(username) {
  return jwt.sign(
    { username, type: 'refresh' },
    JWT_SECRET,
    { expiresIn: REFRESH_TOKEN_EXPIRY }
  );
}

/**
 * Verify app's JWT token
 */
function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    return null;
  }
}

/**
 * Extract token from Authorization header
 */
function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }
  return null;
}

/**
 * Middleware to verify authentication
 */
function requireAuth(req, res) {
  const token = extractToken(req);
  if (!token) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Authentication required' }));
    return null;
  }

  const payload = verifyToken(token);
  if (!payload) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid or expired token' }));
    return null;
  }

  return payload;
}

// ==================== Rate Limiting ====================

function checkRateLimit(ip) {
  const now = Date.now();
  const record = rateLimits.get(ip);

  if (!record || now > record.resetTime) {
    rateLimits.set(ip, { count: 1, resetTime: now + RATE_LIMIT_WINDOW });
    return true;
  }

  if (record.count >= RATE_LIMIT_MAX) {
    return false;
  }

  record.count++;
  return true;
}

function getClientIP(req) {
  return req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
         req.socket?.remoteAddress ||
         'unknown';
}

function cleanupRateLimits() {
  const now = Date.now();
  for (const [ip, record] of rateLimits.entries()) {
    if (now > record.resetTime) {
      rateLimits.delete(ip);
    }
  }
}

// Cleanup rate limits every minute
setInterval(cleanupRateLimits, 60 * 1000);

// ==================== WebSocket Validation ====================

function validateWebSocketUser(username, roomId, player1, player2, isSpectator) {
  const lowerUsername = username.toLowerCase();

  if (isSpectator && username.startsWith('spectator_')) {
    return { valid: true, role: 'spectator' };
  }

  if (!isSpectator) {
    const lowerP1 = player1?.toLowerCase();
    const lowerP2 = player2?.toLowerCase();

    if (lowerUsername === lowerP1 || lowerUsername === lowerP2) {
      return { valid: true, role: 'player' };
    }

    console.log(`(log.WARNING) Username mismatch: ${username} not in [${player1}, ${player2}]`);
    return { valid: false, reason: 'Username does not match game participants' };
  }

  return { valid: true, role: 'spectator' };
}

// ==================== OAuth Token Storage ====================

/**
 * Store OAuth token temporarily after successful authentication
 * The popup will retrieve this and save to chrome.storage
 *
 * ✅ FIX: also persist to disk so Render sleep/restart doesn't lose it.
 */
function storeOAuthToken(username, token) {
  const key = username.toLowerCase();
  const entry = {
    token,
    storedAt: Date.now(),
    expiresAt: Date.now() + OAUTH_TOKEN_EXPIRY
  };

  // RAM cache
  oauthTokens.set(key, entry);

  // Persistent store
  const store = readOAuthStore();
  store[key] = entry;
  writeOAuthStore(store);

  console.log(`🔐 OAuth token stored for ${username} (expires in 5 min) [persistent]`);
}

/**
 * Retrieve OAuth token
 *
 * ✅ FIX: fallback to disk + DO NOT delete on read.
 * (One-time delete causes popup reload / retries to break.)
 */
function retrieveOAuthToken(username) {
  const key = username.toLowerCase();

  // 1) RAM first
  const inMem = oauthTokens.get(key);
  if (inMem) {
    if (inMem.expiresAt < Date.now()) {
      oauthTokens.delete(key);
    } else {
      return inMem.token;
    }
  }

  // 2) Disk fallback
  const store = readOAuthStore();
  const stored = store[key];
  if (!stored) return null;

  if (stored.expiresAt < Date.now()) {
    delete store[key];
    writeOAuthStore(store);
    return null;
  }

  // refresh RAM cache
  oauthTokens.set(key, stored);

  return stored.token;
}

/**
 * Optional helper: retrieve token metadata (for server.js to return correct expiresAt)
 */
function retrieveOAuthTokenMeta(username) {
  const key = username.toLowerCase();

  const inMem = oauthTokens.get(key);
  if (inMem && inMem.expiresAt >= Date.now()) return inMem;

  const store = readOAuthStore();
  const stored = store[key];
  if (!stored) return null;
  if (stored.expiresAt < Date.now()) {
    delete store[key];
    writeOAuthStore(store);
    return null;
  }
  oauthTokens.set(key, stored);
  return stored;
}

// ==================== OAuth Session Token Storage ====================
// sessionId -> { username, token, storedAt, expiresAt }

function storeOAuthSessionToken(sessionId, username, token, expiresAt) {
  if (!sessionId) return;
  const store = readOAuthStore();
  store[`session:${sessionId}`] = {
    username: username.toLowerCase(),
    token,
    storedAt: Date.now(),
    expiresAt: expiresAt || (Date.now() + OAUTH_TOKEN_EXPIRY)
  };
  writeOAuthStore(store);
  console.log(`🧾 OAuth session token stored for session ${sessionId} (${username})`);
}

function retrieveOAuthSessionToken(sessionId) {
  if (!sessionId) return null;
  const store = readOAuthStore();
  const entry = store[`session:${sessionId}`];
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    delete store[`session:${sessionId}`];
    writeOAuthStore(store);
    return null;
  }
  return entry; // { username, token, expiresAt, ... }
}

// ==================== Exports ====================

module.exports = {
  // OAuth flow
  generateAuthorizationUrl,
  exchangeCodeForTokens,
  verifyIdToken,

  // Token management
  generateToken,
  generateRefreshToken,
  verifyToken,
  extractToken,
  requireAuth,
  storeOAuthSessionToken,
  retrieveOAuthSessionToken,

  // OAuth token storage (temporary + persistent)
  storeOAuthToken,
  retrieveOAuthToken,
  retrieveOAuthTokenMeta,

  // Rate limiting
  checkRateLimit,
  getClientIP,

  // WebSocket
  validateWebSocketUser,

  // Config
  JWT_SECRET,
  OAUTH_CLIENT_ID,
  OAUTH_REDIRECT_URI
};