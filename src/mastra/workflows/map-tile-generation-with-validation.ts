import { createStep, createWorkflow } from "@mastra/core/workflows";
import type { JSONSchema7 } from "json-schema";
import { z } from "zod";
import sharp from "sharp";

const mapConfigSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  maxAttempts: z.number().int().positive().default(3),
});

const tilesSchema = z.object({
  tiles: z.array(z.array(z.enum(["ground", "water"]))),
  attempts: z.number().int().positive().optional(),
  finalScore: z.number().min(0).max(1).optional(),
  scoreReason: z.string().optional(),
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
 * Converts tiles array to PNG image for visual evaluation
 */
async function tilesToImage(
  tiles: Array<Array<"ground" | "water">>,
  scale: number = 10
): Promise<Buffer> {
  const height = tiles.length;
  const width = tiles[0]?.length || 0;

  // Create pixel data (RGBA)
  const pixelData = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    const row = tiles[y];
    if (!row) continue;

    for (let x = 0; x < width; x++) {
      const tile = row[x];
      const idx = (y * width + x) * 4;

      if (tile === "water") {
        // Blue for water
        pixelData[idx] = 30;     // R
        pixelData[idx + 1] = 100; // G
        pixelData[idx + 2] = 200; // B
        pixelData[idx + 3] = 255; // A
      } else {
        // Green for ground
        pixelData[idx] = 120;     // R
        pixelData[idx + 1] = 180; // G
        pixelData[idx + 2] = 100; // B
        pixelData[idx + 3] = 255; // A
      }
    }
  }

  // Create image and scale up
  const image = await sharp(Buffer.from(pixelData), {
    raw: {
      width,
      height,
      channels: 4,
    },
  })
    .resize(width * scale, height * scale, {
      kernel: "nearest", // Preserve pixel art look
    })
    .png()
    .toBuffer();

  return image;
}

/**
 * Step 1: Generate tiles using the game designer agent
 */
const generateTiles = createStep({
  id: "generate-tiles",
  description: "Generates map tiles using the game designer agent",
  inputSchema: mapConfigSchema,
  outputSchema: z.object({
    tiles: z.array(z.array(z.enum(["ground", "water"]))),
    imageBuffer: z.any(),
  }),
  execute: async ({ inputData, mastra }) => {
    const { width, height } = inputData;

    if (!mastra) {
      throw new Error("Mastra instance not found");
    }

    const agent = mastra.getAgent("gameDesignerAgent");
    if (!agent) {
      throw new Error("Game designer agent not found");
    }

    const waterMin = Math.floor(width * height * 0.2);
    const prompt = `You are a game designer, your goal is to make a map for RPG. 
There are 2 types of tiles - ground and water. Be creative and draw a river or lake or sea shore.
Generate a map with dimensions ${width} x ${height}, where 'water' will be used not less than ${waterMin} times.
Return a JSON object with a single property "tiles" that contains a 2D array (array of arrays) where each inner array represents a row of tiles.
Each tile must be either "ground" or "water".
The outer array MUST have EXACTLY ${height} rows, and each inner array MUST have EXACTLY ${width} columns.

IMPORTANT: Create clear, recognizable water features like:
- A river flowing across the map (vertical, horizontal, or diagonal)
- A lake or pond (clustered water tiles)
- A coastline or sea shore (water along one edge)

Avoid random scattered water tiles. Water should form coherent, natural-looking features.
Example format: { "tiles": [["ground", "water"], ["ground", "ground"]] }`;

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
      }
    );

    const structured = response.object ?? (response as Record<string, unknown>);
    const generatedTiles = (structured as { tiles?: unknown }).tiles;

    if (!Array.isArray(generatedTiles)) {
      throw new Error("Agent did not return tiles");
    }

    // Create image for visual evaluation
    const imageBuffer = await tilesToImage(generatedTiles, 20);

    return {
      tiles: tilesSchema.parse({ tiles: generatedTiles }).tiles,
      imageBuffer,
    };
  },
});

/**
 * Step 2: Evaluate map visual quality
 */
