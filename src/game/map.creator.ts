import {
  MapGenerationConfig,
  type Coordinate,
  type GameMap,
  type MapArea,
  type TileGrid,
  type TileType,
} from "@core/map";
import type { Place, PlaceId, PlaceType, Road, RoadId } from "@core/place";
import { mastra } from "../mastra/index";

const MIN_WAYPOINTS_PER_ROAD = 3;
const MIN_MAJOR_PLACE_DISTANCE = MIN_WAYPOINTS_PER_ROAD + 1;
const WAYPOINT_EPSILON_RADIUS = 2; // Radius to search for existing waypoints to reuse

interface RoadSegment {
  readonly road: Road;
  readonly from: Coordinate;
  readonly to: Coordinate;
}

interface SpanningEdge {
  readonly from: PlaceId;
  readonly to: PlaceId;
  readonly path: Coordinate[];
}

interface QueueEntry {
  readonly coordinate: Coordinate;
  readonly key: string;
}

interface WaypointCreationContext {
  readonly config: MapGenerationConfig;
  readonly tiles: TileType[][];
  readonly places: Place[];
  readonly placesById: Map<PlaceId, Place>;
  readonly coordinatesByPlace: Map<PlaceId, Coordinate>;
  readonly roads: Road[];
  readonly nextPlaceId: (label: string) => PlaceId;
  readonly nextRoadId: () => RoadId;
  readonly addPlace: (place: Place) => void;
  readonly coordinateKey: (coordinate: Coordinate) => string;
  readonly occupied: Set<string>;
}

export class MapCreator {
  private readonly map: GameMap;

  /**
   * Generate descriptions for all places in the map
   */
  public async generatePlaceDescriptions(): Promise<void> {
    console.log("\n=== Starting Place Description Generation ===");
    
    try {
      // Import the workflow dynamically
      const { placeDescriptionWorkflow } = await import("../mastra/workflows/place-description-workflow");
      
      const run = await placeDescriptionWorkflow.createRunAsync();
      const result = await run.start({
        inputData: {
          map: this.map,
        },
      });
      
      if (result.status === "success") {
        const output = result.result as {
          updatedPlaces: Array<{
            id: string;
            name: string;
            description: string;
            imagePath?: string;
          }>;
        };
        
        console.log(`\n✓ Generated descriptions for ${output.updatedPlaces.length} places`);
        
        // Update the map with new names and descriptions
        for (const updated of output.updatedPlaces) {
          const place = this.map.places.find((p) => p.id === updated.id);
          if (place) {
            (place as { name: string }).name = updated.name;
            (place as { description: string }).description = updated.description;
          }
        }
      } else {
        console.error("Place description workflow failed:", result.status);
      }
    } catch (error) {
      console.error("Error generating place descriptions:", error);
    }
  }

  /**
   * Recursively traverse the graph and print all routes
   */
  public traverseGraphRecursively(): void {
    console.log("\n=== Graph Traversal ===");
    const visited = new Set<PlaceId>();
    const path: string[] = [];
    
    // Start from the outpost (first place)
    const startPlace = this.map.places[0];
    if (startPlace) {
      this.traverseFromPlace(startPlace.id, visited, path, 0);
    }
    
    console.log("\n=== Traversal Complete ===");
    console.log(`Total places visited: ${visited.size}/${this.map.places.length}`);
  }
  
  /**
   * Recursive DFS traversal from a given place
   */
  private traverseFromPlace(
    placeId: PlaceId,
    visited: Set<PlaceId>,
    path: string[],
    depth: number
  ): void {
    // Avoid revisiting
    if (visited.has(placeId)) {
      return;
    }
    
    visited.add(placeId);
    
    const place = this.map.places.find((p) => p.id === placeId);
    if (!place) {
      return;
    }
    
    // Format place info
    const indent = "  ".repeat(depth);
    const typeLabel = place.type === "somewhere" 
      ? "Waypoint" 
      : place.type.charAt(0).toUpperCase() + place.type.slice(1);
    const placeInfo = `[${place.x},${place.y}]: ${typeLabel} ${place.name}`;
    
    console.log(`${indent}${placeInfo}`);
    path.push(placeInfo);
    
    // Get all roads connected to this place
    const connectedRoads = this.map.roads.filter(
      (road) => road.from === placeId || road.to === placeId
    );
    
    // Traverse to connected places
    for (const road of connectedRoads) {
      const nextPlaceId = road.from === placeId ? road.to : road.from;
      const nextPlace = this.map.places.find((p) => p.id === nextPlaceId);
      
      if (nextPlace && !visited.has(nextPlaceId)) {
        console.log(`${indent}  -> via road ${road.id}`);
        this.traverseFromPlace(nextPlaceId, visited, path, depth + 1);
      }
    }
    
    path.pop();
  }

