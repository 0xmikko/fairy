import type {
  ManagedTransaction,
  Node,
  Relationship,
} from "neo4j-driver";

import type { Character, CharacterId } from "@core/character";
import type { InventoryItem } from "@core/inventory";
import type { AreaTileType, GameMap, MapArea, TileGrid, TileType } from "@core/map";
import type {
  CreatePlaceDTO,
  CreateRoadDTO,
  Place,
  PlaceId,
  PlaceType,
  Road,
  RoadId,
} from "@core/place";
import { createPlace, createRoad } from "@core/place";
import { Neo4jRepository, Neo4jClient } from "@utils/neo4j";

interface PlaceNodeProperties {
  readonly id: PlaceId;
  readonly name: string;
  readonly description: string;
  readonly type: PlaceType;
  readonly x: number;
  readonly y: number;
}

interface PlaceWithId extends CreatePlaceDTO {
  readonly id: PlaceId;
}

interface RoadRelationshipProperties {
  readonly id: RoadId;
  readonly description: string;
}

interface PlaceAggregate {
  readonly base: PlaceWithId;
  readonly roads: Road[];
  readonly items: InventoryItem[];
}

interface CharacterAggregate {
  readonly id: CharacterId;
  readonly name: string;
  readonly description: string;
  readonly class: Character["class"];
  readonly attributes: Character["attributes"];
  readonly hp: number;
  readonly experience: number;
  readonly gold: number;
  readonly level: number;
  readonly inventory: InventoryItem[];
  readonly spells: Character["spells"];
}

interface ItemNodeProperties extends InventoryItem {
  readonly effects?: Record<string, number>;
}

export class MapRepository extends Neo4jRepository {
  public constructor(client: Neo4jClient) {
    super(client);
  }

  public async saveTileGrid(tiles: TileGrid): Promise<void> {
    await this.runWrite(async (transaction) => {
      await transaction.run(
        `
        MERGE (map:Map { id: $mapId })
        SET map.width = $width,
            map.height = $height,
            map.tiles = $tiles
        `,
        {
          mapId: "Map",
          width: tiles.width,
          height: tiles.height,
          tiles: tiles.tiles,
        },
      );
    });
  }

  public async getMap(): Promise<GameMap> {
    return this.runRead(async (transaction) => {
      const mapResult = await transaction.run<{
        tiles: unknown;
        width: number | null;
        height: number | null;
      }>(
        `
        MATCH (map:Map { id: $mapId })
        RETURN map.tiles AS tiles,
               map.width AS width,
               map.height AS height
        `,
        { mapId: "Map" },
      );

      const mapRecord = mapResult.records[0];

      const tilesRaw = mapRecord?.get("tiles");
      const widthRaw = mapRecord?.get("width");
      const heightRaw = mapRecord?.get("height");

      const width = typeof widthRaw === "number" ? widthRaw : 20;
      const height = typeof heightRaw === "number" ? heightRaw : 10;

      const tileRows = this.parseTileRows(tilesRaw, width, height);
      const tileGrid: TileGrid = {
        width,
        height,
        tiles: tileRows.map((row) => row.slice()),
      };

      const placeAggregates = await this.loadPlaces(transaction);
      await this.attachRoads(transaction, placeAggregates);
      await this.attachPlaceItems(transaction, placeAggregates);
      const charactersByPlace = await this.loadCharacters(transaction);

      const places: Place[] = [];

      for (const [placeId, aggregate] of placeAggregates.entries()) {
        const characters: Character[] = [];
        const roads = aggregate.roads.map((road) => ({ ...road }));
        const items = aggregate.items.map((item) => ({ ...item }));

        const place: Place = {
          id: placeId,
          x: aggregate.base.x,
          y: aggregate.base.y,
          type: aggregate.base.type,
          name: aggregate.base.name,
          description: aggregate.base.description,
          roads,
          characters,
          items,
        };

        const characterAggregates = charactersByPlace.get(placeId) ?? [];

        for (const characterAggregate of characterAggregates) {
          const characterInventory = characterAggregate.inventory.map((item) => ({ ...item }));
          const characterSpells = characterAggregate.spells.map((spell) => ({ ...spell }));

          const character: Character = {
            id: characterAggregate.id,
            name: characterAggregate.name,
            description: characterAggregate.description,
            place,
            class: characterAggregate.class,
            attributes: { ...characterAggregate.attributes },
            hp: characterAggregate.hp,
            experience: characterAggregate.experience,
            gold: characterAggregate.gold,
            level: characterAggregate.level,
            inventory: characterInventory,
            spells: characterSpells,
          };

          characters.push(character);
        }

        places.push(place);
      }

      const roads = Array.from(placeAggregates.values()).flatMap((aggregate) => aggregate.roads);

      return {
        tiles: tileGrid,
        places,
        roads,
        areas: [], // Areas are not persisted in Neo4j yet
      };
    });
  }

