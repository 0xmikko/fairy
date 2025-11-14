// Enums for common values
enum ArmorClass {
    Two = 2,
    Three = 3,
    Four = 4,
    Five = 5,
    Six = 6,
    Seven = 7,
    Eight = 8,
  }
  
  enum ItemType {
    Armor = 'Armor',
    Weapon = 'Weapon',
    Other = 'Other',
    Animal = 'Animal',
  }
  
  enum CharacterClass {
    Warrior = 'Warrior',
    Elf = 'Elf',
    Mage = 'Mage',
    Kron = 'Kron',
    Dwarf = 'Dwarf',
  }
  
  enum AbilityScore {
    Strength = 'Strength',
    Dexterity = 'Dexterity',
    Wisdom = 'Wisdom',
    Constitution = 'Constitution',
    Courage = 'Courage',
  }
  
  enum SpellLevel {
    One = 1,
    Two = 2,
    Three = 3,
    Four = 4,
    Five = 5,
    Six = 6,
    Seven = 7,
    Eight = 8,
    Nine = 9,
    Ten = 10,
    Eleven = 11,
    Twelve = 12,
  }
  
  // Base interface for all items
  interface BaseItem {
    name: string;
    price: number;
    type: ItemType;
    notes?: string; // Optional notes or description
  }
  
  // Specific interface for Armor items
  interface Armor extends BaseItem {
    type: ItemType.Armor;
    armorClass: ArmorClass;
  }
  
  // Specific interface for Weapons
  interface Weapon extends BaseItem {
    type: ItemType.Weapon;
    damage: string; // Damage range as string, e.g., '4-9'
    isTwoHanded?: boolean; // Optional flag for two-handed weapons
    isRanged?: boolean; // Optional flag for ranged weapons
  }
  
  // Specific interface for Other items
  interface OtherItem extends BaseItem {
    type: ItemType.Other;
    capacity?: number; // Optional capacity for bags, carts, etc.
  }
  
  // Specific interface for Animals/Mounts
  interface Animal extends BaseItem {
    type: ItemType.Animal;
    riskPoints: string; // RP range as string, e.g., '5-7'
    armorClass: ArmorClass;
    capacity?: number; // Optional bag capacity
  }
  
  // Union type for all item types
  type GameItem = Armor | Weapon | OtherItem | Animal;
  
  // Interface for Ability Score Modifiers (shared for Strength, Dexterity, etc.)
  interface AbilityModifier {
    score: number | string; // e.g., 3 or '4-5'
    modifier: number;
  }
  
  // Interface for To-Hit Table
  interface ToHitEntry {
    targetAC: number;
    toHit: string | number; // e.g., 9 or 'Spell Only'
  }
  
  // Interface for Level-Up Progression
  interface LevelProgression {
    level: number;
    adventurePoints: number;
    spellLevel?: SpellLevel | null; // Null or undefined if no spell at that level
  }
  
  // Interface for Character Class
  interface CharacterClassDefinition {
    class: CharacterClass;
    requirements: Partial<Record<AbilityScore, number>>; // Min scores for primary abilities
    baseRiskPoints: string; // e.g., '7-8'
    allowedArmor: string; // Description of allowed armor
    allowedWeapons: string; // Description of allowed weapons
    bonuses: string[]; // List of bonuses
    levelProgression: LevelProgression[];
    additionalNotes?: string;
  }
  
  // Interface for Spell
  interface Spell {
    level: SpellLevel;
    name: string;
    uses: number | string; // e.g., 5 or '1 fight'
    description: string;
    save?: number; // Optional save DC for dangers
  }
  
  // Data: Armors
  const armors: Armor[] = [
    { name: 'Plate Mail', price: 150, type: ItemType.Armor, armorClass: ArmorClass.Two },
    { name: 'Breastplate', price: 80, type: ItemType.Armor, armorClass: ArmorClass.Three },
    { name: 'Silver Chain', price: 50, type: ItemType.Armor, armorClass: ArmorClass.Four },
    { name: 'Iron Chain', price: 40, type: ItemType.Armor, armorClass: ArmorClass.Five },
    { name: 'Leather-Silver', price: 30, type: ItemType.Armor, armorClass: ArmorClass.Six },
    { name: 'Leather', price: 20, type: ItemType.Armor, armorClass: ArmorClass.Seven },
    { name: 'None', price: 0, type: ItemType.Armor, armorClass: ArmorClass.Eight },
    { name: 'Shield', price: 15, type: ItemType.Armor, armorClass: ArmorClass.Three, notes: 'Improves AC by 1' },
  ];
  
  // Data: Weapons
  const weapons: Weapon[] = [
    { name: 'Two-Handed Sword', price: 35, type: ItemType.Weapon, damage: '4-9', isTwoHanded: true },
    { name: 'Long Sword', price: 20, type: ItemType.Weapon, damage: '2-7' },
    { name: 'Short Sword', price: 15, type: ItemType.Weapon, damage: '1-6' },
    { name: 'Gold Dagger', price: 30, type: ItemType.Weapon, damage: '1-5' },
    { name: 'Silver Dagger', price: 60, type: ItemType.Weapon, damage: '1-6' },
    { name: 'Simple Dagger', price: 3, type: ItemType.Weapon, damage: '1-3' },
    { name: 'Halberd', price: 25, type: ItemType.Weapon, damage: '3-8', isTwoHanded: true },
    { name: 'Spear', price: 7, type: ItemType.Weapon, damage: '2-4' },
    { name: 'War Hammer', price: 6, type: ItemType.Weapon, damage: '1-3' },
    { name: 'Battle Axe', price: 30, type: ItemType.Weapon, damage: '1-9' },
    { name: 'Stone', price: 0, type: ItemType.Weapon, damage: '0-1' },
    { name: 'Big Bow', price: 40, type: ItemType.Weapon, damage: '2-7', isRanged: true, notes: 'Arrows price: 1' },
    { name: 'Short Bow', price: 25, type: ItemType.Weapon, damage: '1-6', isRanged: true, notes: 'Arrows price: 1' },
    { name: 'Crossbow', price: 20, type: ItemType.Weapon, damage: '2-4', isRanged: true, notes: 'Bolts price: 1' },
    { name: 'Sling', price: 15, type: ItemType.Weapon, damage: '1-3', isRanged: true, notes: 'Stones price: 0' },
    { name: 'Sling Lead Shot', price: 1, type: ItemType.Weapon, damage: '1-5', isRanged: true },
    { name: 'Dart', price: 1, type: ItemType.Weapon, damage: '1-3', isRanged: true },
    { name: 'Thrown Axe', price: 5, type: ItemType.Weapon, damage: '2-4', isRanged: true },
    { name: 'Catapult', price: 250, type: ItemType.Weapon, damage: '1-18', isRanged: true, notes: 'Shot price: 20; affects 1-6 monsters' },
  ];
  
  // Data: Other Items
  const otherItems: OtherItem[] = [
    { name: 'Bag', price: 1, type: ItemType.Other, capacity: 200 },
    { name: 'Big Bag', price: 2, type: ItemType.Other, capacity: 400 },
    { name: 'Wine (3L)', price: 3, type: ItemType.Other },
    { name: 'Cart', price: 100, type: ItemType.Other, capacity: 6000 },
    { name: 'Advisor', price: 1000, type: ItemType.Other, notes: 'Answers questions (16% deception chance)' },
    { name: 'Drink Identification', price: 200, type: ItemType.Other, notes: 'Reveals drink contents (16% deception)' },
    { name: 'Stake', price: 2, type: ItemType.Other, notes: 'Kills vampires' },
    { name: 'Lockpick Set', price: 5, type: ItemType.Other, notes: 'Opens chests' },
    { name: 'Pockets', price: 0, type: ItemType.Other, capacity: 100 },
    { name: 'Holy Water', price: 25, type: ItemType.Other, notes: 'Turns werewolves' },
    { name: 'Wolfsbane', price: 50, type: ItemType.Other, notes: 'Turns undead' },
  ];
  
  // Data: Animals
  const animals: Animal[] = [
    { name: 'Mule', price: 25, type: ItemType.Animal, riskPoints: '5-7', armorClass: ArmorClass.Eight, capacity: 1500 },
    { name: 'Horse', price: 50, type: ItemType.Animal, riskPoints: '4-9', armorClass: ArmorClass.Eight, capacity: 1700 },
    { name: 'Warhorse', price: 200, type: ItemType.Animal, riskPoints: '4-9', armorClass: ArmorClass.Five },
  ];
  
  // Data: To-Hit Table
  const toHitTable: ToHitEntry[] = [
    { targetAC: 8, toHit: '9+' },
    { targetAC: 7, toHit: 10 },
    { targetAC: 6, toHit: 11 },
    { targetAC: 5, toHit: 12 },
    { targetAC: 4, toHit: 13 },
    { targetAC: 3, toHit: 14 },
    { targetAC: 2, toHit: 15 },
    { targetAC: 1, toHit: 16 },
    { targetAC: 0, toHit: 17 },
    { targetAC: -1, toHit: 18 },
    { targetAC: -2, toHit: 18 },
    { targetAC: -3, toHit: 'Spell Only' },
  ];
  
  // Data: Constitution Modifiers for Risk Points
  const constitutionModifiers: AbilityModifier[] = [
    { score: 3, modifier: -3 },
    { score: '4-5', modifier: -2 },
    { score: '6-8', modifier: -1 },
    { score: '9-12', modifier: 0 },
    { score: '13-15', modifier: 1 },
    { score: '16-17', modifier: 2 },
    { score: 18, modifier: 3 },
  ];
  
  // Data: Dexterity Modifiers for AC and Ranged To-Hit
  const dexterityModifiers: AbilityModifier[] = [
    { score: 3, modifier: -3 },
    { score: '4-5', modifier: -2 },
    { score: '6-8', modifier: -1 },
    { score: '9-12', modifier: 0 },
    { score: '13-15', modifier: 1 },
    { score: '16-17', modifier: 2 },
    { score: 18, modifier: 3 },
  ];
  
  // Data: Wisdom Modifiers for Luck Saves
  const wisdomModifiers: AbilityModifier[] = [
    { score: 3, modifier: -3 },
    { score: '4-5', modifier: -2 },
    { score: '6-8', modifier: -1 },
    { score: '9-12', modifier: 0 },
    { score: '13-15', modifier: 1 },
    { score: '16-17', modifier: 2 },
    { score: 18, modifier: 4 },
  ];
  
  // Data: Strength Modifiers for Melee To-Hit
  const strengthModifiers: AbilityModifier[] = [
    { score: 3, modifier: -3 },
    { score: '4-5', modifier: -2 },
    { score: '6-8', modifier: -1 },
    { score: '9-12', modifier: 0 },
    { score: '13-15', modifier: 1 },
    { score: '16-17', modifier: 2 },
    { score: 18, modifier: 3 },
  ];
  
  // Data: Character Classes
  const characterClasses: CharacterClassDefinition[] = [
    {
      class: CharacterClass.Warrior,
      requirements: { [AbilityScore.Strength]: 9 },
      baseRiskPoints: '7-8',
      allowedArmor: 'Any',
      allowedWeapons: 'Any',
      bonuses: ['+1 to target AC when attacking (easier to hit by 1)'],
      levelProgression: [
        { level: 1, adventurePoints: 2000, spellLevel: null },
        { level: 2, adventurePoints: 4000, spellLevel: null },
        { level: 3, adventurePoints: 5500, spellLevel: SpellLevel.One },
        { level: 4, adventurePoints: 7000, spellLevel: null },
        { level: 5, adventurePoints: 9000, spellLevel: null },
        { level: 6, adventurePoints: 11000, spellLevel: SpellLevel.Two },
        { level: 7, adventurePoints: 12000, spellLevel: null },
        { level: 8, adventurePoints: 13500, spellLevel: SpellLevel.Three },
        { level: 9, adventurePoints: 15000, spellLevel: null },
        { level: 10, adventurePoints: 17000, spellLevel: SpellLevel.Four },
        { level: 11, adventurePoints: 20000, spellLevel: null },
        { level: 12, adventurePoints: 25000, spellLevel: SpellLevel.Five },
      ],
    },
    {
      class: CharacterClass.Elf,
      requirements: { [AbilityScore.Strength]: 9, [AbilityScore.Courage]: 9 },
      baseRiskPoints: '4-9',
      allowedArmor: 'Any except plate mail',
      allowedWeapons: 'Any except two-handed',
      bonuses: ['At level 0: 1st-level spell', 'Resistance to spider-crab poison, paralysis, ghouls'],
      levelProgression: [
        { level: 1, adventurePoints: 2000, spellLevel: SpellLevel.Two },
        { level: 2, adventurePoints: 4000, spellLevel: SpellLevel.Three },
        { level: 3, adventurePoints: 6000, spellLevel: SpellLevel.Four },
        { level: 4, adventurePoints: 8000, spellLevel: SpellLevel.Five },
        { level: 5, adventurePoints: 9000, spellLevel: SpellLevel.Six },
        { level: 6, adventurePoints: 10000, spellLevel: SpellLevel.Seven },
        { level: 7, adventurePoints: 12000, spellLevel: SpellLevel.Eight },
        { level: 8, adventurePoints: 13500, spellLevel: SpellLevel.Nine },
        { level: 9, adventurePoints: 15000, spellLevel: SpellLevel.Nine },
        { level: 10, adventurePoints: 18000, spellLevel: SpellLevel.Ten },
        { level: 11, adventurePoints: 21000, spellLevel: SpellLevel.Eleven },
        { level: 12, adventurePoints: 26000, spellLevel: SpellLevel.Twelve },
      ],
    },
    {
      class: CharacterClass.Mage,
      requirements: { [AbilityScore.Wisdom]: 9 },
      baseRiskPoints: '5-10',
      allowedArmor: 'Leather only, no shield',
      allowedWeapons: 'Daggers only',
      bonuses: [
        'Turn stone creatures/werewolves',
        '+2 to enemy AC',
        'On hit by enemy: -1 extra RP',
        'Can boost all stats by 0-0-0-1-2-3',
        'Life Dice easier to roll by 2',
      ],
      levelProgression: [
        { level: 1, adventurePoints: 500, spellLevel: SpellLevel.One },
        { level: 2, adventurePoints: 1000, spellLevel: SpellLevel.Two },
        { level: 3, adventurePoints: 1500, spellLevel: SpellLevel.Three },
        { level: 4, adventurePoints: 2000, spellLevel: SpellLevel.Four },
        { level: 5, adventurePoints: 3000, spellLevel: SpellLevel.Five },
        { level: 6, adventurePoints: 4000, spellLevel: SpellLevel.Six },
        { level: 7, adventurePoints: 5000, spellLevel: SpellLevel.Seven },
        { level: 8, adventurePoints: 6500, spellLevel: SpellLevel.Eight },
        { level: 9, adventurePoints: 8000, spellLevel: SpellLevel.Nine },
        { level: 10, adventurePoints: 10000, spellLevel: SpellLevel.Ten },
        { level: 11, adventurePoints: 12000, spellLevel: SpellLevel.Eleven },
        { level: 12, adventurePoints: 15000, spellLevel: SpellLevel.Twelve },
      ],
      additionalNotes: 'Turn Undead: Levels 0-5+: To Turn 9,8,7,6,5,4',
    },
    {
      class: CharacterClass.Kron,
      requirements: { [AbilityScore.Wisdom]: 9, [AbilityScore.Dexterity]: 9 },
      baseRiskPoints: '5-7',
      allowedArmor: 'Any except plate',
      allowedWeapons: 'Short sword, short bow',
      bonuses: ['Turn animals', 'Can boost stats by 0-0-1'],
      levelProgression: [
        { level: 1, adventurePoints: 1000, spellLevel: SpellLevel.One },
        { level: 2, adventurePoints: 2000, spellLevel: SpellLevel.Two },
        { level: 3, adventurePoints: 3000, spellLevel: SpellLevel.Three },
        { level: 4, adventurePoints: 4000, spellLevel: SpellLevel.Four },
        { level: 5, adventurePoints: 5500, spellLevel: SpellLevel.Five },
        { level: 6, adventurePoints: 7000, spellLevel: SpellLevel.Six },
        { level: 7, adventurePoints: 8500, spellLevel: SpellLevel.Seven },
        { level: 8, adventurePoints: 10000, spellLevel: SpellLevel.Eight },
        { level: 9, adventurePoints: 12000, spellLevel: SpellLevel.Nine },
        { level: 10, adventurePoints: 14000, spellLevel: SpellLevel.Ten },
        { level: 11, adventurePoints: 16000, spellLevel: SpellLevel.Eleven },
        { level: 12, adventurePoints: 19000, spellLevel: SpellLevel.Twelve },
      ],
    },
    {
      class: CharacterClass.Dwarf,
      requirements: { [AbilityScore.Dexterity]: 9, [AbilityScore.Constitution]: 9 },
      baseRiskPoints: '6-8',
      allowedArmor: 'Any except plate (+5% price due to size)',
      allowedWeapons: 'No two-handed, long sword, long bow',
      bonuses: ['Harder to hit by 1 (AC -1)'],
      levelProgression: [
        { level: 1, adventurePoints: 1400, spellLevel: SpellLevel.One },
        { level: 2, adventurePoints: 2300, spellLevel: null },
        { level: 3, adventurePoints: 4000, spellLevel: SpellLevel.Two },
        { level: 4, adventurePoints: 7000, spellLevel: null },
        { level: 5, adventurePoints: 10000, spellLevel: SpellLevel.Three },
        { level: 6, adventurePoints: 12000, spellLevel: null },
        { level: 7, adventurePoints: 13000, spellLevel: SpellLevel.Four },
        { level: 8, adventurePoints: 14800, spellLevel: SpellLevel.Five },
        { level: 9, adventurePoints: 16700, spellLevel: null },
        { level: 10, adventurePoints: 18500, spellLevel: SpellLevel.Six },
        { level: 11, adventurePoints: 20000, spellLevel: null },
        { level: 12, adventurePoints: 23000, spellLevel: SpellLevel.Seven },
      ],
    },
  ];
  
  // Data: Spells (grouped by level)
  const spells: Spell[] = [
    // Level 1
    { level: SpellLevel.One, name: 'Light', uses: 5, description: 'Illuminates' },
    { level: SpellLevel.One, name: 'Darkness', uses: 5, description: 'Darkness; escape' },
    { level: SpellLevel.One, name: 'Voice', uses: 5, description: 'Distracts pursuers (33% fail)' },
    { level: SpellLevel.One, name: 'Fear Fight', uses: 5, description: 'Repels danger', save: 12 },
    { level: SpellLevel.One, name: 'Initiative', uses: 10, description: 'Act first' },
  
    // Level 2
    { level: SpellLevel.Two, name: 'Unlock Doors/Chests', uses: 'Unlimited', description: 'Opens doors or chests' },
    { level: SpellLevel.Two, name: 'Speed', uses: 5, description: 'Easy escape' },
    { level: SpellLevel.Two, name: 'Anti-Paralysis', uses: 5, description: 'Protects against paralysis' },
    { level: SpellLevel.Two, name: 'Anti-Poison', uses: 5, description: 'Protects against poison' },
  
    // Level 3
    { level: SpellLevel.Three, name: 'Anti-Acid/Gas', uses: 5, description: 'Vs. dragon breath, etc.' },
    { level: SpellLevel.Three, name: 'Dexterity-1', uses: 2, description: '+2 Dex for 1 fight' },
    { level: SpellLevel.Three, name: 'Drink ID', uses: 'Unlimited', description: 'Identifies drinks' },
  
    // Level 4
    { level: SpellLevel.Four, name: 'Panacea', uses: 1, description: 'Restore starting RP (any target)' },
    { level: SpellLevel.Four, name: 'Strength', uses: 2, description: '+2 Str' },
    { level: SpellLevel.Four, name: 'Anti-Petrification', uses: 5, description: 'Protects against petrification' },
    { level: SpellLevel.Four, name: 'Gold-1', uses: 'Unlimited', description: '500 stones to coins' },
  
    // Level 5
    { level: SpellLevel.Five, name: 'Invisibility', uses: 3, description: '1 fight; improves AC (specific table)' },
    { level: SpellLevel.Five, name: 'Phantom-1', uses: 1, description: 'Duplicate self; 50% XP from its kills' },
    { level: SpellLevel.Five, name: 'Weakness', uses: '1 fight', description: 'Enemy AC +2' },
    { level: SpellLevel.Five, name: 'Invisible Wall', uses: 3, description: 'Calm escape' },
    { level: SpellLevel.Five, name: 'Fear-1', uses: 1, description: 'Dispels 10 dangers' },
    { level: SpellLevel.Five, name: 'Flying Shield', uses: 'Unlimited', description: 'Capacity 10,000 coins' },
  
    // Level 6
    { level: SpellLevel.Six, name: 'Web', uses: 'Unlimited', description: '1-5 dangers lose ½ RP; 50% XP', save: 13 },
    { level: SpellLevel.Six, name: 'Anti-Fire', uses: 5, description: 'Vs. fire effects' },
    { level: SpellLevel.Six, name: 'Dexterity-2', uses: 2, description: '+3 Dex per fight' },
    { level: SpellLevel.Six, name: 'Phantom-2', uses: 1, description: '2 Phantoms' },
    { level: SpellLevel.Six, name: 'Gold-2', uses: 'Unlimited', description: '1000 coins' },
    { level: SpellLevel.Six, name: 'Fear-2', uses: 1, description: '20 dangers', save: 13 },
  
    // Level 7
    { level: SpellLevel.Seven, name: 'Restoration', uses: 2, description: 'Restore RP (any)' },
    { level: SpellLevel.Seven, name: 'Super Invisibility', uses: 5, description: '1 fight' },
    { level: SpellLevel.Seven, name: 'Gold-3', uses: 'Unlimited', description: '2000 coins' },
    { level: SpellLevel.Seven, name: 'Might', uses: 3, description: '+5 Str (1 fight)' },
  
    // Level 8
    { level: SpellLevel.Eight, name: 'Dexterity-3', uses: 3, description: '+3 Dex (1 fight)' },
    { level: SpellLevel.Eight, name: 'Phantom-3', uses: 1, description: '3 Phantoms' },
    { level: SpellLevel.Eight, name: 'Lightning', uses: 3, description: 'Destroys 1 danger; ⅓ XP', save: 14 },
    { level: SpellLevel.Eight, name: 'Wisdom Potion', uses: 'Unlimited', description: 'Reveals next danger' },
  
    // Level 9
    { level: SpellLevel.Nine, name: 'Blindness', uses: 3, description: 'Blinds ≤10 foes; AC -3; ⅔ XP', save: 14 },
    { level: SpellLevel.Nine, name: 'Life Formula', uses: 1, description: '+8 RP (any)' },
  
    // Level 10
    { level: SpellLevel.Ten, name: 'Gold-4', uses: 'Unlimited', description: '5000 coins' },
    { level: SpellLevel.Ten, name: 'Death Ray', uses: 2, description: 'Hits ≤5 dangers; ⅕ XP', save: 15 },
    { level: SpellLevel.Ten, name: 'Life Formula Advanced', uses: 1, description: '+15 RP (any)' },
  
    // Level 11
    { level: SpellLevel.Eleven, name: 'Unpetrify', uses: 1, description: 'Removes petrification (any)' },
    { level: SpellLevel.Eleven, name: 'Gold-5', uses: 'Unlimited', description: '10,000 coins' },
    { level: SpellLevel.Eleven, name: 'Absolute Ray', uses: 3, description: '≤5 dangers; ⅕ XP', save: 15 },
    { level: SpellLevel.Eleven, name: 'Fireball', uses: 3, description: '1-18 dangers; no XP', save: 16 },
  
    // Level 12
    { level: SpellLevel.Twelve, name: 'Resurrection', uses: 1, description: 'Revives dead (not self)' },
  ];