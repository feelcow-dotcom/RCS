"""인천공항 T1·T2 출국장 혼잡도 수집 → data/congestion.json

makka.co.kr(공공데이터포털 인천국제공항공사 데이터 가공) 페이지를 읽어
정적 페이지가 그대로 불러 쓸 수 있는 JSON으로 저장한다.
실패하면 파일을 덮어쓰지 않고 0이 아닌 코드로 끝난다(직전 값 유지).
"""
from datetime import datetime, timezone, timedelta
import json
import pathlib
import re
import sys
import urllib.request

KST = timezone(timedelta(hours=9))
T1_URL = "https://makka.co.kr/airport/icn/t1/congestion"
T2_URL = "https://makka.co.kr/airport/icn/t2/congestion"
OUT = pathlib.Path(__file__).resolve().parent.parent / "data" / "congestion.json"


def fetch_text(url: str) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "text/html",
            "Accept-Encoding": "identity",
            "User-Agent": "Mozilla/5.0 (compatible; ICNCongestion/1.0)",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read(1_048_576)
    html = raw.decode("utf-8", "ignore")
    txt = re.sub(r"<style[^>]*>.*?</style>", " ", html, flags=re.S)
    txt = re.sub(r"<script[^>]*>.*?</script>", " ", txt, flags=re.S)
    txt = re.sub(r"<[^>]+>", " ", txt)
    return re.sub(r"\s+", " ", txt)


def parse_t2():
    txt = fetch_text(T2_URL)
    m_time = re.search(r"기준 시각\s*([^·]+)", txt)
    ref_time = m_time.group(1).strip() if m_time else ""
    gates = []
    for m in re.finditer(
        r"(출국장[12]\s*[A-D])\s+(\d+)\s*분\s+(\d+)\s*명\s+(\d{2}:\d{2}~\d{2}:\d{2})", txt
    ):
        gates.append({
            "gate": m.group(1),
            "hall": "1" if "출국장1" in m.group(1) else "2",
            "code": m.group(1).split()[-1],
            "wait_min": int(m.group(2)),
            "people": int(m.group(3)),
            "hours": m.group(4),
        })
    hourly = []
    for m in re.finditer(
        r"(\d{2}~\d{2}시)(?:\s*\(지금\))?\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)", txt
    ):
        hourly.append({
            "slot": m.group(1),
            "total": int(m.group(2).replace(",", "")),
            "hall1": int(m.group(3).replace(",", "")),
            "hall2": int(m.group(4).replace(",", "")),
        })
        if len(hourly) >= 24:
            break
    return {"ref_time": ref_time, "gates": gates, "hourly": hourly}


def parse_t1():
    txt = fetch_text(T1_URL)
    m_summary = re.search(
        r"오늘 인천공항 1터미널 출국 예상 승객은\s*([\d,]+)명이고,\s*가장 붐비는 시간은\s*([^\(]+)\(([\d,]+)명\)", txt
    )
    hourly = []
    for m in re.finditer(
        r"(\d{2}~\d{2}시)(?:\s*\(지금\))?\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)\s+([\d,]+)",
        txt,
    ):
        hourly.append({
            "slot": m.group(1),
            "total": int(m.group(2).replace(",", "")),
            "halls": [int(m.group(i).replace(",", "")) for i in range(3, 9)],
        })
        if len(hourly) >= 24:
            break
    return {
        "total_est": m_summary.group(1) if m_summary else "",
        "peak_slot": m_summary.group(2).strip() if m_summary else "",
        "peak_count": m_summary.group(3) if m_summary else "",
        "hourly": hourly,
    }


def main() -> int:
    now = datetime.now(KST)
    t2 = {"ref_time": "", "gates": [], "hourly": [], "error": None}
    t1 = {"total_est": "", "peak_slot": "", "peak_count": "", "hourly": [], "error": None}
    try:
        t2.update(parse_t2())
    except Exception as e:  # noqa: BLE001
        t2["error"] = str(e)
    try:
        t1.update(parse_t1())
    except Exception as e:  # noqa: BLE001
        t1["error"] = str(e)

    ok = bool(t2["gates"]) or bool(t1["hourly"])
    if not ok:
        print("both sources failed", file=sys.stderr)
        print(json.dumps({"t2": t2, "t1": t1}, ensure_ascii=False)[:800], file=sys.stderr)
        return 1

    data = {
        "current_hour": now.hour,
        "fetched_at": now.strftime("%H:%M:%S"),
        "fetched_date": now.strftime("%Y-%m-%d"),
        "t2": t2,
        "t1": t1,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"wrote {OUT} · t2 gates {len(t2['gates'])} · t1 hourly {len(t1['hourly'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
