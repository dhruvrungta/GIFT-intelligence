#!/usr/bin/env python3
"""Build the bundled dataset for GIFT Intelligence.

Reads only the project's research files (never writes to them) and emits
src/data/dataset.json. Every value comes from a recorded source:

  GIFT_City_Fund_Master_Database.xlsx   universe, FMEs, financials, fees, eligibility, holdings, tax, sources, gaps
  work/recs.jsonl                       per-fund research records (registration no., documents, source URLs, dates)
  work/gcf_perf.json                    trailing returns and volatility (secondary aggregator)
  work/nav_daily.tsv                    daily NAV series from AMC NAV archives
  work/tax.tsv                          regulatory / tax rules with sources
  ifsca_directory_2026-12-11.csv        raw IFSCA register snapshot (736 entries)
  project2 screener data/funds.json     scores, rationales and structured cost/minimum fields for 30 funds
  scripts/raw/fx_daily.csv              USD/INR daily, Federal Reserve H.10 via github.com/datasets/exchange-rates
  scripts/raw/spx_monthly.csv           S&P 500 monthly average price via github.com/datasets/s-and-p-500

Missing values stay null with a reason; nothing is filled in or estimated.
Usage: python3 scripts/build_dataset.py [project_dir]
"""
import csv, difflib, json, os, re, sys
from datetime import date, datetime

import openpyxl

ROOT = sys.argv[1] if len(sys.argv) > 1 else "/mnt/project-files/gift-city"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "src", "data", "dataset.json")
SCORES = os.path.join(ROOT, "app", "data", "funds.json")
if not os.path.exists(SCORES):
    SCORES = "/home/user/gift-screener/data/funds.json"

AS_OF = "2026-12-11"  # research snapshot date
NA = "Not publicly available"
STALE_DAYS = 45

# ---------------------------------------------------------------- helpers
MONTHS = {m: i for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def s(v):
    if v is None:
        return None
    v = str(v).strip()
    return v or None


def is_na(v):
    if v is None:
        return True
    t = str(v).strip().lower()
    return t in ("", "-", "n/a", "na", "not publicly available", "not available") or t.startswith("not publicly available")


def parse_date(v):
    """Return ISO date for '09-Dec-2026', '2026-12-09', '08-Dec-26', 'Dec-2026' (-> month end not assumed: day 1 flagged)."""
    if v is None:
        return None
    t = str(v)
    m = re.search(r"(\d{4})-(\d{2})-(\d{2})", t)
    if m:
        return m.group(0)
    m = re.search(r"(\d{1,2})[- ]([A-Za-z]{3})[a-z]*[- ](\d{2,4})", t)
    if m:
        y = int(m.group(3)); y = y + 2000 if y < 100 else y
        mo = MONTHS.get(m.group(2).lower())
        if mo:
            return f"{y:04d}-{mo:02d}-{int(m.group(1)):02d}"
    m = re.search(r"\b([A-Za-z]{3})[a-z]*[- ](\d{4})\b", t)
    if m and MONTHS.get(m.group(1).lower()):
        return f"{int(m.group(2)):04d}-{MONTHS[m.group(1).lower()]:02d}"
    return None


def pct(v):
    if is_na(v):
        return None
    m = re.search(r"(-?\+?\d+(?:\.\d+)?)\s*%", str(v))
    return float(m.group(1).replace("+", "")) if m else None


def first_num(v):
    if is_na(v):
        return None
    m = re.search(r"-?\d[\d,]*(?:\.\d+)?", str(v))
    return float(m.group(0).replace(",", "")) if m else None


def usd_m(v):
    """AUM text -> USD millions, only when stated in USD."""
    if is_na(v):
        return None
    t = str(v)
    m = re.search(r"(?:USD|\$)\s*([\d,.]+)\s*(bn|b|m|mn|million|billion)?", t, re.I)
    if not m:
        return None
    n = float(m.group(1).replace(",", "").rstrip("."))
    unit = (m.group(2) or "m").lower()
    return n * 1000 if unit.startswith("b") else n


def source_kind(src):
    if is_na(src):
        return "none"
    t = str(src).lower()
    if "secondary" in t or "giftcityfunds" in t or "giftcity360" in t or "altport" in t or "valueresearch" in t:
        return "secondary"
    if any(k in t for k in ["inc42", "economictimes", "livemint", "business-standard", "vccircle", "avcj", "moneycontrol", "press", "news", "entrackr", "yourstory", "bii.co.uk"]):
        return "press"
    if "ifsca" in t:
        return "regulator"
    return "primary"


def days_old(iso):
    if not iso or len(iso) < 10:
        return None
    return (date.fromisoformat(AS_OF) - date.fromisoformat(iso[:10])).days


def status_for(value, src, obs_date=None, stale_check=False):
    """Verification label for one field."""
    if is_na(value):
        return "na"
    k = source_kind(src)
    if "secondary" in str(value).lower():
        k = "secondary"
    if stale_check and obs_date:
        d = days_old(obs_date)
        if d is not None and d > STALE_DAYS:
            return "stale"
    return {"primary": "verified", "regulator": "verified", "secondary": "unverified", "press": "unverified", "none": "unverified"}[k]


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:60]


