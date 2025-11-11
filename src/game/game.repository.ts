import type {
  ManagedTransaction,
  Node,
} from "neo4j-driver";

import type { Character, CharacterId, Spell } from "@core/character";
import type { InventoryItem, InventoryItemId } from "@core/inventory";
import type { PlaceId, RoadId } from "@core/place";
import { Neo4jRepository, Neo4jClient } from "@utils/neo4j";

type ItemEffects = Record<string, number>;

interface ItemNodeProperties extends InventoryItem {
  readonly effects?: ItemEffects;
}

interface CharacterNodeProperties
  extends Omit<Character, "place" | "inventory" | "spells"> {
  readonly spells?: Spell[];
  readonly attributes: Character["attributes"];
}

interface CharacterAggregate {
  readonly id: CharacterId;
  readonly name: string;
  readonly description: string;
  readonly class: Character["class"];
  readonly attributes: Character["attributes"];
  readonly hp: number;
  readonly experience: number;
  readonly gold: number;
  readonly level: number;
  readonly inventory: InventoryItem[];
  readonly spells: Spell[];
}

export class GameRepository extends Neo4jRepository {
  public constructor(client: Neo4jClient) {
    super(client);
  }

  public async addCharacter(character: Character): Promise<void> {
    await this.runWrite(async (transaction) => {
      await this.upsertCharacterNode(transaction, character);
      await this.ensureCharacterLocation(transaction, character.id, character.place.id);
      await this.replaceCharacterInventory(transaction, character);
    });
  }

  public async clearGame(): Promise<void> {
    await this.runWrite(async (transaction) => {
      await transaction.run(
        `
        MATCH (node)
        WHERE node:Place OR node:Character OR node:Item OR node:Map
        DETACH DELETE node
        `,
      );
    });
  }

  public async moveCharacter(characterId: CharacterId, roadId: RoadId): Promise<void> {
    await this.runWrite(async (transaction) => {
      await transaction.run(
        `
        MATCH (character:Character { id: $characterId })-[current:AT]->(from:Place)
        MATCH (from)-[road:ROAD { id: $roadId }]->(to:Place)
        DELETE current
        MERGE (character)-[:AT]->(to)
        `,
        {
          characterId,
          roadId,
        },
      );
    });
  }

  public async pickItem(characterId: CharacterId, itemId: InventoryItemId): Promise<void> {
    await this.runWrite(async (transaction) => {
      await transaction.run(
        `
        MATCH (character:Character { id: $characterId })-[:AT]->(place:Place)
        MATCH (place)-[link:HAS_ITEM]->(item:Item { id: $itemId })
        DELETE link
        MERGE (character)-[:OWNS]->(item)
        `,
        {
          characterId,
          itemId,
        },
      );
    });
  }

  public async leaveItem(characterId: CharacterId, itemId: InventoryItemId): Promise<void> {
    await this.runWrite(async (transaction) => {
      await transaction.run(
        `
        MATCH (character:Character { id: $characterId })-[:AT]->(place:Place)
        MATCH (character)-[link:OWNS]->(item:Item { id: $itemId })
        DELETE link
        MERGE (place)-[:HAS_ITEM]->(item)
        `,
        {
          characterId,
          itemId,
        },
      );
    });
  }

  private async upsertCharacterNode(transaction: ManagedTransaction, character: Character): Promise<void> {
    await transaction.run(
      `
      MERGE (character:Character { id: $id })
      SET character.name = $name,
          character.description = $description,
          character.class = $class,
          character.attributes = $attributes,
          character.hp = $hp,
          character.experience = $experience,
          character.gold = $gold,
          character.level = $level,
          character.spells = $spells
      `,
      {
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
      },
    );
  }

  private async ensureCharacterLocation(
    transaction: ManagedTransaction,
    characterId: CharacterId,
    placeId: PlaceId,
  ): Promise<void> {
    await transaction.run(
      `
      MATCH (character:Character { id: $characterId })
      OPTIONAL MATCH (character)-[existing:AT]->(:Place)
      DELETE existing
      `,
      {
        characterId,
      },
    );

    await transaction.run(
      `
      MATCH (character:Character { id: $characterId })
      MATCH (place:Place { id: $placeId })
      MERGE (character)-[:AT]->(place)
      `,
      {
        characterId,
        placeId,
      },
    );
  }

  private async replaceCharacterInventory(
    transaction: ManagedTransaction,
    character: Character,
  ): Promise<void> {
    await transaction.run(
      `
      MATCH (character:Character { id: $characterId })-[relation:OWNS]->(item:Item)
      DELETE relation
      `,
      {
        characterId: character.id,
      },
    );

    for (const item of character.inventory) {
      await transaction.run(
        `
        MERGE (item:Item { id: $itemId })
        SET item.name = $name,
            item.type = $type,
            item.effects = $effects
        WITH item
        MATCH (character:Character { id: $characterId })
        MERGE (character)-[:OWNS]->(item)
        `,
        {
          itemId: item.id,
          name: item.name,
          type: item.type,
          effects: item.effects ?? null,
          characterId: character.id,
        },
      );
    }
  }

  private mapItemNode(node: Node): InventoryItem {
    const properties = node.properties as ItemNodeProperties;

    return {
      id: properties.id,
      name: properties.name,
      type: properties.type,
      effects:
        properties.effects === undefined ? undefined : { ...properties.effects },
    };
  }
}
