// 订单历史列表展示明细、再次购买和补付款，并按订单变化同步积分。
'use client';

import {useEffect, useRef, useState} from 'react';
import {useMemberPoints} from '@/contexts/PointsContext';
import {watchOrderHistory, orderState, canPayOrder, confirmPayable} from './watchOrderHistory';
import {Badge} from '@/components/ui/badge';
import {EmptyState} from '@/components/ui/empty-state';
import {Spinner} from '@/components/ui/spinner';
import {apiPost} from '@/lib/frontendApi';
import {useTranslations} from '@/contexts/LocaleContext';
import {Order, OrderItem} from "@/types";
import {Button} from "@/components/ui/button";
import {toast} from "sonner";
import {useCart} from "@/contexts/CartContext";
import CustomPagination from "@/components/frontend/CustomPagination";
import {capitalize} from "@/lib/utils";

const statusMap: Record<string, { color: string; key: string }> = {
    pending: {color: 'orange', key: 'pending'},
    processing: {color: 'blue', key: 'paid'},
    delivering: {color: 'cyan', key: 'shipped'},
    completed: {color: 'green', key: 'completed'},
    cancelled: {color: 'red', key: 'cancelled'},
    refunded: {color: 'purple', key: 'refunded'},
};

const statusBadgeClass: Record<string, string> = {
    orange: 'bg-orange-100 text-orange-700 hover:bg-orange-100',
    blue: 'bg-blue-100 text-blue-700 hover:bg-blue-100',
    cyan: 'bg-cyan-100 text-cyan-700 hover:bg-cyan-100',
    green: 'bg-green-100 text-green-700 hover:bg-green-100',
    red: 'bg-red-100 text-red-700 hover:bg-red-100',
    purple: 'bg-purple-100 text-purple-700 hover:bg-purple-100',
    default: '',
};

const pageSize = 10;

