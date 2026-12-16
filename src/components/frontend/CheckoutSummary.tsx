// 结账明细使用同一份服务端报价展示费用和应付总额。
'use client';

import React from 'react';
import {ReceiptText} from 'lucide-react';
import {useCart} from '@/contexts/CartContext';
import {useTranslations} from '@/contexts/LocaleContext';
import {ItemDetails, ItemPhoto, orderMoney} from './OrderVisuals';

import type {OrderQuote} from './checkoutQuote';
export type CheckoutOrderInfo = OrderQuote;

// 配送费、手续费和优惠取自报价，页面不再单独推算。
export default function CheckoutSummary({orderData, calculating}: {orderData: CheckoutOrderInfo | null; calculating: boolean}) {
    // 购物车提供商品明细，结账金额以已核实的报价为准。
    const {totalItems, items} = useCart();
    const {t} = useTranslations('ecommerce');
    return (
        <aside className="nb-order-ticket" aria-busy={calculating}>
            <h2><ReceiptText size={23}/>{t('checkout.orderSummary')}<span>{totalItems}</span></h2>
            <ul className="nb-order-lines">
                {items.map(item => (
                    <li key={item.id}>
                        <ItemPhoto item={item}/>
                        <ItemDetails item={item}/>
                        <span className="nb-order-item-price">
                            <strong>{orderMoney(item.price * item.quantity)}</strong>
                            <small>× {item.quantity}</small>
                        </span>
                    </li>
                ))}
            </ul>
            <dl className="nb-order-costs" aria-live="polite">
                <div><dt>{t('cart.subtotal')}</dt><dd>{orderData ? orderMoney(orderData.subtotal) : '—'}</dd></div>
                <div><dt>Delivery fee</dt><dd>{orderData ? orderMoney(orderData.shipping_total) : '—'}</dd></div>
                {orderData && Number(orderData.payment_fee) > 0 &&
                    <div><dt>ADM fee</dt><dd>{orderMoney(orderData.payment_fee)}</dd></div>}
                {orderData?.discount_lines?.map((row, i) => <div key={i}>
                    <dt>{row.name}{row.name === 'Points deduction' ? ' (' + orderData.use_points_value + ' pts)' : ''}</dt>
                    <dd>−{orderMoney(Number(row.total))}</dd>
                </div>)}
                <div className="nb-order-total"><dt>{t('cart.total')}</dt><dd>{calculating ? 'Updating…' : orderData ? orderMoney(orderData.total) : '—'}</dd></div>
            </dl>
        </aside>
    );
}
