
/* =========================================================
   CASH MANAGER - PRODUCT IDENTIFICATION
   Version: 3.1.0

   Stock Core: 1.4.1
   Core Controlled Product Registration
   AI Product Embedding
   Background Removal
   Safe Product Persistence

   No automatic legacy migration.
   New product starts with zero stock.
========================================================= */

(() => {
  "use strict";

  const CORE_VERSION = "1.4.1";
  const PRODUCT_KEY = "cm_products";

  const $ = id => document.getElementById(id);

  const messageBox = $("message");
  const cameraPanel = $("cameraPanel");
  const cameraVideo = $("cameraVideo");
  const capturedImage = $("capturedImage");
  const cameraMessage = $("cameraMessage");
  const productFormPanel = $("productFormPanel");
  const productForm = $("productForm");
  const progressBar = $("backgroundProgress");
  const previewBox = $("photoPreviewBox");
  const captureBtn = $("captureBtn");
  const retakeBtn = $("retakeBtn");

  let capturedPhotoUrl = null;
  let capturedPhotoData = "";
  let savingProduct = false;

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

  function showMessage(message, type = "info") {
    if (!messageBox) return;

    messageBox.textContent = message;
    messageBox.hidden = false;

    messageBox.style.color =
      type === "error" ? "#a00000" :
      type === "success" ? "#075c24" : "#17457a";

    messageBox.scrollIntoView({
      behavior: "smooth",
      block: "nearest"
    });
  }

  function readProducts() {
    const core = getCore();
    const data = core.getProducts();

    if (!Array.isArray(data)) {
      throw new Error("পণ্যের তথ্যের ফরম্যাট সঠিক নয়।");
    }

    return data;
  }

  function saveProducts(list) {
    const core = getCore();

    if (!Array.isArray(list)) {
      throw new Error("পণ্যের তালিকা সঠিক নয়।");
    }

    core.saveProducts(list);

    const saved = readProducts();

    if (saved.length !== list.length) {
      throw new Error("পণ্য সংরক্ষণ যাচাই ব্যর্থ হয়েছে।");
    }

    return saved;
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
      products.some(product =>
        getProductId(product) === id
      )
    );

    return id;
  }

  function moneyValue(value, label) {
    if (value === "" || value === null || value === undefined) {
      return 0;
    }

    const number = Number(value);

    if (!Number.isFinite(number) || number < 0) {
      throw new Error(label + " সঠিক নয়।");
    }

    return number;
  }

  function cleanupPhotoUrl() {
    if (capturedPhotoUrl) {
      URL.revokeObjectURL(capturedPhotoUrl);
      capturedPhotoUrl = null;
    }
  }

  function showPhotoPreview(blob) {
    cleanupPhotoUrl();

    capturedPhotoUrl = URL.createObjectURL(blob);

    capturedImage.src = capturedPhotoUrl;
    capturedImage.hidden = false;

    if (previewBox) {
      previewBox.hidden = false;
    }

    cameraVideo.hidden = true;
  }

  async function preparePhoto(blob) {
    const bitmap = await createImageBitmap(blob);

    try {
      const maxSize = 900;

      const scale = Math.min(
        1,
        maxSize / Math.max(bitmap.width, bitmap.height)
      );

      const canvas = document.createElement("canvas");

      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);

      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("ছবি প্রস্তুত করা যায়নি।");
      }

      context.drawImage(
        bitmap,
        0,
        0,
        canvas.width,
        canvas.height
      );

      return await new Promise((resolve, reject) => {
        canvas.toBlob(result => {
          if (!result) {
            reject(new Error("ছবি তৈরি হয়নি।"));
            return;
          }

          const reader = new FileReader();

          reader.onload = () => resolve(reader.result);
          reader.onerror = () =>
            reject(new Error("ছবি পড়া যায়নি।"));

          reader.readAsDataURL(result);

        }, "image/jpeg", 0.75);
      });

    } finally {
      bitmap.close();
    }
  }

  async function prepareTransparentPNG(blob) {
    const bitmap = await createImageBitmap(blob);

    try {
      const maxSize = 900;

      const scale = Math.min(
        1,
        maxSize / Math.max(bitmap.width, bitmap.height)
      );

      const canvas = document.createElement("canvas");

      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);

      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Canvas চালু হয়নি।");
      }

      context.clearRect(
        0,
        0,
        canvas.width,
        canvas.height
      );

      context.drawImage(
        bitmap,
        0,
        0,
        canvas.width,
        canvas.height
      );

      return await new Promise((resolve, reject) => {
        canvas.toBlob(result => {
          if (result) resolve(result);
          else reject(new Error("PNG তৈরি হয়নি।"));
        }, "image/png");
      });

    } finally {
      bitmap.close();
    }
  }

  function blobToDataURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onload = () => resolve(reader.result);
      reader.onerror = () =>
        reject(new Error("ছবি সংরক্ষণ করা যায়নি।"));

      reader.readAsDataURL(blob);
    });
  }

  function openCamera() {
    if (!cameraPanel || !cameraVideo) return;

    cameraPanel.hidden = false;
    productFormPanel.hidden = true;

    capturedImage.hidden = true;
    cameraVideo.hidden = false;

    if (previewBox) previewBox.hidden = true;
    if (progressBar) progressBar.hidden = true;

    cameraMessage.textContent = "ক্যামেরা চালু হচ্ছে...";

    if (!window.CMCamera) {
      cameraMessage.textContent = "camera.js লোড হয়নি।";
      return;
    }

    window.CMCamera.start(cameraVideo)
      .then(() => {
        cameraMessage.textContent =
          "পণ্যের ছবি তোলার জন্য প্রস্তুত।";
      })
      .catch(error => {
        cameraMessage.textContent =
          "ক্যামেরা চালু হয়নি। অনুমতি ও সেটিংস পরীক্ষা করুন।";

        console.error(error);
      });
  }

  function closeCamera() {
    if (window.CMCamera) {
      window.CMCamera.stop();
    }

    if (cameraPanel) cameraPanel.hidden = true;
    if (cameraVideo) cameraVideo.hidden = false;
    if (capturedImage) capturedImage.hidden = true;
    if (productFormPanel) productFormPanel.hidden = true;

    if (previewBox) previewBox.hidden = true;
    if (progressBar) progressBar.hidden = true;

    cleanupPhotoUrl();
  }

  async function capturePhoto() {
    if (!window.CMCamera) {
      throw new Error("ক্যামেরা মডিউল পাওয়া যায়নি।");
    }

    captureBtn.disabled = true;
    cameraMessage.textContent = "ছবি তোলা হচ্ছে...";

    try {
      const originalPhoto =
        await window.CMCamera.capture(cameraVideo);

      if (!(originalPhoto instanceof Blob)) {
        throw new Error("ছবি তৈরি করা যায়নি।");
      }

      capturedPhotoData = await preparePhoto(originalPhoto);

      showPhotoPreview(originalPhoto);

      if (progressBar) {
        progressBar.hidden = false;
        progressBar.value = 0;
      }

      cameraMessage.textContent =
        "ছবি নির্বাচন হয়েছে। ব্যাকগ্রাউন্ড সরানোর চেষ্টা চলছে...";

      try {
        if (!window.CMBackgroundRemover) {
          throw new Error("Background Remover পাওয়া যায়নি।");
        }

        const transparentBlob =
          await window.CMBackgroundRemover.remove(
            originalPhoto,
            progress => {
              if (progressBar) {
                progressBar.value =
                  Number(progress.percent || 0);
              }

              cameraMessage.textContent =
                "ব্যাকগ্রাউন্ড সরানো হচ্ছে... " +
                Number(progress.percent || 0) + "%";
            }
          );

        const pngBlob =
          await prepareTransparentPNG(transparentBlob);

        const pngData =
          await blobToDataURL(pngBlob);

        showPhotoPreview(pngBlob);
        capturedPhotoData = pngData;

        cameraMessage.textContent =
          "স্বচ্ছ PNG প্রস্তুত হয়েছে।";

      } catch (error) {
        console.error("Background Removal:", error);

        cameraMessage.textContent =
          "ব্যাকগ্রাউন্ড সরানো যায়নি। মূল ছবি ব্যবহার হবে।";
      }

      if (progressBar) progressBar.hidden = true;

      productFormPanel.hidden = false;
      retakeBtn.hidden = false;

    } catch (error) {
      cameraMessage.textContent =
        "সমস্যা: " + error.message;

      console.error(error);

    } finally {
      captureBtn.disabled = false;
    }
  }

  function resetPhoto() {
    cleanupPhotoUrl();

    capturedPhotoData = "";

    if (capturedImage) {
      capturedImage.removeAttribute("src");
      capturedImage.hidden = true;
    }

    if (previewBox) previewBox.hidden = true;
    if (progressBar) progressBar.hidden = true;
  }

  function openRegistrationForm() {
    resetPhoto();

    productForm.reset();

    cameraPanel.hidden = false;
    cameraVideo.hidden = true;
    productFormPanel.hidden = false;

    cameraMessage.textContent =
      "ছবি ছাড়াও পণ্যের তথ্য লিখে নিবন্ধন করতে পারবেন।";
  }

  async function createProductEmbedding(photoData) {
    if (!photoData || !window.CMImageAI) {
      return null;
    }

    const ready = await window.CMImageAI.load();

    if (!ready) return null;

    const image = new Image();

    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () =>
        reject(new Error("AI ছবিটি পড়তে পারেনি।"));

      image.src = photoData;
    });

    const embedding =
      window.CMImageAI.getEmbedding(image);

    if (!Array.isArray(embedding) || !embedding.length) {
      return null;
    }

    return embedding;
  }

  function buildProduct(products) {
    const name = $("productName").value.trim();
    const category = $("productCategory").value;
    const unit = $("productUnit").value;
    const storeLocation = $("productStore").value;

    if (!name || !category || !unit) {
      throw new Error(
        "পণ্যের নাম, ক্যাটাগরি ও একক পূরণ করুন।"
      );
    }

    if (!["main", "reserved"].includes(storeLocation)) {
      throw new Error("সঠিক স্টোর নির্বাচন করুন।");
    }

    return {
      productId: createProductId(products),

      name,
      category,
      unit,
      storeLocation,

      company: $("companyName").value.trim(),
      brand: $("brandName").value.trim(),
      weight: $("productWeight").value.trim(),

      shopSerial: $("shopSerial").value.trim(),
      companyCode: $("companyCode").value.trim(),
      barcode: $("barcodeNumber").value.trim(),

      purchasePrice: moneyValue(
        $("purchasePrice").value,
        "ক্রয় মূল্য"
      ),

      salePrice: moneyValue(
        $("salePrice").value,
        "বিক্রয় মূল্য"
      ),

      description: $("productDescription").value.trim(),

      photo: capturedPhotoData,
      aiEmbedding: null,

      isActive: true,
      createdAt: new Date().toISOString()
    };
  }

  function registerProduct(product) {
    const core = getCore();

    const products = readProducts();

    if (
      products.some(item =>
        getProductId(item) === product.productId
      )
    ) {
      throw new Error("এই Product ID আগে থেকেই আছে।");
    }

    const oldRaw = localStorage.getItem(PRODUCT_KEY);

    try {
      // Initialize only this new product.
      // Existing products are not migrated or modified.
      core.ensureProduct(product);

      const mainData = core.getStoreData(product, "main");
      const reservedData = core.getStoreData(product, "reserved");

      if (
        !mainData ||
        !reservedData ||
        !Array.isArray(mainData.batches) ||
        !Array.isArray(reservedData.batches)
      ) {
        throw new Error("নতুন পণ্যের স্টোর কাঠামো প্রস্তুত হয়নি।");
      }

      if (
        Number(core.getStock(product, "main")) !== 0 ||
        Number(core.getStock(product, "reserved")) !== 0
      ) {
        throw new Error("নতুন পণ্যের প্রাথমিক স্টক শূন্য নয়।");
      }

      products.push(product);

      const saved = saveProducts(products);

      const verified = saved.find(
        item => getProductId(item) === product.productId
      );

      if (!verified) {
        throw new Error("পণ্য সংরক্ষণ যাচাই ব্যর্থ হয়েছে।");
      }

      return verified;

    } catch (error) {
      // Best-effort rollback. LocalStorage is not a DB transaction.
      try {
        if (oldRaw === null) {
          localStorage.removeItem(PRODUCT_KEY);
        } else {
          localStorage.setItem(PRODUCT_KEY, oldRaw);
        }
      } catch (rollbackError) {
        console.error("Rollback failed:", rollbackError);
      }

      throw error;
    }
  }

  async function submitProduct(event) {
    event.preventDefault();

    if (savingProduct) return;

    savingProduct = true;

    const submitButton = productForm.querySelector(
      'button[type="submit"], input[type="submit"]'
    );

    if (submitButton) submitButton.disabled = true;

    try {
      const products = readProducts();
      const product = buildProduct(products);

      if (product.photo) {
        cameraMessage.textContent =
          "AI ছবির তথ্য তৈরি হচ্ছে...";

        try {
          product.aiEmbedding =
            await createProductEmbedding(product.photo);
        } catch (error) {
          console.error("AI Embedding:", error);
          product.aiEmbedding = null;
        }
      }

      registerProduct(product);

      let result =
        "পণ্য নিবন্ধন সম্পন্ন হয়েছে।\n" +
        "Product ID: " + product.productId +
        "\nপ্রাথমিক স্টক: ০";

      if (product.aiEmbedding) {
        result += "\nAI ছবির তথ্য সংরক্ষিত হয়েছে।";
      } else if (product.photo) {
        result += "\nAI তথ্য তৈরি হয়নি। ছবি সংরক্ষিত হয়েছে।";
      } else {
        result += "\nছবি ছাড়া পণ্য নিবন্ধন হয়েছে।";
      }

      alert(result);

      productForm.reset();
      resetPhoto();
      closeCamera();

      showMessage("নতুন পণ্য সফলভাবে নিবন্ধিত হয়েছে।", "success");

    } catch (error) {
      console.error(error);
      showMessage(error.message, "error");
      alert("পণ্য সংরক্ষণ করা যায়নি: " + error.message);

    } finally {
      savingProduct = false;

      if (submitButton) submitButton.disabled = false;
    }
  }

  async function updateOldProductAI() {
    const button = $("updateOldAIButton");

    if (button) {
      button.disabled = true;
      button.textContent = "AI তথ্য তৈরি হচ্ছে...";
    }

    try {
      const core = getCore();

      if (!window.CMImageAI) {
        throw new Error("CMImageAI পাওয়া যায়নি।");
      }

      if (!await window.CMImageAI.load()) {
        throw new Error("AI মডেল লোড হয়নি।");
      }

      const products = readProducts();
      const oldRaw = localStorage.getItem(PRODUCT_KEY);

      let updated = 0;
      let skipped = 0;

      try {
        for (const product of products) {
          if (
            !product.photo ||
            Array.isArray(product.aiEmbedding)
          ) {
            skipped++;
            continue;
          }

          try {
            product.aiEmbedding =
              await createProductEmbedding(product.photo);

            if (product.aiEmbedding) updated++;
            else skipped++;

          } catch (error) {
            console.error(error);
            skipped++;
          }
        }

        saveProducts(products);

      } catch (error) {
        try {
          if (oldRaw === null) {
            localStorage.removeItem(PRODUCT_KEY);
          } else {
            localStorage.setItem(PRODUCT_KEY, oldRaw);
          }
        } catch {}

        throw error;
      }

      alert(
        "AI তথ্য তৈরির কাজ শেষ।\n" +
        "আপডেট হয়েছে: " + updated +
        "\nবাদ গেছে: " + skipped
      );

    } catch (error) {
      alert("সমস্যা: " + error.message);
      console.error(error);

    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = "পুরোনো পণ্যের AI তথ্য তৈরি";
      }
    }
  }

  function bindEvents() {
    captureBtn?.addEventListener("click", capturePhoto);

    retakeBtn?.addEventListener("click", () => {
      resetPhoto();
      productFormPanel.hidden = true;
      openCamera();
    });

    $("closeCamera")?.addEventListener("click", closeCamera);
    $("stopCamera")?.addEventListener("click", closeCamera);

    productForm?.addEventListener("submit", submitProduct);

    $("updateOldAIButton")?.addEventListener(
      "click",
      updateOldProductAI
    );

    document.querySelectorAll("[data-action]").forEach(button => {
      button.addEventListener("click", () => {
        const action = button.dataset.action;

        if (messageBox) messageBox.hidden = true;

        switch (action) {
          case "camera":
            openCamera();
            break;

          case "register":
            openRegistrationForm();
            break;
                        case "general-register":
            window.location.href = "general-registration.html";
            break;

          case "list":
            try {
              showMessage(
                "মোট নিবন্ধিত পণ্য: " + readProducts().length
              );
            } catch (error) {
              showMessage(error.message, "error");
            }
            break;

          case "barcode":
            showMessage("বারকোড স্ক্যানার পরবর্তী ধাপে যুক্ত হবে।");
            break;

          case "qr":
            showMessage("QR স্ক্যানার পরবর্তী ধাপে যুক্ত হবে।");
            break;

          case "search":
            showMessage("পণ্যের নাম দিয়ে খোঁজার ব্যবস্থা পরবর্তী ধাপে যুক্ত হবে।");
            break;

          case "product-id":
            showMessage("Product ID দিয়ে খোঁজার ব্যবস্থা পরবর্তী ধাপে যুক্ত হবে।");
            break;

          case "details":
            showMessage("পণ্যের বিস্তারিত ব্যবস্থা পরবর্তী ধাপে যুক্ত হবে।");
            break;

          case "confirm":
            showMessage("পণ্য নিশ্চিত করার ব্যবস্থা পরবর্তী ধাপে যুক্ত হবে।");
            break;

          case "history":
            showMessage("শনাক্তকরণ ইতিহাস পরবর্তী ধাপে যুক্ত হবে।");
            break;
        }
      });
    });
  }
function init() {
  try {
    getCore();

    // আগে সব বাটনের Event যুক্ত হবে
    bindEvents();

    // এরপর Product Data পড়া হবে
    try {
      readProducts();
    } catch (error) {
      console.error("Product Data Read Error:", error);
      showMessage(error.message, "error");
    }

    console.log("CASH MANAGER Identify 3.1.0 Loaded");

  } catch (error) {
    console.error(error);
    showMessage(error.message, "error");
  }
}

  window.CMUpdateOldProductAI = updateOldProductAI;

  window.CMIdentify = {
    refresh() {
      try {
        readProducts();
        return true;
      } catch (error) {
        showMessage(error.message, "error");
        return false;
      }
    },

    openCamera,
    closeCamera,
    registerProduct
  };

  window.addEventListener("pagehide", () => {
    if (window.CMCamera) {
      window.CMCamera.stop();
    }

    cleanupPhotoUrl();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

})();
