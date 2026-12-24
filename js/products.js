
/* CASH MANAGER - Saved Products List */

const productList = document.getElementById("productList");
const totalProducts = document.getElementById("totalProducts");
const searchProduct = document.getElementById("searchProduct");
const emptyMessage = document.getElementById("emptyMessage");

function getProducts() {
  try {
    return JSON.parse(localStorage.getItem("cm_products") || "[]");
  } catch (error) {
    return [];
  }
}

function createElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function showDetails(product) {
  const details = [
    "পণ্যের নাম: " + product.name,
    "Product ID: " + product.productId,
    "ক্যাটাগরি: " + product.category,
    "একক: " + product.unit,
    "কোম্পানি: " + (product.company || "দেওয়া হয়নি"),
    "ব্র্যান্ড: " + (product.brand || "দেওয়া হয়নি"),
    "ওজন: " + (product.weight || "দেওয়া হয়নি"),
    "দোকানের সিরিয়াল: " + (product.shopSerial || "দেওয়া হয়নি"),
    "কোম্পানি কোড: " + (product.companyCode || "দেওয়া হয়নি"),
    "বারকোড: " + (product.barcode || "দেওয়া হয়নি"),
    "ক্রয় মূল্য: " + (product.purchasePrice || "দেওয়া হয়নি"),
    "বিক্রয় মূল্য: " + (product.salePrice || "দেওয়া হয়নি"),
    "বিবরণ: " + (product.description || "দেওয়া হয়নি")
  ];

  alert(details.join("\n"));
}

function renderProducts() {
  const products = getProducts();
  const keyword = searchProduct.value.trim().toLowerCase();

  const filtered = products.filter(product => {
    const name = (product.name || "").toLowerCase();
    const id = (product.productId || "").toLowerCase();
    const barcode = (product.barcode || "").toLowerCase();

    return name.includes(keyword) ||
      id.includes(keyword) ||
      barcode.includes(keyword);
  });

  totalProducts.textContent = products.length;
  productList.replaceChildren();

  emptyMessage.hidden = filtered.length !== 0;

  if (products.length === 0) {
    emptyMessage.textContent =
      "এখনো কোনো পণ্য নিবন্ধন করা হয়নি।";
  } else if (filtered.length === 0) {
    emptyMessage.textContent =
      "আপনার খোঁজা পণ্যটি পাওয়া যায়নি।";
  }

  filtered.forEach(product => {
    const card = createElement("article", "product-card");

    const image = createElement("img", "product-image");
    image.alt = product.name || "পণ্যের ছবি";

    if (product.photo) {
      image.src = product.photo;
    } else {
      image.alt = "ছবি দেওয়া হয়নি";
    }

    const info = createElement("div", "product-info");

    const name = createElement("h3", "", product.name || "নাম নেই");

    const id = createElement(
      "p",
      "product-id",
      "ID: " + (product.productId || "নেই")
    );

    const category = createElement(
      "p",
      "",
      "ক্যাটাগরি: " + (product.category || "নেই")
    );

    const unit = createElement(
      "p",
      "",
      "একক: " + (product.unit || "নেই")
    );

    const button = createElement(
      "button",
      "details-btn",
      "বিস্তারিত দেখুন"
    );

    button.type = "button";
    button.addEventListener("click", () => showDetails(product));

    info.append(name, id, category, unit, button);
    card.append(image, info);
    productList.append(card);
  });
}

searchProduct.addEventListener("input", renderProducts);

renderProducts();

window.addEventListener("pageshow", renderProducts);
