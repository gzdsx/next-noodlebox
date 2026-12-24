// 首页由服务端输出搜索信息、验证标签和餐厅结构化数据，再交给新版首页组件展示。
import type {Metadata} from 'next';
import {preload, preloadModule} from 'react-dom';
import Experience from '@/experience/Experience';

// SEO 2026-12-09: the home page's own title, description and canonical (B2), one visible <h1> and Restaurant JSON-LD (B3).
// 企业资料和 Meta 网域两项验证均保留在首页元数据中。发布后检查原始响应的网页头部。
export const metadata: Metadata = {
    title: 'Noodle Box - Best Chinese & Asian Takeaway in Drogheda',
    description: 'Order direct from Noodle Box at 39 West St, Drogheda. Signature Noodle Boxes, Munchie Boxes, Bento & Mix & Match Chinese takeaway. Fast local delivery.',
    alternates: {canonical: 'https://www.noodlebox.ie/'},
    // OpenAI business verification for www.noodlebox.ie (2026-12-13): renders <meta name="business-profile-verification"> in <head>.
    other: {'business-profile-verification': 'I9yfGmbpPVdll2GmUNe_U-R235VV63L8lsZvk_U-6jQ',
        'facebook-domain-verification': 'k4xarnc2zlxlpao7y0pnw82nq6othg'},
};

// 餐厅结构化数据包含联系方式、位置、营业时间、社交账号及点餐入口，门店资料变更时一并核对。
const restaurantJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: 'Noodle Box',
    alternateName: 'Noodle Box Drogheda',
    url: 'https://www.noodlebox.ie/',
    logo: 'https://www.noodlebox.ie/logo.png',
    telephone: '+353-41-984-5775',
    email: 'benson@noodlebox.ie',
    priceRange: '€10-€20',
    servesCuisine: ['Chinese', 'Asian', 'Takeaway', 'Noodles', 'Thai'],
    hasMenu: 'https://www.noodlebox.ie/shop',
    acceptsReservations: false,
    address: {
        '@type': 'PostalAddress',
        streetAddress: '39 West St',
        addressLocality: 'Drogheda',
        addressRegion: 'Co. Louth',
        postalCode: 'A92 XRX9',
        addressCountry: 'IE',
    },
    geo: {
        '@type': 'GeoCoordinates',
        latitude: 53.7147,
        longitude: -6.3526,
    },
    openingHoursSpecification: [
        {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'],
            opens: '16:30',
            closes: '00:30',
        },
        {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: 'Friday',
            opens: '16:30',
            closes: '03:30',
        },
        {
            '@type': 'OpeningHoursSpecification',
            dayOfWeek: 'Saturday',
            opens: '16:30',
            closes: '04:00',
        },
    ],
    sameAs: [
        'https://www.facebook.com/noodlebox.dao',
        'https://www.instagram.com/noodlebox_drogheda/',
        'https://www.tiktok.com/@noodleboxdrogheda',
        'https://www.youtube.com/channel/UC5lWEK3xzjWtK0DPerbI_kw',
    ],
    potentialAction: {
        '@type': 'OrderAction',
        target: {
            '@type': 'EntryPoint',
            urlTemplate: 'https://www.noodlebox.ie/shop',
            actionPlatform: [
                'http://schema.org/DesktopWebPlatform',
                'http://schema.org/MobileWebPlatform',
            ],
        },
        deliveryMethod: [
            'http://purl.org/goodrelations/v1#DeliveryModeOwnFleet',
            'http://purl.org/goodrelations/v1#DeliveryModePickUp',
        ],
    },
};

export default async function HomePage({searchParams}: {
    searchParams: Promise<{look?: string | string[]}>;
}) {
    // 提前请求标题和正文字体，减少首次打开页面时的字体切换。
    for (const font of ['Anton-400', 'DMSans-400']) {
        preload('/nb/assets/' + font + '.woff2', {as: 'font', type: 'font/woff2', crossOrigin: 'anonymous'});
    }
    // 首屏并行预载菜单模块，尽早准备轮播和交互。
    preloadModule('/nb/menu.mjs?motion=20261217c', {as: 'script'});
    // 预览外观参数出现多次时只采用第一项，其余首页内容沿用正常入口。
    const {look} = await searchParams;
    // 输出结构化数据前转义小于号，避免内容被浏览器解释成脚本标签。
    return (
        <div>
            <link rel="stylesheet" href="/nb/menu.css?motion=20261217c" precedence="nb-design"/>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: JSON.stringify(restaurantJsonLd).replace(/</g, '\\u003c')}}
            />
            <Experience kind="home" look={Array.isArray(look) ? look[0] : look} title={'Noodle Box — Chinese & Asian Takeaway in Drogheda'}/>
        </div>
    );
}
