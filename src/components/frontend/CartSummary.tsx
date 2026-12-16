// 展示购物车数量和商品小计，按所在页面决定是否提供结账入口。
'use client';

import React from 'react';
import Link from 'next/link';
import {ArrowRight, ReceiptText} from 'lucide-react';
import {useCart} from '@/contexts/CartContext';
import {useTranslations} from '@/contexts/LocaleContext';
import {orderMoney} from './OrderVisuals';

export default function CartSummary({showCheckoutButton = true}: {showCheckoutButton?: boolean}) {
    // 这里只汇总商品价格，配送和付款相关费用在结账时查看。
    const {totalItems, totalPrice} = useCart();
    const {t} = useTranslations('ecommerce');
    return (
        <aside className="nb-order-ticket">
            <h2><ReceiptText size={23}/>{t('checkout.orderSummary')}</h2>
            <dl className="nb-order-costs">
                <div><dt>{t('cart.quantity')}</dt><dd>{totalItems}</dd></div>
                <div><dt>{t('cart.subtotal')}</dt><dd>{orderMoney(totalPrice)}</dd></div>
                <div className="nb-order-total"><dt>{t('cart.total')}</dt><dd>{orderMoney(totalPrice)}</dd></div>
            </dl>
            {showCheckoutButton && (
                <div className="nb-order-actions">
                    <Link href="/checkout" className="nb-order-cta">{t('cart.checkout')}<ArrowRight size={20}/></Link>
                    <Link className="nb-order-back" href="/shop">{t('cart.continueShopping')}</Link>
                </div>
            )}
        </aside>
    );
}
