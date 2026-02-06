// UI management functions - simplified version
window.ChessEmotes = window.ChessEmotes || {};

let btn = null;
let menu = null;
let manualPositioning = false;
let currentEmotePage = 0;
let playerEmotes = null;

function showMenuSmooth() {
  if (!menu) return;
  menu.style.opacity = '0';
  menu.style.transform = 'scale(0.95)';
  menu.style.display = 'block';
  setTimeout(() => {
    menu.style.opacity = '1';
    menu.style.transform = 'scale(1)';
  }, 10);
}

function hideMenuSmooth() {
  if (!menu) return;
  menu.style.opacity = '0';
  menu.style.transform = 'scale(0.95)';
  setTimeout(() => {
    menu.style.display = 'none';
  }, 300);
}

window.ChessEmotes.hasUI = function() {
  return !!document.getElementById('emote-btn');
};

window.ChessEmotes.isUIInjected = function() {
  return window.ChessEmotes.hasUI();
};

// This function is now responsible ONLY for loading data.
// It should be called for both players and spectators.
window.ChessEmotes.initializeEmoteData = function(myUser) {
  // Store current game user for later reference
  window.ChessEmotes.currentGameUser = myUser;
  
  return window.ChessEmotes.loadPlayerEmotes(myUser).then(emotes => {
    playerEmotes = emotes;
    if (window.ChessEmotes.log) {
      window.ChessEmotes.log("✅ Emote data initialized for user:", myUser);
    }
    // Update mute state after loading, as it might affect UI later
    if (window.ChessEmotes.updateMuteUI) {
      window.ChessEmotes.updateMuteUI();
    }
  }).catch(err => {
    console.error("❌ Failed to initialize emote data:", err);
  });
};