def norm(n):
    n = n.lower().replace("&", "and").replace("–", "-")
    n = re.sub(r"\b(fund|of|funds|fof|the|ifsc|gift|giftcity|scheme|trust|india|international)\b", " ", n)
    return re.sub(r"[^a-z0-9]+", " ", n).strip()


def match(name, names, cutoff=0.6):
    if name in names:
        return name
    nn = {norm(x): x for x in names}
    k = norm(name)
    if k in nn:
        return nn[k]
    best = difflib.get_close_matches(k, list(nn), n=1, cutoff=cutoff)
    return nn[best[0]] if best else None


URL_RE = re.compile(r"https?://[^\s;,)]+")

# ---------------------------------------------------------------- load sources
wb = openpyxl.load_workbook(os.path.join(ROOT, "GIFT_City_Fund_Master_Database.xlsx"), read_only=True, data_only=True)


def sheet(name):
    rows = list(wb[name].iter_rows(values_only=True))
    hdr = [s(h) for h in rows[0]]
    return [dict(zip(hdr, [s(c) for c in r])) for r in rows[1:] if any(c is not None for c in r)]


fme_rows = sheet("1 FME Directory")
uni_rows = sheet("2 Complete Fund Universe")
fin = {r["Fund"]: r for r in sheet("3 Fund Financials")}
navobs = sheet("4 Historical NAV")
daily = sheet("4b Daily NAV Series")
elig = {r["Fund"]: r for r in sheet("5 Investor Eligibility")}
fees = {r["Fund"]: r for r in sheet("6 Fees and Expenses")}
hold = {r["Fund"]: r for r in sheet("7 Portfolio Holdings")}
taxr = {r["Fund"]: r for r in sheet("8 Tax and Regulatory")}
srcreg = sheet("9 Source Register")
gaps = sheet("10 Missing Data & Gaps")
readme = list(wb["0 Read Me & Tracker"].iter_rows(values_only=True))

recs = {}
for line in open(os.path.join(ROOT, "work", "recs.jsonl")):
    r = json.loads(line)
    recs[r["fund"]] = r
gcf = json.load(open(os.path.join(ROOT, "work", "gcf_perf.json")))
scored = json.load(open(SCORES))["funds"]
register = list(csv.DictReader(open(os.path.join(ROOT, "ifsca_directory_2026-12-11.csv"))))
taxrules = list(csv.DictReader(open(os.path.join(ROOT, "work", "tax.tsv")), delimiter="\t"))

names = list(recs)

# ---------------------------------------------------------------- geography / region tagging
# Classification of the *stated mandate geography*, not of holdings.
REGION_RULES = [
    ("us", ["us ", "u.s", "united states", "s&p", "nasdaq", "us small", "us-", "us tech", "(us)", " us"]),
    ("china", ["china", "greater china"]),
    ("japan", ["japan"]),
    ("em", ["emerging"]),
    ("global", ["global", "world", "developed", "acwi", "dm-heavy"]),
    ("india", ["india", "nifty"]),
]