  private constructor(
    config: MapGenerationConfig,
    tiles: TileType[][],
    areas: ReadonlyArray<MapArea> = []
  ) {
    const occupied = new Set<string>();
    const generatedPlaces: Place[] = [];
    const generatedRoads: Road[] = [];
    const coordinatesByPlace = new Map<PlaceId, Coordinate>();
    const placesById = new Map<PlaceId, Place>();

    let placeSequence = 0;
    let roadSequence = 0;

    const nextPlaceId = (label: string): PlaceId => {
      const id = `place-${label}-${placeSequence}`;
      placeSequence += 1;
      return id as PlaceId;
    };

    const nextRoadId = (): RoadId => {
      const id = `road-${roadSequence}`;
      roadSequence += 1;
      return id as RoadId;
    };

    const coordinateKey = (coordinate: Coordinate): string => {
      return `${coordinate.x}:${coordinate.y}`;
    };

    const addPlace = (place: Place): void => {
      generatedPlaces.push(place);
      coordinatesByPlace.set(place.id, { x: place.x, y: place.y });
      placesById.set(place.id, place);
      occupied.add(coordinateKey({ x: place.x, y: place.y }));
    };

    // Ensure outpost location (0,0) is always on ground
    if (tiles[0]?.[0] === "water") {
      tiles[0][0] = "ground";
    }

    const outpost: Place = {
      id: nextPlaceId("outpost"),
      x: 0,
      y: 0,
      type: "outpost",
      name: "Frontier Outpost",
      description: "The first outpost established at the origin (0,0).",
      roads: [],
      characters: [],
      items: [],
    };

    addPlace(outpost);

    // Track castles and cities separately for distance checking
    const castlesAndCities: Coordinate[] = [];
    const minDistance = MIN_MAJOR_PLACE_DISTANCE; // Minimum distance in tiles between castles/cities

    for (let index = 0; index < config.castles; index += 1) {
      const coordinate = MapCreator.pickRandomCoordinateWithMinDistance(
        config,
        occupied,
        castlesAndCities,
        minDistance,
        tiles
      );
      const castle: Place = {
        id: nextPlaceId("castle"),
        x: coordinate.x,
        y: coordinate.y,
        type: "castle",
        name: `Castle ${index + 1}`,
        description: `Castle established at (${coordinate.x}, ${coordinate.y}).`,
        roads: [],
        characters: [],
        items: [],
      };

      addPlace(castle);
      castlesAndCities.push({ x: coordinate.x, y: coordinate.y });
    }

    for (let index = 0; index < config.cities; index += 1) {
      const coordinate = MapCreator.pickRandomCoordinateWithMinDistance(
        config,
        occupied,
        castlesAndCities,
        minDistance,
        tiles
      );
      const city: Place = {
        id: nextPlaceId("city"),
        x: coordinate.x,
        y: coordinate.y,
        type: "city",
        name: `City ${index + 1}`,
        description: `Bustling city located at (${coordinate.x}, ${coordinate.y}).`,
        roads: [],
        characters: [],
        items: [],
      };

      addPlace(city);
      castlesAndCities.push({ x: coordinate.x, y: coordinate.y });
    }

    const waterTiles = MapCreator.computeForbiddenTiles(
      config,
      tiles,
      Array.from(coordinatesByPlace.values()),
      { x: outpost.x, y: outpost.y },
      occupied
    );

    for (const coordinate of waterTiles) {
      tiles[coordinate.y][coordinate.x] = "water";
    }

    // Use the new simplified waypoint creation algorithm
    const waypointContext: WaypointCreationContext = {
      config,
      tiles,
      places: generatedPlaces,
      placesById,
      coordinatesByPlace,
      roads: generatedRoads,
      nextPlaceId,
      nextRoadId,
      addPlace,
      coordinateKey,
      occupied,
    };

    MapCreator.createWaypointsAndRoads(waypointContext);
    
    // Detect road intersections and create waypoints at crossings
    MapCreator.detectAndFixIntersections(waypointContext);
    
    // Ensure no road segment is too long by adding waypoints
    MapCreator.ensureMaximumRoadSegmentLength(waypointContext, 2);

    const tilesSnapshot = MapCreator.createTileGridSnapshot(config, tiles);

    this.map = {
      tiles: tilesSnapshot,
      places: generatedPlaces,
      roads: generatedRoads,
      areas,
    };
  }

  public getMap(): GameMap {
    return this.map;
  }

  /**
   * Creates a new MapCreator instance with AI-enhanced tile generation
   */
  public static async create(config: MapGenerationConfig): Promise<MapCreator> {
    console.log("DEBUG - Map generation config:", JSON.stringify(config, null, 2));
    
    const tiles = await MapCreator.createTilesWithAgent(config);
    
    // Print tiles as symbols for debug
    const tilesAsSymbols = tiles
      .map((row) => row.map((tile) => (tile === "water" ? "W" : "G")).join(""))
      .join("\n");
    console.log("DEBUG - Generated tiles:\n" + tilesAsSymbols);
    
    // Generate areas from the tiles before creating the map
    // We need to create a temporary tile grid snapshot for area generation
    const tempTileGrid = MapCreator.createTileGridSnapshot(config, tiles);
    const areas = await MapCreator.generateAreasFromTiles(
      config,
      tiles,
      tempTileGrid
    );
    
    const creator = new MapCreator(config, tiles, areas);
    
    // Traverse the graph recursively to check all routes
    creator.traverseGraphRecursively();
    
    // Generate descriptions for places
    await creator.generatePlaceDescriptions();
    
    return creator;
  }

  /**
   * Creates a new MapCreator instance with basic tile generation (synchronous, no AI)
   * Note: Areas are not generated for sync creation (would require async workflow)
   */
  public static createSync(config: MapGenerationConfig): MapCreator {
    const tiles = MapCreator.createTiles(config);
    return new MapCreator(config, tiles, []);
  }

  private static createTiles(config: MapGenerationConfig): TileType[][] {
    return Array.from({ length: config.height }, () =>
      Array.from({ length: config.width }, () => "ground" as TileType)
    );
  }

