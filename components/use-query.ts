"use client";
import { useSearchParams } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";

const CHANGED = "query-changed";
const subscribe = (done: () => void) => {
  window.addEventListener("popstate", done);
  window.addEventListener(CHANGED, done);
  return () => { window.removeEventListener("popstate", done); window.removeEventListener(CHANGED, done); };
};

/**
 * The query of the address as it really is. `useSearchParams` alone is not enough: after `router.refresh()` and a step
 * back, Next 16.5 no longer follows `history.pushState`, and a garment that was tapped did not open.
 * tests/e2e/everyday.spec.ts shows whether a later version still needs this.
 */
export function useQuery(): URLSearchParams {
  // Renders again after a navigation of Next, and knows the address on the server.
  const params = useSearchParams();
  // A new function each time makes React compare again once Next has written the new address.
  const search = useSyncExternalStore(subscribe, () => window.location.search, () => (params.size ? `?${params}` : ""));
  return useMemo(() => new URLSearchParams(search), [search]);
}

let hash = "";
const hashChanges = (done: () => void) => {
  const read = () => { hash = window.location.hash; done(); };
  const end = subscribe(read);
  // Typed into the address bar: Next hears of it only this way, and would otherwise bring the older section back.
  const learn = () => { window.history.replaceState(null, "", window.location.href); read(); };
  window.addEventListener("hashchange", learn);
  hash = window.location.hash;
  return () => { end(); window.removeEventListener("hashchange", learn); hash = ""; };
};
/**
 * "#section" of the address, empty on the server. It is read when somebody changes it, not on every render: after
 * `router.refresh()` Next writes back the last address it knows, and that can be an older section.
 */
export const useHash = () => useSyncExternalStore(hashChanges, () => hash, () => "");

/** Changes the address on the same page and tells everybody who reads it. */
export function setAddress(how: "push" | "replace", url: string) {
  if (how === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
  window.dispatchEvent(new Event(CHANGED));
}
