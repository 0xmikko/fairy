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
  readonly placeRadius?: number;
}

const DEFAULT_DISPLAY_OPTIONS: Required<DisplayOptions> = {
  tileSize: 20,
  padding: 20,
  backgroundColor: "#f5f5f5",
  groundColor: "#8B7355",
  waterColor: "#4A90E2",
  placeColors: {
    outpost: "#FFA500",
    castle: "#8B0000",
    city: "#4169E1",
    somewhere: "#808080",
  },
  roadColor: "#654321",
  roadWidth: 2,
  placeRadius: 4,
};

export class MapDisplay {
  private readonly map: GameMap;
  private readonly options: Required<DisplayOptions>;

  public constructor(map: GameMap, options?: DisplayOptions) {
    this.map = map;
    this.options = { ...DEFAULT_DISPLAY_OPTIONS, ...options };
  }

  public toSVG(): string {
    const { width, height } = this.map.tiles;
    const { tileSize, padding } = this.options;
    const svgWidth = width * tileSize + padding * 2;
    const svgHeight = height * tileSize + padding * 2;

    const svgParts: string[] = [
      `<svg width="${svgWidth}" height="${svgHeight}" xmlns="http://www.w3.org/2000/svg">`,
      `<rect width="${svgWidth}" height="${svgHeight}" fill="${this.options.backgroundColor}"/>`,
    ];

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const tileType = this.map.tiles.tiles[y]?.[x];
        const color =
          tileType === "water"
            ? this.options.waterColor
            : this.options.groundColor;
        const rectX = padding + x * tileSize;
        const rectY = padding + y * tileSize;

        svgParts.push(
          `<rect x="${rectX}" y="${rectY}" width="${tileSize}" height="${tileSize}" fill="${color}" stroke="#333" stroke-width="0.5"/>`,
        );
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
      const radius = this.options.placeRadius;

      svgParts.push(
        `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="${color}" stroke="#000" stroke-width="1"/>`,
      );

      if (place.type === "city" || place.type === "castle") {
        svgParts.push(
          `<text x="${cx}" y="${cy + radius + 12}" text-anchor="middle" font-size="10" fill="#000">${place.name}</text>`,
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
      const svgWidth = width * tileSize + padding * 2;
      const svgHeight = height * tileSize + padding * 2;

      const buffer = await sharp(Buffer.from(svg), {
        density: 72,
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
}
