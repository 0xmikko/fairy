import { Graph } from "graphology";
import type { Character, CharacterId, Spell } from "@core/character";
import type { InventoryItem, InventoryItemId } from "@core/inventory";
import type { PlaceId, RoadId } from "@core/place";
import { GraphStore } from "@utils/graph-store";

type ItemEffects = Record<string, number>;

interface ItemAttributes extends InventoryItem {
  nodeType: "Item";
  effects?: ItemEffects;
}

interface CharacterAttributes extends Omit<Character, "place" | "inventory" | "spells"> {
  nodeType: "Character";
  spells?: Spell[];
}

export class GameRepository {
  private readonly store: GraphStore;

  public constructor(store: GraphStore) {
    this.store = store;
  }

  private get graph(): Graph {
    return this.store.getGraph();
  }

  public async addCharacter(character: Character): Promise<void> {
    this.upsertCharacterNode(character);
    this.ensureCharacterLocation(character.id, character.place.id);
    this.replaceCharacterInventory(character);
    await this.store.save();
  }

  public async clearGame(): Promise<void> {
    // Delete nodes of types: Place, Character, Item, Map
    const nodesToDelete: string[] = [];
    this.graph.forEachNode((nodeId, attrs) => {
      if (
        attrs.nodeType === "Place" ||
        attrs.nodeType === "Character" ||
        attrs.nodeType === "Item" ||
        attrs.nodeType === "Map" ||
        attrs.nodeType === "Area"
      ) {
        nodesToDelete.push(nodeId);
      }
    });
    nodesToDelete.forEach((nodeId) => this.graph.dropNode(nodeId));
    await this.store.save();
  }

  public async moveCharacter(characterId: CharacterId, roadId: RoadId): Promise<void> {
    // Find current location edge
    let currentAtEdge: string | undefined;
    this.graph.forEachOutboundEdge(characterId, (edgeId, attrs, _source, _target) => {
      if (attrs.edgeType === "AT") {
        currentAtEdge = edgeId;
      }
    });

    // Find road
    if (!this.graph.hasEdge(roadId)) {
       throw new Error(`Road ${roadId} not found`);
    }
    
    // In Neo4j: MATCH (from)-[road:ROAD { id: $roadId }]->(to:Place)
    // We need to know 'from' and 'to' of the road.
    // And verify character is at 'from'.
    // Assuming the character is at one end of the road.
    
    const source = this.graph.source(roadId);
    const target = this.graph.target(roadId);
    
    // Verify character is at source or target
    // We need to check where the character is currently at.
    // If character is at source, move to target.
    // If character is at target, move to source?
    // Neo4j query:
    // MATCH (character:Character { id: $characterId })-[current:AT]->(from:Place)
    // MATCH (from)-[road:ROAD { id: $roadId }]->(to:Place)
    // MERGE (character)-[:AT]->(to)
    // This implies the road MUST allow travel from 'from' to 'to'.
    // Since we modeled roads as directed edges, we must follow direction?
    // But usually roads are bidirectional. 
    // The Neo4j query strictly follows direction `(from)-[road]->(to)`.
    // So we must be at `source` and move to `target`.
    
    // Check where character is
    // In `currentAtEdge`, target is the place.
    if (!currentAtEdge) throw new Error("Character is not at any place");
    
    const currentPlaceId = this.graph.target(currentAtEdge);
    
    if (currentPlaceId !== source) {
       // Maybe road is bidirectional in implementation logic but stored directed?
       // The Neo4j query `MATCH (from)-[road:ROAD { id: $roadId }]->(to:Place)`
       // It matches a specific road direction.
       // If the road was created as A->B, and we are at B, this query would fail if we try to move B->A?
       // Or maybe we query `(from)-[road]-(to)` (undirected)? 
       // The code was `MATCH (from)-[road:ROAD { id: $roadId }]->(to:Place)`. Arrow is present.
       // So strict direction.
       throw new Error("Character is not at the start of this road segment");
    }
    
    // Move to target
    this.graph.dropEdge(currentAtEdge);
    this.graph.addEdge(characterId, target, { edgeType: "AT" });
    
    await this.store.save();
  }

