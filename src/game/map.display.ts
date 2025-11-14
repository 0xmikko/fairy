import { writeFile } from "fs/promises";
import type { GameMap } from "@core/map";
import type { PlaceType } from "@core/place";

export interface DisplayOptions {
  readonly tileSize?: number;
  readonly padding?: number;
  readonly backgroundColor?: string;
  readonly groundColor?: string;
  readonly waterColor?: string;
  readonly placeColors?: Record<PlaceType, string>;
  readonly roadColor?: string;
  readonly roadWidth?: number;
  readonly majorPlaceRadius?: number;
  readonly waypointRadius?: number;
  readonly areaColor?: string;
  readonly areaOpacity?: number;
  readonly areaStrokeColor?: string;
  readonly areaStrokeWidth?: number;
  readonly showAreaLabels?: boolean;
  readonly areaLabelFontSize?: number;
  readonly showLegend?: boolean;
  readonly showAreaDescription?: boolean;
}

const DEFAULT_DISPLAY_OPTIONS: Required<DisplayOptions> = {
  tileSize: 20,
  padding: 20,
  backgroundColor: "#f5f5f5",
  groundColor: "#8B7355",
  waterColor: "#4A90E2",
  placeColors: {
    outpost: "#FFA500",
    castle: "#ff4554",
    city: "#4169E1",
    somewhere:  "#999999",
  },
  roadColor: "#999999",
  roadWidth: 2,
  majorPlaceRadius: 6,
  waypointRadius: 4,
  areaColor: "#FFD700",
  areaOpacity: 0.2,
  areaStrokeColor: "#333",
  areaStrokeWidth: 1,
  showAreaLabels: true,
  areaLabelFontSize: 10,
  showLegend: true,
  showAreaDescription: true,
};

export class MapDisplay {
  private readonly map: GameMap;
  private readonly options: Required<DisplayOptions>;

  public constructor(map: GameMap, options?: DisplayOptions) {
    this.map = map;
    this.options = { ...DEFAULT_DISPLAY_OPTIONS, ...options };
  }

  /**
   * Check if a line segment crosses a tile using Bresenham's line algorithm
   */
  private doesRoadCrossTile(
    from: { readonly x: number; readonly y: number },
    to: { readonly x: number; readonly y: number },
    tile: { readonly x: number; readonly y: number }
  ): boolean {
    // Get all tiles the road crosses using Bresenham's algorithm
    const crossedTiles: Array<{ x: number; y: number }> = [];
    
    let x0 = from.x;
    let y0 = from.y;
    const x1 = to.x;
    const y1 = to.y;
    
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    
    while (true) {
      crossedTiles.push({ x: x0, y: y0 });
      
      if (x0 === x1 && y0 === y1) {
        break;
      }
      
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        y0 += sy;
      }
    }
    
