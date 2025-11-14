import type { CreatePlaceDTO, Place, Road } from "@core/place";

export type TileType = "ground" | "water";

export type AreaTileType = "ground" | "forest" | "meadow";

export interface Coordinate {
  readonly x: number;
  readonly y: number;
}

export interface TileGrid {
  readonly width: number;
  readonly height: number;
  readonly tiles: ReadonlyArray<ReadonlyArray<TileType>>;
}

export interface MapArea {
  readonly area: string;
  readonly description: string;
  readonly tileType: AreaTileType;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly tiles: ReadonlyArray<Coordinate>;
  readonly color: string;
}

export interface GameMap {
  readonly tiles: TileGrid;
  readonly places: ReadonlyArray<Place>;
  readonly roads: ReadonlyArray<Road>;
  readonly areas: ReadonlyArray<MapArea>;
}

export interface MapGenerationConfig {
  readonly width: number;
  readonly height: number;
  readonly castles: number;
  readonly cities: number;
  readonly roadSegmentLength: number;
  readonly forbiddenTileRatio: number;
  readonly interconnectivityRatio?: number;
}

export const DEFAULT_MAP_GENERATION_CONFIG: MapGenerationConfig = {
  width: 21,
  height: 10,
  castles: 8,
  cities: 7,
  roadSegmentLength: 3,
  forbiddenTileRatio: 0.1,
  interconnectivityRatio: 0.3,
};

export const cloneMapGenerationConfig = (
  config: MapGenerationConfig,
): MapGenerationConfig => ({
  width: config.width,
  height: config.height,
  castles: config.castles,
  cities: config.cities,
  roadSegmentLength: config.roadSegmentLength,
  forbiddenTileRatio: config.forbiddenTileRatio,
  interconnectivityRatio: config.interconnectivityRatio,
});
