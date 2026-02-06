/* analytics.js - ChessEmotes Analytics Module
 * 
 * Tracks: emotes sent/received, user activity, game sessions, peak hours, etc.
 * 
 * For production scale, consider migrating to:
 * - MongoDB collections (already set up) for real-time analytics
 * - InfluxDB/TimescaleDB for time-series data (peak hours, trends)
 * - Redis for real-time counters with periodic persistence
 * 
 * Current JSON approach works for ~10k users, ~100k events
 * Beyond that, switch to MongoDB with these collections:
 *   - analytics_global: single doc with global counters
 *   - analytics_users: one doc per user
 *   - analytics_events: time-series events (with TTL index for auto-cleanup)
 */

const fs = require('fs');
const path = require('path');

const ANALYTICS_PATH = path.join(__dirname, 'analytics.json');
const SAVE_INTERVAL_MS = 30000; // Save every 30 seconds (batch writes)

let analyticsData = null;
let isDirty = false;
let saveTimer = null;

// --- Initialize ---
function initAnalytics() {
  try {
    if (fs.existsSync(ANALYTICS_PATH)) {
      const data = fs.readFileSync(ANALYTICS_PATH, 'utf8');
      analyticsData = JSON.parse(data);
      console.log('📊 Analytics loaded');
    } else {
      analyticsData = createEmptyAnalytics();
      console.log('📊 Analytics initialized (new)');
    }
    
    // Update server start time
    if (!analyticsData.global.serverStartTime) {
      analyticsData.global.serverStartTime = new Date().toISOString();
    }
    
    // Start periodic save
    saveTimer = setInterval(saveIfDirty, SAVE_INTERVAL_MS);
    
  } catch (err) {
    console.error('❌ Analytics init failed:', err.message);
    analyticsData = createEmptyAnalytics();
  }
}

function createEmptyAnalytics() {
  return {
    global: {
      totalEmotesSent: 0,
      totalGamesPlayed: 0,
      uniqueUsersCount: 0,
      serverStartTime: new Date().toISOString(),
      lastUpdated: null,
      emoteStats: {},      // { emote1: { sent: 0 }, ... }
      dailyStats: {},      // { "2025-12-20": { emotesSent: 0, activeUsers: [], gamesPlayed: 0 } }
      hourlyActivity: {}   // { "0": 0, "1": 0, ... "23": 0 } - emotes per hour
    },
    users: {},
    _activeRooms: {}
  };
}

// --- Save ---
function saveIfDirty() {
  if (!isDirty || !analyticsData) return;
  
  analyticsData.global.lastUpdated = new Date().toISOString();
  
  fs.writeFile(ANALYTICS_PATH, JSON.stringify(analyticsData, null, 2), 'utf8', (err) => {
    if (err) {
      console.error('❌ Analytics save failed:', err.message);
    } else {
      console.log('📊 Analytics saved');
    }
  });
  isDirty = false;
}

function forceSave() {
  isDirty = true;
  saveIfDirty();
}

// --- User Tracking ---
function ensureUser(username) {
  if (!analyticsData.users[username]) {
    analyticsData.users[username] = {
      firstSeen: new Date().toISOString(),
      lastSeen: new Date().toISOString(),
      gamesPlayed: 0,
      totalEmotesSent: 0,
      totalEmotesReceived: 0,
      emoteStats: {},        // { emote1: { sent: 0, received: 0 }, ... }
      opponents: {},         // { opponent: gamesPlayed }
      sessionsCount: 0,
      lastRoomId: null
    };
    analyticsData.global.uniqueUsersCount++;
    isDirty = true;
    console.log(`📊 New user tracked: ${username} (total: ${analyticsData.global.uniqueUsersCount})`);
  }
  return analyticsData.users[username];
}

// --- Runtime State (not persisted) ---
let activeRooms = new Set();

// --- Event Tracking ---
function trackUserJoin(username, roomId, opponent = null) {
  const user = ensureUser(username);
  const now = new Date();
  const today = now.toISOString().split('T')[0];
  
  user.lastSeen = now.toISOString();
  user.sessionsCount++;
  user.lastRoomId = roomId;
  
  // Track opponent relationship
  if (opponent) {
    user.opponents[opponent] = (user.opponents[opponent] || 0) + 1;
    ensureUser(opponent); // Also track opponent
  }
  
  // Track if this is a new game (new room)
  if (!activeRooms.has(roomId)) {
    activeRooms.add(roomId);
    analyticsData.global.totalGamesPlayed++;
    user.gamesPlayed++;
  }
  
  // Daily stats
  if (!analyticsData.global.dailyStats[today]) {
    analyticsData.global.dailyStats[today] = {
      emotesSent: 0,
      gamesPlayed: 0,
      activeUsers: []
    };
  }
  const daily = analyticsData.global.dailyStats[today];
  if (!daily.activeUsers.includes(username)) {
    daily.activeUsers.push(username);
  }
  
  isDirty = true;
}

