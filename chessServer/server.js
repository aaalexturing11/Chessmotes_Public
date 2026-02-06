// server.js

// Load environment variables
require('dotenv').config();

const http = require('http');
const WebSocket = require('ws');
const { MongoClient, ServerApiVersion } = require('mongodb');
const fs = require('fs');
const path = require('path');
const analytics = require('./analytics');
const auth = require('./auth');

// ==================== Environment Validation ====================
const requiredEnvVars = [
  'JWT_SECRET',
  'CHESS_COM_CLIENT_ID',
  'EXTENSION_ID'
];

const missingEnvVars = requiredEnvVars.filter(varName => !process.env[varName]);
if (missingEnvVars.length > 0) {
  console.error('❌ FATAL: Missing required environment variables:');
  missingEnvVars.forEach(varName => {
    console.error(`   - ${varName}`);
  });
  console.error('\n📋 Copy .env.example to .env and fill in your credentials:');
  console.error('   cp .env.example .env\n');
  process.exit(1);
}

// ==================== Configuration ====================
const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0'; // Forzar siempre 0.0.0.0 para Render
const NODE_ENV = process.env.NODE_ENV || 'development';
const DATABASE_PATH = process.env.DATABASE_PATH || path.join(__dirname, 'database.json');
const ANALYTICS_PATH = process.env.ANALYTICS_PATH || path.join(__dirname, 'analytics.json');
const ASSETS_PATH = path.join(__dirname, 'assets');

const VALID_EMOTE_IDS = new Set([
  'emote1','emote2','emote3','emote4','emote5','emote6',
  'emote7','emote8','emote9','emote10','emote11','emote12',
  'emote13','emote14','emote15'
]);

// ==================== MongoDB Setup ====================
const uri = process.env.MONGO_URI;
const client = new MongoClient(uri, {
  serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true }
});
let emoteCollection;

async function connectMongo() {
  try {
    await client.connect();
    console.log('🟢 Connected to MongoDB Atlas');
    const db = client.db('chessmotes');
    emoteCollection = db.collection('emotes');
  } catch (err) {
    console.error('⚠️ Could not connect to MongoDB. Server will run without database persistence.', err.message);
  }
}

// ==================== Database Functions ====================
const readDb = () => {
  return new Promise((resolve, reject) => {
    fs.readFile(DATABASE_PATH, 'utf8', (err, data) => {
      if (err) {
        if (err.code === 'ENOENT') {
          console.log('📖 database.json not found, will create a new one.');
          return resolve({ players: {} });
        }
        return reject(err);
      }
      if (!data.trim()) {
        console.log('📖 database.json is empty, initializing.');
        return resolve({ players: {} });
      }
      try {
        resolve(JSON.parse(data));
      } catch (parseError) {
        console.error('❌ Error parsing database.json. Backing up and starting fresh.', parseError);
        const backupPath = `${DATABASE_PATH}.${Date.now()}.bak`;
        fs.rename(DATABASE_PATH, backupPath, (backupErr) => {
          if (backupErr) {
            console.error('❌ Failed to backup corrupted database file.', backupErr);
          } else {
            console.log(`📦 Corrupted database backed up to ${backupPath}`);
          }
        });
        resolve({ players: {} });
      }
    });
  });
};

const writeDb = (data) => {
  return new Promise((resolve, reject) => {
    fs.writeFile(DATABASE_PATH, JSON.stringify(data, null, 2), 'utf8', (err) => {
      if (err) {
        console.error('❌ DB write failed:', err.message);
        return reject(err);
      }
      console.log('💾 DB saved');
      resolve();
    });
  });
};

const addPlayerToDb = async (username) => {
  try {
    const lowerUsername = username.toLowerCase();
    const db = await readDb();
    if (!db.players[lowerUsername]) {
      console.log(`➕ "${lowerUsername}" not in DB → adding with default emotes`);

      const defaultEmotes = [
        { id: 'emote1', type: 'png' },
        { id: 'emote2', type: 'png' },
        { id: 'emote3', type: 'png' },
        { id: 'emote4', type: 'png' },
        { id: 'emote5', type: 'gif' },
        { id: 'emote6', type: 'mp4', hasAudio: true }
      ];

      db.players[lowerUsername] = {
        defaultEmotes: defaultEmotes,
        allEmotes: [...defaultEmotes]
      };
      await writeDb(db);
    }

    const playerData = db.players[lowerUsername];
    return {
      defaultEmotes: playerData.defaultEmotes,
      allEmotes: playerData.allEmotes
    };
  } catch (error) {
    console.error('(log.ERROR) addPlayerToDb error:', error.message);
    return null;
  }
};

