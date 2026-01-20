import { useEffect, useState, useCallback } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useSubmit, useNavigation } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  InlineStack,
  Button,
  Banner,
  Badge,
  ProgressBar,
  Divider,
  Box,
} from "@shopify/polaris";
import { authenticate } from "~/shopify.server";
import { syncAllProducts } from "~/services/product-sync.server";
import prisma from "~/db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shopDomain = session.shop;

  // Get sync stats
  const productCount = await prisma.product.count({
    where: { shopDomain },
  });

  const cachedImageCount = await prisma.generatedImage.count();

  const lastSyncedProduct = await prisma.product.findFirst({
    where: { shopDomain },
    orderBy: { syncedAt: "desc" },
  });

  // Get total products from Shopify for comparison
  const countResponse = await admin.graphql(`
    query {
      productsCount {
        count
      }
    }
  `);
  const countData = await countResponse.json();
  const totalShopifyProducts = countData.data?.productsCount?.count || 0;

  return json({
    shopDomain,
    productCount,
    totalShopifyProducts,
    cachedImageCount,
    lastSyncedAt: lastSyncedProduct?.syncedAt?.toISOString() || null,
    syncPercentage: totalShopifyProducts > 0 
      ? Math.round((productCount / totalShopifyProducts) * 100)
      : 0,
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session, admin } = await authenticate.admin(request);
  const shopDomain = session.shop;

  const formData = await request.formData();
  const action = formData.get("action");

  if (action === "sync") {
    try {
      const result = await syncAllProducts(admin, shopDomain);
      return json({
        success: true,
        message: `同步完成！成功: ${result.synced}, 失败: ${result.errors}`,
        synced: result.synced,
        errors: result.errors,
      });
    } catch (error) {
      return json({
        success: false,
        message: `同步失败: ${error instanceof Error ? error.message : "Unknown error"}`,
      });
    }
  }

  return json({ success: false, message: "Unknown action" });
};

export default function Index() {
  const {
    shopDomain,
    productCount,
    totalShopifyProducts,
    cachedImageCount,
    lastSyncedAt,
    syncPercentage,
  } = useLoaderData<typeof loader>();

  const submit = useSubmit();
  const navigation = useNavigation();
  const isLoading = navigation.state === "submitting";

  const handleSync = useCallback(() => {
    submit({ action: "sync" }, { method: "post" });
  }, [submit]);

  const formatDate = (dateString: string | null) => {
    if (!dateString) return "从未同步";
    return new Date(dateString).toLocaleString("zh-CN");
  };

  return (
    <Page title="AI 视觉生成器">
      <BlockStack gap="500">
        <Layout>
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  欢迎使用 AI 实时视觉生成平台
                </Text>
                <Text as="p" variant="bodyMd" tone="subdued">
                  当用户访问您的商店时，我们会根据他们的来源和上下文自动生成匹配氛围的产品背景图。
                </Text>
                
                <Divider />

                <InlineStack gap="400" align="space-between" blockAlign="center">
                  <BlockStack gap="200">
                    <Text as="p" variant="bodyMd">
                      商店: <strong>{shopDomain}</strong>
                    </Text>
                    <Text as="p" variant="bodyMd">
                      最后同步: {formatDate(lastSyncedAt)}
                    </Text>
                  </BlockStack>
                  <Button
                    variant="primary"
                    onClick={handleSync}
                    loading={isLoading}
                  >
                    {isLoading ? "同步中..." : "同步产品数据"}
                  </Button>
                </InlineStack>
              </BlockStack>
            </Card>
          </Layout.Section>

          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="300">
                <Text as="h3" variant="headingMd">
                  同步状态
                </Text>
                <Box paddingBlockEnd="200">
                  <ProgressBar progress={syncPercentage} size="small" />
                </Box>
                <InlineStack gap="200" align="space-between">
                  <Text as="p" variant="bodyMd">
                    已同步产品
                  </Text>
                  <Badge tone="success">
                    {productCount} / {totalShopifyProducts}
                  </Badge>
                </InlineStack>
              </BlockStack>
            </Card>
          </Layout.Section>

          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="300">
                <Text as="h3" variant="headingMd">
                  缓存统计
                </Text>
                <InlineStack gap="200" align="space-between">
                  <Text as="p" variant="bodyMd">
                    已缓存图片
                  </Text>
                  <Badge tone="info">{cachedImageCount}</Badge>
                </InlineStack>
                <Text as="p" variant="bodySm" tone="subdued">
                  相同上下文的访客将使用缓存图片
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>

          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="300">
                <Text as="h3" variant="headingMd">
                  运行状态
                </Text>
                <InlineStack gap="200" align="space-between">
                  <Text as="p" variant="bodyMd">
                    服务状态
                  </Text>
                  <Badge tone="success">运行中</Badge>
                </InlineStack>
                <Text as="p" variant="bodySm" tone="subdued">
                  Theme Extension 已激活
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>

        <Layout>
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h3" variant="headingMd">
                  使用指南
                </Text>
                <BlockStack gap="300">
                  <Text as="p" variant="bodyMd">
                    <strong>1. 同步产品数据</strong>
                    <br />
                    点击上方"同步产品数据"按钮，将您的产品信息同步到向量数据库。
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <strong>2. 启用 Theme Extension</strong>
                    <br />
                    在您的主题编辑器中添加我们的 App Block 到首页和产品页面。
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <strong>3. 测试效果</strong>
                    <br />
                    通过带有 UTM 参数的链接访问您的商店，观察产品图片的动态变化。
                    <br />
                    例如: <code>?utm_campaign=holiday_sale&utm_source=instagram</code>
                  </Text>
                </BlockStack>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}


