import { useState } from 'react';
import {
  Activity,
  Archive,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  CircleDollarSign,
  ClipboardList,
  LayoutDashboard,
  PackageCheck,
  PackagePlus,
  ShoppingCart,
  Users,
} from 'lucide-react';
import {
  restockProduct as requestRestock,
  updateOrderStatus as requestOrderStatus,
} from '../../services/api';

const ORDER_STATUSES = [
  'PENDING',
  'PAID',
  'PACKED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
];

const formatCurrency = (amount) => `$${Number(amount || 0).toFixed(2)}`;

function StatusBadge({ status }) {
  const styles = {
    'In Stock': 'bg-green-50 text-green-700',
    'Low Stock': 'bg-amber-50 text-amber-700',
    'Out of Stock': 'bg-red-50 text-red-700',
    PAID: 'bg-green-50 text-green-700',
    PENDING: 'bg-amber-50 text-amber-700',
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

export default function AdminDashboard({
  products = [],
  orders = [],
  refreshData,
}) {
  const [activeSection, setActiveSection] = useState('Dashboard');
  const [actionError, setActionError] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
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
    .filter((order) => order.status !== 'PENDING' && order.status !== 'CANCELLED')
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
      if (order.status !== 'PENDING' && order.status !== 'CANCELLED') {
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
    { label: 'Orders', icon: ClipboardList },
    { label: 'Customers', icon: Users },
  ];
  const showInventory = activeSection === 'Dashboard' || activeSection === 'Inventory';
  const showOrders = activeSection === 'Dashboard' || activeSection === 'Orders';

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

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-50 lg:flex">
      <aside className="border-b border-gray-200 bg-white p-4 lg:min-h-[calc(100vh-4rem)] lg:w-60 lg:border-b-0 lg:border-r lg:p-5">
        <div className="mb-5 flex items-center gap-2 px-2 text-gray-900">
          <div className="rounded-lg bg-blue-600 p-2 text-white"><Activity className="h-5 w-5" /></div>
          <div>
            <p className="font-bold leading-tight">PITOR</p>
            <p className="text-xs text-gray-500">Store operations</p>
          </div>
        </div>
        <nav className="flex gap-2 overflow-x-auto lg:block lg:space-y-1">
          {navItems.map(({ label, icon: Icon }) => (
            <button
              key={label}
              type="button"
              onClick={() => setActiveSection(label)}
              className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition lg:w-full ${
                activeSection === label
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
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
            <h1 className="mt-1 text-2xl font-bold text-gray-900 sm:text-3xl">{activeSection}</h1>
          </div>
          <span className="rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700">
            Operations live
          </span>
        </div>
        {actionError && (
          <div role="alert" className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {actionError}
          </div>
        )}

        <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map(({ title, value, trend, icon: Icon, positive, trendDirection }) => (
            <article key={title} className="rounded-xl border border-gray-200 bg-white p-5">
              <div className="flex items-start justify-between">
                <div className="rounded-lg bg-blue-50 p-2.5 text-blue-600"><Icon className="h-5 w-5" /></div>
                {positive
                  ? trendDirection === 'down'
                    ? <ArrowDownRight className="h-4 w-4 text-green-600" />
                    : <ArrowUpRight className="h-4 w-4 text-green-600" />
                  : <ArrowDownRight className="h-4 w-4 text-amber-600" />}
              </div>
              <p className="mt-4 text-sm text-gray-500">{title}</p>
              <p className="mt-1 text-2xl font-bold text-gray-900">{value}</p>
              <p className={`mt-2 text-xs font-medium ${positive ? 'text-green-600' : 'text-amber-600'}`}>{trend} vs last month</p>
            </article>
          ))}
        </section>

        {showInventory && (
          <section className="mb-8 overflow-hidden rounded-xl border border-gray-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
              <div>
                <h2 className="font-bold text-gray-900">Inventory Management</h2>
                <p className="mt-1 text-sm text-gray-500">Monitor availability and restock products.</p>
              </div>
              <span className="text-sm text-gray-500">{products.length} products</span>
            </div>
            <div className="overflow-x-auto">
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
                          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-gray-50 text-xl">{product.image}</span>
                          <span className="font-semibold text-gray-900">{product.name}</span>
                        </div>
                      </td>
                      <td className="px-5 py-4 font-mono text-xs">PIT-{String(product.id).padStart(4, '0')}</td>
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
          <section className="mb-8 overflow-hidden rounded-xl border border-gray-200 bg-white">
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <div>
                <h2 className="font-bold text-gray-900">Recent Orders</h2>
                <p className="mt-1 text-sm text-gray-500">Review payment and fulfillment status.</p>
              </div>
              <PackageCheck className="h-5 w-5 text-gray-400" />
            </div>
            {orders.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-gray-500">No orders have been placed yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Order ID</th>
                      <th className="px-5 py-3 font-semibold">Customer</th>
                      <th className="px-5 py-3 font-semibold">Items</th>
                      <th className="px-5 py-3 font-semibold">Total Amount</th>
                      <th className="px-5 py-3 font-semibold">Status</th>
                      <th className="px-5 py-3 font-semibold">Order Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {orders.map((order) => (
                      <tr key={order.id} className="text-gray-700">
                        <td className="px-5 py-4 font-mono text-xs font-semibold text-gray-900">{order.id}</td>
                        <td className="px-5 py-4">
                          <p className="font-medium text-gray-900">{order.customer_name || order.customer}</p>
                          <p className="text-xs text-gray-500">{order.customer_email || order.email}</p>
                        </td>
                        <td className="px-5 py-4">{(order.items ?? []).reduce((sum, item) => sum + item.quantity, 0)}</td>
                        <td className="px-5 py-4 font-semibold text-gray-900">{formatCurrency(order.total_amount ?? order.total)}</td>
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {activeSection === 'Customers' && (
          <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
            <div className="border-b border-gray-100 px-5 py-4">
              <h2 className="font-bold text-gray-900">Active Customers</h2>
              <p className="mt-1 text-sm text-gray-500">Customers with storefront orders.</p>
            </div>
            {activeCustomers.size === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-gray-500">Customer records will appear after the first order.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                    <tr><th className="px-5 py-3 font-semibold">Customer</th><th className="px-5 py-3 font-semibold">Email</th><th className="px-5 py-3 font-semibold">Orders</th><th className="px-5 py-3 font-semibold">Paid Total</th></tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {[...activeCustomers.values()].map((customer) => (
                      <tr key={customer.email || customer.name}>
                        <td className="px-5 py-4 font-medium text-gray-900">{customer.name}</td>
                        <td className="px-5 py-4 text-gray-600">{customer.email}</td>
                        <td className="px-5 py-4 text-gray-600">{customer.orders}</td>
                        <td className="px-5 py-4 font-semibold text-gray-900">{formatCurrency(customer.spent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
