#!/usr/bin/env python3
"""DAILY SIGNAL — Cloud Collector: Indicators, News, Changelog, YouTube, Auctions & Editorials (Python 3 stdlib only)."""

from __future__ import annotations

import email.utils
import hashlib
import json
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path

KST = timezone(timedelta(hours=9))
WEEKDAYS_KO = ["월", "화", "수", "목", "금", "토", "일"]
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)

SYMBOL_SPECS = [
    {"symbol": "KRW=X",    "name": "원/달러 환율",      "short": "USD/KRW", "unit": "원", "group": "fx",        "decimals": 2},
    {"symbol": "^TNX",     "name": "미 10년물 국채금리", "short": "US 10Y",  "unit": "%",  "group": "rate",      "decimals": 3},
    {"symbol": "^IRX",     "name": "미 3개월 단기금리",  "short": "US 3M",   "unit": "%",  "group": "rate",      "decimals": 3},
    {"symbol": "DX-Y.NYB", "name": "달러 인덱스",        "short": "DXY",     "unit": "pt", "group": "fx",        "decimals": 2},
    {"symbol": "^VIX",     "name": "공포지수 VIX",       "short": "VIX",     "unit": "pt", "group": "risk",      "decimals": 2},
    {"symbol": "^KS11",    "name": "코스피",             "short": "KOSPI",   "unit": "pt", "group": "equity",    "decimals": 2},
    {"symbol": "^GSPC",    "name": "S&P 500",           "short": "S&P 500", "unit": "pt", "group": "equity",    "decimals": 2},
    {"symbol": "^IXIC",    "name": "나스닥",             "short": "NASDAQ",  "unit": "pt", "group": "equity",    "decimals": 2},
    {"symbol": "GC=F",     "name": "국제 금",            "short": "GOLD",    "unit": "$",  "group": "commodity", "decimals": 1},
    {"symbol": "CL=F",     "name": "WTI 국제유가",       "short": "WTI OIL", "unit": "$",  "group": "commodity", "decimals": 2},
]

FEED_SPECS = [
    {"category": "ai",       "label": "AI·에이전트",     "query": 'Google Antigravity OR "AI 에이전트"', "max": 14},
    {"category": "ai",       "label": "AI·에이전트",     "query": '"AI 에이전트" 활용 OR 자동화 OR 프롬프트', "max": 14},
    {"category": "local_re", "label": "금천·관악 부동산", "query": "(금천구 OR 관악구) (부동산 OR 아파트 OR 재개발 OR 신안산선 OR 신림선 OR 모아타운)", "max": 16},
    {"category": "seoul_re", "label": "서울 부동산 전망", "query": "서울 부동산 전망 OR 주담대 금리 OR 전세가율 OR 입주물량", "max": 14},
    {"category": "macro",    "label": "경제·금리·환율",  "query": "미국 금리 OR 연준 OR 환율 OR 국채금리", "max": 14},
    {"category": "macro",    "label": "경제·금리·환율",  "query": "한국은행 기준금리 OR 물가 OR 코스피 전망", "max": 14},
]

TAG_RULES = [
    ("안티그래비티", re.compile(r"안티그래비티|Antigravity", re.IGNORECASE)),
    ("AI에이전트",   re.compile(r"AI\s*에이전트|에이전트|Agent", re.IGNORECASE)),
    ("자동화",       re.compile(r"자동화|워크플로우|업무\s*효율")),
    ("프롬프트",     re.compile(r"프롬프트|LLM|생성형", re.IGNORECASE)),
    ("금천구",       re.compile(r"금천구|가산|독산|시흥동|시흥사거리|G밸리", re.IGNORECASE)),
    ("관악구",       re.compile(r"관악구|신림|봉천|서울대입구|낙성대|난곡")),
    ("신안산선",     re.compile(r"신안산선")),
    ("신림선",       re.compile(r"신림선|난곡선")),
    ("재개발·정비",  re.compile(r"재개발|재건축|뉴타운|모아타운|신속통합|정비사업")),
    ("전세·매매",    re.compile(r"전세|매매|집값|아파트|실거래|입주물량")),
    ("금리·주담대",  re.compile(r"금리|주담대|국채|기준금리|채권")),
    ("연준·미국",    re.compile(r"연준|Fed|FOMC|파월|미국\s*물가|CPI|PCE", re.IGNORECASE)),
    ("환율·달러",    re.compile(r"환율|달러|원화|외환")),
    ("코스피·증시",  re.compile(r"코스피|나스닥|S&P|증시|주가|외국인", re.IGNORECASE)),
    ("물가·유가",    re.compile(r"물가|인플레이션|유가|원유|금값")),
]


