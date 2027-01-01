"use strict";

/* GILDA SHOP - Complete app.js (HTML 20270102-1 compatible)
   Store, cart, checkout, receipt, admin, products,
   multi-image uploads, color variants, inventory and orders.
   Checkout requires province + city and stores both on each order.
*/

const SUPABASE_URL = "https://uxigmkbctofiezcfvcyq.supabase.co";
const SUPABASE_KEY = "sb_publishable_IjnHzzq4DqQl34qQwBmjsA_O-ncAcmn";

if (!window.supabase) {
  throw new Error("Supabase library not loaded.");
}

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
const CART_STORAGE_KEY = "gilda_shop_cart";

const money = value =>
  Number(value || 0).toLocaleString("fa-IR") + " تومان";

const escapeHTML = value =>
  String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[char]));

let products = [];
let cart = [];
let currentCategory = "all";
let currentUser = null;
let currentOrderId = null;
let currentReceiptToken = null;
let currentPaymentSettings = null;
let isSubmittingOrder = false;
let isUploadingReceipt = false;
let selectedDetailProduct = null;
let detailImageIndex = 0;

const colorMap = new Map();
let adminColorRows = [];

/* GENERAL HELPERS */

function notify(message, type = "success") {
  const toast = $("toast");

  if (!toast) {
    console.log(message);
    return;
  }

  toast.textContent = message;
  toast.className = "toast show" +
    (type === "error" ? " error" : "");

  clearTimeout(notify.timer);

  notify.timer = setTimeout(() => {
    toast.classList.remove("show", "error");
  }, 3500);
}

function setMessage(id, message, error = false) {
  const element = $(id);
  if (!element) return;

  element.textContent = message;
  element.style.color = error ? "#ff5555" : "#65c98b";
}

function setLoading(button, loading, label = "لطفاً صبر کنید...") {
  if (!button) return;

  if (loading) {
    if (!button.disabled) {
      button.dataset.oldText = button.textContent;
    }
    button.textContent = label;
    button.disabled = true;
  } else {
    button.textContent =
      button.dataset.oldText || button.textContent;
    delete button.dataset.oldText;
    button.disabled = false;
  }
}

function showElement(id) {
  const element = $(id);
  if (!element) return;

  element.classList.remove("hidden");

  if (
    ["admin-page", "overlay", "modal-overlay", "cart-panel"]
      .some(className => element.classList.contains(className))
  ) {
    element.classList.add("active");
  }
}

function hideElement(id) {
  const element = $(id);
  if (!element) return;

  element.classList.add("hidden");
  element.classList.remove("active");
}

function formatCardNumber(value) {
  return String(value || "")
    .replace(/\D/g, "")
    .replace(/(\d{4})(?=\d)/g, "$1 ")
    .trim();
}

/* CART STORAGE */

function loadCart() {
  try {
    const saved = JSON.parse(
      localStorage.getItem(CART_STORAGE_KEY) || "[]"
    );

    cart = Array.isArray(saved)
      ? saved.filter(item =>
          item &&
          item.product_id &&
          Number.isInteger(Number(item.quantity)) &&
          Number(item.quantity) > 0
        )
      : [];
  } catch (error) {
    console.error("Cart restore:", error);
    cart = [];
  }
}

function saveCart() {
  try {
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify(cart)
    );
  } catch (error) {
    console.error("Save cart:", error);
    notify("ذخیره سبد خرید انجام نشد.", "error");
  }
}

/* PAGE NAVIGATION */

function showStore() {
  hideElement("adminLogin");
  hideElement("adminDashboard");

  $("storePage")?.classList.remove("hidden");
  document.querySelector(".header")?.classList.remove("hidden");
  document.querySelector(".footer")?.classList.remove("hidden");

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showLogin(message = "") {
  $("storePage")?.classList.add("hidden");
  document.querySelector(".header")?.classList.add("hidden");
  document.querySelector(".footer")?.classList.add("hidden");

  hideElement("adminDashboard");
  showElement("adminLogin");

  setMessage("loginMessage", message, Boolean(message));
}

function showDashboard() {
  $("storePage")?.classList.add("hidden");
  document.querySelector(".header")?.classList.add("hidden");
  document.querySelector(".footer")?.classList.add("hidden");

  hideElement("adminLogin");
  showElement("adminDashboard");

  window.scrollTo({ top: 0, behavior: "smooth" });
}

window.showStore = showStore;
window.showLogin = showLogin;
window.showDashboard = showDashboard;

/* PRODUCT IMAGES */

async function getProductImage(path) {
  if (!path) return "";

  if (/^(https?:\/\/|data:)/i.test(path)) {
    return path;
  }

  const { data, error } = await db.storage
    .from("product-images")
    .createSignedUrl(path, 3600);

  if (error) {
    console.error("Product image:", error);
    return "";
  }

  return data?.signedUrl || "";
}

function productImagePaths(product) {
  const paths = Array.isArray(product.image_urls)
    ? product.image_urls.filter(Boolean)
    : [];

  if (product.image_url && !paths.includes(product.image_url)) {
    paths.unshift(product.image_url);
  }

  return [...new Set(paths)];
}

async function productImages(product) {
  const paths = productImagePaths(product);
  return (
    await Promise.all(paths.map(getProductImage))
  ).filter(Boolean);
}

/* ANDROID GALLERY FILE CACHE - FIXED */

window.gildaProductFiles = [];

function getSelectedProductFiles(input) {
  const files = Array.from(input?.files || []);

  if (files.length > 0) {
    window.gildaProductFiles = files;
  }

  return window.gildaProductFiles || [];
}

function clearProductImageSelection() {
  window.gildaProductFiles = [];

  const input = $("productImage");
  const label = $("productImageName") || $("selectedImageName");

  if (input) input.value = "";
  if (label) label.textContent = "هنوز تصویری انتخاب نشده است.";
}

function handleProductImageSelection(input) {
  const files = Array.from(input?.files || []);

  if (!files.length) return;

  window.gildaProductFiles = files;

  const label = $("productImageName") || $("selectedImageName");

  if (label) {
    label.textContent = files.map(file => file.name).join(" ، ");
  }
}

window.handleProductImageSelection = handleProductImageSelection;

function bindProductImageInput() {
  const input = $("productImage");

  if (!input || input.dataset.gildaBound === "1") return;

  input.dataset.gildaBound = "1";

  input.addEventListener("change", () => {
    const files = Array.from(input.files || []);

    if (!files.length) return;

    window.gildaProductFiles = files;

    const label = $("productImageName") || $("selectedImageName");

    if (label) {
      label.textContent = files.map(file => file.name).join(" ، ");
    }
  });
}

bindProductImageInput();
document.addEventListener("DOMContentLoaded", bindProductImageInput);

/* PRODUCT IMAGE UPLOAD */

async function uploadProductImage(file) {
  if (!file) return null;

  const fileName = String(file.name || "").toLowerCase();
  const mime = String(file.type || "").toLowerCase();

  let extension = "";

  if (mime === "image/jpeg" || /\.(jpg|jpeg)$/.test(fileName)) {
    extension = "jpg";
  } else if (mime === "image/png" || /\.png$/.test(fileName)) {
    extension = "png";
  } else if (mime === "image/webp" || /\.webp$/.test(fileName)) {
    extension = "webp";
  } else {
    throw new Error("فرمت تصویر باید JPG، PNG یا WEBP باشد.");
  }

  if (!file.size || file.size > 5 * 1024 * 1024) {
    throw new Error("حجم هر تصویر باید حداکثر ۵ مگابایت باشد.");
  }

  const contentType = extension === "jpg"
    ? "image/jpeg"
    : `image/${extension}`;

  const path = `products/${crypto.randomUUID()}.${extension}`;

  const { error } = await db.storage
    .from("product-images")
    .upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType
    });

  if (error) throw error;

  return path;
}

/* PRODUCT COLORS */

function getColors(productId) {
  return colorMap.get(String(productId)) || [];
}

function getCartKey(item) {
  return `${item.product_id}::${item.color_id || ""}`;
}

function findCartItem(key) {
  return cart.find(item => getCartKey(item) === String(key));
}

function findVariant(productId, colorId) {
  return getColors(productId).find(
    color => String(color.id) === String(colorId)
  );
}

async function fetchProductColors() {
  const { data, error } = await db
    .from("product_colors")
    .select("*")
    .order("sort_order", { ascending: true });

  if (error) {
    console.error("Product colors:", error);
    colorMap.clear();
    return;
  }

  colorMap.clear();

  (data || []).forEach(color => {
    const key = String(color.product_id);

    if (!colorMap.has(key)) {
      colorMap.set(key, []);
    }

    colorMap.get(key).push(color);
  });
}/* PRODUCT LIST */

function updateCategoryCounts() {
  const categories = [
    "all", "tshirt", "hoodie", "hat", "belt",
    "longsleeve", "crop", "sweatshirt", "doros"
  ];

  categories.forEach(category => {
    const count = category === "all"
      ? products.length
      : products.filter(p => p.category === category).length;

    const element = $("count-" + category);

    if (element) {
      element.textContent = count.toLocaleString("fa-IR");
    }
  });
}

function filteredProducts() {
  const query = (
    $("productSearch")?.value || ""
  ).trim().toLocaleLowerCase("fa");

  return products.filter(product => {
    const categoryOK =
      currentCategory === "all" ||
      product.category === currentCategory;

    const searchable = (
      `${product.name || ""} ${product.description || ""}`
    ).toLocaleLowerCase("fa");

    return categoryOK && (!query || searchable.includes(query));
  });
}

