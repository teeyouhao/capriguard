import { useId } from "react";

export type BreedTone = "brown" | "black" | "mixed";

export function breedTone(breed: string): BreedTone {
  const b = (breed ?? "").toLowerCase();
  if (b.includes("mix") || b.includes("boer")) return "mixed";
  if (b.includes("blackberry") || b.includes("katjang") || b.includes("kacang")) return "black";
  return "brown"; // Jamnapari
}

/**
 * CapriGuard-style goat silhouette icon colored with a breed gradient:
 *  - Brown (Jamnapari): Cream-to-Chestnut gradient
 *  - Black (Blackberry / Katjang): Charcoal-to-Obsidian gradient
 *  - Mixed (Crossbreeds): Chestnut-to-Obsidian dual-tone gradient
 */
export function GoatBreedBadge({
  breed,
  size = 20,
  showLabel = false,
}: {
  breed: string;
  size?: number;
  showLabel?: boolean;
}) {
  const uid = useId().replace(/:/g, "");
  const tone = breedTone(breed);
  const gradId = `goat-grad-${tone}-${uid}`;

  const stops =
    tone === "brown"
      ? [
          { offset: "0%", color: "#f3d5b5" },
          { offset: "55%", color: "#a45a2a" },
          { offset: "100%", color: "#5e2f12" },
        ]
      : tone === "black"
        ? [
            { offset: "0%", color: "#52525b" },
            { offset: "60%", color: "#1c1917" },
            { offset: "100%", color: "#09090b" },
          ]
        : [
            { offset: "0%", color: "#c26d38" },
            { offset: "50%", color: "#6e3b1e" },
            { offset: "100%", color: "#18181b" },
          ];

  return (
    <span className="breed-badge-wrap" title={`${breed} (${tone})`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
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
        {/* CapriGuard-style goat silhouette with horns, floppy ear, and body */}
        <path
          fill={`url(#${gradId})`}
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="1"
          d="M6 19c0-3 2-5 5-5h6l3-5c0.4-0.8 0.2-2.2-0.6-3.2 1.6 0.2 2.8 1.4 3.1 2.8 1-0.6 2.2-1.4 2.8-2.4 0.3 1.4-0.2 2.8-1.2 3.8l2.6 1.5c0.6 0.4 0.8 1.2 0.3 1.8l-1.4 1.7c-0.7 0.8-1.8 1.1-2.8 0.8l-1.5-0.4-1.3 3.6v6.5c0 0.8-0.7 1.5-1.5 1.5S17 26.3 17 25.5V22H11v3.5c0 0.8-0.7 1.5-1.5 1.5S8 26.3 8 25.5V21c-1.2-0.4-2-1.1-2-2z"
        />
      </svg>
      {showLabel && <span className="breed-badge-label">{breed}</span>}
    </span>
  );
}
