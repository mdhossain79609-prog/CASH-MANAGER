
/* CASH MANAGER - SALES MANAGER */

const PRODUCT_KEY = "cm_products";
const SALES_KEY = "cm_sales";

const $ = id => document.getElementById(id);

const productSelect = $("productSelect");
const selectedProductInfo = $("selectedProductInfo");
const saleQty = $("saleQty");
const salePrice = $("salePrice");
const cartList = $("cartList");
const grandTotal = $("grandTotal");
const paymentType = $("paymentType");
const paidAmount = $("paidAmount");
const paidAmountBox = $("paidAmountBox");
const paidPreview = $("paidPreview");
const duePreview = $("duePreview");
const salesHistory = $("salesHistory");

let cart = [];

/* STORAGE */

function getProducts() {
  try {
    const data = JSON.parse(
      localStorage.getItem(PRODUCT_KEY) || "[]"
    );
    return Array.isArray(data) ? data : [];
  } catch (error) {
    return [];
  }
}

function saveProducts(products) {
  try {
    localStorage.setItem(PRODUCT_KEY, JSON.stringify(products));
    return true;
  } catch (error) {
    alert("স্টোরেজের তথ্য সংরক্ষণ করা যায়নি।");
    return false;
  }
}

function getSales() {
  try {
    const data = JSON.parse(
      localStorage.getItem(SALES_KEY) || "[]"
    );
    return Array.isArray(data) ? data : [];
  } catch (error) {
    return [];
  }
}

function saveSales(sales) {
  try {
    localStorage.setItem(SALES_KEY, JSON.stringify(sales));
    return true;
  } catch (error) {
    alert("বিক্রয়ের তথ্য সংরক্ষণ করা যায়নি।");
    return false;
  }
}

/* COMMON */

function makeId() {
  return "INV-" + Date.now() + "-" +
    Math.floor(1000 + Math.random() * 9000);
}

function money(value) {
  return Number(value || 0).toLocaleString("en-BD", {
    maximumFractionDigits: 2
  }) + " টাকা";
}

function today() {
  const d = new Date();

  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0")
  ].join("-");
}

function createElement(tag, className, text) {
  const el = document.createElement(tag);

  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;

  return el;
}

function getStock(product) {
  if (!Array.isArray(product.batches)) return 0;

  return product.batches.reduce((sum, batch) => {
    return sum + Math.max(0, Number(batch.qty) || 0);
  }, 0);
}

function getCartQty(productId) {
  const item = cart.find(
    item => item.productId === productId
  );

  return item ? item.qty : 0;
}

function getCartTotal() {
  return cart.reduce((sum, item) => {
    return sum + item.qty * item.price;
  }, 0);
}

/* PRODUCT LIST */

function renderProductOptions() {
  const products = getProducts();

  productSelect.replaceChildren();

  const first = createElement(
    "option",
    "",
    "পণ্য নির্বাচন করুন"
  );

  first.value = "";
  productSelect.appendChild(first);

  products.forEach(product => {
    const stock = getStock(product);

    if (stock <= 0) return;

    const option = createElement(
      "option",
      "",
      (product.name || "নাম নেই") +
      " — স্টক: " + stock + " " +
      (product.unit || "")
    );

    option.value = product.productId;
    productSelect.appendChild(option);
  });
}

/* SELECT PRODUCT */

function showSelectedProduct() {
  const id = productSelect.value;

  if (!id) {
    selectedProductInfo.textContent =
      "স্টোরেজ থেকে একটি পণ্য নির্বাচন করুন।";

    salePrice.value = "";
    saleQty.value = "";
    return;
  }

  const product = getProducts().find(
    item => item.productId === id
  );

  if (!product) return;

  const stock = getStock(product);
  const alreadyAdded = getCartQty(id);
  const available = Math.max(0, stock - alreadyAdded);

  selectedProductInfo.textContent =
    "পণ্য: " + product.name +
    " | মোট স্টক: " + stock + " " + (product.unit || "") +
    " | ইনভয়েসে যোগ হয়েছে: " + alreadyAdded +
    " | আরও বিক্রি করা যাবে: " + available;

  salePrice.value = product.salePrice ?? "";
  saleQty.value = "";
}