  public async loadGeneratedMap(): Promise<GameMap | undefined> {
    return this.runRead(async (transaction) => {
      const mapResult = await transaction.run<{
        tiles: unknown;
        width: number | null;
        height: number | null;
      }>(
        `
        MATCH (map:Map { id: $mapId })
        RETURN map.tiles AS tiles,
               map.width AS width,
               map.height AS height
        `,
        { mapId: "Map" },
      );

      const mapRecord = mapResult.records[0];

      if (mapRecord === undefined) {
        return undefined;
      }

      const tilesRaw = mapRecord.get("tiles");
      const widthRaw = mapRecord.get("width");
      const heightRaw = mapRecord.get("height");

      const width = typeof widthRaw === "number" ? widthRaw : 20;
      const height = typeof heightRaw === "number" ? heightRaw : 10;

      const tileRows = this.parseTileRows(tilesRaw, width, height);
      const tileGrid: TileGrid = {
        width,
        height,
        tiles: tileRows.map((row) => row.slice()),
      };

      const placeAggregates = await this.loadPlaces(transaction);
      await this.attachRoads(transaction, placeAggregates);
      await this.attachPlaceItems(transaction, placeAggregates);
      const charactersByPlace = await this.loadCharacters(transaction);

      const places: Place[] = [];

      for (const [placeId, aggregate] of placeAggregates.entries()) {
        const characters: Character[] = [];
        const roads = aggregate.roads.map((road) => ({ ...road }));
        const items = aggregate.items.map((item) => ({ ...item }));

        const place: Place = {
          id: placeId,
          x: aggregate.base.x,
          y: aggregate.base.y,
          type: aggregate.base.type,
          name: aggregate.base.name,
          description: aggregate.base.description,
          roads,
          characters,
          items,
        };

        const characterAggregates = charactersByPlace.get(placeId) ?? [];

        for (const characterAggregate of characterAggregates) {
          const characterInventory = characterAggregate.inventory.map((item) => ({ ...item }));
          const characterSpells = characterAggregate.spells.map((spell) => ({ ...spell }));

          const character: Character = {
            id: characterAggregate.id,
            name: characterAggregate.name,
            description: characterAggregate.description,
            place,
            class: characterAggregate.class,
            attributes: { ...characterAggregate.attributes },
            hp: characterAggregate.hp,
            experience: characterAggregate.experience,
            gold: characterAggregate.gold,
            level: characterAggregate.level,
            inventory: characterInventory,
            spells: characterSpells,
          };

          characters.push(character);
        }

        places.push(place);
      }

      // Load areas
      const areas = await this.loadAreas(transaction);

      return {
        tiles: tileGrid,
        places,
        roads: Array.from(placeAggregates.values()).flatMap((aggregate) => aggregate.roads),
        areas,
      };
    });
  }

