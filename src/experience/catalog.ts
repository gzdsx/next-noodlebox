// 把店铺接口的商品、规格、加料和积分信息整理成菜单与首屏共用的结构。上下架、价格和库存仍以接口为准。
import {alternates, covers, marks, photos} from './catalogMedia';

type Option = {name: string; price: number; selected: boolean};
type OptionGroup = {name: string; options: Option[]};
type Category = {id: number; name: string; slug: string; items: number[]};

const asArray = (input: unknown): any[] => Array.isArray(input) ? input : [];
const enabled = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true' || v === 'yes';

function integer(v: unknown, fallback = 0): number {
    if (typeof v !== 'number' && !(typeof v === 'string' && /^\d+$/.test(v))) return fallback;
    const value = Number(v);
    return Number.isSafeInteger(value) && value >= 0 ? value : fallback;
}

function amount(v: unknown): number | undefined {
    if (typeof v !== 'number' && !(typeof v === 'string' && /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(v))) return;
    const value = Number(v);
    if (Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER / 100) return value;
}

// 把接口文字整理为普通文本，渲染为 HTML 时由输出层继续转义。
function plain(v: unknown): string {
    if (typeof v !== 'string') return '';
    return v.replace(/<[^>]*>/g, ' ').replace(/[<>\u0000-\u001f\u007f]/g, ' ').trim();
}

function description(v: unknown) {
    return plain(v).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
        .replace(/&#0?39;|&rsquo;/g, "'").replace(/\s+([.,])/g, '$1').replace(/\s+/g, ' ').trim();
}

const slugOf = (v: unknown) => typeof v === 'string' && /^[a-zA-Z0-9_-]+$/.test(v) ? v : '';

// Keep untrusted URL syntax out of the picture markup. No outbound calls are made here.
// 只解析通过检查的图片地址。不要把未验证的原始字符串拼进图片标签。
function source(v: unknown): string {
    if (typeof v !== 'string' || !/^https:\/\/(?:www\.)?noodlebox\.ie\/storage\//i.test(v)) return '';
    if (/[\u0000-\u001f\u007f\\<>"'?#]/.test(v) || /%(?:00|2e|2f|5c)/i.test(v)) return '';
    try {
        const url = new URL(v);
        if (!url.pathname.startsWith('/storage/') || !/\.(?:avif|gif|jpe?g|png|webp)$/i.test(url.pathname)) return '';
        return url.href;
    } catch { return ''; }
}

// 后台主图路径和本地清单仍一致才用优化图。后台换图后，旧缩略图不能遮住新图。
function picture(remote: string, known?: [string, string]): string {
    if (!remote) return '';
    return known && known[0] === new URL(remote).pathname ? known[1] : remote;
}

// 选项价格为空代表免加价，负数可能是减价。无法识别的金额要拒绝，避免把错误当成免费。
function optionList(raw: unknown): Option[] | null {
    if (raw != null && !Array.isArray(raw)) return null;
    const result: Option[] = [];
    for (const opt of asArray(raw)) {
        const name = plain(opt?.title);
        // Empty option amounts in the original menu mean no surcharge. Negative discounts are valid.
        const price = opt?.price == null || opt.price === '' ? 0 : amount(opt.price);
        if (!name || price == null) return null;
        result.push({name, price, selected: enabled(opt.selected)});
    }
    return result;
}

function product(p: any) {
    const id = integer(p?.id);
    const title = plain(p?.title).replace(/^['‘]/, '').trim();
    const slug = slugOf(p?.slug);
    const price = amount(p?.price ?? p?.regular_price);
    const limit = integer(p?.purchase_limit ?? 0, -1);
    if (!id || !title || !slug || price == null || price < 0 || limit < 0) return null;

    // 兼容现用和旧版的规格字段，保留原始组别和顺序供提交时核对。
    const rawGroups = p.options?.length ? p.options : p.variation_list ?? p.options;
    if (rawGroups != null && !Array.isArray(rawGroups)) return null;
    const options: OptionGroup[] = [];
    for (const group of asArray(rawGroups)) {
        const choices = optionList(group?.options);
        if (!choices) return null;
        if (!choices.length) continue;
        const name = plain(group.name);
        if (!name) return null;
        options.push({name, options: choices});
    }
    // 额外加料是独立多选，不能合进每组只能选一项的规格数据。
    const extras = optionList(p.additional_options);
    if (!extras) return null;

    // 新旧菜单的元数据结构不同。辣度和过敏原沿用后台标记，不能从菜名推断。
    const meta = p.meta_data && typeof p.meta_data === 'object' ? p.meta_data : {};
    const lookup = (key: string) => asArray(p.metas).find(m => m?.key === key)?.value ?? meta[key];
    const badges = asArray(lookup('badges')).map(source).filter(Boolean)
        .map(url => marks[new URL(url).pathname] || url);
    const spicy = lookup('spicy');
    const main = source(p.thumbnail) || source(p.image);
    const image = picture(main, covers[id]) || '/nb/assets/noodlebox-round.png';
    const more: string[] = [];
    for (const entry of asArray(p.images)) {
        const remote = source(entry?.src);
        if (remote && remote !== main) more.push(picture(remote, alternates[id + '-' + integer(entry.id)]));
    }

    // 商品赠送积分和允许使用积分兑换是两件事，分别读取 points 与 point_price。
    return {
        id, title, cn: plain(p.title_cn), slug, price, desc: description(p.description || p.content),
        image, more, credits: integer(p.points), redeem: enabled(p.allow_point_purchase) ? integer(p.point_price) : 0,
        hot: ['slightly', 'medium', 'super'].includes(spicy) ? String(spicy) : '',
        badges, options, extras, limit, stock: integer(p.stock),
        tag: p.icon === 'hot' || p.icon === 'new' ? p.icon as string : null,
    };
}

// 普通目录先建立商品表，积分目录复用相同商品编号。修改合并顺序时也要检查 storefront.ts。
export function makeCatalog(menu: any[], points: any[]) {
    const products: Record<number, NonNullable<ReturnType<typeof product>>> = {};
    function groups(raw: unknown): Category[] {
        const result: Category[] = [];
        for (const group of asArray(raw)) {
            const id = integer(group?.id);
            const name = plain(group?.name);
            const slug = slugOf(group?.slug);
            if (!id || !name || !slug) continue;
            const items: number[] = [];
            for (const row of asArray(group.products)) {
                const key = integer(row?.id);
                if (!key) continue;
                if (!products[key]) {
                    const value = product(row);
                    if (!value) continue;
                    products[key] = value;
                }
                items.push(key);
            }
            result.push({id, name, slug, items});
        }
        return result;
    }
    return {menu: groups(menu), points: groups(points), products, photos: [...photos], gallery: [], slides: []};
}
