"""Run AYAT tests from the repository root with imports available to subprocesses."""
import os
from pathlib import Path
import sys

root = Path(__file__).resolve().parents[1]
os.chdir(root)
os.environ["PYTHONPATH"] = os.pathsep.join(filter(None, [
    str(root / "ayat_runtime"), os.environ.get("PYTHONPATH")
]))
os.execv(sys.executable, [sys.executable, "-m", "unittest", "discover", "-s", "ayat_runtime/tests", "-v"])
