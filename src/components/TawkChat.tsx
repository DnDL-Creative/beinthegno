"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

// Tawk.to live-chat embed, GATED behind cookie consent. The script only loads
// once the visitor has accepted cookies (localStorage "cookie_consent" ==
// "accepted"), and it reacts live to the "cookie-consent-changed" event so the
// widget appears the moment they accept — no reload. Pass propertyId/widgetId
// (public — they ship in the embed script) or set NEXT_PUBLIC_TAWK_PROPERTY_ID /
// NEXT_PUBLIC_TAWK_WIDGET_ID. No-ops without a property id OR without consent.
//
// It also stays off two things an outside script must never see:
//   • the login and admin pages, and a buyer's private download page, whose
//     address is the key to their files
//   • any page while someone is signed in to the admin, because the login
//     cookie can be read by every script on the page
// Once either has been true, the chat stays off until the next full page load.
const CONSENT_KEY = "cookie_consent";
const PRIVATE_PATHS = ["/admin", "/login", "/downloads"];

function isPrivatePath(pathname: string): boolean {
  return PRIVATE_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Supabase's login cookie, whole or in numbered pieces. */
function isSignedIn(): boolean {
  return /(?:^|;\s*)sb-[^=;]*-auth-token/.test(document.cookie);
}

function hasConsent(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(CONSENT_KEY) === "accepted";
  } catch {
    return false;
  }
}

export default function TawkChat({
  propertyId,
  widgetId,
}: {
  propertyId?: string;
  widgetId?: string;
}) {
  const [consented, setConsented] = useState(false);
  const sawPrivate = useRef(false);
  const pathname = usePathname();

  useEffect(() => {
    if (hasConsent()) { setConsented(true); return; }
    const onChange = () => { if (hasConsent()) setConsented(true); };
    window.addEventListener("cookie-consent-changed", onChange);
    return () => window.removeEventListener("cookie-consent-changed", onChange);
  }, []);

  // Signing in shares the login cookie with every open tab. LoginForm calls
  // out when that happens, so a shop tab that already has the chat loads again
  // without it. "pageshow" is the same check for a page the Back button wakes.
  useEffect(() => {
    if (!consented) return;
    const dropChat = () => {
      if (document.getElementById("tawk-to-embed")) window.location.reload();
    };
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted && isSignedIn()) dropChat();
    };
    window.addEventListener("pageshow", onShow);
    const channel =
      typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("itg-auth");
    if (channel) channel.onmessage = dropChat;
    return () => {
      window.removeEventListener("pageshow", onShow);
      channel?.close();
    };
  }, [consented]);

  useEffect(() => {
    // Noted before the consent check, or accepting cookies after leaving a
    // download page would load the chat one Back press away from it.
    if (isPrivatePath(pathname) || isSignedIn()) sawPrivate.current = true;
    if (!consented) return;
    const pid = propertyId || process.env.NEXT_PUBLIC_TAWK_PROPERTY_ID;
    const wid = widgetId || process.env.NEXT_PUBLIC_TAWK_WIDGET_ID || "default";
    if (!pid) return;
    const loaded = document.getElementById("tawk-to-embed") !== null;
    if (sawPrivate.current) {
      // A script can't be unloaded, so if it came along from a shop page
      // (the Back button, say), load this page again without it.
      if (loaded) window.location.reload();
      return;
    }
    if (loaded) return;
    const s = document.createElement("script");
    s.id = "tawk-to-embed";
    s.async = true;
    s.src = `https://embed.tawk.to/${pid}/${wid}`;
    s.charset = "UTF-8";
    s.setAttribute("crossorigin", "*");
    document.head.appendChild(s);
  }, [consented, pathname, propertyId, widgetId]);

  return null;
}
