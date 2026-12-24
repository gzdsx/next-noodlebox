// 顾客菜单的服务端入口。按页面取目录并生成第一屏，随后把同一份数据交给 MenuClient 接管。
import React from 'react';
import {preload, preloadModule} from 'react-dom';
import {firstScreen} from './first-screen.mjs';
import {readCatalog} from './storefront';
import MenuClient from './MenuClient';
import VisitCard from '@/components/frontend/VisitCard';

export default async function Experience({title,kind,slug,look,query}: {title?:string;kind:string;slug?:string;look?:string;query?:string}) {
    const home = kind==='home';
    // 非首页入口也要预取品牌字体和菜单样式，避免直接打开某个商品时先闪出旧版排版。
    if (!home) {
        for (const font of ['Anton-400','DMSans-400']) {
            preload('/nb/assets/'+font+'.woff2',{as:'font',type:'font/woff2',crossOrigin:'anonymous'});
        }
        preload('/nb/menu.css?motion=20261217c',{as:'style'});
        preloadModule('/nb/menu.mjs?motion=20261217c',{as:'script'});
    }
    // 只有积分商城、商品详情和搜索需要同时查积分目录，首页优先取得普通菜单。
    const db = await readCatalog(['points-mall','product','search'].includes(kind));
    const group = db.menu.find(g=>g.slug===slug);
    const product = Object.values(db.products).find(p=>p.slug===slug);
    const caption = title || product?.title || group?.name || 'Noodle Box menu';
    const sections = kind==='points-mall' ? db.points : group ? [group] : db.menu;
    const ids = product ? [product.id] : Array.from(new Set(sections.flatMap(g=>g.items)));
    // 商品下架和整个目录读取失败要分别提示。价格无法确定时不展示可下单的旧数据。
    const missing = (kind==='category'&&!group)||(kind==='product'&&!product);
    const links = <nav aria-label="Browse menu" className="nb-links">
        <a href="/">Home</a><a href="/shop">Menu</a><a href="/points-mall">Points Mall</a>
        <a href="/user/orders">My account</a><a href="/cart">Cart</a>
    </nav>;
    if(!ids.length || missing) return <main className="nb-missing">
        <img alt="Noodle Box" src="/nb/assets/noodlebox-round.png" width="72" height="72"/>
        <h1>{home ? caption : missing && db.menu.length ? 'Item unavailable' : 'Menu temporarily unavailable'}</h1>
        {home && <strong>Menu temporarily unavailable</strong>}
        <p>We couldn’t confirm the latest options and prices. Please try again or call <a href="tel:0419845775">041 984 5775</a>.</p>
        {links}
    </main>;
    // 优先加载当前主图。首屏 HTML 中的商品文字必须经过转义，链接保留在服务端输出里。
    const first = firstScreen(db,look,home?'':kind,slug,query);
    if (first.art) preload(first.art, {as: 'image', fetchPriority: 'high'});
    const catalogueLinks = <div className="nb-ssr-grid">{ids.slice(0,home?8:ids.length).map(id=>{
        const p=db.products[id];return <a key={id} href={'/product/'+p.slug}>{p.title}</a>
    })}</div>;
    const contact = <p><a href="/privacy">Privacy</a> · <a href="/terms-conditions">Terms &amp; conditions</a> · <a href="mailto:benson@noodlebox.ie">benson@noodlebox.ie</a></p>;
    return <main className="nb-menu-page">
        {!home && <link rel="stylesheet" href="/nb/menu.css?motion=20261217c" precedence="nb-design"/>}
        <MenuClient db={db} initialHeading={home ? null : caption}
                    venue={kind!=='product' && db.menu.length>0
                        ? <VisitCard title="Noodle Box — Chinese & Asian Takeaway in Drogheda"/> : null}>
            {/* Generated from the menu templates with escaped catalogue fields. */}
            <div className="nb-design" dangerouslySetInnerHTML={{__html:first.html}}/>
            <div className="nb-static-links">{links}{catalogueLinks}{contact}</div>
        </MenuClient>
    </main>
}

