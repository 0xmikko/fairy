import type { GameMap } from "@core/map";
import type { PlaceId } from "@core/place";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import fs from "fs/promises";
import path from "path";
import { z } from "zod";
import { gameDesignerAgent } from "../agents/game-designer-agent";
import { diffusersTool } from "../tools/diffusers-tool";

const MAX_MAJOR_PLACES_DEBUG = 3;

const placeDescriptionSchema = z.object({
  name: z
    .string()
    .describe(
      "The name of the place (e.g., 'The Whispering Oak Tavern' or 'Somewhere near the Ancient Ruins')"
    ),
  description: z
    .string()
    .describe("A vivid D&D-style description of the place (2-3 sentences)"),
  character: z
    .string()
    .describe(
      "A character present at this location with an action they are performing (e.g., 'A weathered merchant examining ancient maps' or 'A hooded ranger sharpening their blade')"
    ),
});

const inputSchema = z.object({
  map: z.any().describe("The game map with places, roads, and areas"),
});

const outputSchema = z.object({
  updatedPlaces: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string(),
      character: z.string(),
      imagePath: z.string().optional(),
    })
  ),
});

/**
 * Generate an image for a place using the diffusers tool
 */
async function generatePlaceImage(
  placeName: string,
  description: string,
  placeId: PlaceId
): Promise<string> {
  const imagesDir = path.join(process.cwd(), "images");

  // Ensure images directory exists
  await fs.mkdir(imagesDir, { recursive: true });

  try {
    // Create a concise prompt for image generation
    // Take first sentence of description for brevity
    const firstSentence = description.split(".")[0];
    const imagePrompt = `${placeName}, ${firstSentence}`;

    console.log(`  🎨 Generating image with prompt: "${imagePrompt}"`);

    // Parse input through schema to apply defaults
    const input = diffusersTool.inputSchema.parse({
      prompt: imagePrompt,
    });

    // Call the tool's execute function directly
    const result = await (
      diffusersTool.execute as (args: { context: typeof input }) => Promise<{
        imageUrl: string;
        model: string;
        prompt: string;
      }>
    )({
      context: input,
    });

    // Save the image
    const base64Data = result.imageUrl.replace(/^data:image\/\w+;base64,/, "");
    const imageBuffer = Buffer.from(base64Data, "base64");
    const filename = `place-${placeId}.png`;
    const filepath = path.join(imagesDir, filename);

    await fs.writeFile(filepath, imageBuffer);

    console.log(`  ✓ Image saved: ${filename}`);
    return filepath;
  } catch (error) {
    console.error(`  ❌ Image generation failed:`, error);
    // Fallback: save description as text file
    const filename = `place-${placeId}.txt`;
    const filepath = path.join(imagesDir, filename);
    await fs.writeFile(filepath, `${placeName}\n\n${description}`, "utf-8");
    console.log(`  📸 Fallback: saved description as ${filename}`);
    return filepath;
  }
}

