// 门店相册由后台决定照片和排列顺序，服务端按页读取，浏览器只接收当前页的照片。
import {apiGet} from '@/lib/api';
import type {Metadata} from 'next';
import Link from 'next/link';
import {ArrowLeft, ArrowRight} from 'lucide-react';
import StoryHeading from '@/components/frontend/StoryHeading';
import s from '@/components/frontend/StoryPages.module.css';
import PageClient from './PageClient';
import {localPhoto} from './photoAssets';
import 'yet-another-react-lightbox/styles.css';

// 每页三十张，接口偏移量、页数和全局照片编号都依此计算。
const size = 28;
interface MemoryPhoto {id:number;src:string;thumbnail?:string;name?:string}
// 分开记录空相册与请求失败，让界面分别提供返回或重试操作。
async function getImages(page: number) {
    try {
        const {data} = await apiGet('/shops/1/images', {offset: (page - 1) * size, limit: size});
        const list: MemoryPhoto[] = Array.isArray(data?.items) ? data.items : [];
        return {items:list, total:Math.max(Number(data?.total)||0, list.length), failed:false};
    } catch {
        return {items:[],total:0,failed:true};
    }
}

export const metadata: Metadata = {
    title: 'Our Memory | Noodle Box Drogheda',
    alternates: {canonical: 'https://www.noodlebox.ie/our-memory'},
};

// 只列首页、末页和当前页附近的页码，避免长相册挤满手机屏幕。
function Pages({page,count}: {page:number;count:number}) {
    if (count < 2) return null;
    const pages = Array.from(new Set([1, page - 1, page, page + 1, count]))
        .filter(n => n >= 1 && n <= count).sort((a,b) => a-b);
    const href = (n:number) => '/our-memory?page='+n;
    return (
        <nav className={s.pager} aria-label="Gallery pages">
            {page > 1 && <Link prefetch={false} aria-label="Previous page" href={href(page-1)}><ArrowLeft size={20}/></Link>}
            {pages.flatMap((n,i) => [
                i>0 && n-pages[i-1]>1 ? <span key={'gap-'+n} aria-hidden>…</span> : null,
                <Link prefetch={false} href={href(n)} key={n} aria-label={'Page '+n}
                      aria-current={page===n ? 'page' : undefined}>{n}</Link>
            ])}
            {page < count && <Link prefetch={false} aria-label="Next page" href={href(page+1)}><ArrowRight size={20}/></Link>}
        </nav>
    );
}

export default async function Page({searchParams}: {searchParams: Promise<{page?:string|string[]}>}) {
    // 限制页码为有效正整数，偏移量超出安全范围时回到第一页。
    const n = Number((await searchParams).page);
    const page = Number.isSafeInteger(n) && n > 0 && Number.isSafeInteger(n * size) ? n : 1;
    const {items, total, failed} = await getImages(page);
    const count = Math.ceil(total / size);
    const offset = (page - 1) * size;
    // 先按原图地址查本地资源，未命中时继续用后台的缩略图和原图。
    const photos = items.map((item, i) => {
        const original = item.src || item.thumbnail || '';
        const local = localPhoto(original);
        return {
            id:item.id, src:local || original,
            preview:local || item.thumbnail || original,
            alt:item.name || 'Noodle Box memory ' + (offset+i+1),
        };
    });
    // 按当前页重新挂载图片浏览器，翻页时不沿用上一页的放大位置。
    return (
        <section className={s.paper}>
            <div className={s.wrap}>
                <StoryHeading title="Our memory" link={{href:'/about-us',label:'Our story'}}/>
                {photos.length > 0
                    ? <PageClient key={page} images={photos} offset={offset} total={total}/>
                    : <div className={s.empty}>
                        <p>{failed ? 'We couldn’t load the photos just now.' : 'There are no photos on this page.'}</p>
                        <a href="/our-memory">{failed ? 'Try again' : 'Back to the gallery'}</a>
                    </div>}
                {page <= count && <Pages page={page} count={count}/>}
            </div>
        </section>
    );
}
