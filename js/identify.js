
const messageBox = document.getElementById("message");
const cameraPanel = document.getElementById("cameraPanel");
const cameraVideo = document.getElementById("cameraVideo");
const capturedImage = document.getElementById("capturedImage");
const cameraMessage = document.getElementById("cameraMessage");

let capturedPhotoUrl = null;

function showMessage(message) {
  messageBox.textContent = message;
  messageBox.hidden = false;
  messageBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function openCamera() {
  cameraPanel.hidden = false;
  capturedImage.hidden = true;
  cameraVideo.hidden = false;
  cameraMessage.textContent = "ক্যামেরা চালু হচ্ছে...";

  if (!window.CMCamera) {
    cameraMessage.textContent = "camera.js ফাইলটি লোড হয়নি।";
    return;
  }

  window.CMCamera.start(cameraVideo)
    .then(() => {
      cameraMessage.textContent = "পণ্যের ছবি তোলার জন্য প্রস্তুত।";
    })
    .catch(() => {
      cameraMessage.textContent =
        "ক্যামেরা চালু হয়নি। অনুমতি, HTTPS এবং ব্রাউজার সেটিংস পরীক্ষা করুন।";
    });
}

function closeCamera() {
  if (window.CMCamera) {
    window.CMCamera.stop();
  }

  cameraPanel.hidden = true;
  cameraVideo.hidden = false;
  capturedImage.hidden = true;
}

document.querySelectorAll("[data-action]").forEach(button => {
  button.addEventListener("click", () => {
    const action = button.dataset.action;

    messageBox.hidden = true;

    switch (action) {
      case "camera":
        openCamera();
        break;

      case "barcode":
        showMessage(
          "বারকোড স্ক্যানার পরবর্তী ধাপে যুক্ত হবে। বারকোড না থাকলে অন্য শনাক্তকরণ পদ্ধতি ব্যবহার করা যাবে।"
        );
        break;

      case "qr":
        showMessage(
          "QR কোড স্ক্যানার পরবর্তী ধাপে যুক্ত হবে।"
        );
        break;

      case "search":
        showMessage(
          "বাংলা বা ইংরেজি নাম দিয়ে পণ্য খোঁজার ব্যবস্থা পরবর্তী ধাপে যুক্ত হবে।"
        );
        break;

      case "product-id":
        showMessage(
          "Product ID দিয়ে পণ্য খোঁজার ব্যবস্থা পরবর্তী ধাপে যুক্ত হবে।"
        );
        break;

      case "list":
        showMessage(
          "এই দোকানে নিবন্ধিত পণ্যের তালিকা এখানে দেখানো হবে।"
        );
        break;

      case "register":
        showMessage(
          "নতুন পণ্য নিবন্ধনের ফর্ম পরবর্তী ধাপে তৈরি হবে।"
        );
        break;

      case "details":
        showMessage(
          "শনাক্ত করা পণ্যের বিস্তারিত তথ্য এখানে দেখানো হবে।"
        );
        break;

      case "confirm":
        showMessage(
          "পণ্য শনাক্ত হওয়ার পর সঠিক পণ্য নিশ্চিত করার ব্যবস্থা এখানে থাকবে।"
        );
        break;

      case "history":
        showMessage(
          "আগের পণ্য শনাক্তকরণের ইতিহাস এখানে দেখানো হবে।"
        );
        break;
    }
  });
});

document.getElementById("closeCamera")
  .addEventListener("click", closeCamera);

document.getElementById("stopCamera")
  .addEventListener("click", closeCamera);

document.getElementById("captureBtn")
  .addEventListener("click", async () => {
    try {
      console.log("Camera stream:", window.CMCamera.stream);
console.log("Video stream:", cameraVideo.srcObject);
console.log("Video readyState:", cameraVideo.readyState);
console.log("Video dimensions:", cameraVideo.videoWidth, cameraVideo.videoHeight);
      const photo = await window.CMCamera.capture(cameraVideo);

      if (!photo) {
        throw new Error("ছবি তৈরি করা যায়নি");
      }

      if (capturedPhotoUrl) {
        URL.revokeObjectURL(capturedPhotoUrl);
      }

      capturedPhotoUrl = URL.createObjectURL(photo);
      capturedImage.src = capturedPhotoUrl;
      capturedImage.hidden = false;
      cameraVideo.hidden = true;

      cameraMessage.textContent =
        "ছবি তোলা হয়েছে। এটি এখনো কোনো পণ্য শনাক্ত করেনি।";

      document.getElementById("retakeBtn").hidden = false;

      window.CMCamera.stop();

    } catch (error) {
  console.error("Photo Capture Error:", error);

  cameraMessage.textContent =
    "সমস্যা: " + (error.message || error.name || "অজানা ত্রুটি");
}
  });

document.getElementById("retakeBtn")
  .addEventListener("click", () => {
    capturedImage.hidden = true;
    cameraVideo.hidden = false;
    document.getElementById("retakeBtn").hidden = true;
    openCamera();
  });

window.addEventListener("pagehide", () => {
  if (window.CMCamera) {
  }

  if (capturedPhotoUrl) {
    URL.revokeObjectURL(capturedPhotoUrl);
  }
});
