import { Mastra } from "@mastra/core/mastra";
import { PinoLogger } from "@mastra/loggers";
import { LibSQLStore } from "@mastra/libsql";
import { mapTileImprovementWorkflow } from "./workflows/map-tile-improvement-workflow";
import { mapTileGenerationWithValidation } from "./workflows/map-tile-generation-with-validation";
import { mapAreaNamingWorkflow } from "./workflows/map-area-naming-workflow";
import { gameDesignerAgent } from "./agents/game-designer-agent";
import {
  toolCallAppropriatenessScorer,
  completenessScorer,
  translationScorer,
} from "./scorers/weather-scorer";

export const mastra = new Mastra({
  workflows: {
    mapTileImprovementWorkflow,
    mapTileGenerationWithValidation,
    mapAreaNamingWorkflow,
  },
  agents: { gameDesignerAgent },
  scorers: {
    toolCallAppropriatenessScorer,
    completenessScorer,
    translationScorer,
  },
  storage: new LibSQLStore({
    // stores observability, scores, ... into memory storage, if it needs to persist, change to file:../mastra.db
    url: ":memory:",
  }),
  logger: new PinoLogger({
    name: "Mastra",
    level: "info",
  }),
  telemetry: {
    // Telemetry is deprecated and will be removed in the Nov 4th release
    enabled: false,
  },
  observability: {
    // Enables DefaultExporter and CloudExporter for AI tracing
    default: { enabled: true },
  },
});
