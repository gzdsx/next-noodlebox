// 连接 Next.js 页面与独立菜单。React 管理会员、积分、路由和购物车，菜单模块只通过 bridge 使用这些能力。
'use client';
import {useEffect, useRef, useState, useTransition, type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {canWarm,whenReady} from './warmNavigation';
import {flushSync} from 'react-dom';
import {useSession} from 'next-auth/react';
import {useCart} from '@/contexts/CartContext';
import {useLottery} from '@/contexts/LotteryContext';
import {useMemberPoints, refreshPoints} from '@/contexts/PointsContext';
import {apiGet} from '@/lib/frontendApi';
import type {makeCatalog} from './catalog';
import {toCartItem, type PickDraft} from './orderItem';

type Catalog = ReturnType<typeof makeCatalog>;
type Board = {destroy:()=>void; refresh:()=>void};
type Bridge = {screen?:(heading:string|null)=>void; navigate:(path:string)=>void; prepare:(path:string)=>void; signedIn:()=>boolean; balance:()=>number; quantity:()=>number; lottery:()=>void;privacy:()=>void;add:(draft:PickDraft,note:string)=>Promise<boolean>};
type MenuModule = {mount:(root:ShadowRoot,db:Catalog,bridge:Bridge)=>Board};

export default function MenuClient({db,children,venue,initialHeading}:{db:Catalog;children:ReactNode;venue:ReactNode;initialHeading:string|null}) {
    const host=useRef<HTMLDivElement>(null);
    const router=useRouter();
    const [opening,transition]=useTransition();
    const instance=useRef<Board|null>(null);
    const [mounted,setMounted]=useState(false);
    const [heading,setHeading]=useState(initialHeading);
    const cart=useCart(), session=useSession(), lottery=useLottery();
    const {summary} = useMemberPoints();
    const points = summary?.points;
    // 回调从最新引用读取登录态和余额，会员数据改变时无需重建整页，否则会丢掉当前分类和滚动位置。
    const latest=useRef({cart,session,lottery,points});
    useEffect(()=>{
        latest.current={cart,session,lottery,points};
        instance.current?.refresh();
    },[cart,session,lottery,points]);
    useEffect(()=>{
        const el=host.current!;
        // 菜单样式和事件限定在这个独立 DOM 内，避免点菜样式干扰会员页和结账页。
        const root=el.shadowRoot||el.attachShadow({mode:'open'});
        let disposed=false;
        // The live menu keeps these references. Never change server props or
        // store catalogue, session or balance data across visits.
        let current={...db,products:{...db.products}};
        let pending:Catalog|undefined;
        let engine:MenuModule;
        let checkedAt=Date.now();
        let lookup:Promise<void>|undefined;
        let watch:MutationObserver|undefined;
        let abort:AbortController|undefined;
        let warming:AbortController|undefined;
        let stopWarm:(()=>void)|undefined;
        const prepared=new Set<string>();
        // 省流量、弱网或隐藏标签页跳过商城预热，顾客仍能正常点击进入商城。
        function warmRewards() {
            if(!venue || disposed || document.hidden || !canWarm() || current.points.length || warming || lookup)return;
            const request=warming=new AbortController();
            const timer=window.setTimeout(()=>request.abort(),8000);
            Promise.all([
                apiGet('/products/points-mall',undefined,{cache:'no-store',signal:request.signal,priority:'low'}),
                import('./catalog')
            ]).then(([response,module])=>{
                if(disposed || request.signal.aborted || lookup || pending || !Array.isArray(response.data))return;
                const rewards=module.makeCatalog([],response.data);
                if(!rewards.points.some(group=>group.items.length))return;
                for(const p of Object.values(rewards.products))current.products[p.id]??=p;
                current.points=rewards.points;
            }).catch(()=>{ /* The ordinary Points Mall route remains available. */ })
              .finally(()=>{window.clearTimeout(timer);warming=undefined;});
        }
        // 商品选项窗口打开时先留住更新。等关闭后再切换目录，防止正在选择的配菜被替换。
        function applyChanges() {
            if(!pending || disposed)return;
            const sheet=root.querySelector('#layer');
            if(sheet && !sheet.hasAttribute('hidden')) {
                watch?.disconnect();
                watch=new MutationObserver(applyChanges);
                watch.observe(sheet,{attributes:true,attributeFilter:['hidden']});
                return;
            }
            watch?.disconnect();
            current=pending;
            pending=undefined;
            instance.current?.destroy();
            instance.current=engine.mount(root,current,bridge);
        }
        // Per visit, not a polling loop. Always paint the loaded menu first.
        // 访问时距上次核对满一分钟才发起新检查。校验期间沿用当前画面，后台没有变化就不重绘。
        function checkMenu() {
            if(disposed || lookup || Date.now()-checkedAt<60000)return;
            checkedAt=Date.now();
            const includeRewards=current.points.length>0;
            const request=abort=new AbortController();
            const timer=window.setTimeout(()=>request.abort(),8000);
            lookup=Promise.all([
                apiGet('/products/grouped',undefined,{cache:'no-store',signal:request.signal}),
                import('./catalog'),
                includeRewards ? apiGet('/products/points-mall',undefined,{cache:'no-store',signal:request.signal}) : null,
            ]).then(([response,module,rewards])=>{
                if(disposed || !Array.isArray(response.data))return;
                if(includeRewards&&!Array.isArray(rewards?.data))return;
                const next=module.makeCatalog(response.data,rewards?.data??[]);
                if(!next.menu.length || JSON.stringify(current)===JSON.stringify(next))return;
                pending=next;
                applyChanges();
            }).catch(()=>{ /* Keep the loaded menu when offline. */ })
              .finally(()=>{window.clearTimeout(timer);lookup=undefined;});
        }
        // 样式就绪后再让交互层接替服务端画面，避免顾客先看到无样式的控件。
        const css=document.createElement('link');
        const ready=new Promise<void>((ok,fail)=>{css.onload=()=>ok();css.onerror=()=>fail(new Error('Menu stylesheet unavailable'))});
        css.rel='stylesheet';css.href='/nb/menu.css?pick=20261216';root.append(css);
        function prepare(path:string,intent:boolean) {
            if(disposed || !canWarm(intent))return;
            if(path==='/points-mall'||path==='/search'){warmRewards();return;}
            if(process.env.NODE_ENV!=='production' || prepared.has(path) || prepared.size>=5)return;
            prepared.add(path);
            router.prefetch(path);
        }
        // 慢手机等到顾客真的触摸图标才预载那一页，普通滚动和略过图标不会同时触发多项请求。
        function onPress(event:Event) {
            if(!(event.target instanceof Element) || latest.current.session.status==='loading')return;
            const action=event.target.closest<HTMLElement>('[data-do]')?.dataset.do;
            const signed=bridge.signedIn();
            if(action==='mine'||action==='orders')prepare(signed?'/user/orders':'/auth/login',true);
            if(action==='cart')prepare(signed?'/cart':'/auth/login?redirect=%2Fcart',true);
        }
        root.addEventListener('pointerdown',onPress,{passive:true});
        const bridge:Bridge = {
            screen:venue ? next=>{setHeading(next);checkMenu();} : undefined,
            navigate:path=>transition(()=>router.push(path)),
            prepare:path=>prepare(path,false),
            signedIn:()=>latest.current.session.status==='authenticated',
            balance:()=>Number(latest.current.points ?? NaN),
            quantity:()=>latest.current.cart.totalItems,
            lottery:()=>latest.current.lottery.open(),
            privacy:()=>window.dispatchEvent(new Event('nb:privacy')),
            async add(draft,note) {
                if(lookup)await lookup;
                if(disposed)return false;
                // 加购前比较待更新的商品。若价格、选项或库存已变，要求重新打开核对，不能照旧草稿提交。
                const p=current.products[draft.id];
                if(pending && JSON.stringify(pending.products[draft.id])!==JSON.stringify(p)) {
                    throw new Error('This item has changed. Close it and check the new options before adding.');
                }
                const item=toCartItem(p,draft);
                const message=String(note||'').trim().slice(0,300);
                if(latest.current.session.status==='loading') throw new Error('Checking your account. Please try again.');
                // 未登录时仅在当前浏览器标签页保存限时草稿和订单备注。登录回来仍需顾客确认加购。
                if(!bridge.signedIn()) {
                    try {
                        sessionStorage.setItem('nb.pick',JSON.stringify({...draft,expires:Date.now()+900000,shape:JSON.stringify([p.options,p.extras,p.redeem,p.price])}));
                        sessionStorage.setItem('nb.orderNote',message);
                    } catch { /* Login remains available with storage disabled. */ }
                    const redirect='/product/'+p.slug+'?resume=1';
                    window.location.assign('/auth/login?redirect='+encodeURIComponent(redirect));
                    return false;
                }
                // 购物车确认写入后才清草稿。积分兑换另通知余额组件立即刷新。
                const added=await latest.current.cart.addItem(item);
                if(!added) throw new Error('Unable to confirm this item. Please check your cart before retrying.');
                if(item.purchase_via==='point') refreshPoints();
                try{sessionStorage.removeItem('nb.pick');sessionStorage.setItem('nb.orderNote',message)}catch{}
                return true;
            }
        };
        // 菜单脚本是独立的静态文件。修改交互逻辑时要核对部署后的资源版本和缓存。
        const moduleURL='/nb/menu.mjs?address=20261216c';
        Promise.all([import(/* webpackIgnore: true */ moduleURL) as Promise<MenuModule>,ready]).then(([module])=>{
            if(disposed)return;
            engine=module;
            instance.current=engine.mount(root,current,bridge);
            // Drop the server view in the same frame the interactive board mounts.
            flushSync(()=>setMounted(true));
            stopWarm=whenReady([
                ()=>{
                    if(latest.current.session.status!=='loading')bridge.prepare(bridge.signedIn()?'/user/orders':'/auth/login');
                },
                warmRewards
            ]);
        }).catch(()=>{if(!disposed){setMounted(false);console.warn('The interactive menu could not load.')}})
        // 切走页面时撤销延迟任务、请求和监听，避免在手机上反复切换时重复挂载。
        return ()=>{disposed=true;stopWarm?.();root.removeEventListener('pointerdown',onPress);warming?.abort();abort?.abort();watch?.disconnect();instance.current?.destroy();instance.current=null;css.remove()};
    },[db,venue,router]);
    return <>{!mounted&&children}{opening && <div role="status" aria-label="Opening page" className="nb-route-progress"/>}<div ref={host} className="nb-stage">{heading===null && venue}</div>
        {heading!==null && <h1 className="sr-only">{heading}</h1>}</>;
}

