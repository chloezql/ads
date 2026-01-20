import { Pinecone } from "@pinecone-database/pinecone";

let pineconeClient: Pinecone | null = null;

export function getPineconeClient(): Pinecone {
  if (!pineconeClient) {
    pineconeClient = new Pinecone({
      apiKey: process.env.PINECONE_API_KEY!,
    });
  }
  return pineconeClient;
}

export function getProductIndex() {
  const client = getPineconeClient();
  const indexName = process.env.PINECONE_INDEX || "shopify-products";
  return client.index(indexName);
}

export interface ProductVector {
  id: string;
  values: number[];
  metadata: {
    shopDomain: string;
    productId: string;
    title: string;
    handle: string;
    imageUrl: string;
    description: string;
    tags: string[];
    price: string;
  };
}

/**
 * Upsert a product vector into Pinecone
 */
export async function upsertProductVector(vector: ProductVector): Promise<void> {
  const index = getProductIndex();
  await index.upsert([
    {
      id: vector.id,
      values: vector.values,
      metadata: vector.metadata,
    },
  ]);
}

/**
 * Delete a product vector from Pinecone
 */
export async function deleteProductVector(id: string): Promise<void> {
  const index = getProductIndex();
  await index.deleteOne(id);
}

/**
 * Delete all vectors for a specific shop
 */
export async function deleteShopVectors(shopDomain: string): Promise<void> {
  const index = getProductIndex();
  // Use metadata filtering to delete all vectors for this shop
  await index.deleteMany({
    filter: {
      shopDomain: { $eq: shopDomain },
    },
  });
}

/**
 * Query Pinecone for similar products based on context embedding
 */
export async function queryProductsByContext(
  contextEmbedding: number[],
  shopDomain: string,
  topK: number = 5
): Promise<ProductVector["metadata"][]> {
  const index = getProductIndex();
  
  const results = await index.query({
    vector: contextEmbedding,
    topK,
    includeMetadata: true,
    filter: {
      shopDomain: { $eq: shopDomain },
    },
  });

  return results.matches?.map((match) => match.metadata as ProductVector["metadata"]) || [];
}

/**
 * Query for a specific product by ID
 */
export async function getProductVector(
  productId: string,
  shopDomain: string
): Promise<ProductVector["metadata"] | null> {
  const index = getProductIndex();
  const vectorId = `${shopDomain}_${productId}`;
  
  const result = await index.fetch([vectorId]);
  const record = result.records?.[vectorId];
  
  if (record && record.metadata) {
    return record.metadata as ProductVector["metadata"];
  }
  
  return null;
}


