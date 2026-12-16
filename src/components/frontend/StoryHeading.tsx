// 品牌故事相关页面的通用标题，支持按页面需要附加导航链接。
import Link from 'next/link';
import {ArrowUpRight} from 'lucide-react';
import s from './StoryPages.module.css';

export default function StoryHeading({title, link}: {
    title: string;
    link?: {href: string; label: string};
}) {
    return (
        <header className={s.heading}>
            <h1>{title}<svg className={s.star} viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
                <path d="M20 0c2 14 6 18 20 20-14 2-18 6-20 20C18 26 14 22 0 20 14 18 18 14 20 0Z"/>
            </svg></h1>
            {link && <Link href={link.href} prefetch={false} className={s.inlineLink}>
                {link.label} <ArrowUpRight size={20} aria-hidden/>
            </Link>}
        </header>
    );
}
