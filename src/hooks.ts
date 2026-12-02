import { useEffect, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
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
