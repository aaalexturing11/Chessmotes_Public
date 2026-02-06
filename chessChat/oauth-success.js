// oauth-success.js
// Mueve el JS inline de oauth-success.html aquí para cumplir CSP

// Get username from query param
const params = new URLSearchParams(window.location.search);
const username = params.get('username');
if (username) {
  // Send to background
  chrome.runtime.sendMessage({ type: 'OAUTH_COMPLETED', username }, (resp) => {
    if (resp && resp.success) {
      setTimeout(() => window.close(), 800);
    } else {
      document.getElementById('error').textContent = 'Could not save login. Try again.';
      document.getElementById('error').style.display = '';
    }
  });
} else {
  document.getElementById('error').textContent = 'No username found.';
  document.getElementById('error').style.display = '';
}