const generatePlaceDescriptions = createStep({
  id: "generate-place-descriptions",
  description:
    "Traverse the graph and generate D&D-style descriptions for places",
  inputSchema: inputSchema,
  outputSchema: outputSchema,
  execute: async ({ inputData, mastra }) => {
    const map = inputData.map as GameMap;
    const agent = gameDesignerAgent;

    console.log("\n=== Generating Place Descriptions ===");

    const updatedPlaces: Array<{
      id: string;
      name: string;
      description: string;
      character: string;
      imagePath?: string;
    }> = [];

    const usedNames = new Set<string>();
    const visited = new Set<PlaceId>();
    let majorPlacesProcessed = 0;

    // Start from the outpost
    const startPlace = map.places[0];
    if (!startPlace) {
      return { updatedPlaces: [] };
    }

    // Recursive traversal function
    const processPlace = async (
      placeId: PlaceId,
      pathContext: string[],
      depth: number
    ): Promise<void> => {
      // Check if we've reached the debug limit for major places
      if (majorPlacesProcessed >= MAX_MAJOR_PLACES_DEBUG) {
        console.log(
          `\n⚠️  Reached debug limit of ${MAX_MAJOR_PLACES_DEBUG} major places. Stopping traversal.`
        );
        return;
      }

      if (visited.has(placeId)) {
        return;
      }

      visited.add(placeId);

      const place = map.places.find((p) => p.id === placeId);
      if (!place) {
        return;
      }

      // Check if it's a major place (city/castle/outpost)
      const isMajorPlace =
        place.type === "city" ||
        place.type === "castle" ||
        place.type === "outpost";

      // Skip if we've reached limit and this is a major place
      if (isMajorPlace && majorPlacesProcessed >= MAX_MAJOR_PLACES_DEBUG) {
        return;
      }

      // Find which area this place is in
      const area = map.areas.find((a) =>
        a.tiles.some((tile) => tile.x === place.x && tile.y === place.y)
      );

      const areaContext = area
        ? `in the ${area.area}, ${area.description}`
        : "in an uncharted region";

      // Build journey context
      const journeyContext =
        pathContext.length > 0
          ? `\n\nJourney so far:\n${pathContext.slice(-3).join("\n")}`
          : "\n\nThis is the starting point of the journey.";

      // Build list of used names
      const usedNamesText =
        usedNames.size > 0
          ? `\n\nIMPORTANT: These names are already used - DO NOT reuse them:\n- ${Array.from(usedNames).join("\n- ")}`
          : "";

      // Generate appropriate prompt based on place type
      let prompt = "";
      if (place.type === "somewhere") {
        prompt = `You are describing a waypoint along a fantasy adventure route. This location is ${areaContext}.${journeyContext}${usedNamesText}

Generate:
1. A descriptive name starting with "Somewhere" (e.g., "Somewhere by the Ancient Oak", "Somewhere near the Misty Falls")
2. A brief D&D-style description (1-2 sentences): Describe what travelers would see here - landmarks, terrain features, atmosphere.
3. A character present here with an action: Describe a traveler, NPC, or creature at this location and what they are currently doing. Make it feel like an RPG encounter (e.g., "A weary pilgrim resting by a moss-covered stone", "A mysterious figure sketching runes in the dirt").

Keep it atmospheric and evocative, like a dungeon master narrating to players entering a new area.`;
      } else {
        const placeType =
          place.type === "outpost"
            ? "frontier outpost"
            : place.type === "castle"
              ? "castle fortress"
              : "city";

        prompt = `You are describing a ${placeType} in a fantasy world. This ${place.type} is ${areaContext}.${journeyContext}${usedNamesText}

Generate:
1. A proper fantasy name for this ${place.type} (e.g., "Ironhold Castle", "Silverwind City", "Thornwatch Outpost")
2. A vivid D&D-style description (2-3 sentences): Describe the ${place.type}'s appearance, atmosphere, what makes it unique, who lives here, its role in the region.
3. A character with an action: Describe a notable NPC or inhabitant at this location and what they are doing. Make it feel like an RPG quest giver or important character (e.g., "A grizzled captain organizing guard patrols", "An elderly sage consulting ancient tomes in the library", "A mysterious hooded merchant hawking rare wares").

Write like a dungeon master narrating to players. Be creative and immersive!`;
      }

      prompt +=
        ". Add dark and mysterious atmosphere, somewhere with horrors. Like in Tolkien's Middle-earth.";

      console.log(
        `\n${"  ".repeat(depth)}Processing: [${place.x},${place.y}] ${place.type} (${place.name})`
      );
      console.log("DEBUG - Prompt:", prompt);

      try {
        const response = await agent.generate(
          [
            {
              role: "user",
              content: [{ type: "text" as const, text: prompt }],
            },
          ],
          {
            structuredOutput: {
              schema: {
                type: "object" as const,
                properties: {
                  name: {
                    type: "string" as const,
                    description: "The name of the place",
                  },
                  description: {
                    type: "string" as const,
                    description: "A D&D-style description",
                  },
                  character: {
                    type: "string" as const,
                    description:
                      "A character present at this location with an action they are performing",
                  },
                },
                required: [
                  "name" as const,
                  "description" as const,
                  "character" as const,
                ],
                additionalProperties: false as const,
              },
            },
            modelSettings: { temperature: 1 },
          }
        );

        console.log(
          "DEBUG - Model response:",
          JSON.stringify(response.object, null, 2)
        );

        const result = response.object as {
          name: string;
          description: string;
          character: string;
        };

        // Add name to used names
        usedNames.add(result.name);

        console.log(`${"  ".repeat(depth)}✓ Generated: "${result.name}"`);
        console.log(`${"  ".repeat(depth)}  ${result.description}`);
        console.log(`${"  ".repeat(depth)}  👤 ${result.character}`);

        // Generate image
        let imagePath: string | undefined;
        try {
          imagePath = await generatePlaceImage(
            result.name,
            result.description,
            place.id
          );
        } catch (imageError) {
          console.error(
            `${"  ".repeat(depth)}  ⚠️  Image generation failed:`,
            imageError
          );
        }

        updatedPlaces.push({
          id: place.id,
          name: result.name,
          description: result.description,
          character: result.character,
          imagePath,
        });

        // Update path context
        const placeInfo = `${result.name} - ${result.description} (Encountered: ${result.character})`;
        pathContext.push(placeInfo);

        // Increment counter for major places
        if (isMajorPlace) {
          majorPlacesProcessed += 1;
          console.log(
            `${"  ".repeat(depth)}  [${majorPlacesProcessed}/${MAX_MAJOR_PLACES_DEBUG} major places processed]`
          );
        }
      } catch (error) {
        console.error(
          `${"  ".repeat(depth)}  ❌ Error generating description:`,
          error
        );
        updatedPlaces.push({
          id: place.id,
          name: place.name,
          description: place.description,
          character: "A shadowy figure watches from the distance",
        });
      }

      // Check again before continuing to children
      if (majorPlacesProcessed >= MAX_MAJOR_PLACES_DEBUG) {
        return;
      }

      // Get connected roads
      const connectedRoads = map.roads.filter(
        (road) => road.from === placeId || road.to === placeId
      );

      // Traverse to connected places
      for (const road of connectedRoads) {
        const nextPlaceId = road.from === placeId ? road.to : road.from;
        if (
          !visited.has(nextPlaceId) &&
          majorPlacesProcessed < MAX_MAJOR_PLACES_DEBUG
        ) {
          await processPlace(nextPlaceId, [...pathContext], depth + 1);
        }
      }
    };

    // Start traversal
    await processPlace(startPlace.id, [], 0);

    console.log("\n=== Description Generation Complete ===");
    console.log(`Total places processed: ${updatedPlaces.length}`);
    console.log(
      `Major places processed: ${majorPlacesProcessed}/${MAX_MAJOR_PLACES_DEBUG}`
    );

    return { updatedPlaces };
  },
});

export const placeDescriptionWorkflow = createWorkflow({
  id: "place-description-workflow",
  inputSchema: inputSchema,
  outputSchema: outputSchema,
}).then(generatePlaceDescriptions);

placeDescriptionWorkflow.commit();
