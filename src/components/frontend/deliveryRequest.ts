type RequestBody = {action: 'local' | 'verify'; address: string; code: string} |
    {action: 'lookup'; link: string; address: string; code: string};

export type CheckResult = {
    hit?: boolean;
    pending?: boolean;
    proof?: string;
    town?: string;
    addedUnit?: string;
    result?: any;
};

export async function deliveryRequest(body: RequestBody, signal: AbortSignal): Promise<CheckResult> {
    const response = await fetch('/api/delivery-check', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
        signal, headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)
    });
    if (!response.ok) throw new Error('Address verification unavailable');
    return await response.json();
}
