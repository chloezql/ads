/**
 * Storefront API Client
 * 
 * Used to access customer data when they are logged in on the storefront
 */

export interface StorefrontConfig {
  shopDomain: string;
  storefrontAccessToken: string;
}

/**
 * Create a Storefront API client for a specific shop
 */
export function createStorefrontClient(config: StorefrontConfig) {
  const endpoint = `https://${config.shopDomain}/api/2024-10/graphql.json`;

  return {
    async query<T = unknown>(query: string, variables?: Record<string, unknown>): Promise<T> {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Storefront-Access-Token": config.storefrontAccessToken,
        },
        body: JSON.stringify({ query, variables }),
      });

      if (!response.ok) {
        throw new Error(`Storefront API error: ${response.status}`);
      }

      const json = await response.json();
      
      if (json.errors) {
        throw new Error(`Storefront API errors: ${JSON.stringify(json.errors)}`);
      }

      return json.data as T;
    },
  };
}

/**
 * Get customer data using their access token
 */
export async function getCustomerByAccessToken(
  shopDomain: string,
  storefrontAccessToken: string,
  customerAccessToken: string
): Promise<CustomerData | null> {
  const client = createStorefrontClient({
    shopDomain,
    storefrontAccessToken,
  });

  try {
    const data = await client.query<{ customer: StorefrontCustomer | null }>(
      CUSTOMER_QUERY,
      { customerAccessToken }
    );

    if (!data.customer) {
      return null;
    }

    return transformCustomerData(data.customer);
  } catch (error) {
    console.error("Error fetching customer from Storefront API:", error);
    return null;
  }
}

// GraphQL query for customer data
const CUSTOMER_QUERY = `
  query getCustomer($customerAccessToken: String!) {
    customer(customerAccessToken: $customerAccessToken) {
      id
      email
      firstName
      lastName
      tags
      orders(first: 20, sortKey: PROCESSED_AT, reverse: true) {
        edges {
          node {
            id
            orderNumber
            processedAt
            totalPrice {
              amount
              currencyCode
            }
            lineItems(first: 10) {
              edges {
                node {
                  title
                  quantity
                  variant {
                    id
                    title
                    price {
                      amount
                    }
                    product {
                      id
                      title
                      productType
                      tags
                      vendor
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`;

// Types for Storefront API response
interface StorefrontCustomer {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  tags: string[];
  orders: {
    edges: Array<{
      node: {
        id: string;
        orderNumber: number;
        processedAt: string;
        totalPrice: {
          amount: string;
          currencyCode: string;
        };
        lineItems: {
          edges: Array<{
            node: {
              title: string;
              quantity: number;
              variant: {
                id: string;
                title: string;
                price: {
                  amount: string;
                };
                product: {
                  id: string;
                  title: string;
                  productType: string;
                  tags: string[];
                  vendor: string;
                } | null;
              } | null;
            };
          }>;
        };
      };
    }>;
  };
}

// Transformed customer data
export interface CustomerData {
  id: string;
  email: string;
  name: string;
  tags: string[];
  orders: OrderData[];
  preferences: CustomerPreferences;
}

export interface OrderData {
  id: string;
  orderNumber: number;
  processedAt: Date;
  totalAmount: number;
  currency: string;
  items: OrderItemData[];
}

export interface OrderItemData {
  title: string;
  quantity: number;
  price: number;
  productType: string;
  productTags: string[];
  vendor: string;
}

export interface CustomerPreferences {
  favoriteCategories: string[];
  favoriteTags: string[];
  favoriteVendors: string[];
  purchasedProductTitles: string[];
  averageOrderValue: "low" | "medium" | "high" | "premium";
  totalOrders: number;
  totalSpent: number;
  customerSegment: "new" | "returning" | "loyal" | "vip";
}

/**
 * Transform Storefront API customer data into our format
 */
function transformCustomerData(customer: StorefrontCustomer): CustomerData {
  const orders: OrderData[] = customer.orders.edges.map((edge) => {
    const order = edge.node;
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      processedAt: new Date(order.processedAt),
      totalAmount: parseFloat(order.totalPrice.amount),
      currency: order.totalPrice.currencyCode,
      items: order.lineItems.edges.map((itemEdge) => {
        const item = itemEdge.node;
        return {
          title: item.title,
          quantity: item.quantity,
          price: item.variant ? parseFloat(item.variant.price.amount) : 0,
          productType: item.variant?.product?.productType || "",
          productTags: item.variant?.product?.tags || [],
          vendor: item.variant?.product?.vendor || "",
        };
      }),
    };
  });

  const preferences = analyzeCustomerPreferences(orders);

  return {
    id: customer.id,
    email: customer.email,
    name: [customer.firstName, customer.lastName].filter(Boolean).join(" "),
    tags: customer.tags,
    orders,
    preferences,
  };
}

/**
 * Analyze customer orders to extract preferences
 */
function analyzeCustomerPreferences(orders: OrderData[]): CustomerPreferences {
  const categoryCount: Record<string, number> = {};
  const tagCount: Record<string, number> = {};
  const vendorCount: Record<string, number> = {};
  const productTitles: string[] = [];
  let totalSpent = 0;

  for (const order of orders) {
    totalSpent += order.totalAmount;

    for (const item of order.items) {
      // Count categories (product types)
      if (item.productType) {
        categoryCount[item.productType] = (categoryCount[item.productType] || 0) + item.quantity;
      }

      // Count tags
      for (const tag of item.productTags) {
        tagCount[tag] = (tagCount[tag] || 0) + item.quantity;
      }

      // Count vendors
      if (item.vendor) {
        vendorCount[item.vendor] = (vendorCount[item.vendor] || 0) + item.quantity;
      }

      // Collect product titles
      productTitles.push(item.title);
    }
  }

  // Sort by frequency and get top items
  const sortByFrequency = (obj: Record<string, number>) =>
    Object.entries(obj)
      .sort((a, b) => b[1] - a[1])
      .map(([key]) => key);

  const favoriteCategories = sortByFrequency(categoryCount).slice(0, 5);
  const favoriteTags = sortByFrequency(tagCount).slice(0, 10);
  const favoriteVendors = sortByFrequency(vendorCount).slice(0, 3);

  // Calculate average order value
  const avgOrderValue = orders.length > 0 ? totalSpent / orders.length : 0;
  let averageOrderValue: CustomerPreferences["averageOrderValue"];
  if (avgOrderValue < 50) {
    averageOrderValue = "low";
  } else if (avgOrderValue < 150) {
    averageOrderValue = "medium";
  } else if (avgOrderValue < 300) {
    averageOrderValue = "high";
  } else {
    averageOrderValue = "premium";
  }

  // Determine customer segment
  let customerSegment: CustomerPreferences["customerSegment"];
  if (orders.length === 0) {
    customerSegment = "new";
  } else if (orders.length < 3) {
    customerSegment = "returning";
  } else if (orders.length < 10) {
    customerSegment = "loyal";
  } else {
    customerSegment = "vip";
  }

  return {
    favoriteCategories,
    favoriteTags,
    favoriteVendors,
    purchasedProductTitles: [...new Set(productTitles)].slice(0, 15),
    averageOrderValue,
    totalOrders: orders.length,
    totalSpent,
    customerSegment,
  };
}


