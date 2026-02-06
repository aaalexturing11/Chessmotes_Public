/* ===============================================
 * CHESSMOTES - LEGACY CONTENT SCRIPT
 * ===============================================
 * This file has been refactored and moved to main.js with modules.
 * This file is kept as a reference or backup.
 * 
 * The new structure is:
 * - main.js (main entry point)
 * - modules/config.js (configuration and constants)
 * - modules/utils.js (utility functions)
 * - modules/gameState.js (game state detection)
 * - modules/emotes.js (emote handling and animation)
 * - modules/websocket.js (WebSocket communication)
 * - modules/ui.js (UI creation and management)
 * 
 * Use main.js as the primary content script in manifest.json
 */

// Legacy code moved to modules - see main.js for the new implementation
console.log("[ChessEmotes] Legacy content.js loaded - use main.js instead");

/* ------------------- CONFIG ------------------- */
const DEBUG = true;
const WS_URL = "wss://localhost:3000";
const EMOTE_IDS = ['emote1', 'emote2', 'emote3'];      // sin extensión - deprecated, kept for compatibility
const EMOTES_PER_PAGE = 6;
let canSendEmote = true;
let canAnimateEmote = true;
let socket, btn, menu;
let isSpectatorMode = false; // Track if we're in spectator mode

// Emote menu state
let currentEmotePage = 0; // 0 = default page, 1+ = additional pages
let playerEmotes = {
  defaultEmotes: ['emote1', 'emote2', 'emote3', 'emote4', 'emote5', 'emote6'],
  allEmotes: ['emote1', 'emote2', 'emote3', 'emote4', 'emote5', 'emote6', 'emote7', 'emote8', 'emote9', 'emote10', 'emote11', 'emote12', 'emote13', 'emote14', 'emote15']
};

function log(...args) {
  if (DEBUG) console.log("[ChessEmotes]", ...args);
}

function getEmoteURL(id) {
  return chrome.runtime.getURL(`assets/${id}.png`);
}

/* 🔐 O/* ------------- OBSERVADOR PRINCIPAL ------------- */
let uiInjectionTimeout = null;

const mainObserver = new MutationObserver(() => {
  // Debounce the UI injection to prevent multiple rapid calls
  if (uiInjectionTimeout) {
    clearTimeout(uiInjectionTimeout);
  }
  
  uiInjectionTimeout = setTimeout(() => {
    injectUI();
  }, 100); // Wait 100ms before injecting UI
});

mainObserver.observe(document.body, {
  childList: true,
  subtree: true
});

// Trigger initial injection with delay
setTimeout(() => {
  injectUI();
}, 200);

/* 🔐 Obtener el nombre de usuario autenticado (seguro) */
function getAuthenticatedUsername() {
  const el = document.querySelector('#notifications-request');
  const user = el?.getAttribute('username');
  if (!user) {
    log("⚠️ No se pudo obtener el usuario autenticado desde #notifications-request");
    return "guest" // Testing
  }
  return user;
}

/* 📊 Cargar emotes del jugador desde la base de datos */
async function loadPlayerEmotes(username) {
  try {
    // TODO: Replace with actual database call
    // const response = await fetch(`/api/player-emotes/${username}`);
    // const data = await response.json();
    // return data;
    
    // Mock data for now - replace with actual database call
    const mockEmotes = {
      defaultEmotes: ['emote1', 'emote2', 'emote3', 'emote4', 'emote5', 'emote6'],
      allEmotes: ['emote1', 'emote2', 'emote3', 'emote4', 'emote5', 'emote6', 'emote7', 'emote8', 'emote9', 'emote10', 'emote11', 'emote12', 'emote13', 'emote14', 'emote15']
    };
    
    log("📊 Emotes cargados para", username, ":", mockEmotes);
    return mockEmotes;
  } catch (error) {
    log("❌ Error cargando emotes:", error);
    return playerEmotes; // fallback to default
  }
}

