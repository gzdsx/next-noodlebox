// 我的订单直达页保留独立标题，历史订单的查询和状态刷新由会员面板中的订单列表负责。
import AccountPanel from '../AccountPanel';
import {Metadata} from "next";

export const metadata: Metadata = {
    title: 'My Orders - The Best Chinese Takeaway In Drogheda',
}

export default function UserOrdersPage() {
    return <AccountPanel/>;
}
