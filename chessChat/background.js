// Background service worker - handles HTTP requests that content scripts can't make
// due to Chrome's Private Network Access restrictions

// Config - must match config.js
const IS_PRODUCTION = true;
const BASE_URL = 'https://chessmotes.onrender.com';

// Token storage
let authTokens = {}; // username -> { token, expiresAt }

// Helper to get stored token
async function getStoredToken(username) {
  const key = `auth_${username.toLowerCase()}`;
  const result = await chrome.storage.local.get(key);
  const stored = result[key];
  
  if (stored && stored.expiresAt > Date.now()) {
    return stored.token;
  }
  // Token expired or doesn't exist - clear it
  await chrome.storage.local.remove(key);
  return null;
}

// Helper to store token
async function storeToken(username, token) {
  const key = `auth_${username.toLowerCase()}`;
  const expiresAt = Date.now() + (23 * 60 * 60 * 1000); // 23 hours
  await chrome.storage.local.set({ [key]: { token, expiresAt }, auth_token: token, auth_username: username, auth_expiresAt: expiresAt });
}

// Helper to clear token (on 401 errors)
async function clearToken(username) {
  const key = `auth_${username.toLowerCase()}`;
  await chrome.storage.local.remove(key);
  console.log('[Background] Cleared invalid token for:', username);
}