/* ---------------- FUNCIONES DE RED ---------------- */
function connectWebSocket(roomId, myUser, opponentUser) {
  log("Conectando WS →", WS_URL, " room:", roomId, " user:", myUser);
  
  // Close existing socket if any
  if (socket) {
    socket.close();
  }
  
  socket = new WebSocket(WS_URL);
  isSpectatorMode = false; // Mark as player mode

  socket.addEventListener('open', () => {
    log("✅ WS abierto");
    log("Registrando en sala:", roomId, "con usuario:", myUser, "oponente:", opponentUser);
    socket.send(JSON.stringify({
      type: 'register',
      roomId,
      username: myUser,
      opponent: opponentUser
    }));
  });

  socket.addEventListener('error', err => log("❌ WS error:", err));
  socket.addEventListener('close', () => {
    log("🔴 WS cerrado");
    socket = null; // Clear the socket reference
    isSpectatorMode = false; // Reset spectator mode
  });

  socket.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'emote') {
      log("📩 Emote recibido:", msg.id, "from:", msg.sender);
      showEmotePopup(getEmoteURL(msg.id), true, msg.sender);  // From opponent
    }
  });

  socket.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);

    if (msg.type === 'error') {
      log("🚫 Error desde servidor:", msg.error);
      socket.close();

      // Si ya habíamos mostrado la UI, la removemos
      if (btn) btn.remove();
      if (menu) menu.remove();
      btn = menu = undefined;
      return;
    }

    if (msg.type === 'emote') {
      log("📩 Emote recibido:", msg.id, "from:", msg.sender);
      showEmotePopup(getEmoteURL(msg.id), true, msg.sender); // ← true indica que es recibido
    }
  });

}

function connectSpectatorWebSocket(roomId, player1, player2) {
  const myUser = getAuthenticatedUsername();
  log("🎭 Conectando como espectador WS →", WS_URL, " room:", roomId, " spectator:", myUser, " players:", player1, "vs", player2);
  
  // Close existing socket if any
  if (socket) {
    socket.close();
  }
  
  socket = new WebSocket(WS_URL);
  isSpectatorMode = true; // Mark as spectator mode

  socket.addEventListener('open', () => {
    log("✅ WS espectador abierto");
    // Register as spectator - send the actual player names, not spectator info
    socket.send(JSON.stringify({
      type: 'register',
      roomId,
      username: myUser,  // Use spectator's username
      player1: player1,  // Actual player 1
      player2: player2,  // Actual player 2
      isSpectator: true  // Explicitly mark as spectator
    }));
  });

  socket.addEventListener('error', err => log("❌ WS espectador error:", err));
  socket.addEventListener('close', () => {
    log("🔴 WS espectador cerrado");
    socket = null; // Clear the socket reference
    isSpectatorMode = false; // Reset spectator mode
  });

  socket.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    
    if (msg.type === 'error') {
      log("🚫 Error desde servidor (espectador):", msg.error);
      if (msg.error === 'Room does not exist') {
        log("🏠 Sala no existe, cancelando conexión de espectador");
      }
      socket.close();
      return;
    }

    if (msg.type === 'room_closed') {
      log("🏠 Sala cerrada por el servidor:", msg.message);
      socket.close();
      return;
    }

    if (msg.type === 'emote') {
      log("📩 Emote recibido (espectador):", msg.id, "from:", msg.sender);
      // For spectators, show emote from the correct player using sender info
      showEmotePopup(getEmoteURL(msg.id), true, msg.sender);
    }
  });
}

function sendEmote(id) {
  if (!canSendEmote) {
    log("⏳ Esperando a que termine la animación actual");
    return;
  }

  if (socket?.readyState === WebSocket.OPEN) {
    log("📤 Enviando emote:", id);
    socket.send(JSON.stringify({ type: 'emote', id }));
    canSendEmote = false;

    // Rehabilitar después de 1.8s (igual que duración de animación)
    setTimeout(() => {
      canSendEmote = true;
    }, 1800);
  } else {
    log("⚠️ No se envía emote, WS no listo");
  }
}


