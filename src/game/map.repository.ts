import { Graph } from "graphology";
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
import { GraphStore } from "@utils/graph-store";

// Types matching the node attributes in Graphology
interface PlaceAttributes {
  nodeType: "Place";
  id: PlaceId;
  name: string;
  description: string;
  type: PlaceType;
  x: number;
  y: number;
}

interface RoadAttributes {
  edgeType: "ROAD";
  id: RoadId;
  description: string;
}

interface AreaAttributes {
  nodeType: "Area";
  id: string;
  name: string;
  description: string;
  tileType: AreaTileType;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  tiles: [number, number][]; // JSON serializable
}

interface MapAttributes {
  nodeType: "Map";
  id: string;
  width: number;
  height: number;
  tiles: TileType[][];
}

interface ItemAttributes extends InventoryItem {
  nodeType: "Item";
  effects?: Record<string, number>;
}

interface CharacterAttributes extends Omit<Character, "place" | "inventory" | "spells"> {
  nodeType: "Character";
  spells: Character["spells"];
}

export class MapRepository {
  private readonly store: GraphStore;

  public constructor(store: GraphStore) {
    this.store = store;
  }

  private get graph(): Graph {
    return this.store.getGraph();
  }

  public async saveTileGrid(tiles: TileGrid): Promise<void> {
    const mapId = "Map";
    if (this.graph.hasNode(mapId)) {
      this.graph.dropNode(mapId);
    }
    
    this.graph.addNode(mapId, {
      nodeType: "Map",
      id: mapId,
      width: tiles.width,
      height: tiles.height,
      tiles: tiles.tiles,
    });
    
    await this.store.save();
  }