  /**
   * Creates tiles using the game designer agent workflow for AI-enhanced map generation.
   * Uses the validated workflow that includes visual quality assessment and automatic retries.
   */
  private static async createTilesWithAgent(
    config: MapGenerationConfig
  ): Promise<TileType[][]> {
    try {
      // Use the basic workflow (validated workflow has issues with Mastra's chaining)
      const workflow = mastra.getWorkflow("mapTileImprovementWorkflow");
      
      if (workflow === undefined) {
        throw new Error("No map tile generation workflow found");
      }

      // Execute the workflow with width and height
      const run = await workflow.createRunAsync();
      const result = await run.start({
        inputData: {
          width: config.width,
          height: config.height,
        },
      });

      if (result.status === "failed") {
        throw new Error(result.error?.message ?? "Workflow execution failed");
      }

      if (result.status === "suspended") {
        throw new Error("Workflow execution was suspended unexpectedly");
      }

      const generatedTiles = result.result?.tiles;

      if (generatedTiles !== undefined) {
        console.log("Game designer generated tiles successfully");
      }

      if (generatedTiles === undefined) {
        throw new Error("Workflow did not return generated tiles");
      }

      // Validate dimensions
      const normalizedTiles: TileType[][] = Array.from(
        { length: config.height },
        (_, rowIndex) => {
          const sourceRow =
            Array.isArray(generatedTiles[rowIndex]) && generatedTiles[rowIndex] !== undefined
              ? (generatedTiles[rowIndex] as ReadonlyArray<unknown>)
              : [];

          const row: TileType[] = [];

          for (let columnIndex = 0; columnIndex < config.width; columnIndex += 1) {
            const candidate = sourceRow[columnIndex];

            if (candidate === "ground" || candidate === "water") {
              row.push(candidate);
            } else {
              row.push("ground" as TileType);
            }
          }

          return row;
        }
      );

      const hasRowCountMismatch = generatedTiles.length !== config.height;
      const invalidRowIndex = generatedTiles.findIndex(
        (row) => !Array.isArray(row) || row.length !== config.width
      );

      if (hasRowCountMismatch || invalidRowIndex !== -1) {
        const detail =
          invalidRowIndex === -1
            ? `Row count mismatch: received ${generatedTiles.length}`
            : `Row ${invalidRowIndex} length ${Array.isArray(generatedTiles[invalidRowIndex]) ? (generatedTiles[invalidRowIndex] as unknown[]).length : "undefined"}`;

        console.warn(
          `Adjusting generated tiles to match expected dimensions ${config.width}x${config.height}. ${detail}.`
        );
      }

      // Validation checkpoint passed
      console.log(
        `Successfully validated generated tiles: ${config.width}x${config.height}`
      );
      return normalizedTiles;
    } catch (error) {
      console.error(
        `Error in map tile generation workflow: ${error instanceof Error ? error.message : String(error)}`
      );
      if (error instanceof Error) {
        throw error;
      }

      throw new Error(String(error));
    }
  }

  private static coordinateKey(coordinate: Coordinate): string {
    return `${coordinate.x}:${coordinate.y}`;
  }

  private static pickRandomCoordinate(
    config: MapGenerationConfig,
    occupied: Set<string>,
    tiles?: TileType[][]
  ): Coordinate {
    const attemptsCap = config.width * config.height * 4;

    for (let attempt = 0; attempt < attemptsCap; attempt += 1) {
      const x = Math.floor(Math.random() * config.width);
      const y = Math.floor(Math.random() * config.height);
      const key = MapCreator.coordinateKey({ x, y });

      // Skip if coordinate is occupied
      if (occupied.has(key)) {
        continue;
      }

      // Skip if coordinate is on water (when tiles are provided)
      if (tiles !== undefined && tiles[y]?.[x] === "water") {
        continue;
      }

      return { x, y };
    }

    throw new Error("Unable to place structure without coordinate collisions.");
  }

  private static pickRandomCoordinateWithMinDistance(
    config: MapGenerationConfig,
    occupied: Set<string>,
    existingPlaces: ReadonlyArray<Coordinate>,
    minDistance: number,
    tiles?: TileType[][]
  ): Coordinate {
    if (existingPlaces.length === 0) {
      return MapCreator.pickRandomCoordinate(config, occupied, tiles);
    }

    const attemptsCap = config.width * config.height * 4;
    let bestCandidate: Coordinate | undefined;
    let bestDistance = -1;

    for (let attempt = 0; attempt < attemptsCap; attempt += 1) {
      const x = Math.floor(Math.random() * config.width);
      const y = Math.floor(Math.random() * config.height);
      const candidate = { x, y } as const;
      const key = MapCreator.coordinateKey(candidate);

      // Skip if coordinate is occupied
      if (occupied.has(key)) {
        continue;
      }

      // Skip if coordinate is on water (when tiles are provided)
      if (tiles !== undefined && tiles[y]?.[x] === "water") {
        continue;
      }

      const distanceToNearest = existingPlaces.reduce<number>((min, place) => {
        const distance = MapCreator.manhattanDistance(candidate, place);
        return distance < min ? distance : min;
      }, Number.POSITIVE_INFINITY);

      if (distanceToNearest >= minDistance) {
        return candidate;
      }

      if (distanceToNearest > bestDistance) {
        bestDistance = distanceToNearest;
        bestCandidate = candidate;
      }
    }

    if (bestCandidate !== undefined) {
      return bestCandidate;
    }

    return MapCreator.pickRandomCoordinate(config, occupied, tiles);
  }

