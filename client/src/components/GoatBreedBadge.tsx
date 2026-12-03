import { useId } from "react";

export type BreedTone = "brown" | "black" | "mixed";

export function breedTone(breed: string): BreedTone {
  const b = (breed ?? "").toLowerCase();
  if (b.includes("blackberry") || b.includes("katjang") || b.includes("kacang")) return "black";
  if (b.includes("mix") || b.includes("boer")) return "mixed";
  return "brown"; // Jamnapari
}

/**
 * Bold CapriGuard-style Goat Head SVG icon colored with a breed gradient:
 *  - Brown (Jamnapari): Cream-to-Chestnut gradient
 *  - Black (Blackberry / Katjang): Charcoal-to-Obsidian gradient
 *  - Mixed (Crossbreeds): Chestnut-to-Obsidian dual-tone gradient
 */
export function GoatBreedBadge({
  breed,
  size = 24,
  showLabel = false,
}: {
  breed: string;
  size?: number;
  showLabel?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const tone = breedTone(breed);
  const gradId = `goat-head-grad-${tone}-${uid}`;

  const stops =
    tone === "brown"
      ? [
          { offset: "0%", color: "#f6dcc0" },
          { offset: "55%", color: "#a45a2a" },
          { offset: "100%", color: "#5e2f12" },
        ]
      : tone === "black"
        ? [
            { offset: "0%", color: "#64748b" },
            { offset: "50%", color: "#1e1b18" },
            { offset: "100%", color: "#09090b" },
          ]
        : [
            { offset: "0%", color: "#c26d38" },
            { offset: "52%", color: "#6e3b1e" },
            { offset: "100%", color: "#18181b" },
          ];

  return (
    <span className="breed-badge-wrap" title={`${breed} (${tone})`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        className="breed-goat-svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            {stops.map((s) => (
              <stop key={s.offset} offset={s.offset} stopColor={s.color} />
            ))}
          </linearGradient>
        </defs>
        {/* CapriGuard-style Goat Head: sweeping horns, floppy ears, Roman-nose muzzle */}
        <path
          fill={`url(#${gradId})`}
          stroke="rgba(255,255,255,0.55)"
          strokeWidth="1.2"
          strokeLinejoin="round"
          d="M12 10C10.5 6.2 7.5 4 4.5 3.5c2.2 2.4 3.4 5.2 3.6 8.2C5.2 13 3.5 16.2 4 19.6c0.8-1.4 2.2-2.6 4-3.1l1.8 6.8c0.8 2.8 3.2 5.2 6.2 6.1l1.2 2.6h1.6l1.2-2.6c3-0.9 5.4-3.3 6.2-6.1l1.8-6.8c1.8 0.5 3.2 1.7 4 3.1 0.5-3.4-1.2-6.6-4.1-7.9 0.2-3 1.4-5.8 3.6-8.2-3 0.5-6 2.7-7.5 6.5-1.7-0.5-3.6-0.7-5.5-0.7s-3.8 0.2-5.5 0.7z"
        />
        {/* Subtle eye highlights */}
        <circle cx="13.5" cy="17.5" r="1.3" fill="#ffffff" opacity="0.9" />
        <circle cx="22.5" cy="17.5" r="1.3" fill="#ffffff" opacity="0.9" />
      </svg>
      {showLabel && <span className="breed-badge-label">{breed}</span>}
    </span>
  );
}