  public async getMap(): Promise<GameMap> {
    const mapId = "Map";
    
    // Load Map Node
    let width = 20;
    let height = 10;
    let tiles: TileType[][] = this.createDefaultTiles(width, height);

    if (this.graph.hasNode(mapId)) {
      const attrs = this.graph.getNodeAttributes(mapId) as MapAttributes;
      width = attrs.width;
      height = attrs.height;
      tiles = attrs.tiles;
    }

    const tileGrid: TileGrid = {
      width,
      height,
      tiles: tiles.map((row) => row.slice()),
    };

    // Load Places and connected entities
    const places: Place[] = [];
    
    this.graph.forEachNode((nodeId, attrs) => {
      if (attrs.nodeType === "Place") {
        const placeAttrs = attrs as PlaceAttributes;
        const placeId = placeAttrs.id;
        
        // Get Roads
        const roads: Road[] = [];
        this.graph.forEachOutboundEdge(placeId, (edgeId, edgeAttrs, _source, targetId) => {
          if (edgeAttrs.edgeType === "ROAD") {
            // Note: In the graph, we might represent a road as one directed edge or two?
            // The original Neo4j implementation used directed edges but checked for roads where from=place OR to=place.
            // Let's assume we store roads as directed edges from 'from' to 'to'.
            // Wait, we need to find ALL roads connected to this place.
            // In Graphology, we can iterate all edges connected to the node.
          }
        });
        
        // Actually, it's better to just construct the Place object fully by querying connections.
      }
    });

    // To match the structure of loadPlaces + attachRoads + attachItems + loadCharacters
    // It's easier to iterate places first.

    const placeAggregates = new Map<PlaceId, Place>();
    
    this.graph.forEachNode((nodeId, attrs) => {
      if (attrs.nodeType === "Place") {
        const p = attrs as PlaceAttributes;
        const place: Place = {
          id: p.id,
          x: p.x,
          y: p.y,
          type: p.type,
          name: p.name,
          description: p.description,
          roads: [],
          characters: [],
          items: [],
        };
        placeAggregates.set(p.id, place);
        places.push(place);
      }
    });

    // Attach Roads
    // We iterate all edges of type ROAD
    this.graph.forEachEdge((edgeId, attrs, source, target) => {
      if (attrs.edgeType === "ROAD") {
        const roadAttrs = attrs as RoadAttributes;
        const road: Road = {
          id: roadAttrs.id,
          description: roadAttrs.description,
          from: source as PlaceId,
          to: target as PlaceId,
        };
        
        const fromPlace = placeAggregates.get(source as PlaceId);
        const toPlace = placeAggregates.get(target as PlaceId);
        
        if (fromPlace) fromPlace.roads.push(road);
        // If road is bidirectional in our model but stored as directed edge, we might need to add it to 'to' place as well?
        // In MapCreator, road has 'from' and 'to'. 
        // In Neo4j repository:
        // MATCH (from:Place)-[road:ROAD]->(to:Place)
        // RETURN from.id AS fromId, to.id AS toId, road
        // Then it adds the road to `aggregates.get(fromId)`.
        // It does NOT add it to `toId`? 
        // Checking Neo4jRepo: `const aggregate = aggregates.get(fromId);` ... `aggregate.roads.push(road);`
        // It seems it only adds to the 'from' place's road list in the repo implementation?
        // Let's check usage. `place.roads` usually contains roads starting from there.
        // But `MapCreator.traverseFromPlace` filters: `road.from === placeId || road.to === placeId`.
        // So the repo logic might be incomplete if it only adds to 'from'.
        // However, the previous implementation:
        // `aggregate.roads.push(road)` was inside a loop over `from`...
        // Wait, `attachRoads` iterates ALL roads.
        // And it attaches the road to the `from` place.
        // Does it attach to the `to` place?
        // The loop: `const aggregate = aggregates.get(fromId); if (aggregate) ...`
        // It seems it ONLY attached to `fromId`.
        // This implies `place.roads` only contains outgoing roads?
        // If so, I'll replicate that.
        
        if (fromPlace) {
           if (!fromPlace.roads.some(r => r.id === road.id)) {
             fromPlace.roads.push(road);
           }
        }
      }
    });

    // Attach Items
    this.graph.forEachEdge((edgeId, attrs, source, target) => {
      if (attrs.edgeType === "HAS_ITEM") {
        const place = placeAggregates.get(source as PlaceId);
        if (place) {
          const itemAttrs = this.graph.getNodeAttributes(target) as ItemAttributes;
          const item: InventoryItem = {
            id: itemAttrs.id,
            name: itemAttrs.name,
            type: itemAttrs.type,
            effects: itemAttrs.effects,
          };
          place.items.push(item);
        }
      }
    });

    // Attach Characters
    this.graph.forEachEdge((edgeId, attrs, source, target) => {
      if (attrs.edgeType === "AT") {
        // source is Character, target is Place
        const characterId = source as CharacterId;
        const placeId = target as PlaceId;
        const place = placeAggregates.get(placeId);
        
        if (place) {
          const charAttrs = this.graph.getNodeAttributes(characterId) as CharacterAttributes;
          
          // Get Inventory for Character
          const inventory: InventoryItem[] = [];
          this.graph.forEachOutboundEdge(characterId, (eId, eAttrs, _src, itemNodeId) => {
             if (eAttrs.edgeType === "OWNS") {
               const itemAttrs = this.graph.getNodeAttributes(itemNodeId) as ItemAttributes;
               inventory.push({
                 id: itemAttrs.id,
                 name: itemAttrs.name,
                 type: itemAttrs.type,
                 effects: itemAttrs.effects,
               });
             }
          });

          const character: Character = {
            id: charAttrs.id,
            name: charAttrs.name,
            description: charAttrs.description,
            place,
            class: charAttrs.class,
            attributes: charAttrs.attributes,
            hp: charAttrs.hp,
            experience: charAttrs.experience,
            gold: charAttrs.gold,
            level: charAttrs.level,
            inventory,
            spells: charAttrs.spells || [],
          };
          
          place.characters.push(character);
        }
      }
    });

    // Load Areas
    const areas: MapArea[] = [];
    this.graph.forEachNode((nodeId, attrs) => {
      if (attrs.nodeType === "Area") {
        const a = attrs as AreaAttributes;
        areas.push({
          area: a.name, // 'name' stored as 'area' property in interface but 'name' in neo4j prop
          description: a.description,
          tileType: a.tileType,
          x: a.x,
          y: a.y,
          width: a.width,
          height: a.height,
          color: a.color,
          tiles: a.tiles.map(([x, y]) => ({ x, y })),
        });
      }
    });

    return {
      tiles: tileGrid,
      places,
      roads: Array.from(placeAggregates.values()).flatMap(p => p.roads),
      areas,
    };
  }

  public async loadGeneratedMap(): Promise<GameMap | undefined> {
    // If map node exists, return map.
    if (this.graph.hasNode("Map")) {
      return this.getMap();
    }
    return undefined;
  }

