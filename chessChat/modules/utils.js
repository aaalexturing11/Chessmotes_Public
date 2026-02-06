// Utility functions
window.ChessEmotes = window.ChessEmotes || {};

(() => {
  let spectatorId = null;

  window.ChessEmotes.getAuthenticatedUsername = function() {
    const el = document.querySelector('#notifications-request');
    const user = el?.getAttribute('username');
    if (user) {
      return user.toLowerCase(); // Normalize to lowercase for consistency
    }

    if (spectatorId) {
      return spectatorId;
    }
    
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("⚠️ No se pudo obtener el usuario autenticado. Generando ID de espectador persistente.");
    }
    spectatorId = "spectator_" + Math.random().toString(36).substr(2, 9);
    return spectatorId;
  };
})();
// --- URL Change Detection ---
// Monkey-patch history.pushState to detect SPA navigation
(() => {
  const pushState = history.pushState;
  history.pushState = function(state, title, url) {
    pushState.apply(history, [state, title, url]);
    window.dispatchEvent(new Event('urlchange'));
  };
  // Also listen for browser back/forward button clicks
  window.addEventListener('popstate', () => {
    window.dispatchEvent(new Event('urlchange'));
  });
})();


window.ChessEmotes.getEmoteURL = function(emoteData) {
  // Debug logging
  if (window.ChessEmotes.log) {
    window.ChessEmotes.log("[DEBUG] getEmoteURL called with:", emoteData, "type:", typeof emoteData);
  }
  
  // Handle both old string format and new object format
  if (typeof emoteData === 'string') {
    const url = chrome.runtime.getURL(`assets/${emoteData}.png`);
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("[DEBUG] String format URL:", url);
    }
    return url;
  }
  
  if (!emoteData || typeof emoteData !== 'object') {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("[ERROR] Invalid emoteData:", emoteData);
    }
    return chrome.runtime.getURL(`assets/emote1.png`); // Fallback
  }
  
  const { id, type } = emoteData;
  if (!id || !type) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("[ERROR] Missing id or type in emoteData:", emoteData);
    }
    return chrome.runtime.getURL(`assets/emote1.png`); // Fallback
  }
  
  const url = chrome.runtime.getURL(`assets/${id}.${type}`);

  if (window.ChessEmotes.log) {
    window.ChessEmotes.log("[DEBUG] Object format URL:", url);
  }
  return url;
};

window.ChessEmotes.getEmotePreviewURL = function(emoteData) {
  // Debug logging
  if (window.ChessEmotes.log) {
    window.ChessEmotes.log("[DEBUG] getEmotePreviewURL called with:", emoteData, "type:", typeof emoteData);
  }
  
  if (!emoteData || typeof emoteData !== 'object') {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("[ERROR] Invalid emoteData:", emoteData);
    }
    return chrome.runtime.getURL(`assets/emote1.png`); // Fallback
  }
  
  const { id, type } = emoteData;
  if (!id || !type) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("[ERROR] Missing id or type in emoteData:", emoteData);
    }
    return chrome.runtime.getURL(`assets/emote1.png`); // Fallback
  }
  
  const url = chrome.runtime.getURL(`assets/PlaceHolder/${id}ph.png`);

  if (window.ChessEmotes.log) {
    window.ChessEmotes.log("[DEBUG] Object format URL:", url);
  }
  return url;
}

window.ChessEmotes.getEmoteType = function(emoteData) {
  if (typeof emoteData === 'string') {
    return 'png'; // Default for legacy support
  }
  return emoteData.type || 'png';
};

window.ChessEmotes.emoteHasAudio = function(emoteData) {
  if (typeof emoteData === 'string') {
    return false; // Legacy emotes have no audio
  }
  return emoteData.hasAudio || false;
};

window.ChessEmotes.getGameId = function() {
  // This regex is designed to be flexible and find the game ID from various chess.com URL structures,
  // such as /live/game/12345, /game/daily/12345, etc.
  const gameIdMatch = location.pathname.match(/\/(\d+)$/);
  return gameIdMatch ? gameIdMatch[1] : null;
};

window.ChessEmotes.getPlayerNames = function() {
  const tags = document.querySelectorAll('.player-tagline');
  if (tags.length < 2) return { User1: null, User2: null };
  
  const User1 = tags[1].querySelector('[data-test-element="user-tagline-username"]')?.innerText?.trim();
  const User2 = tags[0].querySelector('[data-test-element="user-tagline-username"]')?.innerText?.trim();
  
  return { User1, User2 };
};

window.ChessEmotes.debounce = function(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
};

window.ChessEmotes.createEmoteElement = function(emoteData) {
  const type = window.ChessEmotes.getEmoteType(emoteData);
  const url = window.ChessEmotes.getEmoteURL(emoteData);
  
  if (type === 'png' || type === 'gif') {
    const img = document.createElement('img');
    img.src = url;
    return img;
  } else if (type === 'mp4' || type === 'webm') {
    const video = document.createElement('video');
    video.src = url;
    video.autoplay = true;
    video.loop = true;
    video.muted = !window.ChessEmotes.emoteHasAudio(emoteData);
    video.playsInline = true;
    
    // Set volume if audio is enabled
    if (window.ChessEmotes.emoteHasAudio(emoteData)) {
      video.volume = window.ChessEmotes.CONFIG.AUDIO_VOLUME;
    }
    
    return video;
  }
  
  // Fallback to image
  const img = document.createElement('img');
  img.src = url;
  return img;
};

window.ChessEmotes.isVideoEmote = function(emoteData) {
  const type = window.ChessEmotes.getEmoteType(emoteData);
  return type === 'mp4' || type === 'webm';
};

window.ChessEmotes.isImageEmote = function(emoteData) {
  const type = window.ChessEmotes.getEmoteType(emoteData);
  return type === 'png' || type === 'gif';
};

window.ChessEmotes.getEmoteDuration = function(emoteData) {
  if (window.ChessEmotes.isVideoEmote(emoteData)) {
    // For video emotes, use estimated duration based on typical video lengths
    // This can be improved by pre-loading video metadata or storing durations in config
    return 4000; // 4 seconds default for videos (will be updated dynamically)
  } else {
    // Use standard duration for images/gifs
    return window.ChessEmotes.CONFIG.EMOTE_ANIMATION_DURATION;
  }
};
