
/* CASH MANAGER - SALES CAMERA ENGINE */

window.CMSalesCamera = {
  stream: null,
  running: false,
  scanning: false,
  timer: null,
  lastMatch: null,
  modelReady: false,

  async start() {
    if (this.running) return;

    const video = document.getElementById("salesCameraVideo");
    const status = document.getElementById("salesCameraStatus");

    if (!video || !window.CMCamera) {
      this.message("ক্যামেরা মডিউল পাওয়া যায়নি");
      return;
    }

    try {
      this.message("ক্যামেরা চালু হচ্ছে...");

      await window.CMCamera.start(video);

      this.stream = video.srcObject;
      this.running = true;

      this.message("ক্যামেরা চালু। AI প্রস্তুত হচ্ছে...");

      if (!window.CMImageAI) {
        this.message("AI ইঞ্জিন পাওয়া যায়নি");
        return;
      }

      this.modelReady = await window.CMImageAI.load();

      if (!this.modelReady) {
        this.message("AI প্রস্তুত নয়। ম্যানুয়াল বিক্রয় ব্যবহার করুন।");
        return;
      }

      this.message("AI প্রস্তুত। পণ্য ক্যামেরার সামনে ধরুন।");

      this.timer = setInterval(() => {
        this.scan();
      }, 1800);

    } catch (error) {
      console.error(error);
      this.message("ক্যামেরা চালু হয়নি: " + error.message);
      this.stop();
    }
  },

  async scan() {
    if (!this.running || this.scanning || !this.modelReady) {
      return;
    }

    const video = document.getElementById("salesCameraVideo");

    if (!video || video.readyState < 2) return;

    this.scanning = true;

    try {
      const embedding = window.CMImageAI.getEmbedding(video);

      const products = JSON.parse(
        localStorage.getItem("cm_products") || "[]"
      );

      let best = null;
      let bestScore = 0;

      for (const product of products) {
        if (!product.photo) continue;

        const reference = product.aiEmbedding;

        if (!Array.isArray(reference)) continue;

        const score = window.CMImageAI.similarity(
          embedding,
          reference
        );

        if (score > bestScore) {
          bestScore = score;
          best = product;
        }
      }

      /*
       * This is a similarity candidate, not a verified identity.
       * A user must confirm before adding it to the invoice.
       */
      if (best && bestScore >= 0.80) {
        this.showCandidate(best, bestScore);
      } else {
        this.hideCandidate();
        this.message("মিল পাওয়া যায়নি। পণ্যটি আবার দেখান।");
      }

    } catch (error) {
      console.error("Scan error:", error);
      this.message("শনাক্তকরণে সমস্যা হয়েছে");
    } finally {
      this.scanning = false;
    }
  },

  showCandidate(product, score) {
    if (
      this.lastMatch &&
      String(this.lastMatch.productId) === String(product.productId)
    ) {
      return;
    }

    this.lastMatch = product;

    const panel = document.getElementById("salesRecognitionPanel");
    const image = document.getElementById("salesDetectedImage");
    const name = document.getElementById("salesDetectedName");
    const price = document.getElementById("salesDetectedPrice");
    const stock = document.getElementById("salesDetectedStock");

    if (!panel) return;

    panel.hidden = false;

    image.src = product.photo || "";
    name.textContent = product.name || "নাম নেই";
    price.textContent = "৳ " + (Number(product.salePrice) || 0);
    stock.textContent = this.getStock(product);

    this.message(
      "সম্ভাব্য মিল পাওয়া গেছে। মিলের স্কোর: " +
      (score * 100).toFixed(1) +
      "%. নিশ্চিত করুন।"
    );
  },

  hideCandidate() {
    this.lastMatch = null;

    const panel = document.getElementById("salesRecognitionPanel");

    if (panel) panel.hidden = true;
  },

  confirm() {
    if (!this.lastMatch) {
      this.message("কোনো পণ্য নির্বাচন করা হয়নি");
      return;
    }

    const productId = this.lastMatch.productId;

    if (!window.CMSales) {
      this.message("বিক্রয় মডিউল প্রস্তুত নয়");
      return;
    }

    const added = window.CMSales.addProduct(productId);

    if (added !== false) {
      this.message("পণ্য কার্টে যোগ করা হয়েছে");
      this.hideCandidate();
    }
  },

  reject() {
    this.hideCandidate();
    this.message("পণ্য বাতিল করা হয়েছে");
  },

  getStock(product) {
    return (product.batches || []).reduce(
      (sum, batch) => sum + (Number(batch.qty) || 0),
      0
    );
  },

  message(text) {
    const status = document.getElementById("salesCameraStatus");

    if (status) status.textContent = text;
  },

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    if (window.CMCamera) {
      window.CMCamera.stop();
    }

    this.stream = null;
    this.running = false;
    this.scanning = false;
    this.modelReady = false;

    const video = document.getElementById("salesCameraVideo");

    if (video) video.srcObject = null;

    this.message("ক্যামেরা বন্ধ");
  }
};

/* BUTTON CONNECTIONS */

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("startSalesCameraBtn")
    ?.addEventListener("click", () => {
      window.CMSalesCamera.start();
    });

  document.getElementById("stopSalesCameraBtn")
    ?.addEventListener("click", () => {
      window.CMSalesCamera.stop();
    });

  document.getElementById("confirmDetectedProductBtn")
    ?.addEventListener("click", () => {
      window.CMSalesCamera.confirm();
    });

  document.getElementById("rejectDetectedProductBtn")
    ?.addEventListener("click", () => {
      window.CMSalesCamera.reject();
    });
});
