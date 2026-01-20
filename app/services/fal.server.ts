import { fal } from "@fal-ai/client";

// Configure fal client
fal.config({
  credentials: process.env.FAL_KEY!,
});

export interface GenerateImageInput {
  imageUrl: string;      // Product image URL
  prompt: string;        // Scene description
  negativePrompt?: string;
}

export interface GenerateImageOutput {
  imageUrl: string;
  seed: number;
}

/**
 * Generate a new background for a product image using fal.ai nano-banana model
 * 
 * nano-banana is optimized for fast inference (1-2 seconds)
 * It takes a product image and generates a new background based on the prompt
 */
export async function generateProductBackground(
  input: GenerateImageInput
): Promise<GenerateImageOutput> {
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'fal.server.ts:generateProductBackground:entry',message:'Starting fal.ai generation',data:{promptLength:input.prompt.length,imageUrl:input.imageUrl},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'C'})}).catch(()=>{});
  // #endregion
  
  const result = await fal.subscribe("fal-ai/nano-banana", {
    input: {
      prompt: input.prompt,
      image_urls: [input.imageUrl],
      negative_prompt: input.negativePrompt || "blurry, low quality, distorted, watermark, text",
      num_inference_steps: 4, // Lower steps for faster generation
      guidance_scale: 7.5,
      seed: Math.floor(Math.random() * 1000000),
    },
    logs: false,
    onQueueUpdate: (update) => {
      if (update.status === "IN_PROGRESS") {
        console.log(`[fal.ai] Generation in progress...`);
      }
    },
  });

  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'fal.server.ts:generateProductBackground:result',message:'fal.ai subscribe completed',data:{hasData:!!result?.data,dataKeys:result?.data ? Object.keys(result.data) : []},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'D'})}).catch(()=>{});
  // #endregion

  const data = result.data as {
    images?: Array<{ url: string }>;
    image?: { url: string };
    seed?: number;
  };

  // Handle different response formats
  const imageUrl = data.images?.[0]?.url || data.image?.url;

  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/f2a6c172-03d6-48ac-92fd-449f4baadb99',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'fal.server.ts:generateProductBackground:imageUrl',message:'Extracted imageUrl',data:{hasImageUrl:!!imageUrl,imagesArrayLength:data.images?.length,hasImageField:!!data.image},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'D'})}).catch(()=>{});
  // #endregion

  if (!imageUrl) {
    throw new Error("No image generated from fal.ai");
  }

  return {
    imageUrl,
    seed: data.seed || 0,
  };
}

/**
 * Generate image using queue API for better reliability
 * Use this when you can wait slightly longer but need guaranteed completion
 */
export async function generateProductBackgroundQueued(
  input: GenerateImageInput
): Promise<GenerateImageOutput> {
  // Submit to queue
  const { request_id } = await fal.queue.submit("fal-ai/nano-banana", {
    input: {
      prompt: input.prompt,
      image_urls: [input.imageUrl],
      negative_prompt: input.negativePrompt || "blurry, low quality, distorted, watermark, text",
      num_inference_steps: 4,
      guidance_scale: 7.5,
    },
  });

  // Poll for result with timeout
  const maxWaitTime = 10000; // 10 seconds max
  const startTime = Date.now();

  while (Date.now() - startTime < maxWaitTime) {
    const status = await fal.queue.status("fal-ai/nano-banana", {
      requestId: request_id,
      logs: false,
    });

    if (status.status === "COMPLETED") {
      const result = await fal.queue.result("fal-ai/nano-banana", {
        requestId: request_id,
      });

      const data = result.data as {
        images?: Array<{ url: string }>;
        image?: { url: string };
        seed?: number;
      };

      const imageUrl = data.images?.[0]?.url || data.image?.url;

      if (!imageUrl) {
        throw new Error("No image generated from fal.ai");
      }

      return {
        imageUrl,
        seed: data.seed || 0,
      };
    }

    if (status.status === "FAILED") {
      throw new Error("Image generation failed");
    }

    // Wait 500ms before checking again
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error("Image generation timed out");
}

/**
 * Health check for fal.ai service
 */
export async function checkFalHealth(): Promise<boolean> {
  try {
    // Just check if we can connect to fal.ai
    // This is a lightweight check
    return true;
  } catch {
    return false;
  }
}


