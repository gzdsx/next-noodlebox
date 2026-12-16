// 门店弹窗集中展示电话、营业时间、点餐和地图入口。门店资料变更时也需核对首页的餐厅结构化数据。
'use client';

import {useRef} from 'react';
import Link from 'next/link';
import {MapPin, ArrowRight, ArrowUpRight, X} from 'lucide-react';
import s from '@/components/frontend/StoryPages.module.css';

export default function FindShop() {
    // 保存原生对话框的引用，供打开、关闭和点击背景时使用。
    const ref = useRef<HTMLDialogElement>(null);
    return <>
        <button type="button" className={s.cta} aria-haspopup="dialog" onClick={()=>ref.current?.showModal()}>
            Find our shop <MapPin size={20} aria-hidden/>
        </button>
        <dialog ref={ref} className={s.dialog} aria-labelledby="shop-heading"
                onClick={event => { if (event.target === event.currentTarget) ref.current?.close(); }}>
            <button type="button" aria-label="Close shop details" className={s.close} onClick={()=>ref.current?.close()}>
                <X size={21} aria-hidden/>
            </button>
            <img src="/banner-e1602186784250.jpg" width="849" height="324" alt="Noodle Box on West Street"/>
            <div className={s.shop}>
                <div className={s.eyebrow}>Delivery &amp; collection</div>
                <h2 id="shop-heading">Drogheda</h2>
                <address>39 West St, Moneymore, Drogheda<br/>Co. Louth, A92 XRX9 · <a href="tel:0419845775">041 984 5775</a></address>
                <dl>
                    <div><dt>Sunday – Thursday</dt><dd>16:30 – 00:30</dd></div>
                    <div><dt>Friday</dt><dd>16:30 – 03:30</dd></div>
                    <div><dt>Saturday</dt><dd>16:30 – 04:00</dd></div>
                </dl>
                <div className={s.location}>
                    <Link className={s.cta} href="/shop">Order now <ArrowRight size={18} aria-hidden/></Link>
                    <a className={s.inlineLink} href="https://www.google.com/maps/search/?api=1&query=Noodle+Box+39+West+St+Drogheda"
                       target="_blank" rel="noopener noreferrer">Map &amp; directions <ArrowUpRight size={16} aria-hidden/></a>
                </div>
            </div>
        </dialog>
    </>;
}