window.ChessEmotes.createUI = function(myUser, gameId, opponentUser) {
  // This function now ONLY creates the visible UI elements.
  // It should only be called for players.
  
  // Prevent duplicate UI creation
  if (window.ChessEmotes.hasUI()) {
    console.log("⏩ UI already exists, skipping creation");
    return;
  }
  
  if (window.ChessEmotes.isSpectator) {
    const me = window.ChessEmotes.getAuthenticatedUsername();
    const { User1, User2 } = window.ChessEmotes.getPlayerNames();
    if (window.ChessEmotes.isSpectator(me, User1, User2)) {
      return; // Failsafe, but main.js should prevent this.
    }
  }

  // Create button
  btn = document.createElement('button');
  btn.id = 'emote-btn';
  btn.textContent = '😂';

  Object.assign(btn.style, {
    position: 'absolute',
    padding: '8px 12px',
    fontSize: '25px',
    backgroundColor: 'rgba(81, 80, 76, 0.5)',
    backdropFilter: 'blur(10px)',
    border: '2px solid black',
    borderRadius: '20px 5px 20px 5px',
    boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
    cursor: 'pointer',
    zIndex: 10000,
    color: 'white',
    transition: 'all 0.3s cubic-bezier(.4,0,.2,1)',
    userSelect: 'none'
  });

  btn.onmouseenter = () => {
    btn.style.backgroundColor = 'rgba(81, 80, 76, 0.7)';
    btn.style.boxShadow = '4px 4px 10px black';
    btn.style.transform = 'scale(1.08)';
  };
  btn.onmouseleave = () => {
    btn.style.backgroundColor = 'rgba(81, 80, 76, 0.5)';
    btn.style.boxShadow = '0 4px 12px rgba(0,0,0,0.3)';
    btn.style.transform = 'scale(1)';
  };

  // Set initial button state based on mute
  if (window.ChessEmotes.isMuted) {
    btn.style.backgroundColor = 'rgba(81, 80, 76, 0.3)';
    btn.style.opacity = '0.6';
    btn.textContent = '🔇';
  } else {
    btn.style.backgroundColor = 'rgba(81, 80, 76, 0.5)';
    btn.style.opacity = '1';
    btn.textContent = '😂';
  }

  // Create menu
  menu = document.createElement('div');
  menu.id = 'emote-menu';
  Object.assign(menu.style, {
    position: 'absolute',
    backgroundColor: 'rgba(81, 80, 76, 0.5)',
    backdropFilter: 'blur(10px)',
    border: '2px solid black',
    borderRadius: '20px',
    padding: '10px',
    display: 'none',
    zIndex: 10001,
    boxShadow: '4px 4px 10px black',
    fontFamily: 'Arial, sans-serif',
    transition: 'opacity 0.3s cubic-bezier(.4,0,.2,1), transform 0.3s cubic-bezier(.4,0,.2,1)'
  });

  // Título
  const titulo = document.createElement('div');
  titulo.textContent = 'Chessmotes';
  titulo.style.cssText = `
    color: #fff;
    font-family: arial;
    font-size: 14px;
    font-weight: 600;
    text-align: center;
    text-shadow: 4px 4px 10px black;
    margin-bottom: 6px;
  `;
  menu.appendChild(titulo);

  // Mute button visible y elegante
  const muteButton = document.createElement('button');
  muteButton.id = 'mute-button';
  muteButton.style.cssText = `
    background: rgba(81, 80, 76, 0.5);
    backdrop-filter: blur(10px);
    border: 1px solid black;
    border-radius: 8px;
    color: #fff;
    padding: 4px 12px;
    font-size: 13px;
    font-family: arial;
    font-weight: 600;
    cursor: pointer;
    margin: 0 auto 8px auto;
    display: block;
    transition: all 0.3s cubic-bezier(.4,0,.2,1);
    box-shadow: 0 2px 8px rgba(0,0,0,0.10);
  `;
  menu.appendChild(muteButton);

  // Actualiza el texto y color según el estado de mute
  function updateMuteButton() {
    const isMuted = window.ChessEmotes.isMuted;
    muteButton.textContent = isMuted ? '🔇 Unmute' : '🔊 Mute';
    muteButton.style.background = isMuted
      ? 'rgba(81, 80, 76, 0.3)'
      : 'rgba(81, 80, 76, 0.5)';
    muteButton.style.borderColor = 'black';
    muteButton.style.opacity = isMuted ? '0.7' : '1';
  }
  updateMuteButton();

  muteButton.onmouseenter = () => {
    muteButton.style.background = 'rgba(81, 80, 76, 0.7)';
    muteButton.style.transform = 'scale(1.07)';
  };
  muteButton.onmouseleave = () => {
    updateMuteButton();
    muteButton.style.transform = 'scale(1)';
  };
  muteButton.onclick = (e) => {
    e.stopPropagation();
    window.ChessEmotes.toggleMute();
    updateMuteButton();
    hideMenuSmooth();
  };

  // Crear contenedor para emotes (sin flechas - solo defaults)
  const menuContent = document.createElement('div');
  menuContent.style.display = 'flex';
  menuContent.style.alignItems = 'center';
  menuContent.style.justifyContent = 'center';

  // Emotes container - grid dinámico basado en cantidad de defaults
  const emotesContainer = document.createElement('div');
  emotesContainer.className = 'emotes-container';
  Object.assign(emotesContainer.style, {
    display: 'grid',
    gap: '8px',
    padding: '8px',
    background: 'rgba(255,255,255,0.1)',
    borderRadius: '8px'
  });
  menuContent.appendChild(emotesContainer);

  // Añadir menuContent al menú principal
  menu.appendChild(menuContent);

  // Add drag and drop functionality
  let isDragging = false;
  let offsetX = 0;
  let offsetY = 0;
  let dragDistance = 0;
  let justDragged = false;
  let mouseDownTime = 0;
  let mouseDownInMenu = false;

  btn.onmousedown = (e) => {
    mouseDownTime = Date.now();
    mouseDownInMenu = menu && menu.style.display === 'block';
    
    isDragging = true;
    dragDistance = 0;
    justDragged = false;
    offsetX = e.clientX - btn.getBoundingClientRect().left;
    offsetY = e.clientY - btn.getBoundingClientRect().top;
    manualPositioning = true;
    btn.style.transition = 'none';
    document.body.style.userSelect = 'none';

    // If menu is open, close it immediately
    if (menu && menu.style.display === 'block') {
      hideMenuSmooth();
    }

    e.preventDefault();
  };

  // Global mousemove listener for smooth dragging
  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    dragDistance += Math.abs(e.movementX) + Math.abs(e.movementY);
    btn.style.left = `${e.clientX - offsetX}px`;
    btn.style.top = `${e.clientY - offsetY}px`;
  });

  // Global mouseup listener
  document.addEventListener('mouseup', (e) => {
    if (isDragging) {
      isDragging = false;
      document.body.style.userSelect = '';
      btn.style.transition = '';

      const mouseUpTime = Date.now();
      const clickDuration = mouseUpTime - mouseDownTime;

      if (dragDistance > 5) {
        justDragged = true;
        setTimeout(() => { justDragged = false }, 100);
      } else {
        // This was a click (not a drag)
        handleButtonClick(clickDuration, mouseDownInMenu);
      }
    }
  });

  // Handle button click logic
  function handleButtonClick(clickDuration, wasMenuOpen) {
    // If menu was open when we clicked, don't reopen it regardless of click duration
    if (wasMenuOpen) {
      if (window.ChessEmotes.log) {
        window.ChessEmotes.log("🛑 Menu was open, staying closed");
      }
      return;
    }

    // Handle double-click to unmute (only if menu wasn't open)
    const currentTime = Date.now();
    const timeSinceLastClick = currentTime - lastClickTime;
    lastClickTime = currentTime;

    if (window.ChessEmotes.isMuted && timeSinceLastClick < 300) {
      if (window.ChessEmotes.log) {
        window.ChessEmotes.log("🔊 Double-click detected, unmuting");
      }
      window.ChessEmotes.toggleMute();
      return;
    }

    // Prevent opening menu when muted (single click)
    if (window.ChessEmotes.isMuted) {
      if (window.ChessEmotes.log) {
        window.ChessEmotes.log("🔇 Muted - menu blocked (double-click to unmute)");
      }
      return;
    }

    // Open menu for normal clicks
    currentEmotePage = 0;
    buildEmotePage(0);
    showMenuSmooth();
    positionMenu();
  }

  // Button click handler with double-click for unmute (simplified)
  let lastClickTime = 0;
  btn.onclick = (e) => {
    // Prevent the onclick event from firing - we handle everything in mouseup
    e.preventDefault();
    e.stopPropagation();
  };

  // Don't build the emote page here - wait until initializeEmoteData completes
  // buildEmotePage(0) will be called when the menu is opened

  // Update the mute button's appearance based on the current state.
  window.ChessEmotes.updateMuteUI();

  // Add to DOM
  document.body.appendChild(btn);
  document.body.appendChild(menu);

  window.ChessEmotes.positionElements();

  if (window.ChessEmotes.log) {
    window.ChessEmotes.log("✅ UI creada para jugador:", myUser);
  }
};

