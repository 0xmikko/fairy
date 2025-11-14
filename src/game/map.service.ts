import {
  DEFAULT_MAP_GENERATION_CONFIG,
  type GameMap,
} from "@core/map";
import type { MapRepository } from "./map.repository";
import { MapCreator } from "./map.creator";

export class MapService {
  private map: GameMap;
  private readonly repository: MapRepository;

  private constructor(repository: MapRepository, map: GameMap) {
    this.repository = repository;
    this.map = map;
  }

  public static async initialize(
    repository: MapRepository
  ): Promise<MapService> {
    let map = await repository.loadGeneratedMap();

    if (map === undefined) {
      const creator = await MapCreator.create(DEFAULT_MAP_GENERATION_CONFIG);
      map = creator.getMap();
      await repository.saveGeneratedMap(map);
    }

    return new MapService(repository, map);
  }

  public getCurrentMap(): GameMap {
    return this.map;
  }


}