async function loadProducts() {
  const grid = $("productsGrid");

  if (grid) {
    grid.innerHTML =
      '<div class="loading-message">در حال دریافت محصولات...</div>';
  }

  const { data, error } = await db
    .from("products")
    .select("*")
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Load products:", error);

    if (grid) {
      grid.innerHTML =
        '<p class="empty-message">دریافت محصولات ناموفق بود.</p>';
    }
    return;
  }

  products = data || [];

  await fetchProductColors();
  updateCategoryCounts();
  await renderProducts();
  updateCart();
}

async function renderProducts() {
  const grid = $("productsGrid");
  if (!grid) return;

  const list = filteredProducts();

  if ($("resultCount")) {
    $("resultCount").textContent =
      `${list.length.toLocaleString("fa-IR")} محصول`;
  }

  if (!list.length) {
    grid.innerHTML =
      '<p class="empty-message">محصولی با این مشخصات پیدا نشد.</p>';
    return;
  }

  grid.innerHTML = "";

  for (const product of list) {
    const urls = await productImages(product);
    const variants = getColors(product.id);

    const available = variants.length
      ? variants.some(color => Number(color.stock) > 0)
      : Number(product.stock) > 0;

    const card = document.createElement("article");
    card.className = "product-card";
    card.dataset.productId = product.id;

    card.innerHTML = `
      <div class="product-image">
        ${
          urls[0]
            ? `<img src="${escapeHTML(urls[0])}"
                alt="${escapeHTML(product.name)}"
                loading="lazy">`
            : '<div class="image-placeholder">GILDA SHOP</div>'
        }
      </div>

      <div class="product-info">
        <h3>${escapeHTML(product.name)}</h3>

        <p class="product-description">
          ${escapeHTML(product.description || "")}
        </p>

        <div class="product-price">
          ${money(product.price_toman)}
        </div>

        <span class="product-stock">
          ${
            available
              ? "برای مشاهده رنگ‌ها وارد محصول شوید"
              : "ناموجود"
          }
        </span>

        <button class="add-to-cart" type="button"
          ${available ? "" : "disabled"}>
          ${
            available
              ? "مشاهده محصول و انتخاب رنگ"
              : "ناموجود"
          }
        </button>
      </div>
    `;

    grid.appendChild(card);
  }
}

window.loadProducts = loadProducts;
window.renderProducts = renderProducts;

/* CATEGORY AND SEARCH EVENTS */

document.querySelectorAll(".category-button")
  .forEach(button => {
    button.addEventListener("click", async () => {
      document.querySelectorAll(".category-button")
        .forEach(item => item.classList.remove("active"));

      button.classList.add("active");
      currentCategory = button.dataset.category || "all";

      await renderProducts();
    });
  });

$("productSearch")?.addEventListener("input", renderProducts);

$("clearSearch")?.addEventListener("click", () => {
  if ($("productSearch")) $("productSearch").value = "";
  renderProducts();
});

/* PRODUCT DETAILS */

