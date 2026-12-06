"""Tiny helpers to write n8n workflow JSON from Python."""
import json
from pathlib import Path

TG = {"telegramApi": {"id": "", "name": "CK Reel Bot"}}
RCRED = {"httpHeaderAuth": {"id": "", "name": "CK Renderer"}}
CLAUDE = {"anthropicApi": {"id": "", "name": "Claude API"}}
META = {"httpHeaderAuth": {"id": "", "name": "Meta (CK Online)"}}


def node(name, typ, ver, pos, params, **extra):
    n = {"parameters": params, "name": name, "type": typ, "typeVersion": ver, "position": pos}
    n.update(extra)
    return n


def http(name, pos, method, url, *, body=None, cred=None, auth=None, headers=None, options=None,
         binary_field=None, **extra):
    p = {"method": method, "url": url, "options": options or {}}
    if auth == "header":
        p.update(authentication="genericCredentialType", genericAuthType="httpHeaderAuth")
    elif auth:
        p.update(authentication="predefinedCredentialType", nodeCredentialType=auth)
    if headers:
        p.update(sendHeaders=True, headerParameters={"parameters": [{"name": k, "value": v} for k, v in headers.items()]})
    if body:
        p.update(sendBody=True, specifyBody="json", jsonBody=body)
    if binary_field:
        p.update(sendBody=True, contentType="binaryData", inputDataFieldName=binary_field)
    n = node(name, "n8n-nodes-base.httpRequest", 4.2, pos, p, **extra)
    if cred:
        n["credentials"] = cred
    return n


def code(name, pos, js, mode=None, **extra):
    p = {"jsCode": js.strip()}
    if mode:
        p["mode"] = mode
    return node(name, "n8n-nodes-base.code", 2, pos, p, **extra)


def if_node(name, pos, left, op, right):
    return node(name, "n8n-nodes-base.if", 2, pos, {
        "conditions": {
            "options": {"caseSensitive": True, "leftValue": "", "typeValidation": "loose"},
            "conditions": [{"id": name.replace(" ", "_"), "leftValue": left, "rightValue": right,
                            "operator": {"type": "string", "operation": op}}],
            "combinator": "and"},
        "options": {}})


def tg_send(name, pos, chat, text):
    return node(name, "n8n-nodes-base.telegram", 1.2, pos, {
        "chatId": chat, "text": text, "additionalFields": {"appendAttribution": False}}, credentials=TG)


def link(conn, a, *targets):
    """targets: one list of node names per output index."""
    conn[a] = {"main": [[{"node": b, "type": "main", "index": 0} for b in outs] for outs in targets]}


def chain(conn, names):
    for a, b in zip(names, names[1:]):
        link(conn, a, [b])


def save(name, nodes, conn, filename, error_workflow=""):
    settings = {"executionOrder": "v1", "saveManualExecutions": True, "timezone": "Asia/Kolkata"}
    if error_workflow:
        settings["errorWorkflow"] = error_workflow
    wf = {"name": name, "nodes": nodes, "connections": conn, "settings": settings, "pinData": {}}
    out = Path(__file__).parent / "workflows" / filename
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(wf, ensure_ascii=False, indent=2), encoding="utf-8")
    print(out, len(nodes), "nodes")
    return wf
