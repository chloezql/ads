import type { AdminApiContext } from "@shopify/shopify-app-remix/server";
import prisma from "~/db.server";
import { generateEmbedding } from "./openai.server";
import { upsertProductVector, deleteProductVector, deleteShopVectors } from "./pinecone.server";

interface ShopifyProduct {
  id: string;
  title: string;
  description: string;
  handle: string;
  tags: string[];
  images: {
    edges: Array<{
      node: {
        url: string;
      };
    }>;
  };
  variants: {
    edges: Array<{
      node: {
        price: string;
      };
    }>;
  };
}

/**
 * Extract numeric product ID from Shopify GID
 */
function extractProductId(gid: string): string {
  // gid://shopify/Product/123456789 -> 123456789
  const parts = gid.split("/");
  return parts[parts.length - 1];
}

/**
 * Sync a single product to Pinecone
 */
export async function syncProductToPinecone(
  shopDomain: string,
  product: ShopifyProduct
): Promise<void> {
  const productId = extractProductId(product.id);
  const vectorId = `${shopDomain}_${productId}`;

  // Create text for embedding: title + description + tags
  const embeddingText = [
    product.title,
    product.description || "",
    product.tags.join(" "),
  ]
    .filter(Boolean)
    .join(" ");

  // Generate embedding
  const embedding = await generateEmbedding(embeddingText);

  // Get image URL
  const imageUrl = product.images.edges[0]?.node.url || "";

  // Get price
  const price = product.variants.edges[0]?.node.price || "0.00";

  // Upsert to Pinecone
  await upsertProductVector({
    id: vectorId,
    values: embedding,
    metadata: {
      shopDomain,
      productId,
      title: product.title,
      handle: product.handle,
      imageUrl,
      description: product.description || "",
      tags: product.tags,
      price,
    },
  });

  // Update local DB record
  await prisma.product.upsert({
    where: { id: productId },
    update: {
      title: product.title,
      description: product.description,
      handle: product.handle,
      imageUrl,
      vectorId,
      syncedAt: new Date(),
    },
    create: {
      id: productId,
      shopDomain,
      title: product.title,
      description: product.description,
      handle: product.handle,
      imageUrl,
      vectorId,
    },
  });

  console.log(`[Sync] Product synced: ${product.title} (${productId})`);
}

/**
 * Delete a product from Pinecone
 */
export async function deleteProductFromPinecone(
  shopDomain: string,
  productId: string
): Promise<void> {
  const vectorId = `${shopDomain}_${productId}`;

  await deleteProductVector(vectorId);

  // Remove from local DB
  await prisma.product.delete({
    where: { id: productId },
  }).catch(() => {
    // Ignore if not found
  });

  console.log(`[Sync] Product deleted: ${productId}`);
}

/**
 * Sync all products for a shop
 */
export async function syncAllProducts(
  admin: AdminApiContext["admin"],
  shopDomain: string
): Promise<{ synced: number; errors: number }> {
  let synced = 0;
  let errors = 0;
  let hasNextPage = true;
  let cursor: string | null = null;

  while (hasNextPage) {
    const query = `
      query GetProducts($cursor: String) {
        products(first: 50, after: $cursor) {
          edges {
            node {
              id
              title
              description
              handle
              tags
              images(first: 1) {
                edges {
                  node {
                    url
                  }
                }
              }
              variants(first: 1) {
                edges {
                  node {
                    price
                  }
                }
              }
            }
            cursor
          }
          pageInfo {
            hasNextPage
          }
        }
      }
    `;

    const response = await admin.graphql(query, {
      variables: { cursor },
    });

    const data = await response.json();
    const products = data.data?.products;

    if (!products?.edges?.length) {
      break;
    }

    for (const edge of products.edges) {
      try {
        await syncProductToPinecone(shopDomain, edge.node);
        synced++;
      } catch (error) {
        console.error(`[Sync] Error syncing product ${edge.node.id}:`, error);
        errors++;
      }
    }

    hasNextPage = products.pageInfo.hasNextPage;
    cursor = products.edges[products.edges.length - 1]?.cursor || null;
  }

  return { synced, errors };
}

/**
 * Handle app uninstall - clean up all data for the shop
 */
export async function handleAppUninstall(shopDomain: string): Promise<void> {
  // Delete all vectors from Pinecone
  await deleteShopVectors(shopDomain);

  // Delete all local products
  await prisma.product.deleteMany({
    where: { shopDomain },
  });

  // Delete all cached images
  await prisma.generatedImage.deleteMany({
    where: {
      productId: {
        in: (await prisma.product.findMany({
          where: { shopDomain },
          select: { id: true },
        })).map((p) => p.id),
      },
    },
  }).catch(() => {
    // Might already be deleted
  });

  console.log(`[Uninstall] Cleaned up data for shop: ${shopDomain}`);
}