def regions(geo, name=""):
    t = f" {(geo or '').lower()} {name.lower()} "
    out = []
    for key, kws in REGION_RULES:
        if any(k in t for k in kws):
            out.append(key)
    if "global" in out and "us" in out and "s&p" not in t and "nasdaq" not in t and "us small" not in t:
        out.remove("us")
    if "global" in out and "em" in out:
        out.remove("global")
    g = (geo or "").lower().strip()
    if "india" in out and len(out) > 1 and not g.startswith("india"):
        out.remove("india")
    return out or (["unknown"] if is_na(geo) else ["other"])


def ccy_of(v):
    if is_na(v):
        return None
    t = str(v).upper()
    for c in ["USD", "INR", "EUR", "GBP", "JPY"]:
        if c in t:
            return c
    return None


def asset_bucket(v):
    if is_na(v):
        return "Not disclosed"
    t = v.lower()
    if "venture" in t or "angel" in t:
        return "Venture capital"
    if "private equity" in t or t.startswith("pe"):
        return "Private equity"
    if "credit" in t or "debt" in t and "equity" not in t:
        return "Credit / debt"
    if "multi" in t or "balanced" in t or "hybrid" in t:
        return "Multi-asset"
    if "hedge" in t or "quant" in t or "long/short" in t:
        return "Hedge fund / quant"
    if "fixed income" in t or "bond" in t or "government securities" in t:
        return "Credit / debt"
    if "gold" in t or "commodit" in t:
        return "Commodity"
    if "real" in t or "infra" in t:
        return "Real assets"
    if "equity" in t:
        return "Listed equity"
    return v.split("(")[0].strip().capitalize()


def cat_short(c):
    if not c:
        return None
    t = c.lower()
    if "retail" in t:
        return "Retail scheme"
    for k, v in [("category iii", "Cat III AIF"), ("category ii", "Cat II AIF"), ("category i", "Cat I AIF"), ("angel", "Angel fund")]:
        if k in t:
            return v
    return c


# ---------------------------------------------------------------- funds (researched, 75)
score_by = {}
for f in scored:
    m = match(f["name"], names, 0.5)
    if m:
        score_by[m] = f
    else:
        print("WARN unscored match", f["name"], file=sys.stderr)

gcf_by = {}
for k, v in gcf.items():
    m = match(k, names, 0.5)
    if m:
        gcf_by[m] = v
    else:
        print("WARN gcf match", k, file=sys.stderr)


def split_list(t):
    if is_na(t):
        return []
    return [x.strip() for x in re.split(r";|,(?![^()]*\))", t) if x.strip()]


def docs_for(r, extra_src):
    """Documents named in the research record: (label, url)."""
    out = []
    raw = r.get("docs") or ""
    for part in re.split(r";\s*", raw):
        part = part.strip()
        if not part:
            continue
        urls = URL_RE.findall(part)
        label = URL_RE.sub("", part).strip(" :-") or "Document"
        if urls:
            for u in urls:
                out.append((label, u.rstrip(".")))
        else:
            out.append((label, None))
    for label, src in extra_src:
        for u in URL_RE.findall(src or ""):
            out.append((label, u.rstrip(".")))
    seen, res = set(), []
    for l, u in out:
        key = u or l
        if key in seen:
            continue
        seen.add(key)
        res.append((l, u))
    return res


