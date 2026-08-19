// Notification sounds for the cashier (new captain order / bill request).
// Uses Howler with an inline base64 chime so it works fully offline.
import { Howl, Howler } from "howler";
import { NOTIF_SOUND } from "./notif-sound";

const chime = new Howl({ src: [NOTIF_SOUND], format: ["wav"], preload: true, volume: 0.9 });

// Browsers block audio until the first user gesture. Unlock the audio context
// on the first click/keypress so notifications can play afterwards.
let unlocked = false;
function unlock() {
  if (unlocked) return;
  unlocked = true;
  try {
    // Resume Howler's audio context (created lazily).
    const ctx = (Howler as any).ctx as AudioContext | undefined;
    if (ctx && ctx.state === "suspended") ctx.resume();
  } catch {
    /* ignore */
  }
  window.removeEventListener("pointerdown", unlock);
  window.removeEventListener("keydown", unlock);
}
window.addEventListener("pointerdown", unlock);
window.addEventListener("keydown", unlock);

/** Play the notification chime. `urgent` (bill request) plays it a bit lower
 *  and twice so it stands out from a normal new-order ding. */
export function playNotification(urgent = false): void {
  try {
    if (urgent) {
      const id = chime.play();
      chime.rate(0.8, id);
      window.setTimeout(() => {
        const id2 = chime.play();
        chime.rate(0.8, id2);
      }, 320);
    } else {
      const id = chime.play();
      chime.rate(1.0, id);
    }
  } catch (e) {
    console.error("notification sound failed:", e);
  }
}
