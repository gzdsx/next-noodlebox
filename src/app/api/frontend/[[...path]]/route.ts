// 浏览器与原业务接口之间的同站转发入口。沿用服务端登录会话并保留后端返回的状态码和错误详情。
import {NextRequest, NextResponse} from 'next/server';
import {headers as getHeaders} from "next/headers";
import {auth} from "@/auth";
import {acceptDeliveryOrder} from '@/lib/deliveryServer';
import {assessAddress} from '@/components/frontend/deliveryAddress';

// 定义真实的后端基础地址
// 转发目标取自部署环境，未配置时沿用正式站接口。
const BACKEND_URL = process.env.NEXT_PUBLIC_API_URL || 'https://www.noodlebox.ie/api';

// Load the current shop tariffs using this signed-in session. The browser
// supplies a requested ID, never the source of the fee schedule.
async function validDeliveryZone(headers: Headers, destination: {address: string; eircode: string}, requested: unknown, town: string, trustedLocal: boolean) {
    if ((typeof requested !== 'string' && typeof requested !== 'number') ||
        !/^[1-9]\d*$/.test(String(requested))) return false;
    const h = new Headers(headers);
    h.delete('content-type');
    h.set('Accept', 'application/json');
    const res = await fetch(BACKEND_URL + '/checkout/options', {
        headers:h, method:'GET', cache:'no-store', redirect:'error', signal:AbortSignal.timeout(6000),
    });
    if (!res.ok) return false;
    const payload = await res.json();
    if (!payload || payload.success === false ||
        (payload.status != null && !['ok','success','200','201'].includes(String(payload.status).toLowerCase())) ||
        (payload.code != null && ![0,200,201].includes(Number(payload.code)))) return false;
    const {address,eircode} = destination;
    const result = assessAddress({address,eircode,town,verified:{address,eircode},zoneChoice:String(requested)},
        payload.data?.shipping_zones,trustedLocal);
    return result.ready && result.address === address && result.code === eircode && String(result.zone?.id) === String(requested);
}

