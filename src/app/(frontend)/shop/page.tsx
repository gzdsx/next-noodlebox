// 保留原商店网址和规范链接，访问时直接打开点餐菜单。
import Experience from '@/experience/Experience';
import type {Metadata} from 'next';
export const metadata: Metadata = {
    title: 'Drogheda Shop | Noodle Box Drogheda',
    alternates: {canonical: 'https://www.noodlebox.ie/shop'},
}

// 只有查询参数明确指定查看全部时才传入全部分类标识。
export default async function Page({searchParams}: {searchParams: Promise<{view?:string|string[]}>}) {
    const {view} = await searchParams;
    return <Experience kind="shop" title="Drogheda shop" slug={(Array.isArray(view) ? view[0] : view)==='all'?'all':undefined}/>;
}