  private static computeForbiddenTiles(
    config: MapGenerationConfig,
    tiles: TileType[][],
    coordinates: ReadonlyArray<Coordinate>,
    origin: Coordinate,
    occupied: Set<string>
  ): Coordinate[] {
    const targetWaterTiles = Math.floor(
      config.width * config.height * config.forbiddenTileRatio
    );
    const candidates: Coordinate[] = [];

    for (let y = 0; y < config.height; y += 1) {
      for (let x = 0; x < config.width; x += 1) {
        const coordinate = { x, y };
        const key = MapCreator.coordinateKey(coordinate);

        if (occupied.has(key)) {
          continue;
        }

        const minimumDistance = Math.min(
          ...coordinates.map((location) =>
            MapCreator.manhattanDistance(location, coordinate)
          )
        );

        if (minimumDistance >= 2) {
          candidates.push(coordinate);
        }
      }
    }

    MapCreator.shuffleCoordinates(candidates);

    const waterTiles: Coordinate[] = [];

    for (const candidate of candidates) {
      if (waterTiles.length >= targetWaterTiles) {
        break;
      }

      tiles[candidate.y][candidate.x] = "water";

      if (MapCreator.arePlacesReachable(config, tiles, coordinates, origin)) {
        waterTiles.push(candidate);
        occupied.add(MapCreator.coordinateKey(candidate));
      } else {
        tiles[candidate.y][candidate.x] = "ground";
      }
    }

    return waterTiles;
  }

  private static shuffleCoordinates(coordinates: Coordinate[]): void {
    for (let index = coordinates.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      const temp = coordinates[index];
      coordinates[index] = coordinates[swapIndex];
      coordinates[swapIndex] = temp;
    }
  }

  private static arePlacesReachable(
    config: MapGenerationConfig,
    tiles: TileType[][],
    coordinates: ReadonlyArray<Coordinate>,
    origin: Coordinate
  ): boolean {
    const visited = new Set<string>();
    const queue: Coordinate[] = [];

    if (tiles[origin.y][origin.x] === "water") {
      return false;
    }

    queue.push(origin);
    visited.add(MapCreator.coordinateKey(origin));
    let queueIndex = 0;

    while (queueIndex < queue.length) {
      const current = queue[queueIndex];
      queueIndex += 1;

      for (const neighbor of MapCreator.getNeighbors(config, current, tiles)) {
        const key = MapCreator.coordinateKey(neighbor);

        if (!visited.has(key)) {
          visited.add(key);
          queue.push(neighbor);
        }
      }
    }

    return coordinates.every((coordinate) =>
      visited.has(MapCreator.coordinateKey(coordinate))
    );
  }

  private static getNeighbors(
    config: MapGenerationConfig,
    coordinate: Coordinate,
    tiles: TileType[][]
  ): Coordinate[] {
    const potential: Coordinate[] = [
      { x: coordinate.x + 1, y: coordinate.y },
      { x: coordinate.x - 1, y: coordinate.y },
      { x: coordinate.x, y: coordinate.y + 1 },
      { x: coordinate.x, y: coordinate.y - 1 },
    ];

    return potential.filter((candidate) =>
      MapCreator.isTraversable(config, candidate, tiles)
    );
  }

  private static isTraversable(
    config: MapGenerationConfig,
    candidate: Coordinate,
    tiles: TileType[][]
  ): boolean {
    return (
      candidate.x >= 0 &&
      candidate.x < config.width &&
      candidate.y >= 0 &&
      candidate.y < config.height &&
      tiles[candidate.y][candidate.x] === "ground"
    );
  }

  private static buildSpanningTree(
    places: ReadonlyArray<Place>,
    coordinatesByPlace: ReadonlyMap<PlaceId, Coordinate>,
    tiles: TileType[][],
    config: MapGenerationConfig
  ): SpanningEdge[] {
    const result: SpanningEdge[] = [];

    if (places.length === 0) {
      return result;
    }

    const visited = new Set<PlaceId>();
    const remaining = new Set<PlaceId>();

    for (const place of places) {
      remaining.add(place.id);
    }

    const [firstPlace] = places;

    visited.add(firstPlace.id);
    remaining.delete(firstPlace.id);

    while (remaining.size > 0) {
      let bestEdge: SpanningEdge | undefined;
      let bestDistance = Number.POSITIVE_INFINITY;

      for (const fromId of visited) {
        const fromCoordinate = coordinatesByPlace.get(fromId);

        if (fromCoordinate === undefined) {
          continue;
        }

        for (const toId of remaining) {
          const toCoordinate = coordinatesByPlace.get(toId);

          if (toCoordinate === undefined) {
            continue;
          }

          const path = MapCreator.findShortestPath(
            config,
            fromCoordinate,
            toCoordinate,
            tiles
          );

          if (path === undefined) {
            continue;
          }

          const distance = path.length - 1;

          if (distance < bestDistance) {
            bestDistance = distance;
            bestEdge = {
              from: fromId,
              to: toId,
              path,
            };
          }
        }
      }

      if (bestEdge === undefined) {
        throw new Error(
          "Unable to connect the generated map: no viable path between structures."
        );
      }

      visited.add(bestEdge.to);
      remaining.delete(bestEdge.to);
      result.push(bestEdge);
    }

    return result;
  }

  private static findShortestPath(
    config: MapGenerationConfig,
    start: Coordinate,
    target: Coordinate,
    tiles: TileType[][]
  ): Coordinate[] | undefined {
    const startKey = MapCreator.coordinateKey(start);
    const targetKey = MapCreator.coordinateKey(target);

    const visited = new Set<string>([startKey]);
    const predecessors = new Map<string, string>();
    const queue: QueueEntry[] = [{ coordinate: start, key: startKey }];
    let queueIndex = 0;

    while (queueIndex < queue.length) {
      const currentEntry = queue[queueIndex];
      queueIndex += 1;

      if (currentEntry.key === targetKey) {
        return MapCreator.reconstructPath(
          predecessors,
          currentEntry.coordinate,
          start
        );
      }

      for (const neighbor of MapCreator.getNeighbors(
        config,
        currentEntry.coordinate,
        tiles
      )) {
        const neighborKey = MapCreator.coordinateKey(neighbor);

        if (visited.has(neighborKey)) {
          continue;
        }

        visited.add(neighborKey);
        predecessors.set(neighborKey, currentEntry.key);
        queue.push({ coordinate: neighbor, key: neighborKey });
      }
    }

    return undefined;
  }

