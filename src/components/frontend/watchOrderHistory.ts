// 订单列表的刷新调度，协调页面可见性、并发请求和离页清理。
import type {Order} from '@/types';
import {apiGet} from '@/lib/frontendApi';

// 列表标签、补付款和刷新共用同一订单状态。兼容两种英文取消拼写，不能用付款标记推断订单状态。
export function orderState(order: Order) {
    const value = String(order.status ?? '').trim().toLowerCase();
    return value === 'canceled' ? 'cancelled' : value;
}

export function canPayOrder(order: Order) {
    const paid: unknown = order.is_paid;
    return orderState(order) === 'pending' && order.payment_type === 'online'
        && (paid === false || paid === 0 || paid === '0') && !order.deleted_at && !order.payment_at;
}

// 补付款前从原会员接口重读本页，订单消失、状态或金额变化、无法确认时均不发起付款。
export async function confirmPayable(order: Order, offset: number, limit: number, signal: AbortSignal) {
    if (!canPayOrder(order) || !order.id || !order.order_no) return false;
    const response = await apiGet('/orders', {offset, limit}, {signal, cache: 'no-store'});
    const items = response?.data?.items;
    if (signal.aborted || response?.success === false || !Array.isArray(items)) return false;
    const matches = items.filter((row: Order) => row.id === order.id);
    return matches.length === 1 && matches[0].order_no === order.order_no
        && matches[0].total === order.total && canPayOrder(matches[0]);
}

// Owned by one mounted member and page. Never cache order data across members.
export function watchOrderHistory(offset: number, limit: number,
    publish: (orders: Order[], total: number) => void, failed: (hasList: boolean) => void) {
    let current: AbortController | undefined;
    let timer: number | undefined;
    let hasList = false;
    let running = true;
    let interval = 0;
    let lastRead = -Infinity;
    let dirty = false;

    // 停止监听时同时清除计时器和未完成的请求。
    function pause() {
        window.clearTimeout(timer);
        current?.abort();
        current = undefined;
    }

    // 待补付订单在前台每十秒核对，处理中订单维持原频率。全部完结就停止轮询。
    function schedule() {
        window.clearTimeout(timer);
        if (running && interval && !document.hidden) {
            timer = window.setTimeout(load, interval);
        }
    }

    // 同时仅保留一次查询，长时间没有响应时结束等待。
    async function load() {
        if (!running || document.hidden || current) return;
        window.clearTimeout(timer);
        dirty = false;
        const request = new AbortController();
        current = request;
        const timeout = window.setTimeout(() => {
            if (current !== request) return;
            pause();
            failed(hasList);
            schedule();
        }, 15000);
        request.signal.addEventListener('abort', () => window.clearTimeout(timeout), {once: true});
        try {
            const {data} = await apiGet('/orders', {offset, limit}, {signal: request.signal, cache: 'no-store'});
            // 丢弃已过期的响应，避免旧数据覆盖当前列表。
            if (current !== request) return;
            if (!Array.isArray(data?.items) || data.total == null ||
                !Number.isSafeInteger(Number(data.total)) || Number(data.total) < 0) {
                throw new Error('Invalid order history');
            }
            const rows: Order[] = data.items;
            interval = rows.some(canPayOrder) ? 10000 :
                rows.some(order => ['pending', 'processing', 'delivering'].includes(orderState(order))) ? 25000 : 0;
            hasList = true;
            lastRead = Date.now();
            publish(rows, Number(data.total));
        } catch {
            if (current === request) failed(hasList);
        } finally {
            window.clearTimeout(timeout);
            if (current === request) {
                current = undefined;
                // 查询进行中收到刷新请求时记录一次待更新，避免并发重复读取。
                if (dirty) void load();
                else schedule();
            }
        }
    }

    // 从其他页面返回时根据上次请求时间决定是否立即刷新。
    function resume() {
        if (document.hidden) return;
        if (dirty || interval === 10000 || Date.now() - lastRead >= 2000) void load();
        else if (!current) schedule();
    }
    // 页面转入后台时停止不必要的轮询。
    function visibility() {
        if (document.hidden) {
            if (current) dirty = true;
            pause();
        }
        else resume();
    }
    // 浏览器从页面缓存恢复时重新检查订单状态。
    function restore(event: PageTransitionEvent) {
        if (event.persisted) resume();
    }

    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    window.addEventListener('pageshow', restore);
    void load();

    return {
        // A points change is a reason to re-read the orders, never proof of completion.
        invalidate() {
            if (!running) return;
            dirty = true;
            void load();
        },
        stop() {
            running = false;
            pause();
            document.removeEventListener('visibilitychange', visibility);
            window.removeEventListener('focus', resume);
            window.removeEventListener('online', resume);
            window.removeEventListener('pageshow', restore);
        },
    };
}
