"use strict";

const SUPABASE_URL = "https://uxigmkbctofiezcfvcyq.supabase.co";
const SUPABASE_KEY = "sb_publishable_IjnHzzq4DqQl34qQwBmjsA_O-ncAcmn";

if (!window.supabase) throw new Error("Supabase library not loaded.");
const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = id => document.getElementById(id);
const money = v => Number(v || 0).toLocaleString("fa-IR") + " تومان";
const escapeHTML = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]));

function notify(message,type="success"){
  const t=$("toast"); if(!t){console.log(message);return;}
  t.textContent=message;t.className="toast show"+(type==="error"?" error":"");
  clearTimeout(notify.timer);notify.timer=setTimeout(()=>t.classList.remove("show","error"),3500);
}
function setMessage(id,message,error=false){
  const el=$(id);if(!el)return;el.textContent=message;el.style.color=error?"#ff5555":"#65c98b";
}
function setLoading(btn,loading,label="لطفاً صبر کنید..."){
  if(!btn)return;
  if(loading){btn.dataset.oldText=btn.textContent;btn.textContent=label;btn.disabled=true;}
  else{btn.textContent=btn.dataset.oldText||btn.textContent;delete btn.dataset.oldText;btn.disabled=false;}
}
function showElement(id){
  const el=$(id);if(!el)return;el.classList.remove("hidden");
  if(el.classList.contains("admin-page")||el.classList.contains("overlay")||el.classList.contains("modal-overlay")||el.classList.contains("cart-panel"))el.classList.add("active");
}
function hideElement(id){
  const el=$(id);if(!el)return;el.classList.add("hidden");el.classList.remove("active");
}
function formatCardNumber(v){return String(v||"").replace(/\D/g,"").replace(/(\d{4})(?=\d)/g,"$1 ").trim();}

let products=[],cart=[],currentCategory="all",currentUser=null;
let currentOrderId=null,currentReceiptToken=null,currentPaymentSettings=null;
let isSubmittingOrder=false,isUploadingReceipt=false;
let selectedDetailProduct=null,detailImageIndex=0;
const CART_STORAGE_KEY="gilda_shop_cart";

function loadCart(){
  try{
    const saved=JSON.parse(localStorage.getItem(CART_STORAGE_KEY)||"[]");
    cart=Array.isArray(saved)?saved.filter(i=>i&&i.product_id&&Number.isInteger(Number(i.quantity))&&Number(i.quantity)>0):[];
  }catch(e){console.error(e);cart=[];}
}
function saveCart(){try{localStorage.setItem(CART_STORAGE_KEY,JSON.stringify(cart));}catch(e){console.error(e);notify("ذخیره سبد خرید انجام نشد.","error");}}

function showStore(){
  hideElement("adminLogin");hideElement("adminDashboard");
  $("storePage")?.classList.remove("hidden");
  document.querySelector(".header")?.classList.remove("hidden");
  document.querySelector(".footer")?.classList.remove("hidden");
  window.scrollTo({top:0,behavior:"smooth"});
}
function showLogin(message=""){
  $("storePage")?.classList.add("hidden");
  document.querySelector(".header")?.classList.add("hidden");
  document.querySelector(".footer")?.classList.add("hidden");
  hideElement("adminDashboard");showElement("adminLogin");
  setMessage("loginMessage",message,Boolean(message));
}
function showDashboard(){
  $("storePage")?.classList.add("hidden");
  document.querySelector(".header")?.classList.add("hidden");
  document.querySelector(".footer")?.classList.add("hidden");
  hideElement("adminLogin");showElement("adminDashboard");
  window.scrollTo({top:0,behavior:"smooth"});
}
window.showStore=showStore;window.showLogin=showLogin;window.showDashboard=showDashboard;

async function getProductImage(path){
  if(!path)return "";
  if(/^(https?:\/\/|data:)/i.test(path))return path;
  const {data,error}=await db.storage.from("product-images").createSignedUrl(path,3600);
  if(error){console.error(error);return "";}
  return data?.signedUrl||"";
}
function productImagePaths(p){
  let arr=Array.isArray(p.image_urls)?p.image_urls.filter(Boolean):[];
  if(!arr.length&&p.image_url)arr=[p.image_url];
  if(p.image_url&&!arr.includes(p.image_url))arr.unshift(p.image_url);
  return [...new Set(arr)];
}
async function productImages(p){
  const paths=productImagePaths(p);
  return (await Promise.all(paths.map(getProductImage))).filter(Boolean);
}
async function uploadProductImage(file){
  if(!file)return null;
  if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw new Error("فرمت تصویر باید JPG، PNG یا WEBP باشد.");
  if(!file.size||file.size>5*1024*1024)throw new Error("حجم هر تصویر باید حداکثر ۵ مگابایت باشد.");
  const ext=file.type==="image/jpeg"?"jpg":file.type==="image/png"?"png":"webp";
  const path=`products/${crypto.randomUUID()}.${ext}`;
  const {error}=await db.storage.from("product-images").upload(path,file,{cacheControl:"3600",upsert:false,contentType:file.type});
  if(error)throw error;
  return path;
}

function updateCategoryCounts(){
  const categories=["all","tshirt","hoodie","hat","belt","longsleeve","crop","sweatshirt","doros"];
  categories.forEach(cat=>{
    const count=cat==="all"?products.length:products.filter(p=>p.category===cat).length;
    const el=$("count-"+cat);if(el)el.textContent=count.toLocaleString("fa-IR");
  });
}
function filteredProducts(){
  const q=($("productSearch")?.value||"").trim().toLocaleLowerCase("fa");
  return products.filter(p=>{
    const categoryOK=currentCategory==="all"||p.category===currentCategory;
    const text=`${p.name||""} ${p.description||""}`.toLocaleLowerCase("fa");
    return categoryOK&&(!q||text.includes(q));
  });
}
async function loadProducts(){
  const grid=$("productsGrid");
  if(grid)grid.innerHTML='<div class="loading-message">در حال دریافت محصولات...</div>';
  const {data,error}=await db.from("products").select("*").eq("is_active",true).order("created_at",{ascending:false});
  if(error){console.error(error);if(grid)grid.innerHTML='<p class="empty-message">دریافت محصولات ناموفق بود.</p>';return;}
  products=data||[];
  updateCategoryCounts();
  await renderProducts();
  updateCart();
}
async function renderProducts(){
  const grid=$("productsGrid");if(!grid)return;
  const list=filteredProducts();
  if($("resultCount"))$("resultCount").textContent=`${list.length.toLocaleString("fa-IR")} محصول`;
  if(!list.length){grid.innerHTML='<p class="empty-message">محصولی با این مشخصات پیدا نشد.</p>';return;}
  grid.innerHTML="";
  for(const p of list){
    const urls=await productImages(p);
    const card=document.createElement("article");
    card.className="product-card";card.dataset.productId=p.id;
    card.innerHTML=`
      <div class="product-image">${urls[0]?`<img src="${escapeHTML(urls[0])}" alt="${escapeHTML(p.name)}" loading="lazy">`:'<div class="image-placeholder">GILDA SHOP</div>'}</div>
      <div class="product-info">
        <h3>${escapeHTML(p.name)}</h3>
        <p class="product-description">${escapeHTML(p.description||"")}</p>
        <div class="product-price">${money(p.price_toman)}</div>
        <span class="product-stock">${Number(p.stock)>0?`موجودی: ${Number(p.stock).toLocaleString("fa-IR")}`:"ناموجود"}</span>
        <button class="add-to-cart" type="button" data-add-product="${escapeHTML(p.id)}" ${Number(p.stock)<=0?"disabled":""}>${Number(p.stock)<=0?"ناموجود":"افزودن به سبد خرید"}</button>
      </div>`;
    grid.appendChild(card);
  }
}
document.querySelectorAll(".category-button").forEach(btn=>btn.addEventListener("click",async()=>{
  document.querySelectorAll(".category-button").forEach(b=>b.classList.remove("active"));
  btn.classList.add("active");currentCategory=btn.dataset.category||"all";await renderProducts();
}));
$("productSearch")?.addEventListener("input",renderProducts);
$("clearSearch")?.addEventListener("click",()=>{$("productSearch").value="";renderProducts();});

