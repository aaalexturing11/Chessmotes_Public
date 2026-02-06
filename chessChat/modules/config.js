/**
 * Configuration for ChessMotes Extension
 * All sensitive values come from environment or manifest
 */

// --- Environment Detection ---
// For extensions, always use production URLs from Render
const IS_PRODUCTION = true;

// --- Environment-Specific Settings ---
const environments = {
  production: {
    SERVER_BASE_URL: 'https://chessmotes.onrender.com',
    WS_URL: 'wss://chessmotes.onrender.com',
    ASSETS_URL: 'https://chessmotes.onrender.com/assets',
  },
  local: {
    SERVER_BASE_URL: 'http://localhost:3000',
    WS_URL: 'ws://localhost:3000',
    ASSETS_URL: 'http://localhost:3000/assets',
  }
};

// --- Common Configuration ---
const commonConfig = {
  DEBUG: !IS_PRODUCTION,
  EMOTES_PER_PAGE: 6,
  EMOTE_ANIMATION_DURATION: 1800,
  EMOTE_COOLDOWN: 1800,
  UI_INJECTION_DELAY: 100,
  INITIAL_INJECTION_DELAY: 200,
  SUPPORTED_EMOTE_TYPES: ['png', 'gif', 'mp4', 'webm'],
  AUDIO_VOLUME: 0.7,
  
  // Feature flags
  ENABLE_ANALYTICS: true,
  
  // Rate limiting
  RATE_LIMIT_MESSAGES: 30,
  RATE_LIMIT_WINDOW: 60000, // 1 minute
  
  // Timeouts
  SOCKET_TIMEOUT: 5000,
  TOKEN_REFRESH_INTERVAL: 23 * 60 * 60 * 1000, // 23 hours
};

// --- Final Configuration ---
window.ChessEmotes = window.ChessEmotes || {};

window.ChessEmotes.CONFIG = {
  ...commonConfig,
  ...(IS_PRODUCTION ? environments.production : environments.local),
};

// --- Global State & Mute Functionality ---

// Global mute state
window.ChessEmotes.isMuted = false;

// Load mute state from localStorage
window.ChessEmotes.loadMuteState = function() {
  try {
    const savedMuteState = localStorage.getItem('chessEmotesMuted');
    if (savedMuteState !== null) {
      window.ChessEmotes.isMuted = savedMuteState === 'true';
      if (window.ChessEmotes.log) {
        window.ChessEmotes.log("📥 Loaded mute state from localStorage:", window.ChessEmotes.isMuted);
      }
    }
  } catch (e) {
    console.error("⚠️ Could not load mute state from localStorage:", e);
  }
};

// Toggle mute state
window.ChessEmotes.toggleMute = function() {
  window.ChessEmotes.isMuted = !window.ChessEmotes.isMuted;
  if (window.ChessEmotes.log) {
    window.ChessEmotes.log(window.ChessEmotes.isMuted ? "🔇 Emotes muted" : "🔊 Emotes unmuted");
  }
  
  if (typeof window.ChessEmotes.updateMuteUI === 'function') {
    window.ChessEmotes.updateMuteUI();
  }
  
  try {
    localStorage.setItem('chessEmotesMuted', window.ChessEmotes.isMuted ? 'true' : 'false');
  } catch (e) {
    console.error("⚠️ Could not save mute state to localStorage:", e);
  }
};

// --- Default Data ---
window.ChessEmotes.DEFAULT_PLAYER_EMOTES = {
  defaultEmotes: [
    { id: 'emote1', type: 'png' },
    { id: 'emote2', type: 'png' },
    { id: 'emote3', type: 'png' },
    { id: 'emote4', type: 'png' },
    { id: 'emote5', type: 'gif' },
    { id: 'emote6', type: 'mp4', hasAudio: true }
  ],
  allEmotes: [
    { id: 'emote1', type: 'png' },
    { id: 'emote2', type: 'png' },
    { id: 'emote3', type: 'png' },
    { id: 'emote4', type: 'png' },
    { id: 'emote5', type: 'gif' },
    { id: 'emote6', type: 'mp4', hasAudio: true }
  ]
};

// --- Logger ---
window.ChessEmotes.log = function(...args) {
  if (window.ChessEmotes.CONFIG.DEBUG) {
    console.log("[ChessEmotes]", ...args);
  }
};

// --- Export for Node.js (if needed) ---
if (typeof module !== 'undefined' && module.exports) {
  module.exports = window.ChessEmotes.CONFIG;
}