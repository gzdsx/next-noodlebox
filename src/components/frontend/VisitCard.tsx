// 门店信息卡集中展示地址、地图、营业时间和送餐范围入口。实际配送资格由结账时的地址匹配确认。
import {Clock3, MapPin, Navigation, Truck} from 'lucide-react';
import Link from 'next/link';

const directions = 'https://www.google.com/maps/dir/?api=1&destination=Noodle+Box%2C+39+West+St%2C+Moneymore%2C+Drogheda%2C+Co.+Louth%2C+A92+XRX9%2C+Ireland';

export default function VisitCard({title}: {title: string}) {
    return (
        <section slot="venue" className="nb-venue" aria-labelledby="nb-visit-title">
            <div className="nb-venue-art" aria-hidden="true">
                <svg viewBox="0 0 170 142" fill="none">
                    <path d="M4 36C-9 85 60 49 63 76S11 123 52 132C80 139 126 116 118 91"
                          stroke="currentColor" strokeDasharray="4 7" strokeLinecap="round" strokeWidth="2.5"/>
                    <ellipse cx="118" cy="94" rx="26" ry="7" stroke="currentColor" strokeWidth="2.5"/>
                    <path d="m43 27 3-10 3 10 10 3-10 3-3 10-3-10-10-3z" fill="currentColor"/>
                </svg>
                <MapPin className="nb-venue-pin" strokeWidth={1.8}/>
            </div>
            <h1 id="nb-visit-title">{title}</h1>
            <address><strong>39 West St</strong><span>Moneymore, Drogheda · A92 XRX9</span></address>
            <div className="nb-venue-actions">
                <a href={directions} target="_blank" rel="noopener noreferrer" aria-label="Get Directions to Noodle Box in Google Maps">
                    <Navigation aria-hidden="true" size={17} strokeWidth={2.5}/> Get Directions
                </a>
                <button type="button" data-do="place" aria-haspopup="dialog">
                    <Clock3 size={16} aria-hidden="true"/> Opening hours
                </button>
                <Link href="/delivery-areas" prefetch={false}>
                    <Truck size={17} aria-hidden="true"/> Delivery areas
                </Link>
            </div>
        </section>
    );
}
