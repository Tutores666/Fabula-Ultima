import OBR from "@owlbear-rodeo/sdk";
import { DICE_CHANNEL } from "./dice/constants";
import type { RollEntry } from "./rolls";

/** Ask every connected client (including this one) to play the roll on the map. */
export async function sendRoll(entry: RollEntry, track?: string): Promise<void> {
  await OBR.broadcast.sendMessage(DICE_CHANNEL, { entry, track }, { destination: "ALL" });
}