  public async saveGeneratedMap(map: GameMap): Promise<void> {
    await this.saveTileGrid(map.tiles);

    // Save Places
    for (const place of map.places) {
      if (this.graph.hasNode(place.id)) {
         // Check if it matches exactly or just update it?
         // Implementation said "assertPlaceDoesNotExist".
         // But here we are saving a generated map, potentially overwriting?
         // "saveGeneratedMap" usually happens once.
         // Neo4j used MERGE for Map but create for places.
         // I will assume we can overwrite or skip if exists. 
         // But assertPlaceDoesNotExist implies it shouldn't exist.
         // I'll throw if exists to match behavior.
         throw new Error(`Place with id "${place.id}" already exists.`);
      }
      this.createPlaceNode(place);
    }

    // Save Roads
    for (const road of map.roads) {
       // Check endpoints
       if (!this.graph.hasNode(road.from) || !this.graph.hasNode(road.to)) {
          throw new Error(`Road "${road.id}" references missing places.`);
       }
       // Check existence
       // Roads edges are identified by some ID? Graphology edges have IDs.
       // We can use road.id as edge key.
       if (this.graph.hasEdge(road.id)) {
          throw new Error(`Road with id "${road.id}" already exists.`);
       }
       
       this.graph.addEdgeWithKey(road.id, road.from, road.to, {
         edgeType: "ROAD",
         id: road.id,
         description: road.description
       });
    }

    // Save Areas
    for (const area of map.areas) {
       const areaId = area.area; // Using name as ID? In Neo4j repo: `areaId: area.area`.
       if (!this.graph.hasNode(areaId)) {
         this.graph.addNode(areaId, {
           nodeType: "Area",
           id: areaId,
           name: area.area,
           description: area.description,
           tileType: area.tileType,
           x: area.x,
           y: area.y,
           width: area.width,
           height: area.height,
           color: area.color,
           tiles: area.tiles.map(t => [t.x, t.y]),
         });
       }
    }

    // LOCATED_AT
    for (const place of map.places) {
       const placeArea = map.areas.find((area) => {
          return area.tiles.some((tile) => tile.x === place.x && tile.y === place.y);
       });
       if (placeArea) {
          const areaId = placeArea.area;
          // Check if edge exists? Neo4j uses MERGE.
          // We can create a unique key for the edge or just add it.
          // Let's generate a key.
          const edgeKey = `LOCATED_AT_${place.id}_${areaId}`;
          if (!this.graph.hasEdge(edgeKey)) {
             this.graph.addEdgeWithKey(edgeKey, place.id, areaId, { edgeType: "LOCATED_AT" });
          }
       }
    }
    
    await this.store.save();
  }

  public async addPlace(placeDTO: CreatePlaceDTO): Promise<Place> {
    const place = createPlace(placeDTO);
    if (this.graph.hasNode(place.id)) {
      throw new Error(`Place with id "${place.id}" already exists.`);
    }
    
    this.createPlaceNode(place);
    await this.store.save();
    
    return place;
  }

  public async addRoad(roadDTO: CreateRoadDTO): Promise<Road> {
    const road = createRoad(roadDTO);
    
    if (road.from === road.to) throw new Error(`Road "${road.id}" must connect two distinct places.`);
    if (!this.graph.hasNode(road.from) || !this.graph.hasNode(road.to)) throw new Error(`Road "${road.id}" references missing places.`);
    if (this.graph.hasEdge(road.id)) throw new Error(`Road with id "${road.id}" already exists.`);

    this.graph.addEdgeWithKey(road.id, road.from, road.to, {
      edgeType: "ROAD",
      id: road.id,
      description: road.description
    });
    
    await this.store.save();
    
    return road;
  }

  // Helper to create place node
  private createPlaceNode(place: Place) {
    this.graph.addNode(place.id, {
      nodeType: "Place",
      id: place.id,
      name: place.name,
      description: place.description,
      type: place.type,
      x: place.x,
      y: place.y,
    });
  }

  // Helper for default tiles
  private createDefaultTiles(width: number, height: number): TileType[][] {
    return Array.from({ length: height }, () => Array.from({ length: width }, () => "ground" as TileType));
  }

  // Helper to run writes/reads is no longer needed as we interact with store directly.
  // We can add methods to access the store directly if needed.
  public async runWrite<Result>(work: (graph: Graph) => Promise<Result>): Promise<Result> {
     const result = await work(this.graph);
     await this.store.save();
     return result;
  }
}
