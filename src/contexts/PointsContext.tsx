// 按会员隔离积分余额，统一处理页面刷新和购物、抽奖后的积分更新。
'use client';

import {createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode} from 'react';
import {useSession} from 'next-auth/react';
import {apiGet} from '@/lib/frontendApi';

type Summary = {points: string};
type Balance = {summary: Summary | null; status: 'loading' | 'done' | 'error'; revision: number};
const initial: Balance = {summary: null, status: 'loading', revision: 0};
const changed = 'nb:refresh-points';

// Only signal that the authenticated balance needs checking. Never publish an
// amount, account identifier or token through a DOM event or browser storage.
// 积分变动事件只通知重新查询，不直接携带可叠加的金额。
export function refreshPoints() {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(changed));
}

// A feed belongs to one mounted session. Changing member creates a fresh feed,
// so even an uncancellable, late response can only update the old one.
// 为当前会员建立余额查询和订阅状态。
function makeFeed() {
    let balance = initial;
    let active = false;
    let request: AbortController | undefined;
    const listeners = new Set<() => void>();
    const publish = (next: Balance) => {
        balance = next;
        listeners.forEach(listener => listener());
    };
    // 页面在后台时避免无效查询，合并短时间内的刷新请求。
    const reload = async (afterChange = false) => {
        if (!active || document.hidden || (request && !afterChange)) return;
        request?.abort();
        const current = new AbortController();
        request = current;
        const timer = window.setTimeout(() => current.abort(), 12000);
        try {
            const {data} = await apiGet('/my/points', undefined, {cache: 'no-store', signal: current.signal});
            // 过期响应不能覆盖当前账户余额。
            if (request !== current || current.signal.aborted) return;
            const points = data?.points;
            if ((typeof points !== 'string' && typeof points !== 'number') || !String(points).trim() ||
                !Number.isSafeInteger(Number(points))) throw new Error('Invalid points balance');
            const summary = {points: String(Number(points))};
            const last = balance.summary;
            const different = last !== null && last.points !== summary.points;
            // 余额未变化时避免触发多余渲染。
            if (!different && last && balance.status === 'done') return;
            publish({summary, status: 'done', revision: balance.revision + (different ? 1 : 0)});
        } catch {
            if (request === current && balance.status !== 'error') publish({...balance, status: 'error'});
        } finally {
            window.clearTimeout(timer);
            if (request === current) request = undefined;
        }
    };
    const cancel = () => {
        request?.abort();
        request = undefined;
    };
    const check = () => { void reload(); };
    const invalidate = () => { void reload(true); };
    // 页面重新可见时检查是否需要刷新。
    const visibility = () => { if (document.hidden) cancel(); else check(); };
    const restore = (event: PageTransitionEvent) => { if (event.persisted) check(); };
    return {
        read: () => balance,
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        check,
        start() {
            active = true;
            check();
            const interval = window.setInterval(check, 25000);
            window.addEventListener(changed, invalidate);
            window.addEventListener('focus', check);
            window.addEventListener('pageshow', restore);
            document.addEventListener('visibilitychange', visibility);
            return () => {
                active = false;
                cancel();
                window.clearInterval(interval);
                window.removeEventListener(changed, invalidate);
                window.removeEventListener('focus', check);
                window.removeEventListener('pageshow', restore);
                document.removeEventListener('visibilitychange', visibility);
            };
        },
    };
}

const PointsContext = createContext<ReturnType<typeof makeFeed> | null>(null);

// 切换会员时按会员标识重新建立状态，避免串号。
export function PointsProvider({children}: {children: ReactNode}) {
    const {data} = useSession();
    const id = data?.user?.id;
    const feed = useMemo(() => makeFeed(), [id]);
    // 未登录时不发起会员积分查询。
    useEffect(() => {
        if (id != null && id !== '') return feed.start();
    }, [feed, id]);
    return <PointsContext.Provider value={feed}>{children}</PointsContext.Provider>;
}

export function useMemberPoints() {
    const feed = useContext(PointsContext);
    if (!feed) throw new Error('Missing PointsProvider');
    const balance = useSyncExternalStore(feed.subscribe, feed.read, () => initial);
    return {...balance, check: feed.check};
}
