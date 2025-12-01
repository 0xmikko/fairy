import { GraphStore } from "@utils/graph-store";
import { MapRepository } from "../game/map.repository";
import { PlaceDescriptionGenerator, type PlaceGenerationContext } from "../game/place-description.generator";
import type { PlaceId } from "@core/place";
import fs from "fs/promises";
import path from "path";

interface PlaceGenerationState {
  readonly processedPlaceIds: PlaceId[];
  readonly usedNames: string[];
  readonly journeyPath: string[];
}

const STATE_FILE = path.join(process.cwd(), ".place-generation-state.json");

/**
 * Load the place generation state from disk
 */
async function loadState(): Promise<PlaceGenerationState> {
  try {
    const data = await fs.readFile(STATE_FILE, "utf-8");
    return JSON.parse(data) as PlaceGenerationState;
  } catch (error) {
    // File doesn't exist or is invalid - return empty state
    return {
      processedPlaceIds: [],
      usedNames: [],
      journeyPath: [],
    };
  }
}

/**
 * Save the place generation state to disk
 */
async function saveState(state: PlaceGenerationState): Promise<void> {
  await fs.writeFile(STATE_FILE, JSON.stringify(state, null, 2), "utf-8");
}

/**
 * Update a place in the database with new description and name
 */
async function updatePlaceInDatabase(
  repository: MapRepository,
  store: GraphStore,
  placeId: PlaceId,
  name: string,
  description: string
): Promise<void> {
  // Access graph directly via store to update attributes
  const graph = store.getGraph();
  if (graph.hasNode(placeId)) {
     graph.mergeNodeAttributes(placeId, {
       name,
       description
     });
     await store.save();
  } else {
     throw new Error(`Place ${placeId} not found in graph`);
  }
}

/**
 * Main script function
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const forward = args.includes("forward");

  console.log("\n=== Place Description Generator ===");
  console.log(`Mode: ${forward ? "FORWARD (next place)" : "REGENERATE (current place)"}\n`);

  // Initialize Graph Store
  const store = new GraphStore();
  await store.load();
  
  const repository = new MapRepository(store);

  try {
    // Load the map from database
    console.log("Loading map from database...");
    const map = await repository.loadGeneratedMap();

    if (map === undefined) {
      console.error("❌ No map found in database. Please generate a map first.");
      process.exit(1);
    }

    console.log(`✓ Loaded map with ${map.places.length} places`);

    // Load generation state
    const state = await loadState();
    const processedPlaceIds = new Set<PlaceId>(state.processedPlaceIds);
    const usedNames = new Set<string>(state.usedNames);
    const journeyPath = [...state.journeyPath];

    console.log(`Current state: ${processedPlaceIds.size} places processed\n`);

    // Initialize generator
    const generator = new PlaceDescriptionGenerator();

    // Determine which place to process
    let placeToProcess;

    if (forward) {
      // Move to next place
      placeToProcess = generator.findNextPlace(map, processedPlaceIds);
      
      if (placeToProcess === undefined) {
        console.log("🎉 All places have been processed!");
        process.exit(0);
      }

      console.log(`Moving forward to next place: ${placeToProcess.name} (${placeToProcess.id})`);
    } else {
      // Regenerate current place
      placeToProcess = generator.getCurrentPlace(map, processedPlaceIds);

      if (placeToProcess === undefined) {
        console.error("❌ Could not determine current place");
        process.exit(1);
      }

      console.log(`Regenerating current place: ${placeToProcess.name} (${placeToProcess.id})`);
      
      // Remove from processed set to regenerate
      processedPlaceIds.delete(placeToProcess.id);
    }

    // Generate description for the place
    const context: PlaceGenerationContext = {
      map,
      usedNames,
      journeyPath,
    };

    console.log("\nGenerating place description...\n");
    const result = await generator.generatePlaceDescription(placeToProcess, context);

    // Update the database
    console.log("\nUpdating database...");
    await updatePlaceInDatabase(
      repository,
      store,
      result.id,
      result.name,
      result.description
    );
    console.log("✓ Database updated");

    // Update state
    processedPlaceIds.add(result.id);
    usedNames.add(result.name);
    
    const placeInfo = `${result.name} - ${result.description} (Encountered: ${result.character})`;
    journeyPath.push(placeInfo);

    // Save state
    const newState: PlaceGenerationState = {
      processedPlaceIds: Array.from(processedPlaceIds),
      usedNames: Array.from(usedNames),
      journeyPath,
    };
    await saveState(newState);
    console.log("✓ State saved");

    // Summary
    console.log("\n=== Summary ===");
    console.log(`Place: ${result.name}`);
    console.log(`Description: ${result.description}`);
    console.log(`Character: ${result.character}`);
    console.log(`Monster: ${result.monster.name}`);
    console.log(`Progress: ${processedPlaceIds.size}/${map.places.length} places`);
    
    if (result.imagePath) {
      console.log(`Image: ${result.imagePath}`);
    }

    const nextPlace = generator.findNextPlace(map, processedPlaceIds);
    if (nextPlace) {
      console.log(`\nNext place: ${nextPlace.name} (${nextPlace.id})`);
      console.log(`Run with 'forward' to generate: bun run src/scripts/generate-place.ts forward`);
    } else {
      console.log("\n🎉 This was the last place!");
    }
  } catch (error) {
      console.error("Fatal error:", error);
      process.exit(1);
  }
}

// Run the script
main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
