// 顾客端统一请求入口，负责查询参数编码、请求体格式与后端错误信息的传递。
interface FetchOptions extends RequestInit {
    data?: any;
    params?: Record<string, any>;
}

// 忽略空值，数组按原接口能识别的重复方括号参数编码。
function serializeParams(params: Record<string, any>) {
    const parts = [];
    for (const key in params) {
        const value = params[key];
        if (value == null) continue;

        if (Array.isArray(value)) {
            value.forEach(item => {
                parts.push(`${key}[]=${encodeURIComponent(item)}`);
            });
        } else {
            parts.push(`${key}=${encodeURIComponent(value)}`);
        }
    }
    return parts.join('&');
}

// 浏览器统一请求本站转发入口，由服务端处理会员认证。
export async function apiFetch(endpoint: string, {data, params, ...options}: FetchOptions = {}) {
    // 1. 处理 URL 参数
    let url = `/api/frontend${endpoint}`;
    if (params) {
        url += '?' + serializeParams(params);
    }

    const headers = new Headers(options.headers);
    headers.set('Content-Type', 'application/json');

    // --- 修改这里：支持所有带有 Body 的动词 ---
    const method = options.method?.toUpperCase() || 'GET';
    // 普通数据序列化为 JSON，文件表单由浏览器生成上传边界。
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && data !== undefined) {
        if (data instanceof FormData) {
            options.body = data;
            headers.delete('Content-Type'); // FormData 必须让 fetch 自动生成带 boundary 的 Header
        } else {
            options.body = JSON.stringify(data);
        }
    }

    try {
        const response = await fetch(url, {...options, headers});
        //console.log('response:', response.json());

        // 失败时同时保留 HTTP 状态码和后端字段错误，便于表单分别提示输入问题与服务故障。
        if (!response.ok) {
            const errorData = await response.json();
            //console.log('response:',errorData);
            throw {
                httpStatus: response.status,
                status: errorData.status,
                message: errorData.message || '请求失败',
                errors: errorData.errors, // Laravel 的表单验证错误通常放在这里
            };
        }

        return await response.json();
    } catch (error) {
        return Promise.reject(error);
    }
}

// 下面的快捷方法统一复用请求处理，并允许调用方传入取消信号等选项。
export function apiGet(endpoint: string, params?: Record<string, any>, options?: FetchOptions) {
    return apiFetch(endpoint, {...options, params, method: 'GET'});
}

export function apiPost(endpoint: string, data?: any, options?: FetchOptions) {
    return apiFetch(endpoint, {...options, data, method: 'POST'});
}

export function apiPut(endpoint: string, data?: any, options?: FetchOptions) {
    return apiFetch(endpoint, {...options, data, method: 'PUT'});
}

export function apiDelete(endpoint: string, data?: any, options?: FetchOptions) {
    return apiFetch(endpoint, {...options, data, method: 'DELETE'});
}