async function openProductDetail(id){
  const p=products.find(x=>String(x.id)===String(id));if(!p)return;
  selectedDetailProduct=p;detailImageIndex=0;
  const urls=await productImages(p);
  const box=$("productDetailContent");if(!box)return;
  box.innerHTML=`
    <div class="detail-layout">
      <div>
        <img id="detailMainImage" class="detail-main-image" src="${escapeHTML(urls[0]||"")}" alt="${escapeHTML(p.name)}">
        <div class="detail-thumbnails" id="detailThumbnails">
          ${urls.map((u,i)=>`<button type="button" data-image-index="${i}" class="${i===0?"active":""}"><img src="${escapeHTML(u)}" alt="تصویر ${i+1}"></button>`).join("")}
        </div>
      </div>
      <div class="detail-info">
        <span class="section-kicker">GILDA SHOP</span>
        <h2>${escapeHTML(p.name)}</h2>
        <div class="detail-price">${money(p.price_toman)}</div>
        <div class="detail-stock">${Number(p.stock)>0?`موجودی: ${Number(p.stock).toLocaleString("fa-IR")}`:"در حال حاضر ناموجود"}</div>
        <p>${escapeHTML(p.description||"توضیحاتی برای این محصول ثبت نشده است.")}</p>
        <button class="primary-button" id="detailAddToCart" ${Number(p.stock)<=0?"disabled":""}>افزودن به سبد خرید</button>
      </div>
    </div>`;
  showElement("productModal");
  $("detailThumbnails")?.addEventListener("click",e=>{
    const b=e.target.closest("[data-image-index]");if(!b)return;
    const i=Number(b.dataset.imageIndex);
    $("detailMainImage").src=urls[i];
    $("detailThumbnails").querySelectorAll("button").forEach(x=>x.classList.toggle("active",x===b));
    detailImageIndex=i;
  });
  $("detailAddToCart")?.addEventListener("click",()=>{addToCart(p.id);hideElement("productModal");},{once:true});
}
$("productsGrid")?.addEventListener("click",e=>{
  const add=e.target.closest("[data-add-product]");
  if(add){e.stopPropagation();addToCart(add.dataset.addProduct);return;}
  const card=e.target.closest("[data-product-id]");if(card)openProductDetail(card.dataset.productId);
});
$("closeProduct")?.addEventListener("click",()=>hideElement("productModal"));
$("productModal")?.addEventListener("click",e=>{if(e.target===$("productModal"))hideElement("productModal");});

function addToCart(id){
  const p=products.find(x=>String(x.id)===String(id));
  if(!p)return notify("محصول پیدا نشد.","error");
  if(Number(p.stock)<=0)return notify("این محصول موجود نیست.","error");
  const item=cart.find(x=>String(x.product_id)===String(id));
  if(item){if(Number(item.quantity)>=Number(p.stock))return notify("بیشتر از موجودی نمی‌توانید انتخاب کنید.","error");item.quantity++;}
  else cart.push({product_id:p.id,quantity:1});
  saveCart();updateCart();notify("محصول به سبد خرید اضافه شد.");
}
function changeCartQuantity(id,change){
  const item=cart.find(x=>String(x.product_id)===String(id));
  const p=products.find(x=>String(x.id)===String(id));if(!item||!p)return;
  const next=Number(item.quantity)+Number(change);
  if(next<=0)cart=cart.filter(x=>String(x.product_id)!==String(id));
  else if(next<=Number(p.stock))item.quantity=next;
  else notify("موجودی کافی نیست.","error");
  saveCart();updateCart();
}
function removeFromCart(id){cart=cart.filter(x=>String(x.product_id)!==String(id));saveCart();updateCart();}
function getCartTotal(){return cart.reduce((s,i)=>{const p=products.find(x=>String(x.id)===String(i.product_id));return s+(p?Number(p.price_toman)*Number(i.quantity):0);},0);}
function updateCart(){
  if(products.length){cart=cart.filter(i=>products.some(p=>String(p.id)===String(i.product_id)));saveCart();}
  const count=cart.reduce((s,i)=>s+Number(i.quantity),0);
  if($("cartCount"))$("cartCount").textContent=count.toLocaleString("fa-IR");
  if($("cartTotal"))$("cartTotal").textContent=money(getCartTotal());
  if($("checkoutTotal"))$("checkoutTotal").textContent=money(getCartTotal());
  const box=$("cartItems");if(!box)return;
  if(!cart.length){box.innerHTML='<p class="empty-message">سبد خرید شما خالی است.</p>';return;}
  box.innerHTML=cart.map(i=>{
    const p=products.find(x=>String(x.id)===String(i.product_id));if(!p)return "";
    return `<div class="cart-item"><div class="cart-item-info"><strong>${escapeHTML(p.name)}</strong><span>${money(p.price_toman)}</span></div><div class="cart-item-actions"><button data-cart-change="-1" data-product-id="${escapeHTML(p.id)}">−</button><span>${Number(i.quantity).toLocaleString("fa-IR")}</span><button data-cart-change="1" data-product-id="${escapeHTML(p.id)}">+</button><button data-cart-remove="${escapeHTML(p.id)}">حذف</button></div></div>`;
  }).join("");
}
$("cartItems")?.addEventListener("click",e=>{
  const c=e.target.closest("[data-cart-change]"),r=e.target.closest("[data-cart-remove]");
  if(c)changeCartQuantity(c.dataset.productId,Number(c.dataset.cartChange));
  if(r)removeFromCart(r.dataset.cartRemove);
});
$("cartButton")?.addEventListener("click",()=>{showElement("cartOverlay");showElement("cartPanel");});
function closeCart(){hideElement("cartOverlay");hideElement("cartPanel");}
$("closeCart")?.addEventListener("click",closeCart);
$("cartOverlay")?.addEventListener("click",closeCart);
$("checkoutButton")?.addEventListener("click",()=>{
  if(currentReceiptToken){showElement("paymentModal");return notify("ابتدا رسید سفارش قبلی را ارسال کنید.","error");}
  if(!cart.length)return notify("سبد خرید شما خالی است.","error");
  closeCart();$("checkoutTotal").textContent=money(getCartTotal());showElement("checkoutModal");
});
$("closeCheckout")?.addEventListener("click",()=>hideElement("checkoutModal"));
$("checkoutModal")?.addEventListener("click",e=>{if(e.target===$("checkoutModal"))hideElement("checkoutModal");});

