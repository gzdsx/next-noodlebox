// 店铺公告弹窗。图片和起止时间都取自后台“店铺设置”里的弹窗图片，每次打开网站弹一次，关掉就能继续看菜单。
'use client';

import {useEffect, useRef, useState} from 'react';
import {X} from 'lucide-react';

// 后台存的是爱尔兰当地时间的文字（YYYY-MM-DD HH:mm:ss），把现在的时间写成同样格式就能直接比先后。
const dublinNow = () => new Date().toLocaleString('sv-SE', {timeZone: 'Europe/Dublin'});

export default function StoreNotice({image, start, end}: {
    image?: string | null;
    start?: string | null;
    end?: string | null;
}) {
    const box = useRef<HTMLDialogElement>(null);
    const [ready, setReady] = useState(false);

    // 图片下载好了再弹，免得先出一个空框。图片打不开就不弹，不影响看菜单。
    useEffect(() => {
        const now = dublinNow();
        if (!image || !start || !end || now < start || now > end) return;
        const picture = new Image();
        picture.onload = () => setReady(true);
        picture.src = image;
        return () => { picture.onload = null; };
    }, [image, start, end]);

    useEffect(() => {
        if (ready) box.current?.showModal();
    }, [ready]);

    if (!ready || !image) return null;

    // 点叉、点图片或点旁边都能关。
    return (
        <dialog ref={box} aria-label="Notice" onClick={() => box.current?.close()}
                className="m-auto w-fit max-w-none overflow-visible border-0 bg-transparent p-0 outline-none backdrop:bg-black/70">
            <img src={image} alt="Notice from Noodle Box"
                 className="block h-auto max-h-[86dvh] w-auto max-w-[min(92vw,34rem)] rounded-2xl"/>
            <button type="button" aria-label="Close"
                    className="absolute right-3 top-3 grid size-11 cursor-pointer place-items-center rounded-full bg-white text-black shadow-lg">
                <X className="size-6"/>
            </button>
        </dialog>
    );
}