def fetch_text(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def parse_rss_item(it: ET.Element) -> dict | None:
    raw_title = (it.findtext("title") or "").strip()
    if not raw_title:
        return None
    headline = raw_title
    source = ""
    last_dash = headline.rfind(" - ")
    if last_dash > 8:
        source = headline[last_dash + 3 :].strip()
        headline = headline[:last_dash].strip()
    if not source:
        source = (it.findtext("source") or "").strip() or "뉴스"

    pub_raw = (it.findtext("pubDate") or "").strip()
    dt = datetime.now(KST)
    if pub_raw:
        try:
            parsed = email.utils.parsedate_to_datetime(pub_raw)
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=timezone.utc)
            dt = parsed.astimezone(KST)
        except Exception:  # noqa: BLE001
            pass

    return {
        "headline": headline,
        "source": source,
        "link": (it.findtext("link") or "").strip(),
        "ts": int(dt.timestamp()),
        "pubDate": dt.strftime("%Y-%m-%d %H:%M"),
    }


def collect_indicators(errors: list[str]) -> tuple[list[dict], dict[str, dict]]:
    indicators: list[dict] = []
    ind_map: dict[str, dict] = {}
    for spec in SYMBOL_SPECS:
        sym = spec["symbol"]
        dec = spec["decimals"]
        try:
            enc = urllib.parse.quote(sym, safe="")
            url = f"https://query1.finance.yahoo.com/v8/finance/chart/{enc}?range=1mo&interval=1d"
            data = json.loads(fetch_text(url))
            res = data["chart"]["result"][0]
            meta = res.get("meta", {})
            closes = [float(c) for c in res["indicators"]["quote"][0].get("close", []) if c is not None]
            if not closes:
                raise ValueError("No close data returned")

            price = float(meta["regularMarketPrice"]) if meta.get("regularMarketPrice") is not None else closes[-1]
            prev_close = closes[-2] if len(closes) >= 2 else price
            first_close = closes[0]

            item = {
                "symbol": sym,
                "name": spec["name"],
                "short": spec["short"],
                "unit": spec["unit"],
                "group": spec["group"],
                "decimals": dec,
                "price": round(price, dec),
                "prevClose": round(prev_close, dec),
                "change1d": round(price - prev_close, dec),
                "changePct1d": round(((price - prev_close) / prev_close) * 100.0, 2) if prev_close else 0.0,
                "changePct1m": round(((price - first_close) / first_close) * 100.0, 2) if first_close else 0.0,
                "sparkline": [round(v, dec) for v in closes[-22:]],
            }
            indicators.append(item)
            ind_map[sym] = item
        except Exception as exc:  # noqa: BLE001
            errors.append(f"Indicator {sym} failed: {exc}")
    return indicators, ind_map