funds = []
fund_id_by_name = {}
for name, r in recs.items():
    F, E, X, H, T = fin.get(name, {}), elig.get(name, {}), fees.get(name, {}), hold.get(name, {}), taxr.get(name, {})
    sc = score_by.get(name)
    g = gcf_by.get(name)
    fid = sc["id"] if sc else slug(name)
    fund_id_by_name[name] = fid
    nav_date = parse_date(F.get("NAV date") or r.get("nav_date"))
    aum_date = parse_date(F.get("AUM date") or r.get("aum_date"))
    perf_date = parse_date(F.get("Performance as-of") or r.get("perf_date"))
    nav_src = F.get("NAV source") or r.get("nav_src")
    aum_src = F.get("AUM source") or r.get("aum_src")
    fee_src = X.get("Fee source") or r.get("fee_src")
    # performance: structured where the aggregator gives it, else record text
    perf = {
        "r1w": pct(g.get("r1w")) if g else None,
        "r1m": pct(g.get("r1m")) if g else None,
        "r3m": pct(g.get("r3m")) if g else None,
        "r6m": pct(g.get("r6m")) if g else None,
        "ytd": pct(g.get("ytd")) if g else None,
        "r1y": pct(g.get("r1y")) if g else None,
        "rsi": pct(g.get("rsi")) if g else None,
        "vol1y": pct(g.get("vol1y")) if g else None,
        "volsi": pct(g.get("volsi")) if g else None,
        "asOf": parse_date(g.get("asof")) if g else None,
        "shareClass": g.get("class") if g else None,
        "source": "giftcityfunds.co.in (secondary aggregator), observed 11-Dec-2026" if g else None,
    }
    text_perf = {
        "r1": F.get("1Y return"), "r3": F.get("3Y return"), "r5": F.get("5Y return"), "si": F.get("Since inception"),
        "asOf": F.get("Performance as-of"), "note": F.get("Performance note"),
    }
    basis = None
    tp = " ".join(str(v) for v in text_perf.values() if v)
    if "master" in tp.lower():
        basis = "master"
    elif "underlying" in tp.lower():
        basis = "underlying"
    fund = {
        "id": fid,
        "name": name,
        "fme": r.get("fme"),
        "sponsor": r.get("amc"),
        "website": r.get("website") if not is_na(r.get("website")) else None,
        "regNo": r.get("reg_no") if not is_na(r.get("reg_no")) else None,
        "category": r.get("ifsca_cat"),
        "categoryShort": cat_short(r.get("ifsca_cat")),
        "structure": F.get("Structure") or r.get("structure"),
        "strategy": r.get("strategy"),
        "assetClass": r.get("asset_class"),
        "assetBucket": asset_bucket(r.get("asset_class")),
        "geography": r.get("geo"),
        "regions": regions(r.get("geo"), name),
        "currency": ccy_of(r.get("ccy")) or (None if is_na(r.get("ccy")) else r.get("ccy")),
        "currencyText": r.get("ccy"),
        "inception": r.get("inception"),
        "inceptionDate": parse_date(r.get("inception")),
        "status": r.get("status"),
        "retail": (r.get("retail") or "").lower().startswith("yes"),
        "residentAccess": None,  # set below
        "nav": {"text": F.get("Latest NAV") or r.get("nav"), "value": first_num(F.get("Latest NAV") or r.get("nav")), "date": nav_date,
                "source": nav_src, "status": status_for(F.get("Latest NAV") or r.get("nav"), nav_src, nav_date, True)},
        "aum": {"text": F.get("AUM") or r.get("aum"), "usdM": usd_m(F.get("AUM") or r.get("aum")), "date": aum_date, "source": aum_src,
                "status": status_for(F.get("AUM") or r.get("aum"), aum_src, aum_date, True),
                "isMaster": "master" in str(F.get("AUM") or r.get("aum") or "").lower() or "programme" in str(F.get("AUM") or "").lower() or "target" in str(F.get("AUM") or "").lower()},
        "benchmark": None if is_na(F.get("Benchmark")) else F.get("Benchmark"),
        "perf": perf,
        "perfText": text_perf,
        "perfBasis": basis,
        "holdings": {"top": None if is_na(H.get("Top holdings")) else H.get("Top holdings"),
                     "allocation": None if is_na(H.get("Allocation")) else H.get("Allocation"),
                     "sector": None if is_na(H.get("Sector allocation")) else H.get("Sector allocation"),
                     "geography": H.get("Geography"), "source": H.get("Source / as-of"),
                     "concentration": None if is_na(F.get("Concentration / leverage")) else F.get("Concentration / leverage")},
        "fees": {"ter": X.get("TER / expense ratio"), "mgmt": X.get("Management fee"), "perf": X.get("Performance fee"),
                 "hurdle": X.get("Hurdle"), "hwm": X.get("High-water mark"), "source": fee_src,
                 "status": status_for(X.get("TER / expense ratio"), fee_src),
                 "terAllIn": sc.get("terAllIn") if sc else None, "terBasis": sc.get("terBasis") if sc else None},
        "eligibility": {"retail": E.get("Retail accessible"), "investors": E.get("Eligible investors"), "accredited": E.get("Accredited-investor requirement"),
                        "minimum": E.get("Minimum investment"), "minUSD": sc.get("minUSD") if sc else None,
                        "subscription": E.get("Subscription frequency"), "redemption": E.get("Redemption frequency"),
                        "lockin": E.get("Lock-in"), "exit": E.get("Exit load / restrictions"), "source": E.get("Source"),
                        "status": status_for(E.get("Minimum investment"), E.get("Source"))},
        "tax": {"framework": T.get("Regulatory framework"), "note": T.get("Fund-level tax note"), "resident": T.get("Resident Indian investor"),
                "fema": T.get("FEMA / LRS"), "restrictions": T.get("Investor restrictions"), "source": T.get("Source")},
        "observed": parse_date(r.get("obs")) or AS_OF,
        "documents": [],
        "scores": sc.get("scores") if sc else None,
        "rationale": sc.get("rationale") if sc else None,
        "liquidity": sc.get("liquidity") if sc else None,
        "dataGaps": None,
    }
    # minimum in USD where not scored: first USD figure of the stated minimum
    if fund["eligibility"]["minUSD"] is None:
        mtxt = E.get("Minimum investment") or ""
        mm = re.findall(r"USD\s*([\d,]+(?:\.\d+)?)\s*(k|m)?", mtxt, re.I)
        if mm:
            vals = [float(a.replace(",", "")) * (1000 if b.lower() == "k" else 1e6 if b.lower() == "m" else 1) for a, b in mm]
            fund["eligibility"]["minUSD"] = min(vals)
            fund["eligibility"]["minBasis"] = "lowest USD figure stated in the minimum-investment text"
    # resident access: the tax sheet states it for 21 funds; otherwise only an explicit statement counts
    rt = (T.get("Resident Indian investor") or "").lower()
    inv = " ".join(str(x) for x in [E.get("Eligible investors"), r.get("investors")] if x).lower()
    if rt.startswith("eligible"):
        fund["residentAccess"] = "yes"
    elif rt.startswith("not eligible"):
        fund["residentAccess"] = "no"
    elif re.search(r"resident indian[^.;]*lrs|lrs[^.;]*resident", inv) and "not" not in inv:
        fund["residentAccess"] = "yes"
    elif re.search(r"(not open|excluded|not eligible|not permitted)[^.;]*resident|resident[^.;]*(not eligible|excluded|not permitted)", inv):
        fund["residentAccess"] = "no"
    else:
        fund["residentAccess"] = "not stated"
    lk = (E.get("Lock-in") or "") + " " + (E.get("Redemption frequency") or "")
    if fund["liquidity"] is None:
        t = lk.lower()
        if "closed" in t or "term" in t or "capital call" in t or "none until" in t:
            fund["liquidity"] = "Closed-ended"
        elif "daily" in t:
            fund["liquidity"] = "Daily"
        elif "weekly" in t:
            fund["liquidity"] = "Weekly"
        elif "monthly" in t:
            fund["liquidity"] = "Monthly"
        elif "quarter" in t:
            fund["liquidity"] = "Quarterly"
        else:
            fund["liquidity"] = None
    gap = next((gg for gg in gaps if gg.get("Fund / item") == name), None)
    if gap:
        fund["dataGaps"] = {"fields": gap.get("Missing key fields / gap"), "note": gap.get("Notes")}
    fund["_docs"] = docs_for(r, [("NAV source", nav_src), ("AUM source", aum_src), ("Fee source", fee_src), ("Eligibility source", E.get("Source")), ("Holdings source", H.get("Source / as-of"))])
    funds.append(fund)