async function openProductDetail(id) {
  const product = products.find(
    item => String(item.id) === String(id)
  );

  if (!product) return;

  selectedDetailProduct = product;
  detailImageIndex = 0;

  const urls = await productImages(product);
  const variants = getColors(product.id);
  const hasVariants = variants.length > 0;

  const available = hasVariants
    ? variants.some(color => Number(color.stock) > 0)
    : Number(product.stock) > 0;

  const box = $("productDetailContent");
  if (!box) return;

  const colorHTML = hasVariants
    ? `
      <div class="gilda-detail-colors">
        <label for="detailColorSelect">انتخاب رنگ محصول</label>

        <select id="detailColorSelect">
          <option value="">رنگ موردنظر را انتخاب کنید</option>

          ${variants.map(color => `
            <option value="${escapeHTML(color.id)}"
              ${Number(color.stock) <= 0 ? "disabled" : ""}>
              ${escapeHTML(color.name)}
              ${
                Number(color.stock) <= 0
                  ? "(ناموجود)"
                  : `(موجودی: ${Number(color.stock)})`
              }
            </option>
          `).join("")}
        </select>

        <span class="gilda-color-stock" id="detailColorStock">
          ابتدا رنگ محصول را انتخاب کنید.
        </span>
      </div>
    `
    : "";

  box.innerHTML = `
    <div class="detail-layout">
      <div>
        ${
          urls[0]
            ? `<img id="detailMainImage"
                class="detail-main-image"
                src="${escapeHTML(urls[0])}"
                alt="${escapeHTML(product.name)}">`
            : '<div class="image-placeholder">GILDA SHOP</div>'
        }

        <div class="detail-thumbnails" id="detailThumbnails">
          ${urls.map((url, index) => `
            <button type="button"
              data-image-index="${index}"
              class="${index === 0 ? "active" : ""}">
              <img src="${escapeHTML(url)}"
                alt="تصویر ${index + 1}">
            </button>
          `).join("")}
        </div>
      </div>

      <div class="detail-info">
        <span class="section-kicker">GILDA SHOP</span>
        <h2>${escapeHTML(product.name)}</h2>

        <div class="detail-price">
          ${money(product.price_toman)}
        </div>

        <div class="detail-stock">
          ${available ? "موجود" : "در حال حاضر ناموجود"}
        </div>

        <p>
          ${escapeHTML(
            product.description ||
            "توضیحاتی برای این محصول ثبت نشده است."
          )}
        </p>  }

  return data === true;
}

async function adminLogin(email, password) {
  const button = $("loginButton");

  setLoading(button, true, "در حال ورود...");

  try {
    const { data, error } = await db.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    currentUser = data.user;

    const allowed = await verifyAdminAccess();

    if (!allowed) {
      await db.auth.signOut();
      currentUser = null;
      throw new Error("این حساب دسترسی مدیریت ندارد.");
    }

    showDashboard();
    await loadAdminDashboard();

  } catch (error) {
    console.error("Admin login:", error);
    setMessage("loginMessage", error.message || "ورود ناموفق بود.", true);

  } finally {
    setLoading(button, false);
  }
}

$("adminLoginForm")?.addEventListener("submit", event => {
  event.preventDefault();

  const email = $("adminEmail")?.value.trim() || "";
  const password = $("adminPassword")?.value || "";

  if (!email || !password) {
    return setMessage("loginMessage", "ایمیل و رمز عبور را وارد کنید.", true);
  }

  adminLogin(email, password);
});

$("logoutButton")?.addEventListener("click", async () => {
  await db.auth.signOut();
  currentUser = null;
  showStore();
  notify("از حساب مدیریت خارج شدید.");
});

window.adminLogin = adminLogin;

/* ADMIN DASHBOARD */

async function loadAdminDashboard() {
  showDashboard();

  await Promise.all([
    loadAdminProducts(),
    loadAdminOrders(),
    loadAdminSettings()
  ]);

  await loadAdminStats();
}

async function loadAdminStats() {
  const { data, error } = await db
    .from("orders")
    .select("id,status,total_amount");

  if (error) {
    console.error("Admin stats:", error);
    return;
  }

  const orders = data || [];

  const total = orders.length;
  const pending = orders.filter(o => o.status === "pending").length;
  const confirmed = orders.filter(o => o.status === "confirmed").length;
  const shipped = orders.filter(o => o.status === "shipped").length;
  const delivered = orders.filter(o => o.status === "delivered").length;
  const cancelled = orders.filter(o => o.status === "cancelled").length;

  if ($("totalOrders")) {
    $("totalOrders").textContent = total.toLocaleString("fa-IR");
  }

  if ($("pendingOrders")) {
    $("pendingOrders").textContent = pending.toLocaleString("fa-IR");
  }

  if ($("confirmedOrders")) {
    $("confirmedOrders").textContent = confirmed.toLocaleString("fa-IR");
  }

  if ($("shippedOrders")) {
    $("shippedOrders").textContent = shipped.toLocaleString("fa-IR");
  }

  if ($("deliveredOrders")) {
    $("deliveredOrders").textContent = delivered.toLocaleString("fa-IR");
  }

  if ($("cancelledOrders")) {
    $("cancelledOrders").textContent = cancelled.toLocaleString("fa-IR");
  }
}

window.loadAdminDashboard = loadAdminDashboard;

/* ADMIN PRODUCT MANAGEMENT */

let adminProducts = [];

async function loadAdminProducts() {
  const box = $("adminProductsList");
  if (box) box.innerHTML = "<p>در حال دریافت محصولات...</p>";

  const { data, error } = await db
    .from("products")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Admin products:", error);

    if (box) {
      box.innerHTML =
        '<p class="empty-message">دریافت محصولات ناموفق بود.</p>';
    }
    return;
  }

  adminProducts = data || [];

  await fetchProductColors();
  await renderAdminProducts();
}

async function renderAdminProducts() {
  const box = $("adminProductsList");
  if (!box) return;

  if (!adminProducts.length) {
    box.innerHTML = '<p class="empty-message">محصولی ثبت نشده است.</p>';
    return;
  }

  box.innerHTML = "";

  for (const product of adminProducts) {
    const images = await productImages(product);
    const colors = getColors(product.id);

    const imageHTML = images.length
      ? `<img src="${escapeHTML(images[0])}"
          alt="${escapeHTML(product.name)}"
          class="admin-product-thumb">`
      : '<div class="admin-product-thumb image-placeholder">بدون تصویر</div>';

    const colorHTML = colors.length
      ? colors.map(color => `
          <span class="admin-color-chip">
            <i style="background:${escapeHTML(color.hex_color || "#888")}"></i>
            ${escapeHTML(color.name)}
            (${Number(color.stock).toLocaleString("fa-IR")})
          </span>
        `).join("")
      : "<span>بدون تنوع رنگ</span>";

    const card = document.createElement("div");
    card.className = "admin-product-card";

    card.innerHTML = `
      <div class="admin-product-main">
        ${imageHTML}

        <div class="admin-product-info">
          <strong>${escapeHTML(product.name)}</strong>
          <span>${money(product.price_toman)}</span>
          <span>موجودی کلی: ${
            Number(product.stock || 0).toLocaleString("fa-IR")
          }</span>
          <span>${product.is_active ? "فعال" : "غیرفعال"}</span>
        </div>
      </div>

      <div class="admin-product-colors">
        ${colorHTML}
      </div>

      <div class="admin-product-actions">
        <button type="button" data-edit-product="${escapeHTML(product.id)}">
          ویرایش
        </button>

        <button type="button" data-delete-product="${escapeHTML(product.id)}">
          حذف
        </button>

        <button type="button" data-toggle-product="${escapeHTML(product.id)}">
          ${product.is_active ? "غیرفعال‌کردن" : "فعال‌کردن"}
        </button>
      </div>
    `;

    box.appendChild(card);
  }
}

$("adminProductsList")?.addEventListener("click", event => {
  const edit = event.target.closest("[data-edit-product]");
  const remove = event.target.closest("[data-delete-product]");
  const toggle = event.target.closest("[data-toggle-product]");

  if (edit) openEditProduct(edit.dataset.editProduct);
  if (remove) deleteProduct(remove.dataset.deleteProduct);
  if (toggle) toggleProduct(toggle.dataset.toggleProduct);
});

/* PRODUCT FORM AND COLOR ROWS */

function resetProductForm() {
  $("productForm")?.reset();

  if ($("editingProductId")) {
    $("editingProductId").value = "";
  }

  if ($("productImageName")) {
    $("productImageName").textContent = "هنوز تصویری انتخاب نشده است.";
  }

  adminColorRows = [];
  renderAdminColorRows();
  clearProductImageSelection();

  setMessage("productFormMessage", "");
}

function addAdminColorRow(color = {}) {
  adminColorRows.push({
    id: color.id || null,
    name: color.name || "",
    hex_color: color.hex_color || "#000000",
    stock: Number(color.stock || 0),
    sort_order: Number(color.sort_order || adminColorRows.length)
  });

  renderAdminColorRows();
}

function renderAdminColorRows() {
  const box = $("adminColorRows");
  if (!box) return;

  if (!adminColorRows.length) {
    box.innerHTML = '<p class="empty-message">هنوز رنگی اضافه نشده است.</p>';
    return;
  }

  box.innerHTML = adminColorRows.map((color, index) => `
    <div class="admin-color-row" data-color-row="${index}">
      <input type="text"
        data-color-name="${index}"
        value="${escapeHTML(color.name)}"
        placeholder="نام رنگ">

      <input type="color"
        data-color-hex="${index}"
        value="${escapeHTML(color.hex_color || "#000000")}">

      <input type="number"
        data-color-stock="${index}"
        value="${Number(color.stock)}"
        min="0"
        placeholder="موجودی">

      <button type="button" data-remove-color="${index}">
        حذف رنگ
      </button>
    </div>
  `).join("");
}

$("adminColorRows")?.addEventListener("input", event => {
  const name = event.target.closest("[data-color-name]");
  const hex = event.target.closest("[data-color-hex]");
  const stock = event.target.closest("[data-color-stock]");

  if (name) {
    adminColorRows[Number(name.dataset.colorName)].name = name.value;
  }

  if (hex) {
    adminColorRows[Number(hex.dataset.colorHex)].hex_color = hex.value;
  }

  if (stock) {
    adminColorRows[Number(stock.dataset.colorStock)].stock =
      Math.max(0, Number(stock.value || 0));
  }
});

$("adminColorRows")?.addEventListener("click", event => {
  const remove = event.target.closest("[data-remove-color]");
  if (!remove) return;

  adminColorRows.splice(Number(remove.dataset.removeColor), 1);
  renderAdminColorRows();
});

$("addProductColor")?.addEventListener("click", () => {
  addAdminColorRow();
});

$("newProductButton")?.addEventListener("click", () => {
  resetProductForm();
  showElement("productFormModal");
});

$("closeProductForm")?.addEventListener("click", () => {
  hideElement("productFormModal");
});

/* EDIT PRODUCT */

async function openEditProduct(id) {
  const product = adminProducts.find(
    item => String(item.id) === String(id)
  );

  if (!product) return;

  resetProductForm();

  $("editingProductId").value = product.id;
  $("productName").value = product.name || "";
  $("productCategory").value = product.category || "tshirt";
  $("productDescription").value = product.description || "";
  $("productPrice").value = Number(product.price_toman || 0);
  $("productStock").value = Number(product.stock || 0);

  const colors = getColors(product.id);

  adminColorRows = colors.map(color => ({
    id: color.id,
    name: color.name || "",
    hex_color: color.hex_color || "#000000",
    stock: Number(color.stock || 0),
    sort_order: Number(color.sort_order || 0)
  }));

  renderAdminColorRows();

  const preview = $("existingImages");
  if (preview) {
    const images = await productImages(product);

    preview.innerHTML = images.map((url, index) => `
      <div class="existing-image-item">
        <img src="${escapeHTML(url)}" alt="تصویر ${index + 1}">
        <label>
          <input type="checkbox"
            data-remove-image="${index}">
          حذف این تصویر
        </label>
      </div>
    `).join("");
  }

  showElement("productFormModal");
}

window.openEditProduct = openEditProduct;

/* SAVE PRODUCT */

async function saveProduct(event) {
  event?.preventDefault();

  const button = $("saveProductButton");
  setLoading(button, true, "در حال ذخیره محصول...");

  try {
    const editingId = $("editingProductId")?.value || null;
    const name = $("productName")?.value.trim() || "";
    const category = $("productCategory")?.value || "";
    const description = $("productDescription")?.value.trim() || "";
    const price = Number($("productPrice")?.value || 0);
    const stock = Number($("productStock")?.value || 0);

    if (!name || !category || price < 0 || stock < 0) {
      throw new Error("اطلاعات محصول را به‌درستی وارد کنید.");
    }

    const colorRows = adminColorRows
      .filter(color => color.name.trim())
      .map((color, index) => ({
        id: color.id,
        name: color.name.trim(),
        hex_color: color.hex_color || "#000000",
        stock: Math.max(0, Number(color.stock || 0)),
        sort_order: index
      }));

    const productData = {
      name,
      category,
      description,
      price_toman: price,
      stock,
      is_active: true
    };

    let productId = editingId;

    if (editingId) {
      const { error } = await db
        .from("products")
        .update(productData)
        .eq("id", editingId);

      if (error) throw error;

    } else {
      const slug = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

      const { data, error } = await db
        .from("products")
        .insert({
          ...productData,
          slug
        })
        .select("id")
        .single();

      if (error) throw error;

      productId = data.id;
    }

    /* SAVE COLOR VARIANTS */

    if (editingId) {
      const keepIds = colorRows
        .filter(color => color.id)
        .map(color => color.id);

      let deleteQuery = db
        .from("product_colors")
        .delete()
        .eq("product_id", productId);

      if (keepIds.length) {
        deleteQuery = deleteQuery.not(
          "id",
          "in",
          `(${keepIds.join(",")})`
        );
      }

      const { error: deleteError } = await deleteQuery;
      if (deleteError) throw deleteError;
    }

    for (const color of colorRows) {
      const payload = {
        product_id: productId,
        name: color.name,
        hex_color: color.hex_color,
        stock: color.stock,
        sort_order: color.sort_order
      };

      if (color.id) {
        const { error } = await db
          .from("product_colors")
          .update(payload)
          .eq("id", color.id);

        if (error) throw error;

      } else {
        const { error } = await db
          .from("product_colors")
          .insert(payload);

        if (error) throw error;
      }
    }

    /* UPLOAD NEW PRODUCT IMAGES */

    const selectedFiles = getSelectedProductFiles($("productImage"));
    const uploadedPaths = [];

    for (const file of selectedFiles) {
      const path = await uploadProductImage(file);
      if (path) uploadedPaths.push(path);
    }

    let oldProduct = adminProducts.find(
      product => String(product.id) === String(productId)
    );

    let existingPaths = oldProduct
      ? productImagePaths(oldProduct)
      : [];

    const removeIndexes = Array.from(
      $("existingImages")?.querySelectorAll("[data-remove-image]:checked") || []
    ).map(input => Number(input.dataset.removeImage));

    existingPaths = existingPaths.filter(
      (_, index) => !removeIndexes.includes(index)
    );

    const allImagePaths = [
      ...existingPaths,
      ...uploadedPaths
    ];

    const imageUpdate = {
      image_url: allImagePaths[0] || null,
      image_urls: allImagePaths
    };

    const { error: imageError } = await db
      .from("products")
      .update(imageUpdate)
      .eq("id", productId);

    if (imageError) throw imageError;

    clearProductImageSelection();
    hideElement("productFormModal");
    resetProductForm();

    notify("محصول با موفقیت ذخیره شد.");

    await loadAdminProducts();
    await loadProducts();

  } catch (error) {
    console.error("Save product:", error);
    setMessage(
      "productFormMessage",
      error.message || "ذخیره محصول انجام نشد.",
      true
    );

  } finally {
    setLoading(button, false);
  }
}

$("productForm")?.addEventListener("submit", saveProduct);
window.saveProduct = saveProduct;

/* DELETE PRODUCT */

async function deleteProduct(id) {
  const product = adminProducts.find(
    item => String(item.id) === String(id)
  );

  if (!product) return;

  if (!confirm(`محصول «${product.name}» حذف شود؟`)) return;

  try {
    const { error } = await db
      .from("products")
      .delete()
      .eq("id", id);

    if (error) throw error;

    notify("محصول حذف شد.");

    await loadAdminProducts();
    await loadProducts();

  } catch (error) {
    console.error("Delete product:", error);
    notify(error.message || "حذف محصول انجام نشد.", "error");
  }
}

/* TOGGLE PRODUCT */

async function toggleProduct(id) {
  const product = adminProducts.find(
    item => String(item.id) === String(id)
  );

  if (!product) return;

  try {
    const { error } = await db
      .from("products")
      .update({ is_active: !product.is_active })
      .eq("id", id);

    if (error) throw error;

    notify(product.is_active ? "محصول غیرفعال شد." : "محصول فعال شد.");

    await loadAdminProducts();
    await loadProducts();

  } catch (error) {
    console.error("Toggle product:", error);
    notify(error.message || "تغییر وضعیت محصول انجام نشد.", "error");
  }
}

/* ADMIN ORDERS */

let adminOrders = [];

async function loadAdminOrders() {
  const box = $("adminOrdersList");
  if (box) box.innerHTML = "<p>در حال دریافت سفارش‌ها...</p>";

  const { data, error } = await db
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Admin orders:", error);

    if (box) {
      box.innerHTML =
        '<p class="empty-message">دریافت سفارش‌ها ناموفق بود.</p>';
    }
    return;
  }

  adminOrders = data || [];
  renderAdminOrders();
}

function orderStatusLabel(status) {
  const labels = {
    pending: "در انتظار بررسی",
    confirmed: "تأیید شده",
    shipped: "ارسال شده",
    delivered: "تحویل داده شده",
    cancelled: "لغو شده"
  };

  return labels[status] || status || "نامشخص";
}

function orderItemsHTML(items) {
  if (!Array.isArray(items) || !items.length) {
    return "<p>جزئیات محصولات موجود نیست.</p>";
  }

  return items.map(item => `
    <div class="admin-order-item">
      <span>${escapeHTML(item.name || item.product_name || "محصول")}</span>
      <span>تعداد: ${Number(item.quantity || 0).toLocaleString("fa-IR")}</span>
      ${
        item.color_name
          ? `<span>رنگ: ${escapeHTML(item.color_name)}</span>`
          : ""
      }
    </div>
  `).join("");
}        ${colorHTML}

        <button class="primary-button"
          id="detailAddToCart"
          ${available && !hasVariants ? "" : "disabled"}>
          افزودن به سبد خرید
        </button>
      </div>
    </div>
  `;

  showElement("productModal");

  $("detailThumbnails")?.addEventListener("click", event => {
    const button = event.target.closest("[data-image-index]");
    if (!button) return;

    const index = Number(button.dataset.imageIndex);

    if ($("detailMainImage")) {
      $("detailMainImage").src = urls[index];
    }

    $("detailThumbnails")
      .querySelectorAll("button")
      .forEach(item => {
        item.classList.toggle("active", item === button);
      });

    detailImageIndex = index;
  });

  $("detailColorSelect")?.addEventListener("change", event => {
    const color = findVariant(product.id, event.target.value);
    const stock = $("detailColorStock");

    if (stock) {
      stock.textContent = color
        ? `موجودی ${color.name}: ${
            Number(color.stock).toLocaleString("fa-IR")
          } عدد`
        : "ابتدا رنگ محصول را انتخاب کنید.";
    }

    const addButton = $("detailAddToCart");

    if (addButton) {
      addButton.disabled =
        !color || Number(color.stock) <= 0;
    }
  });

  $("detailAddToCart")?.addEventListener("click", () => {
    const colorId = hasVariants
      ? $("detailColorSelect")?.value
      : null;

    if (hasVariants && !colorId) {
      return notify("لطفاً رنگ محصول را انتخاب کنید.", "error");
    }

    if (addToCart(product.id, colorId)) {
      hideElement("productModal");
    }
  });
}