def build_summary(ind_map: dict[str, dict], spread_10y_3m: float | None) -> dict:
    regime_label = "중립 · 관망 구간"
    regime_tone = "neutral"
    takeaways: list[str] = []

    vix = ind_map.get("^VIX")
    tnx = ind_map.get("^TNX")
    krw = ind_map.get("KRW=X")
    ks = ind_map.get("^KS11")
    sp = ind_map.get("^GSPC")

    if vix and vix["price"] >= 22:
        regime_label, regime_tone = "변동성 확대 · 경계 구간", "warn"
    elif tnx and krw and (tnx["price"] >= 4.5 or krw["price"] >= 1380):
        regime_label, regime_tone = "금리·환율 경계 구간", "caution"
    elif sp and sp["changePct1d"] > 0 and vix and vix["price"] < 18:
        regime_label, regime_tone = "안정 · 리스크온 흐름", "positive"

    if tnx:
        direction = "상승" if tnx["changePct1d"] > 0 else ("하락" if tnx["changePct1d"] < 0 else "보합")
        spread_txt = ""
        if spread_10y_3m is not None:
            spread_txt = (
                f"장단기 금리차({spread_10y_3m}%p) 역전 상태로 경기 둔화 경계"
                if spread_10y_3m < 0
                else f"장단기 금리차(+{spread_10y_3m}%p) 정상화 구간"
            )
        takeaways.append(
            f"미 10년물 국채금리 {tnx['price']}%({tnx['changePct1d']}%, {direction}). "
            f"{spread_txt} — 국내 주담대 금리와 성장주 밸류에이션의 핵심 기준입니다."
        )
    if krw:
        krw_dir = "원화 약세(상승)" if krw["changePct1d"] > 0 else ("원화 강세(하락)" if krw["changePct1d"] < 0 else "보합")
        vix_txt = f"공포지수 VIX는 {vix['price']}pt({vix['changePct1d']}%)" if vix else ""
        takeaways.append(
            f"원/달러 환율 {krw['price']}원으로 {krw_dir} 흐름. {vix_txt}로 단기 외국인 수급과 변동성을 함께 점검하세요."
        )
    if ks and sp:
        takeaways.append(
            f"코스피 {ks['price']}pt({ks['changePct1d']}%), S&P 500 {sp['price']}pt({sp['changePct1d']}%). "
            "금리·환율 방향과 부동산 매수심리(금천·관악 포함)의 시차 연결고리를 주목하세요."
        )
    if not takeaways:
        takeaways.append("최신 시장 지표를 불러왔습니다. 상단 새로고침 버튼으로 클라우드 데이터를 다시 확인할 수 있습니다.")
    return {"regimeLabel": regime_label, "regimeTone": regime_tone, "takeaways": takeaways}


def collect_articles(errors: list[str]) -> tuple[list[dict], list[dict]]:
    articles: list[dict] = []
    seen_keys: set[str] = set()
    tag_counts: dict[str, int] = {}

    for feed in FEED_SPECS:
        try:
            url = f"https://news.google.com/rss/search?q={urllib.parse.quote(feed['query'])}&hl=ko&gl=KR&ceid=KR:ko"
            root = ET.fromstring(fetch_text(url))
            count = 0
            for it in root.findall(".//item"):
                if count >= feed["max"]:
                    break
                p = parse_rss_item(it)
                if not p:
                    continue
                norm_key = re.sub(r"[^0-9a-zA-Z가-힣]", "", p["headline"]).lower()
                if len(norm_key) < 6 or norm_key in seen_keys:
                    continue
                seen_keys.add(norm_key)

                tags: list[str] = []
                for tag_name, pattern in TAG_RULES:
                    if pattern.search(p["headline"]):
                        tags.append(tag_name)
                        tag_counts[tag_name] = tag_counts.get(tag_name, 0) + 1
                if not tags:
                    tags.append(feed["label"])

                art_id = "a_" + hashlib.sha1(norm_key.encode("utf-8")).hexdigest()[:8]
                articles.append(
                    {
                        "id": art_id,
                        "category": feed["category"],
                        "catLabel": feed["label"],
                        "headline": p["headline"],
                        "source": p["source"],
                        "link": p["link"],
                        "pubDate": p["pubDate"],
                        "ts": p["ts"],
                        "tags": tags[:4],
                    }
                )
                count += 1
        except Exception as exc:  # noqa: BLE001
            errors.append(f"Feed {feed['category']} failed: {exc}")

    articles.sort(key=lambda a: a["ts"], reverse=True)
    trending = [
        {"tag": k, "count": v}
        for k, v in sorted(tag_counts.items(), key=lambda kv: kv[1], reverse=True)[:14]
    ]
    return articles[:80], trending


