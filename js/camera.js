
/* CASH MANAGER - Stable Camera Connection */

window.CMCamera = {
  stream: null,

  async start(videoElement, facingMode = "environment") {
    this.stop();

    if (!videoElement) {
      throw new Error("ভিডিও এলিমেন্ট পাওয়া যায়নি");
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("ক্যামেরা সুবিধা পাওয়া যাচ্ছে না");
    }

    let stream = null;

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      });

      this.stream = stream;

      videoElement.setAttribute("playsinline", "");
      videoElement.muted = true;
      videoElement.srcObject = stream;

      await Promise.race([
        new Promise((resolve, reject) => {
          if (videoElement.readyState >= 2 &&
              videoElement.videoWidth > 0) {
            resolve();
            return;
          }

          videoElement.addEventListener(
            "loadeddata", resolve, { once: true }
          );

          videoElement.addEventListener(
            "error",
            () => reject(new Error("ভিডিও চালু হয়নি")),
            { once: true }
          );
        }),

        new Promise((_, reject) => {
          setTimeout(() => {
            reject(new Error("ক্যামেরা চালু হতে সময় লাগছে"));
          }, 10000);
        })
      ]);

      await videoElement.play();

      return true;

    } catch (error) {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }

      this.stream = null;
      videoElement.srcObject = null;

      throw error;
    }
  },

  async capture(videoElement) {
    const stream = videoElement.srcObject;

    if (!stream || !stream.active) {
      throw new Error("ক্যামেরা চালু নেই");
    }

    if (!videoElement.videoWidth ||
        !videoElement.videoHeight) {
      throw new Error("ক্যামেরার ছবি প্রস্তুত হয়নি");
    }

    const canvas = document.createElement("canvas");

    canvas.width = videoElement.videoWidth;
    canvas.height = videoElement.videoHeight;

    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("Canvas চালু হয়নি");
    }

    context.drawImage(
      videoElement,
      0,
      0,
      canvas.width,
      canvas.height
    );

    return await new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("ছবি তৈরি করা যায়নি"));
        }
      }, "image/jpeg", 0.90);
    });
  },

  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach(track => {
        track.stop();
      });
    }

    this.stream = null;
  }
};

console.log("CM Camera Loaded");