    // Check if the target tile is in the crossed tiles
    return crossedTiles.some((t) => t.x === tile.x && t.y === tile.y);
  }

  /**
   * Find the best position for a place label
   * Avoid tiles with places or roads passing through
   */
  private findBestLabelPosition(
    place: { readonly x: number; readonly y: number; readonly id: string },
    radius: number
  ): { x: number; y: number } {
    const { tileSize } = this.options;
    
    // Get all roads connected to this place
    const connectedRoads = this.map.roads.filter(
      (road) => road.from === place.id || road.to === place.id
    );
    
    // Build a set of tiles crossed by roads
    const roadCrossedTiles = new Set<string>();
    for (const road of connectedRoads) {
      const fromPlace = this.map.places.find((p) => p.id === road.from);
      const toPlace = this.map.places.find((p) => p.id === road.to);
      
      if (fromPlace && toPlace) {
        // Check tiles in a small radius around the line
        const minX = Math.min(fromPlace.x, toPlace.x) - 1;
        const maxX = Math.max(fromPlace.x, toPlace.x) + 1;
        const minY = Math.min(fromPlace.y, toPlace.y) - 1;
        const maxY = Math.max(fromPlace.y, toPlace.y) + 1;
        
        for (let x = minX; x <= maxX; x += 1) {
          for (let y = minY; y <= maxY; y += 1) {
            if (this.doesRoadCrossTile(fromPlace, toPlace, { x, y })) {
              roadCrossedTiles.add(`${x}:${y}`);
            }
          }
        }
      }
    }
    
    // Define positions to check: down, right, left, up (in order of preference)
    const offsets = [
      { x: 0, y: radius + 12, tile: { x: place.x, y: place.y + 1 } }, // down
      { x: tileSize / 2 + 5, y: 5, tile: { x: place.x + 1, y: place.y } }, // right
      { x: -(tileSize / 2 + 5), y: 5, tile: { x: place.x - 1, y: place.y } }, // left
      { x: 0, y: -(radius + 5), tile: { x: place.x, y: place.y - 1 } }, // up
    ];
    
    // Check each position for overlapping places and roads
    for (const offset of offsets) {
      const tileKey = `${offset.tile.x}:${offset.tile.y}`;
      
      // Check if there's a place on this tile
      const hasPlace = this.map.places.some(
        (p) => p.x === offset.tile.x && p.y === offset.tile.y
      );
      
      // Check if a road crosses this tile
      const hasRoad = roadCrossedTiles.has(tileKey);
      
      if (!hasPlace && !hasRoad) {
        return { x: offset.x, y: offset.y };
      }
    }
    
    // If all positions have conflicts, try to find the least bad option
    // Prefer positions without places even if they have roads
    for (const offset of offsets) {
      const hasPlace = this.map.places.some(
        (p) => p.x === offset.tile.x && p.y === offset.tile.y
      );
      
      if (!hasPlace) {
        return { x: offset.x, y: offset.y };
      }
    }
    
    // Last resort: default to down
    return { x: 0, y: radius + 12 };
  }

  public toSVG(): string {
    const { width, height } = this.map.tiles;
    const { tileSize, padding } = this.options;
    
    // Calculate legend width if shown (on the right side)
    const legendWidth = this.options.showLegend && this.map.areas.length > 0
      ? 200 // Width for legend on the right
      : 0;
    
    const svgWidth = width * tileSize + padding * 2 + legendWidth;
    const svgHeight = height * tileSize + padding * 2;

    const svgParts: string[] = [
      `<svg width="${svgWidth}" height="${svgHeight}" xmlns="http://www.w3.org/2000/svg">`,
      `<rect width="${svgWidth}" height="${svgHeight}" fill="${this.options.backgroundColor}"/>`,
    ];

    // Create a map to store which tiles belong to areas
    const areaTileMap = new Map<string, string>();
    for (const area of this.map.areas) {
      const areaColor = area.color || this.options.areaColor;
      for (const tile of area.tiles) {
        const tileType = this.map.tiles.tiles[tile.y]?.[tile.x];
        if (tileType !== "water") {
          areaTileMap.set(`${tile.x}:${tile.y}`, areaColor);
        }
      }
    }

    // Render tiles with area colors where applicable
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const tileType = this.map.tiles.tiles[y]?.[x];
        const rectX = padding + x * tileSize;
        const rectY = padding + y * tileSize;

        if (tileType === "water") {
          // Water tiles: always blue
          svgParts.push(
            `<rect x="${rectX}" y="${rectY}" width="${tileSize}" height="${tileSize}" fill="${this.options.waterColor}" stroke="#333" stroke-width="0.5"/>`,
          );
        } else {
          // Ground tiles: use area color with opacity if in an area, otherwise ground color
          const areaColor = areaTileMap.get(`${x}:${y}`);
          if (areaColor) {
            svgParts.push(
              `<rect x="${rectX}" y="${rectY}" width="${tileSize}" height="${tileSize}" fill="${areaColor}" opacity="${this.options.areaOpacity}" stroke="#333" stroke-width="0.5"/>`,
            );
          } else {
        svgParts.push(
              `<rect x="${rectX}" y="${rectY}" width="${tileSize}" height="${tileSize}" fill="${this.options.groundColor}" stroke="#333" stroke-width="0.5"/>`,
        );
          }
        }
      }
    }

    for (const road of this.map.roads) {
      const fromPlace = this.map.places.find((p) => p.id === road.from);
      const toPlace = this.map.places.find((p) => p.id === road.to);

      if (fromPlace !== undefined && toPlace !== undefined) {
        const x1 = padding + fromPlace.x * tileSize + tileSize / 2;
        const y1 = padding + fromPlace.y * tileSize + tileSize / 2;
        const x2 = padding + toPlace.x * tileSize + tileSize / 2;
        const y2 = padding + toPlace.y * tileSize + tileSize / 2;

        svgParts.push(
          `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${this.options.roadColor}" stroke-width="${this.options.roadWidth}"/>`,
        );
      }
    }

    for (const place of this.map.places) {
      const cx = padding + place.x * tileSize + tileSize / 2;
      const cy = padding + place.y * tileSize + tileSize / 2;
      const color = this.options.placeColors[place.type];
      const isMajorPlace = place.type === "city" || place.type === "castle" || place.type === "outpost";
      const isWaypoint = place.type === "somewhere";
      const radius = isMajorPlace
        ? this.options.majorPlaceRadius
        : this.options.waypointRadius;

      if (isMajorPlace) {
        // Major places: filled circle, no border
        svgParts.push(
          `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${color}"/>`,
        );
        
        // Find best position for label (avoid places and roads)
        const labelOffset = this.findBestLabelPosition(
          { x: place.x, y: place.y, id: place.id },
          radius
        );
        svgParts.push(
          `<text x="${cx + labelOffset.x}" y="${cy + labelOffset.y}" text-anchor="middle" font-size="10" fill="#000">${place.name}</text>`,
        );
      } else if (isWaypoint) {
        // Waypoints: solid circle, no border
        svgParts.push(
          `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${color}"/>`,
        );
      }
    }

    // Legend (positioned on the right side)
    if (this.options.showLegend && this.map.areas.length > 0) {
      const mapRight = width * tileSize + padding;
      const legendX = mapRight + 10;
      const legendY = padding;
      const legendBoxWidth = 180;
      const legendItemHeight = 25; // Reduced height since no descriptions
      const legendHeight = this.map.areas.length * legendItemHeight + 30;
      
      // Legend background
      svgParts.push(
        `<rect x="${legendX}" y="${legendY}" width="${legendBoxWidth}" height="${legendHeight}" fill="#FFFFFF" opacity="0.9" stroke="#333" stroke-width="1" rx="5"/>`,
      );
      
      // Legend title
      svgParts.push(
        `<text x="${legendX + legendBoxWidth / 2}" y="${legendY + 18}" text-anchor="middle" font-size="11" font-weight="bold" fill="#000">Areas</text>`,
      );
      
      // Legend items
      for (let i = 0; i < this.map.areas.length; i += 1) {
        const area = this.map.areas[i];
        if (!area) {
          continue;
        }
        
        const itemY = legendY + 35 + i * legendItemHeight;
        const colorBoxSize = 12;
        const colorBoxX = legendX + 10;
        const colorBoxY = itemY - colorBoxSize / 2;
        
        // Color box (solid color, no background mixing)
        svgParts.push(
          `<rect x="${colorBoxX}" y="${colorBoxY}" width="${colorBoxSize}" height="${colorBoxSize}" fill="${area.color || this.options.areaColor}" opacity="${this.options.areaOpacity}" stroke="#333" stroke-width="0.5"/>`,
        );
        
        // Area name only
        const nameX = colorBoxX + colorBoxSize + 8;
        svgParts.push(
          `<text x="${nameX}" y="${itemY + 4}" font-size="9" fill="#000">${area.area}</text>`,
        );
      }
    }

    svgParts.push("</svg>");
    return svgParts.join("\n");
  }

  public async toPNG(): Promise<Buffer> {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const sharpModule = await import("sharp");
      const sharp = sharpModule.default;
      const svg = this.toSVG();
      const { width, height } = this.map.tiles;
      const { tileSize, padding } = this.options;
      
      // Calculate legend width if shown (on the right side)
      const legendWidth = this.options.showLegend && this.map.areas.length > 0
        ? 200
        : 0;
      
      const svgWidth = width * tileSize + padding * 2 + legendWidth;
      const svgHeight = height * tileSize + padding * 2;

      const buffer = await sharp(Buffer.from(svg), {
        density: 300,
      })
        .resize(svgWidth, svgHeight, {
          fit: "contain",
        })
        .png()
        .toBuffer();
      return buffer;
    } catch (error) {
      if (error instanceof Error && error.message.includes("Cannot find module")) {
        throw new Error(
          "PNG generation requires the 'sharp' package. Install it with: bun add sharp\n" +
            "Alternatively, use toSVG() and convert with an external tool.",
        );
      }
      throw error;
    }
  }

  public toJSON(): string {
    return JSON.stringify(this.map, null, 2);
  }

  public toJSONObject(): GameMap {
    return this.map;
  }

  public async saveSVG(filePath: string): Promise<void> {
    const svg = this.toSVG();
    await writeFile(filePath, svg, "utf-8");
  }

  public async savePNG(filePath: string): Promise<void> {
    const png = await this.toPNG();
    await writeFile(filePath, png);
  }

  public async saveJSON(filePath: string): Promise<void> {
    const json = this.toJSON();
    await writeFile(filePath, json, "utf-8");
  }

  /**
   * Prints the map tiles as symbols (G for ground, W for water)
   */
  public printTilesAsSymbols(): string {
    const { width, height } = this.map.tiles;
    const lines: string[] = [];
    
    for (let y = 0; y < height; y += 1) {
      let line = "";
      for (let x = 0; x < width; x += 1) {
        const tile = this.map.tiles.tiles[y]?.[x];
        if (tile === "water") {
          line += "W";
        } else {
          line += "G";
        }
      }
      lines.push(line);
    }
    
    return lines.join("\n");
  }
}
