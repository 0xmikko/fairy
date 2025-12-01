# Place Generation Workflow

## Overview

The place generation process has been refactored to support step-by-step generation instead of generating all places at once. This allows for better control, debugging, and the ability to regenerate specific places.

## Architecture Changes

### 1. **PlaceDescriptionGenerator** (New)
- **Location**: `src/game/place-description.generator.ts`
- **Purpose**: Handles generation of descriptions for individual places
- **Key Methods**:
  - `generatePlaceDescription()`: Generate description for a single place
  - `findNextPlace()`: Find the next unprocessed place in traversal order
  - `getCurrentPlace()`: Get the current place being worked on
  - `generatePlaceImage()`: Generate AI image for a place

### 2. **MapCreator** (Modified)
- **Changes**: Removed automatic `generatePlaceDescriptions()` call from `create()`
- **Impact**: Map generation now only creates the structure (places, roads, areas) without descriptions
- **Why**: Descriptions are now generated separately using the new script

### 3. **MapService** (Unchanged)
- **Behavior**: Already checks database first before generating
- **Flow**:
  1. Try to load map from database
  2. If not found, generate new map structure
  3. Save map to database
  4. Place descriptions are generated separately

### 4. **generate-place Script** (New)
- **Location**: `src/scripts/generate-place.ts`
- **Purpose**: CLI tool to generate place descriptions one at a time

## How It Works

### Initial Setup (First Run)

1. **App starts** → `MapService.initialize()` is called
2. **Check database**: `repository.loadGeneratedMap()`
   - If map exists → Load it
   - If no map → Generate new map structure (no descriptions)
3. **Save to database**: Map structure is persisted
4. Places have default names like "Castle 1", "City 2", etc.

### Generating Place Descriptions

Use the new `generate-place` script to generate descriptions:

```bash
# Generate description for current place (or first place if none processed)
bun run src/scripts/generate-place.ts

# Generate description for next place (moves forward in graph)
bun run src/scripts/generate-place.ts forward
```

### Generation State

The script maintains state in `.place-generation-state.json`:

```json
{
  "processedPlaceIds": ["place-outpost-0", "place-castle-1"],
  "usedNames": ["Thornwatch Outpost", "Ironhold Castle"],
  "journeyPath": [
    "Thornwatch Outpost - A frontier outpost... (Encountered: A grizzled captain...)",
    "Ironhold Castle - A mighty fortress... (Encountered: An elderly sage...)"
  ]
}
```

This ensures:
- No duplicate names
- Context-aware descriptions (knows the journey so far)
- Ability to track progress

## Workflow Examples

### First Time Setup

```bash
# 1. Start the app (generates map structure if not exists)
bun run src/index.ts

# 2. Generate first place (outpost)
bun run src/scripts/generate-place.ts

# 3. Move to next place and generate
bun run src/scripts/generate-place.ts forward

# 4. Continue generating places one by one
bun run src/scripts/generate-place.ts forward
```

### Regenerating a Place

```bash
# Regenerate current place without moving forward
bun run src/scripts/generate-place.ts
```

This is useful if:
- The generated description isn't satisfactory
- You want to try different creative outputs
- Image generation failed

### Checking Progress

The script shows progress after each generation:

```
=== Summary ===
Place: Thornwatch Outpost
Description: A weathered frontier outpost...
Character: A grizzled captain organizing guard patrols
Monster: Shadow Stalker
Progress: 1/25 places

Next place: Castle 1 (place-castle-1)
Run with 'forward' to generate: bun run src/scripts/generate-place.ts forward
```

## Database Updates

Each place generation:
1. Generates name, description, character, and monster
2. Generates AI image
3. Updates Neo4j database:
   ```cypher
   MATCH (place:Place { id: $placeId })
   SET place.name = $name,
       place.description = $description
   ```
4. Saves state to JSON file

## Benefits

### Before (All-at-Once)
- ❌ Generate all places in one run (slow, memory-intensive)
- ❌ Can't regenerate individual places easily
- ❌ Hard to debug when something goes wrong
- ❌ All or nothing approach

### After (Step-by-Step)
- ✅ Generate one place at a time
- ✅ Regenerate individual places without affecting others
- ✅ Easy to debug and inspect each generation
- ✅ Can pause and resume generation
- ✅ Better control over the creative process
- ✅ Context-aware (knows journey history)

## Technical Details

### Place Generation Context

Each generation receives:
- **Map**: Full map structure with areas
- **Used Names**: Set of already-used names (prevents duplicates)
- **Journey Path**: Recent history of visited places (provides context)

### Image Generation

- Uses Diffusers tool to generate AI images
- Monster is prominently featured in the image
- Fallback to text file if generation fails
- Images saved to `images/place-{placeId}.png`

### Graph Traversal

Places are processed in BFS (Breadth-First Search) order:
1. Start from outpost (0,0)
2. Visit all connected places via roads
3. Ensures logical progression through the map

## Future Enhancements

Possible improvements:
- Add `--reset` flag to start from beginning
- Add `--jump-to <placeId>` to generate specific place
- Show visual map with processed/unprocessed places
- Batch mode: generate N places at once
- Interactive mode: approve/reject generations

## Migration Notes

Existing maps in the database will work fine:
- Places without descriptions will get generated
- Places with descriptions can be regenerated
- No data loss, backwards compatible

## Troubleshooting

### "No map found in database"
Run the app first to generate the map structure:
```bash
bun run src/index.ts
```

### Reset generation state
Delete the state file to start over:
```bash
rm .place-generation-state.json
```

### Regenerate all places
1. Delete state file
2. Run script with forward repeatedly
3. Or modify script to loop through all places

### Database connection issues
Check Neo4j configuration in `src/config/neo4j.ts`