async function notifyNewOrder(orderId,token){
  if(!orderId||!token)return false;
  try{
    const response=await fetch(`${SUPABASE_URL}/functions/v1/notify-new-order`,{
      method:"POST",mode:"cors",
      headers:{"Content-Type":"application/json","apikey":SUPABASE_KEY,"Authorization":`Bearer ${SUPABASE_KEY}`},
      body:JSON.stringify({order_id:orderId,token})
    });
    const body=await response.text();let result={};
    try{result=body?JSON.parse(body):{};}catch{result={raw:body};}
    if(!response.ok){console.error("Telegram error",response.status,result);return false;}
    console.info("Telegram notification response:",result);return true;
  }catch(e){console.error("Telegram request:",e);return false;}
}

$("checkoutForm")?.addEventListener("submit",async e=>{
  e.preventDefault();if(isSubmittingOrder)return;
  if(currentReceiptToken){showElement("paymentModal");return notify("ابتدا رسید سفارش قبلی را ارسال کنید.","error");}
  if(!cart.length)return notify("سبد خرید خالی است.","error");
  const btn=$("submitOrderButton");isSubmittingOrder=true;setLoading(btn,true,"در حال ثبت سفارش...");
  try{
    const customerName=$("customerName").value.trim(),phone=$("customerPhone").value.trim();
    const city=$("customerCity").value.trim(),address=$("customerAddress").value.trim();
    const postalCode=$("customerPostalCode").value.trim();
    if(!customerName||!phone||!address)throw new Error("لطفاً نام، شماره تماس و آدرس را وارد کنید.");
    const items=cart.map(i=>({product_id:i.product_id,quantity:Number(i.quantity)}));
    const {data,error}=await db.rpc("create_order_with_receipt_token",{
      p_customer_name:customerName,p_phone:phone,p_city:city,p_address:address,p_postal_code:postalCode,p_items:items
    });
    if(error)throw error;
    currentOrderId=data?.order_id||null;currentReceiptToken=data?.receipt_token||null;
    if(!currentOrderId||!currentReceiptToken)throw new Error("اطلاعات امنیتی سفارش دریافت نشد.");
    void notifyNewOrder(currentOrderId,currentReceiptToken);
    $("receiptFile").disabled=false;$("receiptFile").value="";
    $("uploadReceiptButton").disabled=false;
    cart=[];saveCart();updateCart();$("checkoutForm").reset();hideElement("checkoutModal");
    await loadPaymentDetails();showElement("paymentModal");
    notify("سفارش ثبت شد. پس از پرداخت، تصویر رسید را ارسال کنید.");
    await loadProducts();
  }catch(err){console.error(err);notify(err.message||"ثبت سفارش انجام نشد.","error");}
  finally{isSubmittingOrder=false;setLoading(btn,false);}
});

async function loadPaymentDetails(){
  const box=$("paymentDetails");if(!box)return;
  box.innerHTML="<p>در حال دریافت اطلاعات پرداخت...</p>";
  const {data,error}=await db.rpc("get_public_payment_settings");
  if(error){console.error(error);box.innerHTML='<p class="empty-message">دریافت اطلاعات پرداخت ناموفق بود.</p>';return;}
  currentPaymentSettings=Array.isArray(data)?data[0]:data;
  const s=currentPaymentSettings||{};
  box.innerHTML=`<div class="payment-info">
    <p><strong>فروشگاه:</strong> ${escapeHTML(s.store_name||"GILDA SHOP")}</p>
    <p><strong>بانک:</strong> ${escapeHTML(s.bank_name||"ثبت نشده")}</p>
    <p><strong>شماره کارت:</strong></p><strong class="card-number">${escapeHTML(formatCardNumber(s.card_number||"شماره کارت ثبت نشده"))}</strong>
    <p><strong>صاحب حساب:</strong> ${escapeHTML(s.account_holder||"ثبت نشده")}</p>
    <p>${escapeHTML(s.payment_note||"")}</p><p><strong>شماره سفارش:</strong> ${escapeHTML(currentOrderId||"")}</p></div>
    <p class="payment-warning">لطفاً پس از واریز، تصویر رسید را ارسال کنید.</p>`;
}
function formatCardNumber(v){return String(v||"").replace(/\D/g,"").replace(/(\d{4})(?=\d)/g,"$1 ").trim();}
$("closePayment")?.addEventListener("click",()=>hideElement("paymentModal"));
$("paymentModal")?.addEventListener("click",e=>{if(e.target===$("paymentModal"))hideElement("paymentModal");});

$("uploadReceiptButton")?.addEventListener("click",async()=>{
  const btn=$("uploadReceiptButton"),file=$("receiptFile")?.files?.[0];
  if(isUploadingReceipt)return;
  if(!currentOrderId||!currentReceiptToken)return notify("اطلاعات سفارش معتبر نیست. با فروشگاه تماس بگیرید.","error");
  if(!file)return notify("ابتدا تصویر رسید را انتخاب کنید.","error");
  if(!["image/jpeg","image/png","image/webp"].includes(file.type))return notify("فرمت تصویر باید JPG، PNG یا WEBP باشد.","error");
  if(!file.size||file.size>5*1024*1024)return notify("حجم تصویر باید حداکثر ۵ مگابایت باشد.","error");
  isUploadingReceipt=true;setLoading(btn,true,"در حال ارسال رسید...");
  try{
    const fd=new FormData();fd.append("order_id",currentOrderId);fd.append("token",currentReceiptToken);fd.append("file",file);
    const res=await fetch(`${SUPABASE_URL}/functions/v1/upload-payment-receipt`,{method:"POST",headers:{apikey:SUPABASE_KEY},body:fd});
    const result=await res.json();
    if(!res.ok||!result.success)throw new Error(result.error||"ارسال رسید ناموفق بود.");
    currentReceiptToken=null;currentOrderId=null;$("receiptFile").value="";$("receiptFile").disabled=true;
    hideElement("paymentModal");notify("رسید با موفقیت ارسال شد. منتظر بررسی مدیریت باشید.");
  }catch(err){console.error(err);notify(err.message||"ارسال رسید ناموفق بود.","error");}
  finally{isUploadingReceipt=false;setLoading(btn,false);}
});

async function verifyAdminAccess(){
  const {data,error}=await db.rpc("is_admin");if(error){console.error(error);return false;}return data===true;
}
async function openAdminPanel(){
  try{
    const {data,error}=await db.auth.getSession();if(error)throw error;
    if(!data?.session){showLogin();return;}
    currentUser=data.session.user;
    if(!(await verifyAdminAccess())){showLogin("شما دسترسی مدیریت ندارید.");return;}
    showDashboard();await Promise.all([loadAdminProducts(),loadAdminOrders(),loadAdminSettings()]);
  }catch(e){console.error(e);notify("خطا در باز کردن پنل مدیریت.","error");}
}
$("adminAccessButton")?.addEventListener("click",openAdminPanel);
$("loginForm")?.addEventListener("submit",async e=>{
  e.preventDefault();const form=$("loginForm"),btn=form.querySelector('button[type="submit"]');
  const email=$("adminEmail").value.trim(),password=$("adminPassword").value;
  if(!email||!password)return setMessage("loginMessage","ایمیل و رمز عبور را وارد کنید.",true);
  setLoading(btn,true,"در حال ورود...");setMessage("loginMessage","");
  try{
    const {data,error}=await db.auth.signInWithPassword({email,password});if(error)throw error;
    currentUser=data.user;if(!(await verifyAdminAccess())){await db.auth.signOut();currentUser=null;throw new Error("این حساب دسترسی مدیریت ندارد.");}
    notify("ورود موفقیت‌آمیز بود.");await openAdminPanel();
  }catch(err){console.error(err);setMessage("loginMessage",err.message||"ورود ناموفق بود.",true);}
  finally{setLoading(btn,false);}
});
$("logoutButton")?.addEventListener("click",async()=>{
  const {error}=await db.auth.signOut();if(error)return notify("خروج ناموفق بود.","error");
  currentUser=null;showStore();notify("با موفقیت خارج شدید.");
});
db.auth.onAuthStateChange((event,session)=>{currentUser=session?.user||null;if(event==="SIGNED_OUT")hideElement("adminDashboard");});