/* ADD TO CART */

function addToCart() {
  const id = productSelect.value;
  const qty = Number(saleQty.value);
  const price = Number(salePrice.value);

  if (!id) {
    alert("প্রথমে একটি পণ্য নির্বাচন করুন।");
    return;
  }

  if (!Number.isFinite(qty) || qty <= 0) {
    alert("সঠিক বিক্রয়ের পরিমাণ লিখুন।");
    return;
  }

  if (!Number.isFinite(price) || price < 0) {
    alert("সঠিক বিক্রয়মূল্য লিখুন।");
    return;
  }

  const product = getProducts().find(
    item => item.productId === id
  );

  if (!product) {
    alert("পণ্যটি স্টোরেজে পাওয়া যায়নি।");
    return;
  }

  const available = getStock(product) - getCartQty(id);

  if (qty > available) {
    alert(
      "পর্যাপ্ত স্টক নেই।\n" +
      "আরও বিক্রি করা যাবে: " + available
    );
    return;
  }

  const existing = cart.find(
    item => item.productId === id
  );

  if (existing) {
    existing.qty += qty;
    existing.price = price;
  } else {
    cart.push({
      productId: id,
      name: product.name || "নাম নেই",
      unit: product.unit || "একক",
      qty,
      price
    });
  }

  renderCart();

  saleQty.value = "";
  showSelectedProduct();
}

/* REMOVE CART ITEM */

function removeCartItem(productId) {
  cart = cart.filter(
    item => item.productId !== productId
  );

  renderCart();
  showSelectedProduct();
}

/* CART */

function renderCart() {
  cartList.replaceChildren();

  if (!cart.length) {
    cartList.appendChild(
      createElement(
        "p",
        "empty",
        "এখনো কোনো পণ্য যোগ করা হয়নি।"
      )
    );
  }

  cart.forEach(item => {
    const box = createElement("div", "sale-cart-item");

    box.style.cssText =
      "padding:12px;margin:10px 0;" +
      "border:1px solid #dce6f3;border-radius:10px;";

    const name = createElement(
      "strong",
      "",
      item.name
    );

    const details = createElement(
      "p",
      "",
      "পরিমাণ: " + item.qty + " " + item.unit +
      " × " + money(item.price)
    );

    const total = createElement(
      "p",
      "",
      "মোট: " + money(item.qty * item.price)
    );

    const removeButton = createElement(
      "button",
      "",
      "এই পণ্য বাদ দিন"
    );

    removeButton.type = "button";
    removeButton.style.cssText =
      "padding:8px 12px;border:0;border-radius:7px;" +
      "background:#dc263e;color:white;font-weight:700;";

    removeButton.addEventListener("click", () => {
      removeCartItem(item.productId);
    });

    box.append(name, details, total, removeButton);
    cartList.appendChild(box);
  });

  grandTotal.textContent = money(getCartTotal());

  updatePaymentPreview();
}

/* PAYMENT */

function updatePaymentPreview() {
  const total = getCartTotal();
  const type = paymentType.value;

  paidAmountBox.hidden = type !== "partial";

  let paid = 0;

  if (type === "cash") {
    paid = total;
  } else if (type === "partial") {
    paid = Math.max(0, Number(paidAmount.value) || 0);
  }

  const due = Math.max(0, total - paid);

  paidPreview.textContent = money(paid);
  duePreview.textContent = money(due);
}

function getPaymentData() {
  const total = getCartTotal();
  const type = paymentType.value;

  let paid = 0;

  if (type === "cash") {
    paid = total;
  } else if (type === "due") {
    paid = 0;
  } else {
    paid = Number(paidAmount.value);

    if (!Number.isFinite(paid) || paid < 0 || paid > total) {
      return null;
    }
  }

  return {
    total,
    paid,
    due: total - paid,
    paymentType: type
  };
}

