// 积分明细直达页沿用会员面板，余额和历史流水由积分组件读取。
import AccountPanel from '../AccountPanel';
import {Metadata} from "next";

export const metadata: Metadata = {
    title: 'Points - The Best Chinese Takeaway In Drogheda',
}

export default function Page() {
    return <AccountPanel/>;
}
