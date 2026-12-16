// 管理全站抽奖入口的可用状态和弹层生命周期。
'use client'

import {createContext, useContext, useEffect, useState} from "react";
import {apiGet} from "@/lib/frontendApi";
import LotteryOverlayer from "@/components/frontend/LotteryOverlayer";

const LotteryContext = createContext<{
    open: () => void;
    close: () => void;
    isOpen: boolean;
}>({
    open: () => {
    },
    close: () => {
    },
    isOpen: false,
});

// 各页面通过共享状态打开或关闭同一个抽奖弹层。
export const LotteryProvider = ({children}: { children: React.ReactNode }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [settings, setSettings] = useState<Record<string, string>>({});

    // 已有抽奖配置时避免重复获取。
    useEffect(() => {
        if (settings.enable != null) return;
        // Read settings independently of the page's router/action queue.
        // The draw itself still requires the original explicit server action.
        // 为配置请求设置十二秒等待上限。
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 12000);
        void apiGet('/lottery/settings', undefined, {cache: 'no-store', signal: controller.signal})
            .then(({data}) => {
                // 仅采纳带有开关信息且尚未取消的配置响应。
                if (!controller.signal.aborted && data?.enable != null) setSettings(data);
            })
            .catch(() => { /* Retry on open and keep the draw disabled until then. */ })
            .finally(() => window.clearTimeout(timer));
        // 组件卸载时取消尚未完成的读取。
        return () => { window.clearTimeout(timer); controller.abort(); };
    }, [isOpen, settings.enable]);

    // 仅在打开时挂载抽奖界面。
    return (
        <LotteryContext.Provider value={{
            open: () => setIsOpen(true),
            close: () => setIsOpen(false),
            isOpen,
        }}>
            {children}
            {
                isOpen && <LotteryOverlayer settings={settings} onClose={() => setIsOpen(false)}/>
            }
        </LotteryContext.Provider>
    );
}

export function useLottery() {
    const context = useContext(LotteryContext);
    if (!context) {
        throw new Error('useLottery must be used within a LotteryProvider');
    }
    return context;
}
