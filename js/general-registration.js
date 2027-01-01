
/* =====================================================
   CASH MANAGER
   GENERAL PRODUCT REGISTRATION
   Version: 1.0.0

   Catalog Selection
   Category Filter
   Product Search
   Core Controlled Registration
   Zero Initial Stock
===================================================== */

(() => {
  "use strict";

  const CORE_VERSION = "1.4.1";
  const $ = id => document.getElementById(id);

  const catalog = window.CMGeneralProductCatalog;

  const categoryList = $("categoryList");
  const productGrid = $("productGrid");
  const catalogSearch = $("catalogSearch");
  const catalogTitle = $("catalogTitle");
  const productCount = $("productCount");
  const catalogMessage = $("catalogMessage");
  const selectedSection = $("selectedSection");
  const selectedProductsBox = $("selectedProducts");
  const continueButton = $("continueRegistration");
  const messageBox = $("message");

  const categories = [
    "মুদি",
    "ওষুধ",
    "পোশাক",
    "ইলেকট্রনিক্স",
    "কসমেটিকস",
    "স্টেশনারি",
    "অন্যান্য"
  ];

  let activeCategory = "";
  let selectedProducts = new Map();
  let saving = false;

  function showMessage(message, type = "info") {
    messageBox.textContent = message;
    messageBox.hidden = false;

    messageBox.style.color =
      type === "error" ? "#a00000" :
      type === "success" ? "#075c24" : "#17457a";
  }

  function getCore() {
    const core = window.CMStockCore;

    if (!core) {
      throw new Error("Stock Core লোড হয়নি।");
    }

    if (String(core.version) !== CORE_VERSION) {
      throw new Error("Stock Core version mismatch।");
    }

    [
      "getProducts",
      "saveProducts",
      "ensureProduct",
      "getStock",
      "getStoreData"
    ].forEach(method => {
      if (typeof core[method] !== "function") {
        throw new Error("Core API পাওয়া যায়নি: " + method);
      }
    });

    return core;
  }

  function getProductId(product) {
    return String(product.productId || product.id || "");
  }

  function createProductId(products) {
    let id;

    do {
      id = "CM-" + Date.now() + "-" +
        Math.floor(1000 + Math.random() * 9000);
    } while (
      products.some(product => getProductId(product) === id)
    );

    return id;
  }

  function renderCatalog() {
    const query = catalogSearch.value.trim().toLowerCase();

    const filtered = catalog.filter(product => {
      const categoryMatch =
        !activeCategory || product.category === activeCategory;

      const searchMatch =
        !query ||
        product.name.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query);

      return categoryMatch && searchMatch;
    });

    productGrid.replaceChildren();

    catalogTitle.textContent = activeCategory || "সকল পণ্য";
    productCount.textContent = filtered.length + "টি পণ্য";

    catalogMessage.hidden = filtered.length > 0;
    catalogMessage.textContent =
      filtered.length ? "" : "এই ক্যাটাগরিতে কোনো পণ্য পাওয়া যায়নি।";

    filtered.forEach(product => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "product-card";

      const selected = selectedProducts.has(product.id);

      if (selected) card.classList.add("selected");

      const imageArea = document.createElement("div");
      imageArea.className = "product-image-placeholder";

      if (product.image) {
        const img = document.createElement("img");
        img.src = product.image;
        img.alt = product.name;
        img.loading = "lazy";

        img.onerror = () => {
          img.remove();
          imageArea.textContent = "📦";
        };

        imageArea.appendChild(img);
      } else {
        imageArea.textContent = "📦";
      }

      const info = document.createElement("div");
      info.className = "product-info";

      const name = document.createElement("h3");
      name.textContent = product.name;

      const category = document.createElement("span");
      category.className = "product-category";
      category.textContent = product.category;

      info.append(name, category);
      card.append(imageArea, info);

      if (selected) {
        const mark = document.createElement("span");
        mark.className = "selection-mark";
        mark.textContent = "✓";
        card.appendChild(mark);
      }

      card.addEventListener("click", () => {
        toggleProduct(product);
      });

      productGrid.appendChild(card);
    });
  }

  function toggleProduct(product) {
    if (selectedProducts.has(product.id)) {
      selectedProducts.delete(product.id);
    } else {
      selectedProducts.set(product.id, product);
    }

    renderCatalog();
    renderSelected();
  }

  function renderSelected() {
    selectedProductsBox.replaceChildren();

    selectedSection.hidden = selectedProducts.size === 0;
    continueButton.disabled = selectedProducts.size === 0;

    selectedProducts.forEach(product => {
      const item = document.createElement("div");
      item.className = "selected-product";

      const info = document.createElement("div");
      info.className = "selected-name";
      info.textContent = product.name;

      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "বাদ দিন";

      remove.addEventListener("click", () => {
        selectedProducts.delete(product.id);
        renderCatalog();
        renderSelected();
      });

      item.append(info, remove);
      selectedProductsBox.appendChild(item);
    });
  }

  function openRegistrationForm() {
    if (!selectedProducts.size) return;

    const existing = $("generalRegistrationFormPanel");
    if (existing) existing.remove();

    const panel = document.createElement("section");
    panel.id = "generalRegistrationFormPanel";
    panel.className = "selected-section";

    const heading = document.createElement("h2");
    heading.textContent = "নিজস্ব পণ্যের তথ্য পূরণ করুন";

    const description = document.createElement("p");
    description.textContent =
      "প্রতিটি পণ্যের তথ্য যাচাই করে নিবন্ধন করুন। প্রাথমিক স্টক শূন্য থাকবে।";

    const form = document.createElement("form");
    form.id = "generalProductForm";

    const fields = [
      ["company", "কোম্পানির নাম"],
      ["brand", "ব্র্যান্ডের নাম"],
      ["weight", "ওজন / প্যাকেটের পরিমাণ"],
      ["shopSerial", "দোকানের নিজস্ব সিরিয়াল"],
      ["companyCode", "কোম্পানির পণ্য কোড"],
      ["barcode", "বারকোড নম্বর"],
      ["purchasePrice", "ক্রয় মূল্য"],
      ["salePrice", "বিক্রয় মূল্য"]
    ];

    const inputsByProduct = [];

    selectedProducts.forEach(product => {
      const group = document.createElement("fieldset");
      group.className = "general-product-fields";

      const legend = document.createElement("legend");
      legend.textContent = product.name;
      group.appendChild(legend);

      const inputs = {};

      fields.forEach(([key, labelText]) => {
        const label = document.createElement("label");
        label.textContent = labelText;

        const input = document.createElement("input");
        input.type =
          key === "purchasePrice" || key === "salePrice"
            ? "number"
            : "text";

        if (input.type === "number") {
          input.min = "0";
          input.step = "0.01";
        }

        input.placeholder = labelText;
        input.autocomplete = "off";

        label.appendChild(input);
        group.appendChild(label);
        inputs[key] = input;
      });

      const unitLabel = document.createElement("label");
      unitLabel.textContent = "পণ্যের একক *";

      const unit = document.createElement("select");
      unit.required = true;

      [
        product.unit || "পিস",
        "পিস",
        "প্যাকেট",
        "বক্স",
        "কেজি",
        "গ্রাম",
        "লিটার",
        "মিলিলিটার",
        "ডজন",
        "অন্যান্য"
      ].filter((value, index, list) =>
        list.indexOf(value) === index
      ).forEach(value => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        unit.appendChild(option);
      });

      unitLabel.appendChild(unit);
      group.appendChild(unitLabel);

      inputs.unit = unit;
      inputsByProduct.push({ product, inputs });

      form.appendChild(group);
    });

    const storeLabel = document.createElement("label");
    storeLabel.textContent = "কোন স্টোরে নিবন্ধন করবেন? *";

    const store = document.createElement("select");
    store.required = true;

    store.innerHTML = `
      <option value="">স্টোর নির্বাচন করুন</option>
      <option value="main">প্রধান স্টোর</option>
      <option value="reserved">সংরক্ষিত স্টোর</option>
    `;

    storeLabel.appendChild(store);
    form.appendChild(storeLabel);

    const saveButton = document.createElement("button");
    saveButton.type = "submit";
    saveButton.className = "primary-btn";
    saveButton.textContent = "নির্বাচিত পণ্য নিবন্ধন করুন";

    const cancelButton = document.createElement("button");
    cancelButton.type = "button";
    cancelButton.className = "primary-btn";
    cancelButton.textContent = "ফিরে যান";

    cancelButton.addEventListener("click", () => {
      panel.remove();
    });

    form.append(saveButton, cancelButton);

    form.addEventListener("submit", event => {
      event.preventDefault();

      if (saving) return;

      if (!store.value) {
        showMessage("স্টোর নির্বাচন করুন।", "error");
        return;
      }

      try {
        const products = getCore().getProducts();

        if (!Array.isArray(products)) {
          throw new Error("পণ্যের তালিকা সঠিক নয়।");
        }

        const newProducts = inputsByProduct.map(
          ({ product, inputs }) => ({
            productId: createProductId(products),

            name: product.name,
            category: product.category,
            unit: inputs.unit.value,
            storeLocation: store.value,

            company: inputs.company.value.trim(),
            brand: inputs.brand.value.trim(),
            weight: inputs.weight.value.trim(),

            shopSerial: inputs.shopSerial.value.trim(),
            companyCode: inputs.companyCode.value.trim(),
            barcode: inputs.barcode.value.trim(),

            purchasePrice: Number(inputs.purchasePrice.value || 0),
            salePrice: Number(inputs.salePrice.value || 0),

            description: "",

            photo: product.image || "",
            aiEmbedding: null,

            isActive: true,
            createdAt: new Date().toISOString()
          })
        );

        newProducts.forEach(product => {
          if (
            !Number.isFinite(product.purchasePrice) ||
            product.purchasePrice < 0 ||
            !Number.isFinite(product.salePrice) ||
            product.salePrice < 0
          ) {
            throw new Error("ক্রয় বা বিক্রয় মূল্য সঠিক নয়।");
          }
        });

        saving = true;
        saveButton.disabled = true;

        const core = getCore();
        const oldRaw = localStorage.getItem("cm_products");

        try {
          newProducts.forEach(product => {
            core.ensureProduct(product);

            const mainData =
              core.getStoreData(product, "main");

            const reservedData =
              core.getStoreData(product, "reserved");

            if (
              !mainData ||
              !reservedData ||
              !Array.isArray(mainData.batches) ||
              !Array.isArray(reservedData.batches) ||
              Number(core.getStock(product, "main")) !== 0 ||
              Number(core.getStock(product, "reserved")) !== 0
            ) {
              throw new Error(
                "নতুন পণ্যের শূন্য স্টক কাঠামো যাচাই ব্যর্থ হয়েছে।"
              );
            }
          });

          const updated = [...products, ...newProducts];

          core.saveProducts(updated);

          const verified = core.getProducts();

          if (
            !Array.isArray(verified) ||
            !newProducts.every(product =>
              verified.some(item =>
                getProductId(item) === product.productId
              )
            )
          ) {
            throw new Error("পণ্য সংরক্ষণ যাচাই ব্যর্থ হয়েছে।");
          }

        } catch (error) {
          try {
            if (oldRaw === null) {
              localStorage.removeItem("cm_products");
            } else {
              localStorage.setItem("cm_products", oldRaw);
            }
          } catch (rollbackError) {
            console.error("Rollback failed:", rollbackError);
          }

          throw error;
        }

        alert(
          newProducts.length +
          "টি পণ্য সফলভাবে নিবন্ধিত হয়েছে।\nপ্রাথমিক স্টক: ০"
        );

        window.location.href = "identify.html";

      } catch (error) {
        console.error(error);
        showMessage(error.message, "error");
        alert("নিবন্ধন করা যায়নি: " + error.message);

      } finally {
        saving = false;
        saveButton.disabled = false;
      }
    });

    panel.append(heading, description, form);
    selectedSection.after(panel);

    panel.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  function bindEvents() {
    categoryList.querySelectorAll("[data-category]").forEach(button => {
      button.addEventListener("click", () => {
        const category = button.dataset.category;

        activeCategory =
          activeCategory === category ? "" : category;

        categoryList.querySelectorAll("[data-category]")
          .forEach(item => {
            item.classList.toggle(
              "active",
              item.dataset.category === activeCategory
            );
          });

        renderCatalog();
      });
    });

    catalogSearch.addEventListener("input", renderCatalog);

    continueButton.addEventListener(
      "click",
      openRegistrationForm
    );
  }

  function init() {
    try {
      if (!Array.isArray(catalog)) {
        throw new Error("Product Catalog লোড হয়নি।");
      }

      getCore();
      bindEvents();
      renderCatalog();
      renderSelected();

      catalogMessage.hidden = true;

      console.log("CASH MANAGER General Registration 1.0.0 Loaded");

    } catch (error) {
      console.error(error);
      catalogMessage.hidden = false;
      catalogMessage.textContent = error.message;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

})();
