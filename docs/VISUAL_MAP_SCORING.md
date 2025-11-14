# Visual Map Quality Scoring System

## Overview

The visual map scoring system uses AI vision models to evaluate generated game maps as images, assessing the quality of terrain features like rivers, lakes, and coastlines. If the map quality is insufficient, the system automatically regenerates the map with improved prompts.

## How It Works

### 1. **Map Generation**
The `gameDesignerAgent` generates a tile-based map with ground and water tiles.

### 2. **Image Conversion**
The tile array is converted to a PNG image:
- 🟩 Green pixels = ground (walkable terrain)
- 💧 Blue pixels = water (rivers, lakes, seas)

### 3. **Visual Evaluation**
A vision model (GPT-4o-mini with vision) evaluates the map image based on:

#### Evaluation Criteria:
- **Natural Features**: Clear rivers, lakes, or coastlines vs. random water placement
- **Visual Appeal**: Interesting and diverse vs. monotonous
- **Connectivity**: Well-connected ground areas vs. fragmented terrain
- **Realism**: Natural-looking features vs. artificial patterns
- **Overall Quality**: Playability and enjoyment factor

#### Scoring Metrics:
- `visualAppeal`: 0-1 score for visual interest
- `connectivity`: 0-1 score for terrain connectivity
- `realism`: 0-1 score for natural appearance
- `overallQuality`: 0-1 aggregate quality score
- `needsRebuild`: Boolean flag indicating if regeneration is needed

### 4. **Automatic Retry**
If `needsRebuild` is true or quality score is below 0.6:
- The system retries with an **improved prompt** that includes feedback from the previous attempt
- Maximum attempts configurable (default: 3)
- Each retry incorporates specific guidance based on what was lacking

## Workflows

### Basic Workflow (No Validation)
```typescript
import { mastra } from "./src/mastra/index";

const workflow = mastra.getWorkflow("mapTileImprovementWorkflow");
const run = await workflow.createRunAsync();
const result = await run.start({
  inputData: { width: 21, height: 10 },
});
```

### Advanced Workflow (With Visual Validation)
```typescript
import { mastra } from "./src/mastra/index";

const workflow = mastra.getWorkflow("mapTileGenerationWithValidation");
const run = await workflow.createRunAsync();
const result = await run.start({
  inputData: {
    width: 21,
    height: 10,
    maxAttempts: 3, // Will retry up to 3 times if quality is low
  },
});

// Result includes quality metrics
console.log(`Attempts: ${result.result?.attempts}`);
console.log(`Final Score: ${result.result?.finalScore}`);
console.log(`Feedback: ${result.result?.scoreReason}`);
```

## Files

### Core Components

- **Scorer**: `src/mastra/scorers/map-visual-scorer.ts`
  - `mapVisualQualityScorer`: Vision-based map quality evaluation

- **Workflow**: `src/mastra/workflows/map-tile-generation-with-validation.ts`
  - `mapTileGenerationWithValidation`: Full workflow with retry logic

- **Original Workflow**: `src/mastra/workflows/map-tile-improvement-workflow.ts`
  - `mapTileImprovementWorkflow`: Basic map generation without validation

### Configuration

- **Registry**: `src/mastra/index.ts`
  - Registers workflows and scorers with Mastra

## Example Output

```
🎨 Testing Visual Map Generation with Quality Validation

✓ Workflow found

📐 Generating 21x10 map with visual validation...
   The AI will evaluate the map and retry if quality is low

📊 Map Evaluation:
   Quality Score: 0.45
   Features: Scattered water pixels, no clear features
   Needs Rebuild: YES
   Feedback: Water appears randomly placed without forming coherent features

🔄 Retrying map generation (attempt 2/3)...
   Previous feedback: Water appears randomly placed...

📊 Map Evaluation:
   Quality Score: 0.85
   Features: Clear river flowing from north to south
   Needs Rebuild: NO
   Feedback: Excellent natural river formation, good connectivity

✅ Map Generation Complete!
   Attempts: 2
   Final Quality Score: 0.85
   Feedback: Excellent natural river formation, good connectivity
```

## Benefits

1. **Quality Assurance**: Ensures generated maps have clear, recognizable features
2. **Automatic Improvement**: Self-correcting system learns from feedback
3. **Playability**: Guarantees maps are visually interesting and functional
4. **Transparency**: Provides detailed feedback on what makes a good/bad map
5. **Efficiency**: Stops retrying once quality threshold is met

## Configuration Options

### maxAttempts
Maximum number of generation attempts before accepting the best result.
- **Default**: 3
- **Range**: 1-10
- **Recommendation**: 3-5 for good balance of quality and speed

### Quality Threshold
Maps with `overallQuality < 0.6` or `needsRebuild = true` trigger regeneration.

## Integration with Map Creator

To use the validated workflow in your map creator:

```typescript
// In map.creator.ts
private static async createTilesWithAgent(
  config: MapGenerationConfig
): Promise<TileType[][]> {
  try {
    // Use the validation workflow instead of basic workflow
    const workflow = mastra.getWorkflow("mapTileGenerationWithValidation");
    
    if (workflow === undefined) {
      console.warn("Validation workflow not found, using basic");
      // Fallback to basic workflow or simple generation
    }

    const run = await workflow.createRunAsync();
    const result = await run.start({
      inputData: {
        width: config.width,
        height: config.height,
        maxAttempts: 3,
      },
    });

    // ... handle result
    return result.result?.tiles || fallbackTiles;
  } catch (error) {
    // ... error handling
  }
}
```

## Testing

Run the test suite:

```bash
bun test-visual-map-generation.ts
```

This will:
1. Generate a map with visual validation
2. Display quality scores and feedback
3. Show the number of attempts needed
4. Save the final map to `generated-map.json`
5. Display an ASCII art preview

## Future Enhancements

Potential improvements:
- [ ] Customizable quality thresholds
- [ ] Different terrain types (mountains, forests, deserts)
- [ ] Multi-stage evaluation (connectivity check, then aesthetics)
- [ ] Learning from user preferences
- [ ] Batch generation with quality filtering
- [ ] Integration with gameplay metrics (e.g., pathfinding efficiency)

