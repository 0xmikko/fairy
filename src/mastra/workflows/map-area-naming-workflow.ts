import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import type { AreaTileType, Coordinate, TileType } from "@core/map";

const MIN_AREA_SIZE = 4; // Minimum width and height
const TARGET_AREA_COUNT = 8; // Target number of areas to generate

const areaSchema = z.object({
  area: z.string(),
  description: z.string(),
  tileType: z.enum(["ground", "forest", "meadow"]),
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  tiles: z.array(z.object({
    x: z.number().int().nonnegative(),
    y: z.number().int().nonnegative(),
  })),
  color: z.string(),
});

/**
 * Calculate color distance in HSL space
 */
function colorDistance(hue1: number, hue2: number): number {
  // Calculate the shortest angular distance between two hues
  const diff = Math.abs(hue1 - hue2);
  return Math.min(diff, 360 - diff);
}

/**
 * Generate a color for an area that maximizes distance from existing colors
 * Avoids blue hues (180-240) since blue represents water
 */
function generateAreaColor(index: number, existingHues: number[]): string {
  const saturation = 65;
  const lightness = 50;
  
  // Define non-blue ranges (avoiding 180-240)
  const validRanges: Array<{ start: number; end: number }> = [
    { start: 0, end: 180 },    // Red, orange, yellow, green
    { start: 240, end: 360 },  // Purple, magenta, red
  ];
  
  let bestHue = 0;
  let maxMinDistance = 0;
  
  // Try many candidate hues and pick the one with maximum minimum distance from existing colors
  const candidates = 50;
  for (let i = 0; i < candidates; i += 1) {
    // Generate candidate hue using golden angle for good distribution
    const goldenAngle = 137.508;
    let candidateHue = (i * goldenAngle + index * 30) % 360;
    
    // Ensure it's not in the blue range
    if (candidateHue >= 180 && candidateHue <= 240) {
      // Map to valid ranges proportionally
      const blueRangePosition = (candidateHue - 180) / 60; // 0 to 1
      if (blueRangePosition < 0.5) {
        candidateHue = 160 + blueRangePosition * 40; // Map to yellow-green
      } else {
        candidateHue = 250 + (blueRangePosition - 0.5) * 40; // Map to purple
      }
    }
    
    // Calculate minimum distance to any existing color
    let minDistance = 360;
    for (const existingHue of existingHues) {
      const dist = colorDistance(candidateHue, existingHue);
      if (dist < minDistance) {
        minDistance = dist;
      }
    }
    
    // Keep the hue with the maximum minimum distance
    if (minDistance > maxMinDistance) {
      maxMinDistance = minDistance;
      bestHue = candidateHue;
    }
  }
  
  return `hsl(${Math.round(bestHue)}, ${saturation}%, ${lightness}%)`;
}

const inputSchema = z.object({
  mapWidth: z.number().int().positive(),
  mapHeight: z.number().int().positive(),
  tiles: z.array(z.array(z.enum(["ground", "water"]))),
});

const outputSchema = z.object({
  areas: z.array(areaSchema),
});

/**
 * Get all non-water tiles
 */
function getNonWaterTiles(
  tiles: TileType[][],
  mapWidth: number,
  mapHeight: number
): Coordinate[] {
  const nonWaterTiles: Coordinate[] = [];
  for (let y = 0; y < mapHeight; y += 1) {
    for (let x = 0; x < mapWidth; x += 1) {
      const tile = tiles[y]?.[x];
      if (tile === "ground") {
        nonWaterTiles.push({ x, y });
      }
    }
  }
  return nonWaterTiles;
}

/**
 * Check if two areas are neighbors (share at least one edge)
 */
