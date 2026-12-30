"""Builds src/data/cards.json. Run: python tools/build_cards.py <wiki-dir> <mp.json>

No number is typed in by hand as a fact: each one is a quote from a pinned page
revision, or a value read from the Materials Project open dataset. The script stops
if a quote is missing, if the number isn't in the quote, or if the page gives no
reference for it.
"""
import json, re, sys, html
import numpy as np, spglib
from ase.data import atomic_numbers, chemical_symbols

WIKI, MP = sys.argv[1], {r["material_id"]: r for r in json.load(open(sys.argv[2]))}
MP_VERSION = "2026-09-28"
FACTOR = {("pm", "Å"): 0.01, ("nm", "Å"): 10, ("Å", "Å"): 1, ("W/(cm·K)", "W/(m·K)"): 100, ("TPa", "GPa"): 1000}
LABEL = dict(a="Lattice constant a", c="Lattice constant c", density="Density", young="Young's modulus (stiffness)",
             bulk="Bulk modulus", shear="Shear modulus", thermal="Thermal conductivity", melt="Melting point",
             strength="Tensile strength", bond="Bond length", expansion="Thermal expansion", hardness="Mohs hardness", diameter="Cage diameter")

page = lambda t: json.load(open(f"{WIKI}/{t.replace('/', '_')}.json"))

def cite(text, at, name=None):
    """The reference attached to a quote: named, or the first <ref> after it on the same row."""
    if not name:
        near = text.find("<ref", at, at + 900)
        if near < 0 or "\n|-" in text[at:near]: return None
        m = re.compile(r"<ref([^>]*?)(/>|>(.*?)</ref>)", re.S).match(text, near)
        if m[2] != "/>": body = m[3]
        else: name = re.search(r'name\s*=\s*"?([^"/>]+?)"?\s*$', m[1])[1]
    if name and name[0] == "~":      # the unnamed reference containing this text, in a column heading
        i = text.find(name[1:]); a = text.rfind("<ref", 0, i); body = text[text.find(">", a) + 1:text.find("</ref>", i)]
    elif name:
        m = re.search(r'<ref\s+name\s*=\s*"?' + re.escape(name) + r'"?\s*>(.*?)</ref>', text, re.S)
        if not m: return None
        body = m[1]
    body = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", body)
    if "RubberBible" in body:
        n = re.search(r"RubberBible(\d+)", body)[1]; pg = re.search(r"page=([\d.]+)", body)
        return dict(text=f"CRC Handbook of Chemistry and Physics, edition {n}" + (f", p. {pg[1]}" if pg else ""))
    f = {k.strip().lower(): v.strip() for k, v in re.findall(r"\|\s*([\w-]+)\s*=\s*([^|}]*)", body)}
    clean = lambda s: html.unescape(re.sub(r"''+|<[^>]+>", "", s or "")).strip()
    if "title" not in f: 
        t = clean(re.sub(r"\{\{.*?\}\}|\[https?\S+|\]", "", body))[:220].replace(" .", ".")
        return dict(text="CRC Handbook of Chemistry and Physics (" + t.replace(",", "", 1) + ")" if t.startswith("Haynes") else t)
    who = clean(f.get("last1") or f.get("last") or f.get("author1") or f.get("author") or f.get("editor-last") or "")
    if not who:
        v = re.search(r"vauthors\s*=\s*([^|]*)", body); who = v[1].split(",")[0].strip() if v else ""
    year = re.search(r"\d{4}", f.get("date", "") or f.get("year", ""))
    where = clean(f.get("journal") or f.get("publisher") or f.get("website") or f.get("work"))
    out = dict(text=", ".join(x for x in (who, clean(f["title"]), where, year and year[0]) if x))
    if f.get("doi"): out["doi"] = f["doi"]
    elif f.get("url", "").startswith("http"): out["url"] = f["url"]
    return out