window.openProductDetail = openProductDetail;

$("productsGrid")?.addEventListener("click", event => {
  if (event.target.closest("[data-add-product]")) return;

  const card = event.target.closest("[data-product-id]");
  if (card) openProductDetail(card.dataset.productId);
});

$("closeProduct")?.addEventListener("click", () => {
  hideElement("productModal");
});

$("productModal")?.addEventListener("click", event => {
  if (event.target === $("productModal")) {
    hideElement("productModal");
  }
});

/* CART OPERATIONS */

function addToCart(id, colorId = null) {
  const product = products.find(
    item => String(item.id) === String(id)
  );

  if (!product) {
    notify("محصول پیدا نشد.", "error");
    return false;
  }

  const variants = getColors(product.id);
  let color = null;

  if (variants.length) {
    if (!colorId) {
      notify("لطفاً رنگ محصول را انتخاب کنید.", "error");
      return false;
    }

    color = findVariant(product.id, colorId);

    if (!color || Number(color.stock) <= 0) {
      notify("این رنگ موجود نیست.", "error");
      return false;
    }
  } else if (Number(product.stock) <= 0) {
    notify("این محصول موجود نیست.", "error");
    return false;
  }

  const key = `${product.id}::${color?.id || ""}`;
  const existing = findCartItem(key);

  const stock = color
    ? Number(color.stock)
    : Number(product.stock);

  if (existing) {
    if (Number(existing.quantity) >= stock) {
      notify(
        "بیشتر از موجودی این رنگ نمی‌توانید انتخاب کنید.",
        "error"
      );
      return false;
    }

    existing.quantity++;
  } else {
    cart.push({
      product_id: product.id,
      quantity: 1,
      color_id: color?.id || null,
      color_name: color?.name || null,
      color_hex: color?.hex_color || null
    });
  }

  saveCart();
  updateCart();
  notify("محصول به سبد خرید اضافه شد.");

  return true;
}function changeCartQuantity(key, change) {
  const item = findCartItem(key);
  if (!item) return;

  const product = products.find(
    p => String(p.id) === String(item.product_id)
  );

  if (!product) return;

  const color = item.color_id
    ? findVariant(item.product_id, item.color_id)
    : null;

  const stock = color
    ? Number(color.stock)
    : Number(product.stock);

  const next = Number(item.quantity) + Number(change);

  if (next <= 0) {
    cart = cart.filter(
      cartItem => getCartKey(cartItem) !== getCartKey(item)
    );
  } else if (next <= stock) {
    item.quantity = next;
  } else {
    notify("موجودی این رنگ کافی نیست.", "error");
  }

  saveCart();
  updateCart();
}

function removeFromCart(key) {
  cart = cart.filter(
    item => getCartKey(item) !== String(key)
  );

  saveCart();
  updateCart();
}

function getCartTotal() {
  return cart.reduce((sum, item) => {
    const product = products.find(
      p => String(p.id) === String(item.product_id)
    );

    return sum + (
      product
        ? Number(product.price_toman) * Number(item.quantity)
        : 0
    );
  }, 0);
}

function updateCart() {
  if (products.length) {
    cart = cart.filter(item =>
      products.some(
        product => String(product.id) === String(item.product_id)
      )
    );

    saveCart();
  }

  const count = cart.reduce(
    (sum, item) => sum + Number(item.quantity),
    0
  );

  if ($("cartCount")) {
    $("cartCount").textContent = count.toLocaleString("fa-IR");
  }

  if ($("cartTotal")) {
    $("cartTotal").textContent = money(getCartTotal());
  }

  if ($("checkoutTotal")) {
    $("checkoutTotal").textContent = money(getCartTotal());
  }

  const box = $("cartItems");
  if (!box) return;

  if (!cart.length) {
    box.innerHTML =
      '<p class="empty-message">سبد خرید شما خالی است.</p>';
    return;
  }

  box.innerHTML = cart.map(item => {
    const product = products.find(
      p => String(p.id) === String(item.product_id)
    );

    if (!product) return "";

    const key = getCartKey(item);

    const color = item.color_id
      ? findVariant(item.product_id, item.color_id)
      : null;

    const colorName = color?.name || item.color_name;
    const colorHex = color?.hex_color || item.color_hex;

    return `
      <div class="cart-item">
        <div class="cart-item-info">
          <strong>${escapeHTML(product.name)}</strong>

          ${
            colorName
              ? `<span class="gilda-cart-color">
                  ${
                    colorHex
                      ? `<i class="gilda-color-dot"
                          style="background:${escapeHTML(colorHex)}"></i>`
                      : ""
                  }
                  رنگ: ${escapeHTML(colorName)}
                </span>`
              : ""
          }

          <span>${money(product.price_toman)}</span>
        </div>

        <div class="cart-item-actions">
          <button data-cart-change="-1"
            data-product-id="${escapeHTML(key)}">−</button>

          <span>${Number(item.quantity).toLocaleString("fa-IR")}</span>

          <button data-cart-change="1"
            data-product-id="${escapeHTML(key)}">+</button>

          <button data-cart-remove="${escapeHTML(key)}">حذف</button>
        </div>
      </div>
    `;
  }).join("");
}

window.addToCart = addToCart;
window.changeCartQuantity = changeCartQuantity;
window.removeFromCart = removeFromCart;
window.getCartTotal = getCartTotal;
window.updateCart = updateCart;

$("cartItems")?.addEventListener("click", event => {
  const change = event.target.closest("[data-cart-change]");
  const remove = event.target.closest("[data-cart-remove]");

  if (change) {
    changeCartQuantity(
      change.dataset.productId,
      Number(change.dataset.cartChange)
    );
  }

  if (remove) removeFromCart(remove.dataset.cartRemove);
});

/* CART AND CHECKOUT MODALS */