def collect_changelog(errors: list[str]) -> list[dict]:
    releases: list[dict] = []
    try:
        full = fetch_text("https://antigravity.google/docs/changelog.md", timeout=20)
        idx = full.find("## Antigravity App")
        if idx < 0:
            return releases
        chunk = full[idx : idx + 32000]
        next_sec = chunk.find("\n## ", 18)
        if next_sec > 0:
            chunk = chunk[:next_sec]
        blocks = re.split(r"(?m)^### \[v", chunk)[1:6]
        for blk in blocks:
            lines = blk.splitlines()
            m_ver = re.match(r"^([0-9]+\.[0-9]+\.[0-9]+)\]", lines[0])
            ver = f"v{m_ver.group(1)}" if m_ver else ""
            date_str = ""
            title = ""
            summary = ""
            highlights: list[str] = []
            in_imp = False
            for raw_ln in lines[1:]:
                ln = raw_ln.strip()
                if not ln:
                    continue
                if not date_str and re.match(r"^[A-Z][a-z]+ \d{1,2}, \d{4}$", ln):
                    date_str = ln
                    continue
                if not title and ln.startswith("### "):
                    title = ln[4:].strip()
                    continue
                if title and not summary and not ln.startswith(("*", "**", "#")):
                    summary = ln
                    continue
                if ln.startswith("**Improvements"):
                    in_imp = True
                    continue
                if ln.startswith("**Fixes"):
                    in_imp = False
                    continue
                if in_imp and ln.startswith("*") and len(highlights) < 3:
                    clean = re.sub(r"^\*\s+", "", ln).replace("`", "").replace("**", "").strip()
                    highlights.append(clean)
            if ver and title:
                releases.append(
                    {
                        "version": ver,
                        "date": date_str,
                        "title": title,
                        "summary": summary,
                        "highlights": highlights,
                        "url": "https://antigravity.google/docs/changelog",
                    }
                )
    except Exception as exc:  # noqa: BLE001
        errors.append(f"Changelog failed: {exc}")
    return releases


def collect_videos(errors: list[str], prev_videos: list[dict]) -> list[dict]:
    videos: list[dict] = []
    seen: set[str] = set()
    queries = [
        {"q": "구글 안티그래비티 사용법", "topic": "antigravity", "label": "안티그래비티", "max": 6},
        {"q": "AI 에이전트 활용법", "topic": "agent", "label": "AI 에이전트", "max": 6},
    ]
    for yq in queries:
        try:
            url = f"https://www.youtube.com/results?search_query={urllib.parse.quote(yq['q'])}"
            html = fetch_text(url, timeout=15)
            m = re.search(r"var ytInitialData = (\{.*?\});</script>", html)
            if not m:
                continue
            data = json.loads(m.group(1))
            secs = (
                data.get("contents", {})
                .get("twoColumnSearchResultsRenderer", {})
                .get("primaryContents", {})
                .get("sectionListRenderer", {})
                .get("contents", [])
            )
            cnt = 0
            for sec in secs:
                items = sec.get("itemSectionRenderer", {}).get("contents", [])
                for it in items:
                    if cnt >= yq["max"]:
                        break
                    v = it.get("videoRenderer")
                    if not v:
                        continue
                    vid = v.get("videoId", "")
                    if not vid or vid in seen:
                        continue
                    seen.add(vid)
                    runs = v.get("title", {}).get("runs", [])
                    title = runs[0].get("text", "") if runs else ""
                    if not title:
                        continue
                    oruns = v.get("ownerText", {}).get("runs", [])
                    channel = oruns[0].get("text", "YouTube") if oruns else "YouTube"
                    published = v.get("publishedTimeText", {}).get("simpleText", "")
                    duration = v.get("lengthText", {}).get("simpleText", "")
                    videos.append(
                        {
                            "id": vid,
                            "topic": yq["topic"],
                            "topicLabel": yq["label"],
                            "title": title,
                            "channel": channel,
                            "published": published,
                            "duration": duration,
                            "thumb": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
                            "url": f"https://www.youtube.com/watch?v={vid}",
                        }
                    )
                    cnt += 1
        except Exception as exc:  # noqa: BLE001
            errors.append(f"YouTube {yq['topic']} failed: {exc}")

    if not videos and prev_videos:
        return prev_videos
    return videos