def W(key, val, unit, title, quote, cond="", ref=None, src=None, kind="measured", label=None):
    """A value quoted from a pinned Wikipedia revision. src = (value, unit) as printed there."""
    d = page(title); at = d["text"].find(quote)
    if at < 0: sys.exit(f"QUOTE MISSING {title}: {quote}")
    pv, pu = src or (val, unit)
    pv = pv if isinstance(pv, list) else [pv]
    for v in pv:
        t = v if isinstance(v, str) else f"{v:,}" if f"{v:,}" in quote else str(v)
        if not re.search(r"(?<![\d.])" + re.escape(t) + r"(?![\d]|\.\d)", quote): sys.exit(f"NUMBER NOT IN QUOTE {title}: {v} / {quote}")
    if src:
        k = FACTOR[(pu, unit)]; val = [round(float(x) * k, 6) for x in pv]
    c = cite(d["text"], at + (0 if "<ref" in quote else len(quote)), ref)
    if not c: sys.exit(f"NO REFERENCE GIVEN {title}: {quote}")
    print(f"  {key:9} {val} {unit:9} <- {c['text'][:110]}")
    return dict(key=key, label=label or LABEL[key], value=[float(x) for x in (val if isinstance(val, list) else [val])], unit=unit, conditions=cond, origin=kind,
                printed=dict(value=[float(x) for x in pv], unit=pu), quote=quote,
                source=dict(via="Wikipedia", page=d["title"], revision=d["revid"], primary=c), aiReview=None)

def mp_props(mid, cell_c):
    r = MP[mid]; s = dict(via="Materials Project", id=mid, version=MP_VERSION, licence="CC BY 4.0")
    assert r["builder_meta"]["license"] == "BY-C", mid
    out = [dict(key="density", value=[round(r["density"], 3)], unit="g/cm³", quote=f"density = {r['density']}")]
    b, g = (dict(r[k]) if r[k] else None for k in ("bulk_modulus", "shear_modulus"))
    if b and b["voigt"] < 1.5 * b["reuss"]:          # layered crystals: the average means nothing
        out.append(dict(key="bulk", value=[round(b["vrh"], 1)], unit="GPa", quote=f"bulk_modulus.vrh = {b['vrh']}"))
        if g and g["voigt"] < 1.5 * g["reuss"] and g["reuss"] > 0: out.append(dict(key="shear", value=[round(g["vrh"], 1)], unit="GPa", quote=f"shear_modulus.vrh = {g['vrh']}"))
    out += [dict(key=k, value=[round(v, 3)], unit="Å", quote=f"standard cell {k} = {v:.6f}") for k, v in cell_c.items()]
    return [dict(label=LABEL[p["key"]], conditions="perfect crystal, 0 K", origin="calculated", source=s, aiReview=None, **p) for p in out]

def mp_cell(mid):
    st = MP[mid]["structure"]
    pos = [s["abc"] for s in st["sites"]]
    el = [(s["species"][0]["element"] if isinstance(s["species"][0], dict) else s["label"]) for s in st["sites"]]
    d = spglib.get_symmetry_dataset((st["lattice"]["matrix"], pos, [atomic_numbers[e] for e in el]), symprec=1e-2)
    L, P, Z = np.array(d.std_lattice), np.array(d.std_positions) % 1, d.std_types
    P[P > 1 - 1e-5] = 0
    return L, P, [chemical_symbols[z] for z in Z], d.number

LC, YM, TC = "Lattice constant", "Young's modulus", "List of thermal conductivities"
el = lambda n, pm: W("a", None, "Å", f"Template:Infobox {n}", f"lattice constant=''a''&nbsp;=&nbsp;{pm}&nbsp;pm (at&nbsp;20&nbsp;°C)", "20 °C", src=(pm, "pm"))
ex = lambda n, v: W("expansion", v, "10⁻⁶/K", f"Template:Infobox {n}", "{{val|%s|e=−6}}/K (at&nbsp;20&nbsp;°C)" % v, "20 °C")

