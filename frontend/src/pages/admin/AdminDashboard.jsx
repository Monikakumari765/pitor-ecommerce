import { useEffect, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Activity,
  Archive,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  CircleDollarSign,
  ClipboardList,
  Download,
  LayoutDashboard,
  PackageCheck,
  PackagePlus,
  Plus,
  Search,
  ShoppingCart,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import {
  apiBase,
  createProduct as requestCreateProduct,
  createAdminStreamTicket,
  fetchAdminAnalytics,
  fetchAuditLogs,
  restockProduct as requestRestock,
  updateOrderStatus as requestOrderStatus,
} from '../../services/api';
import InvoiceDownloadButton from '../../components/InvoiceDownloadButton';
import ProductImage from '../../components/ProductImage';
import AdminCoupons from './AdminCoupons';

const ORDER_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'PAID',
  'PACKED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
];
const ORDER_FILTERS = ['ALL', ...ORDER_STATUSES];
const EMPTY_PRODUCT_FORM = {
  sku: '',
  name: '',
  category: '',
  price: '',
  image_url: '',
  initial_stock: '',
};

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const formatCurrency = (amount) => currency.format(Number(amount || 0));
const formatCompactCurrency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
}).format;
const weekday = new Intl.DateTimeFormat('en-IN', { weekday: 'short', timeZone: 'UTC' });
const calendarDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
const formatCSVValue = (value) => {
  const text = String(value ?? '');
  const safeText = /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
};

function ReasonBadge({ reason }) {
  const displayReason = {
    ORDER_CREATED: 'ORDER_DEDUCT',
    RESTOCK: 'ADMIN_RESTOCK',
  }[reason] ?? reason;
  const styles = {
    ORDER_DEDUCT: 'bg-red-50 text-red-700',
    ADMIN_RESTOCK: 'bg-green-50 text-green-700',
    RESERVATION_EXPIRED: 'bg-blue-50 text-blue-700',
    CUSTOMER_CANCELLED: 'bg-purple-50 text-purple-700',
    INITIAL_STOCK: 'bg-teal-50 text-teal-700',
    STOCK_RESERVED: 'bg-amber-50 text-amber-700',
    PAYMENT_CONFIRMED: 'bg-indigo-50 text-indigo-700',
    PAYMENT_FAILED_ROLLBACK: 'bg-orange-50 text-orange-700',
  };
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${styles[displayReason] ?? 'bg-gray-100 text-gray-700'}`}>
      {displayReason}
    </span>
  );
}

function StatusBadge({ status }) {
  const styles = {
    'In Stock': 'bg-green-50 text-green-700',
    'Low Stock': 'bg-amber-50 text-amber-700',
    'Out of Stock': 'bg-red-50 text-red-700',
    PAID: 'bg-green-50 text-green-700',
    PENDING: 'bg-amber-50 text-amber-700',
    CONFIRMED: 'bg-blue-50 text-blue-700',
    PACKED: 'bg-blue-50 text-blue-700',
    SHIPPED: 'bg-indigo-50 text-indigo-700',
    DELIVERED: 'bg-emerald-50 text-emerald-700',
    CANCELLED: 'bg-red-50 text-red-700',
  };

  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status] ?? 'bg-gray-100 text-gray-700'}`}>
      {status}
    </span>
  );
}

function CategorySalesTooltip({ active, payload }) {
  const category = payload?.[0]?.payload;
  if (!active || !category) return null;
  return (
    <div className="rounded-lg border border-warm bg-white px-3 py-2 text-sm text-gray-700 shadow-md">
      <p className="font-semibold text-ink">{category.category}</p>
      <p>{category.units_sold.toLocaleString('en-IN')} units sold</p>
      <p>{formatCurrency(category.revenue)} revenue</p>
    </div>
  );
}

