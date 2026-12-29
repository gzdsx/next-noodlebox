'use server'

import {apiGet} from "@/lib/api";

export async function getLotteryOptions() {
    try {
        const response = await apiGet("/lottery/settings")
        return response.data;
    } catch {
        return {}
    }
}

export async function getLotteryResult() {
    // This GET spends points. Never cache or retry a draw, even on a lost response.
    try {
        const {data} = await apiGet('/lottery/draw', undefined, {cache: 'no-store'});
        if (data && typeof data === 'object' && !Array.isArray(data)) {
            return {ok: true, data} as const;
        }
    } catch (error) {
        const failure = error as {status?: number | string; message?: string} | null;
        const status = String(failure?.status ?? '');
        if (status === '401') return {ok: false, reason: 'login'} as const;
        if (status === '422') return {ok: false, reason: 'insufficient'} as const;
        // The shared API helper sometimes carries only the configured message.
        if (failure?.message && !(error instanceof Error) && !/^[45]\d\d$/.test(status)) {
            const settings = await getLotteryOptions();
            if (failure.message === settings?.insufficient_points) {
                return {ok: false, reason: 'insufficient'} as const;
            }
        }
    }
    return {ok: false, reason: 'unavailable'} as const;
}
