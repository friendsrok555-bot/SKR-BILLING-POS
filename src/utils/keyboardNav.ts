import React from 'react';

const FOCUSABLE_SELECTOR = [
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'button:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(',');

/**
 * Handles Space / Shift+Space as Tab / Shift+Tab across billing controls.
 * Preserves literal Space typing inside non-empty text inputs and textareas
 * (e.g. typing "tur dal" in Search or editing a multi-word item name).
 */
export function handleSpaceAsTab(
  e: React.KeyboardEvent<HTMLElement> | KeyboardEvent,
  container: HTMLElement | null,
): boolean {
  if (!container) return false;
  if (e.key !== ' ' && e.code !== 'Space') return false;
  if (e.ctrlKey || e.altKey || e.metaKey) return false;

  const target = e.target as HTMLElement | null;
  if (!target) return false;

  if (target instanceof HTMLTextAreaElement) {
    return false;
  }

  if (target instanceof HTMLInputElement) {
    const inputType = (target.type || 'text').toLowerCase();
    // Allow literal space when typing words into a non-empty text/search input
    if ((inputType === 'text' || inputType === 'search') && target.value.length > 0) {
      return false;
    }
  }

  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => {
      if (el.dataset.skipSpaceNav === 'true') return false;
      if (el.offsetParent === null && el.getClientRects().length === 0) return false;
      return true;
    },
  );

  if (candidates.length === 0) return false;

  const currentIdx = candidates.indexOf(target);
  const delta = e.shiftKey ? -1 : 1;
  const nextIdx =
    currentIdx === -1
      ? 0
      : (currentIdx + delta + candidates.length) % candidates.length;

  const nextEl = candidates[nextIdx];
  if (!nextEl) return false;

  e.preventDefault();
  nextEl.focus();
  nextEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  if (nextEl instanceof HTMLInputElement && nextEl.type !== 'checkbox' && nextEl.type !== 'radio') {
    nextEl.select();
  }
  return true;
}
