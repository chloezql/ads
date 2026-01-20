# Shopify AI 实时视觉生成平台

当用户访问 Shopify 独立站时，App 实时分析来源上下文（UTM 参数、Referrer、时间、天气、用户偏好等），通过 fal.ai 接口在 1-2 秒内生成并替换匹配当前氛围的产品背景图。

## 核心功能

- 🎯 **全方位上下文感知** - 收集 15+ 维度的用户上下文
- 🖼️ **实时生成** - 使用 fal.ai nano-banana 模型快速生成背景
- 🧠 **向量匹配** - 使用 Pinecone 存储产品向量，智能匹配相关产品
- 💾 **智能缓存** - 基于上下文的缓存策略，提高命中率
- 👤 **用户偏好** - 根据购买历史和浏览行为个性化生成
- 🌤️ **天气感知** - 根据用户所在地天气调整场景氛围

## Context 来源（15+ 维度）

| 类别 | 参数 | 说明 |
|------|------|------|
| **UTM** | utm_source, utm_medium, utm_campaign, utm_content | 广告来源追踪 |
| **来源** | referrer_domain | Referrer 域名（非完整 URL） |
| **时间** | timeOfDay, dayOfWeek, isWeekend | 上午/下午/晚上/深夜 |
| **季节** | season, holiday | 春夏秋冬 + 节日检测 |
| **天气** | condition, temperature | 晴/阴/雨/雪 + 冷暖 |
| **地理** | country, region, city, timezone | 用户位置 |
| **设备** | deviceType, screenWidth, language | 移动端/桌面端 |
| **用户偏好** | favoriteCategories, purchaseHistory | 购买历史分析 |
| **浏览行为** | viewedProducts, viewedCategories, cartItems | 匿名访客追踪 |

## 技术栈

- **框架**: Shopify Remix + Node.js
- **向量数据库**: Pinecone
- **嵌入模型**: OpenAI text-embedding-3-small
- **场景生成**: OpenAI GPT-4o-mini
- **图片生成**: fal.ai nano-banana
- **天气 API**: Open-Meteo (免费)
- **缓存**: Redis (可选) + SQLite/Postgres
- **前端注入**: Shopify Theme App Extensions

## 项目结构

```
├── app/
│   ├── routes/
│   │   ├── app._index.tsx          # 管理后台首页
│   │   ├── app.settings.tsx        # 设置页面
│   │   ├── webhooks.tsx            # Webhook 处理器
│   │   └── api.public.generate.ts  # App Proxy 端点
│   ├── services/
│   │   ├── context.server.ts       # 🆕 上下文分析服务
│   │   ├── customer.server.ts      # 🆕 用户偏好服务
│   │   ├── weather.server.ts       # 🆕 天气服务
│   │   ├── pinecone.server.ts      # 向量数据库操作
│   │   ├── openai.server.ts        # Embedding + 提示词
│   │   ├── fal.server.ts           # fal.ai 图片生成
│   │   ├── cache.server.ts         # 智能缓存层
│   │   └── product-sync.server.ts  # 产品同步逻辑
│   ├── shopify.server.ts
│   └── db.server.ts
├── extensions/
│   └── theme-app-extension/
│       ├── blocks/
│       │   ├── ai-hero-image.liquid
│       │   └── ai-product-image.liquid
│       ├── assets/
│       │   └── ai-ads-generator.js     # 🆕 增强版前端脚本
│       └── snippets/
│           └── ai-visual-init.liquid
├── prisma/
│   └── schema.prisma
└── shopify.app.toml
```

## 缓存策略

### 缓存 Key 组成

只使用对场景生成有意义的维度，忽略不影响视觉的参数：

```javascript
{
  p: productId,
  c: utmCampaign,        // 广告活动
  ct: utmContent,        // 内容主题
  s: utmSource,          // 来源
  r: referrerDomain,     // 来源域名（非完整 URL）
  t: timeOfDay,          // 时段桶 (morning/afternoon/evening/night)
  sn: season,            // 季节
  h: holiday,            // 节日
  w: weatherCondition,   // 天气状况
  d: deviceType,         // 设备类型
  up: favoriteCategories // 用户偏好类目 (top 3)
}
```

### 缓存命中场景

| 场景 | 是否命中 |
|------|----------|
| 同一广告活动，同一时段 | ✅ 命中 |
| 同一广告，上午 vs 下午 | ❌ 不命中 |
| 同一广告，晴天 vs 雨天 | ❌ 不命中 |
| 不同广告，相同其他参数 | ❌ 不命中 |
| 同一用户，不同产品 | ❌ 不命中 |

## 安装步骤

### 1. 克隆并安装依赖

```bash
npm install
```

### 2. 配置环境变量

创建 `.env` 文件：

```env
# Shopify App
SHOPIFY_API_KEY=your_api_key
SHOPIFY_API_SECRET=your_api_secret
SCOPES=read_products,write_products,read_content,read_customers
HOST=https://your-app-url.com

# OpenAI
OPENAI_API_KEY=your_openai_key

# fal.ai
FAL_KEY=your_fal_key

# Pinecone
PINECONE_API_KEY=your_pinecone_key
PINECONE_INDEX=shopify-products

# Redis (可选，提升缓存性能)
REDIS_URL=redis://localhost:6379

# Database
DATABASE_URL="file:./dev.db"
```

