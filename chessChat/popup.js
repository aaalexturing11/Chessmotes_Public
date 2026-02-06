/* popup.js - HARDENED + DEBUG (NO MORE STUCK ON LOADING) */

const IS_PRODUCTION = true;
const CONFIG = {
  ASSETS_URL: IS_PRODUCTION ? 'https://chessmotes.onrender.com/assets' : 'http://localhost:3000/assets',
  SERVER_URL: IS_PRODUCTION ? 'https://chessmotes.onrender.com' : 'http://localhost:3000'
};

let currentUsername = null;
let originalDefaults = [];
let currentDefaults = [];
let allEmotes = [];
let hasChanges = false;
let buttonsWired = false;

// ---- DOM
const loadingEl = document.getElementById('loading');
const mainContentEl = document.getElementById('main-content');
const loginPromptEl = document.getElementById('login-prompt');
const usernameEl = document.getElementById('username');
const defaultEmotesEl = document.getElementById('default-emotes');
const allEmotesEl = document.getElementById('all-emotes');
const saveBtn = document.getElementById('save-btn');
const resetBtn = document.getElementById('reset-btn');
const statusEl = document.getElementById('status-message');
const pendingUserConfirmEl = document.getElementById('pending-user-confirm');
const pendingUsernameEl = document.getElementById('pending-username');
const confirmUserBtn = document.getElementById('confirm-user-btn');
const rejectUserBtn = document.getElementById('reject-user-btn');

function dbg(...args) {
  console.log('[Popup]', ...args);
}

function showStatus(message, type = 'error') {
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.className = `status ${type}`;
  statusEl.classList.remove('hidden');
}

function hideStatus() {
  if (!statusEl) return;
  statusEl.classList.add('hidden');
}

function showLoading() {
  if (loadingEl) loadingEl.classList.remove('hidden');
  if (mainContentEl) mainContentEl.classList.add('hidden');
  if (loginPromptEl) loginPromptEl.classList.add('hidden');
}

function showMainContent() {
  if (loadingEl) loadingEl.classList.add('hidden');
  if (mainContentEl) mainContentEl.classList.remove('hidden');
  if (loginPromptEl) loginPromptEl.classList.add('hidden');
  if (pendingUserConfirmEl) pendingUserConfirmEl.classList.add('hidden');
}

function showPendingUserConfirm(username) {
  if (loadingEl) loadingEl.classList.add('hidden');
  if (mainContentEl) mainContentEl.classList.add('hidden');
  if (loginPromptEl) loginPromptEl.classList.add('hidden');
  if (pendingUserConfirmEl) {
    pendingUserConfirmEl.classList.remove('hidden');
    if (pendingUsernameEl) pendingUsernameEl.textContent = username;
  }
}

function showLoginPrompt() {
  if (loadingEl) loadingEl.classList.add('hidden');
  if (mainContentEl) mainContentEl.classList.add('hidden');
  if (loginPromptEl) loginPromptEl.classList.remove('hidden');

    const oauthBtn = document.getElementById('oauth-btn');
    if (oauthBtn) {
      oauthBtn.onclick = () => {
        dbg('Opening OAuth:', `${CONFIG.SERVER_URL}/auth/login`);
        chrome.tabs.create({ url: `${CONFIG.SERVER_URL}/auth/login` });
      };
    }
}



// ---- Storage helpers
function storageGet(keys) {
  return new Promise(resolve => chrome.storage.local.get(keys, resolve));
}
function storageSet(obj) {
  return new Promise(resolve => chrome.storage.local.set(obj, resolve));
}
function storageRemove(keys) {
  return new Promise(resolve => chrome.storage.local.remove(keys, resolve));
}

// ---- Defaults
function getDefaultEmoteSet() {
  return [
    { id: 'emote1', type: 'png' },
    { id: 'emote2', type: 'png' },
    { id: 'emote3', type: 'png' },
    { id: 'emote4', type: 'png' },
    { id: 'emote5', type: 'gif' },
    { id: 'emote6', type: 'mp4', hasAudio: true }
  ];
}

function ensureSixSlots(arr) {
  const out = Array.isArray(arr) ? arr.slice(0) : [];
  while (out.length < 6) out.push(null);
  return out.slice(0, 6);
}



// ---- CORE: init that can’t get stuck
document.addEventListener('DOMContentLoaded', async () => {
  try {
    hideStatus();
    showLoading(); // visual feedback instantly

    chrome.runtime.sendMessage({ type: 'isAuthenticated' }, async (resp) => {
      if (resp?.authenticated && resp.username) {
        currentUsername = resp.username.toLowerCase();
        showMainContent();
        usernameEl.textContent = currentUsername;
        await loadUserEmotesSafe(currentUsername);
        renderDefaultSlots();
        renderAllEmotes();
        setupDragAndDrop();
        setupButtonsOnce();
      } else {
        showLoginPrompt();
      }
    });
  } catch (e) {
    console.error(e);
    showLoginPrompt();
    showStatus('Popup init crashed: ' + (e?.message || String(e)), 'error');
  }
});