  public async saveGeneratedMap(map: GameMap): Promise<void> {
    await this.runWrite(async (transaction) => {
      await transaction.run(
        `
        MERGE (map:Map { id: $mapId })
        SET map.width = $width,
            map.height = $height,
            map.tiles = $tiles
        `,
        {
          mapId: "Map",
          width: map.tiles.width,
          height: map.tiles.height,
          tiles: map.tiles.tiles,
        },
      );

      // Save places
      for (const place of map.places) {
        await this.assertPlaceDoesNotExist(transaction, place.id);
        await this.createPlace(transaction, {
          id: place.id,
          name: place.name,
          description: place.description,
          type: place.type,
          x: place.x,
          y: place.y,
        });
      }

      // Save roads
      for (const road of map.roads) {
        await this.assertRoadEndpointsExist(transaction, road);
        await this.assertRoadDoesNotExist(transaction, road.id);
        await this.createRoad(transaction, road);
      }

      // Save areas
      for (const area of map.areas) {
        await this.createArea(transaction, area);
      }

      // Create LOCATED_AT relationships from places to areas
      for (const place of map.places) {
        const placeArea = map.areas.find((area) => {
          return area.tiles.some((tile) => tile.x === place.x && tile.y === place.y);
        });

        if (placeArea !== undefined) {
          await this.createLocatedAtRelationship(transaction, place.id, placeArea.area);
        }
      }
    });
  }

  public async addPlace(placeDTO: CreatePlaceDTO): Promise<Place> {
    const place = createPlace(placeDTO);

    await this.runWrite(async (transaction) => {
      await this.assertPlaceDoesNotExist(transaction, place.id);
      await this.createPlace(transaction, {
        id: place.id,
        name: place.name,
        description: place.description,
        type: place.type,
        x: place.x,
        y: place.y,
      });
    });

    return place;
  }

  public async addRoad(roadDTO: CreateRoadDTO): Promise<Road> {
    const road = createRoad(roadDTO);

    await this.runWrite(async (transaction) => {
      await this.assertRoadEndpointsExist(transaction, road);
      await this.assertRoadDoesNotExist(transaction, road.id);
      await this.createRoad(transaction, road);
    });

    return road;
  }

  private async createPlace(transaction: ManagedTransaction, place: PlaceWithId): Promise<void> {
    await transaction.run(
      `
      CREATE (place:Place {
        id: $id,
        name: $name,
        description: $description,
        type: $type,
        x: $x,
        y: $y
      })
      `,
      {
        id: place.id,
        name: place.name,
        description: place.description,
        type: place.type,
        x: place.x,
        y: place.y,
      },
    );
  }

  private async createRoad(transaction: ManagedTransaction, road: Road): Promise<void> {
    await transaction.run(
      `
      MATCH (from:Place { id: $fromId })
      MATCH (to:Place { id: $toId })
      MERGE (from)-[relation:ROAD { id: $roadId }]->(to)
      SET relation.description = $description
      `,
      {
        fromId: road.from,
        toId: road.to,
        roadId: road.id,
        description: road.description,
      },
    );
  }

  private async createArea(transaction: ManagedTransaction, area: MapArea): Promise<void> {
    await transaction.run(
      `
      MERGE (area:Area { id: $areaId })
      SET area.name = $name,
          area.description = $description,
          area.tileType = $tileType,
          area.x = $x,
          area.y = $y,
          area.width = $width,
          area.height = $height,
          area.color = $color,
          area.tiles = $tiles
      `,
      {
        areaId: area.area,
        name: area.area,
        description: area.description,
        tileType: area.tileType,
        x: area.x,
        y: area.y,
        width: area.width,
        height: area.height,
        color: area.color,
        tiles: area.tiles.map((tile) => [tile.x, tile.y]),
      },
    );
  }

  private async createLocatedAtRelationship(
    transaction: ManagedTransaction,
    placeId: PlaceId,
    areaId: string
  ): Promise<void> {
    await transaction.run(
      `
      MATCH (place:Place { id: $placeId })
      MATCH (area:Area { id: $areaId })
      MERGE (place)-[:LOCATED_AT]->(area)
      `,
      {
        placeId,
        areaId,
      },
    );
  }

  private async assertPlaceDoesNotExist(
    transaction: ManagedTransaction,
    placeId: PlaceId,
  ): Promise<void> {
    const result = await transaction.run(
      `
      OPTIONAL MATCH (existing:Place { id: $placeId })
      RETURN existing IS NOT NULL AS exists
      `,
      { placeId },
    );

    const exists = (result.records[0]?.get("exists") as boolean | undefined) ?? false;

    if (exists) {
      throw new Error(`Place with id "${placeId}" already exists.`);
    }
  }

