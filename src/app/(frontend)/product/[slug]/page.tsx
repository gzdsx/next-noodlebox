// 保留商品直达网址，用后台的标题和简介生成搜索信息，并在新版界面打开对应商品。
import Experience from '@/experience/Experience';
import React from "react";
import Link from 'next/link';
import {Button} from '@/components/ui/button';
import {apiGet} from '@/lib/api';
import {getTranslations} from '@/lib/i18n';
import {
    Breadcrumb,
    BreadcrumbItem,
    BreadcrumbLink,
    BreadcrumbList, BreadcrumbPage,
    BreadcrumbSeparator
} from "@/components/ui/breadcrumb";
import {ProductInfoClient} from "@/components/frontend/ProductInfoClient";
import {Product} from "@/types";
import {Metadata} from "next";

// 商品资料请求失败时返回空值，保留默认站点标题。
async function fetchProduct(id: string): Promise<Product | null> {
    try {
        const response = await apiGet(`/products/${id}`);
        return {...response.data};
    } catch {
        return null;
    }
}

// 使用原商品标识构造规范网址，让搜索结果能链接到该商品。
export async function generateMetadata({params}: { params: Promise<{ slug: string }> }): Promise<Metadata> {
    const {slug} = await params;
    const product = await fetchProduct(slug);
    return {
        title: product?.title ? `${product.title} | Noodle Box Drogheda` : 'Noodle Box Drogheda',
        description: product?.description,
        alternates: {canonical: `https://www.noodlebox.ie/product/${slug}`},
    }
}


// 将该标识交给共享展示组件，复用商品选项与加购流程。
export default async function Page({params}:{params:Promise<{slug:string}>}) {
    return <Experience kind="product" slug={(await params).slug}/>;
}
