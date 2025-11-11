import { z } from "zod";
import { Character } from "./character";
import { InventoryItem } from "./inventory";

export const placeTypeValues = [
  "outpost",
  "castle",
  "city",
  "somewhere",
] as const;

export const PlaceTypeSchema = z.enum(placeTypeValues);

export type PlaceType = (typeof placeTypeValues)[number];
export type PlaceId = `place-${string}`;
export type RoadId = `road-${string}`;

export type Road = {
  readonly id: RoadId;
  readonly description: string;
  readonly from: PlaceId;
  readonly to: PlaceId;
};


export type Place = {
  readonly id: PlaceId;
  readonly x: number;
  readonly y: number;
  readonly type: PlaceType;
  readonly name: string;
  readonly description: string;
  readonly roads: ReadonlyArray<Road>;
  readonly characters: ReadonlyArray<Character>;
  readonly items: ReadonlyArray<InventoryItem>;
};

export type CreatePlaceDTO = Omit<Place, "id" | "roads" | "characters" | "items">;
export type CreateRoadDTO = Omit<Road, "id">;

export function createPlace(place: CreatePlaceDTO): Place {
  return {
    ...place,
    id: `place-${place.name}`,
    roads: [],
    characters: [],
    items: [],
  };
}

export function createRoad(road: CreateRoadDTO): Road {
  return {
    ...road,
    id: `road-${road.from}-${road.to}`,
  };
}


