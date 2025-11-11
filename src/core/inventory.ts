export type InventoryItemId = `inventory-item-${string}`;

export interface InventoryItem {
  readonly id: InventoryItemId;
  readonly name: string;
  readonly type: "weapon" | "armor" | "potion" | "artifact" | "other";
  readonly effects?: Record<string, number>;
}