/* ----------- DETECTAR PARTIDA LIVE ACTIVA ----------- */
function isLiveGameActive() {
  const isLiveURL = location.pathname.includes('/game/live/');
  const resignBtn = document.querySelector('.resign-button-component');
  
  // Only log when DEBUG is enabled and not too frequently
  if (DEBUG && Math.random() < 0.1) { // Log only 10% of the time to reduce spam
    log("check isLiveGameActive → URL ok?", isLiveURL, "  resignBtn?", !!resignBtn);
  }
  // return isLiveURL && !!resignBtn;
  return !!resignBtn; // Solo verificar si el botón de rendirse existe
}

/* ----------- DETECTAR SI ERES ESPECTADOR ----------- */
function isSpectator() {
  const isLiveURL = location.pathname.includes('/game/live/');
  const resignBtn = document.querySelector('.resign-button-component');
  
  // if (!isLiveURL) return false;
  
  // Si hay botón de rendirse, definitivamente no eres espectador
  if (resignBtn) return false;
  
  // Verificar si tu username no coincide con ninguno de los jugadores
  const tags = document.querySelectorAll('.player-tagline');
  if (tags.length < 2) return false;
  
  const myUser = getAuthenticatedUsername();
  if (!myUser) return false;
  
  const User1 = tags[1].querySelector('[data-test-element="user-tagline-username"]')?.innerText?.trim();
  const User2 = tags[0].querySelector('[data-test-element="user-tagline-username"]')?.innerText?.trim();
  
  // Si tu username no coincide con ninguno de los jugadores, eres espectador
  // También verificar que los nombres sean válidos (no estén vacíos)
  const isSpectating = User1 && User2 && User1 !== myUser && User2 !== myUser;
  
  // Only log when DEBUG is enabled and not too frequently
  if (DEBUG && Math.random() < 0.1) { // Log only 10% of the time to reduce spam
    log("check isSpectator → myUser:", myUser, "Player1:", User1, "Player2:", User2, "isSpectating:", isSpectating);
  }
  return isSpectating;
}

/* ----------- DETECTAR SI HAY PARTIDA ACTIVA (para espectadores) ----------- */
function hasActiveGame() {
  // Simple check: if there are player names and a game URL, assume it's active
  // Let the server determine if the room actually exists
  const tags = document.querySelectorAll('.player-tagline');
  if (tags.length < 2) return false;
  
  const User1 = tags[1].querySelector('[data-test-element="user-tagline-username"]')?.innerText?.trim();
  const User2 = tags[0].querySelector('[data-test-element="user-tagline-username"]')?.innerText?.trim();
  
  // Check if usernames are valid and different
  if (!User1 || !User2 || User1 === User2) return false;
  
  // Check if it's a valid game URL
  const gameIdMatch = location.pathname.match(/\/game\/[^/]+\/(\d+)/);
  if (!gameIdMatch) return false;
  
  log("🎮 Partida detectada:", User1, "vs", User2);
  return true;
}

