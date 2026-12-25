
/* CASH MANAGER - AI BACKGROUND REMOVER */

window.CMBackgroundRemover = {

  module: null,
  loadingPromise: null,

  async load() {
    if (this.module) return true;

    if (this.loadingPromise) {
      return await this.loadingPromise;
    }

    this.loadingPromise = (async () => {
      try {
        const library = await import(
          "https://esm.sh/@imgly/background-removal@1.7.0?bundle"
        );

        this.module =
          library.default || library.removeBackground;

        if (typeof this.module !== "function") {
          throw new Error("AI মডিউল পাওয়া যায়নি");
        }

        return true;

      } catch (error) {
        console.error("Background AI Error:", error);
        this.module = null;
        throw error;

      } finally {
        this.loadingPromise = null;
      }
    })();

    return await this.loadingPromise;
  },

  async remove(imageBlob, onProgress) {

    if (!(imageBlob instanceof Blob)) {
      throw new Error("সঠিক ছবি পাওয়া যায়নি");
    }

    await this.load();

    const result = await this.module(imageBlob, {

      model: "isnet_quint8",

      output: {
        format: "image/png",
        quality: 1,
        type: "foreground"
      },

      progress: (key, current, total) => {
        if (typeof onProgress === "function") {
          const percent = total > 0
            ? Math.round(current / total * 100)
            : 0;

          onProgress({
            key,
            current,
            total,
            percent
          });
        }
      }
    });

    if (!(result instanceof Blob) || result.size === 0) {
      throw new Error("PNG তৈরি করা যায়নি");
    }

    return result;
  }
};

console.log("CM Background Remover Loaded");
