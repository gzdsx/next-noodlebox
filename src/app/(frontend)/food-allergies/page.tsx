// 过敏原说明页汇总菜单标记、辣度图例和门店联系方式，保留原站政策及帮助页面入口。
import {Metadata} from "next";
import {ArrowUpRight, Phone} from 'lucide-react';
import Link from 'next/link';
import {apiGet} from '@/lib/api';
import StoryHeading from '@/components/frontend/StoryHeading';
import s from '@/components/frontend/StoryPages.module.css';
import SpiceMarks from './SpiceMarks';

export const metadata: Metadata = {
    title: "Food Allergies | Noodle Box Drogheda",
    alternates: {canonical: 'https://www.noodlebox.ie/food-allergies'},
};

// 这里维护通用说明，单个菜品的过敏原信息由各自商品资料提供。
const guidance = [
    {name:"Sesame", text:"Sesame allergies may not receive as much publicity as peanut allergies, but the reactions can be just as serious. Allergic reactions to sesame seeds or sesame oil can cause anaphylaxis. An anaphylactic reaction occurs when your body’s immune system releases high levels of certain potent chemicals."},
    {name:"Wheat & gluten", text:"Wheat * gluten allergies, like hay fever and other allergies, develop when the body’s immune system becomes sensitized and overreacts to something in the environment, in this case, wheat that typically causes no problem in most people."},
    {name:"Eggs", text:"Eggs are one of the most common allergy-causing foods for children. Egg allergy symptomsusually occur a few minutes to a few hours after eating eggs or foods containing eggs. Signs and symptoms range from mild to severe and can include skin rashes, hives, nasal congestion, and vomiting or other digestive problems."},
    {name:"Milk & dairy", text:"People with a milk or dairy allergy experience symptoms because their immune system reacts as though milk and other dairy products are a dangerous invader. This reaction can cause hives, an upset stomach, vomiting, bloody stools and even anaphylactic shock — a life-threatening allergic response."},
    {name:"Chicken", text:"Chicken allergy reaction : Chicken allergies aren’t common, but they can cause uncomfortable or even dangerous symptoms in some people. … You might also become allergic to live chickens or to chicken meat after many years of having no allergic reactions. Some people with chicken allergy are allergic to raw but not cooked chicken."},
    {name:"Fish", text:"Fish Allergies. As with other food allergies, the symptoms of a fish allergy may range from mild to severe. They include: Hives or a skin rash. Nausea, stomach cramps, indigestion, vomiting and/or diarrhea"},
    {name:"Peanuts", text:"Peanut allergy is a type of food allergy to peanuts. It is different from tree nut allergies.Physical symptoms of allergic reaction can include itchiness, hives, swelling, eczema, sneezing,asthma,abdominal pain,drop in blood pressure, diarrhea, and cardiac arrest"},
];

// The original menu graphics include pale captions. Crop only their caption
// area and keep a separate, readable label, just as on the product sheet.
// 编号对应现有图片资源，独立文字标签使名称在浅色背景上清晰可读。
const marks = [
    [0,'Molluscs'],[1,'Mustard'],[2,'Crustaceans'],[3,'Gluten'],[4,'Fish'],[5,'Soya'],
    [6,'Celery'],[7,'Milk'],[8,'Sulphites'],[9,'Peanuts'],[12,'Eggs'],[14,'Sesame'],
] as const;

