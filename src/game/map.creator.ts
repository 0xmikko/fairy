import {
  MapGenerationConfig,
  type Coordinate,
  type GameMap,
  type TileGrid,
  type TileType,
} from "@core/map";
import type { Place, PlaceId, PlaceType, Road, RoadId } from "@core/place";

const MIN_WAYPOINTS_PER_ROAD = 3;
const MIN_MAJOR_PLACE_DISTANCE = MIN_WAYPOINTS_PER_ROAD + 1;

interface SpanningEdge {
  readonly from: PlaceId;
  readonly to: PlaceId;
  readonly path: Coordinate[];
}

interface QueueEntry {
  readonly coordinate: Coordinate;
  readonly key: string;
}

export class MapCreator {
  private readonly map: GameMap;

  public constructor(config: MapGenerationConfig) {
    const tiles = MapCreator.createTiles(config);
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
        minDistance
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
        minDistance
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

    const spanningEdges = MapCreator.buildSpanningTree(
      Array.from(placesById.values()),
      coordinatesByPlace,
      tiles,
      config
    );

    const existingConnections = new Set<string>();
    const connectionCounts = new Map<PlaceId, number>();

    // Initialize connection counts
    for (const place of placesById.values()) {
      connectionCounts.set(place.id, 0);
    }

    // Count connections from spanning tree
    for (const edge of spanningEdges) {
      const key1 = `${edge.from}:${edge.to}`;
      const key2 = `${edge.to}:${edge.from}`;
      existingConnections.add(key1);
      existingConnections.add(key2);

      const fromCount = connectionCounts.get(edge.from) ?? 0;
      const toCount = connectionCounts.get(edge.to) ?? 0;
      connectionCounts.set(edge.from, fromCount + 1);
      connectionCounts.set(edge.to, toCount + 1);
    }

    const additionalEdges = MapCreator.addInterconnectivity(
      Array.from(placesById.values()),
      coordinatesByPlace,
      tiles,
      config,
      existingConnections,
      connectionCounts
    );

    const allEdges = [...spanningEdges, ...additionalEdges];

    // Track path coordinates for intersection detection
    const coordinateUsage = new Map<string, number>();
    const coordinateToPlaces = new Map<string, PlaceId>();
    
    // Track road counts per waypoint (waypoints should have max 2 roads)
    const waypointRoadCounts = new Map<PlaceId, number>();

    // Mark existing places in coordinate map
    for (const place of placesById.values()) {
      const key = coordinateKey({ x: place.x, y: place.y });
      coordinateToPlaces.set(key, place.id);
      // Initialize waypoint road counts (only for waypoints, not major places)
      if (place.type === "somewhere") {
        waypointRoadCounts.set(place.id, 0);
      }
    }

    // First pass: track all path coordinates to detect intersections
    for (const edge of allEdges) {
      for (const coord of edge.path) {
        const key = coordinateKey(coord);
        const currentCount = coordinateUsage.get(key) ?? 0;
        coordinateUsage.set(key, currentCount + 1);
      }
    }

    // Second pass: create intersection waypoints before creating roads
    const intersectionWaypoints = new Map<string, PlaceId>();

    for (const edge of allEdges) {
      for (let i = 1; i < edge.path.length - 1; i += 1) {
        const coord = edge.path[i];
        if (coord === undefined) {
          continue;
        }

        const key = coordinateKey(coord);
        const usageCount = coordinateUsage.get(key) ?? 0;

        // If coordinate is used by multiple paths and not already a place/waypoint
        if (
          usageCount > 1 &&
          !coordinateToPlaces.has(key) &&
          !occupied.has(key)
        ) {
          // Check if we already created a waypoint here
          if (!intersectionWaypoints.has(key)) {
            const waypointId = nextPlaceId("road");
            const waypoint: Place = {
              id: waypointId,
              x: coord.x,
              y: coord.y,
              type: "somewhere" satisfies PlaceType,
              name: waypointId,
              description: `Road intersection waypoint.`,
              roads: [],
              characters: [],
              items: [],
            };

            addPlace(waypoint);
            intersectionWaypoints.set(key, waypoint.id);
            coordinateToPlaces.set(key, waypoint.id);
            occupied.add(key);
          }
        }
      }
    }

    // Third pass: create roads, ensuring they go through intersection waypoints
    for (const edge of allEdges) {
      const fromPlace = placesById.get(edge.from);
      const toPlace = placesById.get(edge.to);

      if (fromPlace === undefined || toPlace === undefined) {
        continue;
      }

      // Collect all waypoints along this path (intermediate + intersections)
      type PathWaypoint = { coord: Coordinate; placeId?: PlaceId };
      const pathWaypoints: PathWaypoint[] = [];
      const pathWaypointKeys = new Set<string>();

      const addPathWaypoint = (coord: Coordinate): void => {
        const key = coordinateKey(coord);

        if (pathWaypointKeys.has(key)) {
          return;
        }

        const existingPlaceId = coordinateToPlaces.get(key);
        pathWaypoints.push({ coord, placeId: existingPlaceId });
        pathWaypointKeys.add(key);
      };

      for (let i = 1; i < edge.path.length - 1; i += 1) {
        const coord = edge.path[i];
        if (coord === undefined) {
          continue;
        }

        addPathWaypoint(coord);
      }

      const intermediateCoordinates = MapCreator.selectIntermediateCoordinates(
        edge.path,
        config
      );

      for (const coordinate of intermediateCoordinates) {
        addPathWaypoint(coordinate);
      }

      pathWaypoints.sort((a, b) => {
        const aIndex = edge.path.findIndex(
          (c) => c.x === a.coord.x && c.y === a.coord.y
        );
        const bIndex = edge.path.findIndex(
          (c) => c.x === b.coord.x && c.y === b.coord.y
        );
        return aIndex - bIndex;
      });

      let previousPlace = fromPlace;
      let usedWaypoints = 0;
      for (const waypointInfo of pathWaypoints) {
        const key = coordinateKey(waypointInfo.coord);
        const existingPlaceId =
          waypointInfo.placeId ?? coordinateToPlaces.get(key);
        let waypointPlace =
          existingPlaceId !== undefined
            ? placesById.get(existingPlaceId)
            : undefined;

        if (waypointPlace !== undefined && waypointPlace.type !== "somewhere") {
          continue;
        }

        if (waypointPlace === undefined) {
          const waypointId = nextPlaceId("road");
          const waypoint: Place = {
            id: waypointId,
            x: waypointInfo.coord.x,
            y: waypointInfo.coord.y,
            type: "somewhere" satisfies PlaceType,
            name: waypointId,
            description: `Road waypoint between ${fromPlace.name} and ${toPlace.name}.`,
            roads: [],
            characters: [],
            items: [],
          };

          addPlace(waypoint);
          coordinateToPlaces.set(key, waypoint.id);
          waypointRoadCounts.set(waypoint.id, 0);
          waypointPlace = waypoint;
        }

        if (waypointPlace === undefined || waypointPlace.type !== "somewhere") {
          continue;
        }

        const waypointCount = waypointRoadCounts.get(waypointPlace.id) ?? 0;

        if (waypointCount >= 2) {
          continue;
        }

        const road: Road = {
          id: nextRoadId(),
          from: previousPlace.id,
          to: waypointPlace.id,
          description: MapCreator.createRoadDescription(
            previousPlace,
            waypointPlace
          ),
        };

        generatedRoads.push(road);

        if (previousPlace.type === "somewhere") {
          const prevCount = waypointRoadCounts.get(previousPlace.id) ?? 0;
          waypointRoadCounts.set(previousPlace.id, prevCount + 1);
        }

        waypointRoadCounts.set(waypointPlace.id, waypointCount + 1);
        usedWaypoints += 1;

        previousPlace = waypointPlace;
      }

      if (usedWaypoints < MIN_WAYPOINTS_PER_ROAD) {
        const requirementResult = MapCreator.ensureWaypointRequirements(
          previousPlace,
          toPlace,
          MIN_WAYPOINTS_PER_ROAD,
          usedWaypoints,
          config,
          nextRoadId,
          nextPlaceId,
          addPlace,
          coordinateKey,
          occupied,
          coordinatesByPlace,
          coordinateToPlaces,
          waypointRoadCounts,
          placesById,
          (road) => {
            generatedRoads.push(road);
          }
        );

        previousPlace = requirementResult.place;
        usedWaypoints = requirementResult.usedWaypoints;
      }

      const adjacencyResult = MapCreator.ensureAdjacencyWithWaypoints(
        previousPlace,
        toPlace,
        config,
        nextRoadId,
        nextPlaceId,
        addPlace,
        coordinateKey,
        occupied,
        coordinatesByPlace,
        coordinateToPlaces,
        waypointRoadCounts,
        placesById,
        (road) => {
          generatedRoads.push(road);
        }
      );

      previousPlace = adjacencyResult.place;
      usedWaypoints += adjacencyResult.addedWaypoints;

      const finalRoad: Road = {
        id: nextRoadId(),
        from: previousPlace.id,
        to: toPlace.id,
        description: MapCreator.createRoadDescription(previousPlace, toPlace),
      };

      generatedRoads.push(finalRoad);

      if (previousPlace.type === "somewhere") {
        const prevCount = waypointRoadCounts.get(previousPlace.id) ?? 0;
        waypointRoadCounts.set(previousPlace.id, prevCount + 1);
      }
    }

    // Fourth pass: ensure each castle/city has at least 2 roads to different major places
    MapCreator.ensureMinimumMajorConnections(
      generatedPlaces,
      generatedRoads,
      placesById,
      coordinatesByPlace,
      coordinateToPlaces,
      tiles,
      config,
      nextRoadId,
      nextPlaceId,
      addPlace,
      coordinateKey,
      occupied,
      waypointRoadCounts
    );

    const tilesSnapshot = MapCreator.createTileGridSnapshot(config, tiles);

    this.map = {
      tiles: tilesSnapshot,
      places: generatedPlaces,
      roads: generatedRoads,
    };
  }

