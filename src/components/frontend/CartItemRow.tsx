// 单条购物车商品的展示、改数量和移除操作。
'use client';

import React, {useState} from 'react';
import {Trash2, Minus, Plus} from 'lucide-react';
import {useCart} from '@/contexts/CartContext';
import {refreshPoints} from '@/contexts/PointsContext';
import {useTranslations} from '@/contexts/LocaleContext';
import type {CartItem} from '@/types';
import {ItemDetails, ItemPhoto, orderMoney} from './OrderVisuals';

export default function CartItemRow({item}: {item: CartItem}) {
    const {updateQuantity, removeItem} = useCart();
    const {t} = useTranslations('ecommerce');
    const [busy, setBusy] = useState(false);
    const quantity = Number(item.quantity);
    // 一项操作未结束前锁住本行，防止连续点击重复提交。
    const change = async (delta: number) => {
        if (busy) return;
        setBusy(true);
        try {
            // 加减操作按差额更新数量，移除操作另走删除流程。
            if (delta) await updateQuantity(item.id || 0, quantity + delta);
            else await removeItem(item.id || 0);
        } finally {
            // 涉及积分的变更结束后重新查询余额，避免按前端估值推算退款。
            if (item.purchase_via === 'point') refreshPoints();
            setBusy(false);
        }
    };
    return (
        <li className="nb-order-item" aria-busy={busy}>
            <ItemPhoto item={item}/>
            <ItemDetails item={item}/>
            <div className="nb-order-qty" role="group" aria-label={t('cart.quantity') + ' · ' + item.title}>
                <button type="button" aria-label="Decrease quantity" disabled={busy || quantity <= 1}
                        onClick={() => change(-1)}><Minus size={16}/></button>
                <span aria-live="polite">{quantity}</span>
                <button type="button" aria-label="Increase quantity" disabled={busy || quantity >= 999}
                        onClick={() => change(1)}><Plus size={16}/></button>
            </div>
            <div className="nb-order-item-price">
                <strong>{orderMoney(item.price * quantity)}</strong>
                {quantity > 1 && <small>{orderMoney(item.price)} each</small>}
            </div>
            <button type="button" className="nb-order-remove" aria-label={'Remove ' + item.title}
                    onClick={() => change(0)} disabled={busy}><Trash2 size={18}/></button>
        </li>
    );
}