// 从内容管理系统读取已发布文章，读取失败时仍提供隐私、条款和注销入口。
async function MoreInformation() {
    type Article = {title:string;slug:string};
    const fallback: Article[] = [
        {title:'Privacy Conditions', slug:'privacy'},
        {title:'Terms & Conditions', slug:'terms-conditions'},
        {title:'Remove Your Account',slug:'remove-your-account'},
    ];
    let items = fallback;
    try {
        const {data} = await apiGet('/pages', {status:'publish',limit:100});
        if (Array.isArray(data?.items) && data.items.length) items=data.items;
    } catch { /* Keep the established policy links when the CMS is unavailable. */ }
    // 用网址标识去重，只把合法的单段标识拼成站内链接。
    const links = new Map<string,string>([['food-allergies','Food Allergies']]);
    for (const item of items) {
        if (item?.title && /^[a-z\d][a-z\d-]*$/i.test(item.slug)) links.set(item.slug,item.title);
    }
    return <aside className={s.more}>
        <nav aria-label="More information">
            <h2>More information</h2>
            {Array.from(links, ([slug,title])=>
                <Link key={slug} href={'/'+slug} aria-current={slug==='food-allergies' ? 'page' : undefined}
                      prefetch={false}>{title}<ArrowUpRight aria-hidden/></Link>)}
        </nav>
    </aside>;
}

// 保留电话咨询入口，让需要核实配料的顾客可在下单前联系门店。
export default function Page() {
    return (
        <article className={s.paper}>
            <div className={s.wrap}>
                <div className={s.docs}>
                    <div>
                        <div className={s.eyebrow}>Noodle Box · Drogheda</div>
                        <StoryHeading title="Food Allergies"/>
                        <div className={s.phone}>
                            <Phone size={23} aria-hidden/>
                            <span>For allergy advice, call <a href="tel:0419845775">041 984 5775</a> before ordering.</span>
                        </div>
                        <img src="/rmixvP3ywRWRlvWHPOGVNyilUlCtOoM6l8CGwvJ9.jpg" className={s.banner}
                             width="2500" height="625" alt="Noodle Box dishes and sides"/>
                        <p><strong>Please ask our staff on Tel: <a className={s.helpCall} href="tel:0419845775">041 984 5775</a> for allergy advice if you create your own dish！！！！！</strong></p>
                        <p>Food allergy is an increasing problem in western countries, with strict avoidance being the only available reliable treatment. However, accidental ingestion can occur and anaphylactic reactions still happen so please be aware of who you are ordering for in group or family at all times. We pride ourselves in caring for you and provide and can prepare to the strictest standards. The most common type of food allergy in adults involves tingling and swelling in and around your mouth, and it’s triggered by fruits and vegetables, not peanuts, tree nuts, or even shellfish. Although peanut and nut allergies tend to get the most attention, you’re actually more likely to be allergic to nectarines and apples than you are to the best-known allergens. These reactions to fruits and vegetables stem from what’s called oral allergy syndrome (OAS). When you have oral allergy syndrome, you begin to react to foods that are related to allergenic pollen’s</p>
                        <p>Please look out for these Allergy logos under each product,scroll down the page.</p>
                        <ul aria-label="Menu symbols" className={s.icons}>
                            {marks.map(([index,name])=><li key={index}>
                                <img src={'/nb/assets/b'+index+'.png'} width="40" height="41" loading="lazy" alt=""/>{name}
                            </li>)}
                        </ul>
                        <div className={s.reference}>
                            <p>NEW Noodle Box Drogheda ALLERGEN LIST 2019.pdf</p>
                            <a href="tel:0419845775">Call for the latest allergen information</a>
                        </div>
                        <h2 className={s.subheading}>Allergy information</h2>
                        {guidance.map(({name,text})=><section className={s.entry} key={name}>
                            <h3>{name}</h3>
                            <p>{text}</p>
                        </section>)}
                        <section className={s.entry}>
                            <h3>The Spice factor</h3>
                            <p>Please notice, each spice image listed under each product we offer. The following spice pictures indicate the following spice heat and if you are a not spice palette, then we suggest go for no spice or a low spice to start off enjoying our dishes.</p>
                            <SpiceMarks/>
                        </section>
                        <p>If in doubt ? ASK ALWAYS PLEASE, ABOUT OUR Ingredients and do not hesitate to call us to obtain strictest dietary needs for every dish we provide.</p>
                        <a className={s.helpCall} href="tel:0419845775"><Phone size={18} aria-hidden/>041 984 5775</a>
                    </div>
                    <MoreInformation/>
                </div>
            </div>
        </article>
    );
}
