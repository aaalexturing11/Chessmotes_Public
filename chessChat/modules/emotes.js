// Emote handling functions
window.ChessEmotes = window.ChessEmotes || {};

let canSendEmote = true;
let canAnimateEmote = true;
let activeEmoteElements = []; // Track active emote elements for cleanup
let currentCooldownTimeout = null; // Track current cooldown timeout
let currentAnimationTimeout = null; // Track current animation timeout

// Player emotes cache (per-player, not full database)
window.ChessEmotes.playerEmotesCache = {};

const getPlayerEmotes = async (username) => {
  const lowerUsername = username.toLowerCase();
  
  // Check cache first
  if (window.ChessEmotes.playerEmotesCache[lowerUsername]) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("📊 Emotes loaded for", username, "from cache");
    }
    return window.ChessEmotes.playerEmotesCache[lowerUsername];
  }
  
  // Fetch from server via background script
  try {
    const response = await new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(
        { type: 'getPlayerEmotes', username: lowerUsername },
        (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else if (response && response.success) {
            resolve(response.data);
          } else {
            reject(new Error(response?.error || 'Unknown error'));
          }
        }
      );
    });
    
    // Cache the result
    const playerData = {
      defaultEmotes: response.defaultEmotes || window.ChessEmotes.DEFAULT_PLAYER_EMOTES.defaultEmotes,
      allEmotes: response.allEmotes || response.defaultEmotes || window.ChessEmotes.DEFAULT_PLAYER_EMOTES.defaultEmotes
    };
    window.ChessEmotes.playerEmotesCache[lowerUsername] = playerData;
    
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("✅ Emotes loaded for", username, "from server, defaults:", playerData.defaultEmotes.length, "all:", playerData.allEmotes.length);
    }
    return playerData;
  } catch (error) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log(`⚠️ Failed to fetch emotes for ${username}: ${error.message}. Using defaults.`);
    }
    return window.ChessEmotes.DEFAULT_PLAYER_EMOTES;
  }
};

/* 📊 Load player emotes from server */
window.ChessEmotes.loadPlayerEmotes = async function(username) {
  return await getPlayerEmotes(username);
};

/* 🔄 Refresh emotes from server (clear cache and reload) */
window.ChessEmotes.refreshPlayerEmotes = async function(username) {
  const lowerUsername = username.toLowerCase();
  // Clear cache
  window.ChessEmotes.playerEmotesCache[lowerUsername] = null;
  delete window.ChessEmotes.playerEmotesCache[lowerUsername];
  // Reload from server
  const emotes = await getPlayerEmotes(username);
  
  // If there's an active game UI, rebuild the emote page
  if (window.ChessEmotes.rebuildEmoteMenu) {
    window.ChessEmotes.rebuildEmoteMenu();
  }
  
  return emotes;
};

/* ------- CLEANUP FUNCTION ------- */
function cleanupActiveEmotes() {
  // Stop and remove all active emote elements
  activeEmoteElements.forEach(element => {
    // Clear any pending timeouts to prevent ghost callbacks
    if (element._fadeTimeout) {
      clearTimeout(element._fadeTimeout);
    }
    if (element._removeTimeout) {
      clearTimeout(element._removeTimeout);
    }
    
    // Stop video/audio playback
    if (element.pause && typeof element.pause === 'function') {
      element.pause();
    }
    
    // Remove from DOM
    if (element.parentNode) {
      element.parentNode.removeChild(element);
    }
  });
  activeEmoteElements = [];
}

// Expose cleanup function globally
window.ChessEmotes.cleanupActiveEmotes = cleanupActiveEmotes;

