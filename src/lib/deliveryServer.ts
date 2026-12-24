// Website only. Keep the customer's confirmed pair, never a provider response.
import {createHmac, timingSafeEqual, randomUUID} from 'node:crypto';
import {readFile,mkdir,writeFile,rename,appendFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {formatCode,validCode,fromLookup,reconcileUnit,savedAddress} from '../components/frontend/deliveryAddress';
import {googleMatch,normalizeAddress} from '../components/frontend/addressIdentity';

const root = () => process.env.NB_DELIVERY_DIR || '/var/lib/nb-delivery';
const clean = (x:unknown,max:number): x is string =>
    typeof x==='string' && x.length<=max && !/[\u0000-\u001f\u007f]/.test(x);
export class CheckError extends Error {
    constructor(public status:number) { super('Address check unavailable'); }
}
function digest(...parts:string[]) {
    const secret=process.env.AUTH_SECRET;
    if (!secret) throw new CheckError(503);
    return createHmac('sha256',secret).update(JSON.stringify(['delivery-v1',...parts])).digest('base64url');
}
function equal(a:string,b:string) {
    return typeof a==='string' && /^[\w-]{43}$/.test(a) && timingSafeEqual(Buffer.from(a),Buffer.from(b));
}
function metric(event:string) {
    const day=new Date().toISOString().slice(0,10);
    void appendFile(join(root(),day+'.events'),event+'\n',{mode:0o600}).catch(()=>{});
}
const requests=new Map<string,{until:number,count:number}>();
function limit(owner:string,external:boolean) {
    const key=digest('limit',owner,String(external)), now=Date.now();
    if (requests.size>2000) for (const [k,v] of requests) if (now>=v.until) requests.delete(k);
    const prev=requests.get(key);
    if (!prev || now>=prev.until) requests.set(key,{count:1,until:now+60000});
    else if (++prev.count>(external?18:180)) throw new CheckError(429);
}
type Meta={town:string;unit:boolean};
function sign(owner:string,address:string,code:string,info:Meta) {
    const data=Buffer.from(JSON.stringify(info)).toString('base64url');
    return data+'.'+digest('receipt',owner,address,code,data);
}
function row(owner:string,address:string,code:string,unit:boolean) {
    // Additional unit information supplied by a customer stays with that account.
    const key=digest('order',unit?owner:'',code,unit?address:normalizeAddress(address));
    return {key,file:join(root(),'confirmed',key.slice(0,2),key)};
}
async function remember(owner:string,address:string,code:string,info:Meta) {
    const {key,file}=row(owner,address,code,info.unit);
    await mkdir(dirname(file),{recursive:true,mode:0o700});
    const tmp=file+'.'+randomUUID();
    const signature=digest('saved',key,info.town,String(info.unit));
    await writeFile(tmp,JSON.stringify({...info,signature}),{mode:0o600,flag:'wx'});
    await rename(tmp,file);
    metric('order_confirmed');
}
async function known(owner:string,address:string,code:string) {
    if (!address || !normalizeAddress(address)) return;
    for (const unit of [false,true]) {
        const {key,file}=row(owner,address,code,unit);
        try {
            const item=JSON.parse(await readFile(file,'utf8'));
            if (item.unit!==unit || !clean(item.town,120) ||
                !equal(item.signature,digest('saved',key,item.town,String(unit)))) continue;
            const info={town:item.town,unit};
            const addedUnit=unit?address.split(', ')[0]:undefined;
            metric('local_hit');
            return {hit:true,town:info.town,addedUnit,proof:sign(owner,address,code,info)};
        } catch (e) {
            if ((e as NodeJS.ErrnoException).code!=='ENOENT') metric('index_read_error');
        }
    }
}

// Verify the submitted pair on the server. No receipt enters Laravel.
export function acceptDeliveryOrder(owner:string,body:unknown,proof:string): null|(()=>Promise<void>) {
    if (!owner || !clean(proof,1024)) return null;
    const order=body as {shipping_method?:string;shipping?:{address?:unknown;eircode?:unknown}};
    const address=order?.shipping?.address,code=order?.shipping?.eircode;
    if (order?.shipping_method!=='flat_rate'||!clean(address,650)||!address.trim()||
        !clean(code,10)||!validCode(code)||formatCode(code)!==code) return null;
    const chunks=proof.split('.');
    if (chunks.length!==2 || !equal(chunks[1],digest('receipt',owner,address,code,chunks[0]))) return null;
    const info:Meta=JSON.parse(Buffer.from(chunks[0],'base64url').toString('utf8'));
    return async () => {
        try { await remember(owner,address,code,info); }
        catch { console.warn('Delivery index unavailable after order creation'); }
    };
}

const pending=new Map<string,Promise<any>>();
async function once(key:string,work:()=>Promise<any>) {
    const existing=pending.get(key);
    if (existing) { metric('duplicate_in_flight'); return existing; }
    const promise=work().finally(()=>pending.delete(key));
    pending.set(key,promise);
    return promise;
}
async function requestJson(url:URL,timeout:number) {
    const r=await fetch(url.toString(),{headers:{Accept:'application/json'},cache:'no-store',
        redirect:'error',signal:AbortSignal.timeout(timeout)});
    if (!r.ok) throw new CheckError(502);
    return r.json();
}
async function google(code:string) {
    const key=process.env.NB_GEOCODING_KEY ||
        (await readFile(join(root(),'geocoding.key'),'utf8')).trim();
    if (!key) throw new CheckError(503);
    const url=new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.search=new URLSearchParams({address:code,components:'country:IE',language:'en',key}).toString();
    metric('google_call');
    return requestJson(url,4200);
}

async function lookup(owner:string,link:unknown,address:string,code:string) {
    if (!clean(link,8000)) throw new CheckError(400);
    let url:URL;
    try { url=new URL(link); } catch { throw new CheckError(400); }
    if (url.origin!=='https://api.autoaddress.com'||url.username||url.password||url.hash||
        !/^\/3\.0\/(?:autocomplete|drilldown|lookup)\/?$/i.test(url.pathname)||!url.search) throw new CheckError(400);
    limit(owner,true);
    const result=await once(digest('aa',owner,url.href),async()=>{
        metric(/\/lookup\/?$/i.test(url.pathname)?'aa_lookup_call':'aa_options_call');
        const res=await requestJson(url,7800);
        if (res?.type==='lookup' && res.address) metric('aa_lookup_returned');
        return res;
    });
    if (result?.type!=='lookup') {
        if (!Array.isArray(result?.options)) throw new CheckError(502);
        return {result};
    }
    const found=fromLookup(result.address);
    if (!found.eircode || (code && found.eircode!==code)) return {result};
    const selected=reconcileUnit(address,found);
    if (!clean(selected.address,650)||!clean(selected.town??'',120)) throw new CheckError(422);
    return {result,proof:sign(owner,selected.address,found.eircode,
        {town:selected.town||'',unit:!!selected.addedUnit})};
}

export async function handleDelivery(owner:string,body:unknown) {
    if (!owner) throw new CheckError(401);
    const {action,address,code:raw,link}=(body||{}) as Record<string,unknown>;
    if (!clean(address,650)||!clean(raw,18)) throw new CheckError(400);
    const code=formatCode(raw);
    if (action==='lookup') {
        if (code && !validCode(code)) throw new CheckError(400);
        return lookup(owner,link,address,code);
    }
    if ((action!=='local' && action!=='verify')||!validCode(code)) throw new CheckError(400);
    const parsed=savedAddress(address,code);
    if (parsed.savedCodes?.length || parsed.address!==address) throw new CheckError(422);
    limit(owner,false);
    const local=await known(owner,address,code);
    if (local) return local;
    if (action==='local') { metric('local_miss'); return {hit:false}; }
    // A code without a street requires an explicit full-address selection.
    if (!address.trim()) return {hit:false};
    limit(owner,true);
    let answer;
    try { answer=await once(digest('geo',code),()=>google(code)); }
    catch { metric('google_unavailable'); return {hit:false}; }
    const match=googleMatch(address,code,answer);
    if (!match) {
        metric(['OK','ZERO_RESULTS'].includes(answer?.status)?'google_incomplete':'google_unavailable');
        return {hit:false};
    }
    // Retain only a town actually present in the customer's own text.
    const words=address.split(/[\s,]+/);
    const area=normalizeAddress(match.town);
    const span=area.split(' ').length;
    const start=words.findIndex((_,i)=>normalizeAddress(words.slice(i,i+span).join(' '))===area);
    if (start<0) return {hit:false};
    const supplied=words.slice(start,start+span).join(' ');
    metric('google_match');
    return {hit:true,town:supplied,proof:sign(owner,address,code,{town:supplied,unit:false})};
}
