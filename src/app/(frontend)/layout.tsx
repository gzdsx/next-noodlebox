// 顾客端公共布局统筹会话、分类、门店资料、购物车和抽奖状态，并保留正式站的 Google Ads 与同意设置。
import {cache} from 'react';
import {LocaleProvider} from "@/contexts/LocaleContext";
import {CartProvider} from "@/contexts/CartContext";
import {auth} from "@/auth";
import Footer from "@/components/frontend/Footer";
import {Toaster} from "sonner";
import {AppProvider} from "@/contexts/AppContext";
import {storeCategories, storeInfo} from '@/experience/storefront';
import {LotteryProvider} from "@/contexts/LotteryContext";
import {Metadata} from "next";
import {SessionProvider} from "next-auth/react";
import CookieClient from "@/components/frontend/CookieClient";
import StoreNotice from "@/components/frontend/StoreNotice";
import Script from "next/script";
import './globals.css';
import '@/experience/brand.css';
import NbFrame from '@/components/frontend/NbFrame';

// Deduplicate metadata and layout reads within this render only.
// 页面元数据和布局共用当前渲染的门店查询，避免同一请求重复读取。
const getConfig = cache(storeInfo);

// 从门店配置生成默认搜索信息，接口临时失败也能继续渲染页面。
export async function generateMetadata():Promise<Metadata> {
    try {
        const config = await getConfig();
        return {
            title: config?.sitename,
            keywords: config?.keywords,
            description: config?.description,
        } as Metadata;
    } catch {
        return {};
    }
}

// 视口设置覆盖手机安全区，内容留白由页面样式处理。
export const viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 1,
    userScalable: false,
    viewportFit: 'cover'
};

// 按请求渲染，保证首屏使用当前顾客的登录状态。
export const dynamic = 'force-dynamic';

export default async function FrontendLayout({
                                                 children,
                                             }: Readonly<{
    children: React.ReactNode;
}>) {
    // 并行获取登录会话、菜单分类和站点资料，减少首屏串行等待。
    const [session, categories, webconfig] = await Promise.all([auth(), storeCategories(), getConfig()]);

    // 正式站在页面可交互后加载广告标签，初始拒绝广告和分析存储，按顾客选择更新。
    return (
        <html lang="en" className="w-full overflow-x-hidden">
        <body className="nb-app">
        <LocaleProvider>
            <SessionProvider session={session}>
                <AppProvider categories={categories??[]} webconfig={{
                    title: webconfig?.sitename,
                    keywords: webconfig?.keywords,
                    description: webconfig?.description,
                    logo: webconfig?.logo,
                    home_page_logo: webconfig?.home_page_logo,
                    home_page_banner_src: webconfig?.home_page_banner_src,
                }}>
                    <CartProvider>
                        <LotteryProvider>
                            <NbFrame>{children}</NbFrame>
                            <Footer/>
                            <CookieClient/>
                            <StoreNotice image={webconfig?.float_image} start={webconfig?.float_display_time_start} end={webconfig?.float_display_time_end}/>
                            <Toaster richColors position="top-center"/>
                        </LotteryProvider>
                    </CartProvider>
                </AppProvider>
            </SessionProvider>
        </LocaleProvider>
        {/* Google Ads tag AW-745057787 (2026-12-09): public pages only, loads after the page is interactive.
            Consent Mode: no ad cookies until the customer clicks "Accept all cookies" (CookieClient). */}
        {process.env.NEXT_PUBLIC_NB_LOCAL !== '1' && <><Script src="https://www.googletagmanager.com/gtag/js?id=AW-745057787" strategy="afterInteractive"/>
        <Script id="google-ads-aw-745057787" strategy="afterInteractive">
            {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('consent', 'default', {ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied'});
try { if (localStorage.getItem('accepted-cookies') === 'yes') gtag('consent', 'update', {ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted', analytics_storage: 'granted'}); } catch (e) {}
gtag('js', new Date());
gtag('config', 'AW-745057787');`}
        </Script></>}
        </body>
        </html>
    );
}