/* ------- MOSTRAR EMOTE CON ANIMACIÓN ------- */
window.ChessEmotes.showEmotePopup = function(emoteData, fromOpponent = false, senderUsername = null) {
  // Cleanup existing emotes of same type BEFORE creating new one
  const cleanupExisting = () => {
    activeEmoteElements = activeEmoteElements.filter(element => {
      if (element._emoteData?.type === emoteData?.type) {
        if (element._fadeTimeout) clearTimeout(element._fadeTimeout);
        if (element._removeTimeout) clearTimeout(element._removeTimeout);
        if (element.pause) element.pause();
        if (element.parentNode) element.parentNode.removeChild(element);
        return false;
      }
      return true;
    });
  };
  cleanupExisting();

  // If muted and this is from an opponent (received emote), ignore it
  if (window.ChessEmotes.isMuted && fromOpponent) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("🔇 Ignoring received emote - muted");
    }
    return;
  }

  const tags = document.querySelectorAll('.player-tagline');
  if (tags.length < 2) return;

  // Solo permitir animar si está habilitado o es del oponente
  if (!fromOpponent && !canAnimateEmote) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("⏳ Animación local bloqueada");
    }
    return;
  }

  // Limpia solo los emotes activos del mismo tipo (video o imagen)
  if (window.ChessEmotes.isVideoEmote(emoteData)) {
    activeEmoteElements.forEach(element => {
      if (window.ChessEmotes.isVideoEmote(element._emoteData)) {
        if (element._fadeTimeout) clearTimeout(element._fadeTimeout);
        if (element._removeTimeout) clearTimeout(element._removeTimeout);
        if (element.pause && typeof element.pause === 'function') element.pause();
        if (element.parentNode) element.parentNode.removeChild(element);
      }
    });
    activeEmoteElements = activeEmoteElements.filter(element => !window.ChessEmotes.isVideoEmote(element._emoteData));
  } else {
    activeEmoteElements.forEach(element => {
      if (!window.ChessEmotes.isVideoEmote(element._emoteData)) {
        if (element._fadeTimeout) clearTimeout(element._fadeTimeout);
        if (element._removeTimeout) clearTimeout(element._removeTimeout);
        if (element.parentNode) element.parentNode.removeChild(element);
      }
    });
    activeEmoteElements = activeEmoteElements.filter(element => window.ChessEmotes.isVideoEmote(element._emoteData));
  }

  // Determina el index del jugador (0 = top, 1 = bottom)
  let index;
  if (senderUsername) {
    const { User1, User2 } = window.ChessEmotes.getPlayerNames();
    if (User1 === senderUsername) {
      index = 1;
    } else if (User2 === senderUsername) {
      index = 0;
    } else {
      index = fromOpponent ? 0 : 1;
    }
  } else {
    index = fromOpponent ? 0 : 1;
  }

  // Elimina todos los emotes activos en la misma posición antes de mostrar el nuevo
  activeEmoteElements.forEach(element => {
    if (element._playerIndex === index) {
      if (element._fadeTimeout) clearTimeout(element._fadeTimeout);
      if (element._removeTimeout) clearTimeout(element._removeTimeout);
      if (element.pause && typeof element.pause === 'function') element.pause();
      if (element.parentNode) element.parentNode.removeChild(element);
    }
  });
  activeEmoteElements = activeEmoteElements.filter(element => element._playerIndex !== index);

  const usernameEl = tags[index].querySelector('[data-test-element="user-tagline-username"]');
  if (!usernameEl) return;

  const r = usernameEl.getBoundingClientRect();
  
  // Create appropriate media element based on emote type
  const popup = window.ChessEmotes.createEmoteElement(emoteData);

  // Track this element for cleanup
  activeEmoteElements.push(popup);

  // Animation direction based on player position
  const isTopPlayer = index === 0;
  const startY = isTopPlayer ? r.top + window.scrollY - 10 : r.top + window.scrollY - 40;
  const directionIn = isTopPlayer ? 60 : -60;
  const directionOut = isTopPlayer ? 90 : -90;

  // Enhanced smooth animation setup
  Object.assign(popup.style, {
    position: 'absolute',
    top: `${startY}px`,
    left: `${r.left + window.scrollX + r.width - 40}px`,
    width: '80px',
    height: '80px',
    zIndex: 10000,
    opacity: '0',
    transform: `translateY(${isTopPlayer ? -20 : 20}px)`, // Start slightly offset
    transition: 'transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.3s ease-in',
    pointerEvents: 'none',
    objectFit: 'cover',
    borderRadius: '8px'
  });

  // Append to DOM first with initial state
  document.body.appendChild(popup);
  popup._emoteData = emoteData; // Track emote data for cleanup

  // Force browser reflow to ensure transition works
  void popup.offsetHeight;

  // Animate in with requestAnimationFrame for smooth entry
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      popup.style.opacity = '1';
      popup.style.transform = `translateY(${directionIn}px)`;
    });
  });

  // Default values
  let emoteDuration = window.ChessEmotes.getEmoteDuration(emoteData);
  let fadeOutDelay = 1000;

  // Handle video-specific setup
  if (window.ChessEmotes.isVideoEmote(emoteData)) {
    // Set up video event handlers before any timeouts
    popup.addEventListener('loadeddata', () => {
      // Video is ready to play
      popup.play().catch(e => {
        if (window.ChessEmotes.log) {
          window.ChessEmotes.log("⚠️ Error playing video emote:", e);
        }
      });
    });

    // Handle when video metadata is loaded (duration is available)
    popup.addEventListener('loadedmetadata', () => {
      if (popup.duration && !isNaN(popup.duration)) {
        const videoDurationMs = Math.max(popup.duration * 1000, 2000); // At least 2 seconds
        if (window.ChessEmotes.log) {
          window.ChessEmotes.log("📺 Video duration detected:", popup.duration, "seconds");
        }
        
        // Update cooldown if this is our own emote (not from opponent)
        if (!fromOpponent && currentCooldownTimeout) {
          clearTimeout(currentCooldownTimeout);
          currentCooldownTimeout = setTimeout(() => {
            canSendEmote = true;
            if (window.ChessEmotes.log) {
              window.ChessEmotes.log("✅ Can send emote again (updated with video duration)");
            }
          }, videoDurationMs);
          if (window.ChessEmotes.log) {
            window.ChessEmotes.log("⏰ Cooldown updated to actual video duration:", videoDurationMs, "ms");
          }
          
          // También actualiza el cooldown de animación para que coincida exactamente con el de envío
          if (currentAnimationTimeout) {
            clearTimeout(currentAnimationTimeout);
          }
          canAnimateEmote = false; // Reset it
          currentAnimationTimeout = setTimeout(() => {
            canAnimateEmote = true;
            currentAnimationTimeout = null;
            if (window.ChessEmotes.log) {
              window.ChessEmotes.log("✅ Can animate emote again (updated with video duration)");
            }
          }, videoDurationMs); // Use exact same duration
        }
        
        // Clear any existing timeouts and set new ones with correct duration
        clearTimeout(popup._fadeTimeout);
        clearTimeout(popup._removeTimeout);
        
        // Set new timeouts with video duration
        popup._fadeTimeout = setTimeout(() => {
          popup.style.opacity = '0';
          popup.style.transform = `translateY(${directionOut}px)`;
        }, videoDurationMs - 500); // Start fading 500ms before video ends
        
        popup._removeTimeout = setTimeout(() => {
          // Stop video before removing
          if (popup.pause) {
            popup.pause();
          }
          
          // Remove from active elements
          const index = activeEmoteElements.indexOf(popup);
          if (index > -1) {
            activeEmoteElements.splice(index, 1);
          }
          
          popup.remove();
        }, videoDurationMs);
      }
    });

    // Add ended event listener to clean up
    popup.addEventListener('ended', () => {
      // Remove from active elements when video ends naturally
      const index = activeEmoteElements.indexOf(popup);
      if (index > -1) {
        activeEmoteElements.splice(index, 1);
      }
      // Remove the element immediately when video ends
      popup.remove();
    });
  }

  if (!fromOpponent) {
    canAnimateEmote = false;
    
    // Clear any existing animation timeout
    if (currentAnimationTimeout) {
      clearTimeout(currentAnimationTimeout);
    }
    
    // Use dynamic duration for animation cooldown too, but keep it in sync with send cooldown
    const animationCooldown = window.ChessEmotes.getEmoteDuration(emoteData);
    currentAnimationTimeout = setTimeout(() => {
      canAnimateEmote = true;
      currentAnimationTimeout = null;
      if (window.ChessEmotes.log) {
        window.ChessEmotes.log("✅ Can animate emote again");
      }
    }, animationCooldown);
  }

  // Solo setea timeouts si no es video
  if (!window.ChessEmotes.isVideoEmote(emoteData)) {
    popup._fadeTimeout = setTimeout(() => {
      popup.style.opacity = '0';
      popup.style.transform = `translateY(${directionOut}px)`;
    }, fadeOutDelay);

    popup._removeTimeout = setTimeout(() => {
      const idx = activeEmoteElements.indexOf(popup);
      if (idx > -1) activeEmoteElements.splice(idx, 1);
      popup.remove();
    }, emoteDuration);
  } else {
    // Fallback para videos
    popup._fadeTimeout = setTimeout(() => {
      popup.style.opacity = '0';
      popup.style.transform = `translateY(${directionOut}px)`;
    }, 4500);

    popup._removeTimeout = setTimeout(() => {
      if (popup.pause) popup.pause();
      const idx = activeEmoteElements.indexOf(popup);
      if (idx > -1) activeEmoteElements.splice(idx, 1);
      popup.remove();
    }, 5000);
  }
};

