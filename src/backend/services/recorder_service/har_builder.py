import json
from datetime import datetime, timezone
from typing import List, Dict, Any
from urllib.parse import urlparse, parse_qs


def flows_to_har(flows: List[Dict[str, Any]], target_url: str = "") -> Dict[str, Any]:
    """
    Konvertiert vom LuP Proxy aufgezeichnete HTTP-Flows in ein standardkonformes HAR 1.2 Archiv.
    """
    pages = []
    page_ids = set()
    entries = []

    for idx, flow in enumerate(flows):
        tx_name = flow.get("transaction") or "01_Startseite"
        flow_time = flow.get("timestamp", 0)
        dt_str = datetime.fromtimestamp(flow_time, tz=timezone.utc).isoformat() if flow_time else datetime.now(timezone.utc).isoformat()

        if tx_name not in page_ids:
            page_ids.add(tx_name)
            pages.append({
                "startedDateTime": dt_str,
                "id": tx_name,
                "title": tx_name,
                "pageTimings": {
                    "onContentLoad": -1,
                    "onLoad": -1
                }
            })

        # Request Details
        url = flow.get("url", "")
        method = flow.get("method", "GET").upper()
        req_headers_dict = flow.get("headers", {})
        req_headers = [{"name": k, "value": str(v)} for k, v in req_headers_dict.items()]

        parsed_url = urlparse(url)
        query_params = []
        for qk, qvs in parse_qs(parsed_url.query).items():
            for qv in qvs:
                query_params.append({"name": qk, "value": qv})

        req_body = flow.get("body")
        post_data = None
        body_size = 0
        if req_body and method in ("POST", "PUT", "PATCH"):
            mime = req_headers_dict.get("content-type", "application/json")
            post_data = {
                "mimeType": mime,
                "text": req_body
            }
            try:
                body_size = len(req_body.encode("utf-8"))
            except Exception:
                body_size = len(str(req_body))

        # Response Details
        status_code = flow.get("status_code", 200)
        resp_content_type = flow.get("content_type", "text/html")
        resp_headers = flow.get("response_headers") or [
            {"name": "Content-Type", "value": resp_content_type}
        ]
        resp_body = flow.get("response_body") or ""
        resp_size = 0
        if resp_body:
            try:
                resp_size = len(resp_body.encode("utf-8"))
            except Exception:
                resp_size = len(str(resp_body))

        redirect_url = ""
        for h in resp_headers:
            if h.get("name", "").lower() == "location":
                redirect_url = h.get("value", "")
                break

        entries.append({
            "pageref": tx_name,
            "startedDateTime": dt_str,
            "time": 100,
            "comment": flow.get("note") or "",
            "note": flow.get("note") or "",
            "request": {
                "method": method,
                "url": url,
                "httpVersion": "HTTP/1.1",
                "cookies": [],
                "headers": req_headers,
                "queryString": query_params,
                "postData": post_data,
                "headersSize": -1,
                "bodySize": body_size
            },
            "response": {
                "status": status_code,
                "statusText": "OK" if status_code == 200 else f"Status {status_code}",
                "httpVersion": "HTTP/1.1",
                "cookies": [],
                "headers": resp_headers,
                "content": {
                    "size": resp_size,
                    "mimeType": resp_content_type,
                    "text": resp_body
                },
                "redirectURL": redirect_url,
                "headersSize": -1,
                "bodySize": resp_size
            },
            "cache": {},
            "timings": {
                "send": 5,
                "wait": 80,
                "receive": 15
            }
        })

    return {
        "log": {
            "version": "1.2",
            "creator": {
                "name": "LuP Studio Proxy Recorder",
                "version": "2.0"
            },
            "pages": pages,
            "entries": entries
        }
    }
