import html
import json
import xml.etree.ElementTree as ET
from typing import List, Dict, Any, Optional
from urllib.parse import urlparse, parse_qs


class JMeterGenerator:
    """
    Generiert aus gefilterten HAR-Einträgen, Transaktionsgruppen und Korrelationsregeln
    einen standardkonformen Apache JMeter 5.6 Testplan (.jmx).
    """

    @classmethod
    def generate_jmx(
        cls,
        har_data: Dict[str, Any],
        script_name: str = "test_plan.jmx",
        groups: Optional[List[Dict[str, Any]]] = None,
        correlations: Optional[List[Dict[str, Any]]] = None,
        think_time_ms: int = 1000
    ) -> str:
        entries = har_data.get("log", {}).get("entries", [])
        plan_name = script_name.replace(".jmx", "")

        # XML Root aufbauen
        jmeter_test_plan = ET.Element("jmeterTestPlan", {
            "version": "1.2",
            "properties": "5.0",
            "jmeter": "5.6.3"
        })
        root_hash_tree = ET.SubElement(jmeter_test_plan, "hashTree")

        # 1. TestPlan Element
        test_plan = ET.SubElement(root_hash_tree, "TestPlan", {
            "guiclass": "TestPlanGui",
            "testclass": "TestPlan",
            "testname": f"luprunner - {plan_name}",
            "enabled": "true"
        })
        ET.SubElement(test_plan, "stringProp", {"name": "TestPlan.comments"}).text = "Erstellt mit luprunner Studio aus HAR-Aufzeichnung"
        ET.SubElement(test_plan, "boolProp", {"name": "TestPlan.functional_mode"}).text = "false"
        ET.SubElement(test_plan, "boolProp", {"name": "TestPlan.tearDown_on_shutdown"}).text = "true"
        ET.SubElement(test_plan, "boolProp", {"name": "TestPlan.serialize_threadgroups"}).text = "false"

        args_elem = ET.SubElement(test_plan, "elementProp", {
            "name": "TestPlan.user_defined_variables",
            "elementType": "Arguments",
            "guiclass": "ArgumentsPanel",
            "testclass": "Arguments",
            "testname": "User Defined Variables",
            "enabled": "true"
        })
        ET.SubElement(args_elem, "collectionProp", {"name": "Arguments.arguments"})

        test_plan_hash_tree = ET.SubElement(root_hash_tree, "hashTree")

        # 2. Cookie Manager
        cookie_mgr = ET.SubElement(test_plan_hash_tree, "CookieManager", {
            "guiclass": "CookiePanel",
            "testclass": "CookieManager",
            "testname": "HTTP Cookie Manager",
            "enabled": "true"
        })
        ET.SubElement(cookie_mgr, "collectionProp", {"name": "CookieManager.cookies"})
        ET.SubElement(cookie_mgr, "boolProp", {"name": "CookieManager.clearEachIteration"}).text = "true"
        ET.SubElement(cookie_mgr, "boolProp", {"name": "CookieManager.controlledByThreadGroup"}).text = "false"
        ET.SubElement(test_plan_hash_tree, "hashTree")

        # 3. Cache Manager
        cache_mgr = ET.SubElement(test_plan_hash_tree, "CacheManager", {
            "guiclass": "CacheManagerGui",
            "testclass": "CacheManager",
            "testname": "HTTP Cache Manager",
            "enabled": "true"
        })
        ET.SubElement(cache_mgr, "boolProp", {"name": "clearEachIteration"}).text = "true"
        ET.SubElement(cache_mgr, "boolProp", {"name": "useCacheControl"}).text = "true"
        ET.SubElement(test_plan_hash_tree, "hashTree")

        # 4. Thread Group (1 VU Sandbox)
        thread_group = ET.SubElement(test_plan_hash_tree, "ThreadGroup", {
            "guiclass": "ThreadGroupGui",
            "testclass": "ThreadGroup",
            "testname": "Thread Gruppe (1 VU)",
            "enabled": "true"
        })
        ET.SubElement(thread_group, "stringProp", {"name": "ThreadGroup.num_threads"}).text = "1"
        ET.SubElement(thread_group, "stringProp", {"name": "ThreadGroup.ramp_time"}).text = "1"
        ET.SubElement(thread_group, "boolProp", {"name": "ThreadGroup.same_user_on_next_iteration"}).text = "true"
        ET.SubElement(thread_group, "stringProp", {"name": "ThreadGroup.on_sample_error"}).text = "continue"

        loop_ctrl = ET.SubElement(thread_group, "elementProp", {
            "name": "ThreadGroup.main_controller",
            "elementType": "LoopController",
            "guiclass": "LoopControlPanel",
            "testclass": "LoopController",
            "testname": "Loop Controller",
            "enabled": "true"
        })
        ET.SubElement(loop_ctrl, "boolProp", {"name": "LoopController.continue_forever"}).text = "false"
        ET.SubElement(loop_ctrl, "stringProp", {"name": "LoopController.loops"}).text = "1"

        tg_hash_tree = ET.SubElement(test_plan_hash_tree, "hashTree")

        # 5. Einträge nach Transaktionsgruppen / Pagerefs ordnen
        page_title_map = {}
        for p in har_data.get("log", {}).get("pages", []):
            if p.get("id"):
                page_title_map[p["id"]] = p.get("title") or p["id"]
        if groups:
            for g in groups:
                if g.get("id"):
                    page_title_map[g["id"]] = g.get("name") or g["id"]

        grouped_entries: Dict[str, List[Dict[str, Any]]] = {}
        for entry in entries:
            pageref = entry.get("pageref") or "01_Startseite"
            tx_name = page_title_map.get(pageref, pageref)
            if tx_name not in grouped_entries:
                grouped_entries[tx_name] = []
            grouped_entries[tx_name].append(entry)

        if not grouped_entries and entries:
            grouped_entries["01_Startseite"] = entries

        # Korrelationen nach Entry-Index vorbereiten
        corr_map = {}
        for c in (correlations or []):
            if c.get("auto_apply") and c.get("source_entry_id") is not None:
                corr_map[c["source_entry_id"]] = c

        # 6. Für jede Gruppe TransactionController und Requests anlegen
        for tx_name, tx_entries in grouped_entries.items():
            tx_ctrl = ET.SubElement(tg_hash_tree, "TransactionController", {
                "guiclass": "TransactionControllerGui",
                "testclass": "TransactionController",
                "testname": f"Transaktion - {tx_name}",
                "enabled": "true"
            })
            ET.SubElement(tx_ctrl, "boolProp", {"name": "TransactionController.includeTimers"}).text = "false"
            ET.SubElement(tx_ctrl, "boolProp", {"name": "TransactionController.parent"}).text = "true"

            tx_hash_tree = ET.SubElement(tg_hash_tree, "hashTree")

            for idx, entry in enumerate(tx_entries):
                req = entry.get("request", {})
                url = req.get("url", "")
                method = req.get("method", "GET").upper()
                parsed = urlparse(url)

                domain = parsed.hostname or ""
                port = str(parsed.port) if parsed.port else ("443" if parsed.scheme == "https" else "80")
                protocol = parsed.scheme or "https"
                path = parsed.path or "/"
                if parsed.query:
                    path = f"{path}?{parsed.query}"

                sample_name = f"{method} {parsed.path[:40] or '/'}"

                # HTTPSamplerProxy
                sampler = ET.SubElement(tx_hash_tree, "HTTPSamplerProxy", {
                    "guiclass": "HttpTestSampleGui",
                    "testclass": "HTTPSamplerProxy",
                    "testname": sample_name,
                    "enabled": "true"
                })
                ET.SubElement(sampler, "stringProp", {"name": "HTTPSampler.domain"}).text = domain
                ET.SubElement(sampler, "stringProp", {"name": "HTTPSampler.port"}).text = port
                ET.SubElement(sampler, "stringProp", {"name": "HTTPSampler.protocol"}).text = protocol
                ET.SubElement(sampler, "stringProp", {"name": "HTTPSampler.path"}).text = path
                ET.SubElement(sampler, "stringProp", {"name": "HTTPSampler.method"}).text = method
                ET.SubElement(sampler, "boolProp", {"name": "HTTPSampler.follow_redirects"}).text = "true"
                ET.SubElement(sampler, "boolProp", {"name": "HTTPSampler.auto_redirects"}).text = "false"
                ET.SubElement(sampler, "boolProp", {"name": "HTTPSampler.use_keepalive"}).text = "true"

                # POST Body
                post_data = req.get("postData")
                if post_data and post_data.get("text"):
                    body_text = post_data.get("text", "")
                    ET.SubElement(sampler, "boolProp", {"name": "HTTPSampler.postBodyRaw"}).text = "true"
                    args_collection = ET.SubElement(sampler, "elementProp", {
                        "name": "HTTPsampler.Arguments",
                        "elementType": "Arguments"
                    })
                    coll_prop = ET.SubElement(args_collection, "collectionProp", {"name": "Arguments.arguments"})
                    arg_elem = ET.SubElement(coll_prop, "elementProp", {"name": "", "elementType": "HTTPArgument"})
                    ET.SubElement(arg_elem, "boolProp", {"name": "HTTPArgument.always_encode"}).text = "false"
                    ET.SubElement(arg_elem, "stringProp", {"name": "Argument.value"}).text = body_text
                    ET.SubElement(arg_elem, "stringProp", {"name": "Argument.metadata"}).text = "="

                sampler_hash_tree = ET.SubElement(tx_hash_tree, "hashTree")

                # Header Manager
                headers = req.get("headers", [])
                safe_headers = [h for h in headers if h.get("name", "").lower() in (
                    "content-type", "accept", "user-agent", "authorization", "x-requested-with", "referer", "origin"
                )]
                if safe_headers:
                    header_mgr = ET.SubElement(sampler_hash_tree, "HeaderManager", {
                        "guiclass": "HeaderPanel",
                        "testclass": "HeaderManager",
                        "testname": "HTTP Header Manager",
                        "enabled": "true"
                    })
                    headers_coll = ET.SubElement(header_mgr, "collectionProp", {"name": "HeaderManager.headers"})
                    for h in safe_headers:
                        h_elem = ET.SubElement(headers_coll, "elementProp", {"name": "", "elementType": "Header"})
                        ET.SubElement(h_elem, "stringProp", {"name": "Header.name"}).text = h.get("name", "")
                        ET.SubElement(h_elem, "stringProp", {"name": "Header.value"}).text = str(h.get("value", ""))
                    ET.SubElement(sampler_hash_tree, "hashTree")

                # Status Assertion
                resp_status = entry.get("response", {}).get("status", 200)
                if resp_status:
                    assertion = ET.SubElement(sampler_hash_tree, "ResponseAssertion", {
                        "guiclass": "AssertionGui",
                        "testclass": "ResponseAssertion",
                        "testname": f"Status {resp_status} Prüfen",
                        "enabled": "true"
                    })
                    ET.SubElement(assertion, "stringProp", {"name": "Assertion.test_field"}).text = "Assertion.response_code"
                    ET.SubElement(assertion, "intProp", {"name": "Assertion.test_type"}).text = "8" # Equals
                    patterns = ET.SubElement(assertion, "collectionProp", {"name": "Asserion.test_strings"})
                    ET.SubElement(patterns, "stringProp", {"name": "status_code"}).text = str(resp_status)
                    ET.SubElement(sampler_hash_tree, "hashTree")

                # Korrelations-Extraktor falls für diesen Entry definiert
                entry_idx = entry.get("id", idx)
                if entry_idx in corr_map:
                    corr = corr_map[entry_idx]
                    var_name = corr.get("target_param") or "extracted_token"
                    regex = corr.get("expression") or f'"{var_name}":"([^"]+)"'
                    reg_ext = ET.SubElement(sampler_hash_tree, "RegexExtractor", {
                        "guiclass": "RegexExtractorGui",
                        "testclass": "RegexExtractor",
                        "testname": f"Token extrahieren: {var_name}",
                        "enabled": "true"
                    })
                    ET.SubElement(reg_ext, "stringProp", {"name": "RegexExtractor.useHeaders"}).text = "false"
                    ET.SubElement(reg_ext, "stringProp", {"name": "RegexExtractor.refname"}).text = var_name
                    ET.SubElement(reg_ext, "stringProp", {"name": "RegexExtractor.regex"}).text = regex
                    ET.SubElement(reg_ext, "stringProp", {"name": "RegexExtractor.template"}).text = "$1$"
                    ET.SubElement(reg_ext, "stringProp", {"name": "RegexExtractor.default"}).text = "NOT_FOUND"
                    ET.SubElement(reg_ext, "stringProp", {"name": "RegexExtractor.match_number"}).text = "1"
                    ET.SubElement(sampler_hash_tree, "hashTree")

            # Think Time Timer pro Transaktion
            timer = ET.SubElement(tx_hash_tree, "ConstantTimer", {
                "guiclass": "ConstantTimerGui",
                "testclass": "ConstantTimer",
                "testname": "Denkzeit (1000ms)",
                "enabled": "true"
            })
            ET.SubElement(timer, "stringProp", {"name": "ConstantTimer.delay"}).text = str(think_time_ms)
            ET.SubElement(tx_hash_tree, "hashTree")

        # XML Pretty Print / Dekodierung
        try:
            ET.indent(jmeter_test_plan, space="  ")
        except Exception:
            pass
        xml_bytes = ET.tostring(jmeter_test_plan, encoding="utf-8", xml_declaration=True)
        return xml_bytes.decode("utf-8")