/* STOCK DEDUCTION */

function deductStock(products, cartItems) {
  const allocations = [];

  for (const cartItem of cartItems) {
    const product = products.find(
      item => item.productId === cartItem.productId
    );

    if (!product || !Array.isArray(product.batches)) {
      return {
        success: false,
        message: "পণ্য বা স্টকের ব্যাচ পাওয়া যায়নি: " +
          cartItem.name
      };
    }

    const currentStock = getStock(product);

    if (cartItem.qty > currentStock) {
      return {
        success: false,
        message: "পর্যাপ্ত স্টক নেই: " + cartItem.name
      };
    }
  }

  for (const cartItem of cartItems) {
    const product = products.find(
      item => item.productId === cartItem.productId
    );

    if (!Array.isArray(product.stockHistory)) {
      product.stockHistory = [];
    }

    // পুরোনো ব্যাচ আগে ব্যবহার হবে।
    const batches = product.batches.slice().sort((a, b) => {
      return String(a.date || "").localeCompare(
        String(b.date || "")
      );
    });

    let remaining = cartItem.qty;
    const itemAllocations = [];

    for (const batch of batches) {
      if (remaining <= 0) break;

      const available = Math.max(0, Number(batch.qty) || 0);

      if (available <= 0) continue;

      if (!batch.batchId) {
        batch.batchId =
          "BATCH-" + Date.now() + "-" +
          Math.floor(Math.random() * 100000);
      }

      const take = Math.min(available, remaining);

      itemAllocations.push({
        batchId: batch.batchId,
        qty: take,
        cost: Number(batch.cost) || 0,
        date: batch.date || today(),
        supplier: batch.supplier || "",
        opening: !!batch.opening,
        adjustment: !!batch.adjustment
      });

      batch.qty = available - take;
      remaining -= take;
    }

    if (remaining > 0) {
      return {
        success: false,
        message: "স্টক হিসাবের সমস্যা হয়েছে: " +
          cartItem.name
      };
    }

    product.batches = product.batches.filter(
      batch => Number(batch.qty) > 0
    );

    allocations.push({
      productId: product.productId,
      productName: product.name,
      batches: itemAllocations
    });

    product.stockHistory.push({
      type: "sale",
      qty: cartItem.qty,
      date: today(),
      note: "বিক্রয় ইনভয়েস থেকে স্টক কমানো"
    });
  }

  return {
    success: true,
    allocations
  };
}

/* CONFIRM SALE */

function confirmSale() {
  if (!cart.length) {
    alert("ইনভয়েসে অন্তত একটি পণ্য যোগ করুন।");
    return;
  }

  const payment = getPaymentData();

  if (!payment) {
    alert("পরিশোধিত টাকার পরিমাণ সঠিক নয়।");
    return;
  }

  const confirmed = confirm(
    "আপনি কি এই বিক্রয় নিশ্চিত করতে চান?\n\n" +
    "পণ্যের সংখ্যা: " + cart.length +
    "\nমোট বিল: " + money(payment.total) +
    "\nপরিশোধিত: " + money(payment.paid) +
    "\nবাকি: " + money(payment.due)
  );

  if (!confirmed) return;

  const productsBefore = localStorage.getItem(PRODUCT_KEY);
  const salesBefore = localStorage.getItem(SALES_KEY);

  const products = getProducts();
  const result = deductStock(products, cart);

  if (!result.success) {
    alert(result.message);
    renderProductOptions();
    return;
  }

  const invoice = {
    id: makeId(),
    date: today(),
    createdAt: new Date().toISOString(),

    customerName: $("customerName").value.trim(),
    customerPhone: $("customerPhone").value.trim(),

    items: cart.map(item => ({
      productId: item.productId,
      name: item.name,
      unit: item.unit,
      qty: item.qty,
      price: item.price,
      total: item.qty * item.price
    })),

    total: payment.total,
    paid: payment.paid,
    due: payment.due,
    paymentType: payment.paymentType,

    allocations: result.allocations,

    note: $("saleNote").value.trim(),
    cancelled: false
  };

  if (!saveProducts(products)) return;

  const sales = getSales();
  sales.unshift(invoice);

  if (!saveSales(sales)) {
    // বিক্রয় রেকর্ড সংরক্ষণ না হলে আগের স্টক ফিরিয়ে আনা।
    try {
      if (productsBefore === null) {
        localStorage.removeItem(PRODUCT_KEY);
      } else {
        localStorage.setItem(PRODUCT_KEY, productsBefore);
      }

      if (salesBefore === null) {
        localStorage.removeItem(SALES_KEY);
      } else {
        localStorage.setItem(SALES_KEY, salesBefore);
      }
    } catch (error) {
      alert("সতর্কতা: আগের স্টক ফিরিয়ে আনা যায়নি।");
    }

    return;
  }

  alert(
    "বিক্রয় সফলভাবে সংরক্ষিত হয়েছে!\n\n" +
    "ইনভয়েস: " + invoice.id +
    "\nমোট: " + money(invoice.total) +
    "\nবাকি: " + money(invoice.due)
  );

  cart = [];

  $("customerName").value = "";
  $("customerPhone").value = "";
  $("saleNote").value = "";
  $("paidAmount").value = "";
  paymentType.value = "cash";

  productSelect.value = "";

  renderCart();
  renderProductOptions();
  showSelectedProduct();
  renderSalesHistory();
}