def collect_auctions(errors: list[str]) -> list[dict]:
    auctions: list[dict] = []
    seen: set[str] = set()
    queries = [
        {"q": "(금천구 OR 관악구) (경매 OR 법원경매 OR 낙찰 OR 공매)", "max": 10},
        {"q": "서울 (아파트 OR 빌라) 경매 (관악 OR 금천 OR 신림 OR 독산 OR 시흥)", "max": 8},
    ]
    for aq in queries:
        try:
            url = f"https://news.google.com/rss/search?q={urllib.parse.quote(aq['q'])}&hl=ko&gl=KR&ceid=KR:ko"
            root = ET.fromstring(fetch_text(url))
            cnt = 0
            for it in root.findall(".//item"):
                if cnt >= aq["max"]:
                    break
                p = parse_rss_item(it)
                if not p:
                    continue
                norm_key = re.sub(r"[^0-9a-zA-Z가-힣]", "", p["headline"]).lower()
                if len(norm_key) < 6 or norm_key in seen:
                    continue
                seen.add(norm_key)

                dist = "서울 서남권"
                if re.search(r"금천|가산|독산|시흥", p["headline"]):
                    dist = "금천구"
                elif re.search(r"관악|신림|봉천|난곡|낙성대", p["headline"]):
                    dist = "관악구"

                tags = ["경매"]
                if re.search(r"빌라|다세대|연립", p["headline"]):
                    tags.append("빌라·다세대")
                if re.search(r"아파트", p["headline"]):
                    tags.append("아파트")
                if re.search(r"신통|재개발|정비|모아", p["headline"]):
                    tags.append("정비구역")
                if re.search(r"HUG|공매|전세사기", p["headline"], re.IGNORECASE):
                    tags.append("HUG·공매")

                aid = "auc_" + hashlib.sha1(norm_key.encode("utf-8")).hexdigest()[:8]
                auctions.append(
                    {
                        "id": aid,
                        "headline": p["headline"],
                        "source": p["source"],
                        "link": p["link"],
                        "pubDate": p["pubDate"],
                        "ts": p["ts"],
                        "district": dist,
                        "tags": tags[:4],
                    }
                )
                cnt += 1
        except Exception as exc:  # noqa: BLE001
            errors.append(f"Auction RSS failed: {exc}")

    auctions.sort(key=lambda x: x["ts"], reverse=True)
    return auctions[:12]