  public async pickItem(characterId: CharacterId, itemId: InventoryItemId): Promise<void> {
    // MATCH (character)-[:AT]->(place)
    // MATCH (place)-[link:HAS_ITEM]->(item)
    // DELETE link
    // MERGE (character)-[:OWNS]->(item)
    
    // Find where character is
    let placeId: string | undefined;
    this.graph.forEachOutboundEdge(characterId, (edgeId, attrs, _source, target) => {
      if (attrs.edgeType === "AT") placeId = target;
    });
    
    if (!placeId) throw new Error("Character not at any place");
    
    // Find HAS_ITEM edge from place to item
    let hasItemEdge: string | undefined;
    this.graph.forEachOutboundEdge(placeId, (edgeId, attrs, _source, target) => {
       if (attrs.edgeType === "HAS_ITEM" && target === itemId) {
         hasItemEdge = edgeId;
       }
    });
    
    if (!hasItemEdge) throw new Error("Item not found at current place");
    
    this.graph.dropEdge(hasItemEdge);
    this.graph.addEdge(characterId, itemId, { edgeType: "OWNS" });
    
    await this.store.save();
  }

  public async leaveItem(characterId: CharacterId, itemId: InventoryItemId): Promise<void> {
    // MATCH (character)-[:AT]->(place)
    // MATCH (character)-[link:OWNS]->(item)
    // DELETE link
    // MERGE (place)-[:HAS_ITEM]->(item)
    
    let placeId: string | undefined;
    this.graph.forEachOutboundEdge(characterId, (edgeId, attrs, _source, target) => {
      if (attrs.edgeType === "AT") placeId = target;
    });
    
    if (!placeId) throw new Error("Character not at any place");
    
    let ownsEdge: string | undefined;
    this.graph.forEachOutboundEdge(characterId, (edgeId, attrs, _source, target) => {
       if (attrs.edgeType === "OWNS" && target === itemId) {
         ownsEdge = edgeId;
       }
    });
    
    if (!ownsEdge) throw new Error("Character does not own this item");
    
    this.graph.dropEdge(ownsEdge);
    this.graph.addEdge(placeId, itemId, { edgeType: "HAS_ITEM" });
    
    await this.store.save();
  }

  private upsertCharacterNode(character: Character): void {
    if (this.graph.hasNode(character.id)) {
      this.graph.mergeNodeAttributes(character.id, {
        name: character.name,
        description: character.description,
        class: character.class,
        attributes: character.attributes,
        hp: character.hp,
        experience: character.experience,
        gold: character.gold,
        level: character.level,
        spells: character.spells,
      });
    } else {
      this.graph.addNode(character.id, {
        nodeType: "Character",
        id: character.id,
        name: character.name,
        description: character.description,
        class: character.class,
        attributes: character.attributes,
        hp: character.hp,
        experience: character.experience,
        gold: character.gold,
        level: character.level,
        spells: character.spells,
      });
    }
  }

  private ensureCharacterLocation(characterId: CharacterId, placeId: PlaceId): void {
    // Remove existing AT relationships
    const edgesToDelete: string[] = [];
    this.graph.forEachOutboundEdge(characterId, (edgeId, attrs) => {
      if (attrs.edgeType === "AT") edgesToDelete.push(edgeId);
    });
    edgesToDelete.forEach(e => this.graph.dropEdge(e));

    // Add new AT
    if (!this.graph.hasNode(placeId)) {
        // If place doesn't exist in graph yet (loading?), we might error or just add edge if we trust it exists.
        // But `GraphStore` ensures nodes exist.
        throw new Error(`Place ${placeId} does not exist`);
    }
    this.graph.addEdge(characterId, placeId, { edgeType: "AT" });
  }

  private replaceCharacterInventory(character: Character): void {
    // Remove existing OWNS
    const edgesToDelete: string[] = [];
    this.graph.forEachOutboundEdge(character.id, (edgeId, attrs) => {
      if (attrs.edgeType === "OWNS") edgesToDelete.push(edgeId);
    });
    edgesToDelete.forEach(e => this.graph.dropEdge(e));

    // Add items
    for (const item of character.inventory) {
      // Merge Item Node
      if (!this.graph.hasNode(item.id)) {
        this.graph.addNode(item.id, {
           nodeType: "Item",
           id: item.id,
           name: item.name,
           type: item.type,
           effects: item.effects
        });
      } else {
         this.graph.mergeNodeAttributes(item.id, {
           name: item.name,
           type: item.type,
           effects: item.effects
         });
      }
      
      this.graph.addEdge(character.id, item.id, { edgeType: "OWNS" });
    }
  }
  
  // Added for compatibility if needed, or can be removed if not used publicly
  public async runWrite<Result>(work: (graph: Graph) => Promise<Result>): Promise<Result> {
     const result = await work(this.graph);
     await this.store.save();
     return result;
  }
}