const unlockEmote = async (username, emoteId) => {
  try {
    const db = await readDb();
    const player = db.players[username];
    if (!player) return false;

    if (player.unlockedEmotes && player.unlockedEmotes.some(e => e.id === emoteId)) return true;

    const emote = db.availableEmotes && db.availableEmotes.premium && db.availableEmotes.premium.find(e => e.id === emoteId);
    if (!emote) return false;

    if (player.points < emote.price) return false;

    player.points -= emote.price;
    if (!player.unlockedEmotes) player.unlockedEmotes = [];
    player.unlockedEmotes.push({
      id: emoteId,
      purchaseDate: new Date().toISOString()
    });

    await writeDb(db);
    return true;
  } catch (error) {
    console.error('❌ Error unlocking emote:', error);
    return false;
  }
};

// ==================== HTTP Server ====================
const server = http.createServer((req, res) => {
      // Endpoint para obtener la extension ID (solo para desarrollo)
      if (req.method === 'GET' && req.url.startsWith('/extension-id')) {
        // Puedes poner aquí tu EXTENSION_ID manualmente o leerlo de una variable de entorno
        const EXTENSION_ID = process.env.EXTENSION_ID || '***';
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ extensionId: EXTENSION_ID }));
        return;
      }
    // Health check endpoint
    if (req.method === 'GET' && (req.url === '/' || req.url === '/health')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', time: new Date().toISOString() }));
      return;
    }
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');

  const clientIP = auth.getClientIP(req);
  console.log(`📥 ${req.method} ${req.url} from ${clientIP}`);

  // Rate limiting
  if (!auth.checkRateLimit(clientIP)) {
    res.writeHead(429, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Too many requests. Please slow down.' }));
    return;
  }

  // Handle preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // ==================== Authentication Endpoints ====================

  // POST /auth/verify
  if (req.method === 'POST' && req.url === '/auth/verify') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const { username } = JSON.parse(body);

        if (!username) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Username required' }));
          return;
        }

        const token = auth.generateToken(username.toLowerCase());

        console.log(`✅ Authenticated: ${username}`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          success: true,
          token,
          username: username.toLowerCase()
        }));
      } catch (error) {
        console.error('Auth error:', error);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Authentication failed' }));
      }
    });
    return;
  }

  // GET /auth/validate
  if (req.method === 'GET' && req.url === '/auth/validate') {
    const user = auth.requireAuth(req, res);
    if (!user) return;

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ valid: true, username: user.username }));
    return;
  }

  // ==================== OAuth Flow Endpoints ====================

  // GET /auth/login
  if (req.method === 'GET' && req.url.startsWith('/auth/login')) {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const format = url.searchParams.get('format');

    const authUrlObj = auth.generateAuthorizationUrl();
    const authUrl = authUrlObj.url || authUrlObj;
    const sessionId = authUrlObj.sessionId;

    console.log('🔐 Redirecting to Chess.com OAuth, sessionId:', sessionId);

    if (format === 'json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ authUrl, sessionId }));
      return;
    }

    res.writeHead(302, {
      'Location': authUrl,
      'Set-Cookie': `sessionId=${sessionId}; Path=/; Max-Age=3600; HttpOnly`
    });
    res.end();
    return;
  }

  // GET /auth/callback
  if (req.method === 'GET' && req.url.startsWith('/auth/callback')) {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const code = url.searchParams.get('code');
    const error = url.searchParams.get('error');
    const state = url.searchParams.get('state');

    if (error) {
      console.log('❌ OAuth error:', error);
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<h1>Authorization Failed</h1><p>${error}</p><a href="/">Back</a>`);
      return;
    }

    if (!code) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'No authorization code' }));
      return;
    }

    if (!state) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'No state parameter' }));
      return;
    }

    (async () => {
      try {
        const cookies = req.headers.cookie || '';
        const sessionIdMatch = cookies.match(/sessionId=([^;]+)/);
        const sessionIdFromCookie = sessionIdMatch ? sessionIdMatch[1] : null;

        console.log('🔑 OAuth callback with code and state:', {
          code: code.substring(0, 20) + '...',
          state: state.substring(0, 30) + '...',
          cookieSessionId: sessionIdFromCookie
        });

        const tokens = await auth.exchangeCodeForTokens(code, state, sessionIdFromCookie);

        console.log('✅ Tokens received:', {
          id_token: !!tokens.id_token,
          access_token: !!tokens.access_token,
          sessionId: tokens.sessionId
        });

        const user = await auth.verifyIdToken(tokens.id_token);

        if (!user) {
          throw new Error('Invalid ID token or unable to extract user info');
        }

        const username = user.preferred_username || user.username || user.sub || user.email || user.name;
        if (!username) {
          console.error('❌ Token claims:', user);
          throw new Error('No username found in token');
        }

        const token = auth.generateToken(username.toLowerCase());

        auth.storeOAuthToken(username, token);

        const sessionId = tokens.sessionId;
        if (sessionId) {
          auth.storeOAuthSessionToken(
            sessionId,
            username,
            token,
            Date.now() + 5 * 60 * 1000
          );
        }

        console.log(`✅ OAuth successful for: ${username}, sessionId: ${sessionId}`);

        // Redirect to extension's oauth-success.html with username
        const extensionId = process.env.EXTENSION_ID;
        console.log('DEBUG EXTENSION_ID:', extensionId || '(NOT SET)');
        
        if (!extensionId) {
          console.error('❌ EXTENSION_ID not set in environment variables!');
          // Show helpful error page instead of crashing
          res.writeHead(500, { 'Content-Type': 'text/html' });
          res.end(`
            <h1>Server Configuration Error</h1>
            <p>EXTENSION_ID environment variable is not set.</p>
            <p>Please add EXTENSION_ID to your Render environment variables.</p>
            <p>Your extension ID is: <code>***</code></p>
            <p><a href="/">Back to home</a></p>
          `);
          return;
        }
        
        // Build query string with all relevant params
        const params = {
          username: username,
          sessionId: tokens.sessionId,
          token: token
        };
        const query = Object.keys(params)
          .filter(k => params[k] !== undefined && params[k] !== null)
          .map(k => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`)
          .join('&');
        // Redirect to finish.html with extensionId and params
        const finishUrl = `/chessChat/finish.html?extensionId=${encodeURIComponent(extensionId)}${query ? '&' + query : ''}`;
        console.log('🔀 Redirecting to:', finishUrl);
        res.writeHead(302, {
          'Location': finishUrl,
          'Set-Cookie': 'sessionId=; Path=/; Max-Age=0; HttpOnly'
        });
        res.end();
      } catch (error) {
        console.error('❌ OAuth exchange failed:', error.message);
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`<h1>Authentication Failed</h1><p>${error.message}</p><a href="/">Back</a>`);
      }
    })();
    return;
  }

  // GET /auth/get-token
  if (req.method === 'GET' && req.url.startsWith('/auth/get-token')) {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const username = url.searchParams.get('username');
    const sessionId = url.searchParams.get('sessionId');

    if (sessionId) {
      const entry = auth.retrieveOAuthSessionToken(sessionId);
      if (!entry) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'No token found for session or token expired' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        username: entry.username,
        token: entry.token,
        expiresAt: entry.expiresAt
      }));
      return;
    }

    if (!username) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Missing username or sessionId parameter' }));
      return;
    }

    const meta = auth.retrieveOAuthTokenMeta(username);
    if (!meta) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'No token found or token expired' }));
      return;
    }

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      username: username.toLowerCase(),
      token: meta.token,
      expiresAt: meta.expiresAt
    }));
    return;
  }

  // ==================== Protected Endpoints ====================

  // POST /player/:username/emotes
  const playerEmotesMatch = req.url.match(/^\/player\/([^/]+)\/emotes$/);
  if (req.method === 'POST' && playerEmotesMatch) {
    const targetUsername = decodeURIComponent(playerEmotesMatch[1]).toLowerCase();

    const user = auth.requireAuth(req, res);
    if (!user) return;

    if (user.username !== targetUsername) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Cannot modify another user\'s emotes' }));
      return;
    }

    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const { defaultEmotes } = JSON.parse(body);

        if (!Array.isArray(defaultEmotes)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'defaultEmotes must be an array' }));
          return;
        }

        const db = await readDb();

        if (!db.players[targetUsername]) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Player not found' }));
          return;
        }

        db.players[targetUsername].defaultEmotes = defaultEmotes;
        await writeDb(db);

        console.log(`✅ Updated default emotes for ${targetUsername}:`, defaultEmotes.map(e => e.id));

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, defaultEmotes }));
      } catch (error) {
        console.error('❌ Error updating emotes:', error);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

  // GET /player/:username
  const playerDataMatch = req.url.match(/^\/player\/([^/]+)$/);
  if (req.method === 'GET' && playerDataMatch) {
    const targetUsername = decodeURIComponent(playerDataMatch[1]).toLowerCase();

    const user = auth.requireAuth(req, res);
    if (!user) return;

    if (user.username !== targetUsername) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Cannot access another user\'s data' }));
      return;
    }

    readDb().then(db => {
      const player = db.players[targetUsername];
      if (!player) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Player not found' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(player));
    }).catch(error => {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    });
    return;
  }

  // ==================== Public Endpoints ====================

  // POST /users/check - Check which users have Chessmotes
  if (req.method === 'POST' && req.url === '/users/check') {
    let body = '';
    req.on('data', chunk => { body += chunk.toString(); });
    req.on('end', async () => {
      try {
        const { usernames } = JSON.parse(body);
        
        if (!Array.isArray(usernames)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'usernames must be an array' }));
          return;
        }

        // Limit to 100 usernames per request
        const limitedUsernames = usernames.slice(0, 100).map(u => u.toLowerCase());
        
        const db = await readDb();
        const chessmotesUsers = limitedUsernames.filter(username => 
          db.players && db.players[username]
        );

        console.log(`🔍 Checked ${limitedUsernames.length} users, ${chessmotesUsers.length} have Chessmotes`);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ users: chessmotesUsers }));
      } catch (error) {
        console.error('❌ Error checking users:', error);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
    return;
  }

    // GET /privacy → Privacy Policy (Chrome Web Store)
  if (req.method === 'GET' && req.url === '/privacy') {
    const privacyPath = path.join(__dirname, 'privacy.html');

    fs.readFile(privacyPath, 'utf8', (err, data) => {
      if (err) {
        console.error('❌ privacy.html not found:', privacyPath);
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Privacy Policy not available');
        return;
      }

      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=86400'
      });
      res.end(data);
    });
    return;
  }


  if (req.method === 'GET') {
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ChessEmotes Server Running');
      return;
    }

    // Serve chessChat/finish.html for OAuth flow
    if (req.url.startsWith('/chessChat/finish.html')) {
      const finishPath = path.join(__dirname, '../chessChat/finish.html');
      fs.readFile(finishPath, (err, data) => {
        if (err) {
          console.error('❌ finish.html not found:', finishPath);
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(data);
      });
      return;
    }

    if (req.url.startsWith('/assets/')) {
      const filePath = path.join(ASSETS_PATH, path.basename(req.url));
      fs.readFile(filePath, (err, data) => {
        if (err) {
          console.error('❌ Asset not found:', filePath);
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const ext = path.extname(filePath);
        const contentType = {
          '.png': 'image/png',
          '.gif': 'image/gif',
          '.mp4': 'video/mp4',
          '.webm': 'video/webm'
        }[ext] || 'application/octet-stream';

        res.writeHead(200, { 'Content-Type': contentType });
        res.end(data);
      });
      return;
    }

    const playerEmotesGetMatch = req.url.match(/^\/player\/([^/]+)\/emotes$/);
    if (playerEmotesGetMatch) {
      const targetUsername = decodeURIComponent(playerEmotesGetMatch[1]).toLowerCase();
      readDb().then(db => {
        const player = db.players[targetUsername];
        if (!player) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ defaultEmotes: [], allEmotes: [] }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          defaultEmotes: player.defaultEmotes,
          allEmotes: player.allEmotes || player.defaultEmotes
        }));
      }).catch(error => {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      });
      return;
    }

    if (req.url === '/analytics') {
      const stats = analytics.getGlobalStats();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(stats, null, 2));
      return;
    }

    if (req.url === '/analytics/leaderboard') {
      const leaderboard = analytics.getLeaderboard(20);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(leaderboard, null, 2));
      return;
    }

    if (req.url.startsWith('/analytics/user/')) {
      const username = decodeURIComponent(req.url.replace('/analytics/user/', ''));
      const userStats = analytics.getUserStats(username);
      if (userStats) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(userStats, null, 2));
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'User not found' }));
      }
      return;
    }
  }

  // WebSocket upgrade
  if (req.headers.upgrade && req.headers.upgrade.toLowerCase() === 'websocket') {
    return;
  }

  // 404
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not Found');
});