/* ------- MOSTRAR EMOTE CON ANIMACIÓN ------- */
function showEmotePopup(emoteSrc, fromOpponent = false, senderUsername = null) {
  const tags = document.querySelectorAll('.player-tagline');
  if (tags.length < 2) return;

  let index;
  if (senderUsername) {
    // Find which player sent the emote
    const User1 = tags[1].querySelector('[data-test-element="user-tagline-username"]')?.innerText?.trim();
    const User2 = tags[0].querySelector('[data-test-element="user-tagline-username"]')?.innerText?.trim();
    
    if (User1 === senderUsername) {
      index = 1; // Bottom player
    } else if (User2 === senderUsername) {
      index = 0; // Top player
    } else {
      index = fromOpponent ? 0 : 1; // Fallback to original logic
    }
  } else {
    // Original logic for players (not spectators)
    index = fromOpponent ? 0 : 1;
  }

  const usernameEl = tags[index].querySelector('[data-test-element="user-tagline-username"]');
  if (!usernameEl) return;

  const r = usernameEl.getBoundingClientRect();
  const popup = document.createElement('img');
  popup.src = emoteSrc;

  // Animation direction based on player position
  // Top player (index 0): animates downward
  // Bottom player (index 1): animates upward
  const isTopPlayer = index === 0;
  const startY = isTopPlayer ? r.top + window.scrollY - 10 : r.top + window.scrollY - 40;
  const directionIn = isTopPlayer ? 60 : -60;
  const directionOut = isTopPlayer ? 90 : -90;

  Object.assign(popup.style, {
    position: 'absolute',
    top: `${startY}px`,
    left: `${r.left + window.scrollX + r.width - 40}px`,
    width: '80px',
    height: '80px',
    zIndex: 10000,
    opacity: '0',
    transform: 'translateY(0px)',
    transition: 'transform 0.5s ease-out, opacity 0.5s ease-out',
    pointerEvents: 'none'
  });

  // Solo permitir animar si está habilitado o es del oponente
  if (!fromOpponent && !canAnimateEmote) {
    log("⏳ Animación local bloqueada");
    return;
  }

  document.body.appendChild(popup);

  if (!fromOpponent) {
    canAnimateEmote = false;
    setTimeout(() => canAnimateEmote = true, 1800);
  }

  void popup.offsetHeight;
  popup.style.opacity = '1';
  popup.style.transform = `translateY(${directionIn}px)`;

  setTimeout(() => {
    popup.style.opacity = '0';
    popup.style.transform = `translateY(${directionOut}px)`;
  }, 1000);

  setTimeout(() => popup.remove(), 1800);
}

/* ------------- POSICIONAR ELEMENTOS ------------- */
function positionElements() {
  if (manualPositioning || !btn || !menu) return;

  const playerTaglines = document.querySelectorAll('.player-tagline');
  if (playerTaglines.length < 2) return;

  const target = playerTaglines[1];
  const rect = target.getBoundingClientRect();

  btn.style.top  = `${rect.top + window.scrollY + 5}px`;
  btn.style.left = `${rect.right + window.scrollX - 35}px`;

  if (menu.style.display === 'block') {
    const menuWidth = menu.offsetWidth || 150;
    const menuHeight = menu.offsetHeight || 60;
    menu.style.top  = `${rect.top + window.scrollY - menuHeight - 10}px`;
    menu.style.left = `${rect.right + window.scrollX - menuWidth + 10}px`;
  }
}

let manualPositioning = false;

