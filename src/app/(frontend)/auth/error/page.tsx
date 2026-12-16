// 登录流程未完成时显示统一提示，顾客可以重试登录，也可以先浏览菜单。
import Link from 'next/link';
import MemberAccess from '@/components/frontend/MemberAccess';
import styles from '@/components/frontend/MemberAccess.module.css';

export default function AuthErrorPage() {
    return (
        <MemberAccess title="Sign-in incomplete">
            <p className={styles.help}>Please sign in again to continue.</p>
            <div className={styles.links}><Link href="/auth/login">Try again</Link><Link href="/shop">Browse menu</Link></div>
        </MemberAccess>
    );
}
