'use client';

/** iPhone, iPod, and iPad (which reports itself as a Mac with touch). */
export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/**
 * Whether the page can read the clipboard silently when the player comes
 * back to the tab. Chromium browsers can after one permission prompt; Safari
 * (every iOS browser included) only reads inside a tap, and Firefox shows its
 * own paste prompt, so both get the one-tap Paste result button instead.
 */
export function canAutoPaste(): boolean {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.readText) return false;
  if (isIOS()) return false;
  const ua = navigator.userAgent;
  const isFirefox = /Firefox\//.test(ua);
  const isSafari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua);
  return !isFirefox && !isSafari;
}

const AP_KEY = 'chungle:autopaste';
export function autoPasteOn(): boolean {
  try {
    return localStorage.getItem(AP_KEY) === 'on';
  } catch {
    return false;
  }
}
export function setAutoPaste(on: boolean) {
  try {
    localStorage.setItem(AP_KEY, on ? 'on' : 'off');
  } catch {}
}
