export const installedApp = navigator.standalone === true ||
  window.matchMedia("(display-mode: standalone)").matches;