# id, name, formula, family, Materials Project id, one-line description, values
def cards():
    yield "graphene", "Graphene", "C", "Carbon", None, "A single sheet of carbon, one atom thick.", dict(kind="graphene", nx=8, ny=5), [
        W("bond", None, "Å", "Graphite", "with a bond length of 0.142&nbsp;nm", "carbon layer in graphite", src=(0.142, "nm")),
        W("strength", 130, "GPa", "Graphene", "[[tensile strength]] of {{convert|130|GPa|abbr=on|lk=on}}", "tiny flawless flake, not a usable part", ref="nobelprize.org"),
        W("young", 1050, "GPa", YM, "|[[Graphene]]\n| {{cvt|1050|GPa", "computed, not a test", kind="calculated"),
        W("thermal", [500, 600], "W/(m·K)", "Graphene", "{{val|500}} – {{val|600|u=W⋅m<sup>−1</sup>⋅K<sup>−1</sup>}} at room temperature", "resting on an amorphous material, room temperature")]
    yield "graphite", "Graphite", "C", "Carbon", "mp-aaaaaabw", "Stacked graphene sheets that slide over each other. Pencil lead.", None, [
        W("bond", None, "Å", "Graphite", "with a bond length of 0.142&nbsp;nm", "within a layer", src=(0.142, "nm")),
        W("bond", None, "Å", "Graphite", "the distance between planes is 0.335&nbsp;nm", "", src=(0.335, "nm"), label="Gap between layers"),
        W("thermal", 2000, "W/(m·K)", "Graphene", "[[graphite]] of approximately {{val|2,000|u=W⋅m<sup>−1</sup>⋅K<sup>−1</sup>}} at room temperature", "pyrolytic graphite, along the layers, room temperature")]
    yield "diamond", "Diamond", "C", "Carbon", "mp-aaaaaaco", "Every carbon locked to four others. The classic hard crystal.", None, [
        W("a", 3.567, "Å", LC, "C ([[diamond]])|| 3.567", "300 K"),
        W("density", 3.515, "g/cm³", "Boron nitride", "! Density (g/cm<sup>3</sup>)\n| 2.28\n| ~2.1\n| 3.45\n| 3.49\n| ~2.1\n| 3.515", "", ref="ioffe"),
        W("young", [1050, 1210], "GPa", YM, "|[[Diamond]] (C), synthetic\n| {{cvt|1050|-|1210|GPa", "synthetic"),
        W("bulk", 440, "GPa", "Boron nitride", "! [[Bulk modulus]] (GPa)\n| 100\n| 36.5\n| 400\n| 400\n| 34\n| 440", "", ref="ioffe"),
        W("thermal", [600, 2000], "W/(m·K)", "Boron nitride", "| 200–2000 ∥, <br/>2–800 ⟂\n| 600–2000", "", ref="ioffe")]
    yield "c60", "Buckyball (C₆₀)", "C60", "Nano", None, "Sixty carbons in a football shape. The first fullerene found.", dict(kind="molecule", id="c60"), []
    yield "nanotube", "Carbon nanotube", "C", "Nano", None, "A graphene sheet rolled into a tube a nanometre or so wide.", dict(kind="tube", n=8, m=4, repeats=1), [
        W("young", 1000, "GPa", YM, "|Single-walled [[carbon nanotube]]\n|{{cvt|1000|GPa", "along the tube, single wall"),
        W("strength", 63, "GPa", "Carbon nanotube", "tensile strength of {{convert|63|GPa|abbr=on}}", "one multi-walled tube, year 2000. Not a fibre or a part"),
        W("thermal", 3500, "W/(m·K)", "Carbon nanotube", "along its axis of about 3500 W·m<sup>−1</sup>·K<sup>−1</sup>", "one single-walled tube, along its axis, room temperature")]
    yield "silicon", "Silicon", "Si", "Semiconductor", "mp-aaaaaaft", "The crystal nearly every chip is cut from.", None, [
        W("a", None, "Å", "Template:Infobox silicon", "lattice constant=''a''&nbsp;=&nbsp;543.0986&nbsp;pm (at&nbsp;20&nbsp;°C)", "20 °C", src=(543.0986, "pm")),
        W("young", [130, 185], "GPa", YM, "|[[Silicon]], single crystal, different directions\n| {{cvt|130|-|185|GPa", "depends on direction"),
        W("bulk", 97.6, "GPa", "Template:Infobox silicon", "Bulk modulus=97.6", ""), ex("silicon", 2.556)]
    yield "germanium", "Germanium", "Ge", "Semiconductor", "mp-aaaaaabg", "Silicon's heavier neighbour, used in the first transistors.", None, [
        el("germanium", 565.774), W("young", 103, "GPa", "Template:Infobox germanium", "Young's modulus=103", ""),
        W("bulk", 75, "GPa", "Template:Infobox germanium", "Bulk modulus=75", ""), ex("germanium", 5.79)]
    for n, sym, mid, pm, e, d, y, t in [
        ("aluminium", "Al", "mp-aaaaaafe", 404.93, 22.87, "Light, soft and everywhere, from cans to aircraft.", ("[[Aluminium]] (<sub>13</sub>Al)\n| {{cvt|68|GPa", 68, ""), ("[[Aluminium]]\n| {{nts|237}}", 237)),
        ("copper", "Cu", "mp-aaaaaabe", 361.50, 16.64, "The wiring metal.", ("|[[Copper]] (Cu), annealed\n| {{cvt|110|GPa", 110, "annealed"), ("[[Copper]]\n| {{nts|401}}", 401)),
        ("gold", "Au", "mp-aaaaaadd", 407.86, 14.13, "Soft, dense and doesn't tarnish.", ("|[[Gold]]\n| {{cvt|77.2|GPa", 77.2, ""), ("[[Gold]]\n| {{Nts|315}}", 315)),
        ("silver", "Ag", "mp-aaaaaaeu", 408.60, 18.92, "The best heat conductor among pure metals.", None, ("[[Silver]]\n| {{Nts|429}}", 429)),
        ("nickel", "Ni", "mp-aaaaaaax", 352.41, 12.83, "Tough, magnetic, and half of shape-memory metal.", ("|[[Nickel]] (<sub>28</sub>Ni), commercial\n| {{cvt|200|GPa", 200, "commercial grade"), None),
        ("platinum", "Pt", "mp-aaaaaaew", 392.36, 8.93, "Dense and stubborn. Speeds up reactions without being used up.", None, None),
        ("iron", "Fe", "mp-aaaaaaan", 286.65, 12.07, "The base of all steel. This is the room-temperature form.", None, None),
        ("tungsten", "W", "mp-aaaaaadn", 316.52, 4.42, "The highest melting point of any metal.", None, None)]:
        v = [W("a", None, "Å", f"Template:Infobox {n}", f"lattice constant=''a''&nbsp;=&nbsp;{pm:.2f}&nbsp;pm (at&nbsp;20&nbsp;°C)", "20 °C", src=(f"{pm:.2f}", "pm"))]
        if y: v.append(W("young", y[1], "GPa", YM, y[0], y[2]))
        if t: v.append(W("thermal", t[1], "W/(m·K)", TC, t[0], "near room temperature"))
        yield n, n.capitalize(), sym, "Metal", mid, d, None, v + [ex(n, e)]
    yield "titanium", "Titanium", "Ti", "Metal", "mp-aaaaaabu", "Strong for its weight. Aircraft, implants, bike frames.", None, [
        W("a", None, "Å", "Template:Infobox titanium", "lattice constants=''a''&nbsp;=&nbsp;295.05&nbsp;pm<br />''c''&nbsp;=&nbsp;468.33&nbsp;pm (at&nbsp;20&nbsp;°C)", "20 °C", src=(295.05, "pm")),
        W("c", None, "Å", "Template:Infobox titanium", "lattice constants=''a''&nbsp;=&nbsp;295.05&nbsp;pm<br />''c''&nbsp;=&nbsp;468.33&nbsp;pm (at&nbsp;20&nbsp;°C)", "20 °C", src=(468.33, "pm")),
        W("young", 116, "GPa", YM, "|[[Titanium]] (<sub>22</sub>Ti)\n| {{cvt|116|GPa", "")]
    yield "nitinol", "Nitinol (NiTi)", "TiNi", "Metal", "mp-aaaaaavz", "Bends, then springs back to shape when warmed. Shown in its warm form.", None, []
    yield "salt", "Table salt", "NaCl", "Ceramic", "mp-aaaabhvi", "Sodium and chlorine taking turns on a grid.", None, [
        W("density", 2.17, "g/cm³", "Sodium chloride", "Density = 2.17 g/cm<sup>3</sup><ref name=crc/>"), W("melt", 800.7, "°C", "Sodium chloride", "MeltingPtC = 800.7", "")]
    yield "magnesia", "Magnesium oxide", "MgO", "Ceramic", "mp-aaaaabwr", "A furnace-lining ceramic with the same layout as salt.", None, [
        W("a", 4.212, "Å", LC, "[[Magnesium oxide|MgO]] || 4.212", "300 K"),
        W("density", 3.6, "g/cm³", "Magnesium oxide", 'Density = 3.6 g/cm<sup>3</sup><ref name="CRCPress-2011a"/>', ref="CRCPress-2011a"),
        W("melt", 2852, "°C", "Magnesium oxide", "MeltingPtC = 2852", ""),
        W("thermal", [45, 60], "W/(m·K)", "Magnesium oxide", "ThermalConductivity = 45–60&nbsp;W·m<sup>−1</sup>·K<sup>−1</sup>", "")]
    yield "sic", "Silicon carbide (3C)", "SiC", "Ceramic", "mp-aaaaalyc", "Diamond's layout with silicon in half the seats. Used in brakes and power chips.", None, [
        W("thermal", 320, "W/(m·K)", "Silicon carbide", "</ref> for temp. dependence)\n| 320", "300 K", ref="~SiC/thermal.html")]
    yield "hbn", "Boron nitride (hexagonal)", "BN", "2D material", "mp-aaaaablw", "White graphite: slippery layers of boron and nitrogen.", None, []
    yield "cbn", "Boron nitride (cubic)", "BN", "Ceramic", "mp-aaaaaclb", "The runner-up to diamond, used to cut steel.", None, [
        W("a", 3.615, "Å", LC, "[[Boron nitride|BN]]|| 3.6150", "300 K", src=("3.6150", "Å")),
        W("density", 3.45, "g/cm³", "Boron nitride", "! Density (g/cm<sup>3</sup>)\n| 2.28\n| ~2.1\n| 3.45", "", ref="BN"),
        W("bulk", 400, "GPa", "Boron nitride", "! [[Bulk modulus]] (GPa)\n| 100\n| 36.5\n| 400", "", ref="BN"),
        W("thermal", 740, "W/(m·K)", TC, "[[Boron nitride#Structure|Cubic boron nitride]]\n| {{nts|740}}", "")]
    yield "gaas", "Gallium arsenide", "GaAs", "Semiconductor", "mp-aaaaadtm", "A fast semiconductor used in lasers and phone radios.", None, [
        W("a", 5.653, "Å", LC, "[[Gallium arsenide|GaAs]] || 5.653", "300 K"),
        W("density", 5.3176, "g/cm³", "Gallium arsenide", "Density = 5.3176 g/cm<sup>3</sup><ref name=crc/>"),
        W("melt", 1238, "°C", "Gallium arsenide", "MeltingPtC = 1238", ""),
        W("thermal", None, "W/(m·K)", "Gallium arsenide", "ThermalConductivity = 0.56 W/(cm·K) (at 300 K)", "300 K", src=(0.56, "W/(cm·K)"))]
    yield "gan", "Gallium nitride", "GaN", "Semiconductor", "mp-aaaaabey", "The crystal behind blue LEDs and small phone chargers.", None, [
        W("a", 3.189, "Å", LC, "[[Gallium nitride|GaN]]|| ''a'' = 3.189<br />''c'' = 5.185", "300 K"),
        W("c", 5.185, "Å", LC, "[[Gallium nitride|GaN]]|| ''a'' = 3.189<br />''c'' = 5.185", "300 K"),
        W("density", 6.1, "g/cm³", "Gallium nitride", "Density = 6.1&nbsp;g/cm<sup>3</sup><ref name=b92>"),
        W("thermal", None, "W/(m·K)", "Gallium nitride", "ThermalConductivity = 1.3&nbsp;W/(cm·K) (300&nbsp;K)", "300 K", src=(1.3, "W/(cm·K)"))]
    yield "zno", "Zinc oxide", "ZnO", "Semiconductor", "mp-aaaaadeb", "Sunscreen powder that is also a semiconductor.", None, [
        W("a", 3.25, "Å", LC, "[[Zinc oxide|ZnO]]|| ''a'' = 3.25<br />''c'' = 5.2", "300 K"),
        W("c", 5.2, "Å", LC, "[[Zinc oxide|ZnO]]|| ''a'' = 3.25<br />''c'' = 5.2", "300 K"),
        W("density", 5.6, "g/cm³", "Zinc oxide", "Density = 5.6 g/cm<sup>3</sup><ref name=h1/>"),
        W("hardness", 4.5, "", "Zinc oxide", "hardness of 4.5 on the [[Mohs scale]]", "")]
    yield "alumina", "Alumina (corundum)", "Al2O3", "Ceramic", "mp-aaaaabrz", "The ceramic in spark plugs. Add a trace of chromium and it's ruby.", None, [
        W("melt", 2072, "°C", "Aluminium oxide", "MeltingPtC = 2072", ""),
        W("thermal", 30, "W/(m·K)", TC, "[[Aluminium oxide]]\n| {{nts|30}}", ""),
        W("hardness", 9, "", "Corundum", "| mohs        = 9 (defining mineral)", "")]
    yield "rutile", "Titanium dioxide (rutile)", "TiO2", "Ceramic", "mp-aaaaadyf", "The white in white paint.", None, []
    yield "tic", "Titanium carbide", "TiC", "Ceramic", "mp-aaaaaayh", "A very hard coating for cutting tools.", None, [
        W("a", 4.328, "Å", LC, "[[Titanium carbide|TiC]]||4.328", "300 K"),
        W("young", 400, "GPa", "Titanium carbide", "of approximately 400 GPa and a shear modulus of 188 GPa", ""),
        W("shear", 188, "GPa", "Titanium carbide", "of approximately 400 GPa and a shear modulus of 188 GPa", "")]
    yield "wc", "Tungsten carbide", "WC", "Ceramic", "mp-aaaaacuw", "The grey tip on masonry drill bits.", None, [
        W("a", 2.906, "Å", LC, "[[Tungsten carbide|WC]]||''a'' = 2.906<br />''c'' = 2.837", "300 K"),
        W("c", 2.837, "Å", LC, "[[Tungsten carbide|WC]]||''a'' = 2.906<br />''c'' = 2.837", "300 K"),
        W("density", 15.6, "g/cm³", "Tungsten carbide", "Density = 15.6 g/cm<sup>3</sup>"),
        W("young", [600, 686], "GPa", YM, "|[[Tungsten carbide]] (WC)\n| {{cvt|600|-|686|GPa", ""),
        W("melt", [2785, 2830], "°C", "Tungsten carbide", "MeltingPtC = 2785–2830", ""),
        W("thermal", 110, "W/(m·K)", "Tungsten carbide", 'ThermalConductivity =110 W/(m·K)<ref name="Blau-2003"/>', ref="Blau-2003")]
    yield "mos2", "Molybdenum disulfide", "MoS2", "2D material", "mp-aaaaaeeh", "A dry lubricant that peels into three-atom-thick sheets.", None, [
        W("density", 5.06, "g/cm³", "Molybdenum disulfide", "Density = 5.06 g/cm<sup>3</sup><ref name=b92>"),
        W("young", 270, "GPa", "Molybdenum disulfide", "The Young's modulus of monolayer flakes was 270 GPa", "single layer"),
        W("young", 330, "GPa", "Molybdenum disulfide", "with a Young's modulus of 330 GPa", "thicker flakes")]
    yield "sto", "Strontium titanate", "SrTiO3", "Ceramic", "mp-aaaaahtd", "A textbook perovskite, and a base for growing other crystals.", None, []
    yield "fluorite", "Calcium fluoride", "CaF2", "Ceramic", "mp-aaaaaebl", "Fluorite: the mineral that gave fluorescence its name.", None, []