  public getMap(): GameMap {
    return this.map;
  }

  private static createTiles(config: MapGenerationConfig): TileType[][] {
    return Array.from({ length: config.height }, () =>
      Array.from({ length: config.width }, () => "ground" as TileType)
    );
  }

  private static coordinateKey(coordinate: Coordinate): string {
    return `${coordinate.x}:${coordinate.y}`;
  }

  private static pickRandomCoordinate(
    config: MapGenerationConfig,
    occupied: Set<string>
  ): Coordinate {
    const attemptsCap = config.width * config.height * 4;

    for (let attempt = 0; attempt < attemptsCap; attempt += 1) {
      const x = Math.floor(Math.random() * config.width);
      const y = Math.floor(Math.random() * config.height);
      const key = MapCreator.coordinateKey({ x, y });

      if (!occupied.has(key)) {
        return { x, y };
      }
    }

    throw new Error("Unable to place structure without coordinate collisions.");
  }

  private static pickRandomCoordinateWithMinDistance(
    config: MapGenerationConfig,
    occupied: Set<string>,
    existingPlaces: ReadonlyArray<Coordinate>,
    minDistance: number
  ): Coordinate {
    if (existingPlaces.length === 0) {
      return MapCreator.pickRandomCoordinate(config, occupied);
    }

    const attemptsCap = config.width * config.height * 4;
    let bestCandidate: Coordinate | undefined;
    let bestDistance = -1;

    for (let attempt = 0; attempt < attemptsCap; attempt += 1) {
      const x = Math.floor(Math.random() * config.width);
      const y = Math.floor(Math.random() * config.height);
      const candidate = { x, y } as const;
      const key = MapCreator.coordinateKey(candidate);

      if (occupied.has(key)) {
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

    return MapCreator.pickRandomCoordinate(config, occupied);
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

  private static addInterconnectivity(
    places: ReadonlyArray<Place>,
    coordinatesByPlace: ReadonlyMap<PlaceId, Coordinate>,
    tiles: TileType[][],
    config: MapGenerationConfig,
    existingConnections: Set<string>,
    connectionCounts: Map<PlaceId, number>
  ): SpanningEdge[] {
    const result: SpanningEdge[] = [];
    const interconnectivityRatio = config.interconnectivityRatio ?? 0.3;
    const maxConnectionsPerNode = 4;

    if (interconnectivityRatio <= 0) {
      return result;
    }

    // Create candidate pairs: prioritize cities and nearby places
    const candidates: Array<{
      from: Place;
      to: Place;
      distance: number;
      path: Coordinate[];
    }> = [];

    for (let i = 0; i < places.length; i += 1) {
      const fromPlace = places[i];
      if (fromPlace === undefined) {
        continue;
      }

      const fromCoord = coordinatesByPlace.get(fromPlace.id);
      if (fromCoord === undefined) {
        continue;
      }

      const fromConnections = connectionCounts.get(fromPlace.id) ?? 0;
      if (fromConnections >= maxConnectionsPerNode) {
        continue;
      }

      for (let j = i + 1; j < places.length; j += 1) {
        const toPlace = places[j];
        if (toPlace === undefined) {
          continue;
        }

        const toCoord = coordinatesByPlace.get(toPlace.id);
        if (toCoord === undefined) {
          continue;
        }

        const toConnections = connectionCounts.get(toPlace.id) ?? 0;
        if (toConnections >= maxConnectionsPerNode) {
          continue;
        }

        // Check if already connected
        const connectionKey1 = `${fromPlace.id}:${toPlace.id}`;
        const connectionKey2 = `${toPlace.id}:${fromPlace.id}`;
        if (
          existingConnections.has(connectionKey1) ||
          existingConnections.has(connectionKey2)
        ) {
          continue;
        }

        // Find path between places
        const path = MapCreator.findShortestPath(
          config,
          fromCoord,
          toCoord,
          tiles
        );

        if (path === undefined) {
          continue;
        }

        const distance = path.length - 1;

        candidates.push({
          from: fromPlace,
          to: toPlace,
          distance,
          path,
        });
      }
    }

    // Sort candidates: prioritize city pairs and shorter distances
    candidates.sort((a, b) => {
      const aIsCity = a.from.type === "city" && a.to.type === "city";
      const bIsCity = b.from.type === "city" && b.to.type === "city";

      if (aIsCity && !bIsCity) {
        return -1;
      }
      if (!aIsCity && bIsCity) {
        return 1;
      }

      return a.distance - b.distance;
    });

    // Add connections based on interconnectivity ratio, respecting max connections per node
    const maxConnections = Math.floor(
      candidates.length * interconnectivityRatio
    );

    for (let i = 0; i < Math.min(maxConnections, candidates.length); i += 1) {
      const candidate = candidates[i];
      if (candidate === undefined) {
        continue;
      }

      const fromConnections = connectionCounts.get(candidate.from.id) ?? 0;
      const toConnections = connectionCounts.get(candidate.to.id) ?? 0;

      // Check if both places can still accept more connections
      if (
        fromConnections >= maxConnectionsPerNode ||
        toConnections >= maxConnectionsPerNode
      ) {
        continue;
      }

      result.push({
        from: candidate.from.id,
        to: candidate.to.id,
        path: candidate.path,
      });

      // Update connection counts
      connectionCounts.set(candidate.from.id, fromConnections + 1);
      connectionCounts.set(candidate.to.id, toConnections + 1);
    }

    return result;
  }

  private static ensureMinimumMajorConnections(
    places: Place[],
    roads: Road[],
    placesById: Map<PlaceId, Place>,
    coordinatesByPlace: Map<PlaceId, Coordinate>,
    coordinateToPlaces: Map<string, PlaceId>,
    tiles: TileType[][],
    config: MapGenerationConfig,
    nextRoadId: () => RoadId,
    nextPlaceId: (label: string) => PlaceId,
    addPlace: (place: Place) => void,
    coordinateKey: (coordinate: Coordinate) => string,
    occupied: Set<string>,
    waypointRoadCounts: Map<PlaceId, number>
  ): void {
    // Identify major places (castles and cities)
    const majorPlaces = places.filter(
      (p) => p.type === "castle" || p.type === "city"
    );
    const majorPlaceIds = new Set(majorPlaces.map((p) => p.id));

    // Build graph of direct connections between major places
    // A direct connection means there's a path of roads connecting two major places
    const majorConnections = new Map<PlaceId, Set<PlaceId>>();

    for (const place of majorPlaces) {
      majorConnections.set(place.id, new Set());
    }

    // Find all major places reachable from each major place
    for (const place of majorPlaces) {
      const visited = new Set<PlaceId>([place.id]);
      const queue: PlaceId[] = [place.id];

      while (queue.length > 0) {
        const currentId = queue.shift();
        if (currentId === undefined) {
          continue;
        }

        // Find all roads from current place
        for (const road of roads) {
          if (road.from === currentId) {
            const nextId = road.to;
            if (!visited.has(nextId)) {
              visited.add(nextId);
              const nextPlace = placesById.get(nextId);

              if (nextPlace === undefined) {
                continue;
              }

              // If we reached another major place, record the connection
              if (majorPlaceIds.has(nextId) && nextId !== place.id) {
                majorConnections.get(place.id)?.add(nextId);
              } else {
                // Continue following roads through waypoints
                queue.push(nextId);
              }
            }
          }
        }
      }
    }

    // For each major place with < 2 connections, add more
    for (const place of majorPlaces) {
      const connections = majorConnections.get(place.id) ?? new Set();

      if (connections.size < 2) {
        const needed = 2 - connections.size;
        const placeCoord = coordinatesByPlace.get(place.id);

        if (placeCoord === undefined) {
          continue;
        }

        // Get existing major places reachable from this place (through roads)
        const existingMajorPlaceCoords: Coordinate[] = [];
        const existingMajorPlaceAngles: number[] = [];
        
        for (const connectedMajorId of connections) {
          const connectedCoord = coordinatesByPlace.get(connectedMajorId);
          if (connectedCoord !== undefined) {
            existingMajorPlaceCoords.push(connectedCoord);
            const angle = Math.atan2(
              connectedCoord.y - placeCoord.y,
              connectedCoord.x - placeCoord.x
            );
            existingMajorPlaceAngles.push(angle);
          }
        }

        // Find candidate major places to connect to
        const candidates = majorPlaces
          .filter((p) => {
            // Not already connected
            if (connections.has(p.id) || p.id === place.id) {
              return false;
            }

            // Check connection count limit (max 4 per node)
            const pConnections = majorConnections.get(p.id) ?? new Set();
            if (pConnections.size >= 4) {
              return false;
            }

            return true;
          })
          .map((p) => {
            const coord = coordinatesByPlace.get(p.id);
            if (coord === undefined) {
              return null;
            }

            const distance = MapCreator.manhattanDistance(placeCoord, coord);
            const angle = Math.atan2(
              coord.y - placeCoord.y,
              coord.x - placeCoord.x
            );

            return { place: p, coord, distance, angle };
          })
          .filter(
            (
              c
            ): c is {
              place: Place;
              coord: Coordinate;
              distance: number;
              angle: number;
            } => c !== null
          );

        // Sort by distance (prefer closer connections, but ensure diversity)
        const viableCandidates = candidates
          .filter((candidate) => candidate.distance >= MIN_MAJOR_PLACE_DISTANCE)
          .sort((a, b) => a.distance - b.distance);

        const addedConnections: Array<{ angle: number; coord: Coordinate }> = [];
        const angleThreshold = Math.PI / 2.5; // ~72 degrees - stricter angle requirement
        const minDistanceBetweenDestinations = MIN_MAJOR_PLACE_DISTANCE; // Minimum distance between destination major places

        for (const candidate of viableCandidates) {
          if (addedConnections.length >= needed) {
            break;
          }

          // Check if this candidate's destination is too close to existing destinations
          const tooCloseToExisting = existingMajorPlaceCoords.some(
            (existingCoord) => {
              const dist = MapCreator.manhattanDistance(
                candidate.coord,
                existingCoord
              );
              return dist < minDistanceBetweenDestinations;
            }
          );

          if (tooCloseToExisting) {
            continue;
          }

          // Check if this connection goes in a different direction from existing connections
          const tooSimilarAngle =
            existingMajorPlaceAngles.some((existingAngle) => {
              const angleDiff = Math.abs(candidate.angle - existingAngle);
              const normalizedDiff = Math.min(
                angleDiff,
                2 * Math.PI - angleDiff
              );
              return normalizedDiff < angleThreshold;
            }) ||
            addedConnections.some((added) => {
              const angleDiff = Math.abs(candidate.angle - added.angle);
              const normalizedDiff = Math.min(
                angleDiff,
                2 * Math.PI - angleDiff
              );
              return normalizedDiff < angleThreshold;
            });

          // Check if destination is too close to already-added destinations
          const tooCloseToAdded = addedConnections.some((added) => {
            const dist = MapCreator.manhattanDistance(
              candidate.coord,
              added.coord
            );
            return dist < minDistanceBetweenDestinations;
          });

          if (tooSimilarAngle || tooCloseToAdded) {
            continue;
          }

          // Find path to this candidate
          const path = MapCreator.findShortestPath(
            config,
            placeCoord,
            candidate.coord,
            tiles
          );

          if (path === undefined) {
            continue;
          }

          // Create the connection edge
          const edge: SpanningEdge = {
            from: place.id,
            to: candidate.place.id,
            path,
          };

          // Create roads along this path (similar to main road creation)
          let previousPlace = place;
          let usedWaypoints = 0;
          const intermediateCoordinates =
            MapCreator.selectIntermediateCoordinates(path, config);

          for (const coordinate of intermediateCoordinates) {
            const key = coordinateKey(coordinate);

            if (occupied.has(key)) {
              // Find existing place at this coordinate
              const existingPlace = places.find(
                (p) => p.x === coordinate.x && p.y === coordinate.y
              );
              if (existingPlace !== undefined) {
                if (existingPlace.type === "somewhere") {
                  const waypointCount =
                    waypointRoadCounts.get(existingPlace.id) ?? 0;

                  if (waypointCount >= 2) {
                    continue;
                  }

                  // Use existing waypoint
                  const road: Road = {
                    id: nextRoadId(),
                    from: previousPlace.id,
                    to: existingPlace.id,
                    description: MapCreator.createRoadDescription(
                      previousPlace,
                      existingPlace
                    ),
                  };

                  roads.push(road);
                  waypointRoadCounts.set(existingPlace.id, waypointCount + 1);

                  if (previousPlace.type === "somewhere") {
                    const prevCount =
                      waypointRoadCounts.get(previousPlace.id) ?? 0;
                    waypointRoadCounts.set(previousPlace.id, prevCount + 1);
                  }

                  usedWaypoints += 1;

                  previousPlace = existingPlace;
                  continue;
                }

                previousPlace = existingPlace;
              }

              continue;
            }

            const waypointId = nextPlaceId("road");
            const waypoint: Place = {
              id: waypointId,
              x: coordinate.x,
              y: coordinate.y,
              type: "somewhere" satisfies PlaceType,
              name: waypointId,
              description: `Road waypoint between ${place.name} and ${candidate.place.name}.`,
              roads: [],
              characters: [],
              items: [],
            };

            addPlace(waypoint);
            placesById.set(waypoint.id, waypoint);
            coordinatesByPlace.set(waypoint.id, coordinate);
            coordinateToPlaces.set(key, waypoint.id);
            occupied.add(key);
            waypointRoadCounts.set(waypoint.id, 0);

            const road: Road = {
              id: nextRoadId(),
              from: previousPlace.id,
              to: waypoint.id,
              description: MapCreator.createRoadDescription(
                previousPlace,
                waypoint
              ),
            };

            roads.push(road);
            waypointRoadCounts.set(waypoint.id, 1);

            if (previousPlace.type === "somewhere") {
              const prevCount =
                waypointRoadCounts.get(previousPlace.id) ?? 0;
              waypointRoadCounts.set(previousPlace.id, prevCount + 1);
            }

            usedWaypoints += 1;

            previousPlace = waypoint;
          }

          let placeCursor = previousPlace;
          let totalUsedWaypoints = usedWaypoints;

          if (usedWaypoints < MIN_WAYPOINTS_PER_ROAD) {
            const requirementResult = MapCreator.ensureWaypointRequirements(
              placeCursor,
              candidate.place,
              MIN_WAYPOINTS_PER_ROAD,
              usedWaypoints,
              config,
              nextRoadId,
              nextPlaceId,
              addPlace,
              coordinateKey,
              occupied,
              coordinatesByPlace,
              coordinateToPlaces,
              waypointRoadCounts,
              placesById,
              (road) => {
                roads.push(road);
              }
            );

            placeCursor = requirementResult.place;
            totalUsedWaypoints = requirementResult.usedWaypoints;
          }

          const adjacencyResult = MapCreator.ensureAdjacencyWithWaypoints(
            placeCursor,
            candidate.place,
            config,
            nextRoadId,
            nextPlaceId,
            addPlace,
            coordinateKey,
            occupied,
            coordinatesByPlace,
            coordinateToPlaces,
            waypointRoadCounts,
            placesById,
            (road) => {
              roads.push(road);
            }
          );

          placeCursor = adjacencyResult.place;
          totalUsedWaypoints += adjacencyResult.addedWaypoints;

          previousPlace = placeCursor;
          usedWaypoints = totalUsedWaypoints;

          const finalRoad: Road = {
            id: nextRoadId(),
            from: previousPlace.id,
            to: candidate.place.id,
            description: MapCreator.createRoadDescription(
              previousPlace,
              candidate.place
            ),
          };

          roads.push(finalRoad);

          if (previousPlace.type === "somewhere") {
            const count = waypointRoadCounts.get(previousPlace.id) ?? 0;
            waypointRoadCounts.set(previousPlace.id, count + 1);
          }

          connections.add(candidate.place.id);
          majorConnections.get(candidate.place.id)?.add(place.id);
          addedConnections.push({
            angle: candidate.angle,
            coord: candidate.coord,
          });

          if (addedConnections.length >= needed) {
            break;
          }
        }
      }
    }
  }

  private static extendPathWithExtraWaypoints(
    currentPlace: Place,
    targetPlace: Place,
    additionalWaypointsNeeded: number,
    config: MapGenerationConfig,
    nextRoadId: () => RoadId,
    nextPlaceId: (label: string) => PlaceId,
    addPlace: (place: Place) => void,
    coordinateKey: (coordinate: Coordinate) => string,
    occupied: Set<string>,
    coordinatesByPlace: Map<PlaceId, Coordinate>,
    coordinateToPlaces: Map<string, PlaceId>,
    waypointRoadCounts: Map<PlaceId, number>,
    placesById: Map<PlaceId, Place>,
    pushRoad: (road: Road) => void
  ): { lastPlace: Place; addedWaypoints: number } {
    let addedWaypoints = 0;
    let placeCursor: Place = currentPlace;
    let coordCursor =
      coordinatesByPlace.get(placeCursor.id) ?? {
        x: placeCursor.x,
        y: placeCursor.y,
      };
    const targetCoord = { x: targetPlace.x, y: targetPlace.y };

    while (addedWaypoints < additionalWaypointsNeeded) {
      const nextCoord = MapCreator.stepTowards(coordCursor, targetCoord);

      if (nextCoord === undefined) {
        break;
      }

      if (nextCoord.x === targetCoord.x && nextCoord.y === targetCoord.y) {
        break;
      }

      const key = coordinateKey(nextCoord);
      const existingPlaceId = coordinateToPlaces.get(key);
      let waypointPlace =
        existingPlaceId !== undefined ? placesById.get(existingPlaceId) : undefined;

      if (waypointPlace !== undefined && waypointPlace.type !== "somewhere") {
        coordCursor = nextCoord;
        continue;
      }

      if (waypointPlace === undefined) {
        if (occupied.has(key)) {
          coordCursor = nextCoord;
          continue;
        }

        const waypointId = nextPlaceId("road");
        const waypoint: Place = {
          id: waypointId,
          x: nextCoord.x,
          y: nextCoord.y,
          type: "somewhere" satisfies PlaceType,
          name: waypointId,
          description: `Supplemental waypoint near (${nextCoord.x}, ${nextCoord.y}).`,
          roads: [],
          characters: [],
          items: [],
        };

        addPlace(waypoint);
        coordinateToPlaces.set(key, waypoint.id);
        waypointRoadCounts.set(waypoint.id, 0);
        waypointPlace = waypoint;
      }

      if (waypointPlace === undefined) {
        coordCursor = nextCoord;
        continue;
      }

      const waypointCount = waypointRoadCounts.get(waypointPlace.id) ?? 0;

      if (waypointCount >= 2) {
        coordCursor = nextCoord;
        continue;
      }

      const road: Road = {
        id: nextRoadId(),
        from: placeCursor.id,
        to: waypointPlace.id,
        description: MapCreator.createRoadDescription(placeCursor, waypointPlace),
      };

      pushRoad(road);

      if (placeCursor.type === "somewhere") {
        const prevCount = waypointRoadCounts.get(placeCursor.id) ?? 0;
        waypointRoadCounts.set(placeCursor.id, prevCount + 1);
      }

      waypointRoadCounts.set(waypointPlace.id, waypointCount + 1);

      placeCursor = waypointPlace;
      coordCursor = nextCoord;
      addedWaypoints += 1;
    }

    return { lastPlace: placeCursor, addedWaypoints };
  }

  private static ensureAdjacencyWithWaypoints(
    currentPlace: Place,
    targetPlace: Place,
    config: MapGenerationConfig,
    nextRoadId: () => RoadId,
    nextPlaceId: (label: string) => PlaceId,
    addPlace: (place: Place) => void,
    coordinateKey: (coordinate: Coordinate) => string,
    occupied: Set<string>,
    coordinatesByPlace: Map<PlaceId, Coordinate>,
    coordinateToPlaces: Map<string, PlaceId>,
    waypointRoadCounts: Map<PlaceId, number>,
    placesById: Map<PlaceId, Place>,
    pushRoad: (road: Road) => void
  ): { place: Place; addedWaypoints: number } {
    let placeCursor = currentPlace;
    let addedWaypoints = 0;
    let safety = config.width * config.height;

    const getCoordinate = (place: Place): Coordinate => {
      return (
        coordinatesByPlace.get(place.id) ?? {
          x: place.x,
          y: place.y,
        }
      );
    };

    const targetCoordinate: Coordinate = {
      x: targetPlace.x,
      y: targetPlace.y,
    };

    while (
      MapCreator.manhattanDistance(
        getCoordinate(placeCursor),
        targetCoordinate
      ) > 1 &&
      safety > 0
    ) {
      const result = MapCreator.extendPathWithExtraWaypoints(
        placeCursor,
        targetPlace,
        1,
        config,
        nextRoadId,
        nextPlaceId,
        addPlace,
        coordinateKey,
        occupied,
        coordinatesByPlace,
        coordinateToPlaces,
        waypointRoadCounts,
        placesById,
        pushRoad
      );

      if (result.addedWaypoints === 0 && result.lastPlace.id === placeCursor.id) {
        break;
      }

      placeCursor = result.lastPlace;
      addedWaypoints += result.addedWaypoints;
      safety -= 1;
    }

    return { place: placeCursor, addedWaypoints };
  }

  private static ensureWaypointRequirements(
    currentPlace: Place,
    targetPlace: Place,
    minimumWaypoints: number,
    currentUsedWaypoints: number,
    config: MapGenerationConfig,
    nextRoadId: () => RoadId,
    nextPlaceId: (label: string) => PlaceId,
    addPlace: (place: Place) => void,
    coordinateKey: (coordinate: Coordinate) => string,
    occupied: Set<string>,
    coordinatesByPlace: Map<PlaceId, Coordinate>,
    coordinateToPlaces: Map<string, PlaceId>,
    waypointRoadCounts: Map<PlaceId, number>,
    placesById: Map<PlaceId, Place>,
    pushRoad: (road: Road) => void
  ): { place: Place; usedWaypoints: number } {
    let usedWaypoints = currentUsedWaypoints;
    let placeCursor = currentPlace;

    if (usedWaypoints < minimumWaypoints) {
      const result = MapCreator.extendPathWithExtraWaypoints(
        placeCursor,
        targetPlace,
        minimumWaypoints - usedWaypoints,
        config,
        nextRoadId,
        nextPlaceId,
        addPlace,
        coordinateKey,
        occupied,
        coordinatesByPlace,
        coordinateToPlaces,
        waypointRoadCounts,
        placesById,
        pushRoad
      );

      placeCursor = result.lastPlace;
      usedWaypoints += result.addedWaypoints;
    }

    const adjacencyResult = MapCreator.ensureAdjacencyWithWaypoints(
      placeCursor,
      targetPlace,
      config,
      nextRoadId,
      nextPlaceId,
      addPlace,
      coordinateKey,
      occupied,
      coordinatesByPlace,
      coordinateToPlaces,
      waypointRoadCounts,
      placesById,
      pushRoad
    );

    placeCursor = adjacencyResult.place;
    usedWaypoints += adjacencyResult.addedWaypoints;

    return {
      place: placeCursor,
      usedWaypoints,
    };
  }

  private static stepTowards(
    current: Coordinate,
    target: Coordinate
  ): Coordinate | undefined {
    if (current.x === target.x && current.y === target.y) {
      return undefined;
    }

    if (current.x !== target.x) {
      return {
        x: current.x + Math.sign(target.x - current.x),
        y: current.y,
      };
    }

    if (current.y !== target.y) {
      return {
        x: current.x,
        y: current.y + Math.sign(target.y - current.y),
      };
    }

    return undefined;
  }

  private static manhattanDistance(a: Coordinate, b: Coordinate): number {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  }
}


