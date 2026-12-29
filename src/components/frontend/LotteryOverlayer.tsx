// 抽奖弹层管理奖品列表、抽奖请求、结果展示和领取后的同步。
'use client';

import {useEffect, useRef, useState} from 'react';
import {Dialog} from 'radix-ui';
import {ChevronLeft, ChevronRight, Coins, Gift, X} from 'lucide-react';
import {useSession} from 'next-auth/react';
import {toast} from 'sonner';
import {useCart} from '@/contexts/CartContext';
import {useMemberPoints, refreshPoints} from '@/contexts/PointsContext';
import {getLotteryResult} from '@/actions/lottery';
import LotteryChestBox from './LotteryChestBox';
import LotteryPrizeClient, {plainText, prizeName, PrizeArt, type LotteryPrize} from './LotteryPrizeClient';
import {getLotteryPrizes, type PublicPrize} from '@/experience/prizes';
import './Lottery.css';

// 每页展示十二件奖品，奖池内容随接口返回更新。
const perPage = 12;

type PrizeState = PublicPrize[] | 'busy' | 'failed';

function PrizeList({catalogue, onRetry, onBack}: {
    catalogue: PrizeState;
    onRetry: () => void;
    onBack: () => void;
}) {
    const items = Array.isArray(catalogue) ? catalogue : [];
    const [active, setActive] = useState(0);
    const total = Math.ceil(items.length / perPage);
    const page = Math.max(0, Math.min(total - 1, active));
    const section = useRef<HTMLDivElement>(null);
    const start = useRef<{x: number; y: number} | null>(null);
    // 换页后回到奖品列表顶部，避免停在上一页的滚动位置。
    const move = (delta: number) => {
        const to = page + delta;
        if (to < 0 || to >= total) return;
        setActive(to);
        const panel = section.current?.closest('.nb-lotto-panel');
        if (panel) panel.scrollTop = 0;
    };

    // 列表读取失败与没有奖品分别提示，方便顾客判断是否重试。
    if (!items.length) {
        const failed = catalogue === 'failed';
        return (
            <div className="nb-lotto-status">
                <Gift size={36} aria-hidden="true"/>
                <p role={failed ? 'alert' : 'status'}>
                    {failed ? 'We couldn’t load the prizes. Please try again.'
                        : catalogue === 'busy' ? 'Loading prizes…' : 'No prizes are available right now.'}
                </p>
                {failed && <button type="button" className="nb-lotto-cta" onClick={onRetry}>Retry</button>}
                <button type="button" className="nb-lotto-link" onClick={onBack}><ChevronLeft/>Back to chest</button>
            </div>
        );
    }

    return (
        <div ref={section} className="nb-lotto-list" onKeyDown={event => {
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
                event.preventDefault();
                move(event.key === 'ArrowRight' ? 1 : -1);
            }
        }}>
            <div className="nb-lotto-pagination">
                <span>Prizes · {items.length}</span>
                {total > 1 && <nav aria-label="Prize pages">
                    <button onClick={() => move(-1)} disabled={!page} aria-label="Previous prizes" type="button"><ChevronLeft/></button>
                    <span aria-live="polite">{page + 1} / {total}</span>
                    <button onClick={() => move(1)} disabled={page === total - 1} aria-label="Next prizes" type="button"><ChevronRight/></button>
                </nav>}
            </div>
            <ul key={page} className="nb-lotto-grid" aria-label="Prize list"
                onTouchStart={e => {
                    const t = e.touches[0];
                    start.current = e.touches.length === 1 ? {x: t.clientX, y: t.clientY} : null;
                }}
                onTouchCancel={() => {start.current = null;}}
                onTouchEnd={e => {
                    const t = e.changedTouches[0], from = start.current;
                    start.current = null;
                    if (!from || !t) return;
                    const x = t.clientX - from.x, y = t.clientY - from.y;
                    if (Math.abs(x) > 50 && Math.abs(x) > Math.abs(y) * 1.4) move(x < 0 ? 1 : -1);
                }}>
                {items.slice(page * perPage, (page + 1) * perPage).map(item => (
                    <li key={item.id}>
                        <PrizeArt item={item}/>
                        <span>{prizeName(item)}</span>
                    </li>
                ))}
            </ul>
            <button type="button" className="nb-lotto-link" onClick={onBack}><ChevronLeft/>Back to chest</button>
        </div>
    );
}