  private static reconstructPath(
    predecessors: Map<string, string>,
    target: Coordinate,
    start: Coordinate
  ): Coordinate[] {
    const path: Coordinate[] = [target];
    let currentKey = MapCreator.coordinateKey(target);
    const startKey = MapCreator.coordinateKey(start);

    while (currentKey !== startKey) {
      const predecessorKey = predecessors.get(currentKey);

      if (predecessorKey === undefined) {
        break;
      }

      const [xRaw, yRaw] = predecessorKey.split(":");
      const x = Number.parseInt(xRaw, 10);
      const y = Number.parseInt(yRaw, 10);
      path.push({ x, y });
      currentKey = predecessorKey;
    }

    path.reverse();
    return path;
  }

  private static selectIntermediateCoordinates(
    path: Coordinate[],
    _config: MapGenerationConfig
  ): Coordinate[] {
    if (path.length <= 2) {
      return [];
    }

    return path.slice(1, path.length - 1);
  }

  private static createRoadDescription(from: Place, to: Place): string {
    const distance = MapCreator.manhattanDistance(
      { x: from.x, y: from.y },
      { x: to.x, y: to.y }
    );

    return `Road segment linking ${from.name} to ${to.name} across ${distance} tiles.`;
  }

  private static createTileGridSnapshot(
    config: MapGenerationConfig,
    tiles: TileType[][]
  ): TileGrid {
    return {
      width: config.width,
      height: config.height,
      tiles: tiles.map((row) => row.slice()),
    };
  }


  /**
   * Generates named areas from tiles using the area naming workflow
   */
  private static async generateAreasFromTiles(
    config: MapGenerationConfig,
    tiles: TileType[][],
    tileGrid: TileGrid
  ): Promise<ReadonlyArray<MapArea>> {
    try {
      console.log("Starting area generation from tiles...");

      // Get the area naming workflow
      const workflow = mastra.getWorkflow("mapAreaNamingWorkflow");

      if (workflow === undefined) {
        console.warn("Area naming workflow not found, skipping area generation");
        return [];
      }

      console.log("Executing area naming workflow...");
      
      // Execute the workflow
      const run = await workflow.createRunAsync();
      const result = await run.start({
        inputData: {
          tiles: tiles.map((row) => row.map((tile) => tile === "water" ? "water" : "ground")),
          mapWidth: config.width,
          mapHeight: config.height,
        },
      });

      console.log(`Workflow execution status: ${result.status}`);

      if (result.status === "failed") {
        console.error(
          `Area naming workflow failed: ${result.error?.message ?? "Unknown error"}`,
          result.error
        );
        return [];
      }

      if (result.status === "suspended") {
        console.warn("Area naming workflow was suspended");
        return [];
      }

      console.log("Workflow result:", JSON.stringify(result.result, null, 2));
      
      const areas = result.result?.areas;

      if (areas === undefined) {
        console.warn("Area naming workflow did not return areas in result");
        console.log("Full result structure:", Object.keys(result.result || {}));
        return [];
      }

      if (!Array.isArray(areas)) {
        console.warn(`Areas is not an array, got: ${typeof areas}`);
        return [];
      }

      console.log(`Received ${areas.length} areas from workflow`);

      if (areas.length === 0) {
        console.warn("Workflow returned empty areas array");
        return [];
      }

      // Areas are already in the correct format with tiles list, color, description, and tileType
      const validatedAreas: MapArea[] = areas.map((area) => ({
        area: area.area,
        description: area.description,
        tileType: area.tileType,
        x: area.x,
        y: area.y,
        width: area.width,
        height: area.height,
        tiles: area.tiles,
        color: area.color,
      }));

      console.log(`Generated ${validatedAreas.length} named areas from map tiles`);
      return validatedAreas;
    } catch (error) {
      console.error(
        `Error generating areas from tiles: ${error instanceof Error ? error.message : String(error)}`
      );
      if (error instanceof Error && error.stack) {
        console.error("Stack trace:", error.stack);
      }
      return [];
    }
  }


  private static manhattanDistance(a: Coordinate, b: Coordinate): number {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  }

  /**
   * Creates waypoints and roads between major places using a simplified algorithm:
   * - For each castle/city, find 2-5 closest neighbors
   * - Build paths with waypoints at distance/2 intervals
   * - Reuse existing waypoints within epsilon radius
   */
  private static createWaypointsAndRoads(
    context: WaypointCreationContext
  ): void {
    // Find all major places (castles and cities, plus outpost)
    const majorPlaces = context.places.filter(
      (p) => p.type === "castle" || p.type === "city" || p.type === "outpost"
    );

    // Track which connections we've already created
    const createdConnections = new Set<string>();
    
    // Track waypoints by coordinate for reuse
    const waypointsByCoordinate = new Map<string, Place>();

    // For each major place, find and connect to neighbors
    for (const fromPlace of majorPlaces) {
      const fromCoord = context.coordinatesByPlace.get(fromPlace.id);
      if (fromCoord === undefined) {
        continue;
      }

      // Find closest neighbors
      const neighborCount = Math.floor(Math.random() * 4) + 2; // 2-5 neighbors
      const neighbors = MapCreator.findClosestNeighbors(
        fromPlace,
        majorPlaces,
        neighborCount,
        context.coordinatesByPlace
      );

      // Create roads to each neighbor
      for (const toPlace of neighbors) {
        // Skip if connection already exists
        const connectionKey1 = `${fromPlace.id}:${toPlace.id}`;
        const connectionKey2 = `${toPlace.id}:${fromPlace.id}`;
        
        if (
          createdConnections.has(connectionKey1) ||
          createdConnections.has(connectionKey2)
        ) {
          continue;
        }

        const toCoord = context.coordinatesByPlace.get(toPlace.id);
        if (toCoord === undefined) {
          continue;
        }

        // Find path between places
        const path = MapCreator.findShortestPath(
          context.config,
          fromCoord,
          toCoord,
          context.tiles
        );

        if (path === undefined || path.length < 2) {
          continue;
        }

        // Build road with waypoints
        MapCreator.buildRoadWithWaypoints(
          fromPlace,
          toPlace,
          path,
          context,
          waypointsByCoordinate
        );

        // Mark connection as created
        createdConnections.add(connectionKey1);
        createdConnections.add(connectionKey2);
      }
    }
  }