// ---- Safe loader that never leaves you without data
async function loadUserEmotesSafe(username) {
  try {
    dbg('Loading user emotes via background for:', username);

    const response = await new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type: 'getPlayerData', username }, (resp) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        resolve(resp);
      });
    });

    dbg('getPlayerData response:', response);

    if (!response || !response.success || !response.data) {
      // fallback
      const defaults = getDefaultEmoteSet();
      allEmotes = defaults.slice();
      originalDefaults = ensureSixSlots(defaults);
      currentDefaults = ensureSixSlots(JSON.parse(JSON.stringify(originalDefaults)));
      hasChanges = false;
      if (saveBtn) saveBtn.disabled = true;
      showStatus('Using defaults (player data not available).', 'error');
      return;
    }

    const player = response.data;

    allEmotes = Array.isArray(player.allEmotes) && player.allEmotes.length
      ? player.allEmotes
      : getDefaultEmoteSet();

    originalDefaults = ensureSixSlots(
      (player.defaultEmotes || []).map(e => (e ? { ...e } : null))
    );

    currentDefaults = ensureSixSlots(JSON.parse(JSON.stringify(originalDefaults)));
    hasChanges = false;
    if (saveBtn) saveBtn.disabled = true;

    dbg('Loaded emotes. defaults:', originalDefaults.filter(Boolean).length, 'all:', allEmotes.length);
  } catch (e) {
    console.error(e);
    const defaults = getDefaultEmoteSet();
    allEmotes = defaults.slice();
    originalDefaults = ensureSixSlots(defaults);
    currentDefaults = ensureSixSlots(JSON.parse(JSON.stringify(originalDefaults)));
    hasChanges = false;
    if (saveBtn) saveBtn.disabled = true;
    showStatus('Failed to load emotes; using defaults: ' + (e?.message || e), 'error');
  }
}

// ---- Rendering
function createEmoteMedia(emote, container = null) {
  const url = `${CONFIG.ASSETS_URL}/${emote.id}.${emote.type}`;
  
  if (emote.type === 'mp4' || emote.type === 'webm') {
    const video = document.createElement('video');
    video.src = url;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.autoplay = false;
    
    // Si se proporciona container, agregar hover events al container
    if (container) {
      container.addEventListener('mouseenter', () => video.play());
      container.addEventListener('mouseleave', () => {
        video.pause();
        video.currentTime = 0;
      });
    }
    
    return video;
  }
  
  // Para GIFs - mostrar animado en hover
  if (emote.type === 'gif' && container) {
    const img = document.createElement('img');
    img.src = url;
    img.alt = emote.id;
    
    // Pausar animación por defecto usando un canvas trick
    // o simplemente dejamos que el GIF se vea normalmente ya que
    // no hay forma fácil de pausar un GIF en HTML
    // Alternativa: usar el GIF normalmente
    
    return img;
  }
  
  const img = document.createElement('img');
  img.src = url;
  img.alt = emote.id;
  return img;
}

function renderDefaultSlots() {
  defaultEmotesEl.innerHTML = '';
  for (let i = 0; i < 6; i++) {
    const slot = document.createElement('div');
    slot.className = 'emote-slot';
    slot.dataset.slotIndex = String(i);

    const slotNumber = document.createElement('span');
    slotNumber.className = 'slot-number';
    slotNumber.textContent = String(i + 1);
    slot.appendChild(slotNumber);

    const emote = currentDefaults[i];
    if (emote) {
      slot.classList.add('filled');
      slot.draggable = true; // Hacer arrastrable
      slot.appendChild(createEmoteMedia(emote, slot));

      const removeBtn = document.createElement('button');
      removeBtn.className = 'remove-btn';
      removeBtn.textContent = '×';
      removeBtn.onclick = (e) => {
        e.stopPropagation();
        removeFromDefaults(i);
      };
      slot.appendChild(removeBtn);
    }

    defaultEmotesEl.appendChild(slot);
  }
}

function renderAllEmotes() {
  allEmotesEl.innerHTML = '';
  allEmotes.forEach((emote, index) => {
    const item = document.createElement('div');
    item.className = 'emote-item';
    item.draggable = true;
    item.dataset.emoteIndex = String(index);
    item.dataset.emoteId = emote.id;

    if (currentDefaults.some(d => d && d.id === emote.id)) {
      item.classList.add('in-defaults');
    }

    item.appendChild(createEmoteMedia(emote, item)); // Pasar item para hover
    allEmotesEl.appendChild(item);
  });
}

// ---- Drag/drop + actions
function markChanges() {
  hasChanges = true;
  if (saveBtn) saveBtn.disabled = false;
}

function addToDefaults(emote, slotIndex) {
  currentDefaults[slotIndex] = { ...emote };
  markChanges();
  renderDefaultSlots();
  renderAllEmotes();
}

