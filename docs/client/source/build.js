// Builds three Arabic client decks from one script.
const pptxgen = require("pptxgenjs");
const fs = require("fs");
const path = require("path");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa6");
// Writes the theme colours into the file. Set APPLY_THEME to the path of an
// apply_theme.js helper; without it the deck keeps Office's stock palette.
const { applyTheme } = process.env.APPLY_THEME
  ? require(process.env.APPLY_THEME)
  : { applyTheme: async () => {} };

const SHOTS = path.resolve(__dirname, "../screens");
const OUT = path.resolve(__dirname, "..");

const THEME = {
  name: "Portfolio Control",
  headFontFace: "Arial",
  bodyFontFace: "Arial",
  colors: {
    dk1: "1F2A30",
    lt1: "FFFFFF",
    dk2: "0B3A46",
    lt2: "EEF6F7",
    accent1: "0F4C5C",
    accent2: "A16207",
    accent3: "3F8A9B",
    accent4: "B42318",
    accent5: "4D7C0F",
    accent6: "D5E8EC",
    hlink: "145B6C",
    folHlink: "3F8A9B",
  },
};
const HEX = THEME.colors;
const W = 13.333;
const H = 7.5;
const AUTHOR = "عبدالرحمن الشريف";
const PRODUCT = "منصة ضبط المحفظة العقارية";

// ---------- helpers ----------
function size(file) {
  const b = fs.readFileSync(path.join(SHOTS, file));
  // JPEG: find SOF0/SOF2 marker.
  let i = 2;
  while (i < b.length) {
    const marker = b.readUInt16BE(i);
    const len = b.readUInt16BE(i + 2);
    if (marker === 0xffc0 || marker === 0xffc2)
      return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
    i += 2 + len;
  }
  throw new Error("no size " + file);
}
function fit(file, box) {
  const s = size(file);
  const r = Math.min(box.w / s.w, box.h / s.h);
  const w = s.w * r;
  const h = s.h * r;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}
const iconCache = {};
async function icon(name, color) {
  const key = name + color;
  if (iconCache[key]) return iconCache[key];
  const svg = ReactDOMServer.renderToStaticMarkup(
    React.createElement(fa[name], { color: "#" + color, size: 256 }),
  );
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return (iconCache[key] = "image/png;base64," + png.toString("base64"));
}

const AR = { rtlMode: true, lang: "ar-SA", align: "right", isTextBox: true };

