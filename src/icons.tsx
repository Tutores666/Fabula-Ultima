/**
 * Small original line icons in the spirit of a classic JRPG menu (not taken from
 * any book or game). They use currentColor so the theme decides the colour.
 */
type P = { size?: number; className?: string };

const base = (size: number, className?: string) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className,
  "aria-hidden": true,
});

/** Defense: a heater shield. */
export const DefIcon = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}>
    <path d="M12 2.8 4.5 5.4v6c0 4.6 3.2 8 7.5 9.8 4.3-1.8 7.5-5.2 7.5-9.8v-6L12 2.8Z" fill="currentColor" fillOpacity="0.15" />
    <path d="M12 6.5v10.6M7.5 10.8h9" />
  </svg>
);

/** Magic Defense: a shield with a four-point star. */
export const MdefIcon = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}>
    <path d="M12 2.8 4.5 5.4v6c0 4.6 3.2 8 7.5 9.8 4.3-1.8 7.5-5.2 7.5-9.8v-6L12 2.8Z" fill="currentColor" fillOpacity="0.15" />
    <path d="M12 7.2 13.5 11l3.8 1.5-3.8 1.5L12 17.8 10.5 14l-3.8-1.5L10.5 11 12 7.2Z" />
  </svg>
);

/** Initiative: a lightning flash. */
export const InitIcon = ({ size = 18, className }: P) => (
  <svg {...base(size, className)}>
    <path d="M13.5 2.5 5.5 13.2h5.3l-1.2 8.3 8.9-11.4h-5.6l.6-7.6Z" fill="currentColor" fillOpacity="0.15" />
  </svg>
);
