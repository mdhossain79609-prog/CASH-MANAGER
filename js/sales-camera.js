
/* =====================================================
   CASH MANAGER - SALES CAMERA ENGINE
   Version: 2.1.0

   AI Camera + Main Store Stock + Manual Confirmation
   Uses:
   - CMCamera
   - CMImageAI
   - CMStockCore
   - CMSales

   IMPORTANT:
   AI match is only a candidate.
   No product is added without user confirmation.
===================================================== */

(() => {
  "use strict";

  const MAIN_STORE = "main";
  const PRODUCT_KEY = "cm_products";

  const $ = id => document.getElementById(id);

  window.CMSalesCamera = {
    stream: null,
    running: false,
    scanning: false,
    starting: false,
    timer: null,

    lastMatch: null,
    lastProductId: null,
    lastScore: 0,

    modelReady: false,
    startSequence: 0,

    scanInterval: 1800,
    minimumSimilarity: 0.80,

    /* =========================================
       START CAMERA + AI
    ========================================= */

    async start() {
      if (this.running || this.starting) return;

      const video = $("salesCameraVideo");

      if (!video || !window.CMCamera) {
        this.message("ক্যামেরা মডিউল পাওয়া যায়নি");
        return;
      }

      if (!window.CMImageAI) {
        this.message("AI ইঞ্জিন পাওয়া যায়নি");
        return;
      }

      if (!window.CMStockCore || !window.CMSales) {
        this.message("স্টক অথবা বিক্রয় মডিউল প্রস্তুত নয়");
        return;
      }

      this.starting = true;

      const sequence = ++this.startSequence;

      try {
        this.message("ক্যামেরা চালু হচ্ছে...");

        const cameraMode =
          $("salesCameraMode")?.value || "environment";

        await window.CMCamera.start(video, cameraMode);

        if (sequence !== this.startSequence) {
          window.CMCamera.stop();
          return;
        }

        this.stream = video.srcObject;
        this.running = true;

        this.message("AI মডেল প্রস্তুত হচ্ছে...");

        /*
         * AI engine loads its model here.
         * Manual sales does not require this camera engine.
         */

        const loaded = await window.CMImageAI.load();

        if (sequence !== this.startSequence) {
          return;
        }

        if (!loaded || !window.CMImageAI.ready) {
          throw new Error("AI মডেল প্রস্তুত করা যায়নি");
        }

        this.modelReady = true;

        this.message(
          "AI প্রস্তুত। পণ্য ক্যামেরার সামনে ধরুন।"
        );

        this.timer = setInterval(() => {
          this.scan();
        }, this.scanInterval);

      } catch (error) {
        console.error("Sales camera start error:", error);

        this.stop(false);

        this.message(
          "ক্যামেরা/AI সমস্যা: " +
          (error.message || "অজানা সমস্যা") +
          "। ম্যানুয়াল বিক্রয় ব্যবহার করতে পারেন।"
        );

      } finally {
        this.starting = false;
      }
    },

    /* =========================================
       SCAN PRODUCT
    ========================================= */

    async scan() {
      if (
        !this.running ||
        this.scanning ||
        !this.modelReady ||
        this.lastMatch
      ) {
        return;
      }

      const video = $("salesCameraVideo");

      if (!video || video.readyState < 2) {
        return;
      }

      this.scanning = true;

      try {
        const embedding =
          window.CMImageAI.getEmbedding(video);

        if (
          !Array.isArray(embedding) &&
          !ArrayBuffer.isView(embedding)
        ) {
          throw new Error("AI বৈশিষ্ট্য তৈরি করা যায়নি");
        }

        const core = window.CMStockCore;
        const products = core.getProducts();

        let bestProduct = null;
        let bestScore = 0;

        for (const product of products) {

          // Inactive products cannot be sold.
          if (product.isActive === false) continue;

          if (!product.productId || !product.photo) {
            continue;
          }

          if (!Array.isArray(product.aiEmbedding)) {
            continue;
          }

          // Main Store stock only.
          const stock = core.getStock(
            product,
            MAIN_STORE
          );

          if (!(Number(stock) > 0)) {
            continue;
          }

          const score = Number(
            window.CMImageAI.similarity(
              embedding,
              product.aiEmbedding
            )
          );

          if (!Number.isFinite(score)) continue;

          if (score > bestScore) {
            bestScore = score;
            bestProduct = product;
          }
        }

        /*
         * Similarity is not guaranteed identification.
         * Show candidate only; never auto-add.
         */

        if (
          bestProduct &&
          bestScore >= this.minimumSimilarity
        ) {
          this.showCandidate(bestProduct, bestScore);

        } else {
          this.hideCandidate();

          this.message(
            "সম্ভাব্য মিল পাওয়া যায়নি। পণ্যটি আবার দেখান অথবা ম্যানুয়াল পদ্ধতি ব্যবহার করুন।"
          );
        }

      } catch (error) {
        console.error("Sales scan error:", error);

        this.message(
          "পণ্য শনাক্তকরণে সমস্যা হয়েছে।"
        );

      } finally {
        this.scanning = false;
      }
    },

    /* =========================================
       SHOW CANDIDATE
    ========================================= */

    showCandidate(product, score) {
      const panel = $("salesRecognitionPanel");
      const image = $("salesDetectedImage");
      const name = $("salesDetectedName");
      const price = $("salesDetectedPrice");
      const stock = $("salesDetectedStock");

      if (!panel || !product) return;

      const productId = String(product.productId || "");

      if (!productId) return;

      const currentStock =
        window.CMStockCore.getStock(
          product,
          MAIN_STORE
        );

      if (!(Number(currentStock) > 0)) {
        this.hideCandidate();

        this.message("প্রধান স্টোরে এই পণ্যের স্টক নেই।");
        return;
      }

      this.lastMatch = product;
      this.lastProductId = productId;
      this.lastScore = score;

      panel.hidden = false;

      if (image) {
        image.src = product.photo || "";
      }

      if (name) {
        name.textContent =
          product.name || "নাম নেই";
      }

      if (price) {
        price.textContent =
          "৳ " + (Number(product.salePrice) || 0);
      }

      if (stock) {
        stock.textContent =
          String(currentStock);
      }

      this.message(
        "সম্ভাব্য পণ্য: " +
        (product.name || "নাম নেই") +
        " | মিলের স্কোর: " +
        (score * 100).toFixed(1) +
        "%। যাচাই করে নিশ্চিত করুন।"
      );
    },

    /* =========================================
       HIDE CANDIDATE
    ========================================= */

    hideCandidate() {
      this.lastMatch = null;
      this.lastProductId = null;
      this.lastScore = 0;

      const panel = $("salesRecognitionPanel");

      if (panel) {
        panel.hidden = true;
      }
    },

    /* =========================================
       CONFIRM PRODUCT
    ========================================= */

    confirm() {
      if (!this.lastProductId) {
        this.message("কোনো পণ্য নির্বাচন করা হয়নি।");
        return;
      }

      if (!window.CMSales) {
        this.message("বিক্রয় মডিউল প্রস্তুত নয়।");
        return;
      }

      const productId = this.lastProductId;

      try {
        const added =
          window.CMSales.addProduct(productId);

        if (added === true) {
          this.hideCandidate();

          this.message(
            "পণ্য কার্টে যোগ হয়েছে। পরবর্তী পণ্য দেখান।"
          );

        } else {
          this.message(
            "পণ্য কার্টে যোগ হয়নি। পণ্য ও প্রধান স্টোরের স্টক পরীক্ষা করুন।"
          );
        }

      } catch (error) {
        console.error("Confirm product error:", error);

        this.message(
          "পণ্য যোগ করতে সমস্যা হয়েছে।"
        );
      }
    },

    /* =========================================
       REJECT CANDIDATE
    ========================================= */

    reject() {
      this.hideCandidate();

      this.message(
        "পণ্য বাতিল হয়েছে। আবার স্ক্যান করুন।"
      );
    },

    /* =========================================
       MAIN STORE STOCK
    ========================================= */

    getStock(product) {
      if (!window.CMStockCore || !product) {
        return 0;
      }

      return window.CMStockCore.getStock(
        product,
        MAIN_STORE
      );
    },

    /* =========================================
       STATUS MESSAGE
    ========================================= */

    message(text) {
      const status = $("salesCameraStatus");

      if (status) {
        status.textContent = text;
      }
    },

    /* =========================================
       STOP CAMERA
    ========================================= */

    stop(showMessage = true) {
      // Invalidate any pending start operation.
      this.startSequence++;

      if (this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }

      if (window.CMCamera) {
        window.CMCamera.stop();
      }

      const video = $("salesCameraVideo");

      if (video) {
        video.pause();

        video.srcObject = null;
      }

      this.stream = null;
      this.running = false;
      this.starting = false;
      this.scanning = false;

      /*
       * Keep loaded AI model ready.
       * Do not unnecessarily reload it on restart.
       */

      this.modelReady =
        Boolean(window.CMImageAI?.ready);

      this.hideCandidate();

      if (showMessage) {
        this.message(
          "ক্যামেরা বন্ধ। কার্টের পণ্য সংরক্ষিত আছে।"
        );
      }
    }
  };

  /* =========================================
     BUTTON + CAMERA SELECTOR CONNECTIONS
     Bind only once.
  ========================================= */

  function bindSalesCameraEvents() {
    const camera = window.CMSalesCamera;

    $("startSalesCameraBtn")
      ?.addEventListener("click", () => {
        camera.start();
      });

    $("stopSalesCameraBtn")
      ?.addEventListener("click", () => {
        camera.stop();
      });

    $("confirmDetectedProductBtn")
      ?.addEventListener("click", () => {
        camera.confirm();
      });

    $("rejectDetectedProductBtn")
      ?.addEventListener("click", () => {
        camera.reject();
      });

    $("salesCameraMode")
      ?.addEventListener("change", async () => {
        if (!camera.running) return;

        camera.stop(false);

        await camera.start();
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      bindSalesCameraEvents,
      { once: true }
    );
  } else {
    bindSalesCameraEvents();
  }

})();
