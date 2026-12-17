import React, { useCallback, useEffect, useState } from "react";
import { apiRequest } from "./api.js";

const emptyProduct = {
  name: "",
  slug: "",
  description: "",
  price: "",
  stock_quantity: 0,
  category_id: "",
  is_active: true,
};

const sections = [
  ["overview", "Overview"],
  ["products", "Products"],
  ["inventory", "Inventory"],
  ["categories", "Categories"],
  ["orders", "Orders"],
];

function money(value) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value) || 0);
}

function AdminDashboard({ onBackToShop }) {
  const [section, setSection] = useState("overview");
  const [dashboard, setDashboard] = useState(null);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [productForm, setProductForm] = useState(emptyProduct);
  const [editingProduct, setEditingProduct] = useState(null);
  const [categoryForm, setCategoryForm] = useState({ name: "", slug: "", description: "" });
  const [editingCategory, setEditingCategory] = useState(null);
  const [stockInputs, setStockInputs] = useState({});
  const [busy, setBusy] = useState(false);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [stats, productList, categoryList, orderList] = await Promise.all([
        apiRequest("/admin/dashboard"),
        apiRequest("/admin/products"),
        apiRequest("/categories"),
        apiRequest("/orders"),
      ]);
      setDashboard(stats);
      setProducts(productList);
      setCategories(categoryList);
      setOrders(orderList);
      setStockInputs(Object.fromEntries(productList.map((product) => [product.id, product.stock_quantity])));
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  function showNotice(message) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  }

  async function saveProduct(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const payload = {
        ...productForm,
        price: Number(productForm.price),
        stock_quantity: Number(productForm.stock_quantity),
        category_id: productForm.category_id ? Number(productForm.category_id) : null,
      };
      await apiRequest(editingProduct ? `/products/${editingProduct}` : "/products", {
        method: editingProduct ? "PATCH" : "POST",
        body: payload,
      });
      setProductForm(emptyProduct);
      setEditingProduct(null);
      showNotice(editingProduct ? "Product updated" : "Product added");
      await loadAdminData();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  function startProductEdit(product) {
    setEditingProduct(product.id);
    setProductForm({
      name: product.name,
      slug: product.slug,
      description: product.description || "",
      price: product.price,
      stock_quantity: product.stock_quantity,
      category_id: product.category_id ? String(product.category_id) : "",
      is_active: product.is_active,
    });
    setSection("products");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteProduct(product) {
    if (!window.confirm(`Delete "${product.name}"?`)) return;
    setError("");
    try {
      await apiRequest(`/products/${product.id}`, { method: "DELETE" });
      showNotice("Product deleted");
      await loadAdminData();
    } catch (deleteError) {
      setError(deleteError.message);
    }
  }

  async function saveInventory(product) {
    const quantity = Number(stockInputs[product.id]);
    if (!Number.isInteger(quantity) || quantity < 0) {
      setError("Stock quantity must be a whole number of zero or more.");
      return;
    }
    setError("");
    try {
      await apiRequest(`/products/${product.id}`, { method: "PATCH", body: { stock_quantity: quantity } });
      showNotice(`${product.name} inventory updated`);
      await loadAdminData();
    } catch (updateError) {
      setError(updateError.message);
    }
  }

  async function saveCategory(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiRequest(editingCategory ? `/categories/${editingCategory}` : "/categories", {
        method: editingCategory ? "PATCH" : "POST",
        body: categoryForm,
      });
      setCategoryForm({ name: "", slug: "", description: "" });
      setEditingCategory(null);
      showNotice(editingCategory ? "Category updated" : "Category added");
      await loadAdminData();
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteCategory(category) {
    if (!window.confirm(`Delete "${category.name}"? Products in this category will become uncategorized.`)) return;
    setError("");
    try {
      await apiRequest(`/categories/${category.id}`, { method: "DELETE" });
      showNotice("Category deleted");
      await loadAdminData();
    } catch (deleteError) {
      setError(deleteError.message);
    }
  }

  async function changeOrderStatus(order, status) {
    setError("");
    try {
      const updated = await apiRequest(`/orders/${order.id}/status`, { method: "PATCH", body: { status } });
      setOrders((current) => current.map((item) => item.id === updated.id ? updated : item));
      showNotice(`Order #${order.id} updated`);
    } catch (updateError) {
      setError(updateError.message);
    }
  }

  const lowStock = products.filter((product) => product.stock_quantity <= 5).length;
  const maxSales = Math.max(1, ...(dashboard?.monthly_sales_history || []).map((item) => Number(item.sales)));

  return (
    <main className="admin-page">
      <aside className="admin-sidebar">
        <div className="admin-side-brand"><span className="eyebrow">SHOPFLOW</span><strong>Admin studio</strong></div>
        <nav aria-label="Admin navigation">
          {sections.map(([key, label]) => (
            <button key={key} className={section === key ? "admin-nav-item active" : "admin-nav-item"} onClick={() => setSection(key)}>
              <span>{label}</span>
              {key === "orders" && <small>{orders.length}</small>}
              {key === "inventory" && <small>{lowStock}</small>}
            </button>
          ))}
        </nav>
        <button className="admin-back-link" onClick={onBackToShop}>← Back to storefront</button>
      </aside>
      <section className="admin-content">
        <header className="admin-header">
          <div><p className="eyebrow">YOUR STORE AT A GLANCE</p><h1>{sections.find(([key]) => key === section)?.[1]}</h1></div>
          <button className="outline-button" onClick={loadAdminData} disabled={loading}>↻ Refresh data</button>
        </header>
        {error && <p className="admin-error" role="alert">{error}</p>}
        {notice && <p className="admin-notice" role="status">{notice}</p>}
        {loading ? <div className="admin-loading">Loading your store data...</div> : (
          <>
            {section === "overview" && (
              <>
                <div className="admin-stat-grid">
                  <article className="admin-stat"><span>Products</span><strong>{dashboard?.total_products ?? 0}</strong><small>Across your catalog</small></article>
                  <article className="admin-stat"><span>Total orders</span><strong>{dashboard?.total_orders ?? 0}</strong><small>{dashboard?.pending_orders ?? 0} awaiting processing</small></article>
                  <article className="admin-stat"><span>Sales this month</span><strong>{money(dashboard?.monthly_sales)}</strong><small>Based on placed orders</small></article>
                  <article className="admin-stat"><span>Low inventory</span><strong>{lowStock}</strong><small>Products with 5 or fewer units</small></article>
                </div>
                <section className="admin-panel sales-panel">
                  <div className="admin-panel-heading"><div><p className="eyebrow">STORE PERFORMANCE</p><h2>Monthly sales</h2></div><span>Last 6 months</span></div>
                  <div className="sales-chart" aria-label="Monthly sales for the last six months">
                    {(dashboard?.monthly_sales_history || []).map((item) => (
                      <div className="sales-column" key={item.month}>
                        <strong>{money(item.sales)}</strong>
                        <div className="sales-bar-track"><span style={{ height: `${Math.max(3, Number(item.sales) / maxSales * 100)}%` }} /></div>
                        <small>{new Date(`${item.month}-02T00:00:00`).toLocaleDateString("en-US", { month: "short", year: "2-digit" })}</small>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="admin-panel">
                  <div className="admin-panel-heading"><div><p className="eyebrow">NEEDS YOUR ATTENTION</p><h2>Latest orders</h2></div><button className="text-button" onClick={() => setSection("orders")}>View all →</button></div>
                  <OrderTable orders={orders.slice(0, 5)} onStatusChange={changeOrderStatus} />
                </section>
              </>
            )}
            {section === "products" && (
              <div className="admin-two-column">
                <section className="admin-panel">
                  <div className="admin-panel-heading"><div><p className="eyebrow">CATALOG</p><h2>{editingProduct ? "Edit product" : "Add a product"}</h2></div></div>
                  <form className="admin-form" onSubmit={saveProduct}>
                    <label>Product name<input required maxLength="200" value={productForm.name} onChange={(event) => setProductForm({ ...productForm, name: event.target.value })} /></label>
                    <label>URL slug<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength="220" value={productForm.slug} onChange={(event) => setProductForm({ ...productForm, slug: event.target.value })} /></label>
                    <label>Description<textarea maxLength="4000" rows="3" value={productForm.description} onChange={(event) => setProductForm({ ...productForm, description: event.target.value })} /></label>
                    <div className="admin-form-row">
                      <label>Price (USD)<input type="number" min="0" step="0.01" required value={productForm.price} onChange={(event) => setProductForm({ ...productForm, price: event.target.value })} /></label>
                      <label>Stock quantity<input type="number" min="0" step="1" required value={productForm.stock_quantity} onChange={(event) => setProductForm({ ...productForm, stock_quantity: event.target.value })} /></label>
                    </div>
                    <label>Category<select value={productForm.category_id} onChange={(event) => setProductForm({ ...productForm, category_id: event.target.value })}><option value="">Uncategorized</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
                    <label className="admin-checkbox"><input type="checkbox" checked={productForm.is_active} onChange={(event) => setProductForm({ ...productForm, is_active: event.target.checked })} /> Available in storefront</label>
                    <div className="admin-form-actions"><button className="dark-button" disabled={busy}>{busy ? "Saving..." : editingProduct ? "Save changes" : "Add product"}</button>{editingProduct && <button type="button" className="outline-button" onClick={() => { setEditingProduct(null); setProductForm(emptyProduct); }}>Cancel</button>}</div>
                  </form>
                </section>
                <section className="admin-panel admin-list-panel">
                  <div className="admin-panel-heading"><div><p className="eyebrow">PRODUCTS</p><h2>{products.length} items</h2></div></div>
                  <ProductTable products={products} onEdit={startProductEdit} onDelete={deleteProduct} categories={categories} />
                </section>
              </div>
            )}
            {section === "inventory" && (
              <section className="admin-panel">
                <div className="admin-panel-heading"><div><p className="eyebrow">STOCK CONTROL</p><h2>Inventory levels</h2></div><span>{lowStock} low-stock items</span></div>
                <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Product</th><th>Category</th><th>Current stock</th><th>Update quantity</th><th /></tr></thead><tbody>
                  {products.map((product) => <tr key={product.id}><td><strong>{product.name}</strong></td><td>{categories.find((category) => category.id === product.category_id)?.name || "—"}</td><td><span className={product.stock_quantity <= 5 ? "stock-pill low" : "stock-pill"}>{product.stock_quantity} units</span></td><td><input aria-label={`New stock for ${product.name}`} className="stock-input" type="number" min="0" step="1" value={stockInputs[product.id] ?? product.stock_quantity} onChange={(event) => setStockInputs({ ...stockInputs, [product.id]: event.target.value })} /></td><td><button className="table-action" onClick={() => saveInventory(product)}>Save</button></td></tr>)}
                </tbody></table></div>
              </section>
            )}
            {section === "categories" && (
              <div className="admin-two-column category-admin">
                <section className="admin-panel">
                  <div className="admin-panel-heading"><div><p className="eyebrow">ORGANIZE YOUR STORE</p><h2>{editingCategory ? "Edit category" : "Add a category"}</h2></div></div>
                  <form className="admin-form" onSubmit={saveCategory}>
                    <label>Category name<input required maxLength="120" value={categoryForm.name} onChange={(event) => setCategoryForm({ ...categoryForm, name: event.target.value })} /></label>
                    <label>URL slug<input required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength="140" value={categoryForm.slug} onChange={(event) => setCategoryForm({ ...categoryForm, slug: event.target.value })} /></label>
                    <label>Description<textarea rows="3" value={categoryForm.description} onChange={(event) => setCategoryForm({ ...categoryForm, description: event.target.value })} /></label>
                    <div className="admin-form-actions"><button className="dark-button" disabled={busy}>{busy ? "Saving..." : editingCategory ? "Save changes" : "Add category"}</button>{editingCategory && <button type="button" className="outline-button" onClick={() => { setEditingCategory(null); setCategoryForm({ name: "", slug: "", description: "" }); }}>Cancel</button>}</div>
                  </form>
                </section>
                <section className="admin-panel">
                  <div className="admin-panel-heading"><div><p className="eyebrow">CATEGORIES</p><h2>{categories.length} collections</h2></div></div>
                  <div className="category-list">{categories.map((category) => (
                    <article key={category.id} className="category-row"><div><strong>{category.name}</strong><small>/{category.slug}</small></div><div><button className="table-action" onClick={() => { setEditingCategory(category.id); setCategoryForm({ name: category.name, slug: category.slug, description: category.description || "" }); }}>Edit</button><button className="table-action danger" onClick={() => deleteCategory(category)}>Delete</button></div></article>
                  ))}{categories.length === 0 && <p className="admin-empty">No categories created yet.</p>}</div>
                </section>
              </div>
            )}
            {section === "orders" && (
              <section className="admin-panel">
                <div className="admin-panel-heading"><div><p className="eyebrow">CUSTOMER PURCHASES</p><h2>All orders</h2></div><span>{orders.length} orders</span></div>
                <OrderTable orders={orders} onStatusChange={changeOrderStatus} />
              </section>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function ProductTable({ products, categories, onEdit, onDelete }) {
  return (
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Product</th><th>Price</th><th>Stock</th><th>Status</th><th /></tr></thead><tbody>
      {products.map((product) => <tr key={product.id}><td><strong>{product.name}</strong><small>{categories.find((category) => category.id === product.category_id)?.name || "Uncategorized"}</small></td><td>{money(product.price)}</td><td>{product.stock_quantity}</td><td><span className={product.is_active ? "status-pill active" : "status-pill"}>{product.is_active ? "Active" : "Hidden"}</span></td><td className="table-actions"><button className="table-action" onClick={() => onEdit(product)}>Edit</button><button className="table-action danger" onClick={() => onDelete(product)}>Delete</button></td></tr>)}
      {products.length === 0 && <tr><td colSpan="5" className="admin-empty">No products in your catalog yet.</td></tr>}
    </tbody></table></div>
  );
}

function OrderTable({ orders, onStatusChange }) {
  return (
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Total</th><th>Status</th></tr></thead><tbody>
      {orders.map((order) => <tr key={order.id}><td><strong>#{order.id}</strong><small>{order.items.length} {order.items.length === 1 ? "item" : "items"}</small></td><td>{order.customer_email}</td><td>{new Date(order.created_at).toLocaleDateString()}</td><td>{money(order.total_amount)}</td><td><select className="admin-status-select" aria-label={`Status for order ${order.id}`} value={order.status} onChange={(event) => onStatusChange(order, event.target.value)}>{["pending", "processing", "shipped", "delivered"].map((status) => <option key={status} value={status}>{status[0].toUpperCase() + status.slice(1)}</option>)}</select></td></tr>)}
      {orders.length === 0 && <tr><td colSpan="5" className="admin-empty">No orders to show yet.</td></tr>}
    </tbody></table></div>
  );
}

export default AdminDashboard;