export default function LotteryOverlayer({settings, onClose}: {
    settings: Record<string, string>;
    onClose?: () => void;
}) {
    const session = useSession();
    const {reloadCart} = useCart();
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<LotteryPrize | null>(null);
    const [catalogue, setCatalogue] = useState<PrizeState | null>(null);
    const list = catalogue !== null;
    const request = useRef(0);
    const [error, setError] = useState('');
    const [pointsWon, setPointsWon] = useState(0);
    const pending = useRef(false);
    const accepting = useRef(false);
    const signedIn = session.status === 'authenticated';
    const {summary, status, revision, check} = useMemberPoints();
    const balance = status === 'done' && summary?.points?.trim() ? Number(summary.points) : NaN;
    useEffect(() => { check(); }, [check]);
    const enabled = settings.enable === 'yes';
    const price = plainText(String(settings.price ?? ''));
    const cost = Number(price);
    const validCost = price !== '' && Number.isSafeInteger(cost) && cost >= 0;
    const ready = Number.isSafeInteger(balance);
    const shortfall = signedIn && ready && validCost ? Math.max(0, cost - balance) : 0;
    // Block a rejected balance until it changes, even if it later returns to the same amount.
    const [refused, setRefused] = useState<string | null>(null);
    const drawKey = JSON.stringify([session.data?.user?.id, price]);
    const balanceKey = JSON.stringify([drawKey, revision, balance]);
    const stale = refused === balanceKey;
    const canOpen = enabled && session.status !== 'loading' &&
        (!signedIn || (validCost && ready && !shortfall && !stale));
    // 用请求序号忽略旧结果，避免较慢的响应覆盖后来打开的列表。
    async function openList() {
        const id = ++request.current;
        setCatalogue('busy');
        try {
            const response = await getLotteryPrizes();
            if (request.current === id) setCatalogue(response.ok ? response.items : 'failed');
        } catch {
            if (request.current === id) setCatalogue('failed');
        }
    }

    function backToChest() {
        request.current++;
        setCatalogue(null);
    }

    useEffect(() => {
        if (!pointsWon) return;
        const id = window.setTimeout(() => setPointsWon(0), 2000);
        return () => window.clearTimeout(id);
    }, [pointsWon]);

    // 先确认登录和请求状态，同一次点击只提交一次开奖请求。
    const draw = async () => {
        if (!canOpen || pending.current || result) return;
        if (!signedIn) {
            window.location.assign('/auth/login?redirect=' + encodeURIComponent(window.location.pathname + window.location.search));
            return;
        }
        pending.current = true;
        setLoading(true);
        setError('');
        setPointsWon(0);
        try {
            const response = await getLotteryResult();
            if (!response.ok) {
                if (response.reason === 'insufficient') {
                    setRefused(balanceKey);
                } else {
                    setError(response.reason === 'login' ? 'Please log in again to play.'
                        : 'We couldn’t confirm the draw. Check your points and cart before trying again.');
                }
                return;
            }
            accepting.current = false;
            setResult({...response.data});
            void session.update({updatedAt: new Date().toISOString()}).catch(() =>
                toast.error('Refresh your account to see your latest balance.'));
        } catch {
            setError('We couldn’t confirm the draw. Check your points and cart before trying again.');
        } finally {
            // 开奖结束后重新获取实际余额，避免客户端猜测扣分或中奖积分。
            refreshPoints();
            pending.current = false;
            setLoading(false);
        }
    };

    // 根据奖品类别更新商品或积分显示，确认结果时不重复扣分。
    const accept = () => {
        if (!result || accepting.current) return;
        accepting.current = true;
        if (result.type === 'product') {
            void reloadCart();
            toast.success('The prize ' + prizeName(result) + ' has been added to your cart!');
        } else if (result.type === 'point') {
            setPointsWon(Number(result.points) || 0);
        }
        setResult(null);
    };

    // 关闭弹层时按当前展示阶段清理状态。
    function close() {
        if (pending.current) return;
        if (result) return accept();
        if (list) return backToChest();
        onClose?.();
    }

    const title = result ? plainText(settings.winning_text) || 'You won!'
        : list ? 'Prize list' : plainText(settings.name) || 'Lucky Draw';
    const costText = validCost ? cost.toLocaleString('en-IE') + ' pts' : '';
    const label = !enabled ? 'Draw unavailable' : !signedIn ? 'Log in to play'
        : !validCost ? 'Draw unavailable'
        : !ready ? (status === 'loading' ? 'Checking points…' : 'Points unavailable')
        : shortfall ? 'You need ' + shortfall.toLocaleString('en-IE') + (shortfall === 1 ? ' more point' : ' more points')
        : stale ? 'Not enough points' : 'Open for ' + costText;

    return (
        <Dialog.Root open onOpenChange={open => {if (!open) close();}}>
            <Dialog.Portal>
                <Dialog.Overlay className="nb-lotto-overlay"/>
                <Dialog.Content className="nb-lotto-panel" data-mode={list ? 'list' : result ? 'winner' : 'play'}>
                    <div className="nb-lotto-top">
                        <span><Coins size={17}/>{signedIn && ready
                            ? balance.toLocaleString('en-IE') + ' pts' : 'Noodle Box'}</span>
                        <button type="button" onClick={close} disabled={loading}
                                aria-label={result ? 'Collect prize' : list ? 'Back to chest' : 'Close Lucky Draw'}><X size={21}/></button>
                    </div>
                    <Dialog.Title className="nb-lotto-title">{title}</Dialog.Title>
                    <Dialog.Description className="nb-lotto-description">
                        {result ? 'Your prize' : list ? 'Available rewards'
                            : enabled && (shortfall || stale) ? costText + ' per draw'
                            : plainText(settings.description) || (enabled && costText ? costText + ' per draw' : '')}
                    </Dialog.Description>
                    {error && !list && <p role="alert" className="nb-lotto-error">{error}</p>}
                    {result ? <LotteryPrizeClient prize={result} settings={settings} onPick={accept}/>
                        : list ? <PrizeList catalogue={catalogue} onBack={backToChest} onRetry={openList}/>
                        : <>
                            <LotteryChestBox key={drawKey} onOpened={draw} signedIn={signedIn}
                                             loading={loading} enabled={canOpen} label={label}/>
                            {enabled && signedIn && (stale || (!ready && status !== 'loading')) &&
                                <button type="button" className="nb-lotto-link" onClick={check}>Refresh points</button>}
                            {pointsWon > 0 && <span role="status" className="nb-lotto-earned">+{pointsWon} pts</span>}
                            <button className="nb-lotto-link" type="button" disabled={loading} onClick={openList}>
                                <Gift size={18}/>View prizes<ChevronRight size={16}/>
                            </button>
                        </>}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