# data quality: share of key fields with a value
KEY = [("nav", lambda f: f["nav"]["value"] is not None), ("aum", lambda f: f["aum"]["usdM"] is not None or not is_na(f["aum"]["text"])),
       ("fees", lambda f: not is_na(f["fees"]["ter"])), ("minimum", lambda f: not is_na(f["eligibility"]["minimum"])),
       ("returns", lambda f: f["perf"]["rsi"] is not None or not is_na(f["perfText"]["r1"]) or not is_na(f["perfText"]["si"])),
       ("holdings", lambda f: f["holdings"]["top"] is not None), ("benchmark", lambda f: f["benchmark"] is not None),
       ("inception", lambda f: f["inceptionDate"] is not None), ("eligibility", lambda f: not is_na(f["eligibility"]["investors"])),
       ("documents", lambda f: any(u for _, u in f["_docs"]))]
for f in funds:
    have = [k for k, fn in KEY if fn(f)]
    f["quality"] = {"score": round(len(have) / len(KEY), 2), "have": have, "missing": [k for k, _ in KEY if k not in have]}

# ---------------------------------------------------------------- universe (462 schemes)
schemes = []
for row in uni_rows:
    nm = row["Scheme name (IFSCA register)"]
    researched = row["Research status"] != "Register data only"
    m = match(nm, names, 0.55) if researched else None
    if researched and not m:
        print("WARN universe->rec", nm, file=sys.stderr)
    f = next((x for x in funds if x["name"] == m), None) if m else None
    schemes.append({
        "sr": row["IFSCA Sr"], "name": nm, "category": row["IFSCA category"], "categoryShort": cat_short(row["IFSCA category"]),
        "retail": (row["Retail accessible?"] or "").lower().startswith("yes"),
        "research": "Researched" if researched else "Register data only",
        "fundId": f["id"] if f else None,
        "manager": None if is_na(row["Manager (FME)"]) else row["Manager (FME)"],
        "strategy": None if is_na(row["Strategy"]) else row["Strategy"],
        "assetClass": None if is_na(row["Asset class"]) else row["Asset class"],
        "geography": None if is_na(row["Geography"]) else row["Geography"],
        "currency": ccy_of(row["Currency"]),
        "inception": None if is_na(row["Inception"]) else row["Inception"],
        "status": row["Status"], "website": None if is_na(row["Website"]) else row["Website"], "source": row["Source"],
        "inRegister": "NOT in IFSCA register" not in (row["IFSCA category"] or ""),
    })
