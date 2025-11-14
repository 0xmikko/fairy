import { createStep, createWorkflow } from "@mastra/core/workflows";
import type { JSONSchema7 } from "json-schema";
import { z } from "zod";

const mapConfigSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

const tilesSchema = z.object({
  tiles: z.array(z.array(z.enum(["ground", "water"]))),
});

/**
 * Builds a JSON Schema with specific array dimensions for OpenAI's structured output
 */
const buildTilesJsonSchema = (tileWidth: number, tileHeight: number) => {
  return {
    type: "object" as const,
    properties: {
      tiles: {
        type: "array" as const,
        minItems: tileHeight,
        maxItems: tileHeight,
        items: {
          type: "array" as const,
          minItems: tileWidth,
          maxItems: tileWidth,
          items: {
            type: "string" as const,
            enum: ["ground" as const, "water" as const],
          },
        },
      },
    },
    required: ["tiles" as const],
    additionalProperties: false as const,
  };
};

/**
 * Step 1: Generate tiles using the game designer agent
 */
const generateTiles = createStep({
  id: "generate-tiles",
  description: "Generates map tiles using the game designer agent",
  inputSchema: mapConfigSchema,
  outputSchema: tilesSchema,
  execute: async ({ inputData, mastra }) => {
    const { width, height } = inputData;

    if (!mastra) {
      throw new Error("Mastra instance not found");
    }

    const agent = mastra.getAgent("gameDesignerAgent");
    if (!agent) {
      throw new Error("Game designer agent not found");
    }

    const prompt = `You are a game designer, your goal is to make a map for RPG. 
There are 2 types of tiles - ground and water. Be creative and draw a river or lake or sea shore.
Generate a map with dimensions ${width} x ${height}, where 'water' will be used not less than ${width * height * 0.2} times.
Return a JSON object with a single property "tiles" that contains a 2D array (array of arrays) where each inner array represents a row of tiles.
Each tile must be either "ground" or "water".
The outer array MUST have EXACTLY ${height} rows, and each inner array MUST have EXACTLY ${width} columns.
Example format: { "tiles": [["ground", "water"], ["ground", "ground"]] }`;

    console.log("DEBUG - Prompt:", prompt);

    // Build JSON Schema with exact dimensions
    const tilesJsonSchema = buildTilesJsonSchema(width, height);

    const response = await agent.generate(
      [
        {
          role: "user",
          content: prompt,
        },
      ],
      {
        structuredOutput: {
          schema: tilesJsonSchema,
        },
        modelSettings: { temperature: 1 },
      }
    );

    console.log("DEBUG - Model response:", JSON.stringify(response.object, null, 2));

    const structured = response.object ?? (response as Record<string, unknown>);
    const generatedTiles = (structured as { tiles?: unknown }).tiles;

    if (!Array.isArray(generatedTiles)) {
      throw new Error("Agent did not return tiles");
    }

    // Print tiles as symbols for debug
    const tilesAsSymbols = generatedTiles
      .map((row) => {
        if (!Array.isArray(row)) {
          return "";
        }
        return row
          .map((tile) => (tile === "water" ? "W" : "G"))
          .join("");
      })
      .join("\n");
    console.log("DEBUG - Generated tiles:\n" + tilesAsSymbols);

    // Validate with Zod for type safety
    return {
      tiles: tilesSchema.parse({ tiles: generatedTiles }).tiles,
    };
  },
});

/**
 * Map tile generation workflow
 * Takes map config (dimensions and settings), generates tiles from scratch
 */
export const mapTileImprovementWorkflow = createWorkflow({
  id: "map-tile-improvement-workflow",
  inputSchema: mapConfigSchema,
  outputSchema: tilesSchema,
}).then(generateTiles);

mapTileImprovementWorkflow.commit();
