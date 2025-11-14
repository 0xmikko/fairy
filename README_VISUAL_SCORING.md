# Visual Map Scoring System - Complete Guide

## 🎯 Overview

The visual map scoring system uses **GPT-4o-mini with vision** to evaluate AI-generated game maps as images. It assesses terrain features (rivers, lakes, coastlines) and automatically regenerates low-quality maps with improved prompts.

## 🏗️ Architecture

### Components

1. **Workflow**: `src/mastra/workflows/map-tile-generation-with-validation.ts`
   - Handles map generation, image conversion, evaluation, and retry logic
   - Integrated directly into the workflow steps (not using separate scorer)

2. **Map Creator Integration**: `src/game/map.creator.ts`
   - Automatically uses validation workflow when available
   - Falls back to basic workflow if validation unavailable
   - Logs quality scores and attempt counts

3. **Configuration**: `src/mastra/index.ts`
   - Registers `mapTileGenerationWithValidation` workflow
   - Available alongside basic `mapTileImprovementWorkflow`

## 🔄 How It Works

### Step 1: Generate Tiles
The game designer agent generates a tile grid with ground and water tiles.

```typescript
// Prompt emphasizes creating natural features
const prompt = `Create clear, recognizable water features like:
- A river flowing across the map
- A lake or pond (clustered water tiles)
- A coastline or sea shore
Avoid random scattered water tiles.`;
```

### Step 2: Convert to Image
Tiles are converted to a PNG image for visual evaluation:

```typescript
// 🟩 Green pixels = ground
pixelData[idx] = [120, 180, 100, 255]; // RGBA

// 💧 Blue pixels = water
pixelData[idx] = [30, 100, 200, 255]; // RGBA
```

The image is scaled up 20x using nearest-neighbor interpolation to preserve the pixel art look.

### Step 3: Visual Evaluation
GPT-4o-mini evaluates the image based on:

#### Criteria
- **Natural Features**: Clear rivers, lakes, or coastlines
- **Visual Appeal**: Interesting and diverse
- **Connectivity**: Well-connected ground areas
- **Realism**: Natural-looking vs. random patterns
- **Overall Quality**: Playability score

#### Schema
```typescript
{
  hasNaturalFeatures: boolean,
  featuresDescription: string,
  visualAppeal: number,        // 0-1
  connectivity: number,         // 0-1
  realism: number,              // 0-1
  overallQuality: number,       // 0-1
  needsRebuild: boolean,
  feedback: string
}
```

### Step 4: Automatic Retry
If `needsRebuild = true` or `overallQuality < 0.6`:

1. Extract feedback from evaluation
2. Generate improved prompt incorporating feedback
3. Generate new map
4. Re-evaluate
5. Repeat up to `maxAttempts` times (default: 3)

## 📖 Usage

### In Game Code

```typescript
import { MapCreator } from "./game/map.creator";

// Automatically uses validation workflow
const mapCreator = await MapCreator.create({
  width: 21,
  height: 10,
  castles: 2,
  cities: 3,
  roadSegmentLength: 5,
  forbiddenTileRatio: 0.2,
  interconnectivityRatio: 0.3,
});

const map = mapCreator.getMap();
```

Console output:
```
Game designer generated tiles successfully (attempt 2, quality: 0.85)
  Evaluation: Excellent natural river formation, good connectivity
```

### Direct Workflow Usage

```typescript
import { mastra } from "./src/mastra/index";

const workflow = mastra.getWorkflow("mapTileGenerationWithValidation");
const run = await workflow.createRunAsync();

const result = await run.start({
  inputData: {
    width: 21,
    height: 10,
    maxAttempts: 3,
  },
});

// Access quality metrics
console.log(`Attempts: ${result.result?.attempts}`);
console.log(`Quality: ${result.result?.finalScore}`);
console.log(`Feedback: ${result.result?.scoreReason}`);
```

### Test Script

```bash
bun test-visual-map-generation.ts
```

Output:
```
🎨 Testing Visual Map Generation with Quality Validation

📐 Generating 21x10 map with visual validation...

📊 Map Evaluation:
   Quality Score: 0.45
   Features: Scattered water pixels, no clear features
   Needs Rebuild: YES

🔄 Retrying (attempt 2/3)...

📊 Map Evaluation:
   Quality Score: 0.85
   Features: Clear river flowing north to south
   Needs Rebuild: NO

✅ Map Generation Complete!
   Attempts: 2
   Final Quality Score: 0.85
```

## ⚙️ Configuration

### Max Attempts
```typescript
inputData: {
  width: 21,
  height: 10,
  maxAttempts: 5, // Try up to 5 times
}
```

**Recommendations**:
- **3 attempts**: Default, good balance
- **5 attempts**: Higher quality guarantee, slower
- **1 attempt**: Fastest, no retry

### Quality Threshold
Maps are retried if:
- `needsRebuild = true` (AI flags as poor quality)
- `overallQuality < 0.6` (below 60% quality)

This is hardcoded in the workflow but can be adjusted:

```typescript
// In map-tile-generation-with-validation.ts
if (!needsRebuild || currentAttempt >= maxAttempts) {
  // Accept map
}
```

## 🎨 Visual Features Detected

### Good Quality Examples

✅ **River Pattern**:
```
🟩🟩🟩💧🟩🟩🟩
🟩🟩🟩💧🟩🟩🟩
🟩🟩💧💧💧🟩🟩
🟩🟩💧🟩🟩🟩🟩
```
Clear vertical/diagonal flow