function trackUserLeave(username, roomId) {
  const user = analyticsData.users[username];
  if (user) {
    user.lastSeen = new Date().toISOString();
    isDirty = true;
  }
}

function trackRoomClosed(roomId) {
  activeRooms.delete(roomId);
}

function trackEmoteSent(senderUsername, emoteId, emoteType, roomId, recipientUsernames = []) {
  const now = new Date();
  const today = now.toISOString().split('T')[0];
  const hour = now.getHours().toString();
  
  // --- Global stats ---
  analyticsData.global.totalEmotesSent++;
  
  // Per-emote global stats
  if (!analyticsData.global.emoteStats[emoteId]) {
    analyticsData.global.emoteStats[emoteId] = { sent: 0, type: emoteType };
  }
  analyticsData.global.emoteStats[emoteId].sent++;
  
  // Hourly activity (for peak hours analysis)
  if (!analyticsData.global.hourlyActivity[hour]) {
    analyticsData.global.hourlyActivity[hour] = 0;
  }
  analyticsData.global.hourlyActivity[hour]++;
  
  // Daily stats
  if (!analyticsData.global.dailyStats[today]) {
    analyticsData.global.dailyStats[today] = { emotesSent: 0, gamesPlayed: 0, activeUsers: [] };
  }
  analyticsData.global.dailyStats[today].emotesSent++;
  
  // --- Sender stats ---
  const sender = ensureUser(senderUsername);
  sender.totalEmotesSent++;
  sender.lastSeen = now.toISOString();
  
  if (!sender.emoteStats[emoteId]) {
    sender.emoteStats[emoteId] = { sent: 0, received: 0 };
  }
  sender.emoteStats[emoteId].sent++;
  
  // --- Recipient stats ---
  recipientUsernames.forEach(recipientUsername => {
    if (recipientUsername === senderUsername) return; // Don't count self
    
    const recipient = ensureUser(recipientUsername);
    recipient.totalEmotesReceived++;
    
    if (!recipient.emoteStats[emoteId]) {
      recipient.emoteStats[emoteId] = { sent: 0, received: 0 };
    }
    recipient.emoteStats[emoteId].received++;
  });
  
  isDirty = true;
  
  console.log(`📊 Emote: ${senderUsername} sent ${emoteId} → ${recipientUsernames.length} recipients`);
}

// --- Query Functions ---
function getGlobalStats() {
  return {
    totalEmotesSent: analyticsData.global.totalEmotesSent,
    totalGamesPlayed: analyticsData.global.totalGamesPlayed,
    uniqueUsersCount: analyticsData.global.uniqueUsersCount,
    serverUptime: analyticsData.global.serverStartTime,
    topEmotes: getTopEmotes(5),
    peakHour: getPeakHour(),
    todayStats: getTodayStats()
  };
}

function getTopEmotes(limit = 5) {
  const emotes = Object.entries(analyticsData.global.emoteStats)
    .map(([id, stats]) => ({ id, sent: stats.sent }))
    .sort((a, b) => b.sent - a.sent)
    .slice(0, limit);
  return emotes;
}

function getPeakHour() {
  const hours = analyticsData.global.hourlyActivity;
  let peakHour = '0';
  let maxActivity = 0;
  
  for (const [hour, count] of Object.entries(hours)) {
    if (count > maxActivity) {
      maxActivity = count;
      peakHour = hour;
    }
  }
  
  return { hour: parseInt(peakHour), emoteCount: maxActivity };
}

function getTodayStats() {
  const today = new Date().toISOString().split('T')[0];
  return analyticsData.global.dailyStats[today] || { emotesSent: 0, gamesPlayed: 0, activeUsers: [] };
}

function getUserStats(username) {
  return analyticsData.users[username] || null;
}

function getLeaderboard(limit = 10) {
  return Object.entries(analyticsData.users)
    .map(([username, stats]) => ({
      username,
      emotesSent: stats.totalEmotesSent,
      emotesReceived: stats.totalEmotesReceived,
      gamesPlayed: stats.gamesPlayed
    }))
    .sort((a, b) => b.emotesSent - a.emotesSent)
    .slice(0, limit);
}

// --- Cleanup ---
function shutdown() {
  if (saveTimer) clearInterval(saveTimer);
  // Force sync save on shutdown to ensure data is written before process exits
  if (isDirty && analyticsData) {
    analyticsData.global.lastUpdated = new Date().toISOString();
    try {
      fs.writeFileSync(ANALYTICS_PATH, JSON.stringify(analyticsData, null, 2), 'utf8');
      console.log('📊 Analytics saved (shutdown)');
    } catch (err) {
      console.error('❌ Analytics save failed on shutdown:', err.message);
    }
  }
  console.log('📊 Analytics shutdown complete');
}

// --- Exports ---
module.exports = {
  initAnalytics,
  trackUserJoin,
  trackUserLeave,
  trackRoomClosed,
  trackEmoteSent,
  getGlobalStats,
  getUserStats,
  getLeaderboard,
  getTopEmotes,
  forceSave,
  shutdown
};
