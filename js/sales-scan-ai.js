
/* CASH MANAGER - AI IMAGE ENGINE */

window.CMImageAI = {
  model: null,
  ready: false,
  loading: false,

  async load() {
    if (this.ready) return true;
    if (this.loading) return false;

    this.loading = true;
    this.showStatus("AI মডেল লোড হচ্ছে...");

    try {
      if (!window.tf || !window.mobilenet) {
        throw new Error("AI লাইব্রেরি পাওয়া যায়নি");
      }

      await tf.ready();

      this.model = await mobilenet.load({
        version: 2,
        alpha: 1.0
      });

      this.ready = true;
      this.showStatus("AI প্রস্তুত");

      return true;

    } catch (error) {
      console.error("AI Load Error:", error);
      this.showStatus("AI লোড হয়নি");
      return false;

    } finally {
      this.loading = false;
    }
  },

  getEmbedding(source) {
    if (!this.ready || !this.model) {
      throw new Error("AI এখনো প্রস্তুত নয়");
    }

    const tensor = this.model.infer(source, true);

    const values = Array.from(tensor.dataSync());

    tensor.dispose();

    return values;
  },

  similarity(a, b) {
    if (!a || !b || a.length !== b.length) {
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

    if (!normA || !normB) return 0;

    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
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

/* Load AI model when page opens */
window.addEventListener("load", () => {
  window.CMImageAI.load();
});