### 3. 初始化数据库

```bash
npx prisma generate
npx prisma db push
```

### 4. 创建 Pinecone Index

在 Pinecone 控制台创建：
- **Name**: `shopify-products`
- **Dimensions**: `1536`
- **Metric**: `cosine`

### 5. 启动开发服务器

```bash
npm run dev
```

## 数据流

```
用户访问 (带 UTM/Referrer)
        ↓
前端收集全方位 Context
├── UTM 参数
├── 时间/季节/节日
├── 设备信息
├── 地理位置 (需授权)
├── 天气数据
└── 用户浏览历史
        ↓
POST /apps/ai-visual/api/public/generate
        ↓
构建 UserContext 对象
        ↓
生成 Context Hash → 检查缓存
    ↓ (未命中)
获取天气 (Open-Meteo API)
        ↓
合并用户偏好 (购买历史 + 浏览历史)
        ↓
OpenAI GPT-4o-mini 生成场景提示词
├── 考虑时间 (早晨柔光 vs 夜晚氛围)
├── 考虑天气 (雨天 moody vs 晴天明快)
├── 考虑节日 (圣诞装饰 vs 情人节浪漫)
└── 考虑用户偏好 (匹配购买风格)
        ↓
fal.ai nano-banana 生成背景
        ↓
缓存结果 (1小时 TTL)
        ↓
返回图片 URL + 天气数据 (供前端缓存)
        ↓
前端平滑替换图片
```

## API 端点

### POST /apps/ai-visual/api/public/generate

生成 AI 背景图片。

**请求参数:**

```json
{
  "productId": "123456789",
  "imageUrl": "https://cdn.shopify.com/...",
  "pageType": "product",
  
  "utmSource": "instagram",
  "utmCampaign": "holiday_sale",
  "utmContent": "winter_theme",
  "referrer": "https://instagram.com/...",
  
  "timeOfDay": "evening",
  "clientTime": "2024-12-20T18:30:00Z",
  "timezone": "America/New_York",
  
  "deviceType": "mobile",
  "language": "en-US",
  
  "latitude": 40.7128,
  "longitude": -74.0060,
  
  "userPreferences": {
    "viewedCategories": ["shoes", "sportswear"],
    "cartItems": ["Running Shoes Pro"],
    "customerId": "12345",
    "isLoggedIn": true
  }
}
```

**响应:**

```json
{
  "success": true,
  "imageUrl": "https://fal.media/files/...",
  "prompt": "Cozy evening living room, warm firelight, holiday decorations, urban apartment view",
  "cached": false,
  "processingTime": 1850,
  "weather": {
    "condition": "snowy",
    "temperature": "cold"
  },
  "context": {
    "timeOfDay": "evening",
    "season": "winter",
    "holiday": "christmas",
    "weather": "snowy"
  }
}
```

## 场景提示词示例

不同上下文生成的提示词：

| 上下文 | 生成的场景 |
|--------|-----------|
| 圣诞节 + 晚上 + 下雪 | "Cozy living room, warm fireplace glow, Christmas tree lights, snow falling outside window" |
| 夏天 + 周末 + Instagram | "Vibrant beach sunset, golden hour lighting, tropical vibes, lifestyle photography" |
| 情人节 + 购买过珠宝 | "Romantic candlelit dinner, soft pink ambiance, elegant table setting, roses in background" |
| 雨天 + 下午 + Pinterest | "Moody cafe window, rain drops on glass, warm interior lighting, hygge atmosphere" |
| 运动爱好者 + 早晨 | "Dynamic outdoor sunrise, mountain trail, fresh morning dew, active lifestyle" |

## 性能优化

- **智能缓存**: 基于上下文维度的精准缓存，提高命中率
- **天气缓存**: 30 分钟本地缓存，减少 API 调用
- **地理位置缓存**: 1 小时缓存，避免重复请求
- **并行请求**: 天气和产品查询并行执行
- **快速生成**: nano-banana 模型优化为 1-2 秒生成
- **前端预加载**: 模糊效果减少感知等待时间

## 成本估算

| 服务 | 用量 | 预估成本 |
|------|------|----------|
| OpenAI Embedding | 每产品一次 | ~$0.00002/产品 |
| OpenAI GPT-4o-mini | 每次生成 | ~$0.0003/次 (增加了 context) |
| fal.ai nano-banana | 每次生成 | ~$0.003/次 |
| Pinecone | 免费层 | $0 (10k vectors) |
| Open-Meteo | 免费 | $0 |

**示例**: 1000 个独立用户访问（60% 缓存命中）≈ $1.3

## 隐私说明

- 地理位置需要用户授权
- 天气数据通过免费 API 获取，不追踪用户
- 浏览历史仅存储在用户本地 localStorage
- 购买历史仅用于已登录用户的个性化

## License

MIT
