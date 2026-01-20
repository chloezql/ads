import { useState, useCallback } from "react";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useSubmit, useActionData } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  Text,
  BlockStack,
  TextField,
  Button,
  Banner,
  FormLayout,
  Divider,
  InlineStack,
  Badge,
  Box,
} from "@shopify/polaris";
import { authenticate } from "~/shopify.server";
import { checkFalHealth } from "~/services/fal.server";
import { cleanupExpiredCache } from "~/services/cache.server";
import prisma from "~/db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;

  // Get shop settings
  const shopSettings = await prisma.shopSettings.findUnique({
    where: { shopDomain },
  });

  // Check service health
  const falHealthy = await checkFalHealth();

  return json({
    shopDomain,
    shopSettings: shopSettings || {
      storefrontAccessToken: "",
      enabled: true,
      defaultLoadingStyle: "blur",
      timeoutMs: 5000,
    },
    hasStorefrontToken: !!shopSettings?.storefrontAccessToken,
    falHealthy,
    openaiConfigured: !!process.env.OPENAI_API_KEY,
    pineconeConfigured: !!process.env.PINECONE_API_KEY,
    redisConfigured: !!process.env.REDIS_URL,
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shopDomain = session.shop;

  const formData = await request.formData();
  const action = formData.get("action");

  if (action === "cleanup") {
    const deleted = await cleanupExpiredCache();
    return json({
      success: true,
      message: `清理了 ${deleted} 个过期缓存条目`,
    });
  }

  if (action === "saveSettings") {
    const storefrontAccessToken = formData.get("storefrontAccessToken") as string;
    const enabled = formData.get("enabled") === "true";
    const defaultLoadingStyle = formData.get("defaultLoadingStyle") as string || "blur";
    const timeoutMs = parseInt(formData.get("timeoutMs") as string) || 5000;

    await prisma.shopSettings.upsert({
      where: { shopDomain },
      update: {
        storefrontAccessToken,
        enabled,
        defaultLoadingStyle,
        timeoutMs,
      },
      create: {
        shopDomain,
        storefrontAccessToken,
        enabled,
        defaultLoadingStyle,
        timeoutMs,
      },
    });

    return json({
      success: true,
      message: "设置已保存",
    });
  }

  return json({ success: false });
};

export default function Settings() {
  const { 
    shopDomain,
    shopSettings, 
    hasStorefrontToken,
    falHealthy, 
    openaiConfigured, 
    pineconeConfigured, 
    redisConfigured 
  } = useLoaderData<typeof loader>();
  
  const actionData = useActionData<typeof action>();
  const submit = useSubmit();

  const [storefrontToken, setStorefrontToken] = useState(shopSettings.storefrontAccessToken || "");

  const handleCleanup = useCallback(() => {
    submit({ action: "cleanup" }, { method: "post" });
  }, [submit]);

  const handleSaveSettings = useCallback(() => {
    submit(
      { 
        action: "saveSettings",
        storefrontAccessToken: storefrontToken,
        enabled: "true",
        defaultLoadingStyle: shopSettings.defaultLoadingStyle,
        timeoutMs: String(shopSettings.timeoutMs),
      }, 
      { method: "post" }
    );
  }, [submit, storefrontToken, shopSettings]);

  return (
    <Page title="设置" backAction={{ content: "返回", url: "/app" }}>
      <BlockStack gap="500">
        {actionData?.message && (
          <Banner tone={actionData.success ? "success" : "critical"}>
            {actionData.message}
          </Banner>
        )}

        <Layout>
          {/* Storefront API Configuration */}
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Storefront API 配置
                </Text>
                <Text as="p" variant="bodyMd" tone="subdued">
                  配置 Storefront Access Token 以获取客户购买历史，实现个性化图片生成。
                </Text>
                <Divider />
                
                <FormLayout>
                  <TextField
                    label="Storefront Access Token"
                    value={storefrontToken}
                    onChange={setStorefrontToken}
                    type="password"
                    autoComplete="off"
                    helpText="在 Shopify Admin → 设置 → Apps and sales channels → Develop apps 中创建"
                  />
                  <Button onClick={handleSaveSettings} variant="primary">
                    保存设置
                  </Button>
                </FormLayout>

                <Box paddingBlockStart="200">
                  <InlineStack gap="200" align="start">
                    <Badge tone={hasStorefrontToken ? "success" : "warning"}>
                      {hasStorefrontToken ? "已配置" : "未配置"}
                    </Badge>
                    <Text as="span" variant="bodySm" tone="subdued">
                      {hasStorefrontToken 
                        ? "客户购买历史功能已启用" 
                        : "配置后可获取客户购买历史"}
                    </Text>
                  </InlineStack>
                </Box>
              </BlockStack>
            </Card>
          </Layout.Section>

          {/* How to get Storefront Token */}
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  如何获取 Storefront Access Token
                </Text>
                <Divider />
                <BlockStack gap="200">
                  <Text as="p" variant="bodyMd">
                    <strong>步骤 1:</strong> 进入 Shopify Admin → 设置 → Apps and sales channels
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <strong>步骤 2:</strong> 点击 "Develop apps" → "Create an app"
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <strong>步骤 3:</strong> 配置 Storefront API scopes:
                  </Text>
                  <Box paddingInlineStart="400">
                    <BlockStack gap="100">
                      <Text as="p" variant="bodyMd">
                        • <code>unauthenticated_read_customers</code>
                      </Text>
                      <Text as="p" variant="bodyMd">
                        • <code>unauthenticated_read_product_listings</code>
                      </Text>
                    </BlockStack>
                  </Box>
                  <Text as="p" variant="bodyMd">
                    <strong>步骤 4:</strong> 安装 App 并复制 Storefront Access Token
                  </Text>
                </BlockStack>
              </BlockStack>
            </Card>
          </Layout.Section>

          {/* Service Status */}
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  服务状态
                </Text>
                <Divider />

                <InlineStack gap="400" align="space-between">
                  <Text as="p" variant="bodyMd">
                    fal.ai 图片生成
                  </Text>
                  <Badge tone={falHealthy ? "success" : "critical"}>
                    {falHealthy ? "已连接" : "未配置"}
                  </Badge>
                </InlineStack>

                <InlineStack gap="400" align="space-between">
                  <Text as="p" variant="bodyMd">
                    OpenAI 嵌入 & 提示词
                  </Text>
                  <Badge tone={openaiConfigured ? "success" : "critical"}>
                    {openaiConfigured ? "已配置" : "未配置"}
                  </Badge>
                </InlineStack>

                <InlineStack gap="400" align="space-between">
                  <Text as="p" variant="bodyMd">
                    Pinecone 向量数据库
                  </Text>
                  <Badge tone={pineconeConfigured ? "success" : "critical"}>
                    {pineconeConfigured ? "已配置" : "未配置"}
                  </Badge>
                </InlineStack>

                <InlineStack gap="400" align="space-between">
                  <Text as="p" variant="bodyMd">
                    Storefront API (客户数据)
                  </Text>
                  <Badge tone={hasStorefrontToken ? "success" : "warning"}>
                    {hasStorefrontToken ? "已配置" : "可选"}
                  </Badge>
                </InlineStack>

                <InlineStack gap="400" align="space-between">
                  <Text as="p" variant="bodyMd">
                    Redis 缓存
                  </Text>
                  <Badge tone={redisConfigured ? "success" : "info"}>
                    {redisConfigured ? "已配置" : "使用数据库缓存"}
                  </Badge>
                </InlineStack>
              </BlockStack>
            </Card>
          </Layout.Section>

          {/* Cache Management */}
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  缓存管理
                </Text>
                <Text as="p" variant="bodyMd" tone="subdued">
                  生成的图片会缓存 1 小时。相同上下文的访客将使用缓存图片，减少 API 调用成本。
                </Text>
                <Divider />
                <Button onClick={handleCleanup}>清理过期缓存</Button>
              </BlockStack>
            </Card>
          </Layout.Section>

          {/* Environment Variables */}
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  环境变量配置
                </Text>
                <Text as="p" variant="bodyMd" tone="subdued">
                  请在您的部署环境中配置以下环境变量：
                </Text>
                <Divider />
                <BlockStack gap="200">
                  <Text as="p" variant="bodyMd">
                    <code>SHOPIFY_API_KEY</code> - Shopify App API Key
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <code>SHOPIFY_API_SECRET</code> - Shopify App API Secret
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <code>OPENAI_API_KEY</code> - OpenAI API Key
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <code>FAL_KEY</code> - fal.ai API Key
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <code>PINECONE_API_KEY</code> - Pinecone API Key
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <code>PINECONE_INDEX</code> - Pinecone Index Name
                  </Text>
                  <Text as="p" variant="bodyMd">
                    <code>REDIS_URL</code> - Redis URL (可选)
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