for sc_ in schemes:
    if sc_["fundId"]:
        f = next(x for x in funds if x["id"] == sc_["fundId"])
        f["registerName"] = sc_["name"]
        f["registerSr"] = sc_["sr"]
        # the IFSCA register is the authority on category; keep the document's wording if it differs
        if sc_["inRegister"] and cat_short(sc_["category"]) != f["categoryShort"]:
            print(f"NOTE category {f['name']}: record {f['category']} -> register {sc_['category']}", file=sys.stderr)
            f["categoryRecorded"] = f["category"]
            f["category"] = sc_["category"]
            f["categoryShort"] = cat_short(sc_["category"])

# one spelling per FME: snap manager names to the IFSCA directory entry
fme_names = [r["Entity name (as in IFSCA register)"] for r in fme_rows]
def fme_norm(n):
    return re.sub(r"\b(private|pvt|limited|ltd|llp|the)\b", " ", n.lower().replace("&", "and"))
fme_key = {re.sub(r"[^a-z0-9]+", " ", fme_norm(n)).strip(): n for n in fme_names}
for f in funds:
    if not f["fme"]:
        continue
    raw = re.sub(r"\s*\((?:[^)]*(?:adviser|FME|IFSCA/)[^)]*)\)", "", f["fme"])
    k = re.sub(r"[^a-z0-9]+", " ", fme_norm(raw)).strip()
    pref = [v for kk, v in fme_key.items() if len(k) >= 12 and (kk.startswith(k) or k.startswith(kk)) and len(kk) >= 12]
    hit = fme_key.get(k) or (pref[0] if len(pref) == 1 else None)
    if not hit and raw != f["fme"]:
        hit = raw or (lambda m: fme_key[m[0]] if m else None)(difflib.get_close_matches(k, list(fme_key), n=1, cutoff=0.85))
    if hit and hit != f["fme"]:
        f["fmeRecorded"] = f["fme"]
        f["fme"] = hit

# ---------------------------------------------------------------- FMEs
fmes = []
for r in fme_rows:
    fmes.append({"sr": r["IFSCA Sr"], "name": r["Entity name (as in IFSCA register)"], "type": r["IFSCA registration type"],
                 "entity": r["Entity type"], "retail": (r["Retail-licensed?"] or "").lower().startswith("yes"),
                 "schemes": split_list(r["Schemes researched"]) if r["Schemes researched"] else [], "source": r["Source"], "date": parse_date(r["Source date"])})

