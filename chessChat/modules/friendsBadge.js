/**
 * Friends Badge Module - Shows Chessmotes badge on friends list
 * Displays Chessmotes icon next to friends who have Chessmotes installed
 */

(function() {
  'use strict';

  const BADGE_CLASS = 'chessmotes-badge';
  const ICON_SIZE = 14;
  const CHECK_INTERVAL = 2000;
  
  let checkedUsers = new Set();
  let chessmotesUsers = new Set();
  let isCheckingUsers = false;
  let badgeObserver = null;

  /**
   * Check if we're on the friends page
   */
  function isOnFriendsPage() {
    return window.location.pathname.includes('/friends');
  }

  /**
   * Extract usernames from the friends list
   */
  function extractFriendUsernames() {
    const usernames = [];
    
    const selectors = [
      '.user-username-component',
      '.user-tagline-username',
      '[data-username]',
      '.friends-list-item .username',
      '.friend-entry .username',
      'a[href*="/member/"]'
    ];

    selectors.forEach(selector => {
      document.querySelectorAll(selector).forEach(el => {
        let username = null;
        
        if (el.dataset.username) {
          username = el.dataset.username;
        }
        else if (el.href && el.href.includes('/member/')) {
          const match = el.href.match(/\/member\/([^/?]+)/);
          if (match) username = match[1];
        }
        else if (el.textContent) {
          username = el.textContent.trim();
        }

        if (username && !username.includes(' ') && username.length > 0) {
          usernames.push(username.toLowerCase());
        }
      });
    });

    return [...new Set(usernames)];
  }

  /**
   * Check which users have Chessmotes via server
   */
  async function checkUsersForChessmotes(usernames) {
    if (usernames.length === 0 || isCheckingUsers) return;
    
    const newUsernames = usernames.filter(u => !checkedUsers.has(u));
    if (newUsernames.length === 0) return;

    isCheckingUsers = true;

    try {
      const serverUrl = window.ChessEmotes?.CONFIG?.SERVER_BASE_URL || 'https://chessmotes.onrender.com';
      
      const response = await fetch(`${serverUrl}/users/check`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ usernames: newUsernames })
      });

      if (!response.ok) {
        throw new Error(`Server responded with ${response.status}`);
      }

      const data = await response.json();
      
      newUsernames.forEach(u => checkedUsers.add(u));
      
      if (data.users && Array.isArray(data.users)) {
        data.users.forEach(user => {
          const username = typeof user === 'string' ? user : user.username;
          chessmotesUsers.add(username.toLowerCase());
        });
        console.log(`[ChessMotes] Found ${data.users.length} Chessmotes users among friends`);
      }

      applyBadges();

    } catch (error) {
      console.error('[ChessMotes] Error checking users:', error);
    } finally {
      isCheckingUsers = false;
    }
  }

  /**
   * Get the Chessmotes icon URL
   */
  function getIconUrl() {
    // Use chrome.runtime.getURL for extension resources
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getURL) {
      return chrome.runtime.getURL('assets/icons/icon16.png');
    }
    return '';
  }

  /**
   * Create the badge element (Chessmotes icon only)
   */
  function createBadge() {
    const badge = document.createElement('img');
    badge.className = BADGE_CLASS;
    badge.src = getIconUrl();
    badge.alt = 'Chessmotes';
    badge.title = '✨ Chessmotes User';
    badge.style.cssText = `
      width: ${ICON_SIZE}px;
      height: ${ICON_SIZE}px;
      object-fit: contain;
      vertical-align: middle;
      margin-left: 4px;
      cursor: help;
      flex-shrink: 0;
    `;

    // Hover effect
    badge.addEventListener('mouseenter', () => {
      badge.style.transform = 'scale(1.15)';
      badge.style.transition = 'transform 0.15s ease';
    });
    badge.addEventListener('mouseleave', () => {
      badge.style.transform = 'scale(1)';
    });

    return badge;
  }

  /**
   * Apply badges to users who have Chessmotes
   */
  function applyBadges() {
    if (chessmotesUsers.size === 0) {
      console.log('[ChessMotes] No Chessmotes users to badge');
      return;
    }

    console.log('[ChessMotes] Applying badges for users:', Array.from(chessmotesUsers));

    // Try multiple selectors for different chess.com layouts
    const friendRows = document.querySelectorAll('.friends-list-row, .user-tagline-component, [class*="friends-list"] [class*="user"]');
    
    console.log('[ChessMotes] Found friend rows:', friendRows.length);

    friendRows.forEach(row => {
      // Skip if already has badge
      if (row.querySelector(`.${BADGE_CLASS}`)) {
        return;
      }

      // Try to find username
      let username = null;
      
      // Method 1: Look for username element
      const usernameEl = row.querySelector('.user-username-component, [data-username], .username, a[href*="/member/"]');
      if (usernameEl) {
        if (usernameEl.dataset.username) {
          username = usernameEl.dataset.username.toLowerCase();
        } else if (usernameEl.href && usernameEl.href.includes('/member/')) {
          const match = usernameEl.href.match(/\/member\/([^\/?]+)/);
          if (match) username = match[1].toLowerCase();
        } else if (usernameEl.textContent) {
          username = usernameEl.textContent.trim().toLowerCase();
        }
      }

      if (!username || !chessmotesUsers.has(username)) {
        return;
      }

      console.log('[ChessMotes] Adding badge for:', username);

      // Find best place to insert badge - after the last icon/indicator before "Friends for X"
      // Priority: after online indicator > after flag > after username
      const insertAfter = 
        row.querySelector('.user-tagline-online, [class*="online-status"], [class*="presence"]') ||
        row.querySelector('.country-flags-component, [class*="flag"], img[src*="flag"]') ||
        usernameEl;

      if (insertAfter && !insertAfter.nextElementSibling?.classList?.contains(BADGE_CLASS)) {
        insertAfter.insertAdjacentElement('afterend', createBadge());
        console.log('[ChessMotes] Badge inserted after:', insertAfter.className || insertAfter.tagName);
      }
    });
  }

  /**
   * Main function to scan and badge friends
   */
  function scanAndBadgeFriends() {
    if (!isOnFriendsPage()) return;

    const usernames = extractFriendUsernames();
    if (usernames.length > 0) {
      checkUsersForChessmotes(usernames);
    }
  }

  /**
   * Setup observer for dynamic content
   */
  function setupObserver() {
    if (badgeObserver) {
      badgeObserver.disconnect();
    }

    badgeObserver = new MutationObserver((mutations) => {
      clearTimeout(window._chessmotesBadgeTimeout);
      window._chessmotesBadgeTimeout = setTimeout(() => {
        scanAndBadgeFriends();
      }, 500);
    });

    badgeObserver.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  /**
   * Initialize the friends badge feature
   */
  function init() {
    if (!isOnFriendsPage()) {
      console.log('[ChessMotes] Not on friends page, badge feature inactive');
      return;
    }

    console.log('[ChessMotes] 🏷️ Friends badge feature initialized');
    
    setTimeout(scanAndBadgeFriends, 1000);
    
    setupObserver();
    
    setInterval(() => {
      if (isOnFriendsPage()) {
        applyBadges();
      }
    }, CHECK_INTERVAL);
  }

  /**
   * Cleanup function
   */
  function cleanup() {
    if (badgeObserver) {
      badgeObserver.disconnect();
      badgeObserver = null;
    }
    checkedUsers.clear();
    chessmotesUsers.clear();
    
    document.querySelectorAll(`.${BADGE_CLASS}`).forEach(el => el.remove());
  }

  // Export functions
  window.ChessEmotes = window.ChessEmotes || {};
  window.ChessEmotes.friendsBadge = {
    init,
    cleanup,
    scanAndBadgeFriends,
    isOnFriendsPage
  };

  // Auto-init when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    setTimeout(init, 500);
  }

  // Re-init on URL changes (SPA navigation)
  let lastUrl = location.href;
  new MutationObserver(() => {
    const url = location.href;
    if (url !== lastUrl) {
      lastUrl = url;
      cleanup();
      setTimeout(init, 500);
    }
  }).observe(document, { subtree: true, childList: true });

})();
