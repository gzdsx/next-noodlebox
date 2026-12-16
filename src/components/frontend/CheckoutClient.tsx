// 结账页面的外层状态管理，协调点餐公告、购物车和订单结果。
'use client';

import React, {useState} from 'react';
import Link from 'next/link';
import {ArrowLeft, ArrowRight} from 'lucide-react';
import {ResultPage} from '@/components/ui/result-page';
import {useTranslations} from '@/contexts/LocaleContext';
import {useCart} from '@/contexts/CartContext';
import CheckoutForm from './CheckoutForm';
import CheckoutNoticeDialog from './CheckoutNoticeDialog';
import './order.css';

export default function CheckoutClient({options = {}}: {options?: any}) {
    const {clearCart, cartReady, items} = useCart();
    const {t} = useTranslations('ecommerce');
    const [orderNumber, setOrderNumber] = useState<string>();
    // 根据商店的配送时段展示提示，具体能否下单仍由结账流程确认。
    const [showWarning, setShowWarning] = useState(!options.in_delivery_hours);
    const [orderStatus, setOrderStatus] = useState('');

    // 订单结果优先展示，避免下单后清空购物车导致成功页被空状态挡住。
    if (orderStatus) {
        const placed = orderStatus === 'placed';
        const pending = orderStatus === 'pending';
        const online = orderStatus === 'online';
        const number = orderNumber ? ' · ' + orderNumber : '';
        return (
            <section className="nb-order nb-order-result">
                <ResultPage status={placed ? 'success' : online ? 'info' : 'warning'}
                    title={(placed || online ? t('checkout.orderPlaced') : pending ? 'Payment pending' : 'Please check your payment') + number}
                    description={placed ? t('checkout.orderPlacedSubtitle') : online
                        ? 'Go to My Orders to check your payment status.' : pending
                        ? 'Your order has been created. Go to My Orders to complete your payment.'
                        : 'We couldn’t confirm your payment. Check My Orders before trying again.'}>
                    <Link href="/user/orders" className="nb-order-cta">{t('header.myOrders')}<ArrowRight size={18}/></Link>
                    <Link href="/" className="nb-order-back">{t('checkout.backToHome')}</Link>
                </ResultPage>
            </section>
        );
    }

    // 等待购物车确认后再决定是否展示空状态。
    if (!cartReady || !items.length) {
        return (
            <section className="nb-order nb-order-empty">
                {!cartReady ? <p role="status">Loading your cart…</p> : (
                    <>
                        <h1>{t('cart.empty')}</h1>
                        <Link className="nb-order-cta" href="/shop">{t('cart.startShopping')}<ArrowRight size={20}/></Link>
                    </>
                )}
            </section>
        );
    }

    // 下单成功后清理本地购物车并通知积分区更新。
    return (
        <section className="nb-order nb-order-checkout">
            <div className="nb-order-shell">
                <div className="nb-order-head">
                    <h1>{t('checkout.title')}</h1>
                    <Link href="/cart" className="nb-order-clear"><ArrowLeft size={17}/>Edit cart</Link>
                </div>
                <div className="nb-order-cols">
                    <CheckoutForm options={options} onPlaced={(status, number) => {
                        clearCart();
                        setOrderStatus(status);
                        setOrderNumber(number);
                        if (status === 'placed' || status === 'online') {
                            window.dispatchEvent(new Event('nb:refresh-points'));
                        }
                    }}/>
                </div>
                {showWarning && <CheckoutNoticeDialog message={options.order_warning} onClose={() => setShowWarning(false)}/>}
            </div>
        </section>
    );
}
