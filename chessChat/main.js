// --- Persistent Chess.com user verification and login ---
function ensureChessUserSession(callbackIfValid) {
  chrome.runtime.sendMessage({ type: 'isStillValidUser' }, (resp) => {
    if (resp && resp.valid && resp.username) {
      // User is valid, run callback
      callbackIfValid(resp.username);
    } else {
      // Not logged in or invalid, do not show floating login button (removed by user request)
      // showChessLoginButton();
    }
  });
}

// showChessLoginButton removed (no floating login button injected)

// Listen for storage changes (e.g., after OAuth)
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.auth_username) {
    // Re-verify session on username change
    ensureChessUserSession(() => {});
  }
});

// Example usage: call this in your DOM observer or on page load
ensureChessUserSession((username) => {
  // User is valid, inject your custom menu/UI here
  // injectCustomMenu(username);
  console.log('[ChessMotes] User valid:', username);
});
/* main.js – ChessEmotes (URL-driven reliability) */

(() => {
  const MAX_INIT_TRIES = 20;
  let initTries = 0;
  let gameStatusMonitor = null;
  let domObserver = null; // Renamed for clarity

  // Listen for messages from popup about emotes being updated
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'emotesUpdated') {
      console.log('📢 Emotes updated for:', message.username);
      // Refresh emotes cache
      if (window.ChessEmotes && window.ChessEmotes.refreshPlayerEmotes) {
        window.ChessEmotes.refreshPlayerEmotes(message.username).then(() => {
          console.log('✅ Emotes refreshed');
          sendResponse({ success: true });
        });
        return true; // Keep channel open for async response
      }
    }
  });

  function waitForInit() {
    if (window.ChessEmotes && window.ChessEmotes.CONFIG) {
      console.log("🚀 ChessEmotes modules loaded");
      if (typeof window.ChessEmotes.loadMuteState === "function") {
        window.ChessEmotes.loadMuteState();
      }
      
      // Listen for URL changes to re-run the logic
      window.addEventListener('urlchange', () => {
        console.log('✨ URL changed, re-evaluating page...');
        // Cleanup previous game session before starting a new one
        window.ChessEmotes.cleanupGameSession();
        // A small delay can help wait for the new page's elements to be available
        setTimeout(run, 500); 
      });

      // Initial run for the first page load
      run();

    } else if (++initTries < MAX_INIT_TRIES) {
      console.log("⏳ Waiting for ChessEmotes... attempt", initTries);
      setTimeout(waitForInit, 100);
    } else {
      console.error("❌ ChessEmotes did not load after several attempts");
    }
  }

  function run() {
    console.log("🏃‍♂️ Running ChessEmotes injection logic");
    // Attempt to inject UI. If it fails, setup an observer to try again.
    if (!injectUI()) {
      console.log("🤔 UI not injected, setting up DOM observer to watch for player tags.");
      setupDomObserver();
    }
  }

  // This observer's only job is to wait for the player tags to appear.
  function setupDomObserver() {
    if (domObserver) domObserver.disconnect();
    domObserver = new MutationObserver(
      window.ChessEmotes.debounce(() => {
        console.log("🔍 DOM observer triggered, attempting injection...");
        if (injectUI()) {
          // Once successful, we don't need this observer anymore for this page.
          console.log("✅ Injection successful, stopping DOM observer.");
          domObserver.disconnect();
        }
      }, window.ChessEmotes.CONFIG.UI_INJECTION_DELAY)
    );
    domObserver.observe(document.body, { childList: true, subtree: true });
    console.log("👁️ DOM observer initiated");
  }

  function injectUI() {
    if (window.ChessEmotes.isUIInjected() || window.ChessEmotes.isWebSocketOpen()) {
      console.log("⏩ UI already injected or WebSocket is active, skipping.");
      return true;
    }

    const gameId = window.ChessEmotes.getGameId();
    if (!gameId) {
        console.log(" Gamenot found");
        return false;
    }

    const tags = document.querySelectorAll(".player-tagline");
    if (tags.length < 2) {
      console.log("⏸ Waiting for player-tagline elements.");
      return false;
    }

    const userA_element = tags[1].querySelector('[data-test-element="user-tagline-username"]');
    const userB_element = tags[0].querySelector('[data-test-element="user-tagline-username"]');
    
    const userA = userA_element ? userA_element.innerText.trim() : null;
    const userB = userB_element ? userB_element.innerText.trim() : null;
    const me = window.ChessEmotes.getAuthenticatedUsername();

    if (!userA || !userB || !me || userA.includes('Player') || userB.includes('Opponent')) {
      console.log("⏸ Invalid data, likely due to DOM update. Waiting for next trigger.", { userA, userB, me });
      return false;
    }

    const opponent = userA === me ? userB : userA;
    const isSpectator = window.ChessEmotes.isSpectator(me, userA, userB);

    if (!isSpectator && !window.ChessEmotes.isLiveGameActive()) {
        console.log("🏁 Game is not active for player. Halting injection.");
        return false;
    }

    window.ChessEmotes.initializeEmoteData(me).then(() => {
      if (isSpectator) {
        console.log("🎭 Connecting as spectator...");
        window.ChessEmotes.connectSpectatorWebSocket(gameId, userA, userB);
      } else {
        console.log("👾 Creating UI and connecting as player...");
        window.ChessEmotes.createUI(me, gameId, opponent);
        window.ChessEmotes.connectWebSocket(gameId, me, opponent);
      }
    });

    startStatusMonitor(me, userA, userB);
    return true;
  }

  function startStatusMonitor(me, userA, userB) {
    if (gameStatusMonitor) gameStatusMonitor.disconnect();
    
    const gameEndObserved = () => {
        const gameContainer = document.querySelector("#board-layout-main");
        const isGameOver = gameContainer && gameContainer.classList.contains("board-layout-game-over");

        if (isGameOver && window.ChessEmotes.isWebSocketOpen()) {
            const isSpec = window.ChessEmotes.isSpectator(me, userA, userB);
            console.log(`🚪 ${isSpec ? "Room closed" : "Game over"} -> cleanup`);
            window.ChessEmotes.cleanupGameSession();
            if (gameStatusMonitor) gameStatusMonitor.disconnect();
        }
    };

    gameStatusMonitor = new MutationObserver(window.ChessEmotes.debounce(gameEndObserved, 500));
    
    const boardElement = document.querySelector("#board-layout-main");
    if (boardElement) {
        gameStatusMonitor.observe(boardElement, { attributes: true, attributeFilter: ['class'] });
        console.log("🔄 GameStatusMonitor initiated on #board-layout-main");
    } else {
        console.error("❌ Could not find #board-layout-main to monitor game status.");
    }
  }

  window.addEventListener("beforeunload", () => {
    console.log("🧹 Cleanup before unload");
    window.ChessEmotes.cleanupGameSession();
    if (domObserver) domObserver.disconnect();
    if (gameStatusMonitor) gameStatusMonitor.disconnect();
  });

  waitForInit();
})();