  /**
   * Find the N closest neighbors to a place
   */
  private static findClosestNeighbors(
    fromPlace: Place,
    allPlaces: ReadonlyArray<Place>,
    count: number,
    coordinatesByPlace: ReadonlyMap<PlaceId, Coordinate>
  ): Place[] {
    const fromCoord = coordinatesByPlace.get(fromPlace.id);
    if (fromCoord === undefined) {
      return [];
    }

    // Calculate distances to all other places
    const candidates = allPlaces
      .filter((p) => p.id !== fromPlace.id)
      .map((p) => {
        const coord = coordinatesByPlace.get(p.id);
        if (coord === undefined) {
          return null;
        }
        const distance = MapCreator.manhattanDistance(fromCoord, coord);
        return { place: p, distance };
      })
      .filter((c): c is { place: Place; distance: number } => c !== null);

    // Sort by distance and take the closest N
    candidates.sort((a, b) => a.distance - b.distance);
    return candidates.slice(0, count).map((c) => c.place);
  }

  /**
   * Build a road with waypoints between two major places
   * Places waypoints at roughly distance/4 intervals (at least 2x more than before)
   * Reuses existing waypoints within epsilon radius
   */
  private static buildRoadWithWaypoints(
    fromPlace: Place,
    toPlace: Place,
    path: Coordinate[],
    context: WaypointCreationContext,
    waypointsByCoordinate: Map<string, Place>
  ): void {
    if (path.length < 2) {
      return;
    }

    const distance = path.length - 1;
    // Reduced interval for more waypoints (at least 2x more)
    const waypointInterval = Math.max(2, Math.floor(distance / 4));

    let previousPlace = fromPlace;

    // Place waypoints along the path
    for (let i = waypointInterval; i < path.length - 1; i += waypointInterval) {
      const coord = path[i];
      if (coord === undefined) {
        continue;
      }

      // Try to find existing waypoint within epsilon radius
      const existingWaypoint = MapCreator.findNearbyWaypoint(
        coord,
        waypointsByCoordinate,
        context.coordinateKey,
        WAYPOINT_EPSILON_RADIUS
      );

      let waypointPlace: Place | undefined;

      if (existingWaypoint !== undefined) {
        // Reuse existing waypoint
        waypointPlace = existingWaypoint;
      } else {
        // Create new waypoint
        const key = context.coordinateKey(coord);
        
        // Skip if coordinate is occupied by a major place
        if (context.occupied.has(key)) {
          const existingPlace = context.places.find(
            (p) => p.x === coord.x && p.y === coord.y
          );
          if (existingPlace !== undefined && existingPlace.type !== "somewhere") {
            continue;
          }
        }

        // Skip if coordinate is on water
        if (
          coord.y >= 0 &&
          coord.y < context.tiles.length &&
          coord.x >= 0 &&
          coord.x < context.tiles[0].length &&
          context.tiles[coord.y][coord.x] === "water"
        ) {
          continue;
        }

        const waypointId = context.nextPlaceId("waypoint");
        waypointPlace = {
          id: waypointId,
          x: coord.x,
          y: coord.y,
          type: "somewhere" satisfies PlaceType,
          name: waypointId,
          description: `Waypoint between ${fromPlace.name} and ${toPlace.name}`,
          roads: [],
          characters: [],
          items: [],
        };

        context.addPlace(waypointPlace);
        waypointsByCoordinate.set(key, waypointPlace);
        context.placesById.set(waypointPlace.id, waypointPlace);
        context.coordinatesByPlace.set(waypointPlace.id, coord);
      }

      // Create road from previous place to this waypoint (avoid self-loops)
      if (waypointPlace !== undefined && previousPlace.id !== waypointPlace.id) {
        const road: Road = {
          id: context.nextRoadId(),
          from: previousPlace.id,
          to: waypointPlace.id,
          description: MapCreator.createRoadDescription(
            previousPlace,
            waypointPlace
          ),
        };

        context.roads.push(road);
        previousPlace = waypointPlace;
      }
    }

    // Create final road to destination (avoid self-loops)
    if (previousPlace.id !== toPlace.id) {
      const finalRoad: Road = {
        id: context.nextRoadId(),
        from: previousPlace.id,
        to: toPlace.id,
        description: MapCreator.createRoadDescription(previousPlace, toPlace),
      };

      context.roads.push(finalRoad);
    }
  }

