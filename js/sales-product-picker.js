
/* =====================================================
   CASH MANAGER - SALES PRODUCT PICKER
   Version: 1.0.0
   Multi Product Selection
   Category + Search + Product Photo
===================================================== */

(() => {
  "use strict";

  const KEY = "cm_sales_picker_selection_v1";

  const $ = id => document.getElementById(id);

  let products = [];
  let selected = new Set();
  let activeCategory = "সব";

  function getProducts() {
    const core = window.CMStockCore;

    if (!core || String(core.version) !== "1.4.1") {
      throw new Error("Stock Core লোড হয়নি অথবা Version সঠিক নয়।");
    }

    const raw = localStorage.getItem("cm_products");
    const data = raw === null ? [] : JSON.parse(raw);

    if (!Array.isArray(data)) {
      throw new Error("পণ্যের তথ্য সঠিক নয়।");
    }

    return data
      .filter(product => {
        if (!product || product.isActive === false) return false;

        const stock = Number(
          core.getStock(product, "main")
        );

        return Number.isFinite(stock) && stock > 0;
      })
      .map(product => ({
        id: String(product.productId || product.id || ""),
        name: product.name || "নাম নেই",
        category: product.category || "অন্যান্য",
        photo: product.photo || "",
        price: Number(product.salePrice) || 0,
        stock: Number(core.getStock(product, "main"))
      }))
      .filter(product => product.id);
  }

  function loadSelection() {
    try {
      const saved = sessionStorage.getItem(KEY);

      if (!saved) return;

      const data = JSON.parse(saved);

      if (
        data &&
        data.version === 1 &&
        Array.isArray(data.ids)
      ) {
        const validIds = new Set(products.map(p => p.id));

        selected = new Set(
          data.ids.filter(id => validIds.has(String(id)))
        );
      }
    } catch (error) {
      console.warn("পণ্য নির্বাচন পড়া যায়নি:", error);
    }
  }

  function saveSelection() {
    sessionStorage.setItem(
      KEY,
      JSON.stringify({
        version: 1,
        ids: [...selected]
      })
    );
  }

  function getCategories() {
    return [
      "সব",
      ...new Set(products.map(p => p.category))
    ];
  }

  function renderCategories() {
    const container = $("categoryList");
    container.innerHTML = "";

    getCategories().forEach(category => {
      const button = document.createElement("button");

      button.type = "button";
      button.className =
        "category-btn" +
        (activeCategory === category ? " active" : "");

      button.textContent = category;

      button.addEventListener("click", () => {
        activeCategory = category;
        renderCategories();
        renderProducts();
      });

      container.appendChild(button);
    });
  }

  function renderProducts() {
    const grid = $("productGrid");
    const search = $("productSearch").value
      .trim()
      .toLowerCase();

    grid.innerHTML = "";

    const filtered = products.filter(product => {
      const categoryMatch =
        activeCategory === "সব" ||
        product.category === activeCategory;

      const searchMatch =
        product.name.toLowerCase().includes(search) ||
        product.category.toLowerCase().includes(search);

      return categoryMatch && searchMatch;
    });

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "empty-message";
      empty.textContent = "কোনো পণ্য পাওয়া যায়নি।";
      grid.appendChild(empty);
    }

    filtered.forEach(product => {
      const card = document.createElement("button");

      card.type = "button";
      card.className = "product-card";

      if (selected.has(product.id)) {
        card.classList.add("selected");
      }

      const mark = document.createElement("span");
      mark.className = "selected-mark";
      mark.textContent = "নির্বাচিত";

      if (product.photo) {
        const image = document.createElement("img");
        image.src = product.photo;
        image.alt = product.name;
        image.loading = "lazy";

        image.onerror = () => {
          const placeholder = document.createElement("div");
          placeholder.className = "product-placeholder";
          placeholder.textContent = "ছবি নেই";
          image.replaceWith(placeholder);
        };

        card.appendChild(image);
      } else {
        const placeholder = document.createElement("div");
        placeholder.className = "product-placeholder";
        placeholder.textContent = "ছবি নেই";
        card.appendChild(placeholder);
      }

      const name = document.createElement("span");
      name.className = "product-name";
      name.textContent = product.name;

      const meta = document.createElement("span");
      meta.className = "product-meta";
      meta.textContent =
        product.category +
        " | স্টক: " + product.stock +
        " | ৳" + product.price.toFixed(2);

      card.append(mark, name, meta);

      card.addEventListener("click", () => {
        if (selected.has(product.id)) {
          selected.delete(product.id);
        } else {
          selected.add(product.id);
        }

        saveSelection();
        renderProducts();
        updateButton();
      });

      grid.appendChild(card);
    });

    $("pickerInfo").textContent =
      "মোট পণ্য: " + products.length +
      " | প্রদর্শিত: " + filtered.length;
  }

  function updateButton() {
    const button = $("addSelectedBtn");

    button.textContent =
      "নির্বাচিত পণ্য ভাউচারে যোগ করুন (" +
      selected.size + ")";

    button.disabled = selected.size === 0;
  }

  function returnToSales() {
    window.location.href = "sales.html";
  }

  function addSelectedProducts() {
    if (!selected.size) return;

    try {
      const core = window.CMStockCore;

      if (!core || String(core.version) !== "1.4.1") {
        throw new Error("Stock Core পাওয়া যায়নি।");
      }

      const freshProducts = getProducts();
      const availableIds = new Set(
        freshProducts.map(product => product.id)
      );

      const ids = [...selected].filter(
        id => availableIds.has(id)
      );

      if (!ids.length) {
        throw new Error(
          "নির্বাচিত পণ্যগুলোর Main Store স্টক আর পাওয়া যাচ্ছে না।"
        );
      }

      const existingDraft = sessionStorage.getItem(
        "cm_sales_draft_v1"
      );

      if (!existingDraft) {
        sessionStorage.setItem(
          "cm_sales_draft_v1",
          JSON.stringify({
            version: 1,
            updatedAt: Date.now(),
            cart: []
          })
        );
      }

      sessionStorage.setItem(
        KEY,
        JSON.stringify({
          version: 1,
          ids: []
        })
      );

      /*
        Sales page loads the shared session draft.
        The actual cart additions are performed on sales.html.
      */

      sessionStorage.setItem(
        "cm_sales_picker_pending_v1",
        JSON.stringify({
          version: 1,
          ids,
          createdAt: Date.now()
        })
      );

      returnToSales();

    } catch (error) {
      alert(error.message || "পণ্য যোগ করা যায়নি।");
    }
  }

  function init() {
    try {
      products = getProducts();

      loadSelection();

      renderCategories();
      renderProducts();
      updateButton();

      $("productSearch").addEventListener(
        "input",
        renderProducts
      );

      $("backBtn").addEventListener(
        "click",
        returnToSales
      );

      $("addSelectedBtn").addEventListener(
        "click",
        addSelectedProducts
      );

    } catch (error) {
      $("pickerInfo").textContent = error.message;
      $("productGrid").textContent = "পণ্য লোড করা যায়নি।";
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, {
      once: true
    });
  } else {
    init();
  }

})();
