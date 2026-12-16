// 会员积分页面展示余额和分页明细，并响应积分更新。
'use client';

import {useEffect, useState} from 'react';
import Link from 'next/link';
import {ArrowUpRight, Coins, Gift} from 'lucide-react';
import {apiGet} from '@/lib/frontendApi';
import CustomPagination from '@/components/frontend/CustomPagination';
import {useLottery} from '@/contexts/LotteryContext';
import {useMemberPoints} from '@/contexts/PointsContext';
import {LotteryChestArt} from './LotteryChestArt';

type Activity = {id: string | number; detail: string; created_at: string; points: number | string; type: number | string};
// 每页读取二十条明细。
const pageSize = 20;
type LoadState = 'loading' | 'error' | 'done';

export default function PointsClient() {
    const {summary, status: balanceStatus, revision, check} = useMemberPoints();
    const [total, setTotal] = useState(0);
    const [offset, setOffset] = useState(0);
    const [records, setRecords] = useState<Activity[]>([]);
    const [status, setStatus] = useState<LoadState>('loading');
    const [refresh, setRefresh] = useState(0);
    const lottery = useLottery();

    // 余额与导航积分入口使用同一份数据。
    useEffect(() => { check(); }, [check, refresh]);

    // 抽奖界面打开期间避免重复读取下方的积分明细。
    useEffect(() => {
        if (lottery.isOpen) return;
        const controller = new AbortController();
        const {signal} = controller;
        setStatus('loading');
        apiGet('/my/points/transactions', {offset, limit: pageSize}, {signal, cache: 'no-store'}).then(({data}) => {
            if (signal.aborted) return;
            // 处理无效的明细响应，避免展示错误记录。
            if (!Array.isArray(data?.items)) throw new Error('Invalid points history');
            setRecords(data.items);
            setTotal(data.total);
            setStatus('done');
        }).catch(() => {
            if (!signal.aborted) setStatus('error');
        });
        return () => controller.abort();
    }, [offset, refresh, lottery.isOpen, revision]);

    const balanceFailed = balanceStatus === 'error';
    const available = summary?.points;
    const balance = available != null && available !== '' && Number.isFinite(Number(available))
        ? Number(available).toLocaleString('en-IE') : '—';

    return (
        <>
            <h1>My Points</h1>
            <section className="nb-user-balance">
                <div>
                    <span><Coins size={19}/>{balanceStatus === 'loading' ? 'Updating balance…' :
                        balanceFailed ? 'Last known balance' : 'Available balance'}</span>
                    <strong aria-live="polite">{balance} <small>pts</small></strong>
                    <Link href="/points-mall"><Gift size={18}/>Points Mall<ArrowUpRight size={18}/></Link>
                </div>
                <button onClick={lottery.open} type="button"><LotteryChestArt/>Lucky Draw</button>
            </section>
            <section className="nb-user-panel">
                <h2>Points history</h2>
                {(balanceFailed || status === 'error') && <p role="alert">
                    We couldn’t load your {balanceFailed && status === 'error' ? 'balance or points history' :
                        balanceFailed ? 'balance' : 'points history'}.{' '}
                    <button className="underline" onClick={() => setRefresh(n => n + 1)} type="button">Retry</button>
                </p>}
                {status === 'loading' && <p role="status">Loading points…</p>}
                {status === 'done' && (records.length ? <ul>
                    {records.map(record => (
                        <li className="nb-user-entry" key={record.id}>
                            <div><b>{record.detail}</b><time>{record.created_at}</time></div>
                            <strong data-positive={Number(record.type) === 1}>
                                {Number(record.type) === 1 ? '+' : '−'}{record.points}
                            </strong>
                        </li>
                    ))}
                </ul> : <p>No points activity yet.</p>)}
                <CustomPagination total={total} pageSize={pageSize} currentPage={1 + offset / pageSize}
                                  onChange={page => setOffset((page - 1) * pageSize)}/>
            </section>
        </>
    );
}
