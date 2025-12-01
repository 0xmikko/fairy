import { Graph } from "graphology";
import fs from "fs/promises";
import path from "path";

export class GraphStore {
  private graph: Graph;
  private readonly filePath: string;

  constructor(filePath: string = "data/world.json") {
    this.filePath = path.resolve(process.cwd(), filePath);
    this.graph = new Graph();
  }

  public async load(): Promise<void> {
    try {
      const data = await fs.readFile(this.filePath, "utf-8");
      const json = JSON.parse(data);
      this.graph = new Graph();
      this.graph.import(json);
    } catch (error) {
      // If file doesn't exist, start with empty graph
      // Or if parsing fails, maybe we should throw? 
      // For now, assume new world if load fails.
      this.graph = new Graph();
    }
  }

  public async save(): Promise<void> {
    const data = this.graph.export();
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    await fs.writeFile(this.filePath, JSON.stringify(data, null, 2), "utf-8");
  }

  public getGraph(): Graph {
    return this.graph;
  }
}