function DashboardAnalytics({ orders }) {
  const [analytics, setAnalytics] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchAdminAnalytics(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setAnalytics(result);
          setError('');
        }
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) {
          setError(requestError.response?.data?.error || 'Could not load sales analytics.');
        }
      });
    return () => controller.abort();
  }, [orders, attempt]);

  return (
    <section aria-label="Sales analytics" className="mb-8">
      {error && (
        <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              setError('');
              setAttempt((value) => value + 1);
            }}
          >
            Retry
          </button>
        </p>
      )}
      {!analytics && !error && (
        <p role="status" className="rounded-xl border border-warm bg-white p-5 text-sm text-gray-600">
          Loading sales analytics…
        </p>
      )}
      {analytics && (
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-2">
          <section aria-labelledby="daily-revenue-heading" className="min-w-0 rounded-xl border border-warm bg-white p-4 sm:p-5">
            <h2 id="daily-revenue-heading" className="font-serif font-bold text-ink">7-Day Revenue</h2>
            <p className="mt-1 text-sm text-gray-500">Paid order totals by order date</p>
            <div className="mt-5 h-64">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <AreaChart data={analytics.daily_revenue} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} accessibilityLayer>
                  <defs>
                    <linearGradient id="revenue-fill" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="var(--brand-forest)" stopOpacity={0.32} />
                      <stop offset="100%" stopColor="var(--brand-forest)" stopOpacity={0.03} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--border-warm)" strokeDasharray="4 4" />
                  <XAxis dataKey="date" tickFormatter={(date) => weekday.format(new Date(date))} tickLine={false} axisLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                  <YAxis width={62} tickFormatter={formatCompactCurrency} tickLine={false} axisLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: 'var(--surface-paper)', borderColor: 'var(--border-warm)', color: 'var(--text-ink)' }}
                    itemStyle={{ color: 'var(--text-ink)' }}
                    labelFormatter={(date) => calendarDate.format(new Date(date))}
                    formatter={(value) => [formatCurrency(value), 'Revenue']}
                  />
                  <Area type="monotone" dataKey="revenue" stroke="var(--brand-forest)" strokeWidth={2} fill="url(#revenue-fill)" isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>
          <section aria-labelledby="category-sales-heading" className="min-w-0 rounded-xl border border-warm bg-white p-4 sm:p-5">
            <h2 id="category-sales-heading" className="font-serif font-bold text-ink">Sales by Category</h2>
            <p className="mt-1 text-sm text-gray-500">Units sold across all paid orders</p>
            {analytics.category_sales.length === 0 ? (
              <p className="flex h-64 items-center text-sm text-gray-500">Category sales will appear after the first paid order.</p>
            ) : (
              <div className="mt-5" style={{ height: Math.max(256, analytics.category_sales.length * 32 + 40) }}>
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart data={analytics.category_sales} layout="vertical" margin={{ top: 4, right: 12, left: 0, bottom: 0 }} accessibilityLayer>
                    <CartesianGrid horizontal={false} stroke="var(--border-warm)" strokeDasharray="4 4" />
                    <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--text-muted)', fontSize: 12 }} />
                    <YAxis
                      type="category"
                      dataKey="category"
                      width={110}
                      tickFormatter={(name) => (name.length > 16 ? `${name.slice(0, 15)}…` : name)}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                    />
                    <Tooltip content={<CategorySalesTooltip />} cursor={{ fill: 'var(--surface-parchment)' }} />
                    <Bar dataKey="units_sold" name="Units sold" fill="var(--accent-gold)" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}

