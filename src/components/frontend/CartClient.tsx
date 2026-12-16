// 购物车页面负责区分加载中、空购物车和可结账状态，并处理整车清空。
'use client';

import React, {useEffect, useRef, useState} from 'react';
import Link from 'next/link';
import {ArrowRight, ShoppingBag, Trash2} from 'lucide-react';
import {useCart} from '@/contexts/CartContext';
import {refreshPoints} from '@/contexts/PointsContext';
import {useTranslations} from '@/contexts/LocaleContext';
import CartItemRow from './CartItemRow';
import CartSummary from './CartSummary';
import {OrderNote, useOrderNote} from './OrderNote';
import './order.css';

export default function CartClient() {
    const {items, totalItems, cartReady, removeItem, reloadCart} = useCart();
    const {t} = useTranslations('ecommerce');
    const [confirmClear, setConfirmClear] = useState(false);
    const [clearing, setClearing] = useState(false);
    const hadItems = useRef(false);
    const note = useOrderNote();
    const edit = note.edit;

    // 只有已装有商品的购物车变空时才清除备注，避免首次加载误删草稿。
    useEffect(() => {
        if (!cartReady) return;
        if (hadItems.current && !items.length) {
            edit('');
            setConfirmClear(false);
        }
        hadItems.current = !!items.length;
    }, [items.length, edit, cartReady]);

    // 逐件等待删除结果，使已经完成的删除与剩余商品分开处理。
    async function emptyCart() {
        if (clearing) return;
        setClearing(true);
        try {
            for (const item of items) {
                if (item.id != null) await removeItem(item.id);
            }
        } finally {
            // 即使部分商品删除失败，也要重新核实积分余额。
            if (items.some(item => item.purchase_via === 'point')) refreshPoints();
            await reloadCart();
            setClearing(false);
        }
    }

    // 数据尚未加载完时先显示等待状态，避免空购物车一闪而过。
    if (!cartReady || clearing) return (
        <section className="nb-order nb-order-empty">
            <p role="status">{clearing ? 'Clearing your cart…' : 'Loading your cart…'}</p>
        </section>
    );

    if (!items.length) {
        return (
            <section className="nb-order nb-order-empty">
                <div className="nb-order-bag"><ShoppingBag size={56} strokeWidth={1.7}/></div>
                <h1>{t('cart.empty')}</h1>
                <Link className="nb-order-cta" href="/shop">{t('cart.startShopping')}<ArrowRight size={20}/></Link>
            </section>
        );
    }

    return (
        <section className="nb-order">
            <div className="nb-order-shell">
                <div className="nb-order-head">
                    <h1>{t('cart.title')}<span>{totalItems}</span></h1>
                    {confirmClear ? (
                        <div className="nb-order-confirm">
                            <button type="button" onClick={() => setConfirmClear(false)}>Cancel</button>
                            <button type="button" onClick={emptyCart}>Empty cart</button>
                        </div>
                    ) : (
                        <button className="nb-order-clear" type="button" onClick={() => setConfirmClear(true)}>
                            <Trash2 size={16}/>Clear cart
                        </button>
                    )}
                </div>
                <div className="nb-order-cols">
                    <div className="nb-order-paper">
                        <ul className="nb-order-items">
                            {items.map(item => <CartItemRow key={item.id} item={item}/>)}
                        </ul>
                        <OrderNote note={note}/>
                    </div>
                    <CartSummary/>
                </div>
            </div>
        </section>
    );
}

