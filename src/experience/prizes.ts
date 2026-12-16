// 抽奖奖品清单来自现有接口。保留后台顺序和积分奖数量，列表展示与实际抽奖分开处理。
'use server';

import {apiGet} from '@/lib/api';

export type PublicPrize = {
    id: number;
    name: string;
    image: string;
    type: string;
    points: number;
};

type Catalogue = {ok: true; items: PublicPrize[]} | {ok: false};

// 图片只能使用受支持的地址，失效的图片不应妨碍阅读奖项名称。
function prizeImage(value: unknown): string {
    if (typeof value !== 'string' || !value) return '';
    try {
        const url = new URL(value, 'https://www.noodlebox.ie');
        if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
            (url.hostname === 'www.noodlebox.ie' || url.hostname === 'noodlebox.ie') &&
            url.pathname.startsWith('/storage/image/')) return url.href;
    } catch { /* Missing artwork uses the card's gift or coin icon. */ }
    return '';
}

// Read only the public, in-stock catalogue. Never forward the full API records.
export async function getLotteryPrizes(): Promise<Catalogue> {
    const items: PublicPrize[] = [];
    const seen = new Set<number>();
    // 整批查询共用一个超时限制，避免接口异常时无限翻页。
    const signal = AbortSignal.timeout(12000);
    let offset = 0;
    try {
        for (;;) {
            // 每次按接口取 20 条，与页面每屏显示的奖品数量无关。接口不完整时不要展示成空奖池。
            const response = await apiGet('/lottery/prizes', {offset, limit: 20}, {cache: 'no-store', signal});
            const data = response?.data;
            const total = Number(data?.total);
            if (!Array.isArray(data?.items) || !/^\d+$/.test(String(data.total)) ||
                !Number.isSafeInteger(total) || (!data.items.length && offset < total)) return {ok: false};

            const before = items.length;
            for (const row of data.items) {
                // 按奖品编号去重。积分奖有时只有分值没有名称，仍需保留显示。
                const id = Number(row?.id);
                if (!Number.isSafeInteger(id) || id <= 0) return {ok: false};
                if (seen.has(id)) continue;
                seen.add(id);
                const points = Number(row.points);
                const type = row.type === 'point' ? 'point' : 'product';
                const name = typeof row.name === 'string' ? row.name.trim() : '';
                if (!name && !(type === 'point' && Number.isSafeInteger(points) && points > 0)) return {ok: false};
                items.push({
                    id, name, type, image: prizeImage(row.image),
                    points: type === 'point' && Number.isSafeInteger(points) && points > 0 ? points : 0,
                });
            }

            // 偏移量按实际返回行数增加，不能按去重后的数量推进。没有新增项目时停止以免反复取同一页。
            // Advance by raw rows, even when a stock change caused overlap between pages.
            offset += data.items.length;
            if (offset >= total) return {ok: true, items};
            if (items.length === before || signal.aborted) return {ok: false};
        }
    } catch {
        return {ok: false};
    }
}
