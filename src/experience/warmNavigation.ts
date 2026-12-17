// 只决定是否提前加载资源。顾客点按后的正常导航和下单永远不受这个判断限制。
type Device = Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string; downlink?: number; rtt?: number };
    deviceMemory?: number;
};

export function canWarm(intent = false) {
    if (typeof window === 'undefined' || document.hidden) return false;
    const nav = navigator as Device;
    const net = nav.connection;
    if (nav.onLine === false || net?.saveData || /2g/.test(net?.effectiveType || '')) return false;
    if (intent) return true;
    // 低内存或慢网只响应明确的点按意图。浏览器未报告的参数不当作低端设备。
    return net?.effectiveType !== '3g' && (net?.downlink ?? 10) >= 1.6 && (net?.rtt ?? 0) < 350 &&
        (nav.deviceMemory ?? 8) > 4 && (nav.hardwareConcurrency || 8) > 4;
}

// 等首屏资源加载完成，再按顺序利用主线程空闲时段，避免几个预载和首屏同时起跑。
export function whenReady(steps: Array<() => void>) {
    let timer = 0, idle = 0, index = 0, stopped = false;
    const run = () => {
        if (stopped || !canWarm()) return;
        steps[index++]();
        if (index < steps.length) schedule();
    };
    function schedule() {
        if (stopped || !canWarm() || index >= steps.length) return;
        timer = window.setTimeout(() => {
            if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(run);
            else run();
        }, index === 0 ? 420 : 1800);
    }
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, {once: true});
    return () => {
        stopped = true;
        window.removeEventListener('load', schedule);
        window.clearTimeout(timer);
        if (idle && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle);
    };
}
