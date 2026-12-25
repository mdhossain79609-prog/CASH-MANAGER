
/* CASH MANAGER - AI IMAGE ENGINE */

window.CMImageAI = {
  model: null,
  ready: false,
  loadingPromise: null,

  async load() {
    if (this.ready && this.model) {
      return true;
    }

    /* Wait for an existing loading process */
    if (this.loadingPromise) {
      return await this.loadingPromise;
    }

    this.loadingPromise = this.loadModel();

    try {
      return await this.loadingPromise;
    } finally {
      this.loadingPromise = null;
    }
  },

  async loadModel() {
    this.showStatus("AI মডেল লোড হচ্ছে...");

    try {
      if (!window.tf || !window.mobilenet) {
        throw new Error("AI লাইব্রেরি পাওয়া যায়নি");
      }

      await window.tf.ready();

      this.model = await window.mobilenet.load({
        version: 2,
        alpha: 1.0
      });

      this.ready = true;

      this.showStatus("AI প্রস্তুত");

      return true;

    } catch (error) {
      console.error("AI Load Error:", error);

      this.model = null;
      this.ready = false;

      this.showStatus("AI লোড হয়নি");

      return false;
    }
  },

  getEmbedding(source) {
    if (!this.ready || !this.model) {
      throw new Error("AI এখনো প্রস্তুত নয়");
    }

    const tensor = this.model.infer(source, true);

    try {
      return Array.from(tensor.dataSync());
    } finally {
      tensor.dispose();
    }
  },

  similarity(a, b) {
    if (
      !Array.isArray(a) ||
      !Array.isArray(b) ||
      a.length !== b.length ||
      a.length === 0
    ) {
      return 0;
    }

    let dot = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];

      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    if (!normA || !normB) {
      return 0;
    }

    return dot / (
      Math.sqrt(normA) * Math.sqrt(normB)
    );
  },

  showStatus(message) {
    let status = document.getElementById("aiStatus");

    if (!status) {
      status = document.createElement("div");

      status.id = "aiStatus";

      status.style.cssText =
        "padding:10px;margin:10px 0;border-radius:8px;" +
        "background:#eaf3ff;color:#073477;font-size:13px;";

      const heading = document.querySelector(".scanner-heading");

      if (heading) {
        heading.after(status);
      }
    }

    status.textContent = message;
  }
};
