// 个人资料页先在服务端确认登录状态，再显示当前会员资料。
import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import AccountPanel from '../AccountPanel';
import {Metadata} from "next";

export const metadata: Metadata = {
    title: 'Profile - The Best Chinese Takeaway In Drogheda',
}

export default async function UserProfilePage() {
    // 访客登录链接带上资料页返回路径，供登录流程恢复原来的访问位置。
    const session = await auth();
    if (!session) redirect('/auth/login?redirect=/user/profile');

    return <AccountPanel/>;
}
