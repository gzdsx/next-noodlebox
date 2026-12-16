// 按后台配送区域和收费标准生成公开运费表。每笔订单的实际配送资格和费用仍需在结账时核对。
import type {Metadata} from 'next';
import Link from 'next/link';
import {ArrowUpRight, MapPin, Phone, ShoppingBag} from 'lucide-react';
import {apiGet} from '@/lib/api';
import styles from './areas.module.css';

// 公开页面有独立的搜索标题及规范网址，供页脚和站点地图链接。
export const metadata: Metadata = {
    title: 'Delivery Areas & Fees | Noodle Box Drogheda',
    description: 'Check Noodle Box delivery areas and fees in Drogheda and nearby towns. Order online for delivery or collect from 39 West St, Drogheda.',
    alternates: {canonical: 'https://www.noodlebox.ie/delivery-areas'},
};

type Band = {fee: string; areas: string[]};
const phone = 'tel:+353419845775';
const directions = 'https://www.google.com/maps/dir/?api=1&destination=Noodle+Box%2C+39+West+St%2C+Moneymore%2C+Drogheda%2C+Co.+Louth%2C+A92+XRX9%2C+Ireland';

// Checkout uses all rows returned by ShippingZone::get(). The legacy enable
// field is unused there, including on the active Drogheda delivery area.
// 沿用结账读取的配送区集合，旧的启用字段不参与这里的筛选。
async function deliveryBands(): Promise<Band[]> {
    const groups = new Map<number, Set<string>>();
    const ids = new Set<number>();
    // 所有分页请求共用八秒超时，避免某一页卡住整张表。
    const signal = AbortSignal.timeout(8000);
    try {
        for (;;) {
            // 按已读取的不同区域编号计算下一页偏移，不使用缓存的旧费率。
            const {data} = await apiGet('/shipping-zones', {offset: ids.size, limit: 100}, {cache: 'no-store', signal});
            const total = Number(data?.total);
            if (!Number.isSafeInteger(total) || total < 1 || !Array.isArray(data?.items) || !data.items.length) return [];

            // 遇到重复编号、空地名或不合法的费率时，放弃半张表并显示门店电话。
            for (const zone of data.items) {
                const id = Number(zone?.id);
                const title = typeof zone?.title === 'string' ? zone.title.trim() : '';
                const rawFee = String(zone?.fee ?? '');
                if (!Number.isSafeInteger(id) || id < 1 || ids.has(id) || !title || !/^\d+(?:\.\d{1,2})?$/.test(rawFee)) return [];
                ids.add(id);
                // 先按整数分归组，同一档收费下的重复地名只显示一次。
                const cents = Math.round(Number(rawFee) * 100);
                if (!Number.isSafeInteger(cents)) return [];
                const names = groups.get(cents) ?? new Set<string>();
                names.add(title);
                groups.set(cents, names);
            }
            if (ids.size === total) break;
            if (ids.size > total || signal.aborted) return [];
        }
    } catch {
        return [];
    }
    // 按价格从低到高输出，各档内部按爱尔兰英语的地名顺序排列。
    return [...groups].sort(([a], [b]) => a - b).map(([cents, titles]) => ({
        fee: '€' + (cents / 100).toFixed(2),
        areas: [...titles].sort((a, b) => a.localeCompare(b, 'en-IE')),
    }));
}

// 取不到完整列表时保留电话和到店自取入口，避免顾客误以为免运费。
export default async function DeliveryAreas() {
    const bands = await deliveryBands();

    return (
        <article className={styles.page}>
            <div className={styles.wrap}>
                <header className={styles.intro}>
                    <div className={styles.eyebrow}><MapPin size={17} aria-hidden/>Noodle Box · Drogheda</div>
                    <div className={styles.title}>
                        <h1>Delivery <span>areas</span></h1>
                        <svg viewBox="0 0 160 110" fill="none" aria-hidden="true">
                            <path d="M4 96c20-4 53-32 31-37-22-6-21 47 29 39 22-4 41-15 58-26"
                                  stroke="currentColor" strokeDasharray="4 7" strokeLinecap="round" strokeWidth="3"/>
                            <ellipse cx="122" cy="72" rx="25" ry="7" stroke="currentColor" strokeWidth="2"/>
                            <path d="M68 14l4 14 14 4-14 3-4 14-4-14-14-3 14-4z" fill="currentColor"/>
                            <path d="M122 69c-7-10-25-24-25-40a25 25 0 1150 0c0 16-18 30-25 40z"
                                  fill="currentColor" transform="rotate(12 122 69)"/>
                            <circle cx="130" cy="30" r="10" fill="#115045"/>
                        </svg>
                    </div>
                    <p>Enter your address and Eircode at checkout to confirm delivery and the fee for your home.</p>
                    <Link className={styles.menu} href="/shop">View menu <ArrowUpRight size={20} aria-hidden/></Link>
                </header>

                <section className={styles.prices} aria-labelledby="fees-title">
                    <h2 id="fees-title">Delivery fees</h2>
                    {bands.length ? (
                        <table aria-labelledby="fees-title">
                            <thead><tr><th scope="col">Area</th><th scope="col">Fee</th></tr></thead>
                            <tbody>
                                {bands.map(({fee, areas}) => (
                                    <tr key={fee}>
                                        <td>{areas.map((area, i) => <span key={area}>{area}{i < areas.length - 1 ? ', ' : ''}</span>)}</td>
                                        <td>{fee}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : <p>We couldn’t load the delivery areas. Please call the shop to check your address and fee.</p>}
                    <div className={styles.contact}>
                        {bands.length > 0 && <span>Can’t find your area?</span>}
                        <a href={phone}><Phone size={16} aria-hidden/>Call 041 984 5775</a>
                    </div>
                </section>

                <section className={styles.collection}>
                    <div><ShoppingBag size={24} aria-hidden/><h2>Collection</h2></div>
                    <p>Choose Collection at checkout and pick up your order at <strong>39 West St, Moneymore, Drogheda, A92 XRX9.</strong></p>
                    <a href={directions} target="_blank" rel="noopener noreferrer">Get directions <ArrowUpRight size={17} aria-hidden/></a>
                </section>
            </div>
        </article>
    );
}
