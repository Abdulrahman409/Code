"""Build the three one-page Arabic pilot offers as .docx files."""
from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

OUT = str(__import__("pathlib").Path(__file__).resolve().parent.parent)
TEAL = RGBColor(0x0B, 0x3A, 0x46)
GREY = RGBColor(0x4A, 0x5A, 0x61)
BLANK = "[ ________ ]"

DATA_LINES = [
    "خلال التجربة تعمل المنصة على جهاز داخل شبكة المكتب، ولا يمكن الوصول إليها من الإنترنت. بعد التجربة تنتقل إلى مركز بيانات بالرياض. وفي المرحلتين نسخ احتياطي ليلي مختبر.",
    "القراءة الآلية للمستندات مغلقة افتراضياً. إن وافقتم عليها كتابياً تُرسل صورة المستند وحدها إلى خدمة Claude من Anthropic لقراءتها، ويُسجّل كل طلب، ولا تُحفظ لدى الخدمة بعد الطلب.",
    "لا أدوات تتبع ولا إعلانات، ولا تُستخدم بياناتكم في أي غرض خارج التجربة.",
]


def rtl(p):
    ppr = p._p.get_or_add_pPr()
    bidi = OxmlElement("w:bidi")
    bidi.set(qn("w:val"), "1")
    ppr.insert(0, bidi)
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT


def run(p, text, size=10.5, bold=False, color=None):
    r = p.add_run(text)
    r.font.size = Pt(size)
    r.font.bold = bold
    r.font.name = "Arial"
    rpr = r._r.get_or_add_rPr()
    fonts = rpr.find(qn("w:rFonts"))
    if fonts is None:
        fonts = OxmlElement("w:rFonts")
        rpr.insert(0, fonts)
    for k in ("w:ascii", "w:hAnsi", "w:cs"):
        fonts.set(qn(k), "Arial")
    rtl_el = OxmlElement("w:rtl")
    rpr.append(rtl_el)
    szcs = OxmlElement("w:szCs")
    szcs.set(qn("w:val"), str(int(size * 2)))
    rpr.append(szcs)
    if bold:
        rpr.append(OxmlElement("w:bCs"))
    if color is not None:
        r.font.color.rgb = color
    return r


def para(doc_or_cell, text="", size=10.5, bold=False, color=None, after=4, before=0):
    p = doc_or_cell.add_paragraph()
    rtl(p)
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.space_before = Pt(before)
    p.paragraph_format.line_spacing = 1.1
    if text:
        run(p, text, size, bold, color)
    return p


def heading(doc, text):
    return para(doc, text, size=13, bold=True, color=TEAL, before=9, after=3)


def items(doc_or_cell, lines, size=10.5):
    for t in lines:
        p = para(doc_or_cell, after=1, size=size)
        run(p, "■ ", size=7, color=TEAL)
        run(p, t, size=size)


def table_rtl(table):
    tblpr = table._tbl.tblPr
    el = OxmlElement("w:bidiVisual")
    tblpr.append(el)


def first_para(cell):
    p = cell.paragraphs[0]
    rtl(p)
    p.paragraph_format.space_after = Pt(2)
    return p


def build(o):
    doc = Document()
    sec = doc.sections[0]
    sec.page_height, sec.page_width = Cm(29.7), Cm(21.0)
    for side in ("left_margin", "right_margin"):
        setattr(sec, side, Cm(1.8))
    sec.top_margin, sec.bottom_margin = Cm(1.5), Cm(1.4)
    doc.core_properties.author = "Abdulrahman Alsharif"
    doc.core_properties.title = o["title"]
    doc.styles["Normal"].font.name = "Arial"
    para(doc, "منصة ضبط المحفظة العقارية", size=11, color=GREY, after=0)
    para(doc, o["title"], size=18, bold=True, color=TEAL, after=2)
    para(doc, o["for"], size=10.5, color=GREY, after=6)

    heading(doc, "الهدف")
    para(doc, o["goal"])

    heading(doc, "شروط التجربة")
    t = doc.add_table(rows=2, cols=4)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.style = "Table Grid"
    table_rtl(t)
    terms = [("المدة", f"{BLANK} أسابيع"), ("عدد الأصول", f"حتى {BLANK} {o['unit']}"),
             ("المقابل", f"{BLANK} ريال"), ("البداية", BLANK)]
    for i, (k, v) in enumerate(terms):
        run(first_para(t.cell(0, i)), k, size=11, bold=True, color=TEAL)
        run(first_para(t.cell(1, i)), v, size=11)

    two = doc.add_table(rows=1, cols=2)
    table_rtl(two)
    for cell, (head, lines) in zip(two.rows[0].cells, (("ما تشمله التجربة", o["scope"]), ("ما نحتاجه منكم", o["need"]))):
        p = first_para(cell)
        p.paragraph_format.space_before = Pt(8)
        run(p, head, size=13, bold=True, color=TEAL)
        items(cell, lines, size=11)

    heading(doc, "ما لا تشمله التجربة")
    items(doc, o["not"], size=11)

    heading(doc, "بياناتكم")
    items(doc, DATA_LINES, size=11)

    heading(doc, "متى نقول إن التجربة نجحت")
    items(doc, o["success"], size=11)

    para(doc, "", after=2)
    sig = doc.add_table(rows=1, cols=2)
    table_rtl(sig)
    for cell, who in zip(sig.rows[0].cells, ("عن العميل: ____________________", "عبدالرحمن الشريف: ____________________")):
        run(first_para(cell), who, size=11)
        p = cell.add_paragraph()
        rtl(p)
        run(p, "التاريخ: ______________", size=11, color=GREY)

    path = f"{OUT}/{o['file']}"
    doc.save(path)
    print("wrote", path)