window.ChessEmotes.sendEmote = function(emoteData, socket) {
  // Check if muted first
  if (window.ChessEmotes.isMuted) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("🔇 Cannot send emote - muted");
    }
    return false;
  }

  if (!canSendEmote) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("⏳ Esperando a que termine la animación actual");
    }
    return false;
  }

  if (socket?.readyState === WebSocket.OPEN) {
    // Handle both old string format and new object format
    const emoteToSend = typeof emoteData === 'string' 
      ? { id: emoteData, type: 'png' } 
      : emoteData;
      
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("📤 Enviando emote:", emoteToSend);
    }
    socket.send(JSON.stringify({ type: 'emote', emoteData: emoteToSend }));
    canSendEmote = false;

    // Clear any existing cooldown
    if (currentCooldownTimeout) {
      clearTimeout(currentCooldownTimeout);
    }

    // Use dynamic cooldown based on emote duration
    const emoteCooldown = window.ChessEmotes.getEmoteDuration(emoteData);
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("⏰ Emote cooldown set to:", emoteCooldown, "ms");
    }

    currentCooldownTimeout = setTimeout(() => {
      canSendEmote = true;
      currentCooldownTimeout = null;
      if (window.ChessEmotes.log) {
        window.ChessEmotes.log("✅ Can send emote again");
      }
    }, emoteCooldown);
    
    return true;
  } else {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("⚠️ No se envía emote, WS no listo");
    }
    return false;
  }
};