const evaluateMapQuality = createStep({
  id: "evaluate-map-quality",
  description: "Evaluates map visual quality using vision model",
  inputSchema: z.object({
    tiles: z.array(z.array(z.enum(["ground", "water"]))),
    imageBuffer: z.any(),
    width: z.number(),
    height: z.number(),
  }),
  outputSchema: z.object({
    tiles: z.array(z.array(z.enum(["ground", "water"]))),
    imageBuffer: z.any(),
    qualityScore: z.number().min(0).max(1),
    needsRebuild: z.boolean(),
    feedback: z.string(),
  }),
  execute: async ({ inputData, mastra }) => {
    const { tiles, imageBuffer, width, height } = inputData;

    if (!mastra) {
      throw new Error("Mastra instance not found");
    }

    const agent = mastra.getAgent("gameDesignerAgent");
    if (!agent) {
      throw new Error("Game designer agent not found");
    }

    // Convert image buffer to base64
    const base64Image = imageBuffer.toString("base64");

    const evaluationSchema = {
      type: "object" as const,
      properties: {
        hasNaturalFeatures: {
          type: "boolean" as const,
        },
        featuresDescription: {
          type: "string" as const,
        },
        visualAppeal: {
          type: "number" as const,
        },
        connectivity: {
          type: "number" as const,
        },
        realism: {
          type: "number" as const,
        },
        overallQuality: {
          type: "number" as const,
        },
        needsRebuild: {
          type: "boolean" as const,
        },
        feedback: {
          type: "string" as const,
        },
      },
      required: [
        "hasNaturalFeatures" as const,
        "featuresDescription" as const,
        "visualAppeal" as const,
        "connectivity" as const,
        "realism" as const,
        "overallQuality" as const,
        "needsRebuild" as const,
        "feedback" as const,
      ],
      additionalProperties: false as const,
    };

    const response = await agent.generate(
      [
        {
          role: "user",
          content: [
            {
              type: "text" as const,
              text: `Evaluate this ${width}x${height} game map image.

The map shows a tile-based game world where:
- Light/green areas are GROUND (walkable terrain)
- Dark/blue areas are WATER (rivers, lakes, seas)

Assess:
1. **Natural Features**: Identifiable rivers, lakes, coastlines? Or random water?
2. **Visual Appeal**: Interesting and diverse, or monotonous?
3. **Connectivity**: Ground areas well-connected, or fragmented?
4. **Realism**: Natural-looking features or artificial?
5. **Overall Quality**: Good, playable map?

**Critical**: Set needsRebuild=true if:
- No clear natural features (no river/lake)
- Water appears randomly scattered
- Overall quality below 0.6

Be honest and constructive.`,
            },
            {
              type: "image" as const,
              image: `data:image/png;base64,${base64Image}`,
            },
          ],
        },
      ],
      {
        structuredOutput: {
          schema: evaluationSchema,
        },
      }
    );

    const evaluation = response.object as any;

    console.log(`\n📊 Map Evaluation:`);
    console.log(`   Quality Score: ${evaluation.overallQuality?.toFixed(2)}`);
    console.log(`   Features: ${evaluation.featuresDescription}`);
    console.log(`   Needs Rebuild: ${evaluation.needsRebuild ? "YES" : "NO"}`);
    console.log(`   Feedback: ${evaluation.feedback}\n`);

    return {
      tiles,
      imageBuffer,
      qualityScore: evaluation.overallQuality ?? 0.5,
      needsRebuild: evaluation.needsRebuild ?? false,
      feedback: evaluation.feedback ?? "",
    };
  },
});

/**
 * Step 3: Retry with improved prompt if quality is low
 */