  /**
   * Find an existing waypoint within epsilon radius of the given coordinate
   */
  private static findNearbyWaypoint(
    coord: Coordinate,
    waypointsByCoordinate: ReadonlyMap<string, Place>,
    coordinateKey: (coordinate: Coordinate) => string,
    epsilonRadius: number
  ): Place | undefined {
    // Search in a square around the coordinate
    for (let dx = -epsilonRadius; dx <= epsilonRadius; dx += 1) {
      for (let dy = -epsilonRadius; dy <= epsilonRadius; dy += 1) {
        const searchCoord = { x: coord.x + dx, y: coord.y + dy };
        const key = coordinateKey(searchCoord);
        const waypoint = waypointsByCoordinate.get(key);
        
        if (waypoint !== undefined) {
          return waypoint;
        }
      }
    }

    return undefined;
  }

  /**
   * Check all road pairs for intersections and create waypoints where roads cross
   */
  private static detectAndFixIntersections(
    context: WaypointCreationContext
  ): void {
    // Build road segments (each road is a line segment between two places)
    const roadSegments: RoadSegment[] = [];
    
    for (const road of context.roads) {
      const fromPlace = context.placesById.get(road.from);
      const toPlace = context.placesById.get(road.to);
      
      if (fromPlace === undefined || toPlace === undefined) {
        continue;
      }
      
      roadSegments.push({
        road,
        from: { x: fromPlace.x, y: fromPlace.y },
        to: { x: toPlace.x, y: toPlace.y },
      });
    }

    // Track intersections we've already handled
    const processedIntersections = new Set<string>();
    const intersectionsToCreate: Array<{
      coord: Coordinate;
      road1: Road;
      road2: Road;
    }> = [];

    // Check each pair of road segments
    for (let i = 0; i < roadSegments.length; i += 1) {
      const segment1 = roadSegments[i];
      if (segment1 === undefined) {
        continue;
      }

      for (let j = i + 1; j < roadSegments.length; j += 1) {
        const segment2 = roadSegments[j];
        if (segment2 === undefined) {
          continue;
        }

        // Skip if roads share an endpoint (they naturally connect)
        if (
          segment1.road.from === segment2.road.from ||
          segment1.road.from === segment2.road.to ||
          segment1.road.to === segment2.road.from ||
          segment1.road.to === segment2.road.to
        ) {
          continue;
        }

        // Check if the segments intersect
        const intersection = MapCreator.findSegmentIntersection(
          segment1.from,
          segment1.to,
          segment2.from,
          segment2.to
        );

        if (intersection !== undefined) {
          const key = context.coordinateKey(intersection);
          
          if (!processedIntersections.has(key)) {
            intersectionsToCreate.push({
              coord: intersection,
              road1: segment1.road,
              road2: segment2.road,
            });
            processedIntersections.add(key);
          }
        }
      }
    }

    // Create intersection waypoints and split roads
    const roadsToSplit = new Map<Road, Place[]>();
    
    for (const intersection of intersectionsToCreate) {
      const key = context.coordinateKey(intersection.coord);
      
      // Check if there's already a place at this intersection
      const existingPlace = context.places.find(
        (p) => p.x === intersection.coord.x && p.y === intersection.coord.y
      );

      let intersectionPlace: Place;

      if (existingPlace !== undefined) {
        intersectionPlace = existingPlace;
      } else {
        // Create new intersection waypoint
        const waypointId = context.nextPlaceId("intersection");
        intersectionPlace = {
          id: waypointId,
          x: intersection.coord.x,
          y: intersection.coord.y,
          type: "somewhere" satisfies PlaceType,
          name: waypointId,
          description: "Road intersection",
          roads: [],
          characters: [],
          items: [],
        };

        context.addPlace(intersectionPlace);
        context.placesById.set(intersectionPlace.id, intersectionPlace);
        context.coordinatesByPlace.set(intersectionPlace.id, intersection.coord);
      }

      // Track which roads need to be split at which intersections
      if (!roadsToSplit.has(intersection.road1)) {
        roadsToSplit.set(intersection.road1, []);
      }
      if (!roadsToSplit.has(intersection.road2)) {
        roadsToSplit.set(intersection.road2, []);
      }
      
      roadsToSplit.get(intersection.road1)?.push(intersectionPlace);
      roadsToSplit.get(intersection.road2)?.push(intersectionPlace);
    }

    // Split roads at all their intersection points
    for (const [road, intersectionPlaces] of roadsToSplit.entries()) {
      for (const intersectionPlace of intersectionPlaces) {
        MapCreator.splitRoadAtIntersection(road, intersectionPlace, context);
      }
    }
  }

  /**
   * Find intersection point of two line segments (if they intersect)
   * Uses integer grid coordinates
   */
  private static findSegmentIntersection(
    p1: Coordinate,
    p2: Coordinate,
    p3: Coordinate,
    p4: Coordinate
  ): Coordinate | undefined {
    // Check if segments intersect using cross product method
    const d1 = MapCreator.direction(p3, p4, p1);
    const d2 = MapCreator.direction(p3, p4, p2);
    const d3 = MapCreator.direction(p1, p2, p3);
    const d4 = MapCreator.direction(p1, p2, p4);

    if (
      ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
      ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
    ) {
      // Segments intersect - find the intersection point
      // For grid-based coordinates, we'll approximate to nearest grid point
      const x1 = p1.x;
      const y1 = p1.y;
      const x2 = p2.x;
      const y2 = p2.y;
      const x3 = p3.x;
      const y3 = p3.y;
      const x4 = p4.x;
      const y4 = p4.y;

      const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
      
      if (denom === 0) {
        return undefined; // Parallel or coincident
      }

      const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
      
      const x = Math.round(x1 + t * (x2 - x1));
      const y = Math.round(y1 + t * (y2 - y1));

      return { x, y };
    }

    return undefined;
  }

  /**
   * Calculate direction/orientation of ordered triplet (p, q, r)
   * Returns positive if counter-clockwise, negative if clockwise, 0 if collinear
   */
  private static direction(p: Coordinate, q: Coordinate, r: Coordinate): number {
    return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  }

