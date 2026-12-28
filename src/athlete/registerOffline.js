// Lets this page open without internet after one online visit.
export const registerOffline = () => {
  if (!('serviceWorker' in navigator)) return;
  const register = () => {
    // "/athlete" also covers "/athlete/".
    navigator.serviceWorker.register('/athlete-sw.js', { scope: '/athlete' })
      .catch((e) => console.warn('Offline mode is not available:', e));
    // Ask the phone not to clear the saved program and unsent entries.
    navigator.storage?.persist?.().catch(() => {});
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
};
