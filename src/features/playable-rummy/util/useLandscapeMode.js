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

// Phones and tablets, where "Rotate" makes sense. Elsewhere the button is "Full screen".
export const isTouchDevice = () =>
  typeof window !== "undefined" && Boolean(window.matchMedia?.("(hover: none) and (pointer: coarse)").matches);

async function enterFullscreen() {
  if (fullscreenElement()) return true;
  const root = document.documentElement;
  const request = root.requestFullscreen ?? root.webkitRequestFullscreen;
  if (!request) return false;
  try {
    await request.call(root, { navigationUI: "hide" });
    return true;
  } catch {
    return false;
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
  const enteredFullscreen = useRef(false);

  const disable = useCallback(async () => {
    setOn(false);
    enteredFullscreen.current = false;
    unlockOrientation();
    await exitFullscreen();
  }, []);

  const enable = useCallback(async () => {
    setOn(true);
    // Must run straight from the tap: browsers only allow full screen from a user gesture.
    enteredFullscreen.current = await enterFullscreen();
    if (enteredFullscreen.current && isTouchDevice()) await lockLandscape();
  }, []);

  const toggle = useCallback(() => (on ? disable() : enable()), [on, enable, disable]);

  // Leaving full screen with the phone's back gesture or Esc also leaves landscape mode.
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

  // Leaving the table puts the phone back to normal.
  useEffect(
    () => () => {
      if (enteredFullscreen.current) {
        unlockOrientation();
        exitFullscreen();
      }
    },
    []
  );

  return { on, toggle, enable, disable };
}