const retryIfNeeded = createStep({
  id: "retry-if-needed",
  description: "Retries map generation if quality is insufficient",
  inputSchema: z.object({
    tiles: z.array(z.array(z.enum(["ground", "water"]))),
    imageBuffer: z.any(),
    qualityScore: z.number(),
    needsRebuild: z.boolean(),
    feedback: z.string(),
    width: z.number(),
    height: z.number(),
    maxAttempts: z.number(),
    currentAttempt: z.number().default(1),
  }),
  outputSchema: tilesSchema,
  execute: async ({ inputData, mastra }) => {
    const {
      tiles,
      qualityScore,
      needsRebuild,
      feedback,
      width,
      height,
      maxAttempts,
      currentAttempt,
    } = inputData;

    // If quality is good enough, return current tiles
    if (!needsRebuild || currentAttempt >= maxAttempts) {
      console.log(
        `✅ Map accepted (attempt ${currentAttempt}/${maxAttempts}, score: ${qualityScore.toFixed(2)})`
      );
      return {
        tiles,
        attempts: currentAttempt,
        finalScore: qualityScore,
        scoreReason: feedback,
      };
    }

    // Retry with improved prompt
    console.log(
      `🔄 Retrying map generation (attempt ${currentAttempt + 1}/${maxAttempts})...`
    );
    console.log(`   Previous feedback: ${feedback}`);

    if (!mastra) {
      throw new Error("Mastra instance not found");
    }

    const agent = mastra.getAgent("gameDesignerAgent");
    if (!agent) {
      throw new Error("Game designer agent not found");
    }

    const waterMin = Math.floor(width * height * 0.2);
    const improvedPrompt = `You are a game designer creating a map for an RPG game. Previous attempt had issues: "${feedback}"

Generate an IMPROVED ${width} x ${height} map with clear, natural water features.

Requirements:
- Use at least ${waterMin} water tiles
- Create ONE CLEAR feature: either a river (flowing line) OR a lake (clustered area) OR a coastline (edge feature)
- Water tiles should be CONNECTED and form recognizable shapes
- Avoid random scattered water pixels

Be bold and creative - make water features obvious and natural-looking.

Return JSON: { "tiles": [[array of ${width} tiles], ... ${height} rows total] }
Each tile: "ground" or "water"`;

    const tilesJsonSchema = buildTilesJsonSchema(width, height);

    const response = await agent.generate(
      [
        {
          role: "user",
          content: improvedPrompt,
        },
      ],
      {
        structuredOutput: {
          schema: tilesJsonSchema,
        },
      }
    );

    const structured = response.object ?? (response as Record<string, unknown>);
    const newTiles = (structured as { tiles?: unknown }).tiles;

    if (!Array.isArray(newTiles)) {
      throw new Error("Agent did not return tiles on retry");
    }

    // Create image for re-evaluation
    const newImageBuffer = await tilesToImage(newTiles, 20);

    // Re-evaluate
    const base64Image = newImageBuffer.toString("base64");
    const evaluationSchema = {
      type: "object" as const,
      properties: {
        overallQuality: { type: "number" as const },
        needsRebuild: { type: "boolean" as const },
        feedback: { type: "string" as const },
      },
      required: ["overallQuality" as const, "needsRebuild" as const, "feedback" as const],
      additionalProperties: false as const,
    };

    const evalResponse = await agent.generate(
      [
        {
          role: "user",
          content: [
            {
              type: "text" as const,
              text: `Quick evaluation: Does this ${width}x${height} map have clear, natural water features? Rate quality 0-1, and say if it needs rebuild.`,
            },
            {
              type: "image" as const,
              image: `data:image/png;base64,${base64Image}`,
            },
          ],
        },
      ],
      {
        structuredOutput: {
          schema: evaluationSchema,
        },
      }
    );

    const newEval = evalResponse.object as any;
    const newQualityScore = newEval.overallQuality ?? 0.5;
    const stillNeedsRebuild = newEval.needsRebuild ?? false;

    // Recursive retry if still bad and attempts remain
    if (stillNeedsRebuild && currentAttempt + 1 < maxAttempts) {
      return retryIfNeeded.execute({
        inputData: {
          tiles: newTiles,
          imageBuffer: newImageBuffer,
          qualityScore: newQualityScore,
          needsRebuild: stillNeedsRebuild,
          feedback: newEval.feedback ?? feedback,
          width,
          height,
          maxAttempts,
          currentAttempt: currentAttempt + 1,
        },
        mastra,
      });
    }

    console.log(
      `✅ Map accepted after retry (attempt ${currentAttempt + 1}/${maxAttempts}, score: ${newQualityScore.toFixed(2)})`
    );

    return {
      tiles: tilesSchema.parse({ tiles: newTiles }).tiles,
      attempts: currentAttempt + 1,
      finalScore: newQualityScore,
      scoreReason: newEval.feedback ?? feedback,
    };
  },
});

/**
 * Map tile generation workflow with visual validation and retry
 */
export const mapTileGenerationWithValidation = createWorkflow({
  id: "map-tile-generation-with-validation",
  inputSchema: mapConfigSchema,
  outputSchema: tilesSchema,
})
  .then(generateTiles)
  .then(async (context) => {
    const { inputData, stepResults } = context;
    const generateResult = stepResults["generate-tiles"];

    return evaluateMapQuality.execute({
      inputData: {
        tiles: generateResult.tiles,
        imageBuffer: generateResult.imageBuffer,
        width: inputData.width,
        height: inputData.height,
      },
      mastra: context.mastra,
    });
  })
  .then(async (context) => {
    const { inputData, stepResults } = context;
    const evaluateResult = stepResults["evaluate-map-quality"];

    return retryIfNeeded.execute({
      inputData: {
        tiles: evaluateResult.tiles,
        imageBuffer: evaluateResult.imageBuffer,
        qualityScore: evaluateResult.qualityScore,
        needsRebuild: evaluateResult.needsRebuild,
        feedback: evaluateResult.feedback,
        width: inputData.width,
        height: inputData.height,
        maxAttempts: inputData.maxAttempts ?? 3,
        currentAttempt: 1,
      },
      mastra: context.mastra,
    });
  });

mapTileGenerationWithValidation.commit();