export default function OrderHistoryList() {
    const {reloadCart} = useCart();
    const {t} = useTranslations('ecommerce');
    const [orders, setOrders] = useState<Order[]>([]);
    const [status, setStatus] = useState<'loading' | 'error' | 'done'>('loading');
    const [retry, setRetry] = useState(0);
    const [total, setTotal] = useState(0);
    const [offset, setOffset] = useState(0);

    // 兼容历史订单中数组和对象两类选项格式。
    const renderOptions = (item: OrderItem) => {
        try {
            const names: string[] = [];
            const regex = /^(?!.*(none|original)).*$/i;
            if (Array.isArray(item.options)) {
                item.options?.forEach(option => {
                    if (regex.test(option.value || '')) {
                        names.push(option.value as string);
                    }
                });
            } else {
                Object.values(item.options || {}).forEach(option => {
                    if (regex.test(option as string)) {
                        names.push(option as string);
                    }
                });
            }

            // 额外选购项单独整理，方便核对原订单内容。
            if (Array.isArray(item.additional_options)) {
                item.additional_options?.forEach(option => {
                    if (regex.test(option.name)) {
                        names.push(option.name);
                    }
                })
            }

            // 保留顾客对单件商品填写的备注。
            if (Array.isArray(item.comments)) {
                item.comments?.forEach(comment => {
                    names.push(`${comment.type}: ${comment.name}`);
                })
            }
            return names.join(', ');
        } catch {
            return '';
        }
    }

    // 再次购买由服务端处理，完成后重新加载购物车。
    const handleRepurchase = async (orderId: number) => {
        try {
            await apiPost(`/orders/${orderId}/repurchase`);
            await reloadCart();
            await toast.success('Add to cart successfully');
        } catch (e) {
            console.log(e);
        }
    }

    const [checking, setChecking] = useState<number | null>(null);
    const paymentCheck = useRef<AbortController | null>(null);

    // 店里可能刚取消这笔单。先确认原单仍可支付，并阻止连续点击和离页后的跳转。
    const handlePayOrder = async (order: Order) => {
        if (stale || paymentCheck.current || !canPayOrder(order)) return;
        const request = new AbortController();
        const page = watcher.current;
        if (!page) return;
        paymentCheck.current = request;
        setChecking(order.id);
        const timeout = window.setTimeout(() => request.abort(), 12000);
        try {
            const ok = await confirmPayable(order, offset, pageSize, request.signal);
            window.clearTimeout(timeout);
            if (watcher.current !== page) return;
            if (!ok || request.signal.aborted) {
                setStale(true);
                page.invalidate();
                toast.error('Order details may have changed. Check the latest status before paying.');
                return;
            }
            const response = await apiPost('/orders/' + order.id + '/create-paypal-order', {
                return_url: window.location.origin + '/api/paypal/orders/capture',
                cancel_url: window.location.origin + '/user/orders'
            });
            if (watcher.current !== page || request.signal.aborted) return;
            const links = response?.data?.links;
            const link = Array.isArray(links) && links.find(item => item?.rel === 'approve' || item?.rel === 'payer-action');
            const url = new URL(link?.href || links?.[1]?.href || '');
            if (url.protocol !== 'https:' || !(url.hostname === 'paypal.com' || url.hostname.endsWith('.paypal.com'))) throw new Error();
            window.location.assign(url.href);
        } catch {
            if (watcher.current === page) {
                page.invalidate();
                toast.error('Unable to verify payment. Please check the order status and try again.');
            }
        } finally {
            window.clearTimeout(timeout);
            if (paymentCheck.current === request) {
                paymentCheck.current = null;
                setChecking(null);
            }
        }
    };

    const {revision} = useMemberPoints();
    const [stale, setStale] = useState(false);
    const watcher = useRef<ReturnType<typeof watchOrderHistory> | null>(null);
    const seenRevision = useRef(revision);

    // 进入列表时启动状态监听，离开后停止。
    useEffect(() => {
        setStatus('loading');
        setChecking(null);
        setStale(false);
        const page = watchOrderHistory(offset, pageSize, (rows, count) => {
            // 旧订单删除后当前页为空时修正页码。
            if (offset > 0 && !rows.length && offset >= count) {
                setOffset(Math.max(0, Math.ceil(count / pageSize) - 1) * pageSize);
                return;
            }
            setOrders(rows);
            setTotal(count);
            setStale(false);
            setStatus('done');
        }, hasList => {
            if (hasList) setStale(true);
            else setStatus('error');
        });
        watcher.current = page;
        return () => {
            paymentCheck.current?.abort();
            paymentCheck.current = null;
            watcher.current = null;
            page.stop();
        };
    }, [offset, retry]);

    // 根据订单或积分更新信号查询真实余额，不按订单完成状态猜测加分。
    useEffect(() => {
        if (seenRevision.current !== revision) watcher.current?.invalidate();
        seenRevision.current = revision;
    }, [revision]);

    return (
        <div className="space-y-4">
            {status === 'loading' && <div role="status" className="flex items-center justify-center gap-3 py-12">
                <Spinner size="sm"/> Loading orders…
            </div>}
            {status === 'error' && <p role="alert" className="nb-user-panel">
                We couldn’t load your orders.{' '}
                <button type="button" className="underline" onClick={() => setRetry(n => n + 1)}>Retry</button>
            </p>}
            {status === 'done' && !stale && orders.length > 0 && (
                <div className="flex justify-end">
                    <button type="button" className="min-h-10 text-sm font-bold underline underline-offset-4"
                            onClick={() => watcher.current?.invalidate()}>Refresh orders</button>
                </div>
            )}
            {stale && <p role="status" className="text-sm">
                Order updates are delayed.{' '}
                <button type="button" className="underline" onClick={() => watcher.current?.invalidate()}>Refresh</button>
            </p>}
            {status === 'done' && !orders.length && <EmptyState description={t('order.noOrders')}/>}
            {status === 'done' && orders.map((order, orderIndex) => {
                const state = orderState(order);
                const statusInfo = statusMap[state] || {color: 'default', key: state};
                return (
                    <div key={order.id}
                         className="rounded-xl border border-gray-100/30 p-4 hover:shadow-sm transition-shadow">
                        {/* Order Header */}
                        <div className="flex flex-wrap gap-2 items-center justify-between mb-3">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-300">
                                <span>{new Date(order.created_at).toLocaleDateString()}</span>
                                <span className="break-all">{t('order.orderNo')}: {order.order_no}</span>
                            </div>
                            <Badge variant="secondary" className={state === 'cancelled' ? 'bg-red-800 text-white px-3 py-1 text-sm font-bold hover:bg-red-800' : statusBadgeClass[statusInfo.color]}>
                                {capitalize(state || 'unknown')}
                            </Badge>
                        </div>

                        {/* Order Items */}
                        {order.items?.length > 0 && (
                            <div className="space-y-4">
                                {order.items.map((item, idx) => (
                                    <div key={idx} className="flex items-start gap-x-4 text-sm">
                                        <div>
                                            <img src={item.image} alt={item.title} width={96} height={96}
                                                 loading={orderIndex === 0 && idx < 2 ? 'eager' : 'lazy'} decoding="async"
                                                 className="w-24 h-24 rounded-md object-cover"/>
                                        </div>
                                        <div className={'grow'}>
                                            <div className="text-[16px] font-medium">{item.title}</div>
                                            <div className={'text-[#6eacb1]'}>{renderOptions(item)}</div>
                                            {
                                                item.purchase_via === 'point' && (
                                                    <div className={'text-[#f19e39]'}>Purchase Via Points</div>
                                                )
                                            }
                                            {
                                                item.product_type === 'prize' && (
                                                    <div className={'text-[#f19e39]'}>Lottery Prize</div>
                                                )
                                            }
                                        </div>
                                        <div>
                                            <p className="text-gray-300 text-right">€{item.price}</p>
                                            <p className="text-gray-300 text-right">{'×' + item.quantity}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Order Total */}
                        <div
                            className="flex justify-end items-center py-4 mt-4 text-gray-200 text-sm border-t border-gray-100/20">
                            <span>{t('order.total')}: {`€${order.total}`}</span>
                            <span>{`(Shipping Total: €${order.shipping_total})`}</span>
                        </div>

                        <div
                            className="flex justify-end items-center pt-4 gap-x-4 text-gray-200 text-sm border-t border-gray-100/20">
                            {
                                canPayOrder(order) && !stale && (
                                    <Button className={'bg-[#7cbcb8] hover:bg-[#2cbcb8]'} size={'sm'}
                                            disabled={checking !== null} onClick={() => handlePayOrder(order)}>
                                        {checking === order.id ? 'Checking…' : 'Pay Now'}
                                    </Button>
                                )
                            }
                            <Button size={'sm'} onClick={() => handleRepurchase(order.id)}>Order Again</Button>
                        </div>
                    </div>
                );
            })}

            <CustomPagination total={total} currentPage={1 + offset / pageSize} pageSize={pageSize}
                              onChange={page => setOffset((page - 1) * pageSize)}/>
        </div>
    );
}