  private async assertRoadDoesNotExist(
    transaction: ManagedTransaction,
    roadId: RoadId,
  ): Promise<void> {
    const result = await transaction.run(
      `
      OPTIONAL MATCH ()-[existing:ROAD { id: $roadId }]-()
      RETURN existing IS NOT NULL AS exists
      `,
      { roadId },
    );

    const exists = (result.records[0]?.get("exists") as boolean | undefined) ?? false;

    if (exists) {
      throw new Error(`Road with id "${roadId}" already exists.`);
    }
  }

  private async assertRoadEndpointsExist(
    transaction: ManagedTransaction,
    road: Road,
  ): Promise<void> {
    if (road.from === road.to) {
      throw new Error(`Road "${road.id}" must connect two distinct places.`);
    }

    const placeIds = Array.from(new Set<PlaceId>([road.from, road.to]));
    const result = await transaction.run(
      `
      MATCH (place:Place)
      WHERE place.id IN $placeIds
      RETURN collect(place.id) AS ids
      `,
      { placeIds },
    );

    const existingIds = (result.records[0]?.get("ids") as ReadonlyArray<PlaceId> | undefined) ?? [];
    const missing = placeIds.filter((id) => !existingIds.includes(id));

    if (missing.length > 0) {
      throw new Error(`Road "${road.id}" references missing places: [${missing.join(", ")}].`);
    }
  }

  private async loadPlaces(transaction: ManagedTransaction): Promise<Map<PlaceId, PlaceAggregate>> {
    const result = await transaction.run<{ place: Node }>(
      `
      MATCH (place:Place)
      RETURN place
      `,
    );

    const aggregates = new Map<PlaceId, PlaceAggregate>();

    for (const record of result.records) {
      const placeNode = record.get("place");
      const properties = placeNode.properties as PlaceNodeProperties;

      aggregates.set(properties.id, {
        base: {
          id: properties.id,
          name: properties.name,
          description: properties.description,
          type: properties.type,
          x: properties.x,
          y: properties.y,
        },
        roads: [],
        items: [],
      });
    }

    return aggregates;
  }

  private async attachRoads(
    transaction: ManagedTransaction,
    aggregates: Map<PlaceId, PlaceAggregate>,
  ): Promise<void> {
    const result = await transaction.run<{
      fromId: PlaceId;
      toId: PlaceId;
      road: Relationship;
    }>(
      `
      MATCH (from:Place)-[road:ROAD]->(to:Place)
      RETURN from.id AS fromId, to.id AS toId, road
      `,
    );

    for (const record of result.records) {
      const fromId = record.get("fromId");
      const toId = record.get("toId");
      const roadRelationship = record.get("road");
      const properties = roadRelationship.properties as RoadRelationshipProperties;
      const aggregate = aggregates.get(fromId);

      if (aggregate === undefined) {
        continue;
      }

      const road: Road = {
        id: properties.id,
        description: properties.description,
        from: fromId,
        to: toId,
      };

      if (!aggregate.roads.some((existing) => existing.id === road.id)) {
        aggregate.roads.push(road);
      }
    }
  }

  private async attachPlaceItems(
    transaction: ManagedTransaction,
    aggregates: Map<PlaceId, PlaceAggregate>,
  ): Promise<void> {
    const result = await transaction.run<{
      placeId: PlaceId;
      item: Node;
    }>(
      `
      MATCH (place:Place)-[:HAS_ITEM]->(item:Item)
      RETURN place.id AS placeId, item
      `,
    );

    for (const record of result.records) {
      const placeId = record.get("placeId");
      const aggregate = aggregates.get(placeId);

      if (aggregate === undefined) {
        continue;
      }

      const itemNode = record.get("item");
      const item = this.mapItemNode(itemNode);

      if (!aggregate.items.some((existing) => existing.id === item.id)) {
        aggregate.items.push(item);
      }
    }
  }