  /**
   * Ensure no road segment is longer than maxDistance by adding waypoints
   * Uses Euclidean distance (sqrt(x^2 + y^2))
   */
  private static ensureMaximumRoadSegmentLength(
    context: WaypointCreationContext,
    maxDistance: number
  ): void {
    const maxDistanceSquared = maxDistance * maxDistance;
    let hasLongSegments = true;
    let iterations = 0;
    const maxIterations = 100; // Safety limit

    // Keep subdividing until all segments are short enough
    while (hasLongSegments && iterations < maxIterations) {
      hasLongSegments = false;
      iterations += 1;

      // Make a copy of roads array to avoid modifying while iterating
      const roadsToCheck = [...context.roads];

      for (const road of roadsToCheck) {
        const fromPlace = context.placesById.get(road.from);
        const toPlace = context.placesById.get(road.to);

        if (fromPlace === undefined || toPlace === undefined) {
          continue;
        }

        const dx = toPlace.x - fromPlace.x;
        const dy = toPlace.y - fromPlace.y;
        const distanceSquared = dx * dx + dy * dy;

        // If segment is too long, split it
        if (distanceSquared > maxDistanceSquared) {
          hasLongSegments = true;

          // Find path between places to avoid water
          const path = MapCreator.findShortestPath(
            context.config,
            { x: fromPlace.x, y: fromPlace.y },
            { x: toPlace.x, y: toPlace.y },
            context.tiles
          );

          if (path === undefined || path.length < 3) {
            // No path or too short - skip this segment
            continue;
          }

          // Find midpoint along the path (not straight line)
          const midIndex = Math.floor(path.length / 2);
          const midCoord = path[midIndex];

          if (midCoord === undefined) {
            continue;
          }

          // Check if midpoint is on water
          if (
            midCoord.y >= 0 &&
            midCoord.y < context.tiles.length &&
            midCoord.x >= 0 &&
            midCoord.x < context.tiles[0].length &&
            context.tiles[midCoord.y][midCoord.x] === "water"
          ) {
            // Skip this segment - can't place waypoint on water
            continue;
          }

          // Check if there's already a place at this coordinate
          const key = context.coordinateKey(midCoord);
          let waypointPlace = context.places.find(
            (p) => p.x === midCoord.x && p.y === midCoord.y
          );

          if (waypointPlace === undefined) {
            // Create new waypoint
            const waypointId = context.nextPlaceId("waypoint");
            waypointPlace = {
              id: waypointId,
              x: midCoord.x,
              y: midCoord.y,
              type: "somewhere" satisfies PlaceType,
              name: waypointId,
              description: `Waypoint between ${fromPlace.name} and ${toPlace.name}`,
              roads: [],
              characters: [],
              items: [],
            };

            context.addPlace(waypointPlace);
            context.placesById.set(waypointPlace.id, waypointPlace);
            context.coordinatesByPlace.set(waypointPlace.id, midCoord);
          }

          // Remove the long road
          const roadIndex = context.roads.indexOf(road);
          if (roadIndex > -1) {
            context.roads.splice(roadIndex, 1);
          }

          // Create two shorter roads
          if (fromPlace.id !== waypointPlace.id) {
            const road1: Road = {
              id: context.nextRoadId(),
              from: road.from,
              to: waypointPlace.id,
              description: MapCreator.createRoadDescription(
                fromPlace,
                waypointPlace
              ),
            };
            context.roads.push(road1);
          }

          if (waypointPlace.id !== toPlace.id) {
            const road2: Road = {
              id: context.nextRoadId(),
              from: waypointPlace.id,
              to: road.to,
              description: MapCreator.createRoadDescription(
                waypointPlace,
                toPlace
              ),
            };
            context.roads.push(road2);
          }
        }
      }
    }
  }

  /**
   * Split a road at an intersection point by creating intermediate waypoints
   */
  private static splitRoadAtIntersection(
    road: Road,
    intersectionPlace: Place,
    context: WaypointCreationContext
  ): void {
    const fromPlace = context.placesById.get(road.from);
    const toPlace = context.placesById.get(road.to);

    if (fromPlace === undefined || toPlace === undefined) {
      return;
    }

    const fromCoord = { x: fromPlace.x, y: fromPlace.y };
    const toCoord = { x: toPlace.x, y: toPlace.y };
    const intersectionCoord = { x: intersectionPlace.x, y: intersectionPlace.y };

    // Check if intersection is actually between the road endpoints
    const distFromToIntersection = MapCreator.manhattanDistance(
      fromCoord,
      intersectionCoord
    );
    const distIntersectionToTo = MapCreator.manhattanDistance(
      intersectionCoord,
      toCoord
    );
    const distFromToTo = MapCreator.manhattanDistance(fromCoord, toCoord);

    // Only split if intersection is roughly on the path (with some tolerance)
    if (distFromToIntersection + distIntersectionToTo <= distFromToTo + 2) {
      // Remove the original road
      const roadIndex = context.roads.indexOf(road);
      if (roadIndex > -1) {
        context.roads.splice(roadIndex, 1);
      }

      // Create two new road segments through the intersection
      const road1: Road = {
        id: context.nextRoadId(),
        from: road.from,
        to: intersectionPlace.id,
        description: MapCreator.createRoadDescription(
          fromPlace,
          intersectionPlace
        ),
      };

      const road2: Road = {
        id: context.nextRoadId(),
        from: intersectionPlace.id,
        to: road.to,
        description: MapCreator.createRoadDescription(
          intersectionPlace,
          toPlace
        ),
      };

      context.roads.push(road1);
      context.roads.push(road2);
    }
  }
}


