#!/usr/bin/env python3
"""Check declared chat intake, changed-file ownership and optional GitHub readbacks.

This is a delivery check, not a chat interceptor or an authorization service.
"""
import argparse
import fnmatch
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import urllib.request

LEDGER = "planning/intake.json"
REPO = r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def nonempty(value):
    return isinstance(value, str) and bool(value.strip())


def issue_number(url, repository):
    match = re.fullmatch(r"https://github\.com/" + re.escape(repository) + r"/issues/([1-9][0-9]*)", str(url))
    require(match, "outcome must be a canonical issue URL in " + repository)
    return int(match[1])


def validate(data):
    require(isinstance(data, dict) and type(data.get("schemaVersion")) is int and data["schemaVersion"] == 1, "unsupported intake schema")
    repository = data.get("repository")
    require(isinstance(repository, str) and re.fullmatch(REPO, repository), "invalid repository")
    receipts = data.get("receipts")
    require(isinstance(receipts, list) and receipts, "no intake receipts; capture the actionable request first")
    ids = set()
    for r in receipts:
        require(isinstance(r, dict), "receipt must be an object")
        rid = r.get("id")
        require(nonempty(rid) and rid not in ids, "missing or duplicate receipt ID")
        ids.add(rid)
        require(nonempty(r.get("source")), rid + ": source context is required (do not copy private transcripts)")
        asks, mappings = r.get("asks"), r.get("mappings")
        require(isinstance(asks, list) and asks, rid + ": no asks captured")
        require(isinstance(mappings, list), rid + ": missing mappings")
        ask_ids = []
        for ask in asks:
            require(isinstance(ask, dict) and nonempty(ask.get("id")) and nonempty(ask.get("summary")), rid + ": invalid ask")
            ask_ids.append(ask["id"])
        require(len(set(ask_ids)) == len(ask_ids), rid + ": duplicate ask ID")
        mapped, outcomes = [], set()
        for m in mappings:
            require(isinstance(m, dict) and m.get("ask") in ask_ids, rid + ": mapping names an unknown ask")
            mapped.append(m["ask"])
            disposition = m.get("disposition")
            require(disposition in ("issue", "deferred", "needs-clarification", "informational"), rid + ": invalid disposition")
            if disposition == "issue":
                issue_number(m.get("issue"), repository)
                require(isinstance(m.get("body_sha256"), str) and re.fullmatch(r"[a-f0-9]{64}", m["body_sha256"]), rid + ": issue body readback digest required")
                outcomes.add(m["issue"])
            else:
                require(nonempty(m.get("reason")), rid + ": unresolved/informational ask needs a reason")
        require(sorted(mapped) == sorted(ask_ids), rid + ": each ask needs exactly one disposition; missing or duplicate mapping")
        require(r.get("state") in ("captured", "working"), rid + ": state must be captured or working")
        if r["state"] == "working":
            require(r.get("active_issue") in outcomes, rid + ": active work needs a mapped, read-back issue")
            require(nonempty(r.get("owner")), rid + ": working receipt needs an owner")
            paths = r.get("owned_paths")
            require(isinstance(paths, list) and paths, rid + ": owned paths required")
            for p in paths:
                require(nonempty(p) and not p.startswith(("/", "!")) and ".." not in p.split("/") and p not in ("*", "**", "**/*"), rid + ": invalid or repository-wide ownership pattern")
    return receipts


def check_change(data, previous, changed):
    receipts = validate(data)
    if previous is not None:
        validate(previous)
        require(previous["repository"] == data["repository"], "repository identity changed")
        old = previous["receipts"]
        require(receipts[:len(old)] == old, "historical receipts changed; append a correction/scope amendment instead")
    else:
        old = []
    new = receipts[len(old):]
    require(new, "no new intake receipt for this change; capture/reconcile the current request")
    working = [r for r in new if r["state"] == "working"]
    require(working, "change has no working receipt; pending intake cannot authorize implementation")
    paths = [p for r in working for p in r["owned_paths"]]
    uncovered = [p for p in changed if not any(fnmatch.fnmatchcase(p, pattern) for pattern in paths)]
    require(not uncovered, "files outside declared intake ownership: " + ", ".join(uncovered))
    return new


def verify_live(repository, receipts, fetch):
    checked = set()
    for r in receipts:
        for m in r["mappings"]:
            if m["disposition"] != "issue":
                continue
            key = (m["issue"], m["body_sha256"])
            if key in checked:
                continue
            number = issue_number(m["issue"], repository)
            issue = fetch(repository, number)
            require(isinstance(issue, dict) and issue.get("number") == number and issue.get("html_url") == m["issue"] and "pull_request" not in issue, "GitHub resource is not the mapped issue")
            body = issue.get("body")
            require(nonempty(body), "mapped issue has no outcome contract")
            require(hashlib.sha256(body.encode()).hexdigest() == m["body_sha256"], "issue body changed since readback: " + m["issue"] + "; reconcile and append a current receipt")
            require("Readiness:" in body, "mapped issue lacks an explicit readiness line: " + m["issue"])
            checked.add(key)
    return len(checked)


def github_fetch(repository, number):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "reddi-intake-check"}
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = "Bearer " + token
    # No user-provided host or redirects: never send a credential to an issue URL.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, hdrs, newurl):
            return None
    req = urllib.request.Request(f"https://api.github.com/repos/{repository}/issues/{number}", headers=headers)
    with urllib.request.build_opener(NoRedirect).open(req, timeout=20) as response:
        return json.load(response)


def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args], stderr=subprocess.PIPE)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--base", help="existing commit before this change; checks committed and working-tree paths")
    parser.add_argument("--live", action="store_true", help="read back newly added mappings from GitHub (requires --base)")
    args = parser.parse_args(argv)
    try:
        data = json.loads((args.root / LEDGER).read_text())
        receipts = validate(data)
        if args.live:
            require(args.base, "--live requires --base; historical readbacks are not current acceptance")
        if args.base:
            require(re.fullmatch(r"[a-fA-F0-9]{40}", args.base), "--base must be a full commit SHA")
            git(args.root, "cat-file", "-e", args.base + "^{commit}")
            exists = bool(git(args.root, "ls-tree", "--name-only", args.base, "--", LEDGER).strip())
            previous = json.loads(git(args.root, "show", args.base + ":" + LEDGER)) if exists else None
            changed = git(args.root, "diff", "--name-only", "--no-renames", "-z", args.base, "--").decode().split("\0")
            changed += git(args.root, "ls-files", "--others", "--exclude-standard", "-z").decode().split("\0")
            receipts = check_change(data, previous, sorted(set(filter(None, changed))))
        if args.live:
            count = verify_live(data["repository"], receipts, github_fetch)
            print(f"PASS: {count} current GitHub issue bodies match recorded readbacks")
        print(f"PASS: {len(receipts)} intake receipt(s); " + ("change ownership checked" if args.base else "structure only; use --base before delivery"))
        return 0
    except (ValueError, TypeError, KeyError, OSError, subprocess.CalledProcessError) as error:
        # HTTP errors omit response bodies and credentials; no retry/fallback on denial.
        print("FAIL: intake: " + str(error), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