/* ------------- CREAR UI (intenta y dice por qué falla) ------------- */
function injectUI() {
  // Check if we already have UI or socket connection
  if (document.getElementById('emote-btn') || socket) {
    log("UI ya existía o socket ya conectado, skip");
    return true;
  }

  // Basic page structure check
  const tags = document.querySelectorAll('.player-tagline');
  if (tags.length < 2) {
    log("⏸ Aún no existen los 2 player-tagline");
    return false;
  }

  const User1 = tags[1].querySelector('[data-test-element="user-tagline-username"]')?.innerText?.trim();
  const User2 = tags[0].querySelector('[data-test-element="user-tagline-username"]')?.innerText?.trim();
  const myUser = getAuthenticatedUsername();

  const gameIdMatch = location.pathname.match(/\/game\/[^/]+\/(\d+)/);
  const gameId = gameIdMatch ? gameIdMatch[1] : null;

  if (!myUser || !gameId || !User1 || !User2) {
    log("⏸ gameId, myUser, o jugadores faltantes:", gameId, myUser, User1, User2);
    return false;
  }

  // Check if user is spectator
  const isUserSpectator = isSpectator();
  log("🎭 Usuario es espectador:", isUserSpectator);

  if (isUserSpectator) {
    // For spectators, just try to connect - let the server tell us if the room exists
    log("🎭 Conectando como espectador");
    connectSpectatorWebSocket(gameId, User1, User2);
    return true;
  }

  // For players, check if it's an active game with resign button
  if (!isLiveGameActive()) {
    log("⏸ No es partida live activa; no se inyecta aún");
    return false;
  }

  const opponentUser = User1 === myUser ? User2 : User1;

  /* --- Botón --- */
  btn = document.createElement('button');
  btn.id = 'emote-btn';
  btn.textContent = '😊';
  Object.assign(btn.style, {
    position: 'absolute',
    padding: '8px 12px',
    fontSize: '20px',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    border: '2px solid #4a5568',
    borderRadius: '12px',
    boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
    cursor: 'pointer',
    zIndex: 10000,
    color: 'white',
    transition: 'all 0.2s ease',
    userSelect: 'none'
  });

  // Add hover effects
  btn.onmouseenter = () => {
    btn.style.transform = 'scale(1.05)';
    btn.style.boxShadow = '0 6px 20px rgba(0,0,0,0.4)';
  };
  btn.onmouseleave = () => {
    btn.style.transform = 'scale(1)';
    btn.style.boxShadow = '0 4px 12px rgba(0,0,0,0.3)';
  };

  /* --- DRAG & DROP DEL BOTÓN --- */
  let isDragging = false;
  let offsetX = 0;
  let offsetY = 0;
  let dragDistance = 0;
  let justDragged = false;
  let menuJustClosedFromDrag = false;

  btn.onmousedown = (e) => {
  isDragging = true;
  dragDistance = 0;
  justDragged = false;
  offsetX = e.clientX - btn.getBoundingClientRect().left;
  offsetY = e.clientY - btn.getBoundingClientRect().top;
  manualPositioning = true;
  btn.style.transition = 'none';
  document.body.style.userSelect = 'none';

  if (menu && menu.style.display === 'block') {
  menu.style.display = 'none';
  menuJustClosedFromDrag = true;
  setTimeout(() => (menuJustClosedFromDrag = false), 100); // short delay to reset
}

  // Close the menu if it's open when starting a drag
  if (menu && menu.style.display === 'block') {
    menu.style.display = 'none';
    }
  };

  document.addEventListener('mousemove', (e) => {
    if (!isDragging) return;
    dragDistance += Math.abs(e.movementX) + Math.abs(e.movementY);
    btn.style.left = `${e.clientX - offsetX}px`;
    btn.style.top = `${e.clientY - offsetY}px`;
  });

  document.addEventListener('mouseup', () => {
    if (isDragging) {
      isDragging = false;
      document.body.style.userSelect = '';
      btn.style.transition = '';

      if (dragDistance > 5) {
        justDragged = true;
        setTimeout(() => { justDragged = false }, 100); // reset after short delay
      }
    }
  });

  /* --- Menú --- */
  menu = document.createElement('div');
  menu.id = 'emote-menu';
  Object.assign(menu.style, {
    position: 'absolute',
    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    border: '2px solid #4a5568',
    borderRadius: '12px',
    padding: '12px',
    display: 'none',
    zIndex: 10001,
    boxShadow: '0 8px 25px rgba(0,0,0,0.3)',
    minWidth: '250px',
    fontFamily: 'Arial, sans-serif'
  });

  // Create menu header
  const menuHeader = document.createElement('div');
  menuHeader.className = 'menu-header';
  menuHeader.style.color = 'white';
  menuHeader.style.fontSize = '14px';
  menuHeader.style.fontWeight = 'bold';
  menuHeader.style.textAlign = 'center';
  menuHeader.style.marginBottom = '8px';
  menuHeader.style.textShadow = '0 1px 2px rgba(0,0,0,0.5)';
  menuHeader.textContent = 'Emotes';
  menu.appendChild(menuHeader);

  // Create main content container
  const menuContent = document.createElement('div');
  menuContent.style.display = 'flex';
  menuContent.style.alignItems = 'center';
  menuContent.style.gap = '8px';
  menu.appendChild(menuContent);

  // Create left arrow
  const leftArrow = document.createElement('div');
  leftArrow.className = 'arrow-left';
  leftArrow.innerHTML = '◀';
  leftArrow.style.cssText = `
    color: white;
    font-size: 18px;
    cursor: pointer;
    padding: 8px;
    border-radius: 50%;
    background: rgba(255,255,255,0.2);
    transition: all 0.2s ease;
    user-select: none;
    display: none;
  `;
  leftArrow.onmouseenter = () => leftArrow.style.background = 'rgba(255,255,255,0.3)';
  leftArrow.onmouseleave = () => leftArrow.style.background = 'rgba(255,255,255,0.2)';
  leftArrow.onclick = () => navigateEmotes('prev');
  menuContent.appendChild(leftArrow);

  // Create emotes container
  const emotesContainer = document.createElement('div');
  emotesContainer.className = 'emotes-container';
  emotesContainer.style.cssText = `
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(2, 1fr);
    gap: 8px;
    padding: 8px;
    background: rgba(255,255,255,0.1);
    border-radius: 8px;
    flex: 1;
  `;
  menuContent.appendChild(emotesContainer);

  // Create right arrow
  const rightArrow = document.createElement('div');
  rightArrow.className = 'arrow-right';
  rightArrow.innerHTML = '▶';
  rightArrow.style.cssText = `
    color: white;
    font-size: 18px;
    cursor: pointer;
    padding: 8px;
    border-radius: 50%;
    background: rgba(255,255,255,0.2);
    transition: all 0.2s ease;
    user-select: none;
  `;
  rightArrow.onmouseenter = () => rightArrow.style.background = 'rgba(255,255,255,0.3)';
  rightArrow.onmouseleave = () => rightArrow.style.background = 'rgba(255,255,255,0.2)';
  rightArrow.onclick = () => navigateEmotes('next');
  menuContent.appendChild(rightArrow);

  // Load player emotes and build default page
  loadPlayerEmotes(myUser).then(emotes => {
    playerEmotes = emotes;
    buildEmotePage(0);
  });

  btn.onclick = () => {
    if (justDragged || menuJustClosedFromDrag) {
      log("🛑 Menu click ignored due to drag");
      return;
    }

    if (menu.style.display === 'block') {
      menu.style.display = 'none';
      return;
    }

    // Reset to default page when opening menu
    currentEmotePage = 0;
    buildEmotePage(0);
    
    menu.style.display = 'block';

    const rect = btn.getBoundingClientRect();
    const menuWidth = menu.offsetWidth || 250;
    const menuHeight = menu.offsetHeight || 120;

    menu.style.top = `${rect.top + window.scrollY - menuHeight - 10}px`;
    menu.style.left = `${rect.left + window.scrollX + rect.width - menuWidth}px`;
  };


  document.body.appendChild(btn);
  document.body.appendChild(menu);

  positionElements();
  connectWebSocket(gameId, myUser, opponentUser);
  log("✅ UI inyectada");

  // Observadores para reposicionar
  const resizeObs = new ResizeObserver(positionElements);
  resizeObs.observe(document.body);
  window.addEventListener('scroll', positionElements);
  window.addEventListener('resize', positionElements);

  return true;
}