document.querySelectorAll(".admin-tab").forEach(tab=>tab.addEventListener("click",async function(){
  const target=this.dataset.tab;
  document.querySelectorAll(".admin-tab").forEach(x=>x.classList.remove("active"));
  document.querySelectorAll(".admin-section").forEach(x=>{x.classList.remove("active");x.style.display="none";});
  this.classList.add("active");const section=$(target);
  if(section){section.classList.add("active");section.style.display="block";}
  if(target==="productsAdmin")await loadAdminProducts();
  if(target==="ordersAdmin")await loadAdminOrders();
  if(target==="settingsAdmin")await loadAdminSettings();
}));

async function loadAdminProducts(){
  const box=$("adminProductsList");if(!box)return;box.innerHTML="در حال دریافت محصولات...";
  try{
    const {data,error}=await db.from("products").select("*").order("created_at",{ascending:false});if(error)throw error;
    if(!data?.length){box.innerHTML="هنوز محصولی ثبت نشده است.";return;}
    box.innerHTML=data.map(p=>`<div class="admin-product-item"><div class="admin-product-info"><strong>${escapeHTML(p.name)}</strong><p>${money(p.price_toman)}</p><small>موجودی: ${Number(p.stock)||0}</small><small>${p.is_active?"فعال":"غیرفعال"}</small></div><div class="admin-product-actions">
      <button onclick="editProduct('${escapeHTML(p.id)}')">ویرایش</button>
      <button onclick="toggleProductStatus('${escapeHTML(p.id)}',${!p.is_active})">${p.is_active?"غیرفعال کردن":"فعال کردن"}</button>
      <button onclick="deleteProduct('${escapeHTML(p.id)}')">حذف</button></div></div>`).join("");
  }catch(e){console.error(e);box.innerHTML="خطا در دریافت محصولات.";}
}

$("productForm")?.addEventListener("submit",async e=>{
  e.preventDefault();const form=$("productForm"),btn=form.querySelector('button[type="submit"]');
  const id=$("productId").value,name=$("productName").value.trim(),category=$("productCategory").value;
  const price=Number($("productPrice").value),stock=Number($("productStock").value);
  const description=$("productDescription").value.trim();
  const files=Array.from($("productImage").files||[]);
  if(!name||!category||!Number.isFinite(price)||price<=0||!Number.isInteger(stock)||stock<0)
    return setMessage("productMessage","اطلاعات محصول را به‌درستی وارد کنید.",true);
  if(files.length>10)return setMessage("productMessage","حداکثر ۱۰ تصویر برای هر محصول انتخاب کنید.",true);
  setLoading(btn,true,"در حال ذخیره...");
  try{
    const productData={name,category,price_toman:price,stock,description};
    if(files.length){
      const uploaded=[];
      for(const file of files)uploaded.push(await uploadProductImage(file));
      productData.image_urls=uploaded;
      productData.image_url=uploaded[0]||null;
    }
    let result;
    if(id)result=await db.from("products").update(productData).eq("id",id);
    else{productData.is_active=true;result=await db.from("products").insert(productData);}
    if(result.error)throw result.error;
    form.reset();$("productId").value="";$("existingImages").innerHTML="";$("cancelEdit").style.display="none";
    setMessage("productMessage","محصول با موفقیت ذخیره شد.");notify("محصول ذخیره شد.");
    await Promise.all([loadAdminProducts(),loadProducts()]);
  }catch(err){console.error(err);setMessage("productMessage",err.message||"ذخیره محصول ناموفق بود.",true);}
  finally{setLoading(btn,false);}
});

async function editProduct(id){
  try{
    const {data,error}=await db.from("products").select("*").eq("id",id).single();if(error)throw error;
    $("productId").value=data.id;$("productName").value=data.name||"";
    $("productCategory").value=data.category||"";$("productPrice").value=data.price_toman??"";
    $("productStock").value=data.stock??0;$("productDescription").value=data.description||"";
    $("productImage").value="";
    const urls=await productImages(data);
    $("existingImages").innerHTML=urls.map(u=>`<img src="${escapeHTML(u)}" alt="تصویر فعلی">`).join("");
    $("cancelEdit").style.display="inline-block";
    $("productForm").scrollIntoView({behavior:"smooth",block:"start"});
  }catch(e){console.error(e);notify("دریافت اطلاعات محصول ناموفق بود.","error");}
}
async function toggleProductStatus(id,active){
  try{const {error}=await db.from("products").update({is_active:Boolean(active)}).eq("id",id);if(error)throw error;
    await Promise.all([loadAdminProducts(),loadProducts()]);notify("وضعیت محصول تغییر کرد.");
  }catch(e){console.error(e);notify("تغییر وضعیت محصول ناموفق بود.","error");}
}
async function deleteProduct(id){
  if(!confirm("آیا از حذف این محصول مطمئن هستید؟"))return;
  try{const {error}=await db.from("products").delete().eq("id",id);if(error)throw error;
    await Promise.all([loadAdminProducts(),loadProducts()]);notify("محصول حذف شد.");
  }catch(e){console.error(e);notify("حذف محصول ناموفق بود.","error");}
}
window.editProduct=editProduct;window.toggleProductStatus=toggleProductStatus;window.deleteProduct=deleteProduct;
$("cancelEdit")?.addEventListener("click",()=>{
  $("productForm").reset();$("productId").value="";$("existingImages").innerHTML="";
  $("cancelEdit").style.display="none";setMessage("productMessage","");
});

