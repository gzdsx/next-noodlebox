// 保留旧分类直达链接，按网址中的分类标识打开新版菜单。
import Experience from '@/experience/Experience';
import {apiGet} from "@/lib/api";
import PageClient from "./PageClient";
import {Metadata} from "next";

// 服务端查询分类名称，查询失败时允许页面使用默认站点标题。
const fetchCategory = async (slug: string) => {
    try {
        const response = await apiGet(`/categories/${slug}`);
        return response.data;
    } catch (e) {
        console.log('获取分类失败:', e);
        return null;
    }
}

// 此处保留原分类列表查询助手，当前页面由 Experience 负责展示商品。
const fetchProducts = async (categoryId: number) => {
    try {
        const response = await apiGet(`/products`, {category_id: categoryId, limit: 100});
        return response.data.items;
    } catch (e) {
        console.log('获取产品失败:', e);
        return [];
    }
}

// 分类的规范网址保留原标识，便于从搜索结果直接访问。
export async function generateMetadata({params}: {params: Promise<{slug: string}>}):Promise<Metadata> {
    const {slug} = await params;
    const category = await fetchCategory(slug);
    return {
        title: category?.name ? `${category.name} | Noodle Box Drogheda` : 'Noodle Box Drogheda',
        alternates: {canonical: `https://www.noodlebox.ie/category/${slug}`},
    }
}

// 原样传入分类标识，让菜单定位到链接指定的分类。
export default async function Page({params}:{params:Promise<{slug:string}>}) {
    return <Experience kind="category" slug={(await params).slug}/>;
}
