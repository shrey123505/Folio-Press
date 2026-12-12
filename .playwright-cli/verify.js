async page => {
  const errors = [];
  page.on("pageerror", e => errors.push("PAGEERROR: " + e.message));
  page.on("console", m => { if (m.type() === "error") errors.push("CONSOLE: " + m.text()); });

  await page.waitForSelector(".ProseMirror", { timeout: 15000 });
  await page.waitForTimeout(400);

  // 1. Verify Formatting Ribbon controls
  const indentInc = await page.getByRole("button", { name: /Increase paragraph indent/i }).count();
  const indentDec = await page.getByRole("button", { name: /Decrease paragraph indent/i }).count();
  if (!indentInc || !indentDec) throw new Error("Missing Increase/Decrease paragraph indent buttons");

  // Verify font sizes 10..28
  const fontSizeOpts = await page.getByRole("combobox", { name: "Selection font size" }).locator("option").allInnerTexts();
  console.log("FONT_SIZES:", fontSizeOpts.join(","));
  for (const expected of ["10", "11", "12", "13", "14", "16", "18", "22", "28"]) {
    if (!fontSizeOpts.includes(expected)) throw new Error("Missing font size " + expected);
  }

  // Open Text color popover and verify Pure Black (#000000) + custom hex input
  await page.getByRole("button", { name: "Text color", exact: true }).click();
  await page.waitForTimeout(150);
  const pureBlackCount = await page.locator("button[title*=\"#000000\"], button[aria-label*=\"Pure Black\"]").count();
  const hexInputCount = await page.locator("input[placeholder*=\"#\"]").count();
  if (!pureBlackCount || !hexInputCount) throw new Error("Missing Pure Black or custom hex input in Text Color popover");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);

  // Open + Insert menu and verify Section Break & Dot-Leader Row
  await page.getByRole("button", { name: "Insert", exact: true }).click();
  await page.waitForTimeout(150);
  const hasSecBreak = await page.getByText("Section Break (Next Page)").count();
  const hasDotLeader = await page.getByText("Dot-Leader Row (TOC / LOF)").count();
  if (!hasSecBreak || !hasDotLeader) throw new Error("Missing Section Break or Dot-Leader Row in + Insert menu");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(100);

  // 2. Create a clean Blank Document (open New Document modal -> Blank Document)
  await page.getByRole("button", { name: "New Document", exact: true }).click();
  await page.waitForTimeout(250);
  const blankCard = page.getByRole("button", { name: /Blank/i }).first();
  if (await blankCard.count()) {
    await blankCard.click();
    await page.waitForTimeout(400);
  }

  // Clear the document title AND subtitle completely to verify NO Untitled Document appears in Preview or PNG
  const titleInput = page.getByRole("textbox", { name: "Paper document title" });
  await titleInput.fill("");
  const subInput = page.getByRole("textbox", { name: "Document subtitle" });
  await subInput.fill("");

  // Generate crisp colorful test PNG data URLs (Left Crest, Right Crest, Watermark Crest)
  const testAssets = await page.evaluate(() => {
    const mkPng = (bg, label) => {
      const c = document.createElement("canvas");
      c.width = 220; c.height = 220;
      const ctx = c.getContext("2d");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(110, 110, 96, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 44px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, 110, 110);
      return c.toDataURL("image/png");
    };
    return {
      leftLogo: mkPng("#1D4ED8", "L1"),
      rightLogo: mkPng("#0F766E", "R2"),
      wmLogo: mkPng("#334155", "SEAL"),
    };
  });

  // Focus editor, select all existing placeholder content, and paste rich structured content
  const editorEl = page.locator(".ProseMirror").first();
  await editorEl.click();
  await page.keyboard.press("Control+a");
  await page.waitForTimeout(100);

  await page.evaluate(({ leftLogo, rightLogo }) => {
    const pm = document.querySelector(".ProseMirror");
    const html = [
      "<figure data-type=\"smart-image\" data-width=\"16\" data-align=\"float-left\" data-rounded=\"true\" data-shadow=\"false\" data-caption=\"\"><img src=\"" + leftLogo + "\" alt=\"Left crest\" /><figcaption></figcaption></figure>",
      "<figure data-type=\"smart-image\" data-width=\"16\" data-align=\"float-right\" data-rounded=\"true\" data-shadow=\"false\" data-caption=\"\"><img src=\"" + rightLogo + "\" alt=\"Right crest\" /><figcaption></figcaption></figure>",
      "<p style=\"text-align: center\"><strong>INSTITUTE OF APPLIED RESEARCH</strong></p>",
      "<p style=\"text-align: center\">Department of Computer Engineering &amp; Systems</p>",
      "<p></p>",
      "<p style=\"text-align: justify\">This thesis entitled <strong>\"DATA ANALYTICS\"</strong> prepared by <strong>Patel </strong>and colleagues demonstrates crisp inline bold spacing, clean paragraph alignment, and publication-grade typography across preview and exports.</p>",
      "<p data-indent=\"1\" style=\"padding-left: 10mm\">Indented paragraph block demonstrating structural left indentation.</p>",
      "<table data-borders=\"all\"><tbody><tr><th><p>Submitted By</p></th><th><p>Guided By</p></th></tr><tr><td><p>A. Patel (Roll 24)</p></td><td><p>Dr. R. Sharma</p></td></tr></tbody></table>",
      "<div data-type=\"dot-leader\" data-title=\"Figure 1.1 System Architecture\" data-page=\"12\" data-indent=\"0\" class=\"folio-dot-leader\"></div>",
      "<div data-type=\"dot-leader\" data-title=\"Table 2.1 Evaluation Metrics\" data-page=\"18\" data-indent=\"1\" class=\"folio-dot-leader\"></div>",
      "<div data-type=\"page-break\" class=\"folio-page-break\"><span>Page Break</span></div>",
      "<h1>Abstract</h1>",
      "<p>This is Page 2 (front matter) which displays lowercase Roman numeral i independently of Cover Page Builder.</p>",
      "<div data-type=\"section-break\" class=\"folio-section-break\"><span>Section Break</span></div>",
      "<h1>Chapter 1: Introduction</h1>",
      "<p>This is Section 2 which restarts Arabic page numbering at 1 with its own section header.</p>",
    ].join("");
    const dt = new DataTransfer();
    dt.setData("text/html", html);
    const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    pm.dispatchEvent(ev);
  }, testAssets);

  await page.waitForTimeout(500);

  // Click inside the table and switch to Borderless (None) via TableContextBar!
  await page.locator(".ProseMirror table td").first().click();
  await page.waitForTimeout(200);
  const bordersBtn = page.locator("button", { hasText: "Borders" }).first();
  if (!(await bordersBtn.count())) throw new Error("Missing Borders button in TableContextBar");
  await bordersBtn.click();
  await page.waitForTimeout(150);
  await page.getByText("Borderless (None)").click();
  await page.waitForTimeout(250);

  // Screenshot 1: Write Canvas
  await page.screenshot({ path: ".playwright-cli/01-write-canvas.png" });

  // 3. Configure Design -> Header, Footer & Page Numbers
  await page.getByTestId("inspector-tab-design").click();
  await page.waitForTimeout(150);
  const hfBtn = page.getByRole("button", { name: "Header, Footer & Page Numbers" });
  await hfBtn.scrollIntoViewIfNeeded();
  await hfBtn.click();
  await page.waitForTimeout(200);

  const diffFirstLabel = page.locator("label", { hasText: "Different first page" }).first();
  await diffFirstLabel.scrollIntoViewIfNeeded();
  const diffCheckbox = diffFirstLabel.locator("input[type=checkbox]");
  if (!(await diffCheckbox.isChecked())) {
    await diffCheckbox.check();
    await page.waitForTimeout(150);
  }

  const startP2Label = page.locator("label", { hasText: "Start Page 2 numbering at" }).first();
  if (!(await startP2Label.count())) throw new Error("Missing Start Page 2 numbering at control");
  const startP2Check = startP2Label.locator("input[type=checkbox]");
  if (!(await startP2Check.isChecked())) {
    await startP2Check.check();
    await page.waitForTimeout(150);
  }

  const formatSelect = page.getByTestId("page-num-format-select");
  await formatSelect.selectOption("roman_lower");
  await page.waitForTimeout(200);

  // Conditional Apply to dropdown MUST appear now (2 sections exist!)
  const scopeSelect = page.getByTestId("section-scope-select");
  if (!(await scopeSelect.count())) throw new Error("Conditional Apply to Section 2 dropdown did not appear");
  await scopeSelect.selectOption("1");
  await page.waitForTimeout(150);

  await page.getByTestId("page-num-format-select").selectOption("number");
  await page.waitForTimeout(150);
  const restartCheck = page.getByTestId("section-restart-numbering");
  if (!(await restartCheck.isChecked())) {
    await restartCheck.check();
    await page.waitForTimeout(150);
  }

  // 4. Configure Pro -> Diagonal Watermark -> Image mode
  await page.getByTestId("inspector-tab-pro").click();
  await page.waitForTimeout(200);
  const wmHeader = page.getByRole("button", { name: /Watermark/i }).first();
  if (await wmHeader.count()) {
    const expanded = await wmHeader.getAttribute("aria-expanded");
    if (expanded === "false") {
      await wmHeader.click();
      await page.waitForTimeout(150);
    }
  }
  const imgToggle = page.getByRole("button", { name: "Image", exact: true }).first();
  await imgToggle.scrollIntoViewIfNeeded();
  await imgToggle.click();
  await page.waitForTimeout(150);

  const wmBuffer = Buffer.from(testAssets.wmLogo.split(",")[1], "base64");
  const wmFileInput = page.locator("input[type=file][accept*=\"image\"]").last();
  await wmFileInput.setInputFiles({ name: "crest-watermark.png", mimeType: "image/png", buffer: wmBuffer });
  await page.waitForTimeout(350);

  await page.screenshot({ path: ".playwright-cli/02-inspector-pro-watermark.png" });

  // 5. Switch to Preview Mode and inspect all 3 sheets
  await page.getByRole("button", { name: "Preview view" }).click();
  await page.waitForTimeout(500);

  const previewText = await page.locator("main").innerText();
  if (previewText.includes("Untitled Document")) {
    throw new Error("Cleared title wrongly rendered Untitled Document in Preview!");
  }
  const sheetCount = await page.locator("article.print-only-surface").count();
  console.log("SHEET_COUNT:", sheetCount);
  if (sheetCount < 3) throw new Error("Expected at least 3 preview sheets, got " + sheetCount);

  const sheetFooterInfo = await page.evaluate(() => {
    return Array.from(document.querySelectorAll("article.print-only-surface")).map((s, idx) => {
      const footer = s.querySelector("footer");
      const wmImgs = Array.from(s.querySelectorAll("img")).filter(i => i.getAttribute("alt") === "");
      const tbl = s.querySelector("table");
      return {
        idx,
        footerText: footer ? footer.innerText.trim() : null,
        hasWmImg: wmImgs.length > 0,
        tableBorders: tbl ? tbl.getAttribute("data-borders") : null,
      };
    });
  });
  console.log("PREVIEW_SHEETS:", JSON.stringify(sheetFooterInfo));
  if (sheetFooterInfo[0].footerText !== null) throw new Error("Sheet 1 footer should be hidden by Different First Page");
  if (!sheetFooterInfo[1].footerText || !sheetFooterInfo[1].footerText.includes("i")) {
    throw new Error("Sheet 2 should show Roman i, got: " + sheetFooterInfo[1].footerText);
  }
  if (!sheetFooterInfo[2].footerText || !sheetFooterInfo[2].footerText.includes("1")) {
    throw new Error("Sheet 3 (Section 2) should restart at 1, got: " + sheetFooterInfo[2].footerText);
  }
  if (!sheetFooterInfo[0].hasWmImg) throw new Error("Image watermark missing in Preview");
  if (sheetFooterInfo[0].tableBorders !== "none") throw new Error("Expected borderless table data-borders=none, got " + sheetFooterInfo[0].tableBorders);

  await page.screenshot({ path: ".playwright-cli/03-preview-sheet1.png" });
  await page.locator("#preview-page-1").scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await page.screenshot({ path: ".playwright-cli/03b-preview-sheet2-3.png" });

  // 6. Test REAL Export PDF and Export PNG using native Playwright download capture
  const [pdfDownload] = await Promise.all([
    page.waitForEvent("download", { timeout: 20000 }),
    page.getByRole("button", { name: "Export PDF", exact: true }).click(),
  ]);
  await pdfDownload.saveAs(".playwright-cli/exported.pdf");
  const pdfName = pdfDownload.suggestedFilename();

  await page.getByRole("button", { name: "More export formats" }).click();
  await page.waitForTimeout(250);
  const [pngDownload] = await Promise.all([
    page.waitForEvent("download", { timeout: 20000 }),
    page.getByRole("menuitem", { name: /PNG/i }).first().click(),
  ]);
  await pngDownload.saveAs(".playwright-cli/exported-pages.zip");
  const pngName = pngDownload.suggestedFilename();

  if (errors.length > 0) {
    throw new Error("Browser errors detected:\n" + errors.join("\n"));
  }
  return { status: "ALL_PLAYWRIGHT_CHECKS_PASSED", pdfName, pngName, sheetCount, sheetFooterInfo };
}
