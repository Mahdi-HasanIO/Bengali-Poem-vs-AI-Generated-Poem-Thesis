"use client";

import { useEffect } from "react";

const RIPPLE_SELECTOR =
  ".primary-button, .secondary-button, .admin-btn-danger, .star-btn, .choice-row, .linear-scale__item, .grid-radio-label, .admin-tab";

/**
 * Delegated pointer ripple for buttons, radios, checkboxes, stars, and tabs.
 * Disabled when `prefers-reduced-motion: reduce` is active; causes zero layout shift.
 */
export function MotionRipple() {
  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

      const target = e.target as Element | null;
      const host = target?.closest<HTMLElement>(RIPPLE_SELECTOR);
      if (!host) return;
      if (
        (host instanceof HTMLButtonElement && host.disabled) ||
        host.getAttribute("aria-disabled") === "true"
      ) {
        return;
      }

      const rect = host.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const diameter = Math.hypot(rect.width, rect.height) * 2;
      const x = e.clientX > 0 ? e.clientX - rect.left : rect.width / 2;
      const y = e.clientY > 0 ? e.clientY - rect.top : rect.height / 2;

      const wave = document.createElement("span");
      wave.className = "ripple-wave";
      wave.setAttribute("aria-hidden", "true");
      wave.style.width = `${diameter}px`;
      wave.style.height = `${diameter}px`;
      wave.style.left = `${x - diameter / 2}px`;
      wave.style.top = `${y - diameter / 2}px`;

      host.appendChild(wave);
      const cleanup = () => {
        wave.remove();
      };
      wave.addEventListener("animationend", cleanup, { once: true });
      window.setTimeout(cleanup, 300);
    }

    document.addEventListener("pointerdown", handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, []);

  return null;
}
