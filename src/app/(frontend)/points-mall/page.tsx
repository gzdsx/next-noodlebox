// 积分商城保留独立页面和搜索标题，通过共享展示组件进入兑换商品列表。兑换资格与价格沿用商品资料。
import Experience from '@/experience/Experience';
import type {Metadata} from 'next';
export async function generateMetadata(): Promise<Metadata> {
    return {
        title: 'Points Mall - The Best Chinese Takeaway In Drogheda',
    }
}

export default async function Page() {
    return <Experience kind="points-mall" title="Points Mall"/>;
}
