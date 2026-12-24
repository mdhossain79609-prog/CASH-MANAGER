
/* CASH MANAGER - Camera Connection */

window.CMCamera = {
  stream: null,

  // ক্যামেরা চালু
  async start(videoElement) {
    try {
      this.stop();

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("এই ব্রাউজারে ক্যামেরা সুবিধা নেই");
      }

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" }
        },
        audio: false
      });

      videoElement.srcObject = this.stream;
      videoElement.setAttribute("playsinline", "");
      videoElement.muted = true;

      await new Promise((resolve, reject) => {
        if (videoElement.readyState >= 2 &&
            videoElement.videoWidth > 0) {
          resolve();
          return;
        }

        videoElement.onloadedmetadata = () => resolve();
        videoElement.onerror = () =>
          reject(new Error("ভিডিও চালু হয়নি"));
      });

      await videoElement.play();

      return true;

    } catch (error) {
      console.error("Camera Error:", error);
      this.stop();
      throw error;
    }
  },

  // ছবি তোলা
  async capture(videoElement) {
    if (!this.stream || !this.stream.active) {
      throw new Error("ক্যামেরা চালু নেই");
    }

    if (videoElement.readyState < 2) {
      throw new Error("ক্যামেরা প্রস্তুত হয়নি");
    }

    const width = videoElement.videoWidth;
    const height = videoElement.videoHeight;

    if (!width || !height) {
      throw new Error("ভিডিওর আকার পাওয়া যায়নি");
    }

    const canvas = document.createElement("canvas");

    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("ছবি তৈরির ব্যবস্থা পাওয়া যায়নি");
    }

    context.drawImage(
      videoElement,
      0,
      0,
      width,
      height
    );

    const photo = await new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("ছবি তৈরি করা যায়নি"));
        }
      }, "image/jpeg", 0.90);
    });

    return photo;
  },

  // ক্যামেরা বন্ধ
  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
  }
};
