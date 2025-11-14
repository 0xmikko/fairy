import { createTool } from "@mastra/core/tools";
import { HfInference } from "@huggingface/inference";
import { z } from "zod";

export const diffusersTool = createTool({
  id: "generate-image",
  description:
    "Generate images using Hugging Face diffusion models. Supports text-to-image generation with various models like Stable Diffusion.",
  inputSchema: z.object({
    prompt: z
      .string()
      .describe("Text prompt describing the image to generate"),
    model: z
      .string()
      .optional()
      .default("renderartist/sketchpaintflux")
      .describe(
        "Hugging Face model ID to use for image generation. Defaults to SketchPaintFlux.",
      ),
    negativePrompt: z
      .string()
      .optional()
      .describe("Negative prompt to specify what should not appear in the image"),
    numInferenceSteps: z
      .number()
      .int()
      .min(1)
      .max(100)
      .optional()
      .default(50)
      .describe("Number of inference steps (higher = better quality, slower)"),
    guidanceScale: z
      .number()
      .min(1)
      .max(20)
      .optional()
      .default(7.5)
      .describe(
        "Guidance scale (how closely to follow the prompt, higher = more strict)",
      ),
    width: z
      .number()
      .int()
      .min(64)
      .max(1024)
      .optional()
      .describe("Image width in pixels"),
    height: z
      .number()
      .int()
      .min(64)
      .max(1024)
      .optional()
      .describe("Image height in pixels"),
    seed: z
      .number()
      .int()
      .optional()
      .describe("Random seed for reproducible generation"),
  }),
  outputSchema: z.object({
    imageUrl: z.string().describe("URL or base64 data URL of the generated image"),
    model: z.string().describe("Model used for generation"),
    prompt: z.string().describe("Prompt used for generation"),
  }),
  execute: async ({ context }) => {
    const apiKey = process.env.HUGGINGFACE_API_KEY;

    if (!apiKey) {
      throw new Error(
        "HUGGINGFACE_API_KEY environment variable is required. Get your API key from https://huggingface.co/settings/tokens",
      );
    }

    const hf = new HfInference(apiKey);

    const {
      prompt,
      model,
      negativePrompt,
      numInferenceSteps,
      guidanceScale,
      width,
      height,
      seed,
    } = context;

    // Prepend style prefix to the prompt
    const prefixedPrompt = `sk3tchpa1nt style illustration of ${prompt}`;

    try {
      const parameters: Record<string, unknown> = {};
      if (negativePrompt !== undefined) {
        parameters.negative_prompt = negativePrompt;
      }
      if (numInferenceSteps !== undefined) {
        parameters.num_inference_steps = numInferenceSteps;
      }
      if (guidanceScale !== undefined) {
        parameters.guidance_scale = guidanceScale;
      }
      if (width !== undefined) {
        parameters.width = width;
      }
      if (height !== undefined) {
        parameters.height = height;
      }
      if (seed !== undefined) {
        parameters.seed = seed;
      }

      const result = await hf.textToImage({
        model,
        inputs: prefixedPrompt,
        parameters,
      });

      // Handle Blob response from Hugging Face API
      let base64: string;
      let mimeType = "image/png";

      // Check if result is a Blob-like object
      const blobLike =
        typeof result === "object" &&
        result !== null &&
        "arrayBuffer" in result &&
        typeof (result as { arrayBuffer?: unknown }).arrayBuffer === "function";

      if (blobLike) {
        const blob = result as { arrayBuffer: () => Promise<ArrayBuffer>; type?: string };
        const arrayBuffer = await blob.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        base64 = buffer.toString("base64");
        if (blob.type) {
          mimeType = blob.type;
        }
      } else if (typeof result === "string") {
        // If it's already a base64 string or data URL
        if (result.startsWith("data:")) {
          return {
            imageUrl: result,
            model,
            prompt: prefixedPrompt,
          };
        }
        base64 = result;
      } else {
        // Try to convert to buffer if it's an ArrayBuffer or similar
        const buffer = Buffer.from(result as ArrayBuffer);
        base64 = buffer.toString("base64");
      }

      const imageUrl = `data:${mimeType};base64,${base64}`;

      return {
        imageUrl,
        model,
        prompt: prefixedPrompt,
      };
    } catch (error) {
      if (error instanceof Error) {
        throw new Error(
          `Failed to generate image with Hugging Face: ${error.message}`,
        );
      }
      throw error;
    }
  },
});

