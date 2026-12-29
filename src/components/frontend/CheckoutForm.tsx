// 顾客结账流程统一处理配送、自取、报价复核、手机验证和付款。账单与订单以原业务接口的返回为准。
'use client';

import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Input} from '@/components/ui/input';
import Link from 'next/link';
import CheckoutSummary, {type CheckoutOrderInfo} from './CheckoutSummary';
import {orderMoney} from './OrderVisuals';
import {Label} from '@/components/ui/label';
import {Button} from '@/components/ui/button';
import {OrderNote, useOrderNote} from './OrderNote';
import {Spinner} from '@/components/ui/spinner';
import {RadioGroup, RadioGroupItem} from '@/components/ui/radio-group';
import {useTranslations} from '@/contexts/LocaleContext';
import {useCart} from '@/contexts/CartContext';
import {InputGroup, InputGroupAddon, InputGroupInput} from "@/components/ui/input-group";
import {
    Select,
    SelectContent,
    SelectGroup,
    SelectItem,
    SelectTrigger,
    SelectValue
} from "@/components/ui/select";
import {useMemberPoints} from '@/contexts/PointsContext';
import {checkQuote, cents, unchanged} from './checkoutQuote';
import {apiPost} from '@/lib/frontendApi';
import {PayPalButtons} from "@paypal/react-paypal-js";
import {toast} from "sonner";
import DialogVerifyPhoneNumber from "@/components/frontend/DialogVerifyPhoneNumber";
import type {ShippingZone} from "@/types";
import {assessAddress, previousDelivery} from "./deliveryAddress";
import {useDeliveryCheck} from "./useDeliveryCheck";
import {useCurrentUser} from "@/contexts/AppContext";
import AutoAddressInput, {type AddressStep} from "@/components/frontend/AutoAddressInput";

interface CheckoutFormProps {
    options?: any;
    onPlaced: (status: 'placed' | 'pending' | 'unconfirmed' | 'online', orderNumber?: string) => void;
}

// 部分接口在请求成功时仍会返回业务失败标记，提交前要同时检查状态和业务码。
function failed(response: any) {
    return !response || response.success === false
        || (response.status != null && !['ok','success','200','201'].includes(String(response.status).toLowerCase()))
        || (response.code != null && ![0,200,201].includes(Number(response.code)));
}

