import { Icon, type IconName } from "@/components/icons";
import type { AssetTypeName } from "@/lib/register/constants";

export type AssetType = AssetTypeName;

/** One colour and icon per asset type, the same on every screen. */
export const TYPE_LOOK: Record<
  AssetType,
  { icon: IconName; text: string; soft: string; solid: string; hex: string }
> = {
  LAND: { icon: "land", text: "text-land", soft: "bg-land-soft", solid: "bg-land", hex: "#a16207" },
  WAREHOUSE: {
    icon: "warehouse",
    text: "text-warehouse",
    soft: "bg-warehouse-soft",
    solid: "bg-warehouse",
    hex: "#3b5b8c",
  },
  BUILDING: {
    icon: "building",
    text: "text-building",
    soft: "bg-building-soft",
    solid: "bg-building",
    hex: "#0f4c5c",
  },
  // Shown under buildings (decided 17 December 2026): building colours, own icon.
  REST_HOUSE: {
    icon: "restHouse",
    text: "text-building",
    soft: "bg-building-soft",
    solid: "bg-building",
    hex: "#0f4c5c",
  },
};

/** The type's icon in a soft coloured disc. */
export function TypeIcon({ type, size = "md" }: { type: AssetType; size?: "sm" | "md" | "lg" }) {
  const look = TYPE_LOOK[type];
  const box = size === "lg" ? "size-14" : size === "sm" ? "size-7" : "size-9";
  const icon = size === "lg" ? "size-7" : size === "sm" ? "size-4" : "size-5";
  return (
    <span
      className={`grid ${box} shrink-0 place-items-center rounded-full ${look.soft} ${look.text}`}
    >
      <Icon name={look.icon} className={icon} />
    </span>
  );
}
