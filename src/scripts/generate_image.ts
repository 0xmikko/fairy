import { diffusersTool } from "../mastra/tools/diffusers-tool";
import { writeFileSync } from "fs";

async function generateImage() {
  console.log("🎨 Testing Image Generation with Diffusers Tool\n");

  try {
    console.log("✓ Tool loaded");
    console.log("\n🖼️  Generating image...\n");

    // Test prompt
    const testPrompt = process.argv[2] || "a fantasy castle on a mountain";

    console.log(`📝 User prompt: "${testPrompt}"`);
    console.log(
      `📝 Full prompt (with prefix): "sk3tchpa1nt style illustration of ${testPrompt}"\n`
    );

    // Parse input through schema to apply defaults
    const input = diffusersTool.inputSchema.parse({
      prompt: testPrompt,
    });

    // Call the tool's execute function directly
    // The execute function only uses context, so we can safely call it
    const result = await (diffusersTool.execute as (args: {
      context: typeof input;
    }) => Promise<{
      imageUrl: string;
      model: string;
      prompt: string;
    }>)({
      context: input,
    });

    console.log("\n✅ Image Generated Successfully!");
    console.log(`📊 Model: ${result.model}`);
    console.log(`📝 Prompt used: ${result.prompt}`);

    // Save the image
    const base64Data = result.imageUrl.replace(/^data:image\/\w+;base64,/, "");
    const imageBuffer = Buffer.from(base64Data, "base64");
    const filename = `generated-image-${Date.now()}.png`;
    writeFileSync(filename, imageBuffer);

    console.log(`\n💾 Image saved to: ${filename}`);
    console.log("\n✨ Test completed successfully!");
    return true;
  } catch (error) {
    console.error("\n❌ Test failed:");
    console.error(error instanceof Error ? error.message : String(error));
    if (error instanceof Error && error.stack) {
      console.error("\nStack trace:");
      console.error(error.stack);
    }
    return false;
  }
}

// Run the test
generateImage()
  .then((success) => {
    process.exit(success ? 0 : 1);
  })
  .catch((error) => {
    console.error("Unexpected error:", error);
    process.exit(1);
  });

