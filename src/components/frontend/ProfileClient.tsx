// 会员资料页分开处理基本信息和密码修改。
'use client';

import React, {useState} from 'react';
import {Card, CardContent} from '@/components/ui/card';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Button} from '@/components/ui/button';
import {Avatar, AvatarImage, AvatarFallback} from '@/components/ui/avatar';
import {useTranslations} from '@/contexts/LocaleContext';
import {toast} from 'sonner';
import {User} from 'lucide-react';
import {apiPost} from '@/lib/frontendApi';

interface ProfileClientProps {
    session: any;
}

// 根据当前会话预填姓名和邮箱。
export default function ProfileClient({session}: ProfileClientProps) {
    const {t} = useTranslations('ecommerce');
    const [loading, setLoading] = useState(false);
    const [name, setName] = useState(session.user?.name || '');
    const [email, setEmail] = useState(session.user?.email || '');
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmNewPassword, setConfirmNewPassword] = useState('');

    // 保存基本资料时不同时修改登录密码。
    const handleProfileSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        try {
            setLoading(true);
            await apiPost(`/user/profile`, {name, email});
            toast.success(t('user.updateSuccess'));
        } catch {
            toast.error(t('user.updateFailed'));
        } finally {
            setLoading(false);
        }
    };

    // 修改密码通过原接口提交旧密码、新密码和确认值。
    const handlePasswordSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        // Password change logic
        try {
            setLoading(true);
            await apiPost(`/user/update-password`, {
                password: currentPassword,
                new_password: newPassword,
                new_password_confirmation: confirmNewPassword
            });
            toast.success(t('user.changePasswordSuccess'));
        } catch (e: any) {
            toast.error(e.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div>
            <h1 className="text-2xl font-bold mb-6">{t('user.profileSettings')}</h1>
            <Card className="nb-user-panel nb-user-profile">
                <CardContent className="p-0">
                    <div className="flex items-center gap-4 mb-8">
                        <Avatar className="h-16 w-16">
                            {session.user?.image ? (
                                <AvatarImage src={session.user.image} alt="avatar"/>
                            ) : null}
                            <AvatarFallback>
                                <User size={32}/>
                            </AvatarFallback>
                        </Avatar>
                        <div>
                            <h3 className="text-lg font-semibold">{session.user?.name || t('user.defaultName')}</h3>
                            <p className="text-sm text-stone-700 break-all">{session.user?.email}</p>
                        </div>
                    </div>
                    <form onSubmit={handleProfileSubmit} className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="name">{t('user.nickname')}</Label>
                            <Input
                                id="name" autoComplete="nickname"
                                className="h-11"
                                placeholder={t('user.nickname')}
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="email">Email</Label>
                            <Input
                                id="email" autoComplete="email"
                                className="h-11"
                                placeholder="Email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                            />
                        </div>
                        <Button type="submit" disabled={!name.length || !email.length || loading} size="lg">
                            {loading ? '...' : t('user.updateProfile')}
                        </Button>
                    </form>
                    <div className="border-t border-stone-300 pt-6 mt-6">
                        <h3 className="text-lg font-semibold mb-4">{t('user.changePassword')}</h3>
                        <form onSubmit={handlePasswordSubmit} className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="current_password">{t('user.currentPassword')}</Label>
                                <Input
                                    id="current_password" autoComplete="current-password"
                                    type="password"
                                    className="h-11"
                                    value={currentPassword}
                                    onChange={(e) => setCurrentPassword(e.target.value)}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="new_password">{t('user.newPassword')}</Label>
                                <Input
                                    id="new_password" autoComplete="new-password"
                                    type="password"
                                    className="h-11"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="confirm_new_password">{t('user.confirmNewPassword')}</Label>
                                <Input
                                    id="confirm_new_password" autoComplete="new-password"
                                    type="password"
                                    className="h-11"
                                    value={confirmNewPassword}
                                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                                />
                            </div>
                            <Button type="submit" disabled={loading} size="lg">{t('user.changePassword')}</Button>
                        </form>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
