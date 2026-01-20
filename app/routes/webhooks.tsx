import type { ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { authenticate } from "~/shopify.server";
import { syncProductToPinecone, deleteProductFromPinecone, handleAppUninstall } from "~/services/product-sync.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, shop, payload } = await authenticate.webhook(request);

  console.log(`[Webhook] Received ${topic} from ${shop}`);

  try {
    switch (topic) {
      case "PRODUCTS_CREATE":
      case "PRODUCTS_UPDATE": {
        const product = payload as {
          id: number;
          title: string;
          body_html: string;
          handle: string;
          tags: string;
          images: Array<{ src: string }>;
          variants: Array<{ price: string }>;
        };

        // Transform REST webhook payload to GraphQL-like structure
        await syncProductToPinecone(shop, {
          id: `gid://shopify/Product/${product.id}`,
          title: product.title,
          description: product.body_html || "",
          handle: product.handle,
          tags: product.tags ? product.tags.split(", ") : [],
          images: {
            edges: product.images?.map((img) => ({
              node: { url: img.src },
            })) || [],
          },
          variants: {
            edges: product.variants?.map((v) => ({
              node: { price: v.price },
            })) || [],
          },
        });

        console.log(`[Webhook] Synced product: ${product.title}`);
        break;
      }

      case "PRODUCTS_DELETE": {
        const { id } = payload as { id: number };
        await deleteProductFromPinecone(shop, String(id));
        console.log(`[Webhook] Deleted product: ${id}`);
        break;
      }

      case "APP_UNINSTALLED": {
        await handleAppUninstall(shop);
        console.log(`[Webhook] App uninstalled for shop: ${shop}`);
        break;
      }

      default:
        console.log(`[Webhook] Unhandled topic: ${topic}`);
    }

    return json({ success: true });
  } catch (error) {
    console.error(`[Webhook] Error processing ${topic}:`, error);
    return json({ success: false, error: String(error) }, { status: 500 });
  }
};


