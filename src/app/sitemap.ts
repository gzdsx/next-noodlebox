// 为正式域名生成公开页面的站点地图，合并固定入口、已发布文章、菜单分类与在售商品。
import type {MetadataRoute} from 'next';

// XML sitemap at /sitemap.xml (SEO 2026-12-09, B1).
// Built on each request from the public read-only API, so new CMS pages and dishes appear by themselves.
export const dynamic = 'force-dynamic';

const SITE = 'https://www.noodlebox.ie';
const API = process.env.NEXT_PUBLIC_API_URL;

// Never listed: admin, cart, checkout, account, login and user pages.
// 过滤账户、后台、购物车和结账等非公开页面。
const EXCLUDED = /^\/(admin|backend|cart|checkout|account|login|auth|user)(\/|$)/i;

// 固定保留配送范围、门店介绍、政策和已有搜索文章的入口。
const STATIC_PATHS = [
    '/',
    '/shop',
    '/delivery-areas',
    '/chinese-takeaway-drogheda',
    '/drogheda-menu-favourites',
    '/gluten-free-chinese-drogheda',
    '/about-us',
    '/food-allergies',
    '/our-memory',
    '/privacy',
    '/terms-conditions',
];

// 某个公开接口失败时返回空值，其他来源的页面仍可生成。
async function getJson(path: string) {
    try {
        const res = await fetch(`${API}${path}`, {headers: {Accept: 'application/json'}, cache: 'no-store'});
        if (!res.ok) {
            return null;
        }
        return await res.json();
    } catch {
        return null;
    }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    // 并行读取文章、商品分类和分组菜单，每次生成时反映后台更新。
    const [pages, categories, grouped] = await Promise.all([
        getJson('/pages?status=publish&limit=100'),
        getJson('/categories?taxonomy=product'),
        getJson('/products/grouped'),
    ]);

    // 以站内路径去重，同一网址只输出一次。
    const entries = new Map<string, MetadataRoute.Sitemap[number]>();
    const add = (path: string, lastModified?: string) => {
        if (!path || EXCLUDED.test(path) || entries.has(path)) {
            return;
        }
        entries.set(path, lastModified ? {url: SITE + path, lastModified} : {url: SITE + path});
    };

    STATIC_PATHS.forEach((path) => add(path));

    for (const page of pages?.data?.items ?? []) {
        if (page?.slug) {
            add(`/${page.slug}`);
        }
    }

    // Same categories as the site menu: not "uncategorized" (15), not the Points Mall (221) or its sub-categories.
    // 分类清单排除未分类项、积分商城和它的直属子分类。
    for (const cat of categories?.data?.items ?? []) {
        if (!cat?.slug || cat.id === 15 || cat.id === 221 || cat.parent_id === 221) {
            continue;
        }
        add(`/category/${cat.slug}`);
    }

    // The dishes listed on /shop.
    // 只收录分组菜单中在售的商品，有更新时间时一并提供修改日期。
    for (const cat of Array.isArray(grouped?.data) ? grouped.data : []) {
        for (const product of cat?.products ?? []) {
            if (product?.slug && product.status === 'onsale') {
                const day = typeof product.updated_at === 'string' ? product.updated_at.slice(0, 10) : undefined;
                add(`/product/${encodeURIComponent(product.slug)}`, day);
            }
        }
    }

    return [...entries.values()];
}
