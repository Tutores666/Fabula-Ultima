import OBR from "@owlbear-rodeo/sdk";
import { METADATA_KEY } from "./types";
import { toToken } from "./storage";
import { autoMenuEnabled } from "./settings";

export const ACTION_POPOVER_ID = "com.fabula-ultima.unofficial/action";
const PICK_KEY = "fu-picking-target";
const KEEP_KEY = "fu-keep-menu-until";

/** While the command window waits for a target click (and briefly after), selecting another token must not close it. */
export function setPicking(on: boolean): void {
  try {
    if (on) localStorage.setItem(PICK_KEY, "1");
    else {
      localStorage.removeItem(PICK_KEY);
      localStorage.setItem(KEEP_KEY, String(Date.now() + 2500));
    }
  } catch {
    // Storage unavailable: the window may close when another token is selected.
  }
}

const holdMenuOpen = (): boolean => {
  try {
    return localStorage.getItem(PICK_KEY) === "1" || Date.now() < Number(localStorage.getItem(KEEP_KEY) ?? 0);
  } catch {
    return false;
  }
};

export const ACTION_MENU_ID = "com.fabula-ultima.unofficial/token-menu";

/** Open the JRPG command window next to a token. */
export async function openActionMenu(itemId: string): Promise<void> {
  await OBR.popover.close(ACTION_POPOVER_ID).catch(() => undefined);
  await OBR.popover.open({
    id: ACTION_POPOVER_ID,
    url: `${window.location.origin}/action.html?item=${encodeURIComponent(itemId)}`,
    anchorElementId: itemId,
    width: 320,
    height: 420,
    hidePaper: true,
    // No full-screen backdrop: clicks reach the map, so you can select, drag or target other tokens
    // while the menu is open. It closes itself when the selection moves away (see watchSelection).
    disableClickAway: true,
    anchorOrigin: { horizontal: "RIGHT", vertical: "CENTER" },
    transformOrigin: { horizontal: "LEFT", vertical: "CENTER" },
  });
}

/** Adds an entry to the context menu that appears when a character token is selected. */
export function registerTokenMenu(): void {
  OBR.contextMenu.create({
    id: ACTION_MENU_ID,
    icons: [
      {
        icon: "/icon.svg",
        label: "แอ็กชัน",
        filter: {
          max: 1,
          every: [{ key: ["metadata", METADATA_KEY], operator: "!=", value: undefined }],
        },
      },
    ],
    onClick: (context) => {
      const item = context.items[0];
      if (item) openActionMenu(item.id).catch(() => undefined);
    },
  });
}

/**
 * Click your own token and the command window opens next to it; deselect and it closes.
 * Only tokens owned by this player open automatically (the GM uses the context-menu button
 * for other characters). Turned off per device with the checkbox on the character list.
 */
export function watchSelection(): void {
  let ticket = 0;
  let openFor = "";
  let myId = "";
  OBR.player.getId().then((id) => (myId = id));

  const closeIfOpen = () => {
    if (!openFor) return;
    openFor = "";
    OBR.popover.close(ACTION_POPOVER_ID).catch(() => undefined);
  };

  OBR.player.onChange((player) => {
    const mine = ++ticket;
    const sel = player.selection ?? [];
    window.setTimeout(async () => {
      if (mine !== ticket) return;
      if (holdMenuOpen()) return;
      const id = sel.length === 1 ? sel[0] : "";
      if (!id || !autoMenuEnabled()) return closeIfOpen();
      if (id === openFor) return;
      const items = await OBR.scene.items.getItems([id]).catch(() => []);
      if (mine !== ticket) return;
      const token = items[0] ? toToken(items[0]) : undefined;
      if (!token || token.character.ownerId !== (myId || player.id)) return closeIfOpen();
      openFor = id;
      openActionMenu(id).catch(() => {
        openFor = "";
      });
    }, 180);
  });
}
