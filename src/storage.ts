import OBR, { type Item } from "@owlbear-rodeo/sdk";
import { METADATA_KEY, type Character } from "./types";

export interface CharacterToken {
  id: string;
  character: Character;
}

export type Role = "GM" | "PLAYER";

export interface PlayerInfo {
  id: string;
  name: string;
  role: Role;
}

export const isCharacter = (v: unknown): v is Character =>
  typeof v === "object" &&
  v !== null &&
  (v as Character).v === 1 &&
  typeof (v as Character).name === "string";

export const toToken = (item: Item): CharacterToken | undefined => {
  const value = item.metadata[METADATA_KEY];
  return isCharacter(value) ? { id: item.id, character: value } : undefined;
};

/**
 * Client-side permission rule: the owner edits their own character, the GM
 * edits every character. Owlbear Rodeo has no server-side enforcement for
 * extension metadata, so this protects against accidents, not cheating.
 */
export const canEdit = (character: Character, player: PlayerInfo): boolean =>
  player.role === "GM" || character.ownerId === player.id;

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Read-modify-write inside the update callback so concurrent edits to other fields are not lost. */
export async function updateCharacter(
  itemId: string,
  mutate: (character: Character) => void
): Promise<void> {
  await OBR.scene.items.updateItems([itemId], (items) => {
    for (const item of items) {
      const current = item.metadata[METADATA_KEY];
      if (!isCharacter(current)) continue;
      const next = clone(current);
      mutate(next);
      item.metadata[METADATA_KEY] = next;
    }
  });
}

export async function attachCharacter(itemId: string, character: Character): Promise<void> {
  await OBR.scene.items.updateItems([itemId], (items) => {
    for (const item of items) {
      item.metadata[METADATA_KEY] = character;
    }
  });
}

export async function detachCharacter(itemId: string): Promise<void> {
  await OBR.scene.items.updateItems([itemId], (items) => {
    for (const item of items) {
      delete item.metadata[METADATA_KEY];
    }
  });
}

export async function getItemCharacter(itemId: string): Promise<CharacterToken | undefined> {
  const items = await OBR.scene.items.getItems([itemId]);
  return items[0] ? toToken(items[0]) : undefined;
}

export const clamp = (n: number, min: number, max: number): number =>
  Math.min(Math.max(n, min), max);