function buildEmotePage(page = 0) {
  if (!playerEmotes || !menu) {
    console.error("❌ buildEmotePage failed: playerEmotes=", playerEmotes, "menu=", menu);
    return;
  }
  
  const emotesContainer = menu.querySelector('.emotes-container');
  const muteButton = menu.querySelector('#mute-button');
  
  if (!emotesContainer) {
    console.error("❌ emotesContainer not found");
    return;
  }
  
  // Update mute button state
  if (muteButton) {
    const isMuted = window.ChessEmotes.isMuted;
    muteButton.textContent = isMuted ? '🔇 Unmute' : '🔊 Mute';
    muteButton.style.background = isMuted ? 'rgba(255, 100, 100, 0.3)' : 'rgba(255, 255, 255, 0.2)';
    muteButton.style.borderColor = isMuted ? 'rgba(255, 100, 100, 0.5)' : 'rgba(255, 255, 255, 0.3)';
  }
  
  // Clear current emotes
  emotesContainer.innerHTML = '';
  
  // Solo mostrar los emotes guardados en defaults (filtrar nulls)
  const emotesToShow = (playerEmotes.defaultEmotes || []).filter(e => e !== null);
  
  // Configurar grid dinámico basado en cantidad de emotes
  const count = emotesToShow.length;
  if (count <= 3) {
    emotesContainer.style.gridTemplateColumns = `repeat(${count}, 1fr)`;
    emotesContainer.style.gridTemplateRows = '1fr';
  } else if (count <= 6) {
    emotesContainer.style.gridTemplateColumns = 'repeat(3, 1fr)';
    emotesContainer.style.gridTemplateRows = count <= 3 ? '1fr' : 'repeat(2, 1fr)';
  } else {
    emotesContainer.style.gridTemplateColumns = 'repeat(3, 1fr)';
    emotesContainer.style.gridTemplateRows = `repeat(${Math.ceil(count / 3)}, 1fr)`;
  }
  
  // Add emotes to container
  emotesToShow.forEach(emoteData => {
    // For menu display, always use img element (static thumbnail)
    const img = document.createElement('img');
    
    // For video emotes, don't try to load them as images - show placeholder
    if (window.ChessEmotes.isVideoEmote(emoteData)) {
      img.src = window.ChessEmotes.getEmotePreviewURL(emoteData);
      
      // Add error handling for failed image loads
      img.onerror = () => {
        if (window.ChessEmotes.log) {
          window.ChessEmotes.log("[WARNING] Failed to load emote:", emoteData);
        }
        // Show empty placeholder instead of fallback image
        img.style.backgroundColor = '#444';
        img.style.border = '2px solid #666';
        img.removeAttribute('src');
      };
    } else {
      // For image emotes (PNG/GIF), set the src normally
      img.src = window.ChessEmotes.getEmoteURL(emoteData);
      
      // Add error handling for failed image loads
      img.onerror = () => {
        if (window.ChessEmotes.log) {
          window.ChessEmotes.log("[WARNING] Failed to load emote:", emoteData);
        }
        // Show empty placeholder instead of fallback image
        img.style.backgroundColor = '#444';
        img.style.border = '2px solid #666';
        img.removeAttribute('src');
      };
    }
    
    // Apply common styling
    Object.assign(img.style, {
      width: '36px',
      height: '36px',
      margin: '2px',
      cursor: 'pointer',
      borderRadius: '6px',
      transition: 'all 0.2s ease',
      border: '2px solid transparent',
      objectFit: 'cover', // Maintain aspect ratio
      display: 'inline-block' // Ensure proper display for placeholders
    });
    
    // Hover effect
    img.onmouseenter = () => {
      img.style.transform = 'scale(1.1)';
      img.style.border = '2px solid rgba(255,255,255,0.6)';
      img.style.boxShadow = '0 4px 8px rgba(0,0,0,0.3)';
    };
    img.onmouseleave = () => {
      img.style.transform = 'scale(1)';
      img.style.border = '2px solid transparent';
      img.style.boxShadow = 'none';
    };
    
    img.onclick = () => {
    window.ChessEmotes.showEmotePopup(emoteData, false);  // false = emisor local
    const currentSocket = window.ChessEmotes.getSocket();
    window.ChessEmotes.sendEmote(emoteData, currentSocket);
    hideMenuSmooth();
};
    emotesContainer.appendChild(img);
  });
  
  currentEmotePage = 0; // Siempre página 0 ahora
  if (window.ChessEmotes.log) {
    window.ChessEmotes.log("📄 Emotes defaults mostrados:", emotesToShow.length);
  }
}