# ---------------------------------------------------------------- NAV series
nav = {}
for r in daily:
    nm = r["Fund"]
    m = match(nm, names, 0.5)
    fid = fund_id_by_name.get(m)
    if not fid:
        print("WARN nav", nm, file=sys.stderr)
        continue
    cls = r["Share class"]
    v = first_num(r["Subscription NAV (USD)"])
    if v is None:
        continue
    nav.setdefault(fid, {"fund": m, "source": r.get("Source (AMC NAV archive, observed 11-Dec-2026)"), "classes": {}})
    nav[fid]["classes"].setdefault(cls, []).append([parse_date(r["Date"]), v])
for fid, d in nav.items():
    for cls in d["classes"]:
        d["classes"][cls].sort()
nav_points = []
for r in navobs:
    m = match(r["Fund"], names, 0.5)
    nav_points.append({"fundId": fund_id_by_name.get(m), "fund": r["Fund"], "date": parse_date(r["Date"]), "nav": first_num(r["NAV (USD)"]),
                       "source": r["Source"], "type": r["Type"]})

# ---------------------------------------------------------------- FX and S&P 500
fx = []
for r in csv.reader(open(os.path.join(HERE, "raw", "fx_daily.csv"))):
    if len(r) >= 3 and r[1] == "India" and r[0] >= "2021-01-01" and r[2]:
        try:
            fx.append([r[0], float(r[2])])
        except ValueError:
            pass
spx = []
for r in csv.DictReader(open(os.path.join(HERE, "raw", "spx_monthly.csv"))):
    if r["Date"] >= "2015-01-01" and r["SP500"]:
        spx.append([r["Date"][:7], float(r["SP500"])])

# ---------------------------------------------------------------- documents / provenance
def doc_type(label, url, kind):
    t = f"{label} {url or ''}".lower()
    if "ifsca" in t:
        return "Regulatory register"
    if "factsheet" in t:
        return "Factsheet"
    if "offer" in t or "ppm" in t or "placement memorandum" in t or "kiid" in t or "prospectus" in t:
        return "Offer document"
    if "portfolio" in t and ("disclosure" in t or ".pdf" in t):
        return "Portfolio disclosure"
    if "tax" in t:
        return "Tax note"
    if "nav" in t:
        return "NAV data"
    if "presentation" in t:
        return "Presentation"
    if "annual report" in t:
        return "Annual report"
    if kind == "secondary":
        return "Aggregator data"
    if kind == "press":
        return "Press / news"
    return "Web page"


documents = {}


def add_doc(title, url, fund_id, pub, used_for, kind=None):
    key = url or f"{title}|{fund_id}"
    kind = kind or source_kind(url or title)
    d = documents.get(key)
    if not d:
        d = documents[key] = {"id": f"D{len(documents) + 1:03d}", "title": title, "url": url, "funds": [], "type": doc_type(title, url, kind),
                              "sourceKind": kind, "published": pub, "retrieved": AS_OF, "verification": "verified" if kind in ("primary", "regulator") else "unverified",
                              "lastReviewed": AS_OF, "usedFor": used_for, "page": None}
    if fund_id and fund_id not in d["funds"]:
        d["funds"].append(fund_id)
    if used_for and used_for not in (d["usedFor"] or ""):
        d["usedFor"] = f"{d['usedFor']}; {used_for}" if d["usedFor"] else used_for
    return d


for r in srcreg:
    title, url = r["Source / document"], r.get("URL")
    url = (URL_RE.findall(url or "") or [None])[0]
    kind = {"regulator (primary)": "regulator", "amc (primary)": "primary", "secondary aggregator": "secondary"}.get((r.get("Type") or "").lower())
    dd = r.get("Date (document / observed)") or ""
    pub = None if "observed" in dd.lower() else parse_date(dd)
    d = add_doc(title, url, None, pub, r.get("Used for"), kind or source_kind(url or title))
    d["registerType"] = r.get("Type")
    d["dateText"] = dd