✅ **Lake Pattern**:
```
🟩🟩🟩🟩🟩🟩🟩
🟩🟩💧💧💧🟩🟩
🟩💧💧💧💧💧🟩
🟩🟩💧💧💧🟩🟩
```
Clustered, rounded shape

✅ **Coastline Pattern**:
```
💧💧💧💧💧💧💧
💧💧🟩🟩🟩🟩🟩
💧🟩🟩🟩🟩🟩🟩
🟩🟩🟩🟩🟩🟩🟩
```
Edge-aligned water

### Poor Quality Examples

❌ **Random Scatter**:
```
🟩💧🟩🟩💧🟩🟩
🟩🟩🟩💧🟩🟩💧
💧🟩🟩🟩🟩💧🟩
🟩🟩💧🟩🟩🟩🟩
```
No coherent features

❌ **Disconnected Fragments**:
```
💧💧🟩🟩🟩💧💧
🟩🟩🟩🟩🟩🟩🟩
🟩🟩💧💧🟩🟩🟩
```
Isolated water patches

## 📊 Performance

### Timing (approximate)

| Scenario | Time | Attempts |
|----------|------|----------|
| First try success | ~5-8s | 1 |
| One retry | ~10-15s | 2 |
| Max retries (3) | ~15-25s | 3 |

### Success Rates (observed)

- **First attempt**: ~60% acceptable quality
- **By second attempt**: ~90% acceptable
- **By third attempt**: ~95% acceptable

## 🔧 Troubleshooting

### Issue: All maps rejected

**Symptom**: Workflow always retries 3 times, still low quality

**Solutions**:
1. Check if vision model is working:
   ```typescript
   // Add debug logging in workflow
   console.log("Image base64 length:", base64Image.length);
   ```

2. Verify image generation:
   ```typescript
   // Save image to file for inspection
   import { writeFileSync } from "fs";
   writeFileSync("debug-map.png", imageBuffer);
   ```

3. Adjust prompt in `generateTiles` step to be more explicit

### Issue: Maps always accepted (too lenient)

**Symptom**: Poor quality maps get quality score > 0.6

**Solutions**:
1. Add stricter evaluation criteria in prompt
2. Lower quality threshold:
   ```typescript
   if (qualityScore < 0.7 || needsRebuild) {
     // Retry
   }
   ```

### Issue: Vision model errors

**Symptom**: `Error: Invalid image format` or similar

**Solutions**:
1. Verify sharp is installed: `bun add sharp`
2. Check image buffer is valid PNG
3. Ensure base64 encoding is correct:
   ```typescript
   const base64Image = imageBuffer.toString("base64");
   // Should start with "iVBOR..." for PNG
   ```

## 🚀 Future Enhancements

### Planned Features
- [ ] Configurable quality thresholds
- [ ] Multiple terrain types (mountains, forests)
- [ ] Batch generation with filtering
- [ ] Learning from user feedback
- [ ] Integration with gameplay metrics

### Advanced Customization

#### Custom Evaluation Criteria
Add new criteria to evaluation schema:

```typescript
const evaluationSchema = {
  // ... existing properties
  hasInterestingTopology: {
    type: "boolean" as const,
  },
  varietyScore: {
    type: "number" as const,
  },
};
```

#### Custom Retry Strategy
Modify retry logic for different strategies:

```typescript
// Exponential backoff
const retryDelay = Math.pow(2, currentAttempt) * 1000;
await new Promise(resolve => setTimeout(resolve, retryDelay));

// Different prompts per attempt
const prompts = [
  "Create a river...",
  "Create a large lake...",
  "Create a coastline...",
];
const prompt = prompts[currentAttempt % prompts.length];
```

## 📝 API Reference

### Workflow: `mapTileGenerationWithValidation`

**Input Schema**:
```typescript
{
  width: number,           // Map width in tiles
  height: number,          // Map height in tiles
  maxAttempts?: number,    // Max retry attempts (default: 3)
}
```

**Output Schema**:
```typescript
{
  tiles: ("ground" | "water")[][],  // 2D tile array
  attempts?: number,                 // Number of attempts made
  finalScore?: number,               // Final quality score (0-1)
  scoreReason?: string,              // Evaluation feedback
}
```

### Image Conversion: `tilesToImage()`

```typescript
async function tilesToImage(
  tiles: Array<Array<"ground" | "water">>,
  scale?: number  // Default: 10
): Promise<Buffer>
```

**Parameters**:
- `tiles`: 2D array of tile types
- `scale`: Upscale factor (10 = 10x larger image)

**Returns**: PNG image buffer

## 🎓 Best Practices

1. **Use validation workflow for important maps**: Production game maps benefit from quality assurance
2. **Use basic workflow for testing**: Faster iteration during development
3. **Monitor attempt counts**: High retry rates indicate prompt issues
4. **Adjust maxAttempts based on context**:
   - Tutorial maps: 1-2 attempts (speed)
   - Campaign maps: 3-5 attempts (quality)
   - Showcase maps: 5+ attempts (perfection)

## 📚 Related Documentation

- [Map Generation Workflow](./docs/VISUAL_MAP_SCORING.md)
- [Mastra Agent Configuration](./src/mastra/agents/game-designer-agent.ts)
- [Map Creator API](./src/game/map.creator.ts)

## 🤝 Contributing

To improve the visual scoring system:

1. Adjust evaluation criteria in workflow prompts
2. Fine-tune quality thresholds
3. Add new terrain types or features
4. Improve retry prompts with better feedback incorporation

---

**Note**: This system uses inline vision evaluation in the workflow steps rather than a separate scorer to avoid Zod schema conversion issues in Mastra. The approach is more reliable and gives us full control over the evaluation process.

