"use client";

import { useRef, useEffect, type ReactNode } from "react";
import styles from "./TickerWrapper.module.css";

interface TickerWrapperProps {
  children: ReactNode;
  speed?: number;
  reverse?: boolean;
  isPlaying: boolean;
}

export default function TickerWrapper({ children, speed = 0.5, reverse = false, isPlaying }: TickerWrapperProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number>(0);
  const playingRef = useRef(isPlaying);
  const hoveredRef = useRef(false);
  const posRef = useRef(0);

  useEffect(() => {
    playingRef.current = isPlaying;
    if (!isPlaying && scrollRef.current) {
      scrollRef.current.scrollLeft = 0;
    }
  }, [isPlaying]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    // Wait a frame for children to render, then measure
    requestAnimationFrame(() => {
      // Half the scrollWidth is one copy of the content
      const halfWidth = el.scrollWidth / 2;
      if (reverse) {
        el.scrollLeft = halfWidth;
      }
    });
  }, [reverse]);

  useEffect(() => {
    const tick = () => {
      const el = scrollRef.current;
      if (el && playingRef.current && !hoveredRef.current) {
        // Half the total scrollWidth = width of one content set
        const halfWidth = el.scrollWidth / 2;

        // Safari only keeps whole pixels, so on an iPhone a step under 1px
        // never added up and the row sat still. Count the fraction here, and
        // pick up from the row's own position after somebody drags it.
        if (Math.abs(el.scrollLeft - posRef.current) > 2) posRef.current = el.scrollLeft;
        posRef.current += reverse ? -speed : speed;

        // Past the end of one copy, jump to the same spot in the other
        if (reverse && posRef.current <= 0) posRef.current += halfWidth;
        if (!reverse && posRef.current >= halfWidth) posRef.current -= halfWidth;
        el.scrollLeft = posRef.current;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [speed, reverse]);

  return (
    <div
      ref={scrollRef}
      className={`${styles.ticker} ${isPlaying ? styles.tickerPlaying : styles.tickerPaused}`}
      onMouseEnter={() => { hoveredRef.current = true; }}
      onMouseLeave={() => { hoveredRef.current = false; }}
      onTouchStart={() => { hoveredRef.current = true; }}
      onTouchEnd={() => { hoveredRef.current = false; }}
    >
      {/* Duplicate only when auto-scrolling for seamless loop */}
      {children}
      {isPlaying && children}
    </div>
  );
}
