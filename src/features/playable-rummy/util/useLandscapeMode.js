// "Rotate" button for the game table.
//
// Turning it on:
//   1. goes full screen, hiding the browser's tabs and address bar (where supported),
//   2. locks the screen to landscape (Android Chrome and most Android browsers),
//   3. sets `on`, which makes the CSS turn the game sideways while the phone is
//      still held upright. That covers phones that can't lock (iPhone Safari).
// Turning the phone to landscape by hand always works too: the layout simply fits.

import { useCallback, useEffect, useRef, useState } from "react";

const fullscreenElement = () =>
  document.fullscreenElement ?? document.webkitFullscreenElement ?? null;

export const canUseFullscreen = () =>
  typeof document !== "undefined" &&
  Boolean(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);

// Phones and tablets, where the "Rotate" button is shown.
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
    return true;
  } catch {
    return false;
  }
}

function unlockOrientation() {
  try {
    window.screen?.orientation?.unlock?.();
  } catch {
    // Nothing was locked.
  }
}

export function useLandscapeMode() {
  const [on, setOn] = useState(false);
  const [fullscreen, setFullscreen] = useState(() => typeof document !== "undefined" && Boolean(fullscreenElement()));
  const enteredFullscreen = useRef(false);

  // "Full screen" button: hides the browser's tabs and address bar, nothing else.
  const toggleFullscreen = useCallback(async () => {
    if (fullscreenElement()) {
      enteredFullscreen.current = false;
      unlockOrientation();
      setOn(false);
      await exitFullscreen();
    } else {
      await enterFullscreen();
    }
  }, []);

  // Turning Rotate off only leaves full screen if Rotate was what turned it on;
  // full screen chosen with the "Full screen" button stays on.
  const disable = useCallback(async () => {
    const leaveFullscreen = enteredFullscreen.current;
    setOn(false);
    enteredFullscreen.current = false;
    unlockOrientation();
    if (leaveFullscreen) await exitFullscreen();
  }, []);

  const enable = useCallback(async () => {
    setOn(true);
    // Must run straight from the tap: browsers only allow full screen from a user gesture.
    const result = await enterFullscreen();
    enteredFullscreen.current = result === "entered";
    if (result !== "failed" && isTouchDevice()) await lockLandscape();
  }, []);

  const toggle = useCallback(() => (on ? disable() : enable()), [on, enable, disable]);

  // Leaving full screen with the phone's back gesture or Esc also leaves landscape mode.
  useEffect(() => {
    const onChange = () => {
      setFullscreen(Boolean(fullscreenElement()));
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

  // Leaving the table puts the phone back to normal.
  useEffect(
    () => () => {
      unlockOrientation();
      exitFullscreen();
    },
    []
  );

  return { on, toggle, enable, disable, fullscreen, toggleFullscreen };
}