function positionMenu() {
  if (!btn || !menu) return;
  
  const rect = btn.getBoundingClientRect();
  const menuWidth = menu.offsetWidth || 250;
  const menuHeight = menu.offsetHeight || 120;

  menu.style.top = (rect.top + window.scrollY - menuHeight - 10) + 'px';
  menu.style.left = (rect.left + window.scrollX + rect.width - menuWidth) + 'px';
}

window.ChessEmotes.positionElements = function() {
  if (!btn || !menu) return;

  // Don't auto-position if user has manually positioned the button
  if (manualPositioning) return;

  const playerTaglines = document.querySelectorAll('.player-tagline');
  if (playerTaglines.length < 2) return;

  const target = playerTaglines[1];
  const rect = target.getBoundingClientRect();

  btn.style.top = (rect.top + window.scrollY + 5) + 'px';
  btn.style.left = (rect.right + window.scrollX - 35) + 'px';

  if (menu.style.display === 'block') {
    positionMenu();
  }
};

window.ChessEmotes.removeUI = function() {
  if (btn) {
    btn.remove();
    btn = null;
  }
  if (menu) {
    menu.remove();
    menu = null;
  }
  manualPositioning = false;
  currentEmotePage = 0;
  playerEmotes = null;
  if (window.ChessEmotes.log) {
    window.ChessEmotes.log("🧹 UI removida");
  }
};