async function loadAdminOrders(){
  const box=$("adminOrdersList");if(!box)return;box.innerHTML="در حال دریافت سفارش‌ها...";
  try{
    const {data,error}=await db.from("orders").select(`*,order_items(id,product_name,unit_price_toman,quantity)`).order("created_at",{ascending:false});
    if(error)throw error;if(!data?.length){box.innerHTML="هنوز سفارشی ثبت نشده است.";return;}
    const labels={pending:"در انتظار پرداخت",awaiting_payment_review:"در انتظار بررسی رسید",payment_rejected:"رسید رد شده",confirmed:"تأیید شده",shipped:"ارسال شده",delivered:"تحویل داده شده",cancelled:"لغو شده"};
    box.innerHTML=data.map(o=>{
      const items=(o.order_items||[]).map(i=>`<li>${escapeHTML(i.product_name)} × ${Number(i.quantity)} — ${money(i.unit_price_toman)}</li>`).join("");
      return `<div class="admin-order-item"><h3>سفارش ${escapeHTML(o.id)}</h3>
        <p>نام مشتری: ${escapeHTML(o.customer_name||"")}</p><p>شماره تماس: ${escapeHTML(o.phone||"")}</p>
        <p>شهر: ${escapeHTML(o.city||"")}</p><p>آدرس: ${escapeHTML(o.address||"")}</p>
        <p>کد پستی: ${escapeHTML(o.postal_code||"")}</p><p>مبلغ: ${money(o.total_toman)}</p>
        <p>وضعیت: ${escapeHTML(labels[o.status]||o.status)}</p><ul>${items}</ul>
        ${o.receipt_path&&!o.receipt_path.startsWith("uploading:")?`<button onclick="viewReceipt('${escapeHTML(o.id)}')">مشاهده رسید</button>`:""}
        <label for="status-${escapeHTML(o.id)}">تغییر وضعیت سفارش</label>
        <select id="status-${escapeHTML(o.id)}" onchange="updateOrderStatus('${escapeHTML(o.id)}',this.value)">
        ${Object.entries(labels).map(([v,l])=>`<option value="${v}" ${o.status===v?"selected":""}>${l}</option>`).join("")}
        </select></div>`;
    }).join("");
  }catch(e){console.error(e);box.innerHTML="خطا در دریافت سفارش‌ها.";}
}
async function updateOrderStatus(id,status){
  const allowed=["pending","awaiting_payment_review","payment_rejected","confirmed","shipped","delivered","cancelled"];
  if(!allowed.includes(status))return notify("وضعیت سفارش معتبر نیست.","error");
  try{const {error}=await db.from("orders").update({status}).eq("id",id);if(error)throw error;await loadAdminOrders();notify("وضعیت سفارش به‌روزرسانی شد.");}
  catch(e){console.error(e);notify("تغییر وضعیت سفارش ناموفق بود.","error");}
}
async function viewReceipt(id){
  try{
    const {data,error}=await db.from("orders").select("receipt_path").eq("id",id).single();if(error)throw error;
    if(!data?.receipt_path||data.receipt_path.startsWith("uploading:"))throw new Error("رسید برای این سفارش موجود نیست.");
    const {data:url,error:urlError}=await db.storage.from("payment-receipts").createSignedUrl(data.receipt_path,300);
    if(urlError)throw urlError;window.open(url.signedUrl,"_blank","noopener,noreferrer");
  }catch(e){console.error(e);notify(e.message||"نمایش رسید ناموفق بود.","error");}
}
window.updateOrderStatus=updateOrderStatus;window.viewReceipt=viewReceipt;

async function loadAdminSettings(){
  try{
    const {data,error}=await db.from("store_settings").select("*").eq("id","main").single();if(error)throw error;
    const fields={settingStoreName:data.store_name,settingBankName:data.bank_name,settingCardNumber:data.card_number,settingAccountHolder:data.account_holder,settingPaymentNote:data.payment_note};
    Object.entries(fields).forEach(([id,v])=>{if($(id))$(id).value=v||"";});
  }catch(e){console.error(e);notify("دریافت تنظیمات فروشگاه ناموفق بود.","error");}
}
$("settingsForm")?.addEventListener("submit",async e=>{
  e.preventDefault();const form=$("settingsForm"),btn=form.querySelector('button[type="submit"]');
  const settings={id:"main",store_name:$("settingStoreName").value.trim(),bank_name:$("settingBankName").value.trim(),card_number:$("settingCardNumber").value.trim(),account_holder:$("settingAccountHolder").value.trim(),payment_note:$("settingPaymentNote").value.trim(),updated_at:new Date().toISOString()};
  setLoading(btn,true,"در حال ذخیره...");
  try{const {error}=await db.from("store_settings").upsert(settings,{onConflict:"id"});if(error)throw error;
    setMessage("settingsMessage","تنظیمات با موفقیت ذخیره شد.");notify("تنظیمات فروشگاه ذخیره شد.");
  }catch(e){console.error(e);setMessage("settingsMessage",e.message||"ذخیره تنظیمات ناموفق بود.",true);}
  finally{setLoading(btn,false);}
});

// Right-side menu
function openDrawer(){$("sideDrawer")?.classList.add("active");$("drawerBackdrop")?.classList.add("active");document.body.classList.add("no-scroll");}
function closeDrawer(){$("sideDrawer")?.classList.remove("active");$("drawerBackdrop")?.classList.remove("active");document.body.classList.remove("no-scroll");}
$("openMenu")?.addEventListener("click",openDrawer);
$("closeMenu")?.addEventListener("click",closeDrawer);
$("drawerBackdrop")?.addEventListener("click",closeDrawer);
document.querySelectorAll(".drawer-link").forEach(a=>a.addEventListener("click",closeDrawer));
$("drawerCart")?.addEventListener("click",()=>{closeDrawer();showElement("cartOverlay");showElement("cartPanel");});
$("drawerAdmin")?.addEventListener("click",()=>{closeDrawer();openAdminPanel();});

window.addEventListener("unhandledrejection",e=>console.error("Unhandled rejection:",e.reason));
window.addEventListener("error",e=>console.error("Application error:",e.error));