function areNeighbors(
  area1: { tiles: ReadonlyArray<Coordinate> },
  area2: { tiles: ReadonlyArray<Coordinate> }
): boolean {
  for (const tile1 of area1.tiles) {
    for (const tile2 of area2.tiles) {
      const dx = Math.abs(tile1.x - tile2.x);
      const dy = Math.abs(tile1.y - tile2.y);
      if ((dx === 1 && dy === 0) || (dx === 0 && dy === 1)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Get relative position of area2 relative to area1
 */
function getRelativePosition(
  area1: { x: number; y: number; width: number; height: number },
  area2: { x: number; y: number; width: number; height: number }
): "left" | "right" | "top" | "bottom" | "overlap" {
  const center1X = area1.x + area1.width / 2;
  const center1Y = area1.y + area1.height / 2;
  const center2X = area2.x + area2.width / 2;
  const center2Y = area2.y + area2.height / 2;
  
  const dx = center2X - center1X;
  const dy = center2Y - center1Y;
  
  // Check if overlapping
  if (Math.abs(dx) < (area1.width + area2.width) / 2 && 
      Math.abs(dy) < (area1.height + area2.height) / 2) {
    return "overlap";
  }
  
  // Determine primary direction
  if (Math.abs(dx) > Math.abs(dy)) {
    return dx < 0 ? "left" : "right";
  } else {
    return dy < 0 ? "top" : "bottom";
  }
}

/**
 * Generate areas programmatically to cover all non-water tiles
 */
function generateAreasProgrammatically(
  tiles: TileType[][],
  mapWidth: number,
  mapHeight: number
): Array<{
  area: string;
  description: string;
  tileType: AreaTileType;
  x: number;
  y: number;
  width: number;
  height: number;
  tiles: Coordinate[];
  color: string;
}> {
  const nonWaterTiles = getNonWaterTiles(tiles, mapWidth, mapHeight);
  const totalNonWaterTiles = nonWaterTiles.length;
  
  if (totalNonWaterTiles === 0) {
    return [];
  }

  // Shuffle tiles randomly
  const shuffledTiles = [...nonWaterTiles].sort(() => Math.random() - 0.5);
  
  // Calculate target area size
  const targetAreaSize = Math.max(MIN_AREA_SIZE * MIN_AREA_SIZE, Math.floor(totalNonWaterTiles / TARGET_AREA_COUNT));
  
  const areas: Array<{
    area: string;
    description: string;
    tileType: AreaTileType;
    x: number;
    y: number;
    width: number;
    height: number;
    tiles: Coordinate[];
    color: string;
  }> = [];
  
  const usedTiles = new Set<string>();
  const existingHues: number[] = [];
  
  // Generate areas by clustering nearby tiles
  for (let areaIndex = 0; areaIndex < TARGET_AREA_COUNT && shuffledTiles.length > 0; areaIndex += 1) {
    // Find a starting tile that hasn't been used
    let startTile: Coordinate | undefined;
    for (const tile of shuffledTiles) {
      const key = `${tile.x}:${tile.y}`;
      if (!usedTiles.has(key)) {
        startTile = tile;
        break;
      }
    }
    
    if (!startTile) {
      break;
    }
    
    // BFS to collect nearby tiles
    const areaTiles: Coordinate[] = [];
    const queue: Coordinate[] = [startTile];
    const processed = new Set<string>();
    processed.add(`${startTile.x}:${startTile.y}`);
    
    while (queue.length > 0 && areaTiles.length < targetAreaSize * 2) {
      const current = queue.shift();
      if (!current) {
        continue;
      }
      
      const key = `${current.x}:${current.y}`;
      if (usedTiles.has(key)) {
        continue;
      }
      
      areaTiles.push(current);
      usedTiles.add(key);
      
      // Check neighbors
      const neighbors: Coordinate[] = [
        { x: current.x + 1, y: current.y },
        { x: current.x - 1, y: current.y },
        { x: current.x, y: current.y + 1 },
        { x: current.x, y: current.y - 1 },
      ];
      
      for (const neighbor of neighbors) {
        if (
          neighbor.x < 0 ||
          neighbor.x >= mapWidth ||
          neighbor.y < 0 ||
          neighbor.y >= mapHeight
        ) {
          continue;
        }
        
        const neighborTile = tiles[neighbor.y]?.[neighbor.x];
        if (neighborTile !== "ground") {
          continue;
        }
        
        const neighborKey = `${neighbor.x}:${neighbor.y}`;
        if (!processed.has(neighborKey) && !usedTiles.has(neighborKey)) {
          processed.add(neighborKey);
          queue.push(neighbor);
        }
      }
    }
    
    if (areaTiles.length < MIN_AREA_SIZE) {
      // Too small, skip it
      for (const tile of areaTiles) {
        usedTiles.delete(`${tile.x}:${tile.y}`);
      }
      continue;
    }
    
    // Calculate bounds
    const xs = areaTiles.map((t) => t.x);
    const ys = areaTiles.map((t) => t.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    
    // Generate color that maximizes distance from existing colors
    const colorString = generateAreaColor(areaIndex, existingHues);
    
    // Extract hue from the generated color to track it
    const hueMatch = colorString.match(/hsl\((\d+),/);
    if (hueMatch !== null && hueMatch[1] !== undefined) {
      existingHues.push(Number.parseInt(hueMatch[1], 10));
    }
    
    areas.push({
      area: `Area ${areaIndex + 1}`,
      description: "",
      tileType: "ground",
      x: minX,
      y: minY,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
      tiles: areaTiles,
      color: colorString,
    });
  }
  
  // Assign remaining tiles to nearest area
  const remainingTiles = shuffledTiles.filter((tile) => !usedTiles.has(`${tile.x}:${tile.y}`));
  
  for (const tile of remainingTiles) {
    if (areas.length === 0) {
      break;
    }
    
    // Find nearest area
    let nearestAreaIdx = 0;
    let minDistance = Number.POSITIVE_INFINITY;
    
    for (let i = 0; i < areas.length; i += 1) {
      const area = areas[i];
      if (!area || area.tiles.length === 0) {
        continue;
      }
      
      let areaMinDistance = Number.POSITIVE_INFINITY;
      for (const areaTile of area.tiles) {
        const distance = Math.abs(areaTile.x - tile.x) + Math.abs(areaTile.y - tile.y);
        if (distance < areaMinDistance) {
          areaMinDistance = distance;
        }
      }
      
      if (areaMinDistance < minDistance) {
        minDistance = areaMinDistance;
        nearestAreaIdx = i;
      }
    }
    
    const nearestArea = areas[nearestAreaIdx];
    if (nearestArea) {
      nearestArea.tiles.push(tile);
      // Recalculate bounds
      const xs = nearestArea.tiles.map((t) => t.x);
      const ys = nearestArea.tiles.map((t) => t.y);
      nearestArea.x = Math.min(...xs);
      nearestArea.y = Math.min(...ys);
      nearestArea.width = Math.max(...xs) - nearestArea.x + 1;
      nearestArea.height = Math.max(...ys) - nearestArea.y + 1;
    }
  }
  
  return areas;
}

/**
 * Step: Generate areas programmatically and name them with agent
 */
const generateAndNameAreas = createStep({
  id: "generate-and-name-areas",
  description: "Generates areas programmatically and names them with agent",
  inputSchema: inputSchema,
  outputSchema: outputSchema,
  execute: async ({ inputData, mastra }) => {
    if (!mastra) {
      throw new Error("Mastra instance not found");
    }

    const agent = mastra.getAgent("gameDesignerAgent");
    if (!agent) {
      throw new Error("Game designer agent not found");
    }

    const { tiles, mapWidth, mapHeight } = inputData;
    
    // Generate areas programmatically
    console.log("Generating areas programmatically...");
    const generatedAreas = generateAreasProgrammatically(tiles, mapWidth, mapHeight);
    console.log(`Generated ${generatedAreas.length} areas`);
    
    // Calculate total non-water tiles for percentage calculation
    const totalNonWaterTiles = getNonWaterTiles(tiles, mapWidth, mapHeight).length;
    
    // Name each area with agent
    const namedAreas: Array<{
      area: string;
      description: string;
      tileType: AreaTileType;
      x: number;
      y: number;
      width: number;
      height: number;
      tiles: Coordinate[];
      color: string;
    }> = [];
    
    for (let i = 0; i < generatedAreas.length; i += 1) {
      const currentArea = generatedAreas[i];
      if (!currentArea) {
        continue;
      }
      
      // Find neighbors from already-named areas
      const neighbors = namedAreas
        .filter((namedArea) => {
          // Check if this named area is a neighbor of the current area
          return areNeighbors(currentArea, namedArea);
        })
        .map((area) => ({
          name: area.area,
          description: area.description,
          position: getRelativePosition(currentArea, area),
        }));
      
      // Calculate surface percentage
      const surfacePercentage = (currentArea.tiles.length / totalNonWaterTiles) * 100;
      
      // Build prompt with textual neighbor description
      let neighborsDescription = "";
      if (neighbors.length > 0) {
        const neighborTexts = neighbors.map((n) => {
          const positionText = n.position === "left" ? "On the left"
            : n.position === "right" ? "On the right"
            : n.position === "top" ? "To the north"
            : n.position === "bottom" ? "To the south"
            : "Nearby";
          return `${positionText} of this area, there are lands called "${n.name}", which ${n.description}`;
        });
        neighborsDescription = `\n\nSurrounding this area:\n${neighborTexts.join('\n')}`;
      } else {
        neighborsDescription = "\n\nThis area has no neighboring named areas yet.";
      }
      
      // Build list of already used names
      const usedNames = namedAreas.map((a) => a.area);
      const usedNamesText = usedNames.length > 0
        ? `\n\nIMPORTANT: These area names are already used on this map - DO NOT use any of these names:\n- ${usedNames.join('\n- ')}`
        : "";
      
      const prompt = `You are naming a game map area. This area covers ${surfacePercentage.toFixed(1)}% of the non-water surface of the map.${neighborsDescription}${usedNamesText}

Provide:
1. A creative, fantasy-themed name for this area (e.g., "Dark Forest", "Crystal Lake", "Ancient Ruins", "Misty Mountains", "Golden Plains")
2. A vivid description (2-3 sentences): Describe the terrain, atmosphere, notable features, and what makes this area unique. Be imaginative and evocative.
3. A terrain type: "ground" (basic terrain), "forest" (wooded areas), or "meadow" (grassy/open areas)

Be creative and make the name UNIQUE and different from any already-used names!`;

      const namingSchema = {
        type: "object" as const,
        properties: {
          area: {
            type: "string" as const,
            description: "A creative, fantasy-themed name for this area",
          },
          description: {
            type: "string" as const,
            description: "A vivid, creative description of this area (2-3 sentences)",
          },
          tileType: {
            type: "string" as const,
            enum: ["ground", "forest", "meadow"],
            description: "The terrain type",
          },
        },
        required: ["area" as const, "description" as const, "tileType" as const],
        additionalProperties: false as const,
      };
      
      try {
        console.log(`Naming area ${i + 1}/${generatedAreas.length}: "${currentArea.area}"...`);
        console.log("DEBUG - Prompt:", prompt);
        
        const response = await agent.generate(
          [{ role: "user", content: [{ type: "text" as const, text: prompt }] }],
          { 
            structuredOutput: { schema: namingSchema },
            modelSettings: { temperature: 1 }
          }
        );
        
        console.log("DEBUG - Model response:", JSON.stringify(response.object, null, 2));
        
        const named = response.object as { area: string; description: string; tileType: AreaTileType };
        
        namedAreas.push({
          ...currentArea,
          area: named.area,
          description: named.description,
          tileType: named.tileType,
          // Keep the original color from programmatic generation
        });
        
        console.log(`✓ Named: "${named.area}" (${named.tileType})`);
      } catch (error) {
        console.error(`Error naming area ${i + 1}:`, error);
        // Use default name if naming fails
        namedAreas.push({
          ...currentArea,
          area: currentArea.area,
          description: "A mysterious area in the game world.",
          tileType: "ground",
        });
      }
    }
    
    const validatedAreas = namedAreas.map((area) => areaSchema.parse(area));
    
    return {
      areas: validatedAreas,
    };
  },
});

/**
 * Map area naming workflow
 * Generates areas programmatically and names them with agent
 */
export const mapAreaNamingWorkflow = createWorkflow({
  id: "map-area-naming-workflow",
  inputSchema: inputSchema,
  outputSchema: outputSchema,
}).then(generateAndNameAreas);

mapAreaNamingWorkflow.commit();