OFFERS = [
    {
        "file": "short-term/pilot-offer.docx",
        "title": "عرض تجربة: شققك في سجل واحد",
        "for": "مقدم لمالك شقق مؤجرة إيجاراً قصير المدى في الرياض",
        "unit": "شقة",
        "goal": "أن ترى شققك كلها في منصة واحدة ببياناتك أنت: الصكوك والمستندات والموقع وحالة كل شقة والعقود القائمة، وأن نكتب معاً نطاق مرحلة الحجوزات من إجاباتك عن أسئلة التشغيل.",
        "scope": [
            "إدخال الشقق من قائمتك الحالية وتنظيفها ومراجعتها",
            "حسابات لك ولموظفيك حسب الدور",
            "الإدخال الميداني من الجوال والمراجعة",
            "لوحة المالك وتنبيهات الفراغ وانتهاء العقود",
            "نطاق مكتوب لمرحلة الحجوزات",
            "جلسة تدريب",
        ],
        "need": [
            "قائمة الشقق الحالية (Excel أو أي جدول)",
            "صكوك عينة وعقودها أو تراخيصها",
            "موظف أو اثنان للإدخال الميداني",
            "إجابات أسئلة التشغيل",
            "ساعة أسبوعياً للمتابعة",
        ],
        "not": [
            "تقويم الحجوزات والإشغال الليلي وعمولات المنصات ومهام النظافة: هذه المرحلة التالية، تُبنى بعد إجاباتك.",
            "الربط بمنصات الحجز: قد يحتاج خدمة وسيطة مدفوعة، ولا نضيفها إلا بموافقتك.",
        ],
        "success": [
            "كل الشقق المتفق عليها في السجل ومعتمدة",
            "تعرف من اللوحة حالة كل شقة دون الرجوع إلى ملفات أخرى",
            "نطاق مرحلة الحجوزات مكتوب ومتفق عليه",
        ],
    },
    {
        "file": "company/pilot-offer.docx",
        "title": "عرض تجربة: أملاك عملائك في منصة واحدة",
        "for": "مقدم لشركة أو مكتب إدارة أملاك في الرياض",
        "unit": "أصل",
        "goal": "أن يدير فريقكم أصول مالك أو مالكين من عملائكم في منصة واحدة: استيراد ملفاتهم الحالية، ومتابعة التحصيل والعقود، والإدخال الميداني المراجع، ولوحة لكل مالك.",
        "scope": [
            "استيراد ملف أصول المالك أو المالكين ومراجعة المكرر",
            "حسابات للمدير والوكلاء والمراجعين والملاك",
            "تقارير المتأخرات والعقود المنتهية بتصدير Excel",
            "بطاقات أداء الوكلاء",
            "لوحة لكل مالك بصيغة PDF",
            "جلسة تدريب للفريق",
        ],
        "need": [
            "ملف أصول مالك أو مالكين (Excel)",
            "صكوك وعقود عينة",
            "وكيل ميداني ومراجع ومدير محفظة",
            "موافقة الملاك المشمولين على التجربة",
            "ساعة أسبوعياً للمتابعة",
        ],
        "not": [
            "الربط الآلي بمنصة إيجار أو بأنظمة المحاسبة.",
            "نقل بقية الملاك؛ يكون بعد التجربة باتفاق جديد.",
        ],
        "success": [
            "أصول الملاك المشمولين في السجل ومعتمدة",
            "تقرير المتأخرات يخرج من المنصة دون عمل يدوي",
            "المالك يطلع على لوحته بحسابه",
        ],
    },
    {
        "file": "investor/pilot-offer.docx",
        "title": "عرض تجربة: محفظتك في صورة واحدة",
        "for": "مقدم لمالك أو مستثمر عقاري في الرياض",
        "unit": "أصل",
        "goal": "أن ترى أصولك في لوحة واحدة ببياناتك أنت: القيمة السوقية والإشغال والتحصيل والمتأخرات وتقدير رسوم الأراضي البيضاء، مع إجراء مقترح لكل أصل.",
        "scope": [
            "إدخال الأصول من قائمتك الحالية ومراجعتها",
            "تقدير رسوم الأراضي البيضاء لكل أرض",
            "تصنيف كل أصل والإجراء المقترح له",
            "لوحة المالك والنظرة العامة",
            "تقارير PDF وExcel",
            "جلسة تدريب",
        ],
        "need": [
            "قائمة الأصول الحالية (Excel أو أي جدول)",
            "صكوك عينة، ونطاق الأولوية لكل أرض إن كان معروفاً",
            "القيمة السوقية التقديرية لكل أصل",
            "عقود الإيجار القائمة",
            "مسؤول من طرفكم للمتابعة",
        ],
        "not": [
            "المصروفات وصافي الدخل والسيناريوهات: مخطط لها بعد التجربة بحسب أولوياتك.",
            "التقييم العقاري؛ القيمة السوقية تأتي منك أو ممن تكلفه.",
            "تقدير الرسوم للتخطيط فقط، والفاتورة الرسمية من الجهة المختصة.",
        ],
        "success": [
            "الأصول المتفق عليها في السجل ومعتمدة",
            "تعرف من اللوحة أين تخسر المال وما الإجراء المقترح",
            "تقدير الرسوم يطابق حسابك لعينة من الأراضي",
        ],
    },
]

for o in OFFERS:
    build(o)
