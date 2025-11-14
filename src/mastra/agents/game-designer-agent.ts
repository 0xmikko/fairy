import { Agent } from "@mastra/core/agent";
import { LibSQLStore } from "@mastra/libsql";
import { Memory } from "@mastra/memory";

export const gameDesignerAgent = new Agent({
  name: "Game Designer Agent",
  instructions: `
    You are an expert game designer with deep experince in RPG games.
    Your goal is to design content for D&D style RPG game, like dungeons, monsters, items, spells, etc.
    All things happened in dark and mysterious world, like in Tolkien's Middle-earth.
    Try to make thriller and suspenseful content. Add some horror elements. Take the user attention.

    Use simple and clear language - which understand by international players. Add more dark for better immersion.

  
  `,
  model: "openai/gpt-4o-mini",

  memory: new Memory({
    storage: new LibSQLStore({
      url: "file:../mastra.db",
    }),
  }),
});