function swapEmotes(slotIndex1, slotIndex2) {
  [currentDefaults[slotIndex1], currentDefaults[slotIndex2]] =
    [currentDefaults[slotIndex2], currentDefaults[slotIndex1]];
  markChanges();
  renderDefaultSlots();
  renderAllEmotes();
}

function removeFromDefaults(slotIndex) {
  currentDefaults.splice(slotIndex, 1);
  while (currentDefaults.length < 6) currentDefaults.push(null);
  markChanges();
  renderDefaultSlots();
  renderAllEmotes();
}

function setupDragAndDrop() {
  let dragSource = null;

  allEmotesEl.addEventListener('dragstart', (e) => {
    const item = e.target.closest('.emote-item');
    if (!item) return;
    dragSource = { type: 'emote', index: parseInt(item.dataset.emoteIndex, 10) };
    item.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'copy';
  });

  allEmotesEl.addEventListener('dragend', (e) => {
    const item = e.target.closest('.emote-item');
    if (item) item.classList.remove('dragging');
    dragSource = null;
  });

  defaultEmotesEl.addEventListener('dragstart', (e) => {
    const slot = e.target.closest('.emote-slot');
    if (!slot || !slot.classList.contains('filled')) return;
    dragSource = { type: 'slot', index: parseInt(slot.dataset.slotIndex, 10) };
    slot.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
  });

  defaultEmotesEl.addEventListener('dragend', (e) => {
    const slot = e.target.closest('.emote-slot');
    if (slot) slot.classList.remove('dragging');
    dragSource = null;
  });

  defaultEmotesEl.addEventListener('dragover', (e) => {
    e.preventDefault();
    const slot = e.target.closest('.emote-slot');
    if (!slot) return;
    slot.classList.add('drag-over');
    e.dataTransfer.dropEffect = dragSource?.type === 'slot' ? 'move' : 'copy';
  });

  defaultEmotesEl.addEventListener('dragleave', (e) => {
    const slot = e.target.closest('.emote-slot');
    if (slot) slot.classList.remove('drag-over');
  });

  defaultEmotesEl.addEventListener('drop', (e) => {
    e.preventDefault();
    const slot = e.target.closest('.emote-slot');
    if (!slot || !dragSource) return;

    slot.classList.remove('drag-over');
    const targetSlotIndex = parseInt(slot.dataset.slotIndex, 10);

    if (dragSource.type === 'slot') {
      const sourceSlotIndex = dragSource.index;
      if (sourceSlotIndex !== targetSlotIndex) swapEmotes(sourceSlotIndex, targetSlotIndex);
    } else {
      const emote = allEmotes[dragSource.index];
      if (emote) addToDefaults(emote, targetSlotIndex);
    }

    dragSource = null;
  });

  allEmotesEl.addEventListener('click', (e) => {
    const item = e.target.closest('.emote-item');
    if (!item) return;

    const emoteIndex = parseInt(item.dataset.emoteIndex, 10);
    const emote = allEmotes[emoteIndex];
    const emptySlotIndex = currentDefaults.findIndex(d => !d);

    if (emptySlotIndex !== -1) addToDefaults(emote, emptySlotIndex);
    else {
      showStatus('All slots are filled. Remove one first.', 'error');
      setTimeout(hideStatus, 1500);
    }
  });
}

function setupButtonsOnce() {
  if (buttonsWired) return;
  buttonsWired = true;

  saveBtn.addEventListener('click', saveChanges);
  resetBtn.addEventListener('click', resetChanges);
}

async function saveChanges() {
  if (!hasChanges) return;

  saveBtn.disabled = true;
  saveBtn.textContent = 'Saving...';

  try {
    const newDefaults = currentDefaults.filter(e => e !== null);

    const response = await new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({
        type: 'saveDefaultEmotes',
        username: currentUsername,
        defaultEmotes: newDefaults
      }, (resp) => {
        if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
        resolve(resp);
      });
    });

    if (response && response.success) {
      currentDefaults = ensureSixSlots(newDefaults.map(e => ({ ...e })));
      originalDefaults = JSON.parse(JSON.stringify(currentDefaults));
      hasChanges = false;

      showStatus('Saved successfully! ✓', 'success');

      chrome.tabs.query({ url: '*://*.chess.com/*' }, (tabs) => {
        tabs.forEach(tab => {
          chrome.tabs.sendMessage(tab.id, {
            type: 'emotesUpdated',
            username: currentUsername
          }).catch(() => {});
        });
      });
    } else {
      throw new Error(response?.error || 'Save failed');
    }
  } catch (e) {
    console.error(e);
    showStatus('Failed to save: ' + (e?.message || e), 'error');
  } finally {
    saveBtn.disabled = !hasChanges;
    saveBtn.textContent = 'Save Changes';
    setTimeout(hideStatus, 2000);
  }
}

function resetChanges() {
  currentDefaults = JSON.parse(JSON.stringify(originalDefaults));
  hasChanges = false;
  saveBtn.disabled = true;
  renderDefaultSlots();
  renderAllEmotes();
  showStatus('Reset to original', 'success');
  setTimeout(hideStatus, 1200);
}