/* 🎨 Construir página de emotes */
function buildEmotePage(page = 0) {
  const emotesContainer = menu.querySelector('.emotes-container');
  const leftArrow = menu.querySelector('.arrow-left');
  const rightArrow = menu.querySelector('.arrow-right');
  const menuHeader = menu.querySelector('.menu-header');
  
  // Clear current emotes
  emotesContainer.innerHTML = '';
  
  let emotesToShow = [];
  
  if (page === 0) {
    // Default page
    emotesToShow = playerEmotes.defaultEmotes;
    menuHeader.textContent = 'Emotes';
  } else {
    // Additional pages
    const nonDefaultEmotes = playerEmotes.allEmotes.filter(id => !playerEmotes.defaultEmotes.includes(id));
    const startIndex = (page - 1) * EMOTES_PER_PAGE;
    const endIndex = startIndex + EMOTES_PER_PAGE;
    emotesToShow = nonDefaultEmotes.slice(startIndex, endIndex);
    menuHeader.textContent = `Emotes (${page}/${Math.ceil(nonDefaultEmotes.length / EMOTES_PER_PAGE)})`;
  }
  
  // Add emotes to container
  emotesToShow.forEach(id => {
    const img = document.createElement('img');
    img.src = getEmoteURL(id);
    img.style.width = '36px';
    img.style.height = '36px';
    img.style.margin = '2px';
    img.style.cursor = 'pointer';
    img.style.borderRadius = '6px';
    img.style.transition = 'all 0.2s ease';
    img.style.border = '2px solid transparent';
    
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
      showEmotePopup(getEmoteURL(id));
      sendEmote(id);
      menu.style.display = 'none';
    };
    emotesContainer.appendChild(img);
  });
  
  // Update arrow visibility
  leftArrow.style.display = page === 0 ? 'none' : 'block';
  
  // Check if there are more pages
  const nonDefaultEmotes = playerEmotes.allEmotes.filter(id => !playerEmotes.defaultEmotes.includes(id));
  const hasMorePages = page === 0 ? nonDefaultEmotes.length > 0 : 
                       ((page) * EMOTES_PER_PAGE) < nonDefaultEmotes.length;
  
  rightArrow.style.display = hasMorePages ? 'block' : 'none';
  
  currentEmotePage = page;
  log("📄 Página de emotes construida:", page, "emotes:", emotesToShow.length);
}