$("cartButton")?.addEventListener("click", () => {
  showElement("cartOverlay");
  showElement("cartPanel");
});

function closeCart() {
  hideElement("cartOverlay");
  hideElement("cartPanel");
}

$("closeCart")?.addEventListener("click", closeCart);
$("cartOverlay")?.addEventListener("click", closeCart);

$("checkoutButton")?.addEventListener("click", () => {
  if (currentReceiptToken) {
    showElement("paymentModal");
    return notify("ابتدا رسید سفارش قبلی را ارسال کنید.", "error");
  }

  if (!cart.length) {
    return notify("سبد خرید شما خالی است.", "error");
  }

  closeCart();

  if ($("checkoutTotal")) {
    $("checkoutTotal").textContent = money(getCartTotal());
  }

  showElement("checkoutModal");
});

$("closeCheckout")?.addEventListener("click", () => {
  hideElement("checkoutModal");
});

$("checkoutModal")?.addEventListener("click", event => {
  if (event.target === $("checkoutModal")) {
    hideElement("checkoutModal");
  }
});

/* TELEGRAM ORDER NOTIFICATION */

async function notifyNewOrder(orderId, token) {
  if (!orderId || !token) return false;

  try {
    const response = await fetch(
      `${SUPABASE_URL}/functions/v1/notify-new-order`,
      {
        method: "POST",
        mode: "cors",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`
        },
        body: JSON.stringify({ order_id: orderId, token })
      }
    );

    const body = await response.text();
    let result = {};

    try {
      result = body ? JSON.parse(body) : {};
    } catch {
      result = { raw: body };
    }

    if (!response.ok) {
      console.error("Telegram notification:", response.status, result);
      return false;
    }

    console.info("Telegram notification response:", result);
    return true;

  } catch (error) {
    console.error("Telegram request:", error);
    return false;
  }
}

/* CHECKOUT AND ORDER CREATION */

$("checkoutForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  if (isSubmittingOrder) return;

  if (currentReceiptToken) {
    showElement("paymentModal");
    return notify("ابتدا رسید سفارش قبلی را ارسال کنید.", "error");
  }

  if (!cart.length) {
    return notify("سبد خرید خالی است.", "error");
  }

  const button = $("submitOrderButton");
  isSubmittingOrder = true;
  setLoading(button, true, "در حال ثبت سفارش...");

  try {
    const customerName = $("customerName")?.value.trim() || "";
    const phone = $("customerPhone")?.value.trim() || "";
    const province = $("customerProvince")?.value.trim() || "";
    const city = $("customerCity")?.value.trim() || "";
    const address = $("customerAddress")?.value.trim() || "";
    const postalCode = $("customerPostalCode")?.value.trim() || "";

    if (!customerName || !phone || !province || !city || !address) {
      throw new Error("لطفاً نام، شماره تماس، استان، شهر و آدرس را وارد کنید.");
    }

    const items = cart.map(item => ({
      product_id: item.product_id,
      quantity: Number(item.quantity),
      ...(item.color_id ? { color_id: item.color_id } : {})
    }));

    const { data, error } = await db.rpc(
      "create_order_with_receipt_token",
      {
        p_customer_name: customerName,
        p_phone: phone,
        p_province: province,
        p_city: city,
        p_address: address,
        p_postal_code: postalCode,
        p_items: items
      }
    );

    if (error) throw error;

    currentOrderId = data?.order_id || null;
    currentReceiptToken = data?.receipt_token || null;

    if (!currentOrderId || !currentReceiptToken) {
      throw new Error("اطلاعات امنیتی سفارش دریافت نشد.");
    }

    void notifyNewOrder(currentOrderId, currentReceiptToken);

    if ($("receiptFile")) {
      $("receiptFile").disabled = false;
      $("receiptFile").value = "";
    }

    if ($("uploadReceiptButton")) {
      $("uploadReceiptButton").disabled = false;
    }

    cart = [];
    saveCart();
    updateCart();

    $("checkoutForm").reset();
    hideElement("checkoutModal");

    await loadPaymentDetails();
    showElement("paymentModal");

    notify("سفارش ثبت شد. پس از پرداخت، تصویر رسید را ارسال کنید.");

    await loadProducts();

  } catch (error) {
    console.error("Create order:", error);
    notify(error.message || "ثبت سفارش انجام نشد.", "error");

  } finally {
    isSubmittingOrder = false;
    setLoading(button, false);
  }
});

/* PAYMENT DETAILS */

async function loadPaymentDetails() {
  const box = $("paymentDetails");
  if (!box) return;

  box.innerHTML = "<p>در حال دریافت اطلاعات پرداخت...</p>";

  const { data, error } = await db.rpc("get_public_payment_settings");

  if (error) {
    console.error("Payment settings:", error);
    box.innerHTML =
      '<p class="empty-message">دریافت اطلاعات پرداخت ناموفق بود.</p>';
    return;
  }

  currentPaymentSettings = Array.isArray(data) ? data[0] : data;
  const settings = currentPaymentSettings || {};

  box.innerHTML = `
    <div class="payment-info">
      <p><strong>فروشگاه:</strong>
        ${escapeHTML(settings.store_name || "GILDA SHOP")}</p>

      <p><strong>بانک:</strong>
        ${escapeHTML(settings.bank_name || "ثبت نشده")}</p>

      <p><strong>شماره کارت:</strong></p>

      <strong class="card-number">
        ${escapeHTML(formatCardNumber(
          settings.card_number || "شماره کارت ثبت نشده"
        ))}
      </strong>

      <p><strong>صاحب حساب:</strong>
        ${escapeHTML(settings.account_holder || "ثبت نشده")}</p>

      <p>${escapeHTML(settings.payment_note || "")}</p>

      <p><strong>شماره سفارش:</strong>
        ${escapeHTML(currentOrderId || "")}</p>
    </div>

    <p class="payment-warning">
      لطفاً پس از واریز، تصویر رسید را ارسال کنید.
    </p>
  `;
}

$("closePayment")?.addEventListener("click", () => {
  hideElement("paymentModal");
});

$("paymentModal")?.addEventListener("click", event => {
  if (event.target === $("paymentModal")) {
    hideElement("paymentModal");
  }
});

/* PAYMENT RECEIPT UPLOAD */

$("uploadReceiptButton")?.addEventListener("click", async () => {
  const button = $("uploadReceiptButton");
  const file = $("receiptFile")?.files?.[0];

  if (isUploadingReceipt) return;

  if (!currentOrderId || !currentReceiptToken) {
    return notify(
      "اطلاعات سفارش معتبر نیست. با فروشگاه تماس بگیرید.",
      "error"
    );
  }

  if (!file) {
    return notify("ابتدا تصویر رسید را انتخاب کنید.", "error");
  }

  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

  if (!allowedTypes.includes(file.type)) {
    return notify("فرمت تصویر باید JPG، PNG یا WEBP باشد.", "error");
  }

  if (!file.size || file.size > 5 * 1024 * 1024) {
    return notify("حجم تصویر باید حداکثر ۵ مگابایت باشد.", "error");
  }

  isUploadingReceipt = true;
  setLoading(button, true, "در حال ارسال رسید...");

  try {
    const formData = new FormData();
    formData.append("order_id", currentOrderId);
    formData.append("token", currentReceiptToken);
    formData.append("file", file);

    const response = await fetch(
      `${SUPABASE_URL}/functions/v1/upload-payment-receipt`,
      {
        method: "POST",
        headers: { apikey: SUPABASE_KEY },
        body: formData
      }
    );

    let result = {};

    try {
      result = await response.json();
    } catch {
      throw new Error("پاسخ سرور برای ارسال رسید معتبر نیست.");
    }

    if (!response.ok || !result.success) {
      throw new Error(result.error || "ارسال رسید ناموفق بود.");
    }

    currentReceiptToken = null;
    currentOrderId = null;

    if ($("receiptFile")) {
      $("receiptFile").value = "";
      $("receiptFile").disabled = true;
    }

    hideElement("paymentModal");
    notify("رسید با موفقیت ارسال شد. منتظر بررسی مدیریت باشید.");

  } catch (error) {
    console.error("Receipt upload:", error);
    notify(error.message || "ارسال رسید ناموفق بود.", "error");

  } finally {
    isUploadingReceipt = false;
    setLoading(button, false);
  }
});

/* ADMIN AUTHENTICATION */

async function verifyAdminAccess() {
  const { data, error } = await db.rpc("is_admin");

  if (error) {
    console.error("Admin check:", error);
    return false;  }

  return data === true;
}

async function openAdminPanel() {
  try {
    const { data, error } = await db.auth.getSession();
    if (error) throw error;

    if (!data?.session) {
      showLogin();
      return;
    }

    currentUser = data.session.user;

    if (!(await verifyAdminAccess())) {
      showLogin("شما دسترسی مدیریت ندارید.");
      return;
    }

    showDashboard();

    await Promise.all([
      loadAdminProducts(),
      loadAdminOrders(),
      loadAdminSettings()
    ]);

  } catch (error) {
    console.error("Open admin:", error);
    notify("خطا در باز کردن پنل مدیریت.", "error");
  }
}

window.openAdminPanel = openAdminPanel;

$("adminAccessButton")?.addEventListener("click", openAdminPanel);

$("loginForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  const form = $("loginForm");
  const button = form.querySelector('button[type="submit"]');

  const email = $("adminEmail")?.value.trim() || "";
  const password = $("adminPassword")?.value || "";

  if (!email || !password) {
    return setMessage(
      "loginMessage",
      "ایمیل و رمز عبور را وارد کنید.",
      true
    );
  }

  setLoading(button, true, "در حال ورود...");
  setMessage("loginMessage", "");

  try {
    const { data, error } = await db.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    currentUser = data.user;

    if (!(await verifyAdminAccess())) {
      await db.auth.signOut();
      currentUser = null;
      throw new Error("این حساب دسترسی مدیریت ندارد.");
    }

    notify("ورود موفقیت‌آمیز بود.");
    await openAdminPanel();

  } catch (error) {
    console.error("Admin login:", error);

    setMessage(
      "loginMessage",
      error.message || "ورود ناموفق بود.",
      true
    );

  } finally {
    setLoading(button, false);
  }
});

$("logoutButton")?.addEventListener("click", async () => {
  const { error } = await db.auth.signOut();

  if (error) {
    return notify("خروج ناموفق بود.", "error");
  }

  currentUser = null;
  showStore();
  notify("با موفقیت خارج شدید.");
});

db.auth.onAuthStateChange((event, session) => {
  currentUser = session?.user || null;

  if (event === "SIGNED_OUT") {
    hideElement("adminDashboard");
  }
});

/* ADMIN TABS */

document.querySelectorAll(".admin-tab").forEach(tab => {
  tab.addEventListener("click", async function () {
    const target = this.dataset.tab;

    document.querySelectorAll(".admin-tab")
      .forEach(item => item.classList.remove("active"));

    document.querySelectorAll(".admin-section")
      .forEach(section => {
        section.classList.remove("active");
        section.style.display = "none";
      });

    this.classList.add("active");

    const section = $(target);

    if (section) {
      section.classList.add("active");
      section.style.display = "block";
    }

    if (target === "productsAdmin") await loadAdminProducts();
    if (target === "ordersAdmin") await loadAdminOrders();
    if (target === "settingsAdmin") await loadAdminSettings();
  });
});/* ADMIN PRODUCTS LIST */

async function loadAdminProducts() {
  const box = $("adminProductsList");
  if (!box) return;

  box.innerHTML = "در حال دریافت محصولات...";

  try {
    const { data, error } = await db
      .from("products")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    if (!data?.length) {
      box.innerHTML = "هنوز محصولی ثبت نشده است.";
      return;
    }

    box.innerHTML = data.map(product => `
      <div class="admin-product-item">
        <div class="admin-product-info">
          <strong>${escapeHTML(product.name)}</strong>
          <p>${money(product.price_toman)}</p>
          <small>موجودی: ${Number(product.stock) || 0}</small>
          <small>
            ${
              product.is_active
                ? "فعال"
                : "غیرفعال / حذف‌شده از فروشگاه"
            }
          </small>
        </div>

        <div class="admin-product-actions">
          <button onclick="editProduct('${escapeHTML(product.id)}')">
            ویرایش
          </button>

          <button onclick="toggleProductStatus(
            '${escapeHTML(product.id)}',
            ${!product.is_active}
          )">
            ${product.is_active ? "غیرفعال کردن" : "فعال کردن"}
          </button>

          <button onclick="deleteProduct('${escapeHTML(product.id)}')">
            حذف
          </button>
        </div>
      </div>
    `).join("");

  } catch (error) {
    console.error("Admin products:", error);
    box.innerHTML = "خطا در دریافت محصولات.";
  }
}

window.loadAdminProducts = loadAdminProducts;

/* ADMIN ORDERS */

async function loadAdminOrders() {
  const box = $("adminOrdersList");
  if (!box) return;

  box.innerHTML = "در حال دریافت سفارش‌ها...";

  try {
    const { data, error } = await db
      .from("orders")
      .select(`
        *,
        order_items(
          id,
          product_name,
          unit_price_toman,
          quantity,
          color_name,
          color_hex
        )
      `)
      .order("created_at", { ascending: false });

    if (error) throw error;

    if (!data?.length) {
      box.innerHTML = "هنوز سفارشی ثبت نشده است.";
      return;
    }

    const labels = {
      pending: "در انتظار پرداخت",
      awaiting_payment_review: "در انتظار بررسی رسید",
      payment_rejected: "رسید رد شده",
      confirmed: "تأیید شده",
      shipped: "ارسال شده",
      delivered: "تحویل داده شده",
      cancelled: "لغو شده"
    };

    box.innerHTML = data.map(order => {
      const items = (order.order_items || [])
        .map(item => `
          <li>
            ${escapeHTML(item.product_name)}
            × ${Number(item.quantity)}

            ${
              item.color_name
                ? `— رنگ:
                    ${
                      item.color_hex
                        ? `<i class="gilda-color-dot"
                            style="background:${escapeHTML(item.color_hex)}"></i>`
                        : ""
                    }
                    ${escapeHTML(item.color_name)}`
                : ""
            }

            — ${money(item.unit_price_toman)}
          </li>
        `).join("");

      const receiptButton =
        order.receipt_path &&
        !order.receipt_path.startsWith("uploading:")
          ? `<button onclick="viewReceipt('${escapeHTML(order.id)}')">
               مشاهده رسید
             </button>`
          : "";

      return `
        <div class="admin-order-item">
          <h3>سفارش ${escapeHTML(order.id)}</h3>

          <p>نام مشتری: ${escapeHTML(order.customer_name || "")}</p>
          <p>شماره تماس: ${escapeHTML(order.phone || "")}</p>
          <p>استان: ${escapeHTML(order.province || "")}</p>
          <p>شهر: ${escapeHTML(order.city || "")}</p>
          <p>آدرس: ${escapeHTML(order.address || "")}</p>
          <p>کد پستی: ${escapeHTML(order.postal_code || "")}</p>
          <p>مبلغ: ${money(order.total_toman)}</p>

          <p>
            وضعیت:
            ${escapeHTML(labels[order.status] || order.status)}
          </p>

          <ul>${items}</ul>

          ${receiptButton}

          <label for="status-${escapeHTML(order.id)}">
            تغییر وضعیت سفارش
          </label>

          <select
            id="status-${escapeHTML(order.id)}"
            onchange="updateOrderStatus(
              '${escapeHTML(order.id)}',
              this.value
            )"
          >
            ${
              Object.entries(labels).map(([value, label]) => `
                <option value="${value}"
                  ${order.status === value ? "selected" : ""}>
                  ${label}
                </option>
              `).join("")
            }
          </select>
        </div>
      `;
    }).join("");

  } catch (error) {
    console.error("Admin orders:", error);
    box.innerHTML = "خطا در دریافت سفارش‌ها.";
  }
}

window.loadAdminOrders = loadAdminOrders;

/* ORDER STATUS */

async function updateOrderStatus(id, status) {
  const allowed = [
    "pending",
    "awaiting_payment_review",
    "payment_rejected",
    "confirmed",
    "shipped",
    "delivered",
    "cancelled"
  ];

  if (!allowed.includes(status)) {
    return notify("وضعیت سفارش معتبر نیست.", "error");
  }

  try {
    const { data, error } = await db
      .from("orders")
      .update({ status })
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      throw new Error(
        "وضعیت سفارش تغییر نکرد؛ دسترسی مدیریت را بررسی کنید."
      );
    }

    await loadAdminOrders();
    notify("وضعیت سفارش به‌روزرسانی شد.");

  } catch (error) {
    console.error("Update order status:", error);
    notify(error.message || "تغییر وضعیت سفارش ناموفق بود.", "error");
  }
}

/* VIEW RECEIPT */

async function viewReceipt(id) {
  try {
    const { data, error } = await db
      .from("orders")
      .select("receipt_path")
      .eq("id", id)
      .single();

    if (error) throw error;

    if (
      !data?.receipt_path ||
      data.receipt_path.startsWith("uploading:")
    ) {
      throw new Error("رسید برای این سفارش موجود نیست.");
    }

    const { data: signed, error: signedError } = await db.storage
      .from("payment-receipts")
      .createSignedUrl(data.receipt_path, 300);

    if (signedError) throw signedError;

    if (!signed?.signedUrl) {
      throw new Error("لینک مشاهده رسید دریافت نشد.");
    }

    window.open(
      signed.signedUrl,
      "_blank",
      "noopener,noreferrer"
    );

  } catch (error) {
    console.error("View receipt:", error);
    notify(error.message || "نمایش رسید ناموفق بود.", "error");
  }
}

window.updateOrderStatus = updateOrderStatus;
window.viewReceipt = viewReceipt;

/* ADMIN SETTINGS */

async function loadAdminSettings() {
  try {
    const { data, error } = await db
      .from("store_settings")
      .select("*")
      .eq("id", "main")
      .single();

    if (error) throw error;

    const fields = {
      settingStoreName: data.store_name,
      settingBankName: data.bank_name,
      settingCardNumber: data.card_number,
      settingAccountHolder: data.account_holder,
      settingPaymentNote: data.payment_note
    };

    Object.entries(fields).forEach(([id, value]) => {
      if ($(id)) $(id).value = value || "";
    });

  } catch (error) {
    console.error("Load settings:", error);
    notify("دریافت تنظیمات فروشگاه ناموفق بود.", "error");
  }
}

window.loadAdminSettings = loadAdminSettings;

$("settingsForm")?.addEventListener("submit", async event => {
  event.preventDefault();

  const form = $("settingsForm");
  const button = form.querySelector('button[type="submit"]');

  const settings = {
    id: "main",
    store_name: $("settingStoreName")?.value.trim() || "",
    bank_name: $("settingBankName")?.value.trim() || "",
    card_number: $("settingCardNumber")?.value.trim() || "",
    account_holder: $("settingAccountHolder")?.value.trim() || "",
    payment_note: $("settingPaymentNote")?.value.trim() || "",
    updated_at: new Date().toISOString()
  };

  setLoading(button, true, "در حال ذخیره...");

  try {
    const { error } = await db
      .from("store_settings")
      .upsert(settings, { onConflict: "id" });

    if (error) throw error;

    setMessage("settingsMessage", "تنظیمات با موفقیت ذخیره شد.");
    notify("تنظیمات فروشگاه ذخیره شد.");

  } catch (error) {
    console.error("Save settings:", error);

    setMessage(
      "settingsMessage",
      error.message || "ذخیره تنظیمات ناموفق بود.",
      true
    );

  } finally {
    setLoading(button, false);
  }
});/* PRODUCT COLOR EDITOR */

function ensureColorEditor() {
  const form = $("productForm");
  if (!form || $("gildaColorEditor")) return;

  const editor = document.createElement("div");

  editor.id = "gildaColorEditor";
  editor.className = "gilda-colors-admin";

  editor.innerHTML = `
    <h3>مدیریت رنگ‌بندی محصول</h3>
    <div id="gildaColorRows"></div>

    <button type="button"
      class="gilda-add-color"
      id="gildaAddColor">
      + افزودن رنگ جدید
    </button>

    <p class="gilda-color-note">
      برای هر رنگ، نام، کد رنگ و موجودی همان رنگ را وارد کنید.
      موجودی کل محصول از مجموع موجودی رنگ‌ها محاسبه می‌شود.
      رنگ‌هایی که در سفارش استفاده شده‌اند حذف نمی‌شوند؛
      موجودی آن‌ها را صفر کنید.
    </p>
  `;

  const description = $("productDescription");

  if (description?.parentElement) {
    description.parentElement.insertAdjacentElement("afterend", editor);
  } else {
    form.appendChild(editor);
  }

  $("gildaAddColor")?.addEventListener("click", () => {
    addAdminColorRow();
  });

  renderAdminColorRows();
}

function addAdminColorRow(color = {}) {
  adminColorRows.push({
    id: color.id || null,
    name: color.name || "",
    hex_color: color.hex_color || "#000000",
    stock: Number(color.stock || 0)
  });

  renderAdminColorRows();
}

function renderAdminColorRows() {
  const box = $("gildaColorRows");
  if (!box) return;

  box.innerHTML = adminColorRows.map((color, index) => `
    <div class="gilda-color-row">
      <input type="text"
        data-color-name="${index}"
        value="${escapeHTML(color.name)}"
        placeholder="نام رنگ">

      <input type="color"
        data-color-hex="${index}"
        value="${
          /^#[0-9a-fA-F]{6}$/.test(color.hex_color)
            ? color.hex_color
            : "#000000"
        }"
        aria-label="کد رنگ">

      <input type="number"
        min="0"
        step="1"
        data-color-stock="${index}"
        value="${Number(color.stock)}"
        placeholder="موجودی">

      <button type="button" data-color-remove="${index}">
        ${color.id ? "صفرکردن" : "حذف"}
      </button>
    </div>
  `).join("");

  box.querySelectorAll("[data-color-name]").forEach(input => {
    input.addEventListener("input", () => {
      adminColorRows[Number(input.dataset.colorName)].name = input.value;
    });
  });

  box.querySelectorAll("[data-color-hex]").forEach(input => {
    input.addEventListener("input", () => {
      adminColorRows[Number(input.dataset.colorHex)].hex_color = input.value;
    });
  });

  box.querySelectorAll("[data-color-stock]").forEach(input => {
    input.addEventListener("input", () => {
      adminColorRows[Number(input.dataset.colorStock)].stock =
        Number(input.value);
    });
  });

  box.querySelectorAll("[data-color-remove]").forEach(button => {
    button.addEventListener("click", () => {
      const index = Number(button.dataset.colorRemove);

      if (adminColorRows[index]?.id) {
        adminColorRows[index].stock = 0;
      } else {
        adminColorRows.splice(index, 1);
      }

      renderAdminColorRows();
    });
  });
}

async function saveAdminColors(productId) {
  const rows = adminColorRows
    .map(color => ({
      ...color,
      name: String(color.name || "").trim(),
      stock: Number(color.stock)
    }))
    .filter(color => color.name);

  const names = rows.map(
    color => color.name.toLocaleLowerCase("fa")
  );

  if (new Set(names).size !== names.length) {
    throw new Error("نام رنگ‌ها نباید تکراری باشد.");
  }

  rows.forEach(color => {
    if (!Number.isInteger(color.stock) || color.stock < 0) {
      throw new Error(
        "موجودی هر رنگ باید عدد صحیح و صفر یا بیشتر باشد."
      );
    }

    if (!/^#[0-9a-fA-F]{6}$/.test(color.hex_color)) {
      throw new Error(`کد رنگ «${color.name}» معتبر نیست.`);
    }
  });

  if (!rows.length) return 0;

  const payload = rows.map((color, index) => ({
    ...(color.id ? { id: color.id } : {}),
    product_id: productId,
    name: color.name,
    hex_color: color.hex_color,
    stock: color.stock,
    sort_order: index
  }));  const { error } = await db
    .from("product_colors")
    .upsert(payload, { onConflict: "id" });

  if (error) throw error;

  return rows.reduce((sum, color) => sum + color.stock, 0);
}

ensureColorEditor();

/* SAVE PRODUCT - MULTI IMAGE APPEND */

$("productForm")?.addEventListener("submit", async event => {
  event.preventDefault();
  event.stopImmediatePropagation();

  const form = $("productForm");
  const button = form.querySelector('button[type="submit"]');

  const existingId = $("productId")?.value || "";
  const name = $("productName")?.value.trim() || "";
  const category = $("productCategory")?.value || "";
  const price = Number($("productPrice")?.value);
  const manualStock = Number($("productStock")?.value);
  const description = $("productDescription")?.value.trim() || "";

  const files = getSelectedProductFiles($("productImage"));

  if (
    !name ||
    !category ||
    !Number.isFinite(price) ||
    price <= 0 ||
    !Number.isInteger(manualStock) ||
    manualStock < 0
  ) {
    return setMessage(
      "productMessage",
      "اطلاعات محصول را به‌درستی وارد کنید.",
      true
    );
  }

  const namedColors = adminColorRows.filter(
    color => String(color.name || "").trim()
  );

  for (const color of namedColors) {
    if (
      !Number.isInteger(Number(color.stock)) ||
      Number(color.stock) < 0
    ) {
      return setMessage(
        "productMessage",
        "موجودی رنگ باید عدد صحیح و صفر یا بیشتر باشد.",
        true
      );
    }
  }

  setLoading(button, true, "در حال ذخیره محصول و تصاویر...");

  try {
    let existingPaths = [];

    // دریافت تصاویر قبلی در حالت ویرایش
    if (existingId) {
      const { data: currentProduct, error } = await db
        .from("products")
        .select("image_urls,image_url")
        .eq("id", existingId)
        .single();

      if (error) throw error;

      existingPaths = Array.isArray(currentProduct.image_urls)
        ? currentProduct.image_urls.filter(Boolean)
        : [];

      if (
        currentProduct.image_url &&
        !existingPaths.includes(currentProduct.image_url)
      ) {
        existingPaths.unshift(currentProduct.image_url);
      }

      existingPaths = [...new Set(existingPaths)];
    }

    if (existingPaths.length + files.length > 10) {
      throw new Error(
        `این محصول ${existingPaths.length} عکس دارد. حداکثر ${
          10 - existingPaths.length
        } عکس جدید می‌توانید اضافه کنید.`
      );
    }

    const productData = {
      name,
      category,
      price_toman: price,
      stock: namedColors.length
        ? namedColors.reduce(
            (sum, color) => sum + Number(color.stock),
            0
          )
        : manualStock,
      description
    };

    // افزودن عکس‌های تازه به انتهای تصاویر قبلی
    if (files.length) {
      const uploaded = [];

      for (const file of files) {
        uploaded.push(await uploadProductImage(file));
      }

      const allImages = [
        ...new Set([...existingPaths, ...uploaded])
      ].slice(0, 10);

      productData.image_urls = allImages;
      productData.image_url = allImages[0] || null;
    }

    let productId = existingId;

    if (existingId) {
      const { data, error } = await db
        .from("products")
        .update(productData)
        .eq("id", existingId)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new Error(
          "محصول ویرایش نشد؛ دسترسی مدیریت را بررسی کنید."
        );
      }

    } else {
      productData.is_active = true;

      const { data, error } = await db
        .from("products")
        .insert(productData)
        .select("id")
        .single();

      if (error) throw error;
      productId = data.id;
    }

    if (namedColors.length) {
      await saveAdminColors(productId);
    }

    form.reset();
    clearProductImageSelection();

    if ($("productId")) $("productId").value = "";

    if ($("existingImages")) {
      $("existingImages").innerHTML = "";
    }

    if ($("cancelEdit")) {
      $("cancelEdit").style.display = "none";
    }

    adminColorRows = [];
    renderAdminColorRows();

    setMessage(
      "productMessage",
      "محصول و تصاویر با موفقیت ذخیره شدند."
    );

    notify("محصول و تصاویر ذخیره شدند.");

    await Promise.all([
      loadAdminProducts(),
      loadProducts()
    ]);

  } catch (error) {
    console.error("Save product/colors:", error);

    setMessage(
      "productMessage",
      error.message || "ذخیره محصول ناموفق بود.",
      true
    );

  } finally {
    setLoading(button, false);
  }
}, true);/* EDIT PRODUCT */

async function editProduct(id) {
  try {
    ensureColorEditor();

    const { data, error } = await db
      .from("products")
      .select("*")
      .eq("id", id)
      .single();

    if (error) throw error;

    $("productId").value = data.id;
    $("productName").value = data.name || "";
    $("productCategory").value = data.category || "";
    $("productPrice").value = data.price_toman ?? "";
    $("productStock").value = data.stock ?? 0;
    $("productDescription").value = data.description || "";

    clearProductImageSelection();

    const urls = await productImages(data);

    if ($("existingImages")) {
      $("existingImages").innerHTML = urls.map(url => `
        <img src="${escapeHTML(url)}" alt="تصویر فعلی">
      `).join("");
    }

    const { data: colors, error: colorError } = await db
      .from("product_colors")
      .select("*")
      .eq("product_id", id)
      .order("sort_order", { ascending: true });

    if (colorError) throw colorError;

    adminColorRows = (colors || []).map(color => ({
      id: color.id,
      name: color.name,
      hex_color: color.hex_color || "#000000",
      stock: Number(color.stock)
    }));

    renderAdminColorRows();

    if ($("cancelEdit")) {
      $("cancelEdit").style.display = "inline-block";
    }

    $("productForm")?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });

  } catch (error) {
    console.error("Edit product:", error);
    notify(error.message || "دریافت اطلاعات محصول ناموفق بود.", "error");
  }
}

window.editProduct = editProduct;

$("cancelEdit")?.addEventListener("click", () => {
  adminColorRows = [];
  renderAdminColorRows();

  if ($("productId")) $("productId").value = "";

  if ($("existingImages")) {
    $("existingImages").innerHTML = "";
  }

  if ($("cancelEdit")) {
    $("cancelEdit").style.display = "none";
  }

  $("productForm")?.reset();
  clearProductImageSelection();
  setMessage("productMessage", "");
});

/* PRODUCT ACTIVE / INACTIVE */

async function toggleProductStatus(id, active) {
  try {
    const { data, error } = await db
      .from("products")
      .update({ is_active: Boolean(active) })
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      throw new Error(
        "وضعیت محصول تغییر نکرد؛ دسترسی مدیریت را بررسی کنید."
      );
    }

    await Promise.all([
      loadAdminProducts(),
      loadProducts()
    ]);

    notify("وضعیت محصول تغییر کرد.");

  } catch (error) {
    console.error("Toggle product:", error);
    notify(error.message || "تغییر وضعیت محصول ناموفق بود.", "error");
  }
}

window.toggleProductStatus = toggleProductStatus;

/* DELETE PRODUCT */

async function deleteProduct(id) {
  if (!id) {
    return notify("شناسه محصول معتبر نیست.", "error");
  }

  const confirmed = confirm(
    "محصول از فروشگاه حذف شود؟ اگر در سفارش قبلی ثبت شده باشد، فقط از فروشگاه پنهان می‌شود تا سوابق سفارش حفظ شود."
  );

  if (!confirmed) return;

  try {
    const { data: sessionData, error: sessionError } =
      await db.auth.getSession();

    if (sessionError) throw sessionError;

    if (!sessionData?.session?.user) {
      throw new Error(
        "نشست مدیریت منقضی شده؛ دوباره وارد پنل شو."
      );
    }

    currentUser = sessionData.session.user;

    const { data: admin, error: adminError } =
      await db.rpc("is_admin");

    if (adminError) throw adminError;

    if (admin !== true) {
      throw new Error(
        "حساب واردشده دسترسی حذف محصول ندارد."
      );
    }

    const { count, error: countError } = await db
      .from("order_items")
      .select("id", { count: "exact", head: true })
      .eq("product_id", id);

    if (countError) throw countError;

    if (Number(count) > 0) {
      const { data, error } = await db
        .from("products")
        .update({ is_active: false })
        .eq("id", id)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new Error(
          "محصول غیرفعال نشد؛ دسترسی مدیریت را بررسی کنید."
        );
      }

      await Promise.all([
        loadAdminProducts(),
        loadProducts()
      ]);

      notify(
        "محصول از فروشگاه پنهان شد و سوابق سفارش حفظ شدند."
      );
      return;
    }

    const { data: deleted, error: deleteError } = await db
      .from("products")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (deleteError) {
      console.warn(
        "Physical delete failed; trying archive:",
        deleteError
      );

      const { data: archived, error: archiveError } = await db
        .from("products")
        .update({ is_active: false })
        .eq("id", id)
        .select("id")
        .maybeSingle();

      if (archiveError) throw archiveError;
      if (!archived) throw deleteError;

      await Promise.all([
        loadAdminProducts(),
        loadProducts()
      ]);

      notify(
        "حذف فیزیکی ممکن نبود؛ محصول از فروشگاه پنهان شد."
      );
      return;
    }

    if (!deleted) {
      throw new Error(
        "درخواست حذف اجرا شد اما محصول حذف نشد؛ احتمالاً محدودیت دسترسی دیتابیس وجود دارد."
      );
    }

    await Promise.all([
      loadAdminProducts(),
      loadProducts()
    ]);

    notify("محصول با موفقیت حذف شد.");

  } catch (error) {
    console.error("DELETE PRODUCT ERROR:", error);
    notify(error.message || "حذف محصول ناموفق بود.", "error");
  }
}

window.deleteProduct = deleteProduct;

/* MOBILE NAVIGATION DRAWER */

function openDrawer() {
  $("sideDrawer")?.classList.add("active");
  $("drawerBackdrop")?.classList.add("active");
  document.body.classList.add("no-scroll");
}

function closeDrawer() {
  $("sideDrawer")?.classList.remove("active");
  $("drawerBackdrop")?.classList.remove("active");
  document.body.classList.remove("no-scroll");
}

$("openMenu")?.addEventListener("click", openDrawer);
$("closeMenu")?.addEventListener("click", closeDrawer);
$("drawerBackdrop")?.addEventListener("click", closeDrawer);

document.querySelectorAll(".drawer-link").forEach(link => {
  link.addEventListener("click", closeDrawer);
});

$("drawerCart")?.addEventListener("click", () => {
  closeDrawer();
  showElement("cartOverlay");
  showElement("cartPanel");
});

$("drawerAdmin")?.addEventListener("click", () => {
  closeDrawer();
  openAdminPanel();
});

/* DYNAMIC COLOR STYLES */

const colorStyles = document.createElement("style");

colorStyles.textContent = `
.gilda-colors-admin{
  margin:18px 0;
  padding:16px;
  background:#191919;
  border:1px solid #333;
  border-radius:12px;
}

.gilda-colors-admin h3{
  margin:0 0 12px;
  color:#fff;
}

.gilda-color-row{
  display:grid;
  grid-template-columns:minmax(90px,1fr) 55px 85px 65px;
  gap:8px;
  align-items:center;
  margin:9px 0;
}

.gilda-color-row input{
  width:100%;
  min-width:0;
  padding:10px;
  background:#101010;
  color:#fff;
  border:1px solid #444;
  border-radius:8px;
}

.gilda-color-row input[type=color]{
  height:40px;
  padding:3px;
}

.gilda-color-row button,
.gilda-add-color{
  padding:9px;
  background:#292929;
  color:#fff;
  border:1px solid #555;
  border-radius:8px;
  cursor:pointer;
}

.gilda-add-color{
  background:#b91525;
  border-color:#b91525;
  margin-top:10px;
}

.gilda-color-note{
  font-size:12px;
  color:#aaa;
  line-height:1.8;
  margin-top:10px;
}

.gilda-detail-colors{
  margin:16px 0;
}

.gilda-detail-colors label{
  display:block;
  margin-bottom:8px;
  font-weight:bold;
}

.gilda-detail-colors select{
  width:100%;
  padding:12px;
  background:#171717;
  color:#fff;
  border:1px solid #444;
  border-radius:9px;
}

.gilda-color-stock{
  display:block;
  font-size:12px;
  color:#aaa;
  margin-top:7px;
}

.gilda-cart-color{
  display:block;
  color:#e32636;
  font-size:12px;
  margin-top:5px;
}

.gilda-color-dot{
  display:inline-block;
  width:13px;
  height:13px;
  border-radius:50%;
  border:1px solid #888;
  vertical-align:middle;
  margin-left:5px;
}

@media(max-width:480px){
  .gilda-color-row{
    grid-template-columns:minmax(70px,1fr) 42px 65px 55px;
    gap:5px;
  }

  .gilda-color-row input{
    padding:8px;
    font-size:12px;
  }
}
`;

document.head.appendChild(colorStyles);

/* GLOBAL ERROR LOGGING */

window.addEventListener("unhandledrejection", event => {
  console.error("Unhandled rejection:", event.reason);
});

window.addEventListener("error", event => {
  console.error("Application error:", event.error);
});

/* INITIALIZATION */

async function initializeApp() {
  try {
    loadCart();
    await loadProducts();

    const { data, error } = await db.auth.getSession();
    if (error) throw error;

    currentUser = data?.session?.user || null;

    [
      "adminLogin",
      "adminDashboard",
      "cartOverlay",
      "cartPanel",
      "checkoutModal",
      "paymentModal",
      "productModal"
    ].forEach(hideElement);

    if ($("receiptFile")) {
      $("receiptFile").disabled = true;
    }

    if ($("uploadReceiptButton")) {
      $("uploadReceiptButton").disabled = true;
    }

    document.querySelectorAll(".admin-section").forEach(section => {
      section.style.display =
        section.classList.contains("active") ? "block" : "none";
    });

    showStore();
    ensureColorEditor();

    console.log("GILDA SHOP initialized successfully.");

  } catch (error) {
    console.error("Initialization:", error);
    notify("بارگذاری فروشگاه با مشکل مواجه شد.", "error");
  }
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    initializeApp,
    { once: true }
  );
} else {
  initializeApp();
}
