// 集中配置 PayPal 的欧元付款按钮。缺少公开客户端标识的本地预览会跳过加载，付款结果由结账流程核实。
'use client'

import {PayPalScriptProvider} from "@paypal/react-paypal-js";

export default function PaypalProvider({children}: { children: React.ReactNode }) {
    if(process.env.NEXT_PUBLIC_NB_LOCAL==='1'&&!process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID) return <>{children}</>;
    return (
        <PayPalScriptProvider options={{
            clientId: process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID || '',
            currency: 'EUR',
            dataNamespace: "paypal_sdk",
            locale: 'en_GB',
            components:['buttons']
        }}>
            {children}
        </PayPalScriptProvider>
    );
}