def collect_editorials(errors: list[str]) -> list[dict]:
    editorials: list[dict] = []
    seen: set[str] = set()
    queries = [
        {"q": '"[사설]" (한국경제 OR 매일경제 OR 서울경제 OR 조선일보 OR 중앙일보 OR 동아일보 OR 한겨레 OR 경향신문)', "max": 20},
        {"q": '"[사설]" (경제 OR 부동산 OR 금리 OR AI OR 환율 OR 정책)', "max": 18},
    ]
    econ_re = re.compile(r"한국경제|매일경제|서울경제|파이낸셜뉴스|이데일리|머니투데이|아시아경제|헤럴드경제|비즈니스포스트|전자신문|디지털타임스")
    major_re = re.compile(r"조선일보|중앙일보|동아일보|한겨레|경향신문|한국일보|서울신문|국민일보|세계일보|문화일보")

    for eq in queries:
        try:
            url = f"https://news.google.com/rss/search?q={urllib.parse.quote(eq['q'])}&hl=ko&gl=KR&ceid=KR:ko"
            root = ET.fromstring(fetch_text(url))
            cnt = 0
            for it in root.findall(".//item"):
                if cnt >= eq["max"]:
                    break
                p = parse_rss_item(it)
                if not p or "사설돋보기" in p["headline"]:
                    continue
                clean_h = re.sub(r"^\[?\s*사설\s*\]?\s*", "", p["headline"]).strip()
                if not clean_h:
                    continue
                norm_key = re.sub(r"[^0-9a-zA-Z가-힣]", "", clean_h).lower()
                if len(norm_key) < 6 or norm_key in seen:
                    continue
                seen.add(norm_key)

                if econ_re.search(p["source"]):
                    mg, mg_label = "econ", "경제지"
                elif major_re.search(p["source"]):
                    mg, mg_label = "major", "종합지"
                else:
                    mg, mg_label = "other", "IT·기타"

                if re.search(r"부동산|집값|전세|월세|아파트|주택|재개발|분양|주거", clean_h):
                    tp, tp_label = "re", "부동산"
                elif re.search(r"AI|인공지능|에이전트|반도체|챗GPT|클로드|제미나이|테크", clean_h, re.IGNORECASE):
                    tp, tp_label = "ai", "AI·테크"
                elif re.search(r"경제|금리|환율|물가|증시|코스피|연준|한은|수출|부채|관세|세금|예산|기업", clean_h):
                    tp, tp_label = "econ", "경제·금리"
                else:
                    tp, tp_label = "society", "정치·사회"

                eid = "ed_" + hashlib.sha1(norm_key.encode("utf-8")).hexdigest()[:8]
                editorials.append(
                    {
                        "id": eid,
                        "headline": clean_h,
                        "source": p["source"],
                        "mediaGroup": mg,
                        "mediaGroupLabel": mg_label,
                        "topic": tp,
                        "topicLabel": tp_label,
                        "link": p["link"],
                        "pubDate": p["pubDate"],
                        "ts": p["ts"],
                    }
                )
                cnt += 1
        except Exception as exc:  # noqa: BLE001
            errors.append(f"Editorial RSS failed: {exc}")

    editorials.sort(key=lambda x: x["ts"], reverse=True)
    return editorials[:30]


def main() -> None:
    repo_root = Path(__file__).resolve().parent.parent
    prev_videos: list[dict] = []
    prev_json = repo_root / "data.json"
    if prev_json.exists():
        try:
            prev_videos = json.loads(prev_json.read_text(encoding="utf-8")).get("videos", [])
        except Exception:  # noqa: BLE001
            pass

    errors: list[str] = []
    indicators, ind_map = collect_indicators(errors)
    spread_10y_3m = round(ind_map["^TNX"]["price"] - ind_map["^IRX"]["price"], 3) if "^TNX" in ind_map and "^IRX" in ind_map else None
    summary = build_summary(ind_map, spread_10y_3m)
    articles, trending_tags = collect_articles(errors)
    changelog = collect_changelog(errors)
    videos = collect_videos(errors, prev_videos)
    auctions = collect_auctions(errors)
    editorials = collect_editorials(errors)

    now = datetime.now(KST)
    wd = WEEKDAYS_KO[now.weekday()]
    payload = {
        "updatedAt": now.strftime("%Y-%m-%d %H:%M:%S KST"),
        "updatedDateKo": f"{now.year}년 {now.month}월 {now.day}일 ({wd})",
        "spread10y3m": spread_10y_3m,
        "briefingSummary": summary,
        "indicators": indicators,
        "trendingTags": trending_tags,
        "articles": articles,
        "changelog": changelog,
        "videos": videos,
        "auctions": auctions,
        "editorials": editorials,
        "errors": errors,
    }

    json_text = json.dumps(payload, ensure_ascii=False, indent=2)
    (repo_root / "data.json").write_text(json_text, encoding="utf-8")
    js_safe = json_text.replace("</script>", r"<\/script>")
    (repo_root / "data.js").write_text(f"window.__BRIEFING_DATA__ = {js_safe};", encoding="utf-8")

    print(
        f"DAILY SIGNAL updated: {len(indicators)} indicators, {len(articles)} articles, "
        f"{len(changelog)} releases, {len(videos)} videos, {len(auctions)} auctions, "
        f"{len(editorials)} editorials, {len(errors)} errors"
    )


if __name__ == "__main__":
    main()
