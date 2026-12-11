/** Status and attribute-buff icons: frameless pictures from public/icons (supplied by the project owner). */
import type { StatusKey } from "./types";
import { STATUS_LABEL } from "./types";

export function StatusIcon({ status, size = 16, className }: { status: StatusKey; size?: number; className?: string }) {
  return (
    <img
      src={`/icons/${status}.png`}
      width={size}
      height={size}
      className={`fu-ico${className ? ` ${className}` : ""}`}
      alt={STATUS_LABEL[status]}
      draggable={false}
    />
  );
}
