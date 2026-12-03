import { useEffect, useMemo, useRef, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import { readRolls, summarize, type RollEntry } from "./rolls";

const MAX_SHOWN = 30;

/**
 * Merges the recent rolls of every player in the room into one list (newest
 * first) and shows a toast when someone else rolls while this page is open.
 */
export function useRollLog(enabled: boolean, selfId: string | undefined): RollEntry[] {
  const [own, setOwn] = useState<RollEntry[]>([]);
  const [others, setOthers] = useState<RollEntry[]>([]);
  const [partyLoaded, setPartyLoaded] = useState(false);
  const seen = useRef<Set<string>>(new Set());
  const primed = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    OBR.player.getMetadata().then((m) => {
      if (!cancelled) setOwn(readRolls(m));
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

  // Toast for rolls made by other players after this page finished loading.
  useEffect(() => {
    if (!partyLoaded) return;
    if (!primed.current) {
      for (const e of merged) seen.current.add(e.id);
      primed.current = true;
      return;
    }
    for (const e of merged) {
      if (seen.current.has(e.id)) continue;
      seen.current.add(e.id);
      if (e.whoId === selfId) continue;
      const variant = e.fumble ? "ERROR" : e.crit ? "SUCCESS" : "DEFAULT";
      OBR.notification.show(summarize(e), variant).catch(() => undefined);
    }
  }, [merged, partyLoaded, selfId]);

  return merged;
}