GAP = "The gap between layers comes from a calculation. For graphite the same dataset gives 3.90 Å where the measured gap is 3.35 Å, so expect this one to be too wide as well."
NOTES = dict(
    graphene="130 GPa is for a tiny, nearly perfect flake. Real parts break far below that, because flaws decide strength. Don't use it as a part's strength.",
    nanotube="63 GPa was one tube under a microscope. Threads you can hold are far weaker.",
    nitinol="The temperature where Nitinol changes shape depends on tiny changes in the mix, so no single value is given.",
    sto="Our sources disagree on the measured cell size: 3.988 Å in one table, 3.905 Å in another article that cites nothing. The calculation gives 3.913 Å, so the drawing uses that until it's settled.",
    hbn=GAP, mos2=GAP, c60="The starting shape comes from the ASE library, which doesn't say how it was worked out. It has the right two kinds of bond, about 1.38 and 1.44 Å.")
GRAPHITE = dict(a=1.42 * 3 ** 0.5, c=2 * 3.35)   # from the measured bond length and layer gap on the card

out = []
for cid, name, formula, family, mid, blurb, preset, props in cards():
    print(name); props = [p for p in props if p]
    card = dict(id=cid, name=name, formula=formula, family=family, blurb=blurb)
    if preset: card["structure"] = preset
    else:
        L, P, E, sg = mp_cell(mid); cp = np.linalg.norm(L, axis=1); cal = dict(a=cp[0]); got = {p["key"]: p["value"][0] for p in props if p["key"] in "ac" and p["origin"] == "measured"}
        if abs(cp[2] - cp[0]) > 1e-3: cal["c"] = cp[2]
        if cid == "graphite": got = GRAPHITE
        if set(got) == set(cal):                      # full measured cell: use it
            s = np.array([got["a"] / cp[0], got["a"] / cp[1], got.get("c", got["a"]) / cp[2]]); size = "measured"
        else: s, size = np.ones(3), "calculated"
        card["structure"] = dict(kind="crystal", spacegroup=sg, cellFrom=size, mp=mid,
            cell=[[round(float(x), 5) + 0.0 for x in r] for r in L * s[:, None]], atoms=[[e, *[round(float(x), 5) for x in p]] for e, p in zip(E, P)])
        props += mp_props(mid, cal)
    if cid in NOTES: card["note"] = NOTES[cid]
    card["props"] = props; out.append(card)
json.dump(out, open("src/data/cards.json", "w"), ensure_ascii=False, indent=1)
print(len(out), "cards,", sum(len(c["props"]) for c in out), "values")