export default function CheckoutForm({options = {}, onPlaced}: CheckoutFormProps) {
    const {items, reloadCart} = useCart();
    const currentUser = useCurrentUser();
    const {t} = useTranslations('ecommerce');
    const {summary} = useMemberPoints();
    const available = summary?.points ?? currentUser?.points;
    // 历史资料只用于预填。提交时单独构造联系字段，避免带回过期的地址别名。
    const saved = options.shipping_address ?? {};
    const [shipping, setShipping] = useState({
        name: String(saved.name ?? saved.first_name ?? ''),
        phone_number: String(saved.phone_number ?? ''),
        iddcode: String(saved.iddcode) === '44' ? '44' : '353',
    });
    const [shippingMethod, setShippingMethod] = useState('flat_rate');
    // 核验时保留完整历史记录，单独比对原地址正文中的邮编和各代邮编字段。
    const zones: ShippingZone[] = Array.isArray(options.shipping_zones) ? options.shipping_zones : [];
    const [addressStep, setAddressStep] = useState<AddressStep>('idle');
    const {delivery, setDelivery, validNow, restoring} = useDeliveryCheck(saved, zones, currentUser.id, options.shipping_zone_id);
    const assessment = assessAddress(delivery, zones);
    const isDelivery = shippingMethod === 'flat_rate';
    // 配送必须使用当前匹配的区域编号。存在多个待选地区时暂停报价，自取保留原设置。
    const shippingZoneId = isDelivery ? (assessment.needsArea ? undefined : assessment.zone?.id) : options.shipping_zone_id;
    const canQuote = !isDelivery || (!!assessment.zone && !assessment.needsArea);
    const addressBlocked = isDelivery && !assessment.ready;
    // 浏览器或扩展偶尔会直接改输入框却不触发 React 事件。显示值偏离核验记录时，先撤销核验再选地址。
    function currentDestination() {
        if (!validNow()) return false;
        const field = document.querySelector<HTMLInputElement>('.nb-delivery-fields [data-nb-query]');
        const postal = document.querySelector<HTMLInputElement>('.nb-delivery-fields [data-nb-code]');
        if (!field || !postal) return false;
        if (field.value === delivery.address && postal.value === delivery.eircode) return true;
        setDelivery({address: field.value, eircode: postal.value});
        return false;
    }
    // 未通过地址核验时，底部按钮引导顾客回到需要修改的位置，不发起下单。
    function reviewDelivery() {
        const panel = document.querySelector<HTMLElement>('.nb-delivery-fields');
        if (!panel) return;
        const field = panel.querySelector<HTMLElement>('#review-lookup-address, .nb-code-actions button, .nb-address-review:not(#review-lookup-address) button, #check-eircode')
            ?? panel.querySelector<HTMLElement>(assessment.needsArea ? '#city' :
                !assessment.address || assessment.outsideTown || !assessment.hasStreet ? '[data-nb-query]' :
                    !assessment.code ? '#find-eircode' : '[data-nb-code]') ?? panel;
        field.focus({preventScroll: true});
        field.scrollIntoView({block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
    }
    const phone = shipping.phone_number.replace(/\s+/g, '');
    const [phoneNotice, setPhoneNotice] = useState('');
    // 本地预览没有支付客户端配置时默认选择现金，避免显示无法完成的在线支付流程。
    const localWithoutPayPal = process.env.NEXT_PUBLIC_NB_LOCAL==='1' && !process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID;
    const [paymentMethod, setPaymentMethod] = useState(localWithoutPayPal ? 'cash' : 'paypal');
    const note = useOrderNote();
    const [pointsValue, setPointsValue] = useState('0');
    const [usePointsValue, setUsePointsValue] = useState('0');
    // 整单抵现由店铺开关控制，与积分商城单件兑换分开。顾客尚未确认的分数不能用于付款。
    const redemptionEnabled = options.enable_points_checkout === 'yes';
    const confirmedPoints = redemptionEnabled ? usePointsValue : '0';
    const pendingPoints = redemptionEnabled && (pointsValue || '0') !== confirmedPoints;
    const pointsBalance = Number(confirmedPoints) > 0 ? available : null;
    const [isVerifyOpen, setIsVerifyOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [retry, setRetry] = useState(0);
    const [uncertain, setUncertain] = useState(false);
    const [paying, setPaying] = useState(false);
    // 异步回调可能在界面更新前重复触发，使用同步标记阻止重复建单。
    const submittingRef = useRef(false);
    const newOrderId = useRef<number | null>(null);
    const orderNumber = useRef<string | undefined>(undefined);
    const paypalOrderId = useRef<string | null>(null);
    const paypalSetup = useRef<Promise<string> | null>(null);
    const completed = useRef(false);

    // Every change invalidates both prices synchronously, including A → B → A.
    // Only the current calculation may unblock either payment method.
    // 报价要绑定本次请求。商品、区域、付款方式、已确认积分或重试状态变化都会使前一版失效。
    const request = useMemo(() => ({
        shipping_method: shippingMethod,
        shipping_zone_id: shippingZoneId,
        payment_method: paymentMethod,
        use_points_value: confirmedPoints,
    }), [shippingMethod, shippingZoneId, paymentMethod, confirmedPoints, pointsBalance, items, retry]);
    const deliveryFee = isDelivery ? assessment.zone?.fee : 0;
    const preflight = useRef<AbortController | null>(null);
    // 离开页面或更改交易条件后取消正在进行的只读复核，即使配送费未变也要检查新的门牌。
    React.useLayoutEffect(() => {
        function cancel() {
            preflight.current?.abort();
            preflight.current = null;
        }
        window.addEventListener('pagehide', cancel);
        return () => {
            window.removeEventListener('pagehide', cancel);
            cancel();
        };
    }, [request, delivery, shipping, pendingPoints]);
    const [quote, setQuote] = useState<{request: typeof request; data: CheckoutOrderInfo | null; issue?: ReturnType<typeof checkQuote>} | null>(null);
    // 只有当前请求的结果可用于提交，切回相同支付方式时也不能复用之前到达的旧响应。
    const currentQuote = quote?.request === request ? quote : null;
    const amounts = currentQuote?.data ?? null;
    const quoteFailed = currentQuote?.data === null;

    // 没有商品或可报价区域时不发请求。超时和异常都会要求重新报价，不能用默认金额代替。
    useEffect(() => {
        if (!items.length || !canQuote) return;
        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            controller.abort();
            setQuote({request, data: null});
        }, 20000);
        apiPost('/checkout/calculate', {...request, notes: note.forOrder()}, {signal: controller.signal})
            .then(response => {
                if (controller.signal.aborted) return;
                const data = response?.data;
                const issue = failed(response) ? 'unavailable' : checkQuote(data, request, items, deliveryFee);
                if (issue !== 'ok') {
                    setQuote({request, data: null, issue});
                    return;
                }
                setQuote({request, data});
            })
            .catch(() => {
                if (!controller.signal.aborted) setQuote({request, data: null});
            })
            .finally(() => window.clearTimeout(timer));
        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [request, canQuote, deliveryFee]);

    // 同一张订单只处理一次后续跳转，再从服务端回读购物车，避免回调重复清空当前内容。
    const finish = (status: Parameters<CheckoutFormProps['onPlaced']>[0]) => {
        if (!newOrderId.current || completed.current) return;
        completed.current = true;
        void reloadCart();
        onPlaced(status, orderNumber.current);
    };

    // 在线支付和到店付款共用入口。报价、地址、手机弹窗和积分状态都要在此检查。
    const createOrder = async () => {
        if (submittingRef.current || completed.current || newOrderId.current || uncertain ||
            !amounts || !items.length || isVerifyOpen || addressBlocked || pendingPoints) return null;
        if (isDelivery && !currentDestination()) return null;
        if (!shipping.name.trim()) {
            setPhoneNotice('Enter your name before placing the order.');
            document.getElementById('name')?.focus();
            return null;
        }
        if (!/^\d+$/.test(phone)) {
            setPhoneNotice('Enter your phone number using digits only, without the country code.');
            return null;
        }
        setPhoneNotice('');
        submittingRef.current = true;
        setSubmitting(true);
        let sent = false;
        const controller = new AbortController();
        preflight.current = controller;
        const signal = controller.signal;
        const timer = window.setTimeout(() => controller.abort(), 15000);
        const buyerNote = note.forOrder();
        try {
            // Only reads can be cancelled. Once submitted a delayed response must
            // never result in an automatic second order.
            // 下单前并行核对当前号码和最新购物车，先确认两项均返回有效结果再继续。
            const [check, fresh] = await Promise.all([
                apiPost('/my/phones/check', {iddcode: shipping.iddcode, phone_number: phone}, {signal}),
                apiPost('/checkout/calculate', {...request, notes: buyerNote}, {signal}),
            ]);
            if (signal.aborted || preflight.current !== controller) return null;
            const issue = failed(fresh) ? 'unavailable' : checkQuote(fresh?.data, request, items, deliveryFee);
            if (issue !== 'ok') {
                setQuote({request, data: null, issue});
                return null;
            }
            // 即使新报价本身正确，金额或抵扣发生变化也需顾客看过新账单后再点一次。
            if (!unchanged(amounts, fresh.data)) {
                setQuote({request, data: fresh.data});
                setPhoneNotice('Your total changed. Review the new price before ordering.');
                return null;
            }
            // 手机检查必须明确返回布尔值。接口异常不能当作已验证，也不能因此自动发送验证码。
            if (check?.status !== 'OK' || check.code !== 0 || check.success === false || typeof check.data !== 'boolean') {
                setPhoneNotice('We couldn’t check your phone number. Please try again.');
                return null;
            }
            if (!check.data) {
                setIsVerifyOpen(true);
                return null;
            }

            // The original service stores shipping as the next checkout default,
            // even for collection. Never persist an unfinished delivery edit or
            // forward old formatted_address / postal_code aliases to PayPal.
            // 配送只发送核验后的地址和邮编。自取沿用既有记录，避免把未完成的配送编辑写回账号。
            // 手机或报价检查过程中地址可能被编辑，发单前再核对一次。自取不依赖地址核验。
            if (isDelivery && !currentDestination()) return null;
            const destination = isDelivery
                ? {address: assessment.address, eircode: assessment.code}
                : previousDelivery(saved);
            if (preflight.current !== controller || signal.aborted) return null;
            window.clearTimeout(timer);
            // 从这里开始请求可能已进入门店。超时后应先核实订单记录，不能自动补发。
            sent = true;
            const response = await apiPost('/orders', {
                ...request, use_points_value: String(fresh.data.use_points_value ?? 0), buyer_note: buyerNote,
                shipping: {...shipping, name: shipping.name.trim(), phone_number: phone, ...destination},
            }, {
                signal: AbortSignal.timeout(35000),
                headers: isDelivery ? {'X-NB-Delivery': delivery.proof!} : undefined,
            });
            const data = response?.data;
            const id = Number(data?.order_id ?? data?.orderID);
            if (failed(response) || !Number.isSafeInteger(id) || id <= 0) {
                setUncertain(true);
                return null;
            }
            // 内部订单编号供后续付款调用，给顾客展示的订单号以接口返回的业务单号为准。
            newOrderId.current = id;
            // order_id/orderID are internal keys. Only order_no is customer-facing.
            if (typeof data.order_no === 'string' || typeof data.order_no === 'number') {
                orderNumber.current = String(data.order_no).trim();
            }
            note.clear();
            // 建单后复核实际金额和付款方式。如与确认内容不同，停止继续付款并提示核查。
            const charged = data.order_total ?? data.totalAmount;
            if (data.payment_method !== paymentMethod || cents(charged) !== cents(amounts.total)) {
                finish('unconfirmed');
                return null;
            }
            if (paymentMethod !== 'paypal') {
                finish('placed');
                return null;
            }

            const paypal = await apiPost(`/orders/${id}/create-paypal-order`);
            const token = paypal?.data?.id;
            if (failed(paypal) || typeof token !== 'string' || !token.trim()) {
                finish('pending');
                return null;
            }
            setPaying(true);
            paypalOrderId.current = token;
            return token;
        } catch (error: any) {
            if (newOrderId.current) finish('pending');
            else if (!sent && signal.aborted) {
                if (preflight.current === controller) setPhoneNotice('The check timed out. No order was sent. Please try again.');
            } else if (sent && error?.httpStatus === 422 && error?.status === 'delivery_check') {
                setDelivery({address: assessment.address, eircode: assessment.code});
                setPhoneNotice('Your delivery details changed. Verify your Eircode again. No order was sent.');
            } else if (sent && (error instanceof Error || ![400,401,403,422].includes(Number(error?.httpStatus)))) {
                setUncertain(true);
            } else {
                toast.error(error?.message || 'We could not submit your order. Please try again.');
            }
            return null;
        } finally {
            window.clearTimeout(timer);
            controller.abort();
            if (preflight.current === controller) preflight.current = null;
            submittingRef.current = false;
            setSubmitting(false);
        }
    };

    // 支付组件可能重复请求创建付款单，复用同一个进行中的请求和已经取得的付款编号。
    const handleCreatePaypalOrder = () => {
        if (paypalOrderId.current) return Promise.resolve(paypalOrderId.current);
        // Rapid duplicate callbacks must share the same order and PayPal token.
        if (!paypalSetup.current) {
            paypalSetup.current = createOrder().then(token => {
                if (!token) throw new Error('Checkout is not ready for online payment.');
                return token;
            }).finally(() => { paypalSetup.current = null; });
        }
        return paypalSetup.current;
    };

    // 批准回调必须对应本次付款编号。回调异常时保留原订单供核对，避免另建一单。
    const handleApprove = async (data: {orderID: string}) => {
        if (!newOrderId.current || submittingRef.current || completed.current) return;
        if (!data.orderID || data.orderID !== paypalOrderId.current) {
            finish('unconfirmed');
            return;
        }
        submittingRef.current = true;
        setSubmitting(true);
        try {
            const result = await apiPost(`/orders/${data.orderID}/capture-paypal-order`);
            // The existing endpoint can acknowledge capture without stating paid status.
            finish(failed(result) ? 'unconfirmed' : 'online');
        } catch {
            finish('unconfirmed');
        } finally {
            submittingRef.current = false;
            setSubmitting(false);
        }
    };

    const cancelPaypal = () => {
        if (!submittingRef.current) finish('pending');
    };

    return (
        <>
            <section className="nb-order-paper">
                {/* 仅锁定订单资料。PayPal 内嵌卡框和关闭控件必须留在 inert 以外，避免付款时失去焦点。 */}
                <div className="nb-order-form" inert={submitting || paying}>
                {/* Shipping Info */}
                <h3 className="text-lg font-semibold mb-4">{t('checkout.shippingInfo')}</h3>

                {/* 保留姓名和电话的系统自动填充，地址联想使用独立搜索表单。付款时禁止修改这些资料。 */}
                <form className="grid grid-cols-1 sm:grid-cols-2 gap-4" onSubmit={event => event.preventDefault()}>
                    <div className="space-y-2">
                        <Label htmlFor="name">{t('checkout.name')}</Label>
                        <Input
                            id="name"
                            className="h-11 placeholder:text-white"
                            placeholder={t('checkout.name')}
                            value={shipping.name}
                            autoComplete="name"
                            onChange={(e) => {
                                setShipping(prev => ({...prev, name: e.target.value}));
                            }}
                            required
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="phone_number">{t('checkout.phone')}</Label>
                        <InputGroup className={'h-11'}>
                            <InputGroupInput
                                id="phone_number"
                                inputMode="tel"
                                autoComplete="tel-national"
                                className={'placeholder:text-white'}
                                placeholder={t('checkout.phone')}
                                value={shipping.phone_number}
                                onChange={(e) => {
                                    setPhoneNotice('');
                                    setShipping(prev => ({...prev, phone_number: e.target.value}));
                                }}
                                required
                            />
                            <InputGroupAddon>
                                <Select
                                    value={shipping.iddcode}
                                    onValueChange={value => {
                                        setPhoneNotice('');
                                        setShipping(prev => ({...prev, iddcode: value || '353'}));
                                    }}>
                                    <SelectTrigger className="w-full max-w-48 border-0 text-white">
                                        <SelectValue placeholder="Select a iddcode"
                                                     className={'placeholder:text-white'}/>
                                    </SelectTrigger>
                                    <SelectContent className={'border-0 placeholder:text-white'}>
                                        <SelectGroup>
                                            <SelectItem value="353">+353</SelectItem>
                                            <SelectItem value="44">+44</SelectItem>
                                        </SelectGroup>
                                    </SelectContent>
                                </Select>
                            </InputGroupAddon>
                        </InputGroup>
                    </div>
                </form>

                <h3 className="text-lg font-semibold my-4">Shipping Method</h3>
                <div className="space-y-2">
                    <RadioGroup
                        value={shippingMethod}
                        onValueChange={(value) => setShippingMethod(value)}
                        orientation={'horizontal'}
                        aria-label="Shipping method"
                        className="nb-order-methods"
                        style={{'--primary': '#66beb8'} as React.CSSProperties}
                    >
                        <div className="flex items-center gap-2">
                            <RadioGroupItem value="flat_rate" id="flat_rate"/>
                            <Label htmlFor="flat_rate" className="text-sm cursor-pointer">Delivery</Label>
                        </div>
                        <div className="flex items-center gap-2">
                            <RadioGroupItem value="local_pickup" id="local_pickup"/>
                            <Label htmlFor="local_pickup" className="text-sm cursor-pointer">Collection</Label>
                        </div>
                    </RadioGroup>
                </div>

                {isDelivery && (
                    <AutoAddressInput key={currentUser.id} label={t('checkout.address')} draft={delivery}
                        restoring={restoring} onStep={setAddressStep}
                        onChange={setDelivery} assessment={assessment} zones={zones}/>
                )}

                <OrderNote note={note}/>

                {/* Payment Method */}
                <h3 className="text-lg font-semibold mt-6 mb-4">{t('checkout.paymentMethod')}</h3>
                <RadioGroup
                    value={paymentMethod}
                    onValueChange={(value) => setPaymentMethod(value)}
                    className="nb-order-payments"
                    aria-label="Payment method"
                    style={{'--primary': '#66beb8'} as React.CSSProperties}
                >
                    <div className="flex items-center gap-2">
                        <RadioGroupItem disabled={localWithoutPayPal} value="paypal" id="paypal"/>
                        <Label htmlFor="paypal"
                               className="text-sm cursor-pointer">{localWithoutPayPal ? 'Pay online · unavailable in this local preview' : 'Pay online (PayPal or card)'}</Label>
                    </div>
                    <div className="flex items-center gap-2">
                        <RadioGroupItem value="cash" id="cash"/>
                        <Label htmlFor="cash" className="text-sm cursor-pointer">{'Cash on arrival'}</Label>
                    </div>
                    <div className="flex items-center gap-2">
                        <RadioGroupItem value="cod" id="cod"/>
                        <Label htmlFor="cod" className="text-sm cursor-pointer">{'Card reader on arrival'}</Label>
                    </div>
                </RadioGroup>

                {
                    redemptionEnabled && (
                        <>
                            <h3 className="text-lg font-semibold mt-6 mb-4 text-[#f19e39]">
                                User Points ({available} points total)
                            </h3>
                            <div className="space-y-2">
                                <InputGroup className={'px-0 w-full max-w-60'}>
                                    <InputGroupInput
                                        aria-label="Points to redeem"
                                        inputMode="numeric"
                                        placeholder=""
                                        value={pointsValue}
                                        autoComplete={'new-password'}
                                        onChange={(e) => {
                                            setPointsValue(e.target.value);
                                            setPhoneNotice('');
                                        }}
                                    />
                                    <InputGroupAddon align={'inline-end'}>
                                        <Button
                                            type={'button'}
                                            className={'-mr-1.5 rounded-l-none cursor-pointer'}
                                            onClick={() => {
                                                if (!/^\d{1,9}$/.test(pointsValue || '0')) {
                                                    setPhoneNotice('Enter a whole number of points.');
                                                    return;
                                                }
                                                const next = String(Number(pointsValue || '0'));
                                                setPointsValue(next);
                                                setUsePointsValue(next);
                                                setPhoneNotice('');
                                            }}
                                        >Confirm</Button>
                                    </InputGroupAddon>
                                </InputGroup>
                            </div>
                        </>
                    )
                }

                </div>

                {phoneNotice && <p role="status" className="nb-check-note">{phoneNotice}</p>}
                {uncertain ? (
                    <p role="alert" className="mt-6">
                        We couldn’t confirm your order. Please check <Link className="underline" href="/user/orders">My Orders</Link> before trying again.
                    </p>
                ) : pendingPoints ? (
                    <p className="nb-check-note" role="status">Confirm the new points amount before ordering.</p>
                ) : quoteFailed ? (
                    <p role="alert" className="mt-6">
                        {currentQuote?.issue === 'cart' ? 'Your cart changed. Refresh and review the items.' :
                            currentQuote?.issue === 'redemption' ? 'A points item also has a cash price. We’ve stopped checkout to prevent an extra charge.' :
                            currentQuote?.issue === 'area' ? 'Your delivery price or area changed. Reload checkout to check it.' :
                            'We couldn’t update the total.'}{' '}
                        <button type="button" className="font-bold underline" onClick={() => {
                            if (currentQuote?.issue === 'area') { window.location.reload(); return; }
                            if (currentQuote?.issue === 'cart' || currentQuote?.issue === 'redemption') {
                                void reloadCart().then(() => setRetry(n => n + 1));
                            } else setRetry(n => n + 1);
                        }}>Retry</button>
                    </p>
                ) : addressBlocked ? (
                    <div className="nb-route-review">
                        {addressStep === 'checking' ? <p role="status">Checking your address…</p> : <>
                            <p>{addressStep === 'review' ? 'Please confirm where to deliver before you place your order.' :
                                addressStep === 'choose' ? 'Select your delivery address from the results above.' :
                                addressStep === 'retry' ? 'Check your address and Eircode, then select “Verify Eircode to continue” again.' :
                                assessment.conflict ? 'Two different Eircodes were found. Choose the correct one before ordering.' :
                                assessment.needsArea ? 'Choose your delivery area to see the correct fee.' :
                                assessment.matches && !canQuote ? 'We can’t deliver to this area. Change your address or choose Collection.' :
                                !assessment.code ? 'Enter your Eircode in the Eircode field above or select a suggested address.' :
                                !assessment.canCheck ? 'Enter a complete delivery address and a valid seven-character Eircode.' :
                                'Select “Verify Eircode to continue” above before placing your delivery order.'}</p>
                            <button id="review-delivery" type="button" className="nb-check-action" onClick={reviewDelivery}>
                                {addressStep === 'review' ? 'Review delivery address' : addressStep === 'choose' ? 'Choose my address' :
                                    assessment.needsArea ? 'Choose delivery area' : 'Go to address & Eircode'} <span aria-hidden>↑</span>
                            </button>
                        </>}
                    </div>
                ) : paymentMethod === 'paypal' && amounts && cents(amounts.total) === 0 ? (
                    <p className="nb-check-note">There’s nothing to pay online. Select cash to place this €0 order.</p>
                ) : paymentMethod === 'paypal' && !localWithoutPayPal && amounts ? (
                    <div className="w-full mt-8 nb-order-paypal">
                        <PayPalButtons
                            createOrder={handleCreatePaypalOrder}
                            onApprove={handleApprove}
                            onCancel={cancelPaypal}
                            onError={cancelPaypal}
                        />
                    </div>
                ) : (
                    <Button type="button" size="lg" className="nb-order-cta w-full h-12 text-base mt-8"
                            disabled={submitting || !amounts || isVerifyOpen}
                            aria-busy={submitting || !amounts}
                            onClick={createOrder}>
                        {submitting ? <Spinner className="text-white"/> : amounts
                            ? `${t('checkout.placeOrder')} · ${orderMoney(amounts.total)}` : 'Updating total…'}
                    </Button>
                )}

                <div className="nb-order-terms">
                    I’ve read and accept the <a href={'/terms-conditions'} target={'_blank'} rel="noopener noreferrer"
                                                className={'text-white hover:underline'}>terms &
                    conditions</a> and <a href={'/privacy'} target={'_blank'} rel="noopener noreferrer" className={'text-white hover:underline'}>privacy
                    conditions</a>
                </div>
            </section>
            <CheckoutSummary orderData={amounts} calculating={canQuote && !!items.length && !currentQuote}/>
            {
                isVerifyOpen && (
                    <DialogVerifyPhoneNumber
                        iddCode={shipping.iddcode}
                        phoneNumber={phone}
                        onClose={() => setIsVerifyOpen(false)}
                        onSuccess={() => {
                            setIsVerifyOpen(false);
                            setPhoneNotice('Phone verified. Select your payment button again to place your order.');
                        }}
                    />
                )
            }
        </>
    );
}


