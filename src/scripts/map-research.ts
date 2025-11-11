import { DEFAULT_MAP_GENERATION_CONFIG } from "@core/map";
import { MapCreator } from "../game/map.creator";
import { MapDisplay } from "../game/map.display";

async function main(): Promise<void> {
  console.log("Creating map...");
  const creator = new MapCreator(DEFAULT_MAP_GENERATION_CONFIG);
  const map = creator.getMap();

  console.log(`Map created: ${map.tiles.width}x${map.tiles.height}`);
  console.log(`Places: ${map.places.length}`);
  console.log(`Roads: ${map.roads.length}`);

  const display = new MapDisplay(map);

  console.log("Saving PNG...");
  await display.savePNG("map.png");
  console.log("PNG saved to map.png");

  console.log("Saving JSON...");
  await display.saveJSON("map.json");
  console.log("JSON saved to map.json");

  console.log("Done!");
}

main().catch((error) => {
  console.error("Error:", error);
  process.exit(1);
});
