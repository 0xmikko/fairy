import type { Character, CharacterId } from "@core/character";
import type { GameMap } from "@core/map";

import type { GameRepository } from "./game.repository";
import type { MapRepository } from "./map.repository";
import { MapService } from "./map.service";

export interface CharacterActionResult {
  readonly characterId: CharacterId;
  readonly actionId: string;
  readonly status: "mocked";
  readonly message: string;
}

export class GameService {
  private readonly repository: GameRepository;
  private readonly mapRepository: MapRepository;
  private readonly mapService: MapService;

  public static async initialize(
    repository: GameRepository,
    mapRepository: MapRepository
  ): Promise<GameService> {
    const mapService = await MapService.initialize(mapRepository);
    return new GameService(repository, mapRepository, mapService);
  }

  public constructor(
    repository: GameRepository,
    mapRepository: MapRepository,
    mapService: MapService
  ) {
    this.repository = repository;
    this.mapRepository = mapRepository;
    this.mapService = mapService;
  }

  // public async createWorld(): Promise<GameMap> {
  //   await this.repository.clearGame();
  //   return this.createMap();
  // }

  public async getCharacter(
    characterId: CharacterId
  ): Promise<Character | undefined> {
    const gameMap = await this.mapRepository.getMap();

    for (const place of gameMap.places) {
      const character = place.characters.find(
        (candidate) => candidate.id === characterId
      );

      if (character !== undefined) {
        return character;
      }
    }

    return undefined;
  }

  public async act(
    characterId: CharacterId,
    actionId: string
  ): Promise<CharacterActionResult> {
    return {
      characterId,
      actionId,
      status: "mocked",
      message: `Action ${actionId} is queued for character ${characterId}`,
    };
  }
}
