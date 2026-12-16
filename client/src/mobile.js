export const androidApp = import.meta.env.MODE === "android";
export const installedApp = androidApp || navigator.standalone === true ||
  window.matchMedia("(display-mode: standalone)").matches;

let port;
let pending;

if (androidApp) {
  // The Android activity transfers a private MessagePort to the bundled main frame.
  window.addEventListener("message", (event) => {
    if (event.data !== "ming-led:mobile" || !event.ports[0] || port) return;
    port = event.ports[0];
    port.onmessage = ({ data }) => {
      if (!pending) return;
      const { resolve, reject } = pending;
      pending = null;
      if (data === "done" || data === "cancel") resolve(data === "done");
      else reject(new Error("Android could not complete this action. Please try again."));
    };
  });

  window.mingBack = () => {
    const dialog = Array.from(document.querySelectorAll("dialog[open]")).at(-1);
    if (dialog) {
      if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
      return true;
    }
    const back = document.querySelector("[data-mobile-back]");
    if (back) back.click();
    return Boolean(back);
  };
}

export function androidAction(action, payload) {
  if (!port || pending) return Promise.reject(new Error("Android is busy. Please try again."));
  return new Promise((resolve, reject) => {
    port.postMessage(JSON.stringify({ action, ...payload }));
    pending = { resolve, reject };
  });
}
