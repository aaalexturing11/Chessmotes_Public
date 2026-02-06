// Game state detection functions
window.ChessEmotes = window.ChessEmotes || {};

window.ChessEmotes.isLiveGameActive = function() {
  const resignBtn = document.querySelector('.resign-button-component');
  return !!resignBtn; // Only check if resign button exists
};

/**
 * Determines if the current user is a spectator.
 * This is the single source of truth for spectator status.
 * @param {string} me - The authenticated user's username.
 * @param {string} userA - The first player's username.
 * @param {string} userB - The second player's username.
 * @returns {boolean} - True if the user is a spectator.
 */
window.ChessEmotes.isSpectator = function(me, userA, userB) {
    // If any name is missing, it's safer to assume spectator mode.
    if (!me || !userA || !userB) return true;
    
    // If the authenticated user is not one of the two players, they are a spectator.
    const meLower = me.toLowerCase();
    return meLower !== userA.toLowerCase() && meLower !== userB.toLowerCase();
};

window.ChessEmotes.hasActiveGame = function() {
  // For spectators: only check if there's an available room to enter
  // For players: the resign button check handles live game detection
  const { User1, User2 } = window.ChessEmotes.getPlayerNames();
  
  // Check if usernames are valid and different
  if (!User1 || !User2 || User1 === User2) return false;
  
  // Check if it's a valid game URL
  const gameIdMatch = location.pathname.match(/\/game\/[^/]+\/(\d+)/);
  if (!gameIdMatch) return false;
  
  window.ChessEmotes.log("🎮 Room available for:", User1, "vs", User2);
  return true;
};

window.ChessEmotes.cleanupGameSession = function() {
  window.ChessEmotes.log("🧹 Cleaning up game session");
  
  // Close websocket connection
  if (window.ChessEmotes.isWebSocketOpen()) {
    window.ChessEmotes.closeWebSocket();
  }
  
  // Remove UI
  window.ChessEmotes.removeUI();
  
  // Cleanup any active emote animations
  if (window.ChessEmotes.cleanupActiveEmotes) {
    window.ChessEmotes.cleanupActiveEmotes();
  }
  
  // Reset any internal state if needed
  window.ChessEmotes.log("✅ Game session cleaned up");
};
