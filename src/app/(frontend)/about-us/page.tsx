// 关于我们页展示门店故事和团队，提供相册、门店位置与菜单入口。
import {Metadata} from "next";
import Link from 'next/link';
import {ArrowUpRight} from 'lucide-react';
import StoryHeading from '@/components/frontend/StoryHeading';
import s from '@/components/frontend/StoryPages.module.css';
import FindShop from './FindShop';

// 保留原站有效的关于我们网址作为搜索引擎的规范地址。
export const metadata: Metadata = {
    title: 'About Us | Noodle Box Drogheda',
    alternates: {canonical: 'https://www.noodlebox.ie/about-us'},
}

// 照片路径与成员资料在此配对，更换照片时核对文件名大小写。
const team = [
    {name:'Benson Zhu',role:'DIRECT',src:'/benson.png',text:"Our flame-taming wok chefs work their fiery magic in every Noodle Box kitchen, giving every dish its unforgettable wok-charred flavour."},
    {name:'Selina Wang',role:'DIRECT',src:'/Selina.png',text:"Freshness means flavour, so we use the freshest local market produce we can find to ensure you get maximum crispiness, crunchiness and tastiness in every bit."},
    {name:'Zengui Wang',role:'HEAD CHEF',src:'/gui.png',text:"Crafted from traditional Asian recipes and mastered for modern tastes, our secret sauces add sizzle and scorch to every Noodle Box dish."},
    {name:'Roisin Warnett',role:'MANAGER',src:'/roisin.png',text:"Our not-so-secret secret weapon, the wok is the key to the distinctively Asian flavours that keep you coming back for more."},
];

// 首屏优先加载炒锅主图，下方的门店和团队照片按需加载。
export default function Page() {
    return (
        <article className={s.paper}>
            <div className={s.wrap}>
                <StoryHeading title="Our story" link={{href:'/our-memory',label:'Our memory'}}/>
                <section className={s.split}>
                    <div className={s.cover}>
                        <img src="/guo4.jpg" width="800" height="600" alt="The wok over a flame" fetchPriority="high"/>
                    </div>
                    <div className={s.splitText}>
                        <div className={s.eyebrow}>Drogheda · Since 2010</div>
                        <h2>WE BELIEVE IN THE <span>POWER OF THE WOK</span></h2>
                        <p>To turn a humble kitchen into a fiery theatre. And transform the simplest of ingredients into a feast that’s out of this world. Inspired by the hawker food markets of Asia and armed with the mighty wok in all its sizzling hot and smoky glory, our wok chefs take market fresh ingredients and fire them up for that amazing wok-charred flavour, right before your eyes. It’s the taste of Asia in a box, ready when you are. Noodle Box. Wok inspired, market fresh.</p>
                        <FindShop/>
                    </div>
                </section>
                <section className={s.origin}>
                    <div>
                        <h2>A FIERY START</h2>
                        <p>In 2010, a young couple from China took their taste buds Come to Drogheda.and the wok-fired flavours of the East Asian food have inspired them ever since. Today, Noodle Box is a neighborhood classic. And you can find us serving up an ever-evolving menu of wok inspired, market fresh creations to hundreds of hungry Noodle Boxers every day.</p>
                        <Link className={s.inlineLink} href="/shop">Explore the menu <ArrowUpRight size={19} aria-hidden/></Link>
                    </div>
                    <img src="/banner-e1602186784250.jpg" width="849" height="324" loading="lazy"
                         alt="Guests outside the Noodle Box shop on West Street, Drogheda"/>
                </section>
                <section className={s.teamBlock}>
                    <h2>Meet the team</h2>
                    <div className={s.team}>
                        {team.map(person => <div key={person.name}>
                            <img src={person.src} width={100} height={100} alt={person.name} loading="lazy"/>
                            <h3>{person.name}</h3>
                            <div className={s.eyebrow}>{person.role}</div>
                            <p>{person.text}</p>
                        </div>)}
                    </div>
                </section>
            </div>
        </article>
    );
}
