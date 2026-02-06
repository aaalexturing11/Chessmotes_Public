/*  websocket.js  – ChessEmotes
    ─────────────────────────────────────────────────────────── */

(() => {
  window.ChessEmotes = window.ChessEmotes || {};
  window.ChessEmotes.CONFIG = window.ChessEmotes.CONFIG || {};
  // WS_URL is set by config.js based on IS_PRODUCTION flag - don't override it here

  /* ---------- Estado interno ---------- */
  let socket           = null;
  let isSpectator      = false;
  let reconnectTimer   = null;
  const RECONNECT_MS   = 5_000;

  /* ---------- Utilidades ---------- */
  const log = (...a) => window.ChessEmotes.log ? window.ChessEmotes.log(...a) : console.log(...a);
  const ready = s => s && s.readyState === WebSocket.OPEN;

  /* ---------- API pública ---------- */
  window.ChessEmotes.getSocket          = () => socket;
  window.ChessEmotes.isSpectatorMode    = () => isSpectator;
  window.ChessEmotes.isWebSocketOpen    = () => ready(socket);
  window.ChessEmotes.closeWebSocket     = closeSocket;

  /**
   * Conecta como jugador
   */
  window.ChessEmotes.connectWebSocket = function (roomId, username, opponent) {
    isSpectator = false;
    openSocket({ roomId, username, opponent });
  };

  /**
   * Conecta como espectador
   */
  window.ChessEmotes.connectSpectatorWebSocket = function (roomId, player1, player2) {
    isSpectator = true;
    const username = window.ChessEmotes.getAuthenticatedUsername?.() || "spectator";
    openSocket({ roomId, username, player1, player2, isSpectator: true });
  };

  /* ---------- Funciones internas ---------- */


  
  function openSocket(registerMsg) {
    closeSocket();                     // cierra si hay uno viejo
    // Use WS_URL from config (set by IS_PRODUCTION flag)
    const url = window.ChessEmotes.CONFIG.WS_URL;
    log("🌐 Connecting WS →", url, "user:", registerMsg.username, "room:", registerMsg.roomId);

    socket = new WebSocket(url);

    socket.addEventListener("open", () => {
      log("✅ WS abierto");
      socket.send(JSON.stringify({ type: "register", ...registerMsg }));
    });

    socket.addEventListener("message", ev => {
    const msg = JSON.parse(ev.data);
    if (msg.type === "error")       { log("🚫", msg.error); return; }
    if (msg.type === "room_closed") { log("🏠", msg.message); closeSocket(); return; }

    if (msg.type === "emote") {
        log("📩 Emote recibido:", msg.emoteData || msg.id, "from:", msg.sender);
        if (window.ChessEmotes.isMuted) return;
        // Solo mostrar si viene de otro jugador
        if (msg.sender !== registerMsg.username) {
            const emote = msg.emoteData || { id: msg.id, type: "png" };
            window.ChessEmotes.showEmotePopup?.(emote, true, msg.sender);
        }
    }
});

    socket.addEventListener("close", () => {
      log("🔴 WS cerrado");
      scheduleReconnect(registerMsg);
    });

    socket.addEventListener("error", err => {
      log("❌ WS error:", err);
      socket.close();
    });
  }

  function closeSocket() {
    if (socket) {
      try { socket.close(); } catch {}
      socket = null;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function scheduleReconnect(registerMsg) {
    if (reconnectTimer) return;
    reconnectTimer = setTimeout(() => openSocket(registerMsg), RECONNECT_MS);
  }
})();