async function build(deck) {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE";
  pres.rtlMode = true;
  pres.author = AUTHOR;
  pres.company = AUTHOR;
  pres.title = deck.title;
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  const C = pres.SchemeColor;

  pres.defineSlideMaster({
    title: "DARK",
    background: { color: C.text2 },
    objects: [
      {
        placeholder: {
          options: {
            name: "title",
            type: "title",
            x: 0.8,
            y: 2.2,
            w: 11.7,
            h: 1.4,
            fontSize: 44,
            bold: true,
            color: C.background1,
            align: "right",
            valign: "bottom",
          },
          text: "",
        },
      },
      {
        placeholder: {
          options: {
            name: "body",
            type: "body",
            x: 0.8,
            y: 3.75,
            w: 11.7,
            h: 1.2,
            fontSize: 20,
            color: C.accent6,
            align: "right",
            valign: "top",
          },
          text: "",
        },
      },
    ],
  });
  pres.defineSlideMaster({
    title: "CONTENT",
    background: { color: C.background1 },
    margin: [0.5, 0.6, 0.6, 0.6],
    objects: [
      {
        placeholder: {
          options: {
            name: "title",
            type: "title",
            x: 0.6,
            y: 0.4,
            w: 12.13,
            h: 0.8,
            fontSize: 30,
            bold: true,
            color: C.text2,
            align: "right",
            valign: "middle",
          },
          text: "",
        },
      },
      {
        text: {
          text: `${PRODUCT} · ${AUTHOR}`,
          options: {
            x: 3.0,
            y: 7.0,
            w: 9.73,
            h: 0.3,
            fontSize: 10,
            color: "6B7C83",
            align: "right",
            rtlMode: true,
          },
        },
      },
    ],
    slideNumber: { x: 0.6, y: 7.0, w: 0.6, h: 0.3, fontSize: 10, color: "6B7C83" },
  });

  const add = (master, section) => pres.addSlide({ masterName: master, sectionTitle: section });
  const title = (s, t) => s.addText(t, { placeholder: "title", rtlMode: true, lang: "ar-SA" });
  const shotCard = (s, file, box, name) => {
    const f = fit(file, box);
    s.addShape(pres.shapes.RECTANGLE, {
      x: f.x - 0.06,
      y: f.y - 0.06,
      w: f.w + 0.12,
      h: f.h + 0.12,
      fill: { color: C.background1 },
      line: { color: "D5E8EC", width: 1 },
      shadow: { type: "outer", color: "0B3A46", opacity: 0.18, blur: 12, offset: 3, angle: 90 },
      objectName: `${name} frame`,
    });
    s.addImage({ path: path.join(SHOTS, file), ...f, altText: name, objectName: name });
  };
  // Right-aligned points with an icon in a soft circle, stacked.
  async function points(s, items, box, opts = {}) {
    const gap = opts.gap ?? 0.18;
    const rowH = (box.h - gap * (items.length - 1)) / items.length;
    for (const [i, it] of items.entries()) {
      const y = box.y + i * (rowH + gap);
      const cx = box.x + box.w - 0.6;
      s.addShape(pres.shapes.OVAL, {
        x: cx,
        y,
        w: 0.6,
        h: 0.6,
        fill: { color: C.accent6 },
        line: { type: "none" },
        objectName: `point ${i + 1} circle`,
      });
      s.addImage({
        data: await icon(it.icon, HEX.accent1),
        x: cx + 0.15,
        y: y + 0.15,
        w: 0.3,
        h: 0.3,
        objectName: `point ${i + 1} icon`,
      });
      s.addText(
        [
          {
            text: it.head,
            options: { bold: true, fontSize: opts.headSize ?? 17, color: C.text2, breakLine: true },
          },
          { text: it.body, options: { fontSize: opts.bodySize ?? 14, color: C.text1 } },
        ],
        {
          ...AR,
          x: box.x,
          y: y - 0.05,
          w: box.w - 0.75,
          h: rowH + 0.05,
          valign: "top",
          margin: 0,
          paraSpaceAfter: 3,
          objectName: `point ${i + 1} text`,
        },
      );
    }
  }

  // Right-to-left rows, each with its own mark, instead of bullets.
  async function rows(s, items, box, opts = {}) {
    const size = opts.size ?? 15;
    const markColor = opts.dark ? "FFFFFF" : HEX.accent1;
    const textW = box.w - 0.45;
    let y = box.y;
    for (const [i, t] of items.entries()) {
      const perLine = Math.max(1, Math.floor((textW * 72) / (size * 0.5)));
      const lines = Math.ceil(t.length / perLine);
      const h = (lines * size * 1.3) / 72 + 0.08;
      if (opts.numbered) {
        s.addShape(pres.shapes.OVAL, {
          x: box.x + box.w - 0.42,
          y: y + 0.02,
          w: 0.42,
          h: 0.42,
          fill: { color: opts.dark ? C.accent6 : C.accent1 },
          line: { type: "none" },
          objectName: `step ${i + 1} circle`,
        });
        s.addText(String(i + 1), {
          x: box.x + box.w - 0.42,
          y: y + 0.02,
          w: 0.42,
          h: 0.42,
          fontSize: 15,
          bold: true,
          color: opts.dark ? C.text2 : C.background1,
          align: "center",
          valign: "middle",
          margin: 0,
          isTextBox: true,
          objectName: `step ${i + 1} number`,
        });
      } else {
        s.addImage({
          data: await icon("FaCheck", markColor),
          x: box.x + box.w - 0.24,
          y: y + 0.07,
          w: 0.2,
          h: 0.2,
          objectName: `row ${i + 1} mark`,
        });
      }
      const tx = opts.numbered ? textW - 0.15 : textW;
      s.addText(t, {
        ...AR,
        x: box.x,
        y,
        w: tx,
        h: Math.max(h, opts.numbered ? 0.46 : h),
        fontSize: size,
        color: opts.dark ? C.background1 : C.text1,
        valign: opts.numbered ? "middle" : "top",
        margin: 0,
        objectName: `row ${i + 1}`,
      });
      y += Math.max(h, opts.numbered ? 0.46 : h) + (opts.gap ?? 0.14);
    }
  }

  // 1. Title
  pres.addSection({ title: "البداية" });
  let s = add("DARK", "البداية");
  s.addImage({
    data: await icon("FaBuilding", HEX.accent6),
    x: 11.7,
    y: 1.2,
    w: 0.8,
    h: 0.8,
    objectName: "logo icon",
  });
  s.addText(deck.cover.title, { placeholder: "title", rtlMode: true, lang: "ar-SA" });
  s.addText(deck.cover.subtitle, { placeholder: "body", rtlMode: true, lang: "ar-SA" });
  s.addText(`${PRODUCT}\n${AUTHOR} · ${deck.date}`, {
    ...AR,
    x: 0.8,
    y: 5.9,
    w: 11.7,
    h: 0.8,
    fontSize: 14,
    color: C.accent6,
    margin: 0,
    objectName: "byline",
  });
  s.addNotes(deck.cover.notes);

  // 2. Problem: three cards
  pres.addSection({ title: "التحدي" });
  s = add("CONTENT", "التحدي");
  title(s, deck.problem.title);
  const cw = 3.85;
  for (const [i, c] of deck.problem.cards.entries()) {
    const x = W - 0.6 - cw - i * (cw + 0.29);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x,
      y: 1.75,
      w: cw,
      h: 4.2,
      rectRadius: 0.12,
      fill: { color: C.background2 },
      line: { type: "none" },
      objectName: `card ${i + 1}`,
    });
    s.addShape(pres.shapes.OVAL, {
      x: x + cw - 1.2,
      y: 2.15,
      w: 0.85,
      h: 0.85,
      fill: { color: C.accent1 },
      line: { type: "none" },
      objectName: `card ${i + 1} circle`,
    });
    s.addImage({
      data: await icon(c.icon, "FFFFFF"),
      x: x + cw - 1.0,
      y: 2.35,
      w: 0.45,
      h: 0.45,
      objectName: `card ${i + 1} icon`,
    });
    s.addText(c.head, {
      ...AR,
      x: x + 0.35,
      y: 3.3,
      w: cw - 0.7,
      h: 0.6,
      fontSize: 21,
      bold: true,
      color: C.text2,
      valign: "top",
      margin: 0,
      objectName: `card ${i + 1} head`,
    });
    s.addText(c.body, {
      ...AR,
      x: x + 0.35,
      y: 4.05,
      w: cw - 0.7,
      h: 1.7,
      fontSize: 17,
      color: C.text1,
      valign: "top",
      margin: 0,
      objectName: `card ${i + 1} body`,
    });
  }
  s.addNotes(deck.problem.notes);

  // 3. What it is: four pillars
  pres.addSection({ title: "المنصة" });
  s = add("CONTENT", "المنصة");
  title(s, deck.pillars.title);
  s.addText(deck.pillars.lead, {
    ...AR,
    x: 0.6,
    y: 1.25,
    w: 12.13,
    h: 0.5,
    fontSize: 16,
    color: "4A5A61",
    margin: 0,
    objectName: "lead",
  });
  const pw = 2.85;
  for (const [i, p] of deck.pillars.items.entries()) {
    const x = W - 0.6 - pw - i * (pw + 0.243);
    s.addShape(pres.shapes.OVAL, {
      x: x + pw - 1.2,
      y: 2.6,
      w: 1.2,
      h: 1.2,
      fill: { color: C.accent6 },
      line: { type: "none" },
      objectName: `pillar ${i + 1} circle`,
    });
    s.addImage({
      data: await icon(p.icon, HEX.accent1),
      x: x + pw - 0.9,
      y: 2.9,
      w: 0.6,
      h: 0.6,
      objectName: `pillar ${i + 1} icon`,
    });
    s.addText(p.head, {
      ...AR,
      x,
      y: 4.05,
      w: pw,
      h: 0.6,
      fontSize: 20,
      bold: true,
      color: C.text2,
      valign: "top",
      margin: 0,
      objectName: `pillar ${i + 1} head`,
    });
    s.addText(p.body, {
      ...AR,
      x,
      y: 4.7,
      w: pw,
      h: 1.9,
      fontSize: 15,
      color: C.text1,
      valign: "top",
      margin: 0,
      objectName: `pillar ${i + 1} body`,
    });
  }
  s.addNotes(deck.pillars.notes);

  // 4+. Screenshot slides
  pres.addSection({ title: "من داخل المنصة" });
  for (const sh of deck.shots) {
    s = add("CONTENT", "من داخل المنصة");
    title(s, sh.title);
    if (sh.layout === "two") {
      // Two images side by side, caption under each.
      const boxes = [
        { x: 6.95, y: 1.45, w: 5.75, h: 4.5 },
        { x: 0.6, y: 1.45, w: 5.75, h: 4.5 },
      ];
      sh.images.forEach((im, k) => {
        shotCard(s, im.file, boxes[k], im.alt);
        s.addText(im.caption, {
          ...AR,
          x: boxes[k].x,
          y: 6.12,
          w: boxes[k].w,
          h: 0.6,
          fontSize: 14,
          color: "4A5A61",
          margin: 0,
          objectName: `caption ${k + 1}`,
        });
      });
    } else {
      shotCard(s, sh.file, { x: 0.6, y: 1.45, w: 7.6, h: 5.25 }, sh.alt);
      await points(s, sh.points, { x: 8.6, y: 1.55, w: 4.13, h: 5.1 });
    }
    s.addNotes(sh.notes);
  }

  // Phone intake and review, with the reading result.
  s = add("CONTENT", "من داخل المنصة");
  title(s, deck.intake.title);
  shotCard(
    s,
    "intake-phone.jpg",
    { x: 10.25, y: 1.45, w: 2.45, h: 5.3 },
    "الإدخال الميداني من الجوال",
  );
  shotCard(
    s,
    "review-docs.jpg",
    { x: 4.85, y: 1.5, w: 5.0, h: 2.6 },
    "المستندات على شاشة المراجعة",
  );
  s.addText(deck.intake.reviewCaption, {
    ...AR,
    x: 4.85,
    y: 4.2,
    w: 5.0,
    h: 0.5,
    fontSize: 13,
    color: "4A5A61",
    margin: 0,
    objectName: "review caption",
  });
  // stat block
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 0.6,
    y: 1.5,
    w: 3.9,
    h: 3.2,
    rectRadius: 0.12,
    fill: { color: C.text2 },
    line: { type: "none" },
    objectName: "stat card",
  });
  s.addText("96.7%", {
    x: 0.8,
    y: 1.7,
    w: 3.5,
    h: 1.2,
    fontSize: 60,
    bold: true,
    color: C.background1,
    align: "right",
    margin: 0,
    isTextBox: true,
    objectName: "stat number",
  });
  s.addText("من القيم قرأتها الآلة صحيحة في اختبار على 20 صكاً وعقداً تجريبياً", {
    ...AR,
    x: 0.8,
    y: 2.95,
    w: 3.5,
    h: 1.0,
    fontSize: 15,
    color: C.background1,
    margin: 0,
    objectName: "stat label",
  });
  s.addText("ويبقى المراجع يؤكد كل قيمة قبل الاعتماد", {
    ...AR,
    x: 0.8,
    y: 3.95,
    w: 3.5,
    h: 0.6,
    fontSize: 13,
    color: C.accent6,
    margin: 0,
    objectName: "stat note",
  });
  await points(
    s,
    [
      {
        icon: "FaWifi",
        head: "يعمل دون إنترنت",
        body: "يحفظ الإدخال على الجوال ويرسله عند عودة الشبكة",
      },
      {
        icon: "FaUserCheck",
        head: "لا شيء يُعتمد دون مراجعة",
        body: "كل إدخال يمر على المراجع، ويُحفظ أثره في سجل التغييرات",
      },
    ],
    { x: 0.6, y: 5.0, w: 9.25, h: 1.75 },
    { headSize: 15, bodySize: 13 },
  );
  s.addNotes(deck.intake.notes);

  // Audience-specific slide (two columns).
  pres.addSection({ title: deck.special.section });
  s = add("CONTENT", deck.special.section);
  title(s, deck.special.title);
  const colW = 5.9;
  for (const [k, col] of deck.special.columns.entries()) {
    const x = k === 0 ? W - 0.6 - colW : 0.6;
    const dark = k === 1 && deck.special.secondDark;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x,
      y: 1.5,
      w: colW,
      h: 5.2,
      rectRadius: 0.12,
      fill: { color: dark ? C.text2 : C.background2 },
      line: { type: "none" },
      objectName: `column ${k + 1}`,
    });
    s.addImage({
      data: await icon(col.icon, dark ? "FFFFFF" : HEX.accent1),
      x: x + colW - 0.95,
      y: 1.8,
      w: 0.5,
      h: 0.5,
      objectName: `column ${k + 1} icon`,
    });
    s.addText(col.head, {
      ...AR,
      x: x + 0.4,
      y: 1.75,
      w: colW - 1.5,
      h: 0.6,
      fontSize: 21,
      bold: true,
      color: dark ? C.background1 : C.text2,
      margin: 0,
      valign: "middle",
      objectName: `column ${k + 1} head`,
    });
    await rows(s, col.items, { x: x + 0.4, y: 2.65, w: colW - 0.8 }, { dark, size: 16 });
    if (col.note)
      s.addText(col.note, {
        ...AR,
        x: x + 0.4,
        y: 6.0,
        w: colW - 0.8,
        h: 0.55,
        fontSize: 12,
        italic: true,
        color: dark ? C.accent6 : "4A5A61",
        margin: 0,
        objectName: `column ${k + 1} note`,
      });
  }
  s.addNotes(deck.special.notes);

  // Trust and data
  pres.addSection({ title: "الثقة والبيانات" });
  s = add("CONTENT", "الثقة والبيانات");
  title(s, "بياناتك محمية ومراجعة");
  const trust = [
    {
      icon: "FaLocationDot",
      head: "داخل المملكة",
      body: "على جهاز في شبكة المكتب خلال التجربة، ثم في مركز بيانات بالرياض",
    },
    {
      icon: "FaUserShield",
      head: "صلاحيات حسب الدور",
      body: "المالك يرى أصوله فقط، والوكيل يرى ما كُلّف به، ويُتحقق من ذلك في الخادم",
    },
    {
      icon: "FaClockRotateLeft",
      head: "سجل لكل تغيير",
      body: "من غيّر ماذا ومتى، ولا يُحذف أصل أو مستند؛ التصحيح تعديل موثق",
    },
    {
      icon: "FaRobot",
      head: "القراءة الآلية بموافقتك",
      body: "مغلقة افتراضياً. عند موافقة المالك فقط تُرسل صورة المستند إلى خدمة Claude لقراءتها",
    },
    {
      icon: "FaFileShield",
      head: "ملفات محفوظة بأمان",
      body: "يُفحص نوع الملف من محتواه، ولا يُفتح إلا لمن يملك الصلاحية",
    },
    {
      icon: "FaEyeSlash",
      head: "لا تتبع ولا إعلانات",
      body: "لا أدوات تحليل خارجية، والخريطة والخطوط من خادمنا",
    },
  ];
  const tw = 3.85;
  for (const [i, t] of trust.entries()) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = W - 0.6 - tw - col * (tw + 0.29);
    const y = 1.55 + row * 2.6;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x,
      y,
      w: tw,
      h: 2.35,
      rectRadius: 0.1,
      fill: { color: C.background2 },
      line: { type: "none" },
      objectName: `trust ${i + 1}`,
    });
    s.addShape(pres.shapes.OVAL, {
      x: x + tw - 0.95,
      y: y + 0.3,
      w: 0.65,
      h: 0.65,
      fill: { color: C.accent1 },
      line: { type: "none" },
      objectName: `trust ${i + 1} circle`,
    });
    s.addImage({
      data: await icon(t.icon, "FFFFFF"),
      x: x + tw - 0.8,
      y: y + 0.45,
      w: 0.35,
      h: 0.35,
      objectName: `trust ${i + 1} icon`,
    });
    s.addText(t.head, {
      ...AR,
      x: x + 0.3,
      y: y + 0.32,
      w: tw - 1.4,
      h: 0.6,
      fontSize: 17,
      bold: true,
      color: C.text2,
      margin: 0,
      valign: "middle",
      objectName: `trust ${i + 1} head`,
    });
    s.addText(t.body, {
      ...AR,
      x: x + 0.3,
      y: y + 1.05,
      w: tw - 0.6,
      h: 1.15,
      fontSize: 13,
      color: C.text1,
      margin: 0,
      valign: "top",
      objectName: `trust ${i + 1} body`,
    });
  }
  s.addNotes(
    "خلال التجربة تعمل المنصة على جهاز داخل شبكة المكتب، ولا يمكن الوصول إليها من الإنترنت، مع نسخ احتياطي ليلي مُختبر. بعد التجربة تنتقل إلى مركز بيانات بالرياض. القراءة الآلية للمستندات اختيارية ومغلقة افتراضياً، ولا تعمل إلا بعد تسجيل موافقة المالك وتاريخها. عند تشغيلها تخرج صورة المستند إلى خدمة Claude للقراءة فقط.",
  );

  // Pilot proposal
  pres.addSection({ title: "التجربة" });
  s = add("CONTENT", "التجربة");
  title(s, "تجربة قصيرة على أصولك الحقيقية");
  const terms = [
    ["المدة", "[ ____ ] أسابيع"],
    ["عدد الأصول", "حتى [ ____ ] أصل"],
    ["المقابل", "[ ____ ]"],
    ["البداية", "[ ____ ]"],
  ];
  for (const [i, [k, v]] of terms.entries()) {
    const y = 1.6 + i * 1.12;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x: 8.73,
      y,
      w: 4.0,
      h: 0.95,
      rectRadius: 0.1,
      fill: { color: C.background2 },
      line: { type: "none" },
      objectName: `term ${i + 1}`,
    });
    s.addText(
      [
        { text: k + "  ", options: { bold: true, color: C.text2 } },
        { text: v, options: { color: C.text1 } },
      ],
      {
        ...AR,
        x: 8.98,
        y,
        w: 3.5,
        h: 0.95,
        fontSize: 17,
        margin: 0,
        valign: "middle",
        objectName: `term ${i + 1} text`,
      },
    );
  }
  const lists = [
    { head: "ما نحتاجه منكم", icon: "FaFolderOpen", items: deck.pilot.give },
    { head: "ما تحصلون عليه", icon: "FaGift", items: deck.pilot.get },
  ];
  for (const [k, l] of lists.entries()) {
    const x = k === 0 ? 4.58 : 0.6;
    s.addImage({
      data: await icon(l.icon, HEX.accent1),
      x: x + 3.35,
      y: 1.65,
      w: 0.4,
      h: 0.4,
      objectName: `pilot list ${k + 1} icon`,
    });
    s.addText(l.head, {
      ...AR,
      x,
      y: 1.6,
      w: 3.2,
      h: 0.5,
      fontSize: 18,
      bold: true,
      color: C.text2,
      margin: 0,
      valign: "middle",
      objectName: `pilot list ${k + 1} head`,
    });
    await rows(s, l.items, { x, y: 2.35, w: 3.75 }, { size: 15 });
  }
  s.addNotes(deck.pilot.notes);

  // Next steps (dark)
  s = add("DARK", "التجربة");
  s.addText("الخطوات التالية", { placeholder: "title", rtlMode: true, lang: "ar-SA" });
  s.addText(" ", { placeholder: "body" });
  await rows(
    s,
    deck.next,
    { x: 5.5, y: 3.85, w: 7.0 },
    { dark: true, numbered: true, size: 20, gap: 0.2 },
  );
  s.addNotes("اختم بطلب موعد محدد للخطوة الأولى، ولا تنتقل إلى المقابل قبل الاتفاق على النطاق.");

  const file = path.join(OUT, deck.file);
  await pres.writeFile({ fileName: file });
  await applyTheme(file, THEME);
  console.log("wrote", file);
}

module.exports = { build };
