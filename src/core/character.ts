import { InventoryItem } from "./inventory";
import { Place, PlaceId } from "./place";

export type CharacterId = `character-${string}`;

export type CharacterClass = "Warrior" | "Elf" | "Mage" | "Kron" | "Gnome";

export interface Attributes {
  strength: number;
  dexterity: number;
  wisdom: number;
  constitution: number;
  bravery: number;
}


export interface Spell {
  id: string;
  name: string;
  level: number;
  effects: string;
}

export interface Character {
  readonly id: CharacterId;
  readonly name: string;
  readonly description: string;
  place: Place
  class: CharacterClass;
  attributes: Attributes;
  hp: number;
  experience: number;
  gold: number;
  inventory: InventoryItem[];
  spells: Spell[];
  level: number;
}

export type CreateCharacterDTO = Omit<Character, "id" | "place" | "inventory" | "spells">;