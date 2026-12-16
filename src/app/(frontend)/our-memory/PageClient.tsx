// 顾客点击缩略图后打开本页照片浏览器，全局编号由当前页的偏移量换算。
'use client';

import {useState} from 'react';
import dynamic from 'next/dynamic';
import {Expand} from 'lucide-react';
import s from '@/components/frontend/StoryPages.module.css';

// 放大浏览组件仅在浏览器端使用，避免服务端渲染依赖浏览器的操作。
const Lightbox = dynamic(() => import('yet-another-react-lightbox'), {ssr:false});

type Photo = {id: number; src: string; preview:string; alt: string};
export default function PageClient({images, offset, total}: {images: Photo[]; offset:number; total:number}) {
    // 当前索引为零时展示第一张照片，空值才表示关闭。
    const [active, setActive] = useState<number|null>(null);
    // 前四张预览图优先加载，其他缩略图延后加载。放大时只预取相邻图片。
    return <>
        <div className={s.memory}>
            {images.map((image,index) => (
                <button key={image.id ?? image.src} type="button" aria-label={'Open photo '+(offset+index+1)}
                        aria-haspopup="dialog" onClick={()=>setActive(index)}>
                    <img src={image.preview} alt={image.alt} width={480} height={480}
                         loading={index<4 ? 'eager' : 'lazy'} decoding="async"
                         onError={event => {
                             const photo = event.currentTarget;
                             if (photo.getAttribute('src') !== image.src) photo.src = image.src;
                         }}/>
                    <span className={s.expand} aria-hidden><Expand size={18}/></span>
                </button>
            ))}
        </div>
        {active !== null && <Lightbox
            open index={active} close={() => setActive(null)} slides={images}
            carousel={{preload:1}} styles={{container:{backgroundColor:'#100c09f5'}}}
            controller={{closeOnBackdropClick:true,closeOnPullDown:true}}
            render={{slideFooter: ({slide}) => <span className={s.caption}><b>{offset + images.findIndex(photo=>photo.src===slide.src) + 1}</b> / {total}</span>}}
        />}
    </>;
}
