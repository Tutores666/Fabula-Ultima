import { useEffect, useMemo, useRef, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import { REVEAL_MS } from "./dice/constants";
import { readRolls, summarize, type RollEntry } from "./rolls";
import { overlayEnabled } from "./settings";

const MAX_SHOWN = 30;

/**
 * Merges the recent rolls of every player in the room into one list (newest
 * first).
 *
 * A roll made while this page is open is held back for REVEAL_MS so the log,
 * the sheet and toasts do not give away the result before the 3D dice have
 * stopped. Rolls that were already there when the page loaded show at once.
 */
export function useRollLog(enabled: boolean, selfId: string | undefined): RollEntry[] {
  const [own, setOwn] = useState<RollEntry[]>([]);
  const [others, setOthers] = useState<RollEntry[]>([]);
  const [ownLoaded, setOwnLoaded] = useState(false);
  const [partyLoaded, setPartyLoaded] = useState(false);
  const [tick, setTick] = useState(0);

  const revealAt = useRef(new Map<string, number>());
  const primed = useRef(false);
  const toasted = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    OBR.player.getMetadata().then((m) => {
      if (cancelled) return;
      setOwn(readRolls(m));
      setOwnLoaded(true);
    });
    const offPlayer = OBR.player.onChange((p) => setOwn(readRolls(p.metadata)));

    const fromParty = (players: { id: string; metadata: Record<string, unknown> }[]) =>
      players.filter((p) => p.id !== selfId).flatMap((p) => readRolls(p.metadata));

    OBR.party.getPlayers().then((list) => {
      if (cancelled) return;
      setOthers(fromParty(list));
      setPartyLoaded(true);
    });
    const offParty = OBR.party.onChange((list) => setOthers(fromParty(list)));

    return () => {
      cancelled = true;
      offPlayer();
      offParty();
    };
  }, [enabled, selfId]);

  const merged = useMemo(() => {
    const byId = new Map<string, RollEntry>();
    for (const e of [...own, ...others]) byId.set(e.id, e);
    return [...byId.values()].sort((a, b) => b.t - a.t).slice(0, MAX_SHOWN);
  }, [own, others]);

  const ready = ownLoaded && partyLoaded;

  // Decide when each roll becomes visible and schedule the re-render for it.
  useEffect(() => {
    if (!ready) return;
    const map = revealAt.current;
    const now = Date.now();
    let added = false;
    let next = Infinity;
    for (const e of merged) {
      if (!map.has(e.id)) {
        map.set(e.id, primed.current ? now + (overlayEnabled() ? REVEAL_MS : 1) : 0);
        added = true;
      }
      const at = map.get(e.id) ?? 0;
      if (at > now) next = Math.min(next, at);
    }
    primed.current = true;
    if (added) setTick((x) => x + 1);
    if (next < Infinity) {
      const id = window.setTimeout(() => setTick((x) => x + 1), next - now + 20);
      return () => window.clearTimeout(id);
    }
  }, [merged, ready]);

  const visible = useMemo(() => {
    const now = Date.now();
    return merged.filter((e) => (revealAt.current.get(e.id) ?? Infinity) <= now);
    // `tick` re-evaluates visibility when a reveal time passes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merged, tick]);

  // Toast for fresh rolls by other players, only when the 3D overlay is off
  // (otherwise the dice and result banner already show it).
  useEffect(() => {
    for (const e of visible) {
      if (toasted.current.has(e.id)) continue;
      toasted.current.add(e.id);
      const fresh = (revealAt.current.get(e.id) ?? 0) > 0;
      if (!fresh || e.whoId === selfId || overlayEnabled()) continue;
      const variant = e.fumble ? "ERROR" : e.crit ? "SUCCESS" : "DEFAULT";
      OBR.notification.show(summarize(e), variant).catch(() => undefined);
    }
  }, [visible, selfId]);

  return visible;
}
