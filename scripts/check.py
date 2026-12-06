"""One checkout-local command for the reddi-afterhours delivery checks."""
import re
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
for args in (["scripts/outcomes.py", "check"], ["scripts/intake.py"],
             ["-m", "unittest", "discover", "-s", "tests", "-p", "test_*.py"]):
    subprocess.run([sys.executable, "-B", *args], cwd=root, check=True)
for name in ("CLAUDE.md", "AGENTS.md", "handoff/START-HERE.md", "docs/JOURNAL.md", "docs/RETROSPECTIVES.md"):
    page = root / name
    for link in re.findall(r"\]\(([^\s)]+)\)", page.read_text()):
        if not link.startswith(("https://", "http://", "#")) and not (page.parent / link.split("#")[0]).exists():
            raise SystemExit(f"broken handoff link in {name}: {link}")
if "@AGENTS.md" not in (root / "CLAUDE.md").read_text().splitlines():
    raise SystemExit("Claude entry does not import the shared instructions")
print("PASS: startup paths and local handoff links")