// Function to rebuild emote menu when emotes are updated from popup
window.ChessEmotes.rebuildEmoteMenu = async function() {
  if (!playerEmotes || !menu) {
    console.log('[UI] No active menu to rebuild');
    return;
  }
  
  // Get username from current playerEmotes
  const username = window.ChessEmotes.currentGameUser;
  if (!username) return;
  
  // Reload emotes from cache (which was just refreshed)
  const newEmotes = await window.ChessEmotes.loadPlayerEmotes(username);
  if (newEmotes) {
    playerEmotes = newEmotes;
    buildEmotePage(0);
    console.log('[UI] ✅ Emote menu rebuilt with new defaults');
  }
};

// Function to update UI elements when mute state changes
window.ChessEmotes.updateMuteUI = function() {
  // Update main button
  if (btn) {
    if (window.ChessEmotes.isMuted) {
      btn.style.backgroundColor = 'rgba(81, 80, 76, 0.3)';
      btn.style.opacity = '0.6';
      btn.textContent = '🔇';
    } else {
      btn.style.backgroundColor = 'rgba(81, 80, 76, 0.5)';
      btn.style.opacity = '1';
      btn.textContent = '😂';
    }
  }
  
  // Update mute button in menu if it exists
  const muteButton = menu?.querySelector('#mute-button');
  if (muteButton) {
    const isMuted = window.ChessEmotes.isMuted;
    muteButton.textContent = isMuted ? '🔇 Unmute' : '🔊 Mute';
    muteButton.style.background = isMuted ? 'rgba(81, 80, 76, 0.3)' : 'rgba(81, 80, 76, 0.5)';
    muteButton.style.borderColor = 'black';
  }
};

// Agrega estilos globales para smooth UI
(function injectChessmotesStyles() {
  if (document.getElementById('chessmotes-ui-style')) return;
  const style = document.createElement('style');
  style.id = 'chessmotes-ui-style';
  style.textContent = `
    .fondo-boton {
      background-image: linear-gradient(to right, #c7bcb1, #6a974f);
      border-radius: 20px 5px 20px 5px;
      width: 60px;
      height: 60px;
      font-size: 25px;
      border: 2px solid #312e2b;
      transition: all 0.3s ease;
      align-items: center;
      margin-top: 250px;
      margin-left: 250px;
    }
    .fondo-boton.activo {
      background-image: linear-gradient(to left, #6a974f, #c7bcb1);
      border-radius: 20px 5px 20px 5px;
      width: 60px;
      height: 60px;
      font-size: 25px;
      box-shadow: 4px 4px 10px black;
      border: 2px solid #312e2b;
      margin-left: 150px;
      transition: all 0.3s ease;
    }
    .Caja {
      display: inline;
      padding: 2px;
      background-image: linear-gradient(to right, #6a974f, #224d0a);
      border-radius: 20px 20px 20px 20px;
      border: 2px solid #312e2b;
      margin-left: 7px;
      transition: all 0.3s ease;
    }
    .Caja.activo {
      background-image: linear-gradient(to right, #6a974f, #224d0a);
      padding: 50px 70px;
      border-radius: 20px 20px 20px 20px;
      border: 2px solid #312e2b;
      display: inline-block;
      align-items: center;
      margin-left: 7px;
      transition: all 0.3s ease;
      box-shadow: 4px 4px 10px black;
    }
    .Titulo-Caja {
      color: transparent;
      font-family: arial;
      font-size: 1px;
      font-weight: 600;
      font-style: normal;
      text-align: center;
      letter-spacing: 0px;
      transition: all 0.3s ease;
      vertical-align: bottom;
    }
    .Titulo-Caja.activo {
      display: inline-block;
      color: #ffffff;
      font-family: arial;
      font-size: 14px;
      font-weight: 600;
      font-style: normal;
      letter-spacing: 1px;
      text-shadow: 4px 4px 10px black;
      transition: all 0.3s ease;
      transform: translateY(25px);
      margin-bottom: 2px;
    }
    .Subtitulo-Caja {
      color: transparent;
      font-family: arial;
      font-size: 1px;
      font-weight: 600;
      font-style: normal;
      text-align: bottom;
      letter-spacing: 0px;
      transition: all 0.3s ease;
      vertical-align: bottom;
    }
    .Subtitulo-Caja.activo {
      display: inline-block;
      color: #ffffff;
      font-family: arial;
      font-size: 8px;
      font-weight: 600;
      font-style: normal;
      letter-spacing: 0px;
      transition: all 0.3s ease;
      transform: translateX(-75px) translateY(33px);
      margin-top: 2px;
    }
  `;
  document.head.appendChild(style);
})();
