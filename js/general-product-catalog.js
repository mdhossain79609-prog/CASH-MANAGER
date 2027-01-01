
/* =====================================================
   CASH MANAGER
   GENERAL PRODUCT CATALOG
   Version: 1.0.0

   Catalog data only.
   Does not create or modify shop stock.
===================================================== */

(() => {
  "use strict";

  const catalog = [
    {
      id: "grocery-001",
      category: "মুদি",
      name: "চাল",
      image: "",
      unit: "কেজি"
    },
    {
      id: "grocery-002",
      category: "মুদি",
      name: "সয়াবিন তেল",
      image: "",
      unit: "লিটার"
    },
    {
      id: "grocery-003",
      category: "মুদি",
      name: "চিনি",
      image: "",
      unit: "কেজি"
    },
    {
      id: "grocery-004",
      category: "মুদি",
      name: "লবণ",
      image: "",
      unit: "প্যাকেট"
    },
    {
      id: "medicine-001",
      category: "ওষুধ",
      name: "প্যারাসিটামল",
      image: "",
      unit: "পিস"
    },
    {
      id: "clothing-001",
      category: "পোশাক",
      name: "টি-শার্ট",
      image: "",
      unit: "পিস"
    },
    {
      id: "electronics-001",
      category: "ইলেকট্রনিক্স",
      name: "মোবাইল চার্জার",
      image: "",
      unit: "পিস"
    },
    {
      id: "cosmetics-001",
      category: "কসমেটিকস",
      name: "শ্যাম্পু",
      image: "",
      unit: "প্যাকেট"
    },
    {
      id: "stationery-001",
      category: "স্টেশনারি",
      name: "খাতা",
      image: "",
      unit: "পিস"
    },
    {
      id: "other-001",
      category: "অন্যান্য",
      name: "অন্যান্য পণ্য",
      image: "",
      unit: "পিস"
    }
  ];

  window.CMGeneralProductCatalog = Object.freeze(
    catalog.map(product =>
      Object.freeze({ ...product })
    )
  );

})();
