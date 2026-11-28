"use client";

import { useEffect, useState } from "react";

// Phones: the on-screen keyboard covers the bottom of the page without resizing it (the layout
// viewport stays, only the visual viewport shrinks). Two helpers keep the focused field in sight:
//  • useKeyboardInset(): the keyboard height, used as extra bottom padding of the form scroller, so
//    even the last field can scroll above the keyboard;
//  • keepVisible(): scrolls the form so the field sits inside the visible part of the screen.

/** Smaller changes are the browser toolbars coming and going, not a keyboard. */
const MIN_KEYBOARD_PX = 80;
const MARGIN_PX = 12;

/** Scrolls the field's scroller (`.ade-scroll`) so the field is between the top and the keyboard. */
export function keepVisible(el: HTMLElement) {
  const scroller = el.closest<HTMLElement>(".ade-scroll");
  if (!scroller) return;
  const vv = window.visualViewport;
  const target = (el.closest(".ade-field") ?? el).getBoundingClientRect();
  const box = scroller.getBoundingClientRect();
  const top = Math.max(box.top, vv ? vv.offsetTop : 0);
  const bottom = Math.min(box.bottom, vv ? vv.offsetTop + vv.height : window.innerHeight);
  // Not even the field fits in what is visible (landscape phone): the browser's own scroll does it.
  if (bottom - top < target.height + MARGIN_PX) return;
  if (target.bottom > bottom - MARGIN_PX) scroller.scrollBy({ top: target.bottom - bottom + MARGIN_PX, behavior: "smooth" });
  else if (target.top < top + MARGIN_PX) scroller.scrollBy({ top: target.top - top - MARGIN_PX, behavior: "smooth" });
}

/** Height (px) the on-screen keyboard is covering right now (0 when closed or unknown). */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      const covered = Math.round(window.innerHeight - vv.height);
      setInset(covered >= MIN_KEYBOARD_PX ? covered : 0);
      const el = document.activeElement;
      if (el instanceof HTMLInputElement && el.dataset.adedonhaInput !== undefined) keepVisible(el);
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, []);
  return inset;
}