async function initializeApp(){
  try{
    loadCart();await loadProducts();
    const {data,error}=await db.auth.getSession();if(error)throw error;
    currentUser=data?.session?.user||null;
    ["adminLogin","adminDashboard","cartOverlay","cartPanel","checkoutModal","paymentModal","productModal"].forEach(hideElement);
    $("receiptFile").disabled=true;$("uploadReceiptButton").disabled=true;
    document.querySelectorAll(".admin-section").forEach(s=>s.style.display=s.classList.contains("active")?"block":"none");
    showStore();
    console.log("GILDA SHOP initialized successfully.");
  }catch(e){console.error("Initialization:",e);notify("بارگذاری فروشگاه با مشکل مواجه شد.","error");}
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",initializeApp);
else initializeApp();

/* =========================================================
   GILDA SHOP - PRODUCT COLOR VARIANTS
   Admin color management + customer color selection
   ========================================================= */

(function () {
  "use strict";

  const colorMap = new Map();
  let adminColorRows = [];

  const colorStyles = document.createElement("style");
  colorStyles.textContent = `
    .gilda-colors-admin{margin:18px 0;padding:16px;background:#191919;border:1px solid #333;border-radius:12px}
    .gilda-colors-admin h3{margin:0 0 12px;color:#fff}
    .gilda-color-row{display:grid;grid-template-columns:minmax(90px,1fr) 55px 85px 65px;gap:8px;align-items:center;margin:9px 0}
    .gilda-color-row input{width:100%;min-width:0;padding:10px;background:#101010;color:#fff;border:1px solid #444;border-radius:8px}
    .gilda-color-row input[type=color]{height:40px;padding:3px}
    .gilda-color-row button,.gilda-add-color{padding:9px;background:#292929;color:#fff;border:1px solid #555;border-radius:8px;cursor:pointer}
    .gilda-add-color{background:#b91525;border-color:#b91525;margin-top:10px}
    .gilda-color-note{font-size:12px;color:#aaa;line-height:1.8;margin-top:10px}
    .gilda-detail-colors{margin:16px 0}
    .gilda-detail-colors label{display:block;margin-bottom:8px;font-weight:bold}
    .gilda-detail-colors select{width:100%;padding:12px;background:#171717;color:#fff;border:1px solid #444;border-radius:9px}
    .gilda-color-stock{display:block;font-size:12px;color:#aaa;margin-top:7px}
    .gilda-cart-color{display:block;color:#e32636;font-size:12px;margin-top:5px}
    .gilda-color-dot{display:inline-block;width:13px;height:13px;border-radius:50%;border:1px solid #888;vertical-align:middle;margin-left:5px}
    @media(max-width:480px){.gilda-color-row{grid-template-columns:minmax(70px,1fr) 42px 65px 55px;gap:5px}.gilda-color-row input{padding:8px;font-size:12px}}
  `;
  document.head.appendChild(colorStyles);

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
    return getColors(productId).find(c => String(c.id) === String(colorId));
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
      if (!colorMap.has(key)) colorMap.set(key, []);
      colorMap.get(key).push(color);
    });
  }

  // بارگذاری محصولات و رنگ‌ها
  window.loadProducts = async function () {
    const grid = $("productsGrid");
    if (grid) grid.innerHTML = '<div class="loading-message">در حال دریافت محصولات...</div>';

    const { data, error } = await db
      .from("products")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) {
      console.error(error);
      if (grid) grid.innerHTML = '<p class="empty-message">دریافت محصولات ناموفق بود.</p>';
      return;
    }

    products = data || [];
    await fetchProductColors();
    updateCategoryCounts();
    await renderProducts();
    updateCart();
  };

  // کارت محصولات
  window.renderProducts = async function () {
    const grid = $("productsGrid");
    if (!grid) return;

    const list = filteredProducts();
    if ($("resultCount")) {
      $("resultCount").textContent = `${list.length.toLocaleString("fa-IR")} محصول`;
    }

    if (!list.length) {
      grid.innerHTML = '<p class="empty-message">محصولی با این مشخصات پیدا نشد.</p>';
      return;
    }

    grid.innerHTML = "";

    for (const p of list) {
      const urls = await productImages(p);
      const variants = getColors(p.id);
      const available = variants.length
        ? variants.some(c => Number(c.stock) > 0)
        : Number(p.stock) > 0;

      const card = document.createElement("article");
      card.className = "product-card";
      card.dataset.productId = p.id;

      card.innerHTML = `
        <div class="product-image">
          ${urls[0]
            ? `<img src="${escapeHTML(urls[0])}" alt="${escapeHTML(p.name)}" loading="lazy">`
            : '<div class="image-placeholder">GILDA SHOP</div>'}
        </div>
        <div class="product-info">
          <h3>${escapeHTML(p.name)}</h3>
          <p class="product-description">${escapeHTML(p.description || "")}</p>
          <div class="product-price">${money(p.price_toman)}</div>
          <span class="product-stock">
            ${available ? "برای مشاهده رنگ‌ها وارد محصول شوید" : "ناموجود"}
          </span>
          <button class="add-to-cart" type="button" ${available ? "" : "disabled"}>
            ${available ? "مشاهده محصول و انتخاب رنگ" : "ناموجود"}
          </button>
        </div>
      `;

      grid.appendChild(card);
    }
  };

  // جزئیات محصول و انتخاب رنگ مشتری
  window.openProductDetail = async function (id) {
    const p = products.find(x => String(x.id) === String(id));
    if (!p) return;

    selectedDetailProduct = p;
    detailImageIndex = 0;

    const urls = await productImages(p);
    const variants = getColors(p.id);
    const hasVariants = variants.length > 0;
    const available = hasVariants
      ? variants.some(c => Number(c.stock) > 0)
      : Number(p.stock) > 0;

    const box = $("productDetailContent");
    if (!box) return;

    const colorHTML = hasVariants ? `
      <div class="gilda-detail-colors">
        <label for="detailColorSelect">انتخاب رنگ محصول</label>
        <select id="detailColorSelect">
          <option value="">رنگ موردنظر را انتخاب کنید</option>
          ${variants.map(c => `
            <option value="${escapeHTML(c.id)}"
              ${Number(c.stock) <= 0 ? "disabled" : ""}>
              ${escapeHTML(c.name)} ${Number(c.stock) <= 0 ? "(ناموجود)" : `(موجودی: ${Number(c.stock)})`}
            </option>
          `).join("")}
        </select>
        <span class="gilda-color-stock" id="detailColorStock">ابتدا رنگ محصول را انتخاب کنید.</span>
      </div>
    ` : "";

    box.innerHTML = `
      <div class="detail-layout">
        <div>
          ${urls[0]
            ? `<img id="detailMainImage" class="detail-main-image" src="${escapeHTML(urls[0])}" alt="${escapeHTML(p.name)}">`
            : '<div class="image-placeholder">GILDA SHOP</div>'}
          <div class="detail-thumbnails" id="detailThumbnails">
            ${urls.map((u, i) => `
              <button type="button" data-image-index="${i}" class="${i === 0 ? "active" : ""}">
                <img src="${escapeHTML(u)}" alt="تصویر ${i + 1}">
              </button>
            `).join("")}
          </div>
        </div>
        <div class="detail-info">
          <span class="section-kicker">GILDA SHOP</span>
          <h2>${escapeHTML(p.name)}</h2>
          <div class="detail-price">${money(p.price_toman)}</div>
          <div class="detail-stock">
            ${available ? "موجود" : "در حال حاضر ناموجود"}
          </div>
          <p>${escapeHTML(p.description || "توضیحاتی برای این محصول ثبت نشده است.")}</p>
          ${colorHTML}
          <button class="primary-button" id="detailAddToCart" ${available ? "" : "disabled"}>
            افزودن به سبد خرید
          </button>
        </div>
      </div>
    `;

    showElement("productModal");

    $("detailThumbnails")?.addEventListener("click", e => {
      const b = e.target.closest("[data-image-index]");
      if (!b) return;
      const i = Number(b.dataset.imageIndex);
      const main = $("detailMainImage");
      if (main) main.src = urls[i];
      $("detailThumbnails").querySelectorAll("button").forEach(x => {
        x.classList.toggle("active", x === b);
      });
      detailImageIndex = i;
    });

    $("detailColorSelect")?.addEventListener("change", e => {
      const color = findVariant(p.id, e.target.value);
      const stock = $("detailColorStock");
      if (stock) {
        stock.textContent = color
          ? `موجودی ${color.name}: ${Number(color.stock).toLocaleString("fa-IR")} عدد`
          : "ابتدا رنگ محصول را انتخاب کنید.";
      }
      const button = $("detailAddToCart");
      if (button) button.disabled = !color || Number(color.stock) <= 0;
    });

    $("detailAddToCart")?.addEventListener("click", () => {
      let colorId = null;

      if (hasVariants) {
        colorId = $("detailColorSelect")?.value;
        if (!colorId) return notify("لطفاً رنگ محصول را انتخاب کنید.", "error");
      }

      const added = addToCart(p.id, colorId);
      if (added) hideElement("productModal");
    });
  };

  // افزودن محصول به سبد خرید با رنگ
  window.addToCart = function (id, colorId = null) {
    const p = products.find(x => String(x.id) === String(id));
    if (!p) {
      notify("محصول پیدا نشد.", "error");
      return false;
    }

    const variants = getColors(p.id);
    let color = null;

    if (variants.length) {
      if (!colorId) {
        notify("لطفاً رنگ محصول را انتخاب کنید.", "error");
        return false;
      }
      color = findVariant(p.id, colorId);
      if (!color || Number(color.stock) <= 0) {
        notify("این رنگ موجود نیست.", "error");
        return false;
      }
    } else if (Number(p.stock) <= 0) {
      notify("این محصول موجود نیست.", "error");
      return false;
    }

    const key = `${p.id}::${color?.id || ""}`;
    const item = findCartItem(key);
    const stock = color ? Number(color.stock) : Number(p.stock);

    if (item) {
      if (Number(item.quantity) >= stock) {
        notify("بیشتر از موجودی این رنگ نمی‌توانید انتخاب کنید.", "error");
        return false;
      }
      item.quantity++;
    } else {
      cart.push({
        product_id: p.id,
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
  };

  window.changeCartQuantity = function (key, change) {
    const item = findCartItem(key);
    if (!item) return;

    const p = products.find(x => String(x.id) === String(item.product_id));
    if (!p) return;

    const color = item.color_id
      ? findVariant(item.product_id, item.color_id)
      : null;

    const stock = color ? Number(color.stock) : Number(p.stock);
    const next = Number(item.quantity) + Number(change);

    if (next <= 0) {
      cart = cart.filter(x => getCartKey(x) !== getCartKey(item));
    } else if (next <= stock) {
      item.quantity = next;
    } else {
      notify("موجودی این رنگ کافی نیست.", "error");
    }

    saveCart();
    updateCart();
  };

  window.removeFromCart = function (key) {
    cart = cart.filter(x => getCartKey(x) !== String(key));
    saveCart();
    updateCart();
  };

  window.getCartTotal = function () {
    return cart.reduce((sum, item) => {
      const p = products.find(x => String(x.id) === String(item.product_id));
      return sum + (p ? Number(p.price_toman) * Number(item.quantity) : 0);
    }, 0);
  };

  // نمایش سبد خرید با تفکیک رنگ‌ها
  window.updateCart = function () {
    if (products.length) {
      cart = cart.filter(i => products.some(p => String(p.id) === String(i.product_id)));
      saveCart();
    }

    const count = cart.reduce((s, i) => s + Number(i.quantity), 0);
    if ($("cartCount")) $("cartCount").textContent = count.toLocaleString("fa-IR");
    if ($("cartTotal")) $("cartTotal").textContent = money(getCartTotal());
    if ($("checkoutTotal")) $("checkoutTotal").textContent = money(getCartTotal());

    const box = $("cartItems");
    if (!box) return;

    if (!cart.length) {
      box.innerHTML = '<p class="empty-message">سبد خرید شما خالی است.</p>';
      return;
    }

    box.innerHTML = cart.map(item => {
      const p = products.find(x => String(x.id) === String(item.product_id));
      if (!p) return "";

      const key = getCartKey(item);
      const color = item.color_id
        ? findVariant(item.product_id, item.color_id)
        : null;
      const colorName = color?.name || item.color_name;
      const colorHex = color?.hex_color || item.color_hex;

      return `
        <div class="cart-item">
          <div class="cart-item-info">
            <strong>${escapeHTML(p.name)}</strong>
            ${colorName ? `
              <span class="gilda-cart-color">
                ${colorHex ? `<i class="gilda-color-dot" style="background:${escapeHTML(colorHex)}"></i>` : ""}
                رنگ: ${escapeHTML(colorName)}
              </span>
            ` : ""}
            <span>${money(p.price_toman)}</span>
          </div>
          <div class="cart-item-actions">
            <button data-cart-change="-1" data-product-id="${escapeHTML(key)}">−</button>
            <span>${Number(item.quantity).toLocaleString("fa-IR")}</span>
            <button data-cart-change="1" data-product-id="${escapeHTML(key)}">+</button>
            <button data-cart-remove="${escapeHTML(key)}">حذف</button>
          </div>
        </div>
      `;
    }).join("");
  };

  // اتصال رنگ انتخاب‌شده به RPC ثبت سفارش
  const originalRpc = db.rpc.bind(db);

  db.rpc = function (functionName, args) {
    if (functionName === "create_order_with_receipt_token" && Array.isArray(args?.p_items)) {
      const enrichedItems = args.p_items.map((item, index) => {
        const cartItem = cart[index];
        return {
          ...item,
          ...(cartItem?.color_id ? { color_id: cartItem.color_id } : {})
        };
      });

      args = { ...args, p_items: enrichedItems };
    }

    return originalRpc(functionName, args);
  };

  // ساخت رابط مدیریت رنگ‌ها
  function ensureColorEditor() {
    const form = $("productForm");
    if (!form || $("gildaColorEditor")) return;

    const editor = document.createElement("div");
    editor.id = "gildaColorEditor";
    editor.className = "gilda-colors-admin";
    editor.innerHTML = `
      <h3>مدیریت رنگ‌بندی محصول</h3>
      <div id="gildaColorRows"></div>
      <button type="button" class="gilda-add-color" id="gildaAddColor">
        + افزودن رنگ جدید
      </button>
      <p class="gilda-color-note">
        برای هر رنگ، نام، کد رنگ و موجودی همان رنگ را وارد کنید.
        موجودی کل محصول به‌صورت خودکار از مجموع موجودی رنگ‌ها محاسبه می‌شود.
        رنگ‌هایی که قبلاً در سفارش استفاده شده‌اند قابل حذف نیستند؛ برای غیرفعال‌کردن آن‌ها موجودی را صفر کنید.
      </p>
    `;

    const description = $("productDescription");
    if (description?.parentElement) {
      description.parentElement.insertAdjacentElement("afterend", editor);
    } else {
      form.appendChild(editor);
    }

    $("gildaAddColor").addEventListener("click", () => {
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

    box.innerHTML = adminColorRows.map((c, index) => `
      <div class="gilda-color-row" data-color-index="${index}">
        <input type="text" data-color-name="${index}"
          value="${escapeHTML(c.name)}" placeholder="نام رنگ">
        <input type="color" data-color-hex="${index}"
          value="${/^#[0-9a-fA-F]{6}$/.test(c.hex_color) ? c.hex_color : "#000000"}"
          aria-label="کد رنگ">
        <input type="number" min="0" step="1" data-color-stock="${index}"
          value="${Number(c.stock)}" placeholder="موجودی">
        <button type="button" data-color-remove="${index}">
          ${c.id ? "صفرکردن" : "حذف"}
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
        adminColorRows[Number(input.dataset.colorStock)].stock = Number(input.value);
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
      .map(c => ({
        ...c,
        name: String(c.name || "").trim(),
        stock: Number(c.stock)
      }))
      .filter(c => c.name);

    const names = rows.map(c => c.name.toLocaleLowerCase("fa"));
    if (new Set(names).size !== names.length) {
      throw new Error("نام رنگ‌ها نباید تکراری باشد.");
    }

    for (const c of rows) {
      if (!Number.isInteger(c.stock) || c.stock < 0) {
        throw new Error("موجودی هر رنگ باید عدد صحیح و صفر یا بیشتر باشد.");
      }
      if (!/^#[0-9a-fA-F]{6}$/.test(c.hex_color)) {
        throw new Error(`کد رنگ «${c.name}» معتبر نیست.`);
      }
    }

    if (!rows.length) return null;

    const payload = rows.map((c, index) => ({
      ...(c.id ? { id: c.id } : {}),
      product_id: productId,
      name: c.name,
      hex_color: c.hex_color,
      stock: c.stock,
      sort_order: index
    }));

    const { error } = await db
      .from("product_colors")
      .upsert(payload, { onConflict: "id" });

    if (error) throw error;

    return rows.reduce((sum, c) => sum + c.stock, 0);
  }

  // ذخیره محصول و رنگ‌ها؛ جایگزین ثبت قبلی فرم
  ensureColorEditor();

  $("productForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    e.stopImmediatePropagation();

    const form = $("productForm");
    const btn = form.querySelector('button[type="submit"]');

    const id = $("productId").value;
    const name = $("productName").value.trim();
    const category = $("productCategory").value;
    const price = Number($("productPrice").value);
    const manualStock = Number($("productStock").value);
    const description = $("productDescription").value.trim();
    const files = Array.from($("productImage").files || []);

    if (!name || !category || !Number.isFinite(price) || price <= 0 ||
        !Number.isInteger(manualStock) || manualStock < 0) {
      return setMessage("productMessage", "اطلاعات محصول را به‌درستی وارد کنید.", true);
    }

    const namedColors = adminColorRows.filter(c => String(c.name || "").trim());
    const hasColors = namedColors.length > 0;

    for (const c of namedColors) {
      if (!Number.isInteger(Number(c.stock)) || Number(c.stock) < 0) {
        return setMessage("productMessage", "موجودی رنگ باید عدد صحیح و صفر یا بیشتر باشد.", true);
      }
    }

    if (files.length > 10) {
      return setMessage("productMessage", "حداکثر ۱۰ تصویر برای هر محصول انتخاب کنید.", true);
    }

    setLoading(btn, true, "در حال ذخیره محصول و رنگ‌ها...");

    try {
      const productData = {
        name,
        category,
        price_toman: price,
        stock: hasColors
          ? namedColors.reduce((sum, c) => sum + Number(c.stock), 0)
          : manualStock,
        description
      };

      if (files.length) {
        const uploaded = [];
        for (const file of files) uploaded.push(await uploadProductImage(file));
        productData.image_urls = uploaded;
        productData.image_url = uploaded[0] || null;
      }

      let productId = id;

      if (id) {
        const { error } = await db.from("products")
          .update(productData).eq("id", id);
        if (error) throw error;
      } else {
        productData.is_active = true;
        const { data, error } = await db.from("products")
          .insert(productData).select("id").single();
        if (error) throw error;
        productId = data.id;
      }

      if (hasColors) {
        await saveAdminColors(productId);
      }

      form.reset();
      $("productId").value = "";
      $("existingImages").innerHTML = "";
      $("cancelEdit").style.display = "none";
      adminColorRows = [];
      renderAdminColorRows();

      setMessage("productMessage", "محصول و رنگ‌بندی با موفقیت ذخیره شدند.");
      notify("محصول و رنگ‌بندی ذخیره شدند.");

      await Promise.all([
        loadAdminProducts(),
        loadProducts()
      ]);
    } catch (err) {
      console.error("Save product/colors:", err);
      setMessage("productMessage", err.message || "ذخیره محصول ناموفق بود.", true);
    } finally {
      setLoading(btn, false);
    }
  }, true);

  // ویرایش محصول و دریافت رنگ‌های قبلی
  window.editProduct = async function (id) {
    try {
      ensureColorEditor();

      const { data, error } = await db
        .from("products").select("*").eq("id", id).single();

      if (error) throw error;

      $("productId").value = data.id;
      $("productName").value = data.name || "";
      $("productCategory").value = data.category || "";
      $("productPrice").value = data.price_toman ?? "";
      $("productStock").value = data.stock ?? 0;
      $("productDescription").value = data.description || "";
      $("productImage").value = "";

      const urls = await productImages(data);
      $("existingImages").innerHTML = urls
        .map(u => `<img src="${escapeHTML(u)}" alt="تصویر فعلی">`).join("");

      const { data: colors, error: colorError } = await db
        .from("product_colors")
        .select("*")
        .eq("product_id", id)
        .order("sort_order", { ascending: true });

      if (colorError) throw colorError;

      adminColorRows = (colors || []).map(c => ({
        id: c.id,
        name: c.name,
        hex_color: c.hex_color || "#000000",
        stock: Number(c.stock)
      }));

      renderAdminColorRows();
      $("cancelEdit").style.display = "inline-block";
      $("productForm").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      console.error(err);
      notify(err.message || "دریافت اطلاعات محصول ناموفق بود.", "error");
    }
  };

  // پاک‌کردن فرم و رنگ‌ها هنگام لغو ویرایش
  $("cancelEdit")?.addEventListener("click", () => {
    adminColorRows = [];
    renderAdminColorRows();
  });

  // نمایش رنگ سفارش در پنل مدیریت
  window.loadAdminOrders = async function () {
    const box = $("adminOrdersList");
    if (!box) return;
    box.innerHTML = "در حال دریافت سفارش‌ها...";

    try {
      const { data, error } = await db
        .from("orders")
        .select(`*,order_items(id,product_name,unit_price_toman,quantity,color_name,color_hex)`)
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

      box.innerHTML = data.map(o => {
        const items = (o.order_items || []).map(i => `
          <li>
            ${escapeHTML(i.product_name)} × ${Number(i.quantity)}
            ${i.color_name ? `
              — رنگ:
              ${i.color_hex ? `<i class="gilda-color-dot" style="background:${escapeHTML(i.color_hex)}"></i>` : ""}
              ${escapeHTML(i.color_name)}
            ` : ""}
            — ${money(i.unit_price_toman)}
          </li>
        `).join("");

        return `
          <div class="admin-order-item">
            <h3>سفارش ${escapeHTML(o.id)}</h3>
            <p>نام مشتری: ${escapeHTML(o.customer_name || "")}</p>
            <p>شماره تماس: ${escapeHTML(o.phone || "")}</p>
            <p>شهر: ${escapeHTML(o.city || "")}</p>
            <p>آدرس: ${escapeHTML(o.address || "")}</p>
            <p>کد پستی: ${escapeHTML(o.postal_code || "")}</p>
            <p>مبلغ: ${money(o.total_toman)}</p>
            <p>وضعیت: ${escapeHTML(labels[o.status] || o.status)}</p>
            <ul>${items}</ul>
            ${o.receipt_path && !o.receipt_path.startsWith("uploading:")
              ? `<button onclick="viewReceipt('${escapeHTML(o.id)}')">مشاهده رسید</button>`
              : ""}
            <label for="status-${escapeHTML(o.id)}">تغییر وضعیت سفارش</label>
            <select id="status-${escapeHTML(o.id)}"
              onchange="updateOrderStatus('${escapeHTML(o.id)}',this.value)">
              ${Object.entries(labels).map(([v, l]) => `
                <option value="${v}" ${o.status === v ? "selected" : ""}>${l}</option>
              `).join("")}
            </select>
          </div>
        `;
      }).join("");
    } catch (err) {
      console.error(err);
      box.innerHTML = "خطا در دریافت سفارش‌ها.";
    }
  };

  // راه‌اندازی رابط رنگ‌ها بعد از بارگذاری
  ensureColorEditor();

  console.log("GILDA SHOP color variants loaded.");
})();