// --- Mute Functionality ---
window.ChessEmotes.isMuted = false;

window.ChessEmotes.toggleMute = function() {
  window.ChessEmotes.isMuted = !window.ChessEmotes.isMuted;
  if (window.ChessEmotes.log) {
    window.ChessEmotes.log(window.ChessEmotes.isMuted ? "🔇 Emotes muted" : "🔊 Emotes unmuted");
  }
  
  // Update UI elements
  if (typeof window.ChessEmotes.updateMuteUI === 'function') {
    window.ChessEmotes.updateMuteUI();
  }
  
  // Optionally persist mute state to localStorage
  try {
    localStorage.setItem('chessEmotesMuted', window.ChessEmotes.isMuted ? 'true' : 'false');
  } catch (e) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("⚠️ Could not save mute state to localStorage:", e);
    }
  }
};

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
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("⚠️ Could not load mute state from localStorage:", e);
    }
  }
};

cleanupActiveEmotes = function() {
  // Stop and remove all active emote elements
  activeEmoteElements.forEach(element => {
    // Clear any pending timeouts to prevent ghost callbacks
    if (element._fadeTimeout) {
      clearTimeout(element._fadeTimeout);
    }
    if (element._removeTimeout) {
      clearTimeout(element._removeTimeout);
    }
    
    // Stop video/audio playback
    if (element.pause && typeof element.pause === 'function') {
      element.pause();
    }
    
    // Remove from DOM
    if (element.parentNode) {
      element.parentNode.removeChild(element);
    }
  });
  activeEmoteElements = [];
};
// Expose cleanup function globally
window.ChessEmotes.cleanupActiveEmotes = cleanupActiveEmotes;

