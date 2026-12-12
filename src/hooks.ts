import { useEffect, useState } from "react";
import OBR, { type Image } from "@owlbear-rodeo/sdk";
import { METADATA_KEY } from "./types";
import { toToken, type CharacterToken, type PlayerInfo } from "./storage";

export function useObrReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (OBR.isAvailable) {
      OBR.onReady(() => setReady(true));
    }
  }, []);
  return ready;
}

export function useSceneReady(enabled: boolean): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    OBR.scene.isReady().then((r) => {
      if (!cancelled) setReady(r);
    });
    const unsubscribe = OBR.scene.onReadyChange(setReady);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [enabled]);
  return ready;
}

export function usePlayer(enabled: boolean): { player?: PlayerInfo; selection: string[] } {
  const [player, setPlayer] = useState<PlayerInfo>();
  const [selection, setSelection] = useState<string[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    Promise.all([
      OBR.player.getId(),
      OBR.player.getName(),
      OBR.player.getRole(),
      OBR.player.getSelection(),
    ]).then(([id, name, role, sel]) => {
      if (cancelled) return;
      setPlayer({ id, name, role });
      setSelection(sel ?? []);
    });
    const unsubscribe = OBR.player.onChange((p) => {
      setPlayer({ id: p.id, name: p.name, role: p.role });
      setSelection(p.selection ?? []);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [enabled]);

  return { player, selection };
}

export function useCharacters(enabled: boolean): CharacterToken[] {
  const [tokens, setTokens] = useState<CharacterToken[]>([]);

  useEffect(() => {
    if (!enabled) {
      setTokens([]);
      return;
    }
    let cancelled = false;
    OBR.scene.items.getItems((item) => METADATA_KEY in item.metadata).then((items) => {
      if (cancelled) return;
      setTokens(items.flatMap((i) => toToken(i) ?? []));
    });
    const unsubscribe = OBR.scene.items.onChange((items) => {
      setTokens(items.flatMap((i) => (METADATA_KEY in i.metadata ? toToken(i) ?? [] : [])));
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [enabled]);

  return tokens;
}

export function useParty(enabled: boolean): { id: string; name: string }[] {
  const [players, setPlayers] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    OBR.party.getPlayers().then((list) => {
      if (!cancelled) setPlayers(list.map((p) => ({ id: p.id, name: p.name })));
    });
    const unsubscribe = OBR.party.onChange((list) =>
      setPlayers(list.map((p) => ({ id: p.id, name: p.name })))
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [enabled]);
  return players;
}

/** Role (GM / PLAYER) of every player in the room, by player id. */
export function useRoles(enabled: boolean): Record<string, string> {
  const [roles, setRoles] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!enabled) return;
    const load = () =>
      OBR.party
        .getPlayers()
        .then((ps) => setRoles(Object.fromEntries(ps.map((p) => [p.id, p.role]))))
        .catch(() => undefined);
    load();
    return OBR.party.onChange(load);
  }, [enabled]);
  return roles;
}

/** Picture of every character token (the token's own image), by item id. */
export function usePortraits(enabled: boolean): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!enabled) return;
    const pick = (items: { id: string; type: string; metadata: Record<string, unknown> }[]) => {
      const next: Record<string, string> = {};
      for (const i of items) {
        if (i.type === "IMAGE" && METADATA_KEY in i.metadata) next[i.id] = (i as unknown as Image).image.url;
      }
      setUrls((old) => {
        const a = Object.keys(old);
        const b = Object.keys(next);
        return a.length === b.length && b.every((k) => old[k] === next[k]) ? old : next;
      });
    };
    let cancelled = false;
    OBR.scene.items.getItems((item) => METADATA_KEY in item.metadata).then((items) => !cancelled && pick(items));
    const off = OBR.scene.items.onChange((items) => pick(items));
    return () => {
      cancelled = true;
      off();
    };
  }, [enabled]);
  return urls;
}
