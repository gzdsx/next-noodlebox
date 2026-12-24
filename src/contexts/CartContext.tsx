// 统一管理购物车读取和商品变更，避免跨账号和过期响应污染当前购物车。
'use client';

import React, {createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode} from 'react';
import {CartItem, Product} from "@/types";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import {ProductInfoClient} from "@/components/frontend/ProductInfoClient";
import {loadCarts, addCartItem, removeCartItem, updateCartQuantity} from "@/actions/cart";
import {useTranslations} from "@/contexts/LocaleContext";
import {useSession} from "next-auth/react";
import {usePathname} from 'next/navigation';
import {toast} from "sonner";
import {addedNote, changedNote, clearNotes} from "@/components/frontend/itemNotes";


interface CartContextType {
    items: CartItem[];
    cartReady: boolean;
    addItem: (item: CartItem, itemNote?:string) => Promise<boolean>;
    removeItem: (id: number) => Promise<void>;
    updateQuantity: (id: number, quantity: number) => Promise<void>;
    clearCart: () => Promise<void>;
    reloadCart: () => Promise<void>;
    totalItems: number;
    totalPrice: number;
    productModal: {
        open: (product: Product) => void;
        close: () => void;
    }
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const CART_STORAGE_KEY = 'cart_items';

export function CartProvider({children}: { children: ReactNode }) {
    const session = useSession();
    const onAccessPage = usePathname()?.startsWith('/auth/');
    const {t} = useTranslations('ecommerce');
    const [items, setItems] = useState<CartItem[]>([]);
    const owner = session.data?.user?.id;
    const [loadedFor, setLoadedFor] = useState<typeof owner | null>(null);
    const request = useRef(0);
    // 记录最近一次确认的购物车，用于识别整车逐行删除的最后一项。
    const confirmedRows = useRef<CartItem[]>([]);
    const activeOwner = useRef(owner);
    useEffect(() => {activeOwner.current = owner;}, [owner]);
    const cartReady = session.status === 'unauthenticated' ||
        (session.status === 'authenticated' && loadedFor === owner);
    const [currentProduct, setCurrentProduct] = useState<Product | null>(null);
    const [isProductModalOpen, setIsProductModalOpen] = useState(false);

    const openProductModal = (product: Product) => {
        setCurrentProduct({...product});
        setIsProductModalOpen(true);
    }

    const closeProductModal = () => {
        setIsProductModalOpen(false);
        setCurrentProduct(null);
    }

    // 为读取请求记录所属账户和递增序号。
    const fetchItems = useCallback(async () => {
        const run = ++request.current;
        if (session.status === 'authenticated') {
            try {
                const next = await loadCarts();
                // 只接受当前账户的最新响应。
                if (request.current === run) {
                    confirmedRows.current = [...next];
                    setItems(confirmedRows.current);
                }
            } catch {
                if (request.current === run) toast.error('We couldn’t refresh your cart.');
            } finally {
                if (request.current === run) setLoadedFor(owner);
            }
        } else if (session.status === 'unauthenticated') {
            confirmedRows.current = [];
            setItems([]);
            setLoadedFor(null);
        }
    }, [session.status, owner]);

    // Don't start an authenticated server action on the login route while
    // leaving it. The destination loads the cart once with the new session.
    // 在登录相关页面避免不必要的购物车查询。
    useEffect(() => {
        if (!onAccessPage) void fetchItems();
        return () => { ++request.current; };
    }, [fetchItems, onAccessPage]);

    // Sync to localStorage on change
    // 购物车变化时同步本地存储。
    useEffect(() => {
        try { localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items)); } catch { /* Keep the native session cart available. */ }
    }, [items]);

    // 加入商品前检查登录情况，需要认证时引导登录。
    const addItem = async (newItem: CartItem, itemNote = '') => {
        if (session.status === 'authenticated') {
            try {
                const result = await addCartItem({
                    product_id: newItem.product_id,
                    product_type: newItem.product_type,
                    price: newItem.price,
                    quantity: newItem.quantity,
                    purchase_via: newItem.purchase_via,
                    options: newItem.options,
                    additional_options: newItem.additional_options,
                });
                if(result == null) return false;
                // 此处保留原服务端返回的购物车行号。备注不进入商品计价或积分接口。
                const id = Number(result);
                const previous = cartReady ? items.find(row => Number(row.id) === id) : undefined;
                if (activeOwner.current !== owner) return true;
                await fetchItems();
                if (activeOwner.current !== owner) return true;
                const current = confirmedRows.current.find(row => Number(row.id) === id);
                // 部分系统会合并同菜同规格。回读后的数量减去本批，才是此前不该继承新备注的份数。
                const verified = current && Number(current.product_id) === Number(newItem.product_id)
                    && Number(current.quantity) >= Number(newItem.quantity);
                const prior = verified ? {...current,quantity:Number(current.quantity)-Number(newItem.quantity)} : previous;
                addedNote(String(owner ?? ''),id,prior,newItem,itemNote);
                if (itemNote && (!owner || !verified)) {
                    toast.warning('Item added. Please check the item note in your cart.');
                }
                toast.success(t('product.addToCart') + ' ✓');
                return true;
            } catch (e: any) {
                toast.error(e.message);
            }
        } else {
            window.location.href = '/auth/login?redirect=' + window.location.origin + window.location.pathname;
        }
        return false;
    }

    // 确认移除成功后再同步购物车。
    const removeItem = useCallback(async (id: number) => {
        const result = await removeCartItem(id);
        if (result == null) {
            toast.error('We couldn’t confirm the removal. Refresh your cart before trying again.');
            return;
        }
        if (activeOwner.current !== owner) return;
        const wasPresent = confirmedRows.current.some(item => Number(item.id) === id);
        confirmedRows.current = confirmedRows.current.filter(item => Number(item.id) !== id);
        setItems(prevItems => prevItems.filter(item => Number(item.id) !== id));
        if (wasPresent && !confirmedRows.current.length) clearNotes(String(owner ?? ''));
        else changedNote(String(owner ?? ''),id,0);
    }, [owner]);

    // 更新数量前先核对输入值。
    const updateQuantity = useCallback(async (id: number, quantity: number) => {
        const result = await updateCartQuantity(id, quantity);
        const confirmed = Number(result?.quantity);
        if (Number(result?.id) !== id || !Number.isSafeInteger(confirmed) || confirmed < 1) {
            toast.error('We couldn’t confirm the new quantity. Refresh your cart before trying again.');
            return;
        }
        if (activeOwner.current !== owner) return;
        const resize = (item:CartItem) => Number(item.id) === id ? {...item, quantity: confirmed} : item;
        confirmedRows.current = confirmedRows.current.map(resize);
        setItems(prevItems => prevItems.map(resize));
        if (changedNote(String(owner ?? ''),id,confirmed)) {
            toast.warning('Quantity changed. Check the notes for each portion.');
        }
    }, [owner]);

    // 结账成功清空本地购物车时使旧请求失效，防止已买商品重新出现。
    const clearCart = useCallback(async () => {
        ++request.current;
        confirmedRows.current = [];
        setItems([]);
    }, []);

    const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
    const totalPrice = items.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0);

    return (
        <CartContext.Provider value={{
            items: cartReady ? items : [],
            cartReady,
            addItem,
            removeItem,
            updateQuantity,
            clearCart,
            reloadCart: fetchItems,
            totalItems: cartReady ? totalItems : 0,
            totalPrice: cartReady ? totalPrice : 0,
            productModal: {
                open: openProductModal,
                close: closeProductModal
            }
        }}>
            {children}
            {
                (() => {
                    if (isProductModalOpen && currentProduct) {
                        return (
                            <Dialog open={true} modal={true} onOpenChange={closeProductModal}>
                                <DialogTrigger>Open</DialogTrigger>
                                <DialogContent className={'w-[96vw] min-w-[90vw] md:min-w-300 border-[#444]'}>
                                    <DialogHeader>
                                        <DialogTitle>Add Order</DialogTitle>
                                    </DialogHeader>
                                    <div className={'overflow-hidden'}>
                                        <ProductInfoClient
                                            product={currentProduct}
                                            scrollViewStyle={{
                                                maxHeight: '50vh',
                                                overflowY: 'auto',
                                                overflowX: 'hidden',
                                            }}
                                        />
                                    </div>
                                </DialogContent>
                            </Dialog>
                        )
                    }
                    return null;
                })()
            }
        </CartContext.Provider>
    );
}

export function useCart() {
    const context = useContext(CartContext);
    if (!context) {
        throw new Error('useCart must be used within a CartProvider');
    }
    return context;
}

export function useProductModal() {
    const context = useCart();
    return context.productModal;
}