/* ------- MOSTRAR EMOTE CON ANIMACIÓN ------- */
window.ChessEmotes.showEmotePopup = function(emoteData, fromOpponent = false, senderUsername = null) {
  // Cleanup existing emotes of same type BEFORE creating new one
  const cleanupExisting = () => {
    activeEmoteElements = activeEmoteElements.filter(element => {
      if (element._emoteData?.type === emoteData?.type) {
        if (element._fadeTimeout) clearTimeout(element._fadeTimeout);
        if (element._removeTimeout) clearTimeout(element._removeTimeout);
        if (element.pause) element.pause();
        if (element.parentNode) element.parentNode.removeChild(element);
        return false;
      }
      return true;
    });
  };
  cleanupExisting();

  // If muted and this is from an opponent (received emote), ignore it
  if (window.ChessEmotes.isMuted && fromOpponent) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("🔇 Ignoring received emote - muted");
    }
    return;
  }

  const tags = document.querySelectorAll('.player-tagline');
  if (tags.length < 2) return;

  // Solo permitir animar si está habilitado o es del oponente
  if (!fromOpponent && !canAnimateEmote) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("⏳ Animación local bloqueada");
    }
    return;
  }

  // Limpia solo los emotes activos del mismo tipo (video o imagen)
  if (window.ChessEmotes.isVideoEmote(emoteData)) {
    activeEmoteElements.forEach(element => {
      if (window.ChessEmotes.isVideoEmote(element._emoteData)) {
        if (element._fadeTimeout) clearTimeout(element._fadeTimeout);
        if (element._removeTimeout) clearTimeout(element._removeTimeout);
        if (element.pause && typeof element.pause === 'function') element.pause();
        if (element.parentNode) element.parentNode.removeChild(element);
      }
    });
    activeEmoteElements = activeEmoteElements.filter(element => !window.ChessEmotes.isVideoEmote(element._emoteData));
  } else {
    activeEmoteElements.forEach(element => {
      if (!window.ChessEmotes.isVideoEmote(element._emoteData)) {
        if (element._fadeTimeout) clearTimeout(element._fadeTimeout);
        if (element._removeTimeout) clearTimeout(element._removeTimeout);
        if (element.parentNode) element.parentNode.removeChild(element);
      }
    });
    activeEmoteElements = activeEmoteElements.filter(element => window.ChessEmotes.isVideoEmote(element._emoteData));
  }

  // Determina el index del jugador (0 = top, 1 = bottom)
  let index;
  if (senderUsername) {
    const { User1, User2 } = window.ChessEmotes.getPlayerNames();
    if (User1 === senderUsername) {
      index = 1;
    } else if (User2 === senderUsername) {
      index = 0;
    } else {
      index = fromOpponent ? 0 : 1;
    }
  } else {
    index = fromOpponent ? 0 : 1;
  }

  // Elimina todos los emotes activos en la misma posición antes de mostrar el nuevo
  activeEmoteElements.forEach(element => {
    if (element._playerIndex === index) {
      if (element._fadeTimeout) clearTimeout(element._fadeTimeout);
      if (element._removeTimeout) clearTimeout(element._removeTimeout);
      if (element.pause && typeof element.pause === 'function') element.pause();
      if (element.parentNode) element.parentNode.removeChild(element);
    }
  });
  activeEmoteElements = activeEmoteElements.filter(element => element._playerIndex !== index);

  const usernameEl = tags[index].querySelector('[data-test-element="user-tagline-username"]');
  if (!usernameEl) return;

  const r = usernameEl.getBoundingClientRect();
  
  // Create appropriate media element based on emote type
  const popup = window.ChessEmotes.createEmoteElement(emoteData);

  // Track this element for cleanup
  activeEmoteElements.push(popup);

  // Animation direction based on player position
  const isTopPlayer = index === 0;
  const startY = isTopPlayer ? r.top + window.scrollY - 10 : r.top + window.scrollY - 40;
  const directionIn = isTopPlayer ? 60 : -60;
  const directionOut = isTopPlayer ? 90 : -90;

  // Enhanced smooth animation setup
  Object.assign(popup.style, {
    position: 'absolute',
    top: `${startY}px`,
    left: `${r.left + window.scrollX + r.width - 40}px`,
    width: '80px',
    height: '80px',
    zIndex: 10000,
    opacity: '0',
    transform: `translateY(${isTopPlayer ? -20 : 20}px)`, // Start slightly offset
    transition: 'transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.3s ease-in',
    pointerEvents: 'none',
    objectFit: 'cover',
    borderRadius: '8px'
  });

  // Append to DOM first with initial state
  document.body.appendChild(popup);
  popup._emoteData = emoteData; // Track emote data for cleanup

  // Force browser reflow to ensure transition works
  void popup.offsetHeight;

  // Animate in with requestAnimationFrame for smooth entry
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      popup.style.opacity = '1';
      popup.style.transform = `translateY(${directionIn}px)`;
    });
  });

  // Default values
  let emoteDuration = window.ChessEmotes.getEmoteDuration(emoteData);
  let fadeOutDelay = 1000;

  // Handle video-specific setup
  if (window.ChessEmotes.isVideoEmote(emoteData)) {
    // Set up video event handlers before any timeouts
    popup.addEventListener('loadeddata', () => {
      // Video is ready to play
      popup.play().catch(e => {
        if (window.ChessEmotes.log) {
          window.ChessEmotes.log("⚠️ Error playing video emote:", e);
        }
      });
    });

    // Handle when video metadata is loaded (duration is available)
    popup.addEventListener('loadedmetadata', () => {
      if (popup.duration && !isNaN(popup.duration)) {
        const videoDurationMs = Math.max(popup.duration * 1000, 2000); // At least 2 seconds
        if (window.ChessEmotes.log) {
          window.ChessEmotes.log("📺 Video duration detected:", popup.duration, "seconds");
        }
        
        // Update cooldown if this is our own emote (not from opponent)
        if (!fromOpponent && currentCooldownTimeout) {
          clearTimeout(currentCooldownTimeout);
          currentCooldownTimeout = setTimeout(() => {
            canSendEmote = true;
            if (window.ChessEmotes.log) {
              window.ChessEmotes.log("✅ Can send emote again (updated with video duration)");
            }
          }, videoDurationMs);
          if (window.ChessEmotes.log) {
            window.ChessEmotes.log("⏰ Cooldown updated to actual video duration:", videoDurationMs, "ms");
          }
          
          // También actualiza el cooldown de animación para que coincida exactamente con el de envío
          if (currentAnimationTimeout) {
            clearTimeout(currentAnimationTimeout);
          }
          canAnimateEmote = false; // Reset it
          currentAnimationTimeout = setTimeout(() => {
            canAnimateEmote = true;
            currentAnimationTimeout = null;
            if (window.ChessEmotes.log) {
              window.ChessEmotes.log("✅ Can animate emote again (updated with video duration)");
            }
          }, videoDurationMs); // Use exact same duration
        }
        
        // Clear any existing timeouts and set new ones with correct duration
        clearTimeout(popup._fadeTimeout);
        clearTimeout(popup._removeTimeout);
        
        // Set new timeouts with video duration
        popup._fadeTimeout = setTimeout(() => {
          popup.style.opacity = '0';
          popup.style.transform = `translateY(${directionOut}px)`;
        }, videoDurationMs - 500); // Start fading 500ms before video ends
        
        popup._removeTimeout = setTimeout(() => {
          // Stop video before removing
          if (popup.pause) {
            popup.pause();
          }
          
          // Remove from active elements
          const index = activeEmoteElements.indexOf(popup);
          if (index > -1) {
            activeEmoteElements.splice(index, 1);
          }
          
          popup.remove();
        }, videoDurationMs);
      }
    });

    // Add ended event listener to clean up
    popup.addEventListener('ended', () => {
      // Remove from active elements when video ends naturally
      const index = activeEmoteElements.indexOf(popup);
      if (index > -1) {
        activeEmoteElements.splice(index, 1);
      }
      // Remove the element immediately when video ends
      popup.remove();
    });
  }

  if (!fromOpponent) {
    canAnimateEmote = false;
    
    // Clear any existing animation timeout
    if (currentAnimationTimeout) {
      clearTimeout(currentAnimationTimeout);
    }
    
    // Use dynamic duration for animation cooldown too, but keep it in sync with send cooldown
    const animationCooldown = window.ChessEmotes.getEmoteDuration(emoteData);
    currentAnimationTimeout = setTimeout(() => {
      canAnimateEmote = true;
      currentAnimationTimeout = null;
      if (window.ChessEmotes.log) {
        window.ChessEmotes.log("✅ Can animate emote again");
      }
    }, animationCooldown);
  }

  // Solo setea timeouts si no es video
  if (!window.ChessEmotes.isVideoEmote(emoteData)) {
    popup._fadeTimeout = setTimeout(() => {
      popup.style.opacity = '0';
      popup.style.transform = `translateY(${directionOut}px)`;
    }, fadeOutDelay);

    popup._removeTimeout = setTimeout(() => {
      const idx = activeEmoteElements.indexOf(popup);
      if (idx > -1) activeEmoteElements.splice(idx, 1);
      popup.remove();
    }, emoteDuration);
  } else {
    // Fallback para videos
    popup._fadeTimeout = setTimeout(() => {
      popup.style.opacity = '0';
      popup.style.transform = `translateY(${directionOut}px)`;
    }, 4500);

    popup._removeTimeout = setTimeout(() => {
      if (popup.pause) popup.pause();
      const idx = activeEmoteElements.indexOf(popup);
      if (idx > -1) activeEmoteElements.splice(idx, 1);
      popup.remove();
    }, 5000);
  }
};