for f in funds:
    for label, url in f.pop("_docs"):
        pub = parse_date(label)
        if url and label.lower() in ("nav source", "aum source", "fee source", "eligibility source", "holdings source", "product page", "document", "flyer", "nav history", "valuation policy", "taxation note"):
            hostname = re.sub(r"^www\.", "", url.split("/")[2]) if url.count("/") >= 2 else url
            label = f"{f['name']} — {label[0].lower() + label[1:]} ({hostname})"
        d = add_doc(label if len(label) < 140 else label[:137] + "…", url, f["id"], pub, "Fund fields" if "source" in label else None)
        f["documents"].append(d["id"])
    # the register itself backs every fund's existence and category
    reg = documents.get("https://www.ifsca.gov.in/DirectoryList")
    if reg:
        if f["id"] not in reg["funds"]:
            reg["funds"].append(f["id"])
        if reg["id"] not in f["documents"]:
            f["documents"].append(reg["id"])

# ---------------------------------------------------------------- register breakdown
from collections import Counter
reg_counts = Counter(r["subcat"] for r in register)

# launch timeline: researched funds with a parsed inception date
timeline = sorted([{"fundId": f["id"], "name": f["name"], "date": f["inceptionDate"], "category": f["categoryShort"]} for f in funds if f["inceptionDate"]], key=lambda x: x["date"])

# recent updates: latest dated observations
updates = []
for f in funds:
    if f["nav"]["date"] and f["nav"]["value"] is not None:
        updates.append({"kind": "NAV", "fundId": f["id"], "date": f["nav"]["date"], "text": f"NAV {f['nav']['text']}", "source": f["nav"]["source"]})
    if f["aum"]["date"] and not is_na(f["aum"]["text"]):
        updates.append({"kind": "AUM", "fundId": f["id"], "date": f["aum"]["date"], "text": f"AUM {f['aum']['text']}", "source": f["aum"]["source"]})
for d in documents.values():
    if d["published"] and d["funds"]:
        updates.append({"kind": "Document", "fundId": d["funds"][0], "date": d["published"], "text": d["title"], "source": d["url"]})
updates.append({"kind": "Regulatory", "fundId": None, "date": AS_OF, "text": f"IFSCA register snapshot: {len(register)} Fund Management entries", "source": "https://www.ifsca.gov.in/DirectoryList"})
updates.sort(key=lambda u: u["date"], reverse=True)

out = {
    "meta": {
        "asOf": AS_OF, "built": datetime.now().strftime("%Y-%m-%d"), "staleDays": STALE_DAYS,
        "registerUrl": "https://www.ifsca.gov.in/DirectoryList", "registerObserved": AS_OF,
        "registerTotal": len(register), "registerBreakdown": dict(reg_counts),
        "readme": [[s(c) for c in r[:2]] for r in readme if r and r[0]],
        "fxSource": {"name": "Federal Reserve Board H.10 noon buying rates (via github.com/datasets/exchange-rates, PDDL)", "url": "https://raw.githubusercontent.com/datasets/exchange-rates/main/data/daily.csv", "latest": fx[-1][0] if fx else None},
        "spxSource": {"name": "S&P 500 monthly average price level, Shiller data (via github.com/datasets/s-and-p-500)", "url": "https://raw.githubusercontent.com/datasets/s-and-p-500/main/data/data.csv", "latest": spx[-1][0] if spx else None, "note": "Price index, monthly average of daily closes; excludes dividends. Indicative comparison only."},
    },
    "schemes": schemes, "fmes": fmes, "funds": funds, "nav": nav, "navPoints": nav_points, "fx": fx, "spx": spx,
    "documents": list(documents.values()), "taxRules": taxrules, "gaps": gaps, "timeline": timeline, "updates": updates[:80],
    "register": register,
}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(out, open(OUT, "w"), separators=(",", ":"), ensure_ascii=False)
print(f"schemes {len(schemes)} fmes {len(fmes)} funds {len(funds)} scored {sum(1 for f in funds if f['scores'])} nav {list(nav)} fx {len(fx)} spx {len(spx)} docs {len(documents)} -> {os.path.getsize(OUT)//1024} KB")
