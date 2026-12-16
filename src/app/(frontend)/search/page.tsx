// 菜单搜索页从网址读取查询词。搜索参数重复时只采用第一项，再交给菜单展示组件。
import Experience from '@/experience/Experience';
import type {Metadata} from 'next';
export const metadata: Metadata = {
    title: 'Search Results - The Best Chinese Takeaway In Drogheda',
}

export default async function Page({searchParams}: {searchParams: Promise<{q?:string|string[]}>}) {
    const {q} = await searchParams;
    return <Experience kind="search" title="Search the menu" query={Array.isArray(q) ? q[0] : q}/>;
}
