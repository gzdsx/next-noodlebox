// 统一奖品和中奖结果的文字、图片及积分数量展示。
'use client';

import {Coins, Gift} from 'lucide-react';
import {useState} from 'react';
import {prizeThumbnail} from './LotteryPreviewPrizes';

export type LotteryPrize = {
    name?: string;
    image?: string;
    points?: number | string;
    type?: string;
    active?: boolean;
};

// 先整理接口返回的文字，避免把格式标记显示在奖品名称里。
export function plainText(value: unknown): string {
    return typeof value === 'string'
        ? value.replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]*>/g, '')
            .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, '’').trim()
        : '';
}

// 名称没有标明分值时再补充积分数量，避免重复显示。
export function prizeName(item: LotteryPrize) {
    const name = plainText(item.name);
    const points = Number(item.points);
    if (item.type === 'point' && Number.isSafeInteger(points) && points > 0) {
        return name && /\d/.test(name) ? name : points.toLocaleString('en-IE') + ' Noodle Box Points';
    }
    return name || 'Mystery prize';
}

// 优先使用缩略图，加载失败时逐级退回原图和图标。
export function PrizeArt({item, winner = false}: {item: LotteryPrize; winner?: boolean}) {
    const [fallback, setFallback] = useState<'thumbnail' | 'original' | 'broken'>('thumbnail');
    const src = typeof item.image === 'string' ? item.image.trim() : '';
    const thumb = !winner && fallback === 'thumbnail' ? prizeThumbnail(src) : undefined;
    const usable = fallback !== 'broken' && /^(?:https?:\/\/|\/(?!\/))/.test(src);
    const Icon = item.type === 'point' ? Coins : Gift;
    return (
        <span className="nb-lotto-photo" aria-hidden="true">
            {usable ? <img key={thumb?.src ?? src} src={thumb?.src ?? src} srcSet={thumb?.srcSet}
                           sizes={thumb ? '(max-width: 540px) 28vw, 145px' : undefined}
                           alt="" decoding="async" loading={winner ? 'eager' : 'lazy'} referrerPolicy="no-referrer"
                           onError={() => setFallback(thumb ? 'original' : 'broken')}/> : <Icon/>}
        </span>
    );
}

// 中奖视图以本次实际返回的奖品为准。
export default function LotteryPrizeClient({settings, prize, onPick}: {
    settings: Record<string, string>;
    prize: LotteryPrize;
    onPick: () => void;
}) {
    return (
        <div className="nb-lotto-result">
            <PrizeArt item={prize} winner/>
            <h3 aria-live="polite">{prizeName(prize)}</h3>
            <button type="button" autoFocus className="nb-lotto-cta" onClick={onPick}>
                {plainText(settings.pick_text) || 'Collect prize'}
            </button>
        </div>
    );
}
