// 购物车和订单共用的商品图片、规格文字及金额展示。
'use client';

import React, {useState} from 'react';
import {ShoppingBag, Ticket, Coins} from 'lucide-react';
import type {CartItem} from '@/types';
import {orderImages} from './orderImages';

// 优先显示本地缩略图，缺图时回退到商家图片或默认图标。
export function ItemPhoto({item}: {item: CartItem}) {
    const art = orderImages[item.product_id];
    const [failed, setFailed] = useState<null | 'cover' | 'photo'>(null);
    const filename = art ? '/nb/assets/' + art[0] : '';
    const useArt = !!filename && !failed;
    const source = useArt ? filename + '-144.webp' : item.image;
    return (
        <span className="nb-order-photo" data-look={useArt ? art[1] : 'photo'} aria-hidden>
            {source && failed !== 'photo' ? (
                <img alt="" loading="lazy" decoding="async" src={source}
                     srcSet={useArt ? filename + '-144.webp 144w, ' + filename + '-360.webp 360w' : undefined}
                     sizes="(max-width: 700px) 68px, 85px"
                     onError={() => setFailed(useArt ? 'cover' : 'photo')}/>
            ) : <ShoppingBag size={24}/>}
        </span>
    );
}

// 过滤无内容的选项，并区分积分兑换与抽奖商品。
export function ItemDetails({item}: {item: CartItem}) {
    const choices = [
        ...(Array.isArray(item.options) ? item.options.map(o => o.value) : []),
        ...(Array.isArray(item.additional_options) ? item.additional_options.map(o => o.name) : []),
    ].filter(v => !!v && !/^none$/i.test(v));
    return (
        <div className="nb-order-details">
            <h3>{item.title}</h3>
            {choices.length > 0 && <p>{choices.join(' · ')}</p>}
            {item.purchase_via === 'point' &&
                <span className="nb-order-reward"><Coins size={15} aria-hidden/>Purchase via Points</span>}
            {item.purchase_via === 'lottery' &&
                <span className="nb-order-reward"><Ticket size={15} aria-hidden/>Lottery Prize</span>}
        </div>
    );
}

// 欧元金额保留两位小数，无法识别的金额用占位符显示。
export function orderMoney(amount: string | number) {
    const n = Number(amount);
    return Number.isFinite(n) ? '€' + n.toFixed(2) : '—';
}

