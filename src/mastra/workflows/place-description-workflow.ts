import type { GameMap } from "@core/map";
import type { PlaceId } from "@core/place";
import { monsters } from "@core/monster";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import fs from "fs/promises";
import path from "path";
import { z } from "zod";
import { gameDesignerAgent } from "../agents/game-designer-agent";
import { diffusersTool } from "../tools/diffusers-tool";

const MAX_MAJOR_PLACES_DEBUG = 3;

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
      monster: z
        .object({
          name: z.string(),
          description: z.string(),
          interactionStory: z.string(),
          visualDescription: z.string(),
        })
        .optional(),
      imagePath: z.string().optional(),
    })
  ),
});

/**
 * Generate an image for a place using the diffusers tool
 * Includes the monster in the scene to create a cohesive story
 */
async function generatePlaceImage(
  placeName: string,
  description: string,
  placeId: PlaceId,
  monster?: {
    name: string;
    visualDescription: string;
    interactionStory: string;
  }
): Promise<string> {
  const imagesDir = path.join(process.cwd(), "images");

  // Ensure images directory exists
  await fs.mkdir(imagesDir, { recursive: true });

  try {
    // Create a comprehensive image prompt that includes both place and monster
    // Take first sentence of description for brevity
    const firstSentence = description.split(".")[0];

    let imagePrompt: string;

    // Add monster to the scene if present - make it the focal point of the story
    if (monster) {
      // Create a story-driven image prompt that prominently features the monster
      // The monster should be clearly visible and integrated into the scene
      imagePrompt = `${placeName}, ${firstSentence}. Prominently featured in the scene: ${monster.name}, ${monster.visualDescription}. The monster is the main focus of this encounter, creating tension and narrative. Dark fantasy atmosphere, detailed composition, dramatic lighting, RPG game art style, cinematic framing`;
    } else {
      // Fallback if no monster - still atmospheric
      imagePrompt = `${placeName}, ${firstSentence}. Dark fantasy atmosphere, detailed, atmospheric lighting, RPG game art style`;
    }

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
      monster?: {
        name: string;
        description: string;
        interactionStory: string;
        visualDescription: string;
      };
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

      // Select a random monster from available monsters
      const randomMonster =
        monsters[Math.floor(Math.random() * monsters.length)];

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

      // Add monster generation prompt
      const monsterPrompt = `
      
<monster_encounter>
A ${randomMonster.name} (${randomMonster.description}) is present at this location. This monster encounter must maximize player engagement and time spent.

Generate a compelling monster encounter with:

1. **Monster Name**: Use "${randomMonster.name}" or create a unique variant/individual name that fits the location
2. **Monster Description**: A vivid 2-3 sentence description of how this monster appears in this specific location. Include physical details, behavior, and atmosphere.
3. **Interaction Story**: A detailed, engaging story (3-5 sentences) describing HOW the monster wants to interact with players. This is CRITICAL for engagement.

The interaction story should follow these engagement principles:
- Create CHOICES: The monster should offer players meaningful decisions (negotiate, fight, solve puzzle, trade, play games, etc.)
- Build SUSPENSE: Don't immediately attack - create intrigue, mystery, or social interaction first
- Offer REWARDS: Hint at potential rewards (treasure, information, safe passage, power) for successful interaction
- Create CONSEQUENCES: Show what happens based on player choices (both positive and negative outcomes)
- Add DEPTH: Give the monster personality, motivation, or a unique hook (guarding something, playing a game, asking for help, testing players, etc.)

Examples of engaging interaction patterns from successful RPG encounters:
- A wizard appears and offers a deal: "Drink from this bottle and I'll make you rich" (with a bottle labeled "POISON" floating in air)
- A dragon sleeps near a treasure chest - players must decide: wake it for combat, sneak past, or try to negotiate
- Four creatures approach asking "Are you Gloks?" and demand money - players can pay, refuse, or fight
- A creature offers to play dice: "If I win, I'll swallow you. If you win, I'll show you the treasure door"
- A monster guards a secret door behind darkness - players must discover it through exploration
- A creature asks a riddle for 300 coins - wrong answer loses money, correct answer gains treasure

4. **Visual Description**: A detailed description (2-3 sentences) for image generation. This is CRITICAL - the monster MUST be clearly visible and prominent in the generated image. Describe:
   - The monster's physical appearance, size, and distinctive features
   - The monster's pose and position in the scene (foreground, center, guarding something, etc.)
   - How the monster relates to the location (guarding treasure, blocking path, observing from shadows, etc.)
   - The mood and atmosphere created by the monster's presence
   - Any visual elements that hint at the interaction story (gestures, objects, expressions)
   
   IMPORTANT: Write the visual description so the monster is the FOCAL POINT of the image. Use phrases like "prominently featured", "clearly visible", "in the foreground", "dominating the scene" to ensure the monster appears in the generated picture. The image should tell a story - showing both the place AND the monster together.

Remember: The goal is TIME SPENT. Create an encounter that makes players want to explore all options, think about consequences, and engage deeply with the monster rather than immediately fighting. The image must show the monster clearly so players can see what they're encountering.
</monster_encounter>`;

      console.log(
        `\n${"  ".repeat(depth)}Processing: [${place.x},${place.y}] ${place.type} (${place.name})`
      );
      console.log("DEBUG - Prompt:", prompt + monsterPrompt);

      try {
        const response = await agent.generate(
          [
            {
              role: "user",
              content: [
                { type: "text" as const, text: prompt + monsterPrompt },
              ],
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
                  monster: {
                    type: "object" as const,
                    properties: {
                      name: {
                        type: "string" as const,
                        description:
                          "The name of the monster (use the provided monster name or create a variant)",
                      },
                      description: {
                        type: "string" as const,
                        description:
                          "A vivid 2-3 sentence description of how the monster appears in this location",
                      },
                      interactionStory: {
                        type: "string" as const,
                        description:
                          "A detailed 3-5 sentence story describing how the monster wants to interact with players, including choices, suspense, rewards, and consequences",
                      },
                      visualDescription: {
                        type: "string" as const,
                        description:
                          "A detailed 2-3 sentence description for image generation, describing appearance, pose, environment, lighting, and mood",
                      },
                    },
                    required: [
                      "name" as const,
                      "description" as const,
                      "interactionStory" as const,
                      "visualDescription" as const,
                    ],
                    additionalProperties: false as const,
                  },
                },
                required: [
                  "name" as const,
                  "description" as const,
                  "character" as const,
                  "monster" as const,
                ],
                additionalProperties: false as const,
              },
            },
            modelSettings: { temperature: 1.8 },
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
          monster: {
            name: string;
            description: string;
            interactionStory: string;
            visualDescription: string;
          };
        };

        // Add name to used names
        usedNames.add(result.name);

        console.log(`${"  ".repeat(depth)}✓ Generated: "${result.name}"`);
        console.log(`${"  ".repeat(depth)}  ${result.description}`);
        console.log(`${"  ".repeat(depth)}  👤 ${result.character}`);
        console.log(
          `${"  ".repeat(depth)}  👹 Monster: ${result.monster.name}`
        );
        console.log(`${"  ".repeat(depth)}     ${result.monster.description}`);
        console.log(
          `${"  ".repeat(depth)}     Interaction: ${result.monster.interactionStory.substring(0, 100)}...`
        );

        // Generate image with monster included
        let imagePath: string | undefined;
        try {
          imagePath = await generatePlaceImage(
            result.name,
            result.description,
            place.id,
            result.monster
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
          monster: result.monster,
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
          monster: {
            name: "Unknown Threat",
            description:
              "Something dangerous lurks in the shadows, watching and waiting.",
            interactionStory:
              "The creature remains hidden, observing the players. It will reveal itself when the time is right, testing their courage and wisdom before making its move.",
            visualDescription:
              "Dark shadows and ominous presence, barely visible threat lurking in the background, mysterious and foreboding atmosphere",
          },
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