/* CANCEL SALE AND RESTORE STOCK */

function cancelSale(invoiceId) {
  const sales = getSales();

  const invoice = sales.find(
    item => item.id === invoiceId
  );

  if (!invoice || invoice.cancelled) {
    alert("এই বিক্রয়টি পাওয়া যায়নি অথবা আগেই বাতিল হয়েছে।");
    return;
  }

  const confirmed = confirm(
    "এই ইনভয়েস বাতিল করবেন?\n\n" +
    "ইনভয়েস: " + invoice.id +
    "\nমোট টাকা: " + money(invoice.total) +
    "\n\nবাতিল করলে পণ্যগুলো স্টোরেজে ফেরত যাবে।"
  );

  if (!confirmed) return;

  const productsBefore = localStorage.getItem(PRODUCT_KEY);
  const salesBefore = localStorage.getItem(SALES_KEY);

  const products = getProducts();

  if (!Array.isArray(invoice.allocations)) {
    alert("এই ইনভয়েসের স্টক ফেরতের তথ্য নেই।");
    return;
  }

  // আগে সব পণ্য যাচাই করা হবে।
  for (const allocation of invoice.allocations) {
    const product = products.find(
      item => item.productId === allocation.productId
    );

    if (!product) {
      alert(
        "স্টোরেজে পণ্যটি পাওয়া যায়নি: " +
        allocation.productName +
        "\nস্টক ফেরত দেওয়া সম্ভব হয়নি।"
      );
      return;
    }
  }

  for (const allocation of invoice.allocations) {
    const product = products.find(
      item => item.productId === allocation.productId
    );

    if (!Array.isArray(product.batches)) {
      product.batches = [];
    }

    if (!Array.isArray(product.stockHistory)) {
      product.stockHistory = [];
    }

    for (const oldBatch of allocation.batches) {
      let batch = product.batches.find(
        item => item.batchId === oldBatch.batchId
      );

      if (!batch) {
        batch = {
          batchId: oldBatch.batchId,
          qty: 0,
          cost: oldBatch.cost,
          date: oldBatch.date,
          supplier: oldBatch.supplier,
          opening: oldBatch.opening,
          adjustment: oldBatch.adjustment
        };

        product.batches.push(batch);
      }

      batch.qty =
        Math.max(0, Number(batch.qty) || 0) +
        Number(oldBatch.qty);
    }

    const soldItem = invoice.items.find(
      item => item.productId === allocation.productId
    );

    product.stockHistory.push({
      type: "cancel_sale",
      qty: soldItem ? soldItem.qty : 0,
      date: today(),
      note: "বাতিল ইনভয়েস " + invoice.id +
        " থেকে স্টক ফেরত"
    });
  }

  invoice.cancelled = true;
  invoice.cancelledAt = new Date().toISOString();

  if (!saveProducts(products)) return;

  if (!saveSales(sales)) {
    try {
      if (productsBefore !== null) {
        localStorage.setItem(PRODUCT_KEY, productsBefore);
      }

      if (salesBefore !== null) {
        localStorage.setItem(SALES_KEY, salesBefore);
      }
    } catch (error) {
      alert("সতর্কতা: আগের তথ্য ফিরিয়ে আনা যায়নি।");
    }

    return;
  }

  alert("ইনভয়েস বাতিল হয়েছে এবং স্টক ফেরত এসেছে।");

  renderProductOptions();
  renderSalesHistory();
  showSelectedProduct();
}