export default function AdminDashboard({
  products = [],
  orders = [],
  refreshData,
}) {
  const [activeSection, setActiveSection] = useState('Dashboard');
  const [actionError, setActionError] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [lowStockAlert, setLowStockAlert] = useState(null);
  const [orderStatusFilter, setOrderStatusFilter] = useState('ALL');
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState('');
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [productForm, setProductForm] = useState(EMPTY_PRODUCT_FORM);
  const [isProductSubmitting, setIsProductSubmitting] = useState(false);
  const imageURL = productForm.image_url.trim();
  const previewURL = /^https?:\/\//i.test(imageURL) && URL.canParse(imageURL) ? imageURL : '';

  useEffect(() => {
    let eventSource;
    let alertTimeout;
    let retryTimeout;
    let isDisposed = false;

    const scheduleReconnect = () => {
      if (isDisposed) return;
      window.clearTimeout(retryTimeout);
      retryTimeout = window.setTimeout(() => void connect(), 2000);
    };

    const connect = async () => {
      try {
        const ticket = await createAdminStreamTicket();
        if (isDisposed) return;
        const source = new EventSource(
          `${apiBase}/admin/stream?ticket=${encodeURIComponent(ticket)}`,
        );
        eventSource = source;
        source.onopen = () => {
          window.clearTimeout(retryTimeout);
          setIsLiveConnected(true);
        };
        source.onerror = () => {
          setIsLiveConnected(false);
          source.close();
          scheduleReconnect();
        };
        source.onmessage = (message) => {
          let event;
          try {
            event = JSON.parse(message.data);
          } catch (error) {
            console.error('Received an invalid live admin event:', error);
            return;
          }

          void refreshData();
          if (event.type === 'LOW_STOCK_ALERT') {
            setLowStockAlert(event);
            window.clearTimeout(alertTimeout);
            alertTimeout = window.setTimeout(() => setLowStockAlert(null), 7000);
          }
        };
      } catch (error) {
        if (!isDisposed) {
          setIsLiveConnected(false);
          console.error('Unable to connect the admin live feed:', error);
          if (error.response?.status !== 401 && error.response?.status !== 403) {
            scheduleReconnect();
          }
        }
      }
    };
    void connect();

    return () => {
      isDisposed = true;
      eventSource?.close();
      window.clearTimeout(alertTimeout);
      window.clearTimeout(retryTimeout);
    };
  }, [refreshData]);

  useEffect(() => {
    if (activeSection !== 'Audit Logs') return undefined;
    let isCurrent = true;
    fetchAuditLogs()
      .then((logs) => {
        if (isCurrent) setAuditLogs(logs);
      })
      .catch((error) => {
        if (isCurrent) {
          setAuditError(error.response?.data?.error || 'Could not load inventory audit logs.');
        }
      })
      .finally(() => {
        if (isCurrent) setAuditLoading(false);
      });
    return () => {
      isCurrent = false;
    };
  }, [activeSection]);

  const inventory = products.map((product) => {
    const reservedStock = product.reserved_stock ?? 0;
    const availableStock = product.available_stock ?? 0;
    const status =
      availableStock === 0
        ? 'Out of Stock'
        : availableStock <= 5
          ? 'Low Stock'
          : 'In Stock';
    return { ...product, availableStock, reservedStock, status };
  });
  const lowStockCount = inventory.filter((product) => product.availableStock <= 5).length;
  const totalRevenue = orders
    .filter((order) => order.payment_method === 'cod' ? order.status === 'DELIVERED' : !['PENDING', 'CANCELLED'].includes(order.status))
    .reduce((sum, order) => sum + Number(order.total_amount ?? order.total ?? 0), 0);
  const activeCustomers = new Map(
    orders.map((order) => [
      order.customer_email || order.email || order.customer_name || order.customer,
      {
        name: order.customer_name || order.customer,
        email: order.customer_email || order.email,
        orders: 0,
        spent: 0,
      },
    ]),
  );
  orders.forEach((order) => {
    const customer = activeCustomers.get(
      order.customer_email || order.email || order.customer_name || order.customer,
    );
    if (customer) {
      customer.orders += 1;
      if (order.payment_method === 'cod' ? order.status === 'DELIVERED' : !['PENDING', 'CANCELLED'].includes(order.status)) {
        customer.spent += Number(order.total_amount ?? order.total ?? 0);
      }
    }
  });

  const metrics = [
    { title: 'Total Revenue', value: formatCurrency(totalRevenue), trend: '+12.8%', icon: CircleDollarSign, positive: true },
    { title: 'Total Orders', value: orders.length.toLocaleString(), trend: '+8.2%', icon: ShoppingCart, positive: true },
    { title: 'Low Stock Alerts', value: lowStockCount.toLocaleString(), trend: '-2.1%', icon: Boxes, positive: true, trendDirection: 'down' },
    { title: 'Active Customers', value: activeCustomers.size.toLocaleString(), trend: '+5.4%', icon: Users, positive: true },
  ];

  const navItems = [
    { label: 'Dashboard', icon: LayoutDashboard },
    { label: 'Inventory', icon: Archive },
    { label: 'Audit Logs', icon: Activity },
    { label: 'Orders', icon: ClipboardList },
    { label: 'Coupons', icon: Ticket },
  ];
  const showDashboard = activeSection === 'Dashboard';
  const showInventory = activeSection === 'Inventory';
  const showOrders = activeSection === 'Orders';
  const filteredOrders = orders.filter(
    (order) => orderStatusFilter === 'ALL' || order.status === orderStatusFilter,
  );
  const searchTerm = auditSearch.trim().toLowerCase();
  const filteredAuditLogs = auditLogs.filter((log) => (
    `${log.id} ${log.name} ${log.sku} ${log.reason}`
      .toLowerCase()
      .includes(searchTerm)
  ));

  const handleSectionChange = (section) => {
    setActiveSection(section);
    if (section === 'Audit Logs') {
      setAuditLoading(true);
      setAuditError('');
    }
  };

  const handleRestock = async (productId, amount) => {
    setActionError('');
    setIsUpdating(true);
    try {
      await requestRestock(productId, amount);
      await refreshData();
    } catch (error) {
      console.error('Unable to restock product:', error);
      setActionError('Restocking failed. Please try again.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleOrderStatusChange = async (orderId, status) => {
    setActionError('');
    setIsUpdating(true);
    try {
      await requestOrderStatus(orderId, status);
      await refreshData();
    } catch (error) {
      console.error('Unable to update order status:', error);
      setActionError('Order status update failed. Check that the selected transition is allowed.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleProductFormChange = (event) => {
    const { name, value } = event.target;
    setProductForm((current) => ({ ...current, [name]: value }));
  };

  const handleCreateProduct = async (event) => {
    event.preventDefault();
    setActionError('');
    setIsProductSubmitting(true);
    try {
      await requestCreateProduct({
        ...productForm,
        sku: productForm.sku.trim(),
        name: productForm.name.trim(),
        category: productForm.category.trim(),
        image_url: productForm.image_url.trim(),
        price: Number(productForm.price),
        initial_stock: Number(productForm.initial_stock),
      });
      setIsProductModalOpen(false);
      setProductForm(EMPTY_PRODUCT_FORM);
      if (!await refreshData()) {
        setActionError('Product created, but the latest inventory could not be refreshed.');
      }
    } catch (error) {
      setActionError(error.response?.data?.error || 'Product creation failed. Please try again.');
    } finally {
      setIsProductSubmitting(false);
    }
  };

  const handleExportCSV = () => {
    const columns = ['order_id', 'customer_name', 'customer_email', 'status', 'total_amount', 'created_at', 'items'];
    const csvRows = [
      columns.map(formatCSVValue).join(','),
      ...filteredOrders.map((order) => [
        order.id,
        order.customer_name,
        order.customer_email,
        order.status,
        Number(order.total_amount ?? order.total ?? 0).toFixed(2),
        order.created_at,
        (order.items ?? []).map((item) => `${item.product_name} x ${item.quantity}`).join('; '),
      ].map(formatCSVValue).join(',')),
    ];
    const blob = new Blob([csvRows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const downloadLink = document.createElement('a');
    downloadLink.href = url;
    downloadLink.download = 'pitor-orders-report.csv';
    document.body.appendChild(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-50 lg:flex">
      <aside className="min-w-0 border-b border-warm bg-white p-4 lg:min-h-[calc(100vh-4rem)] lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r lg:p-5">
        <div className="mb-5 flex items-center gap-2 px-2 text-ink">
          <div className="rounded-lg bg-forest p-2 text-white"><Activity className="h-5 w-5" /></div>
          <div>
            <p className="font-bold leading-tight">PITOR</p>
            <p className="text-xs text-gray-500">Store operations</p>
          </div>
        </div>
        <nav aria-label="Admin sections" className="flex gap-2 overflow-x-auto overscroll-x-contain lg:block lg:space-y-1">
          {navItems.map(({ label, icon: Icon }) => (
            <button
              key={label}
              type="button"
              onClick={() => handleSectionChange(label)}
              className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition lg:w-full ${
                activeSection === label
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-ink'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>
      </aside>

      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-gray-500">Store management</p>
            <h1 className="font-serif mt-1 text-2xl font-bold text-ink sm:text-3xl">{activeSection}</h1>
          </div>
          <span
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${
              isLiveConnected ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-600'
            }`}
            role="status"
          >
            <span className={`h-2 w-2 rounded-full ${isLiveConnected ? 'bg-green-500' : 'bg-gray-400'}`} />
            {isLiveConnected ? 'Live Connected' : 'Connecting…'}
          </span>
        </div>
        {lowStockAlert && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
          >
            Low stock alert: product #{lowStockAlert.product_id} has {lowStockAlert.available_stock} available.
          </div>
        )}
        {actionError && (
          <div role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {actionError}
          </div>
        )}

        {showDashboard && (
        <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map(({ title, value, trend, icon: Icon, positive, trendDirection }) => (
            <article key={title} className="rounded-xl border border-warm bg-white p-5">
              <div className="flex items-start justify-between">
                <div className="rounded-lg bg-blue-50 p-2.5 text-forest"><Icon className="h-5 w-5" /></div>
                {positive
                  ? trendDirection === 'down'
                    ? <ArrowDownRight className="h-4 w-4 text-green-600" />
                    : <ArrowUpRight className="h-4 w-4 text-green-600" />
                  : <ArrowDownRight className="h-4 w-4 text-amber-600" />}
              </div>
              <p className="mt-4 text-sm text-gray-500">{title}</p>
              <p className="mt-1 text-2xl font-bold text-ink">{value}</p>
              <p className={`mt-2 text-xs font-medium ${positive ? 'text-green-600' : 'text-amber-600'}`}>{trend} vs last month</p>
            </article>
          ))}
        </section>
        )}

        {showDashboard && <DashboardAnalytics orders={orders} />}

        {showDashboard && (
          <div className="mb-8 grid grid-cols-1 gap-6 xl:grid-cols-2">
            <section className="min-w-0 rounded-xl border border-warm bg-white">
              <div className="border-b border-gray-100 px-5 py-4">
                <h2 className="font-serif font-bold text-ink">Low-Stock Warnings</h2>
                <p className="mt-1 text-sm text-gray-500">Products with 5 or fewer available units.</p>
              </div>
              {inventory.filter((product) => product.availableStock <= 5).length === 0 ? (
                <p className="px-5 py-6 text-sm text-gray-500">No low-stock warnings.</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {inventory.filter((product) => product.availableStock <= 5).map((product) => (
                    <li key={product.id} className="flex items-center justify-between gap-4 px-5 py-3">
                      <span className="min-w-0 font-medium text-ink [overflow-wrap:anywhere]">{product.name}</span>
                      <span className="shrink-0 text-sm font-semibold text-amber-700">{product.availableStock} available</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="min-w-0 rounded-xl border border-warm bg-white">
              <div className="border-b border-gray-100 px-5 py-4">
                <h2 className="font-serif font-bold text-ink">Recent Orders</h2>
                <p className="mt-1 text-sm text-gray-500">Latest customer activity.</p>
              </div>
              {orders.length === 0 ? (
                <p className="px-5 py-6 text-sm text-gray-500">No orders have been placed yet.</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {orders.slice(0, 5).map((order) => (
                    <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]">
                        <p className="font-semibold text-ink">Order #{order.id}</p>
                        <p className="text-xs text-gray-500">{order.customer_name || order.customer_email} · {new Date(order.created_at).toLocaleDateString()}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <StatusBadge status={order.status} />
                        <span className="text-sm font-semibold text-ink">{formatCurrency(order.total_amount)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {showInventory && (
          <section className="mb-8 overflow-hidden rounded-xl border border-warm bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
              <div>
                <h2 className="font-serif font-bold text-ink">Inventory Management</h2>
                <p className="mt-1 text-sm text-gray-500">Monitor availability and restock products.</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-gray-500">{products.length} products</span>
                <button
                  type="button"
                  onClick={() => setIsProductModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-forest px-3 py-2 text-sm font-semibold text-white hover:bg-forest-hover"
                >
                  <Plus className="h-4 w-4" />
                  Add New Product
                </button>
              </div>
            </div>
            <div role="region" tabIndex={0} aria-label="Inventory table" className="max-w-full overflow-x-auto overscroll-x-contain">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Product</th>
                    <th className="px-5 py-3 font-semibold">SKU</th>
                    <th className="px-5 py-3 font-semibold">Category</th>
                    <th className="px-5 py-3 font-semibold">Price</th>
                    <th className="px-5 py-3 font-semibold">Available Stock</th>
                    <th className="px-5 py-3 font-semibold">Reserved Stock</th>
                    <th className="px-5 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {inventory.map((product) => (
                    <tr key={product.id} className="text-gray-700">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          {product.image_url ? (
                            <img src={product.image_url} alt="" className="h-10 w-10 rounded-lg bg-gray-50 object-cover" />
                          ) : (
                            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-50 text-xl">
                              <PackagePlus className="h-5 w-5 text-gray-400" />
                            </span>
                          )}
                          <span className="font-semibold text-ink">{product.name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-4 font-mono text-xs">{product.sku}</td>
                      <td className="px-5 py-4">{product.category}</td>
                      <td className="px-5 py-4">{formatCurrency(product.price)}</td>
                      <td className="px-5 py-4 font-semibold">{product.availableStock}</td>
                      <td className="px-5 py-4">{product.reservedStock}</td>
                      <td className="px-5 py-4"><StatusBadge status={product.status} /></td>
                      <td className="px-5 py-4">
                        <button
                          type="button"
                          onClick={() => handleRestock(product.id, 10)}
                          disabled={isUpdating}
                          className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                        >
                          <PackagePlus className="h-3.5 w-3.5" />
                          + Restock
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {showOrders && (
          <section className="mb-8 overflow-hidden rounded-xl border border-warm bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
              <div>
                <h2 className="font-serif font-bold text-ink">Orders</h2>
                <p className="mt-1 text-sm text-gray-500">Review and manage payment and fulfillment status.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor="order-status-filter">Filter orders by status</label>
                <select
                  id="order-status-filter"
                  value={orderStatusFilter}
                  onChange={(event) => setOrderStatusFilter(event.target.value)}
                  className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700"
                >
                  {ORDER_FILTERS.map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                >
                  <Download className="h-4 w-4" />
                  Export CSV
                </button>
                <PackageCheck className="ml-1 h-5 w-5 text-gray-400" />
              </div>
            </div>
            {filteredOrders.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-gray-500">
                {orders.length === 0 ? 'No orders have been placed yet.' : 'No orders match this status.'}
              </p>
            ) : (
              <div role="region" tabIndex={0} aria-label="Orders table" className="max-w-full overflow-x-auto overscroll-x-contain">
                <table className="w-full min-w-[960px] text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Order ID</th>
                      <th className="px-5 py-3 font-semibold">Customer</th>
                      <th className="px-5 py-3 font-semibold">Items</th>
                      <th className="px-5 py-3 font-semibold">Total Amount</th>
                      <th className="px-5 py-3 font-semibold">Status</th>
                      <th className="px-5 py-3 font-semibold">Order Status</th>
                      <th className="px-5 py-3 font-semibold">Invoice</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredOrders.map((order) => (
                      <tr key={order.id} className="text-gray-700">
                        <td className="px-5 py-4 font-mono text-xs font-semibold text-ink">{order.id}</td>
                        <td className="px-5 py-4">
                          <p className="font-medium text-ink">{order.customer_name || order.customer}</p>
                          <p className="text-xs text-gray-500">{order.customer_email || order.email}</p>
                        </td>
                        <td className="px-5 py-4">{(order.items ?? []).reduce((sum, item) => sum + item.quantity, 0)}</td>
                        <td className="px-5 py-4 font-semibold text-ink">{formatCurrency(order.total_amount ?? order.total)}</td>
                        <td className="px-5 py-4"><StatusBadge status={order.status} /></td>
                        <td className="px-5 py-4">
                          <select
                            value={order.status}
                            onChange={(event) => handleOrderStatusChange(order.id, event.target.value)}
                            disabled={isUpdating}
                            className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-xs font-semibold text-gray-700 outline-none focus:border-blue-500"
                            aria-label={`Update status for order ${order.id}`}
                          >
                            {ORDER_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
                          </select>
                        </td>
                        <td className="px-5 py-4"><InvoiceDownloadButton orderID={order.id} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {activeSection === 'Coupons' && <AdminCoupons />}

        {activeSection === 'Audit Logs' && (
          <section className="overflow-hidden rounded-xl border border-warm bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
              <div>
                <h2 className="font-serif font-bold text-ink">Inventory Audit Ledger</h2>
                <p className="mt-1 text-sm text-gray-500">Latest 100 inventory changes.</p>
              </div>
              <label className="relative block">
                <span className="sr-only">Search audit logs</span>
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-gray-400" />
                <input
                  type="search"
                  value={auditSearch}
                  onChange={(event) => setAuditSearch(event.target.value)}
                  placeholder="Search product, SKU, reason…"
                  className="rounded-lg border border-gray-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500"
                />
              </label>
            </div>
            {auditError ? (
              <p role="alert" className="px-5 py-8 text-sm text-red-700">{auditError}</p>
            ) : auditLoading ? (
              <p className="px-5 py-8 text-sm text-gray-500">Loading audit logs…</p>
            ) : filteredAuditLogs.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-gray-500">
                {auditLogs.length === 0 ? 'No inventory audit entries yet.' : 'No audit entries match your search.'}
              </p>
            ) : (
              <div role="region" tabIndex={0} aria-label="Inventory audit table" className="max-w-full overflow-x-auto overscroll-x-contain">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Log ID</th>
                      <th className="px-5 py-3 font-semibold">Timestamp</th>
                      <th className="px-5 py-3 font-semibold">Product</th>
                      <th className="px-5 py-3 font-semibold">Stock Delta</th>
                      <th className="px-5 py-3 font-semibold">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredAuditLogs.map((log) => (
                      <tr key={log.id} className="text-gray-700">
                        <td className="px-5 py-4 font-mono text-xs">#{log.id}</td>
                        <td className="px-5 py-4 text-xs text-gray-600">{new Date(log.created_at).toLocaleString()}</td>
                        <td className="px-5 py-4">
                          <p className="font-semibold text-ink">{log.name}</p>
                          <p className="font-mono text-xs text-gray-500">{log.sku}</p>
                        </td>
                        <td className={`px-5 py-4 font-bold ${log.change_amount > 0 ? 'text-green-700' : 'text-red-700'}`}>
                          {log.change_amount > 0 ? '+' : ''}{log.change_amount}
                        </td>
                        <td className="px-5 py-4"><ReasonBadge reason={log.reason} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {isProductModalOpen && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !isProductSubmitting) {
                setIsProductModalOpen(false);
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-product-title"
              className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
            >
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h2 id="create-product-title" className="font-serif text-xl font-bold text-ink">Add New Product</h2>
                  <p className="mt-1 text-sm text-gray-500">Create the product and initialize its stock ledger.</p>
                </div>
                <button
                  type="button"
                  aria-label="Close dialog"
                  disabled={isProductSubmitting}
                  onClick={() => setIsProductModalOpen(false)}
                  className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <form onSubmit={handleCreateProduct} className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium text-gray-700">
                  SKU
                  <input required maxLength={100} name="sku" value={productForm.sku} onChange={handleProductFormChange} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5" />
                </label>
                <label className="text-sm font-medium text-gray-700">
                  Product name
                  <input required maxLength={200} name="name" value={productForm.name} onChange={handleProductFormChange} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5" />
                </label>
                <label className="text-sm font-medium text-gray-700">
                  Category
                  <input required maxLength={100} name="category" value={productForm.category} onChange={handleProductFormChange} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5" />
                </label>
                <label className="text-sm font-medium text-gray-700">
                  Price
                  <input required type="number" min="0" step="0.01" name="price" value={productForm.price} onChange={handleProductFormChange} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5" />
                </label>
                <div className="flex items-start gap-4 sm:col-span-2">
                  <label className="min-w-0 flex-1 text-sm font-medium text-gray-700">
                    Image URL
                    <input type="url" name="image_url" value={productForm.image_url} onChange={handleProductFormChange} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5" />
                  </label>
                  <figure className="w-24 shrink-0 sm:w-36">
                    <figcaption className="mb-1 text-sm font-medium text-gray-700">Image preview</figcaption>
                    <ProductImage
                      key={previewURL}
                      src={previewURL}
                      alt="Product photo preview"
                      className="aspect-[4/3] w-full rounded-lg border border-warm"
                    />
                  </figure>
                </div>
                <label className="text-sm font-medium text-gray-700">
                  Initial stock
                  <input required type="number" min="1" step="1" name="initial_stock" value={productForm.initial_stock} onChange={handleProductFormChange} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2.5" />
                </label>
                <div className="flex flex-wrap justify-end gap-3 border-t border-gray-100 pt-4 sm:col-span-2">
                  <button
                    type="button"
                    disabled={isProductSubmitting}
                    onClick={() => setIsProductModalOpen(false)}
                    className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isProductSubmitting}
                    className="rounded-lg bg-forest px-4 py-2.5 text-sm font-semibold text-white hover:bg-forest-hover disabled:cursor-wait disabled:opacity-60"
                  >
                    {isProductSubmitting ? 'Creating…' : 'Create Product'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
