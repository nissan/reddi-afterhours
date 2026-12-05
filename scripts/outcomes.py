"""Maintain versioned GitHub outcome contracts and their generated Markdown mirrors."""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GRAPH = ROOT / "planning/graph.json"
MIRRORS = ROOT / "docs/issues"


def digest(body):
    return hashlib.sha256(body.encode()).hexdigest()


def check_graph(nodes):
    by_id = {node["number"]: node for node in nodes}
    if len(nodes) != len(by_id):
        raise ValueError("duplicate issue number")
    seen = set()

    def visit(number, ancestors):
        if number in ancestors or number not in by_id:
            raise ValueError(f"invalid dependency path {ancestors + [number]}")
        if number not in seen:
            for dep in by_id[number]["requires_closed"]:
                visit(dep, ancestors + [number])
            for gate in by_id[number]["milestones"]:
                if gate["issue"] not in by_id or not gate["evidence"].strip():
                    raise ValueError(f"invalid milestone on #{number}")
            seen.add(number)

    for number in by_id:
        visit(number, [])


def run(mode):
    graph = json.loads(GRAPH.read_text())
    nodes = graph["outcomes"]
    check_graph(nodes)
    if mode == "refresh":
        pages = subprocess.check_output(["gh", "api", "--paginate", "--slurp",
            f"repos/{graph['repository']}/issues?state=all&per_page=100"], text=True)
        issues = {i["number"]: i for page in json.loads(pages) for i in page if "pull_request" not in i}
        if set(issues) != {n["number"] for n in nodes}:
            raise ValueError("Review new or removed issues and reconcile graph membership first")
        for node in nodes:
            issue = issues[node["number"]]
            node.update(title=issue["title"], body=issue["body"], body_sha256=digest(issue["body"]))
        GRAPH.write_text(json.dumps(graph, indent=2, ensure_ascii=False) + "\n")
    expected = set()
    for node in nodes:
        body = node["body"]
        if digest(body) != node["body_sha256"] or "Readiness:" not in body:
            raise ValueError(f"invalid readback for #{node['number']}")
        match = re.match(r"\[(AH-\d+)\]", node["title"])
        if not match:
            raise ValueError(f"missing outcome ID on #{node['number']}")
        path = MIRRORS / (match[1] + ".md")
        if path in expected:
            raise ValueError(f"duplicate outcome ID {match[1]}")
        expected.add(path)
        rendered = f"# {node['title']}\n\n[GitHub issue #{node['number']}](https://github.com/{graph['repository']}/issues/{node['number']}) · Generated from the versioned issue readback.\n\n{body}\n"
        if mode in ("generate", "refresh"):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(rendered)
        elif not path.exists() or path.read_text() != rendered:
            raise ValueError(f"issue mirror differs: {path.name}")
    if set(MIRRORS.glob("AH-*.md")) != expected:
        raise ValueError("unexpected generated issue mirrors")
    print(f"PASS: {len(nodes)} contracts, dependencies, body digests and mirrors")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["check", "generate", "refresh"], default="check", nargs="?")
    run(parser.parse_args().mode)
