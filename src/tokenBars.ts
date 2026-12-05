import OBR, { buildShape, buildText, type Image, type Item } from "@owlbear-rodeo/sdk";
import { toToken } from "./storage";
import { barsEnabled } from "./settings";

const MARK = "com.fabula-ultima.unofficial/token-bar";
const OK = "#7ee787";
const CRISIS = "#ff6b7d";
const DAMAGE_MS = 1700;

interface Snap {
  sig: string;
  hp: number;
}

const barIds = (id: string) => [`${id}:fu-bg`, `${id}:fu-fill`];

/**
 * Draws an HP bar under each character token (local to this client, nothing is saved in the scene)
 * and a floating number when HP changes. The GM sees every character; a player only sees
 * the tokens they own, so enemy HP is not revealed.
 */
export function watchTokenBars(): void {
  const snaps = new Map<string, Snap>();
  let busy = false;
  let again = false;

  const sync = async () => {
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    try {
      if (!(await OBR.scene.isReady())) {
        snaps.clear();
        return;
      }
      const [items, dpi, role, myId] = await Promise.all([
        OBR.scene.items.getItems(),
        OBR.scene.grid.getDpi(),
        OBR.player.getRole(),
        OBR.player.getId(),
      ]);
      const wanted = new Map<string, { item: Item; hp: number; max: number; w: number }>();
      if (barsEnabled()) {
        for (const item of items) {
          const t = toToken(item);
          if (!t || (role !== "GM" && t.character.ownerId !== myId)) continue;
          const img = item.type === "IMAGE" ? (item as Image) : undefined;
          const w = img ? img.image.width * (dpi / img.grid.dpi) * Math.abs(img.scale.x) : dpi;
          wanted.set(item.id, { item, hp: t.character.hp.current, max: t.character.hp.max, w: Math.round(w) });
        }
      }

      const remove: string[] = [];
      const add: Item[] = [];
      const gone: string[] = [];
      for (const id of snaps.keys()) {
        if (!wanted.has(id)) {
          remove.push(...barIds(id));
          snaps.delete(id);
        }
      }
      for (const [id, v] of wanted) {
        const sig = `${v.hp}/${v.max}/${v.w}`;
        const prev = snaps.get(id);
        if (prev?.sig === sig) continue;
        if (prev) remove.push(...barIds(id));

        const barW = Math.max(30, Math.round(v.w * 0.8));
        const barH = Math.max(8, Math.round(dpi * 0.09));
        const x = v.item.position.x - barW / 2;
        const y = v.item.position.y + v.w / 2 - barH - 4;
        const pct = v.max > 0 ? Math.min(1, Math.max(0, v.hp / v.max)) : 0;
        const crisis = v.max > 0 && v.hp > 0 && v.hp <= Math.floor(v.max / 2);
        const common = <T extends ReturnType<typeof buildShape>>(b: T) =>
          b
            .shapeType("RECTANGLE")
            .position({ x, y })
            .height(barH)
            .attachedTo(id)
            .layer("ATTACHMENT")
            .locked(true)
            .disableHit(true)
            .disableAttachmentBehavior(["ROTATION", "SCALE"])
            .metadata({ [MARK]: true });
        add.push(
          common(buildShape())
            .id(`${id}:fu-bg`)
            .width(barW)
            .fillColor("#05082a")
            .fillOpacity(0.85)
            .strokeColor("#dfe6ff")
            .strokeWidth(2)
            .build()
        );
        if (pct > 0) {
          add.push(
            common(buildShape())
              .id(`${id}:fu-fill`)
              .width(Math.max(2, Math.round(barW * pct)))
              .fillColor(crisis ? CRISIS : OK)
              .fillOpacity(1)
              .strokeWidth(0)
              .build()
          );
        }

        if (prev && prev.hp !== v.hp) {
          const diff = v.hp - prev.hp;
          const tid = `${id}:fu-dmg-${Date.now()}`;
          gone.push(tid);
          add.push(
            buildText()
              .id(tid)
              .plainText(diff > 0 ? `+${diff}` : `${diff}`)
              .position({ x: v.item.position.x - v.w / 4, y: v.item.position.y - v.w / 2 - barH * 3 })
              .width(Math.round(v.w / 2))
              .textType("PLAIN")
              .fontSize(Math.round(dpi * 0.32))
              .fontWeight(800)
              .fillColor(diff > 0 ? OK : CRISIS)
              .strokeColor("#000")
              .strokeWidth(3)
              .textAlign("CENTER")
              .layer("TEXT")
              .locked(true)
              .disableHit(true)
              .metadata({ [MARK]: true })
              .build()
          );
        }
        snaps.set(id, { sig, hp: v.hp });
      }

      if (remove.length > 0) await OBR.scene.local.deleteItems(remove);
      if (add.length > 0) await OBR.scene.local.addItems(add);
      if (gone.length > 0) {
        window.setTimeout(() => OBR.scene.local.deleteItems(gone).catch(() => undefined), DAMAGE_MS);
      }
    } catch {
      // Scene closing or permissions: try again on the next change.
    } finally {
      busy = false;
      if (again) {
        again = false;
        void sync();
      }
    }
  };

  OBR.scene.items.onChange(() => void sync());
  OBR.scene.onReadyChange(() => void sync());
  OBR.scene.grid.onChange(() => {
    snaps.forEach((_s, id) => snaps.set(id, { sig: "", hp: snaps.get(id)?.hp ?? 0 }));
    void sync();
  });
  // The "show HP bars" checkbox lives in the sheet popover: same origin, so storage events reach us.
  window.addEventListener("storage", () => void sync());
  void sync();
}
