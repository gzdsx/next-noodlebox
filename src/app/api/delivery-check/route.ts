import {auth} from '@/auth';
import {handleDelivery, CheckError} from '@/lib/deliveryServer';

export const runtime = 'nodejs';
export async function POST(request:Request) {
    const respond = (body:unknown,status=200) => Response.json(body,{status,
        headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
    if (request.headers.get('sec-fetch-site') === 'cross-site' ||
        request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
        return respond({},403);
    }
    if (Number(request.headers.get('content-length'))>12000) return respond({},413);
    const session = await auth();
    if (!session?.user?.id || !(session as any).accessToken) return respond({},401);
    try {
        const text = await request.text();
        if (text.length>12000) return respond({},413);
        return respond(await handleDelivery(String(session.user.id),JSON.parse(text)));
    } catch (err) {
        return respond({message:'Unable to verify this address.'},err instanceof CheckError ? err.status : 502);
    }
}
