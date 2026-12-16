// 协调宝箱的点击、登录提示和开箱动画结束后的开奖回调。
'use client';

import {useEffect, useRef, useState} from 'react';
import {LotteryChestArt} from './LotteryChestArt';

export default function LotteryChestBox({onOpened, label, loading, enabled, signedIn}: {
    onOpened: () => void;
    label: string;
    enabled: boolean;
    loading: boolean;
    signedIn: boolean;
}) {
    const [opening, setOpening] = useState(false);
    const timer = useRef<number | null>(null);
    // 关闭入口或切换登录状态时清理尚未执行的定时回调。
    useEffect(() => {
        if (!enabled) setOpening(false);
        return () => {
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = null;
        };
    }, [enabled, signedIn]);

    // 请求或开箱动画进行中禁止重复触发。
    function play() {
        if (!enabled || loading || timer.current !== null) return;
        // 未登录时直接交给登录入口处理，无需先播放开奖动画。
        if (!signedIn) return onOpened();
        setOpening(true);
        // 按系统动态效果偏好决定是否等待开箱动画。
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        timer.current = window.setTimeout(() => {
            timer.current = null;
            setOpening(false);
            onOpened();
        }, reduced ? 0 : 1500);
    }

    return (
        <button className="nb-lotto-play" type="button" onClick={play}
                disabled={!enabled || opening || loading}
                data-stage={loading ? 'open' : opening ? 'opening' : 'ready'}>
            <span className="nb-lotto-orbit" aria-hidden="true">
                <LotteryChestArt/>
            </span>
            <span className="nb-lotto-cta" aria-live="polite">
                {loading ? 'Checking your prize…' : opening ? 'Opening…' : label}
            </span>
        </button>
    );
}