/* SALES HISTORY */

function renderSalesHistory() {
  const sales = getSales();

  salesHistory.replaceChildren();

  if (!sales.length) {
    salesHistory.appendChild(
      createElement(
        "p",
        "empty",
        "এখনো কোনো বিক্রয় রেকর্ড নেই।"
      )
    );
    return;
  }

  sales.forEach(invoice => {
    const box = createElement("div", "panel");

    const title = createElement(
      "strong",
      "",
      "ইনভয়েস: " + invoice.id
    );

    const date = createElement(
      "p",
      "",
      "তারিখ: " + (invoice.date || "")
    );

    const customer = createElement(
      "p",
      "",
      "ক্রেতা: " + (invoice.customerName || "নাম দেওয়া হয়নি")
    );

    const itemCount = createElement(
      "p",
      "",
      "পণ্যের ধরন: " + (invoice.items || []).length
    );

    const total = createElement(
      "p",
      "",
      "মোট বিল: " + money(invoice.total)
    );

    const paid = createElement(
      "p",
      "",
      "পরিশোধিত: " + money(invoice.paid)
    );

    const due = createElement(
      "p",
      "",
      "বাকি: " + money(invoice.due)
    );

    box.append(
      title, date, customer,
      itemCount, total, paid, due
    );

    if (invoice.cancelled) {
      const cancelled = createElement(
        "p",
        "",
        "এই ইনভয়েস বাতিল করা হয়েছে।"
      );

      cancelled.style.color = "#dc263e";
      cancelled.style.fontWeight = "700";

      box.appendChild(cancelled);
    } else {
      const cancelButton = createElement(
        "button",
        "",
        "ইনভয়েস বাতিল করুন"
      );

      cancelButton.type = "button";
      cancelButton.style.cssText =
        "padding:10px;border:0;border-radius:8px;" +
        "background:#dc263e;color:white;font-weight:700;";

      cancelButton.addEventListener("click", () => {
        cancelSale(invoice.id);
      });

      box.appendChild(cancelButton);
    }

    salesHistory.appendChild(box);
  });
}

/* TABS */

function showStorageSale() {
  $("storageSaleSection").hidden = false;
  $("deliverySection").hidden = true;

  $("storageSaleTab").classList.add("active");
  $("deliveryTab").classList.remove("active");
}

function showDelivery() {
  $("storageSaleSection").hidden = true;
  $("deliverySection").hidden = false;

  $("deliveryTab").classList.add("active");
  $("storageSaleTab").classList.remove("active");
}

/* EVENTS */

productSelect.addEventListener("change", showSelectedProduct);

$("addToCartBtn").addEventListener("click", addToCart);

paymentType.addEventListener(
  "change",
  updatePaymentPreview
);

paidAmount.addEventListener(
  "input",
  updatePaymentPreview
);

$("confirmSaleBtn").addEventListener(
  "click",
  confirmSale
);

$("storageSaleTab").addEventListener(
  "click",
  showStorageSale
);

$("deliveryTab").addEventListener(
  "click",
  showDelivery
);

/* START */

renderProductOptions();
renderCart();
renderSalesHistory();
updatePaymentPreview();