async function handleProxy(request: NextRequest, {params}: { params: { path?: string[] } }) {
    // 1. 拼接目标 URL
    // 将前端请求的 /api/foo/bar 转换为后端地址的 /foo/bar
    // 保留请求路径和查询串，分页、搜索等参数可直接传给原接口。
    const requestParams = await params;
    const path = requestParams.path?.join('/') || '';
    const queryString = request.nextUrl.search;
    const targetUrl = `${BACKEND_URL}/${path}${queryString}`;

    //console.log('tagetUrl', targetUrl);
    // 由服务端从当前会话取访问令牌，只在存在令牌时加入认证头。
    const session = await auth();
    const token = (session as any)?.accessToken;
    const headerStore = await getHeaders();
    const realIp = headerStore.get('x-forwarded-for')?.split(',')[0] || '';
    // 复制原始请求中必要的 Header
    const headers = new Headers();
    headers.set('X-Real-IP', realIp);
    headers.set('X-Forwarded-For', realIp);
    if (token) {
        headers.set('Authorization', `Bearer ${token}`);
    }

    // Ask Laravel for field errors instead of a redirect to an HTML page.
    // 注册接口请求 JSON 响应，便于把重复邮箱等字段错误交给表单显示。
    if (path === 'auth/register') headers.set('Accept', 'application/json');
    const contentType = request.headers.get('content-type');
    if (contentType) headers.set('content-type', contentType);

    // 2. 准备转发的 Request 选项
    // 保留原请求方法并禁止缓存，避免购物车和会员数据复用旧响应。
    const requestOptions: RequestInit = {
        method: request.method,
        // 强制不缓存，确保每次请求都到达后端
        cache: 'no-store',
        headers
    };

    // Only the website's delivery checkout carries a receipt. It is not
    // forwarded to Laravel, POS or native clients. Never retry a sent order.
    let confirmed: ReturnType<typeof acceptDeliveryOrder> = null;
    if (/^orders\/*$/.test(path) && request.method === 'POST') {
        const order = await request.clone().json().catch(() => null);
        if (!/^application\/json(?:\s*;|$)/i.test(contentType ?? '') ||
            !['flat_rate','local_pickup'].includes(order?.shipping_method)) {
            return NextResponse.json({status:'delivery_check',
                message:'Please confirm your checkout details. No order was sent.'}, {status:422});
        }
        if (order.shipping_method === 'flat_rate') {
            let town = '', trustedLocal = false;
            confirmed = acceptDeliveryOrder(String(session?.user?.id ?? ''), order,
                request.headers.get('x-nb-delivery') ?? '', (signedTown,local) => {town = signedTown; trustedLocal = local;});
            if (!token || !confirmed) return NextResponse.json({status:'delivery_check',
                message:'Please refresh and verify your Eircode. No order was sent.'}, {status:422});
            // Only the ID may choose between equal-price matches. Reject
            // alternate fee fields, an obsolete ID, or an unavailable tariff
            // before sending the single order request to the shop.
            const priced = [order,order.shipping].some(o => Object.keys(o).some(k =>
                /^(?:shipping_total|shipping_fee|delivery_fee|shipping_zone|fee)$/.test(k)));
            if (priced || order.shipping.shipping_zone_id != null ||
                !await validDeliveryZone(headers,order.shipping,order.shipping_zone_id,town,trustedLocal).catch(() => false)) {
                return NextResponse.json({status:'delivery_area',
                    message:'Please refresh checkout and confirm your delivery area and fee. No order was sent.'}, {status:422});
            }
        }
    }

    // 带请求体的方法按原字节流转发，保留表单上传和 JSON 的编码方式。
    if (!['GET', 'HEAD'].includes(request.method)) {
        // 获取原始 Body 字节流
        (requestOptions as any).body = await request.body;
        (requestOptions as any).duplex = 'half';
    }

    //console.log('requestOptions:', requestOptions);

    try {
        const backendResponse = await fetch(targetUrl, requestOptions);
        // 4. 将后端的响应（包括状态码、Header、Body）原样返回给前端
        // 请求库已处理压缩，移除旧长度与传输编码信息，防止浏览器再次解压。
        const responseHeaders = new Headers(backendResponse.headers);
        // 【关键步骤】移除导致解析错误的 Header
        // 因为 fetch 已经帮你解压了，所以必须删掉这两个字段
        responseHeaders.delete('content-length');
        responseHeaders.delete('content-encoding');
        responseHeaders.delete('transfer-encoding');

        // 按字节传回结果，保留原接口返回的成功或失败状态码。
        const arrayBuffer = await backendResponse.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        if (confirmed && backendResponse.ok) {
            // Index failure must never turn a valid order into a payment retry.
            try {
                const payload = JSON.parse(buffer.toString('utf8'));
                const id = Number(payload?.data?.order_id ?? payload?.data?.orderID);
                if (payload?.success !== false &&
                    (payload?.status == null || ['ok','success','200','201'].includes(String(payload.status).toLowerCase())) &&
                    (payload?.code == null || [0,200,201].includes(Number(payload.code))) &&
                    Number.isSafeInteger(id) && id > 0) await confirmed();
            } catch { console.warn('Order response not indexed'); }
        }
        return new NextResponse(buffer, {
            headers: responseHeaders,
            status: backendResponse.status,
            statusText: backendResponse.statusText
        });
    } catch (error) {
        console.error('Proxy Error:', error);
        return NextResponse.json({message: (error as Error).message}, {status: 502});
    }
}

// 明确导出每一个方法，确保类型匹配
export async function GET(request: NextRequest, context: any) {
    return handleProxy(request, context);
}

export async function POST(request: NextRequest, context: any) {
    return handleProxy(request, context);
}

export async function PUT(request: NextRequest, context: any) {
    return handleProxy(request, context);
}

export async function DELETE(request: NextRequest, context: any) {
    return handleProxy(request, context);
}

export async function PATCH(request: NextRequest, context: any) {
    return handleProxy(request, context);
}
