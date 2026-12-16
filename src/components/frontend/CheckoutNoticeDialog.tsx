// 展示商家配置的下单提醒，保持后台公告与前台同步。
'use client';

import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';

export default function CheckoutNoticeDialog({message, onClose}: {message: string, onClose: () => void}) {
    // 要求顾客明确确认提醒，避免点到弹窗外侧就跳过。
    return (
        <Dialog defaultOpen onOpenChange={open => { if (!open) onClose(); }}>
            <DialogContent className="nb-order-dialog z-1000" onInteractOutside={event => event.preventDefault()}>
                <DialogHeader>
                    <DialogTitle>Notice</DialogTitle>
                    <DialogDescription>{message}</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button type="button" className="nb-order-cta" onClick={onClose}>Confirm</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
