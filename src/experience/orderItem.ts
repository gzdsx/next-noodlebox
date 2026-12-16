// 将选菜面板的临时选择转换成原购物车接口需要的商品行，保留规格名、选项名和加料价格。
import type {CartItem} from '@/types';
import type {makeCatalog} from './catalog';
export type PickDraft={id:number;qty:number;choices:number[];extras:boolean[];redeem:boolean};
export function toCartItem(p:ReturnType<typeof makeCatalog>['products'][number],draft:PickDraft):CartItem {
    // 检查商品编号、数量、限购、库存和兑换资格。过期草稿不能直接变成购物车商品。
    if(!p||p.id!==draft.id||!Number.isInteger(draft.qty)||draft.qty<1||draft.qty>Math.min(p.stock,p.limit||99,99))throw Error('Please check quantity and availability.');
    if(draft.choices.length!==p.options.length||draft.extras.length!==p.extras.length||draft.extras.some(v=>typeof v!=='boolean')||(draft.redeem&&!p.redeem))throw Error('Check your choices again.');
    // 每个规格组传一个所选项，按当前商品的索引重新取价格，不能信任旧草稿中的金额。
    const options=p.options.map((group,i)=>{
        const k=draft.choices[i],choice=group.options[k];
        if(!Number.isInteger(k)||!choice)throw Error('Please choose '+group.name+'.');
        return {name:group.name,value:choice.name,price:choice.price};
    });
    // 附加选项按勾选结果逐项保留，多选时不能只发送最后一项。
    const additional_options=p.extras.filter((_,i)=>draft.extras[i]).map(({name,price})=>({name,price}));
    // 先转欧分再累加以减少小数误差。积分购买的商品现金价为零，运费及其他费用由结账报价处理。
    const cents=[...options,...additional_options].reduce((n,v)=>n+Math.round(v.price*100),Math.round(p.price*100));
    return {product_id:p.id,product_type:'product',quantity:draft.qty,price:draft.redeem?0:cents/100,
        options,additional_options,purchase_via:draft.redeem?'point':'cash'};
}

