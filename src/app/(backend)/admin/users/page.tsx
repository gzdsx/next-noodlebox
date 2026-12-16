'use client';

import React, {useEffect, useState} from 'react';
import {
    Table,
    Card,
    Button,
    Space,
    Tag,
    Input,
    Select,
    Avatar,
    Pagination,
    App,
    Popconfirm, Modal, Form
} from 'antd';
import {
    DeleteOutlined,
    DollarCircleOutlined,
    EditOutlined, FileOutlined,
    PlusOutlined,
    SearchOutlined,
    UserOutlined,
} from '@ant-design/icons';
import type {ColumnsType} from 'antd/es/table';
import {apiGet, apiDelete, apiPost, apiPut} from '@/lib/backendApi';
import {useTranslations} from '@/contexts/BackendLocaleContext';
import Link from "next/link";
import UserRoleSelect from "./UserRoleSelect";
import UserStatusSelect from "./UserStatusSelect";
import {useRouter} from "next/navigation";

const {Search} = Input;

interface RoleType {
    id: number;
    name: string;
    slug: string;
}

interface UserType {
    id: number;
    name: string;
    email: string;
    role: RoleType;
    status: string;
    avatar: string;
    created_at: string;
    phone_number: string;
    iddcode: string;
    points: number;
}

export default function UsersManagement() {
    const router = useRouter();
    const [total, setTotal] = useState<number>(0);
    const [users, setUsers] = useState<UserType[]>([]);
    const [loading, setLoading] = useState<boolean>(false);
    const [offset, setOffset] = useState<number>(0);
    const [searchText, setSearchText] = useState('');
    const [filterRole, setFilterRole] = useState<string>('all');
    const [filterStatus, setFilterStatus] = useState<string>('all');
    const [selectedItems, setSelectedItems] = useState<React.Key[]>([]);
    const [batchAction, setBatchAction] = useState<string>('');
    const [pointsModalIsOpen, setPointsModalIsOpen] = useState(false);
    const [editUserId, setEditUserId] = useState<number>(0);

    const [form] = Form.useForm();
    const {message} = App.useApp();
    const {t: tc} = useTranslations('common');
    const {t} = useTranslations('users');

    const handleAdd = () => {
        router.push('/admin/users/create');
    }

    const handleDelete = async (id: number) => {
        try {
            await apiDelete(`/users/${id}`);
            message.success(t('deleteSuccess'));
            fetchUsers();
        } catch (reason: unknown) {
            if (reason instanceof Error) {
                message.error(reason.message || t('deleteError'));
            }
        }
    };

    const handleBatchAction = () => {
        if (!batchAction || selectedItems.length === 0) return;

        if (batchAction === 'delete') {
            setLoading(true);
            apiDelete('/users/batch', {ids: selectedItems as number[]}).then(() => {
                message.success(t('deleteSuccess'));
                setSelectedItems([]);
                fetchUsers();
            }).catch(reason => {
                message.error(reason.message);
            }).finally(() => {
                setLoading(false);
            });
        } else {
            setLoading(true);
            let status = 'active';
            if (batchAction === 'ban') {
                status = 'banned';
            }
            if (batchAction === 'dormant') {
                status = 'dormant';
            }
            if (batchAction === 'pending') {
                status = 'pending';
            }
            apiPut('/users/batch', {ids: selectedItems as number[], data: {status}}).then(() => {
                message.success(t('updateSuccess'));
                setSelectedItems([]);
                fetchUsers();
            }).catch(reason => {
                message.error(reason.message);
            }).finally(() => {
                setLoading(false);
            });
        }
    };

    const handleEditPoints = (values: any) => {
        apiPost(`/users/${editUserId}/points`, values).then(() => {
            setPointsModalIsOpen(false);
            message.success(t('editPointsSuccess'));
            fetchUsers();
        }).catch(reason => {
            message.error(reason.message || t('editPointsError'));
        }).finally(() => {

        });
    }

    const columns: ColumnsType<UserType> = [
        {
            title: t('userInfo'),
            key: 'userInfo',
            render: (_, record) => (
                <Space size={'small'}>
                    <Avatar icon={<UserOutlined/>} size={50} src={record.avatar}/>
                    <div>
                        <div style={{fontWeight: 500}}>{record.name}</div>
                        <Space style={{marginTop: 4}}>
                            <Link href={`/admin/users/${record.id}/edit`}>
                                <Button
                                    variant="link"
                                    color={'primary'}
                                    size="small"
                                    icon={<EditOutlined/>}
                                    className="px-0!"
                                >
                                    {tc('edit')}
                                </Button>
                            </Link>
                            <Popconfirm
                                title={t('deleteConfirm')}
                                onConfirm={() => handleDelete(record.id)}
                                okText={t('confirm')}
                                cancelText={t('cancel')}
                            >
                                <Button
                                    variant={"link"}
                                    color={'danger'}
                                    size={"small"}
                                    icon={<DeleteOutlined/>}
                                    className={'px-0!'}
                                >{tc('delete')}</Button>
                            </Popconfirm>
                            <Link href={`/admin/points-records?user=${record.id}`} target={'_blank'}>
                                <Button
                                    variant="link"
                                    color={'primary'}
                                    size="small"
                                    icon={<DollarCircleOutlined/>}
                                    className="px-0!"
                                >
                                    {t('pointsDetail')}
                                </Button>
                            </Link>
                            <Button
                                variant="link"
                                color={'primary'}
                                size="small"
                                icon={<EditOutlined/>}
                                className="px-0!"
                                onClick={() => {
                                    setEditUserId(record.id);
                                    setPointsModalIsOpen(true);
                                }}
                            >
                                {t('editPoints')}
                            </Button>
                            <Link href={`/admin/orders?user=${record.id}`} target={'_blank'}>
                                <Button
                                    variant="link"
                                    color={'primary'}
                                    size="small"
                                    icon={<FileOutlined/>}
                                    className="px-0!"
                                >
                                    {'Orders'}
                                </Button>
                            </Link>
                        </Space>
                    </div>
                </Space>
            ),
        },
        {
            title: t('phone'),
            dataIndex: 'phone',
            key: 'phone',
            width: 200,
            render: (phone: string, record) => <span>{(record.iddcode || '') + (record.phone_number || '-')}</span>,
        },
        {
            title: t('email'),
            dataIndex: 'email',
            key: 'email',
            width: 200,
        },
        {
            title: t('role'),
            key: 'role',
            width: 120,
            render: (_, record) => <span>{record.role?.name}</span>,
        },
        {
            title: t('points'),
            key: 'points',
            dataIndex: 'points',
            width: 100
        },
        {
            title: t('status'),
            dataIndex: 'status',
            key: 'status',
            width: 100,
            render: (status: string) => {
                const color = status === 'active' ? 'success' : 'default';
                return <Tag color={color}>{t(status)}</Tag>
            },
        },
        {
            title: t('createdAt'),
            dataIndex: 'created_at',
            key: 'created_at',
            width: 140,
            align: 'end'
        },
    ];

    const fetchUsers = () => {
        setLoading(true);
        apiGet('/users', {
            q: searchText,
            role: filterRole,
            status: filterStatus,
            offset,
            limit: 20,
        }).then((response) => {
            const {total, items} = response.data;
            setUsers([...items]);
            setTotal(total);
        }).catch(() => {
            message.error(t('fetchError'));
        }).finally(() => setLoading(false));
    };

    const onSearch = ()=>{
        if (offset !== 0){
            setOffset(0);
        }else {
            fetchUsers();
        }
    }

    useEffect(() => {
        fetchUsers();
    }, [offset, filterRole, filterStatus]);

    return (
        <div>
            <h2 style={{marginBottom: 24, fontSize: 24, fontWeight: 'bold'}}>{t('userManagement')}</h2>

            <Card>
                <div style={{marginBottom: 16, display: 'flex', gap: 16, flexWrap: 'wrap'}}>
                    <Search
                        placeholder={t('searchPlaceholder')}
                        allowClear
                        style={{width: 250}}
                        onChange={(e) => setSearchText(e.target.value)}
                        onSearch={onSearch}
                        prefix={<SearchOutlined/>}
                    />
                    <UserRoleSelect
                        value={filterRole}
                        style={{width: 120}}
                        extraOptions={[{label: t('allRoles'), value: 'all'}]}
                        onChange={value => {
                            setOffset(0);
                            setFilterRole(value);
                        }}
                    />
                    <UserStatusSelect
                        value={filterStatus}
                        style={{width: 120}}
                        extraOptions={[{value: 'all', label: t('allStatus')}]}
                        onChange={value => {
                            setOffset(0);
                            setFilterStatus(value);
                        }}
                    />
                    <Button type="primary" icon={<PlusOutlined/>} onClick={handleAdd}>
                        {t('addUser')}
                    </Button>
                </div>

                <Table
                    rowSelection={{
                        type: 'checkbox',
                        selectedRowKeys: selectedItems,
                        onChange: (selectedRowKeys, selectedRows) => {
                            setSelectedItems([...selectedRowKeys]);
                        },
                    }}
                    columns={columns}
                    dataSource={users}
                    loading={loading}
                    pagination={false}
                    rowKey={record => record.id}
                />

                <div className="flex justify-between items-center mt-4">
                    <div className="grow flex flex-row gap-x-4">
                        <Select
                            className="w-40"
                            defaultValue=""
                            placeholder={t('batchAction')}
                            onChange={(value) => setBatchAction(value)}
                            options={[
                                {label: t('batchAction'), value: ''},
                                {label: t('batchBan'), value: 'ban'},
                                {label: t('batchUnban'), value: 'unban'},
                                {label: t('batchActivate'), value: 'activate'},
                                {label: t('batchDelete'), value: 'delete'},
                            ]}
                        />
                        <Button type="primary" disabled={selectedItems.length === 0 || batchAction === ''}
                                onClick={handleBatchAction}>{t('apply')}</Button>
                    </div>
                    <Pagination
                        total={total}
                        pageSize={20}
                        showSizeChanger={false}
                        showTotal={(total) => `${t('total')} ${total} ${t('records')}`}
                        onChange={(page, pageSize) => {
                            setOffset((page - 1) * pageSize);
                        }}
                    />
                </div>
            </Card>
            {
                pointsModalIsOpen && (
                    <Modal
                        title={t('editPoints')}
                        open={true}
                        onCancel={() => setPointsModalIsOpen(false)}
                        onOk={() => form.submit()}
                    >
                        <Form form={form} onFinish={handleEditPoints}>
                            <Form.Item label={'Action'} name="action" initialValue={'add'}>
                                <Select options={[
                                    {label: 'Add', value: 'add'},
                                    {label: 'Subtract', value: 'subtract'},
                                ]}/>
                            </Form.Item>
                            <Form.Item label={'Points'} name="amount" initialValue={100}>
                                <Input/>
                            </Form.Item>
                        </Form>
                    </Modal>
                )
            }
        </div>
    );
}