  private async loadCharacters(
    transaction: ManagedTransaction,
  ): Promise<Map<PlaceId, CharacterAggregate[]>> {
    const result = await transaction.run<{
      character: Node;
      placeId: PlaceId;
      inventoryItems: ReadonlyArray<Node | null>;
    }>(
      `
      MATCH (character:Character)-[:AT]->(place:Place)
      OPTIONAL MATCH (character)-[:OWNS]->(inventoryItem:Item)
      WITH character, place, collect(inventoryItem) AS inventoryItems
      RETURN character, place.id AS placeId, inventoryItems
      `,
    );

    const charactersByPlace = new Map<PlaceId, CharacterAggregate[]>();

    for (const record of result.records) {
      const placeId = record.get("placeId");
      const characterNode = record.get("character");
      const characterProperties = characterNode.properties as {
        readonly id: CharacterId;
        readonly name: string;
        readonly description: string;
        readonly class: Character["class"];
        readonly attributes: Character["attributes"];
        readonly hp: number;
        readonly experience: number;
        readonly gold: number;
        readonly level: number;
        readonly spells?: Character["spells"];
      };
      const inventoryNodes = record.get("inventoryItems");

      const inventory = (inventoryNodes ?? [])
        .filter((node): node is Node => node !== null)
        .map((node) => this.mapItemNode(node));

      const spells = (characterProperties.spells ?? []).map((spell) => ({
        id: spell.id,
        name: spell.name,
        level: spell.level,
        effects: spell.effects,
      }));

      const characterAggregate: CharacterAggregate = {
        id: characterProperties.id,
        name: characterProperties.name,
        description: characterProperties.description,
        class: characterProperties.class,
        attributes: { ...characterProperties.attributes },
        hp: characterProperties.hp,
        experience: characterProperties.experience,
        gold: characterProperties.gold,
        level: characterProperties.level,
        inventory,
        spells,
      };

      const list = charactersByPlace.get(placeId);

      if (list === undefined) {
        charactersByPlace.set(placeId, [characterAggregate]);
      } else {
        list.push(characterAggregate);
      }
    }

    return charactersByPlace;
  }

  private mapItemNode(node: Node): InventoryItem {
    const properties = node.properties as ItemNodeProperties;

    return {
      id: properties.id,
      name: properties.name,
      type: properties.type,
      effects:
        properties.effects === undefined ? undefined : { ...properties.effects },
    };
  }

  private parseTileRows(value: unknown, width: number, height: number): TileType[][] {
    if (!Array.isArray(value)) {
      return this.createDefaultTiles(width, height);
    }

    const rows = value.map((row) => this.parseTileRow(row, width));

    if (rows.length >= height) {
      return rows.slice(0, height);
    }

    const filler = this.createDefaultTiles(width, height - rows.length);
    return rows.concat(filler);
  }

  private parseTileRow(value: unknown, width: number): TileType[] {
    if (!Array.isArray(value)) {
      return this.createDefaultRow(width);
    }

    const row = value.map((entry) => this.toTileType(entry));

    if (row.length >= width) {
      return row.slice(0, width);
    }

    return row.concat(this.createDefaultRow(width - row.length));
  }

  private toTileType(candidate: unknown): TileType {
    return candidate === "water" ? "water" : "ground";
  }

  private createDefaultTiles(width: number, height: number): TileType[][] {
    return Array.from({ length: height }, () => this.createDefaultRow(width));
  }

  private createDefaultRow(width: number): TileType[] {
    return Array.from({ length: width }, () => "ground" as TileType);
  }

  private async loadAreas(transaction: ManagedTransaction): Promise<MapArea[]> {
    const result = await transaction.run<{ area: Node }>(
      `
      MATCH (area:Area)
      RETURN area
      `,
    );

    const areas: MapArea[] = [];

    for (const record of result.records) {
      const areaNode = record.get("area");
      const properties = areaNode.properties as {
        readonly id: string;
        readonly name: string;
        readonly description: string;
        readonly tileType: AreaTileType;
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
        readonly color: string;
        readonly tiles: ReadonlyArray<[number, number]>;
      };

      const tiles = (properties.tiles ?? []).map(([x, y]) => ({ x, y }));

      areas.push({
        area: properties.name,
        description: properties.description,
        tileType: properties.tileType,
        x: properties.x,
        y: properties.y,
        width: properties.width,
        height: properties.height,
        tiles,
        color: properties.color,
      });
    }

    return areas;
  }
}