// ==================== WebSocket ====================
const wss = new WebSocket.Server({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  console.log(`🔌 WebSocket upgrade request from ${request.socket.remoteAddress}`);
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit('connection', ws, request);
  });
});

const rooms = new Map();

wss.on('connection', (ws) => {
  console.log('🟢 New WebSocket connection');
  let roomId = null;
  let username = null;
  let isValidated = false;

  ws.on('message', async (data) => {
    try {
      const msg = JSON.parse(data);
      console.log('📨 Received:', msg.type, msg.username || '', msg.roomId || '');

      if (msg.type === 'unlockEmote') {
        const success = await unlockEmote(username, msg.emoteId);
        ws.send(JSON.stringify({
          type: 'unlockResult',
          success,
          emoteId: msg.emoteId
        }));
        return;
      }

      if (msg.type === 'register') {
        roomId = msg.roomId;
        username = msg.username?.toLowerCase();
        const player1 = msg.opponent?.toLowerCase();
        const player2 = msg.player2?.toLowerCase();

        const validation = auth.validateWebSocketUser(
          username,
          roomId,
          msg.isSpectator ? msg.player1?.toLowerCase() : username,
          msg.isSpectator ? msg.player2?.toLowerCase() : player1,
          msg.isSpectator
        );

        if (!validation.valid) {
          console.log(`⚠️ WebSocket validation failed for ${username}: ${validation.reason}`);
          ws.send(JSON.stringify({
            type: 'error',
            error: 'Username validation failed. Please refresh the page.'
          }));
          ws.close();
          return;
        }

        isValidated = true;

        if (msg.isSpectator) {
          const room = rooms.get(roomId);
          if (!room) {
            return ws.send(JSON.stringify({ type: 'error', error: 'Room does not exist' }));
          }
          room.spectators.set(username, ws);
          console.log(`👁️ ${username} spectating room ${roomId}`);
          return;
        }

        if (!rooms.has(roomId)) {
          rooms.set(roomId, { users: new Set(), sockets: new Map(), spectators: new Map() });
        }
        const room = rooms.get(roomId);

        await addPlayerToDb(username);
        room.users.add(username);
        room.sockets.set(username, ws);

        const opponent = [...room.users].find(u => u !== username) || msg.opponent;
        analytics.trackUserJoin(username, roomId, opponent);

        console.log(`✅ ${username} joined room ${roomId}`);
        return;
      }

      if (msg.type === 'emote' && roomId && username) {
        const room = rooms.get(roomId);
        if (!room || !room.users.has(username)) return;

        const emoteData = msg.emoteData || { id: msg.id, type: 'png' };
        if (!VALID_EMOTE_IDS.has(emoteData.id)) return;

        if (emoteCollection) {
          await emoteCollection.insertOne({
            roomId,
            sender: username,
            emoteId: emoteData.id,
            emoteType: emoteData.type,
            timestamp: new Date()
          });
        }

        const playerRecipients = [...room.users].filter(u => u !== username);
        const spectatorRecipients = [...room.spectators.keys()];
        const allRecipients = [...playerRecipients, ...spectatorRecipients];
        analytics.trackEmoteSent(username, emoteData.id, emoteData.type, roomId, allRecipients);

        const payload = JSON.stringify({ type: 'emote', emoteData, sender: username });
        const targets = [...room.sockets.values(), ...room.spectators.values()];
        targets.forEach((client) => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(payload);
          }
        });
        return;
      }

      // Unknown message type
      ws.send(JSON.stringify({ type: 'error', error: 'Unknown message type' }));
    } catch (err) {
      console.error('❌ Error processing message:', err);
      try {
        ws.send(JSON.stringify({ type: 'error', error: 'Invalid message' }));
      } catch {}
    }
  });

  ws.on('close', () => {
    if (!roomId || !rooms.has(roomId)) return;

    const room = rooms.get(roomId);
    room.sockets.delete(username);
    room.spectators.delete(username);

    analytics.trackUserLeave(username, roomId);

    console.log(`👋 ${username} left room ${roomId}`);

    if (room.sockets.size === 0 && room.spectators.size === 0) {
      analytics.trackRoomClosed(roomId);
      rooms.delete(roomId);
      console.log(`🗑️ Room ${roomId} deleted (empty)`);
    }
  });
});

// ==================== Server Startup ====================
(async () => {
  await connectMongo();
  analytics.initAnalytics();

  server.listen(PORT, HOST, () => {
    console.log(`
✅ Server starting...
   Environment: ${NODE_ENV}
   Host: ${HOST}:${PORT}
   Database: ${DATABASE_PATH}
   Analytics: ${ANALYTICS_PATH}
    `);
  });
})();

// ==================== Graceful Shutdown ====================
process.on('SIGINT', async () => {
  console.log('SIGINT received, shutting down...');
  try { analytics.shutdown(); } catch {}
  try { await client.close(); } catch {}
  server.close(() => {
    console.log('Server closed.');
    process.exit(0);
  });
});

process.on('SIGTERM', async () => {
  console.log('SIGTERM received, keeping server alive...');
  try {
    if (!client.topology || !client.topology.isConnected()) {
      console.log('Reconnecting to MongoDB...');
      await connectMongo();
      console.log('Successfully reconnected to MongoDB');
    }
  } catch (err) {
    console.error('Failed to reconnect to MongoDB:', err);
  }
});
