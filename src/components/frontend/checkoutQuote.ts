// 对比服务端报价与当前购物车，检查金额和配送费能否安全展示。发现差异时交给结账页拦截，不在浏览器改价。
import type {CartItem} from '@/types';

export type OrderQuote = {
    total: number | string;
    subtotal: number | string;
    shipping_total: number | string;
    payment_fee: number | string;
    payment_method: string;
    shipping_method: string;
    shipping_zone_id?: number | string;
    use_points_value?: number | string;
    items: CartItem[];
    discount_lines?: Array<{name: string; total: number | string}>;
    fee_lines?: Array<{total: number | string}>;
};
type RequestInfo = {shipping_method: string; shipping_zone_id?: number; payment_method: string; use_points_value: string};

// 用整数欧分做运算，接受接口返回的数字或十进制字符串，拒绝无效值和不能精确到分的金额。
export function cents(value: unknown): number {
    if ((typeof value !== 'number' && typeof value !== 'string') || !/^\d+(?:\.\d{1,2}0*)?$/.test(String(value))) return NaN;
    const raw = Number(value) * 100;
    return Number.isSafeInteger(Math.round(raw)) && Math.abs(raw - Math.round(raw)) < 0.00001 ? Math.round(raw) : NaN;
}
// 把规格和附加选项整理为相同格式，避免价格字段的字符串与数字差异造成误报。
const options = (v: CartItem['options']) => Array.isArray(v)
    ? v.map(o => [o.name ?? '', o.value ?? '', String(o.price == null ? 0 : Number(o.price))]) : [];

// 按购物车行号排序后比较商品、购买方式、数量和选项，避免同价换品或加料变化被忽略。
function contents(lines: CartItem[]) {
    return JSON.stringify(lines.map(line => {
        if (!Number.isSafeInteger(Number(line.id)) || Number(line.id) <= 0 ||
            !Number.isSafeInteger(Number(line.product_id)) || Number(line.product_id) <= 0 ||
            !Number.isSafeInteger(Number(line.quantity)) || Number(line.quantity) <= 0 ||
            !Number.isSafeInteger(cents(line.price))) throw Error('Invalid cart line');
        return [String(line.id),String(line.product_id),line.product_type,line.purchase_via ?? 'cash',
            Number(line.quantity),cents(line.price),options(line.options),options(line.additional_options)];
    }).sort((a,b) => Number(a[0])-Number(b[0])));
}
// 额外收费与优惠分别汇总，缺失列表视作空列表，无效金额不能通过总额校验。
const charge = (lines?: Array<{total: number | string}>) =>
    (lines ?? []).reduce((value, row) => value + cents(row.total), 0);

// Compare the server's own cart snapshot and totals with the order the customer sees.
// Never reconstruct a cheaper order or turn a paid points line into a free one here.
// 先确认付款和配送方式与本次请求一致，再核对商品明细和独立费用。
export function checkQuote(q: OrderQuote | null | undefined, requested: RequestInfo, items: CartItem[], deliveryFee?: number) {
    try {
        if (!q || !items.length || !Array.isArray(q.items) || q.payment_method !== requested.payment_method ||
            q.shipping_method !== requested.shipping_method) return 'unavailable';
        const delivery = q.shipping_method === 'flat_rate';
        // 同时匹配配送区编号及费用。两个区域即使收费相同，也不能沿用错误区域。
        if (delivery && (!requested.shipping_zone_id || Number(q.shipping_zone_id) !== Number(requested.shipping_zone_id))) return 'area';
        if (cents(q.shipping_total) !== (delivery ? cents(deliveryFee) : 0)) return 'area';
        if (contents(q.items) !== contents(items)) return 'cart';
        // 已用积分兑换的商品行仍出现现金价时必须停单，以免既扣积分又收商品款。
        if (q.items.some(x => x.purchase_via === 'point' && cents(x.price) !== 0)) return 'redemption';
        // 按单价乘数量重新核对商品小计，再分开核算配送费、支付费、其他收费和优惠。
        const sub = q.items.reduce((n, item) => n + cents(item.price)*Number(item.quantity), 0);
        const total = sub + cents(q.shipping_total) + cents(q.payment_fee) + charge(q.fee_lines) - charge(q.discount_lines);
        const points = Number(q.use_points_value ?? 0);
        const discounts = q.discount_lines?.filter(line => line.name === 'Points deduction') ?? [];
        // 整单用分时只允许一条积分优惠，抵扣不能超过商品小计，也不能超过顾客申请的积分数。
        if (discounts.length !== (points > 0 ? 1 : 0) || (points > 0 && cents(discounts[0].total) > sub)) return 'unavailable';
        if (!Number.isSafeInteger(points) || points < 0 || points > Number(requested.use_points_value) ||
            (points > 0 && !q.discount_lines?.some(line=>line.name==='Points deduction' && cents(line.total)>0)) ||
            sub !== cents(q.subtotal) || total !== cents(q.total)) return 'unavailable';
        return 'ok';
    } catch { return 'unavailable'; }
}

// 最终复核时比较两份已通过校验的报价。总价未变也须检查支付费、积分和其他项目是否变化。
export function unchanged(a: OrderQuote, b: OrderQuote) {
    return cents(a.total) === cents(b.total) && cents(a.payment_fee) === cents(b.payment_fee) &&
        Number(a.use_points_value ?? 0) === Number(b.use_points_value ?? 0) &&
        charge(a.fee_lines) === charge(b.fee_lines) && charge(a.discount_lines) === charge(b.discount_lines);
}
