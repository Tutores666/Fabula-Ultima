import OBR from "@owlbear-rodeo/sdk";
import { METADATA_KEY } from "./types";
import { toToken } from "./storage";
import { autoMenuEnabled } from "./settings";

export const ACTION_POPOVER_ID = "com.fabula-ultima.unofficial/action";
export const ACTION_MENU_ID = "com.fabula-ultima.unofficial/token-menu";

/** Open the JRPG command window next to a token. */
export async function openActionMenu(itemId: string): Promise<void> {
  await OBR.popover.close(ACTION_POPOVER_ID).catch(() => undefined);
  await OBR.popover.open({
    id: ACTION_POPOVER_ID,
    url: `${window.location.origin}/action.html?item=${encodeURIComponent(itemId)}`,
    anchorElementId: itemId,
    width: 340,
    height: 540,
    hidePaper: true,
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
