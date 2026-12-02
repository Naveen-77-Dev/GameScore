// The table's single "Full screen" button.
//
// Turning it on:
//   1. goes full screen, hiding the browser's tabs and address bar (where supported),
//   2. on phones and tablets, also locks the screen to landscape (Android browsers),
//   3. sets `on`, which makes the CSS turn the game sideways while a phone is still
//      held upright. That covers phones that can't lock or go full screen (iPhone).
// Turning the phone to landscape by hand always works too: the layout simply fits.

import { useCallback, useEffect, useRef, useState } from "react";

const fullscreenElement = () =>
  document.fullscreenElement ?? document.webkitFullscreenElement ?? null;

// Phones and tablets, where full screen also turns the game to landscape.
export const isTouchDevice = () =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.("(hover: none) and (pointer: coarse)").matches);

// Returns "entered", "already" (full screen was on before) or "failed".
async function enterFullscreen() {
  if (fullscreenElement()) return "already";
  const root = document.documentElement;
  const request = root.requestFullscreen ?? root.webkitRequestFullscreen;
  if (!request) return "failed";
  try {
    await request.call(root, { navigationUI: "hide" });
    return "entered";
  } catch {
    return "failed";
  }
}

async function exitFullscreen() {
  const exit = document.exitFullscreen ?? document.webkitExitFullscreen;
  if (!fullscreenElement() || !exit) return;
  try {
    await exit.call(document);
  } catch {
    // Already left full screen.
  }
}

async function lockLandscape() {
  try {
    await window.screen?.orientation?.lock?.("landscape");
  } catch {
    // Not allowed here; the CSS turns the game sideways instead.
  }
}

function unlockOrientation() {
  try {
    window.screen?.orientation?.unlock?.();
  } catch {
    // Nothing was locked.
  }
}

export function useFullscreenMode() {
  const [on, setOn] = useState(false);
  const enteredFullscreen = useRef(false);

  const disable = useCallback(async () => {
    const leaveFullscreen = enteredFullscreen.current;
    setOn(false);
    enteredFullscreen.current = false;
    unlockOrientation();
    if (leaveFullscreen) await exitFullscreen();
  }, []);

  const enable = useCallback(async () => {
    const touch = isTouchDevice();
    setOn(true);
    // Must run straight from the tap: browsers only allow full screen from a user gesture.
    const result = await enterFullscreen();
    enteredFullscreen.current = result === "entered";
    if (touch && result !== "failed") await lockLandscape();
    // On a computer there is nothing else to do if full screen was refused.
    if (!touch && result === "failed") setOn(false);
  }, []);

  const toggle = useCallback(() => (on ? disable() : enable()), [on, enable, disable]);

  // Leaving full screen with Esc or the phone's back gesture turns the mode off too.
  useEffect(() => {
    const onChange = () => {
      if (!fullscreenElement() && enteredFullscreen.current) {
        enteredFullscreen.current = false;
        unlockOrientation();
        setOn(false);
      }
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  // Leaving the table puts the screen back to normal.
  useEffect(
    () => () => {
      if (enteredFullscreen.current) {
        unlockOrientation();
        exitFullscreen();
      }
    },
    []
  );

  return { on, toggle };
}