window.ChessEmotes.sendEmote = function(emoteData, socket) {
  // Check if muted first
  if (window.ChessEmotes.isMuted) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("🔇 Cannot send emote - muted");
    }
    return false;
  }

  if (!canSendEmote) {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("⏳ Esperando a que termine la animación actual");
    }
    return false;
  }

  if (socket?.readyState === WebSocket.OPEN) {
    // Handle both old string format and new object format
    const emoteToSend = typeof emoteData === 'string' 
      ? { id: emoteData, type: 'png' } 
      : emoteData;
      
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("📤 Enviando emote:", emoteToSend);
    }
    socket.send(JSON.stringify({ type: 'emote', emoteData: emoteToSend }));
    canSendEmote = false;

    // Clear any existing cooldown
    if (currentCooldownTimeout) {
      clearTimeout(currentCooldownTimeout);
    }

    // Use dynamic cooldown based on emote duration
    const emoteCooldown = window.ChessEmotes.getEmoteDuration(emoteData);
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("⏰ Emote cooldown set to:", emoteCooldown, "ms");
    }

    currentCooldownTimeout = setTimeout(() => {
      canSendEmote = true;
      currentCooldownTimeout = null;
      if (window.ChessEmotes.log) {
        window.ChessEmotes.log("✅ Can send emote again");
      }
    }, emoteCooldown);
    
    return true;
  } else {
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("⚠️ No se envía emote, WS no listo");
    }
    return false;
  }
};
