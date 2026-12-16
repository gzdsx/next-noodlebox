// 提供网站配置、商品分类和会员积分等页面共享数据。
'use client';

import React, {useContext} from 'react';
import {Category} from "@/types";
import {useSession} from "next-auth/react";
import type {Session} from 'next-auth';
import {PointsProvider, useMemberPoints} from './PointsContext';

interface AppContextType {
    categories: Category[];
    webconfig: Record<string, any>;
}

const AppContext = React.createContext<AppContextType | null>(null);

// 统一向下层组件提供站点配置与分类数据。
export const AppProvider = ({children, categories = [], webconfig = {}}: {
    children: React.ReactNode,
    categories: Category[],
    webconfig?: Record<string, any>,
}) => {
    return (
        <AppContext.Provider value={{
            categories,
            webconfig
        }}>
            <PointsProvider>{children}</PointsProvider>
        </AppContext.Provider>
    );
};

// 缺少上下文时明确提示调用方检查页面外层。
export function useAppContext() {
    const context = useContext(AppContext);
    if (!context) {
        throw new Error('useAppContext must be used within a AppProvider');
    }
    return context;
}

// 集中提供组件读取共享状态的入口。
export function useCategories() {
    const {categories} = useAppContext();
    return categories;
}

export function useWebConfig() {
    const {webconfig} = useAppContext();
    return webconfig;
}

// 优先使用最新查询的积分，避免长期显示登录时的旧余额。
export function useCurrentUser(): Partial<Session['user']> {
    const {data: session} = useSession();
    const {summary} = useMemberPoints();
    return session?.user ? {...session.user, points: summary?.points} : {};
}
