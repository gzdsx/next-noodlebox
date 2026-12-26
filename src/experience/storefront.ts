// 服务端短暂复用公开菜单、分类和店铺配置。会员资料、订单和积分余额不能放进这份共享缓存。
import 'server-only';
import type {Category} from '@/types';
import {makeCatalog} from './catalog';

// Fixed public reads only. Never include request headers, cookies, member
// credentials or a user-supplied path. Each worker keeps at most four snapshots.
type Listing = '/products/grouped' | '/products/points-mall';
function publicRead<T>(path: Listing | '/webconfig' | '/categories?taxonomy=product',
                       ttl: number, project: (data: any) => T | null) {
    let value: T | null = null;
    let until = 0;
    let active: Promise<T | null> | undefined;
    // 请求只发到固定的公开接口，不携带顾客的登录凭据。先筛选需要的字段再暂存。
    async function read() {
        const response = await fetch(process.env.NEXT_PUBLIC_API_URL + path, {
            headers: {Accept:'application/json'}, cache:'no-store', credentials:'omit',
            signal:AbortSignal.timeout(12000),
        });
        if(!response.ok)return null;
        const result = project((await response.json())?.data);
        if(result!==null){
            value=result;
            until=Date.now()+ttl;
        }
        return result;
    }
    // 临近过期时有访问才提前更新，同时到达的请求共用一次查询。过期后即使失败也不返回旧价格。
    return () => {
        const remaining=until-Date.now();
        if(value!==null && remaining>0){
            // Popular routes may refresh ahead of expiry. Never serve expired
            // data, even when the network is down. No polling in idle tabs.
            if(remaining<ttl/3)active ??= read().catch(()=>null).finally(()=>{active=undefined});
            return Promise.resolve(value);
        }
        return active ??= read().catch(()=>null).finally(()=>{active=undefined});
    };
}

// Project before retaining. Only these website fields belong in the UI.
// 店铺配置最多复用三十秒，只返回页面需要的公开字段。弹窗图片和起止时间给 StoreNotice 用。
export const storeInfo = publicRead('/webconfig',30000,data=>{
    if(!data?.sitename)return null;
    const {sitename,keywords,description,logo,home_page_logo,home_page_banner_src,
        float_image,float_display_time_start,float_display_time_end}=data;
    return {sitename,keywords,description,logo,home_page_logo,home_page_banner_src,
        float_image,float_display_time_start,float_display_time_end};
});

function categories(list: Category[]): Category[] {
    return list.map(({id,name,slug,thumbnail,children})=>({
        id,name,slug,thumbnail,children:Array.isArray(children)?categories(children):[]
    }));
}
// 分类缓存十五秒，过滤的是原站指定编号。改动前先向店里确认分类配置。
export const storeCategories = publicRead('/categories?taxonomy=product',15000,data=>{
    if(!Array.isArray(data?.items)||!data.items.length)return null;
    return categories(data.items.filter((c:Category)=>c.id!==221 && c.id!==15));
});

// 普通菜单和积分商品分别缓存十秒。空结果不作为可用商品目录。
function listing(path: Listing) {
    return publicRead(path,10000,raw=>{
        if(!Array.isArray(raw))return null;
        const board=path==='/products/grouped'?makeCatalog(raw,[]):makeCatalog([],raw);
        return Object.keys(board.products).length ? board : null;
    });
}
const menu=listing('/products/grouped');
const rewards=listing('/products/points-mall');
// 需要时并行读取两个目录。同一编号优先取普通目录的数据，与 catalog.ts 的处理一致。
export async function readCatalog(withPoints: boolean) {
    const [regular,perks]=await Promise.all([menu(),withPoints ? rewards() : null]);
    const base=regular??makeCatalog([],[]);
    if(!perks)return base;
    // Same precedence as makeCatalog: ordinary items win if a SKU occurs twice.
    return {...base,points:perks.points,products:{...perks.products,...base.products}};
}