/* 🔄 Navegar entre páginas de emotes */
function navigateEmotes(direction) {
  if (direction === 'next') {
    if (currentEmotePage === 0) {
      // From default to first additional page
      buildEmotePage(1);
    } else {
      // Next additional page
      const nonDefaultEmotes = playerEmotes.allEmotes.filter(id => !playerEmotes.defaultEmotes.includes(id));
      const maxPage = Math.ceil(nonDefaultEmotes.length / EMOTES_PER_PAGE);
      if (currentEmotePage < maxPage) {
        buildEmotePage(currentEmotePage + 1);
      }
    }
  } else if (direction === 'prev') {
    if (currentEmotePage === 1) {
      // From first additional page to default
      buildEmotePage(0);
    } else if (currentEmotePage > 1) {
      // Previous additional page
      buildEmotePage(currentEmotePage - 1);
    }
  }
}

/* ------------- OBSERVAR FIN DE PARTIDA ------------- */
const gameStatusMonitor = new MutationObserver(() => {
  // Don't close connection for spectators - they don't have resign buttons
  if (isSpectatorMode) return;
  
  // Only close for players when game is no longer active
  if (!isLiveGameActive() && socket?.readyState === WebSocket.OPEN) {
    log("Fin de partida detectado → cerrando UI/WS");
    socket.close();
    if (btn) btn.remove();
    if (menu) menu.remove();
    btn = menu = socket = undefined;
  }
});
gameStatusMonitor.observe(document.body, { childList: true, subtree: true });

/* ------------- CLEANUP ON PAGE UNLOAD ------------- */
window.addEventListener('beforeunload', () => {
  if (socket?.readyState === WebSocket.OPEN) {
    log("🧹 Cerrando WS antes de salir de la página");
    socket.close();
  }
});
