import { mastra } from "./src/mastra/index";
import { writeFileSync } from "fs";

async function testVisualMapGeneration() {
  console.log("🎨 Testing Map Generation\n");

  try {
    // Note: mapTileGenerationWithValidation has issues with Mastra's workflow chaining
    // Using basic workflow instead
    const workflow = mastra.getWorkflow("mapTileImprovementWorkflow");

    if (!workflow) {
      throw new Error("Workflow not found");
    }

    console.log("✓ Workflow found");
    console.log("\n📐 Generating 21x10 map...\n");

    const run = await workflow.createRunAsync();
    const result = await run.start({
      inputData: {
        width: 21,
        height: 10,
      },
    });

    if (result.status === "failed") {
      throw new Error(`Workflow failed: ${result.error?.message}`);
    }

    if (result.status === "suspended") {
      throw new Error("Workflow was suspended unexpectedly");
    }

    const output = result.result;

    if (!output?.tiles) {
      throw new Error("No tiles returned");
    }

    console.log("\n✅ Map Generation Complete!");

    // Validate dimensions
    const height = output.tiles.length;
    const width = output.tiles[0]?.length || 0;

    console.log(`\n📊 Map Stats:`);
    console.log(`   Dimensions: ${width}x${height}`);

    const waterCount = output.tiles.flat().filter((t) => t === "water").length;
    const groundCount = output.tiles.flat().filter((t) => t === "ground").length;
    const waterPercent = ((waterCount / (waterCount + groundCount)) * 100).toFixed(1);

    console.log(`   Water tiles: ${waterCount} (${waterPercent}%)`);
    console.log(`   Ground tiles: ${groundCount} (${100 - Number(waterPercent)}%)`);

    // Save map as JSON
    writeFileSync(
      "generated-map.json",
      JSON.stringify(
        {
          width,
          height,
          tiles: output.tiles,
        },
        null,
        2
      )
    );

    console.log("\n💾 Map saved to: generated-map.json");

    // Display ASCII representation
    console.log("\n🗺️  Map Preview:");
    output.tiles.forEach((row, i) => {
      const rowStr = row.map((tile) => (tile === "water" ? "💧" : "🟩")).join("");
      console.log(`   ${rowStr}`);
    });

    console.log("\n✨ Test completed successfully!");
    return true;
  } catch (error) {
    console.error("\n❌ Test failed:");
    console.error(error instanceof Error ? error.message : String(error));
    if (error instanceof Error && error.stack) {
      console.error("\nStack trace:");
      console.error(error.stack);
    }
    return false;
  }
}

// Run the test
testVisualMapGeneration()
  .then((success) => {
    process.exit(success ? 0 : 1);
  })
  .catch((error) => {
    console.error("Unexpected error:", error);
    process.exit(1);
  });

