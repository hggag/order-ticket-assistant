/**
 * @project   CS Ticket Creation Assistant
 * @author    Mohamed Hagag
 * @summary   Chrome extension (content script) that speeds up ticket creation
 *            for a supermarket chain's contact-center agents. It floats a
 *            one-click menu of common request types on top of the helpdesk
 *            portal, auto-detects the customer's phone / order number /
 *            branch straight from the page, pre-fills the new-ticket form,
 *            and generates a delivery-note PDF on request.
 *
 * @note      This is a sanitized portfolio version of a tool used in
 *            production. All company-specific values (helpdesk domain,
 *            branch list, ticket-template IDs) have been replaced with
 *            placeholders — swap in `APP_CONFIG` and `STORE_DETECTION_RULES`
 *            to point it at a real deployment. The branch list below keeps
 *            only a handful of example entries; the real one covers the
 *            full store network with far more address variants per branch.
 *
 *            The pure logic (text normalization, phone / order parsing,
 *            branch matching) lives in lib/helpers.js, which has no DOM or
 *            chrome.* dependency and is covered by unit tests (see /test).
 */

(function () {
  // =========================================================================
  // 0. Configuration — replace with your own values
  // =========================================================================
  const APP_CONFIG = {
    // Domain of the helpdesk/ticketing portal
    helpdeskDomain: "helpdesk.yourcompany.example.com",
    // Domain of the internal order-tracking app (where the floating menu appears)
    ordersDomain: "orders.yourcompany.example.com",

    // "New ticket" page of the helpdesk. The template id is appended as a query
    // parameter:  https://<helpdeskDomain><newTicketPath>?<templateParam>=<id>
    newTicketPath: "/app/YOUR_PORTAL/ui/requests/add",
    templateParam: "YOUR_TEMPLATE_PARAM",

    // DOM ids of the custom ticket fields that are pre-filled
    fieldIds: {
      phone: "YOUR_PHONE_FIELD_ID",
      order: "YOUR_ORDER_FIELD_ID",
      zeroOrderFlag: "YOUR_FLAG_FIELD_ID",
    },

    // Visible labels of the dropdowns that are auto-selected
    fieldLabels: { store: "Store", subCategory: "Sub Category", item: "Item" },

    // Structural selectors of the ticket form
    selectors: {
      formField: ".form-field", // wrapper that holds a label + its dropdown
      editorFrame: "iframe.rich-text-editor", // description editor (iframe)
      submitButton: "#submit-btn",
    },

    // While this text is still in the description, Submit stays locked
    placeholderMarker: "اكتب المنتج هنا",
  };

  /** Builds the URL of the "new ticket" page for a given template id. */
  const buildTicketUrl = (templateId) =>
    `https://${APP_CONFIG.helpdeskDomain}${APP_CONFIG.newTicketPath}?${APP_CONFIG.templateParam}=${templateId}`;

  // Pure, unit-tested logic (loaded before this file, see manifest.json)
  if (typeof CSHelperLib === "undefined") {
    console.error("[CS Helper] lib/helpers.js was not loaded");
    return;
  }
  const { normalizeArabicText, pickPhone, parseOrderNumber, resolveStore } = CSHelperLib;

  const currentUrl = window.location.href;

  // =========================================================================
  // Store detection rules — sample data lives in lib/store-rules.js
  // (replace with your own branch list; data-quality tests in /test check it)
  // =========================================================================
  if (typeof CSStoreRules === "undefined") {
    console.error("[CS Helper] lib/store-rules.js was not loaded");
    return;
  }
  const STORE_DETECTION_RULES = CSStoreRules;

  // =========================================================================
  // 1. Data extraction (Extract phone / address / order number from the page)
  // =========================================================================

  /**
   * Collects phone-number candidates from the page and lets pickPhone() choose.
   * (Strict 01xxxxxxxxx format wins over loose digit strings such as order
   * numbers — see lib/helpers.js and test/phone.test.js.)
   */
  function extractPhoneNumber() {
    const texts = [];
    document.querySelectorAll("label, span, dd, p, div, b, strong").forEach((el) => {
      const clean = el.textContent.trim().replace(/\s/g, "");
      if (clean && clean.length <= 16) texts.push(clean); // phone numbers are short
    });

    const phoneInput = document.querySelector('input#phone, input[name="phone"]');
    const inputValues = Array.from(document.querySelectorAll("input")).map((i) => i.value);

    return pickPhone({
      texts,
      phoneInputValue: phoneInput ? phoneInput.value : "",
      inputValues,
    });
  }

  /** Returns every text candidate on the page that could plausibly be the customer address. */
  function extractAddress() {
    const selectors = ["span.text-black.font-medium", "span.text-black.font-normal.text-right"];
    const candidates = [];

    selectors.forEach((selector) => {
      document.querySelectorAll(selector).forEach((el) => {
        const text = el.textContent.trim();
        if (text.length > 5 && text !== "العنوان") candidates.push(text);
      });
    });

    return candidates;
  }

  /** Reads the order number from the page heading, falling back to any labeled element. */
  function extractOrderNumber() {
    const h1 = document.querySelector("h1");
    let labelText = "";

    if (h1 && h1.textContent.includes("طلب رقم")) {
      labelText = h1.textContent;
    } else {
      const textElements = document.querySelectorAll("label, span, dd, p, div, b, strong");
      const orderLabel = Array.from(textElements).find((el) => el.textContent.includes("طلب رقم"));
      labelText = orderLabel ? orderLabel.textContent : "";
    }

    return parseOrderNumber(labelText);
  }

  /** Pulls together phone / order / branch for the current ticket. */
  function getCustomerData() {
    return {
      phone: extractPhoneNumber(),
      order: extractOrderNumber(),
      // Every address candidate is matched independently; if they disagree the
      // branch is left empty (see resolveStore in lib/helpers.js).
      store: resolveStore(extractAddress(), STORE_DETECTION_RULES),
    };
  }

  // =========================================================================
  // 2. PDF generation (delivery-note export)
  // =========================================================================
  function generatePDF(orderNum) {
    if (typeof html2pdf === "undefined") return;
    window.scrollTo(0, document.body.scrollHeight);
    setTimeout(() => {
      window.scrollTo(0, 0);
      const element = document.querySelector("main") || document.body;
      const pdfConfig = {
        margin: 0,
        filename: "Order_" + orderNum + ".pdf",
        image: { type: "jpeg", quality: 1.0 },
        html2canvas: { scale: 2, useCORS: true, logging: false, letterRendering: true },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        pagebreak: { mode: ["avoid-all", "css", "legacy"] },
      };
      html2pdf().set(pdfConfig).from(element).save();
    }, 800);
  }

  // =========================================================================
  // 3. Menu data (data-driven UI — the whole floating menu is generated from
  //    this array instead of hand-built DOM, so adding a new request type
  //    doesn't touch any rendering code)
  // =========================================================================
  const CONFIG_MENU_ITEMS = [
    {
      type: "submenu", text: "Flyer - فلاير", icon: "📄", color: "#e67e22", templateId: "YOUR_TEMPLATE_ID_FLYER",
      customDesc: "اخر ست ارقام من البطاقة :\nرقم الفاوتشر :\nالقيمة :\nالرقم السري :\nرقم التلفون المسجل في البنك :\n",
      options: [
        { t: "نقاط الأهلي", i: "البنك الاهلي" },
        { t: "نقاط CIB", i: "CIB" },
        { t: "نقاط إسكندرية", i: "اسكندرية" },
      ]
    },
    {
      type: "submenu", text: "استفسار منتج", icon: "🔍", color: "#00bcd4", templateId: "YOUR_TEMPLATE_ID_PRODUCT_INQUIRY",
      options: [
        { t: "📝 تفاصيل", s: "Product", i: "Product Info", msg: "العميل كان بيستفسر عن تفاصيل منتج \n اكتب المنتج هنا\n تم ابلاغ العميل بالتفاصيل" },
        { t: "📦 مخزون", s: "Product", i: "Stock", msg: "العميل كان بيستفسر عن مخزون منتج \n اكتب المنتج هنا\n تم ابلاغ العميل بالمخزون" },
        { t: "💰 سعر", s: "Product", i: "Price", msg: "العميل كان بيستفسر عن سعر منتج \n اكتب المنتج هنا\n تم ابلاغ العميل بالسعر" },
      ]
    },
    {
      type: "submenu", text: "مكالمة متابعه", icon: "📞", color: "#673ab7", templateId: "YOUR_TEMPLATE_ID_FOLLOWUP",
      options: [
        { t: "✅ تم الرد", s: "Follow Up Call", i: "Reached", msg: "تم التواصل مع العميل وأبلاغه ب" },
        { t: "❌ لم يتم الرد", s: "Follow Up Call", i: "Un-reached", msg: "تم التواصل مع العميل اكثر من مرة ولم يتم الرد" },
      ]
    },
    {
      type: "submenu", text: "تقديم شكوي", icon: "⚠️", color: "#dc3545", templateId: "YOUR_TEMPLATE_ID_COMPLAINT",
      options: [
        { t: "🚫عناصر مفقودة", s: "Missing Item", i: "", msg: "يشكو العميل من عدم وصول منتج : \n تم الاعتذار للعميل وتم عمل اوردر جديد برقم : \nتم عمل طلب جديد برقم : \n\nرقم عملية البيع:" },
        { t: "🩹جودة منتج", s: "product Quality", i: "", msg: "يشكو العميل من جودة منتج : \nحيث ان المنتج :\n تم الاعتذار للعميل وتم عمل اوردر جديد برقم : \n رقم عملية البيع" },
      ]
    },
    { type: "direct", text: "تعديل طلب", icon: "✏️", color: "#6c757d", templateId: "YOUR_TEMPLATE_ID_EDIT_ORDER", desc: "تم التواصل للتعديل علي الاوردر \n اضافة : \n حذف : " },
    { type: "direct", text: "متابعة طلب", icon: "🚚", color: "#ffc107", templateId: "YOUR_TEMPLATE_ID_TRACK_ORDER", desc: "استفسار عن موعد التوصيل" },
    { type: "direct", text: "طلب جديد", icon: "🛒", color: "#28a745", templateId: "YOUR_TEMPLATE_ID_NEW_ORDER", desc: "إنشاء طلب جديد للعميل", generatePdf: true }
  ];

  // =========================================================================
  // 4. UI rendering — floating menu injected on the order-tracking page
  // =========================================================================
  if (currentUrl.includes(APP_CONFIG.ordersDomain) && !currentUrl.includes(APP_CONFIG.helpdeskDomain)) {
    const style = document.createElement("style");
    style.textContent = `
    @keyframes fadeIn { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
    .helper-master-div { position: fixed; bottom: 25px; left: 25px; z-index: 9999999; display: flex; flex-direction: column; align-items: center; }
    #main-toggle-gold { width: 240px; height: 45px; background: #333; color: #fff; border: none; border-radius: 5px; cursor: pointer; font-weight: bold; font-size: 20px; transition: background 0.3s; margin-top: 0; box-shadow: 0 4px 15px rgba(0,0,0,0.3); z-index: 200; position: relative; }
    .helper-btn-gold { padding: 0 30px; border: none; border-radius: 5px; width: 240px; height: 45px; cursor: pointer; font-weight: bold; color: white; display: flex; justify-content: center; align-items: center; gap: 12px; transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1); margin-bottom: 10px !important; font-size: 20px; animation: fadeIn 0.2s ease-out; position: relative; }
    .helper-btn-gold:hover { filter: brightness(1.1); transform: scale(1.02); }
    .dimmed-element { opacity: 0.4; filter: blur(2px) grayscale(50%); pointer-events: none !important; transition: all 0.4s ease; }
    .focused-element { opacity: 1 !important; filter: blur(0) grayscale(0%) !important; z-index: 300 !important; pointer-events: auto !important; }
    .inquiry-wrapper-box { display: flex; flex-direction: column-reverse; width: 240px; align-items: center; margin-bottom: 10px !important; position: relative; }
    .sub-group-wrapper { display: flex; flex-direction: column-reverse; gap: 8px; width: 100%; align-items: center; overflow: hidden; max-height: 0; opacity: 0; transition: max-height 0.4s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.3s ease, margin 0.3s ease; }
    .sub-group-wrapper.open { max-height: 400px; opacity: 1; margin-bottom: 10px; }
    .sub-btn-nitro { padding: 0 15px; background: #4dd0e1 !important; color: #fff; border: none; border-radius: 5px; cursor: pointer; text-align: center; font-size: 16px; font-weight: bold; transition: 0.2s; width: 192px; height: 40px; display: flex; justify-content: center; align-items: center; gap: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.15); }
    .sub-btn-nitro:hover { transform: scale(1.03); filter: brightness(1.05); }
    #main-toggle-gold.toggle-closed { background: #343a40; }
    #main-toggle-gold.toggle-open { background: #dc3545; }
    .signature-badge { position: absolute; bottom: 4px; right: 10px; font-size: 10.5px; opacity: .7; pointer-events: none; padding: 0 3px; letter-spacing: 0.3px; }
    `;
    document.head.appendChild(style);

    const container = document.createElement("div");
    container.className = "helper-master-div";

    const menuWrap = document.createElement("div");
    menuWrap.style.cssText = "display: none; flex-direction: column-reverse; position: absolute; bottom: 100%; margin-bottom: 12px; left: 0; width: 100%; pointer-events: none;";

    const updateUIFocus = (activeBox) => {
      const allTopLevelItems = Array.from(menuWrap.children);
      const isAnySubOpen = activeBox && activeBox.querySelector(".sub-group-wrapper.open");

      allTopLevelItems.forEach((item) => {
        if (!isAnySubOpen) {
          item.classList.remove("dimmed-element", "focused-element");
        } else {
          if (item === activeBox) {
            item.classList.add("focused-element");
            item.classList.remove("dimmed-element");
          } else {
            item.classList.add("dimmed-element");
            item.classList.remove("focused-element");
          }
        }
      });
    };

    const closeAllMenus = () => {
      container.querySelectorAll(".sub-group-wrapper").forEach((s) => s.classList.remove("open"));
      updateUIFocus(null);
      menuWrap.style.display = "none";
      mainToggle.classList.remove("toggle-open");
      mainToggle.classList.add("toggle-closed");
      mainToggle.innerHTML = '🎫 New Ticket <span class="signature-badge">© Hagag</span>';
    };

    document.addEventListener("click", (e) => {
      if (!container.contains(e.target)) closeAllMenus();
    });

    // Builds a single-click ticket button (used for request types that need no sub-choice)
    const createDirectButton = (cfg) => {
      const btn = document.createElement("button");
      btn.className = "helper-btn-gold";
      btn.style.background = cfg.color;
      btn.style.pointerEvents = "auto";
      btn.innerHTML = `<span>${cfg.icon}</span> ${cfg.text}`;

      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        const data = getCustomerData();
        if (cfg.generatePdf) generatePDF(data.order);
        chrome.storage.local.set({
          autoFill: {
            sub: cfg.sub || "", item: cfg.item || "", phone: data.phone, order: data.order, store: data.store,
            desc: cfg.desc + (data.order ? " رقم " + data.order : "")
          },
          ts: Date.now()
        }, () => {
          window.open(buildTicketUrl(cfg.templateId), "_blank");
        });
      });
      return btn;
    };

    // Builds a button with an expandable sub-menu of related options
    const createSubMenuBlock = (cfg) => {
      const box = document.createElement("div");
      box.className = "inquiry-wrapper-box";
      box.style.pointerEvents = "auto";

      const btn = document.createElement("button");
      btn.className = "helper-btn-gold";
      btn.style.background = cfg.color;
      btn.innerHTML = `<span>${cfg.icon}</span> ${cfg.text}`;

      const subWrapper = document.createElement("div");
      subWrapper.className = "sub-group-wrapper";

      cfg.options.forEach((opt) => {
        const b = document.createElement("button");
        b.className = "sub-btn-nitro";
        b.textContent = opt.t;
        b.onclick = function (e) {
          e.stopPropagation();
          const data = getCustomerData();
          chrome.storage.local.set({
            autoFill: {
              sub: opt.s || "Add Note", item: opt.i, phone: data.phone, order: data.order || "", store: data.store,
              desc: opt.msg || cfg.customDesc
            },
            ts: Date.now()
          }, () => {
            window.open(buildTicketUrl(cfg.templateId), "_blank");
          });
        };
        subWrapper.appendChild(b);
      });

      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        const isOpen = subWrapper.classList.contains("open");
        container.querySelectorAll(".sub-group-wrapper").forEach((s) => s.classList.remove("open"));

        if (!isOpen) {
          subWrapper.classList.add("open");
          updateUIFocus(box);
        } else {
          updateUIFocus(null);
        }
      });

      box.appendChild(subWrapper);
      box.appendChild(btn);
      return box;
    };

    // The entire menu is built from CONFIG_MENU_ITEMS — adding a request
    // type only means adding a new array entry, no DOM code to touch.
    CONFIG_MENU_ITEMS.forEach(item => {
      if (item.type === "submenu") {
        menuWrap.appendChild(createSubMenuBlock(item));
      } else {
        menuWrap.appendChild(createDirectButton(item));
      }
    });

    const mainToggle = document.createElement("button");
    mainToggle.id = "main-toggle-gold";
    mainToggle.classList.add("toggle-closed");
    mainToggle.innerHTML = '🎫 New Ticket <span class="signature-badge">© Hagag</span>';

    // Drag & drop for repositioning the floating menu
    let isDragging = false, hasMoved = false;
    let dragStartX, dragStartY, initialLeft, initialTop;

    mainToggle.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      isDragging = true;
      hasMoved = false;
      const rect = container.getBoundingClientRect();
      container.style.bottom = "auto"; container.style.right = "auto";
      container.style.left = rect.left + "px"; container.style.top = rect.top + "px";
      dragStartX = e.clientX; dragStartY = e.clientY;
      initialLeft = rect.left; initialTop = rect.top;
      mainToggle.style.cursor = "grabbing";
      e.preventDefault();
    });

    document.addEventListener("mousemove", (e) => {
      if (isDragging) {
        hasMoved = true;
        container.style.left = initialLeft + (e.clientX - dragStartX) + "px";
        container.style.top = initialTop + (e.clientY - dragStartY) + "px";
      }
    });

    document.addEventListener("mouseup", () => {
      if (isDragging) { isDragging = false; mainToggle.style.cursor = "pointer"; }
    });

    mainToggle.onclick = function (e) {
      e.stopPropagation();
      if (hasMoved) return;
      if (menuWrap.style.display !== "none") {
        closeAllMenus();
      } else {
        menuWrap.style.display = "flex";
        mainToggle.classList.remove("toggle-closed");
        mainToggle.classList.add("toggle-open");
        mainToggle.innerHTML = '✖ إغلاق القائمة <span class="signature-badge">© Hagag</span>';
      }
    };

    container.appendChild(mainToggle);
    container.appendChild(menuWrap);
    document.body.appendChild(container);
  }

  // =========================================================================
  // 5. Helpdesk form auto-fill (bounded retries — never loops forever)
  // =========================================================================

  /** Sets a field's value and fires the events a framework-driven form listens for. */
  function fillFieldValue(field, value, eventNames = ["input", "change", "blur"]) {
    field.value = value;
    eventNames.forEach((eventName) => field.dispatchEvent(new Event(eventName, { bubbles: true })));
  }

  /**
   * Selects a value inside a Select2 dropdown identified by its field label.
   * Retries for a short window (interval + MutationObserver) since Select2
   * renders its results list asynchronously.
   */
  function smartNitroAction(label, value, onSuccess, onFail) {
    const field = Array.from(document.querySelectorAll(APP_CONFIG.selectors.formField)).find((f) => f.innerText.trim().startsWith(label));
    if (!field) { if (onFail) onFail(); return false; }

    const select2 = field.querySelector(".select2-container");
    if (select2 && !select2.classList.contains("select2-container-disabled")) {
      const trig = select2.querySelector(".select2-choice") || select2;
      trig.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));

      const trySelect = () => {
        const options = Array.from(document.querySelectorAll(".select2-results li.select2-result-selectable"));
        if (options.length > 0) {
          const searchTerm = value.trim().toLowerCase();
          const match = options.find((li) => li.textContent.toLowerCase().includes(searchTerm));
          if (match) {
            match.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
            match.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
            match.click(); cleanup(); onSuccess(); return true;
          }
        }
        return false;
      };

      let retry = 0;
      const cleanup = () => { clearInterval(searchInt); if (observer) observer.disconnect(); };
      const searchInt = setInterval(() => {
        retry++; if (trySelect()) return;
        if (retry > 15) { cleanup(); document.body.click(); if (onFail) onFail(); }
      }, 120);

      const resultsList = document.querySelector(".select2-results");
      let observer;
      if (resultsList) {
        observer = new MutationObserver(() => { trySelect(); });
        observer.observe(resultsList, { childList: true, subtree: true });
      }
      trySelect(); return true;
    }
    if (onFail) onFail(); return false;
  }

  if (currentUrl.includes(APP_CONFIG.helpdeskDomain)) {
    chrome.storage.local.get(["autoFill", "ts"], function (res) {
      if (!res.autoFill || Date.now() - res.ts > 60000) return;
      const data = res.autoFill;
      let descriptionDone = false, descriptionAttempts = 0;
      let storeSelected = false, subSelected = false, itemSelected = false, masterTimer = 0;
      let isProcessing = false;

      const mainInterval = setInterval(function () {
        if (isProcessing) return;
        masterTimer++;

        const fPhone = document.getElementById(APP_CONFIG.fieldIds.phone);
        const fOrder = document.getElementById(APP_CONFIG.fieldIds.order);
        const fZero = document.getElementById(APP_CONFIG.fieldIds.zeroOrderFlag);

        if (fPhone && !fPhone.dataset.filled && data.phone) {
          fillFieldValue(fPhone, data.phone);
          fPhone.dataset.filled = "true";
        }

        if (fOrder && !fOrder.dataset.filled) {
          const finalOrderValue = data.order && String(data.order).replace(/[^0-9]/g, "").length < 15 ? String(data.order).replace(/[^0-9]/g, "") : "";
          if (finalOrderValue) {
            fOrder.focus();
            fillFieldValue(fOrder, finalOrderValue, ["input", "change"]);
            fOrder.blur(); fOrder.dataset.filled = "true";
          }
        }

        if (fZero && !fZero.dataset.filled) {
          fillFieldValue(fZero, "0");
          fZero.dataset.filled = "true";
        }

        const editor = document.querySelector(APP_CONFIG.selectors.editorFrame);
        if (editor && data.desc && !descriptionDone) {
          try {
            const doc = editor.contentDocument || editor.contentWindow.document;
            if (doc && doc.body && (doc.readyState === "complete" || doc.readyState === "interactive")) {
              const desiredHtml = "<p>" + data.desc.replace(/\n/g, "<br>") + "</p>";
              const body = doc.body;
              const normalize = (str) => str.replace(/\s+/g, "").toLowerCase();
              const isSame = normalize(body.innerHTML || "") === normalize(desiredHtml);

              if (!isSame) {
                body.focus(); body.innerHTML = desiredHtml;
                body.dispatchEvent(new Event("input", { bubbles: true }));
                body.dispatchEvent(new Event("change", { bubbles: true }));
                body.blur();
              }
              descriptionAttempts++;
              if (isSame || descriptionAttempts > 20) descriptionDone = true;
            }
          } catch (e) { }
        }

        if (!storeSelected && data.store) {
          isProcessing = true;
          smartNitroAction(APP_CONFIG.fieldLabels.store, data.store, () => { storeSelected = true; isProcessing = false; setTimeout(() => document.body.click(), 100); }, () => { isProcessing = false; });
        }

        if (!subSelected && data.sub) {
          isProcessing = true;
          smartNitroAction(APP_CONFIG.fieldLabels.subCategory, data.sub, () => { subSelected = true; isProcessing = false; setTimeout(() => document.body.click(), 100); }, () => { isProcessing = false; });
        }

        if (subSelected && !itemSelected && data.item) {
          isProcessing = true;
          smartNitroAction(APP_CONFIG.fieldLabels.item, data.item, () => { itemSelected = true; isProcessing = false; }, () => { isProcessing = false; });
        }

        const isDescFinished = !data.desc || descriptionDone;

        // Once everything is stable, clear the interval and wipe the cache to save memory.
        if (masterTimer > 150 || (storeSelected && subSelected && (itemSelected || !data.item) && isDescFinished)) {
          clearInterval(mainInterval);
          chrome.storage.local.remove(["autoFill"]);
        }
      }, 300);
    });

    // Watchdog: keeps the submit button disabled until the agent actually
    // edits the auto-filled description placeholder, and — critically —
    // destroys itself the moment that happens, instead of polling forever
    // in the background and risking a stuck/crashed submit button.
    const policyInterval = setInterval(function enforceSubmitPolicy() {
      const editor = document.querySelector(APP_CONFIG.selectors.editorFrame);
      const submitBtn = document.querySelector(APP_CONFIG.selectors.submitButton);

      if (editor && submitBtn) {
        const doc = editor.contentDocument || editor.contentWindow.document;
        if (!doc || !doc.body) return;

        const content = doc.body.innerText || doc.body.textContent;
        const isNotEdited = content.includes(APP_CONFIG.placeholderMarker);

        if (isNotEdited) {
          submitBtn.disabled = true;
          submitBtn.style.setProperty("opacity", "0.4", "important");
          submitBtn.style.setProperty("cursor", "not-allowed", "important");
          submitBtn.style.setProperty("pointer-events", "none", "important");
        } else {
          submitBtn.disabled = false;
          submitBtn.style.setProperty("opacity", "1", "important");
          submitBtn.style.setProperty("cursor", "pointer", "important");
          submitBtn.style.setProperty("pointer-events", "auto", "important");

          clearInterval(policyInterval); // watchdog no longer needed — stop polling
        }
      }
    }, 1000);
  }
})();