// Authenticate with server
async function authenticate(username, forceRefresh = false) {
  // Check for existing valid token (unless force refresh)
  if (!forceRefresh) {
    const existingToken = await getStoredToken(username);
    if (existingToken) {
      console.log('[Background] Using cached token for:', username);
      return { success: true, token: existingToken };
    }
  }

  console.log('[Background] Authenticating:', username);
      // Helpers de sesión persistente
      async function getSession() {
        const result = await chrome.storage.local.get(['auth_token', 'auth_username', 'auth_expiresAt']);
        if (result.auth_token && result.auth_username && result.auth_expiresAt > Date.now()) {
          return { username: result.auth_username, token: result.auth_token, expiresAt: result.auth_expiresAt };
        }
        return null;
      }
      async function storeSession(username, token, expiresAt) {
        await chrome.storage.local.set({ auth_token: token, auth_username: username, auth_expiresAt: expiresAt });
      }
      async function clearSession() {
        await chrome.storage.local.remove(['auth_token', 'auth_username', 'auth_expiresAt']);
        console.log('[Background] Cleared session');
      }
  
  try {
    const response = await fetch(`${BASE_URL}/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username })
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || `HTTP ${response.status}`);
    }

    const data = await response.json();
    await storeToken(username, data.token);
    console.log('[Background] Authenticated successfully:', username);
    return { success: true, token: data.token };
  } catch (error) {
    console.error('[Background] Authentication failed:', error.message);
    return { success: false, error: error.message };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Permitir al popup preguntar si está autenticado
  if (message.type === 'isAuthenticated') {
    chrome.storage.local.get(['auth_token', 'auth_username', 'auth_expiresAt'], (result) => {
      if (result.auth_token && result.auth_username && result.auth_expiresAt > Date.now()) {
        sendResponse({ authenticated: true, username: result.auth_username, token: result.auth_token });
      } else {
        sendResponse({ authenticated: false });
      }
    });
    return true;
  }
  // Manejo de OAuth completado: único handler
  if (message.type === 'OAUTH_COMPLETED') {
    (async () => {
      try {
        let url = `${BASE_URL}/auth/get-token?username=${encodeURIComponent(message.username)}`;
        if (message.sessionId) {
          url = `${BASE_URL}/auth/get-token?sessionId=${encodeURIComponent(message.sessionId)}`;
        }
        const resp = await fetch(url);
        const data = await resp.json();
        if (!resp.ok || !data.token) {
          throw new Error(data.error || 'Token inválido');
        }
        await storeToken(message.username, data.token);
        sendResponse({ success: true });
      } catch (e) {
        console.error('OAuth error:', e);
        sendResponse({ success: false, error: e.message });
      }
    })();
    return true;
  }
  // Authenticate user
  if (message.type === 'authenticate') {
    authenticate(message.username)
      .then(sendResponse)
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  // Get player's own data (authenticated)
  if (message.type === 'getPlayerData') {
    (async () => {
      try {
        let auth = await authenticate(message.username);
        if (!auth.success) {
          sendResponse({ success: false, error: auth.error });
          return;
        }

        let response = await fetch(`${BASE_URL}/player/${message.username.toLowerCase()}`, {
          headers: { 'Authorization': `Bearer ${auth.token}` }
        });

        // If 401, token might be invalid - clear and retry once
        if (response.status === 401) {
          console.log('[Background] Token rejected, refreshing...');
          await clearToken(message.username);
          auth = await authenticate(message.username, true);
          if (!auth.success) {
            sendResponse({ success: false, error: auth.error });
            return;
          }
          response = await fetch(`${BASE_URL}/player/${message.username.toLowerCase()}`, {
            headers: { 'Authorization': `Bearer ${auth.token}` }
          });
        }

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        sendResponse({ success: true, data });
      } catch (error) {
        console.error('[Background] getPlayerData failed:', error.message);
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true;
  }

  // Get any player's default emotes (public endpoint)
  if (message.type === 'getPlayerEmotes') {
    fetch(`${BASE_URL}/player/${message.username.toLowerCase()}/emotes`)
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then(data => sendResponse({ success: true, data }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  // Save default emotes (authenticated)
  if (message.type === 'saveDefaultEmotes') {
    console.log('[Background] saveDefaultEmotes called for:', message.username);
    console.log('[Background] Emotes to save:', message.defaultEmotes);
    
    (async () => {
      try {
        let auth = await authenticate(message.username);
        console.log('[Background] Auth result:', auth.success ? 'success' : auth.error);
        
        if (!auth.success) {
          sendResponse({ success: false, error: auth.error });
          return;
        }

        const url = `${BASE_URL}/player/${message.username.toLowerCase()}/emotes`;
        console.log('[Background] POST to:', url);
        
        let response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${auth.token}`
          },
          body: JSON.stringify({ defaultEmotes: message.defaultEmotes })
        });

        console.log('[Background] Response status:', response.status);

        // If 401, token might be invalid - clear and retry once
        if (response.status === 401) {
          console.log('[Background] Token rejected, refreshing...');
          await clearToken(message.username);
          auth = await authenticate(message.username, true);
          if (!auth.success) {
            sendResponse({ success: false, error: auth.error });
            return;
          }
          response = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${auth.token}`
            },
            body: JSON.stringify({ defaultEmotes: message.defaultEmotes })
          });
          console.log('[Background] Retry response status:', response.status);
        }
        
        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.error || `HTTP ${response.status}`);
        }

        const data = await response.json();
        console.log('[Background] Emotes saved successfully:', data);
        sendResponse({ success: true, data });
      } catch (error) {
        console.error('[Background] Save failed:', error.message);
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true;
  }

  // Legacy: fetchDatabase - now redirects to getPlayerEmotes
  if (message.type === 'fetchDatabase') {
    console.log('[Background] fetchDatabase is deprecated, use getPlayerEmotes');
    sendResponse({ success: false, error: 'Use getPlayerEmotes instead' });
    return true;
  }

  // OAuth success notification from server
  if (message.type === 'OAUTH_SUCCESS') {
    console.log('[Background] OAuth success message received for:', message.username);
    // Guarda el username en chrome.storage para que el popup lo detecte
    chrome.storage.local.set({ last_oauth_username: message.username }, () => {
      // Notifica al popup si está abierto
      chrome.runtime.sendMessage({
        type: 'OAUTH_COMPLETED',
        username: message.username
      }).catch(() => {
        // Popup might no estar abierto
        console.log('[Background] Popup not available to notify');
      });
      sendResponse({ success: true });
    });
    return true;
  }
});

console.log('[Background] ChessEmotes background service worker loaded (with auth)');